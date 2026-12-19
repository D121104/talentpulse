#!/usr/bin/env bash
set -euo pipefail
umask 077

release=$(cd -- "$(dirname -- "$0")" && pwd -P)
root=${DEPLOY_ROOT:-/opt/talentpulse-ec2}
export RUNTIME_DIR="$root/runtime"

compose() {
  local dir=$1
  shift
  docker compose --env-file "$RUNTIME_DIR/site.env" --env-file "$dir/images.env" -f "$dir/compose.yml" "$@"
}

check_frontend() {
  local dir=$1
  compose "$dir" exec -T frontend wget -qO /dev/null http://127.0.0.1:8081/jobs
  compose "$dir" exec -T frontend wget -qO /dev/null http://127.0.0.1:8081/api/v1/health/ready
}

# Resolve/test the new release and data dependencies before replacing any app.
compose "$release" config --quiet
compose "$release" pull --policy missing
compose "$release" up -d --remove-orphans --wait --wait-timeout 210 postgres valkey elasticsearch qdrant

compose "$release" run --rm --no-deps -e AI_QDRANT_ADMIN_ENABLED=true \
  -e PYTHONPATH=/app/src ai-service python -m talentpulse_ai.scripts.qdrant_admin initialize
compose "$release" exec -T postgres psql -U talentpulse -d talentpulse -v ON_ERROR_STOP=1 <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'agent_checkpoint_runtime') THEN
    CREATE ROLE agent_checkpoint_runtime NOLOGIN;
  END IF;
END $$;
SQL
compose "$release" run --rm --no-deps backend node dist/database/bootstrap.js

if [[ "${RUN_SEED:-false}" == "true" ]]; then
  printf 'Running idempotent production seed...\n'
  compose "$release" run --rm --no-deps backend node dist/scripts/seed-production.js
fi

if compose "$release" up -d --wait --wait-timeout 240 && check_frontend "$release"; then
  ln -sfn "$release" "$root/.current-next"
  mv -Tf "$root/.current-next" "$root/current"
  printf 'Release healthy: %s\n' "${release##*/}"
else
  printf 'Release failed readiness.\n' >&2
  if [[ -L "$root/current" ]]; then
    previous=$(readlink -f "$root/current")
    compose "$previous" up -d --wait --wait-timeout 240 frontend backend ai-service
    check_frontend "$previous"
    printf 'Restored previous application images; data migrations were not reverted.\n' >&2
  else
    compose "$release" stop frontend backend ai-service
  fi
  exit 1
fi
