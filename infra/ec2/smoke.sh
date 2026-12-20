#!/usr/bin/env bash
set -euo pipefail
export COMPOSE_PROJECT_NAME=talentpulse-ec2-smoke
export DEPLOY_ROOT
DEPLOY_ROOT=$(mktemp -d)
export RUNTIME_DIR="$DEPLOY_ROOT/runtime"
src=$(cd -- "$(dirname -- "$0")" && pwd -P)
release="$DEPLOY_ROOT/smoke-release"
mkdir "$release"
cp "$src"/{compose.yml,deploy.sh} "$release/"

bash "$src/setup-runtime.sh" "$RUNTIME_DIR" smoke
printf 'FRONTEND_IMAGE=%s\nBACKEND_IMAGE=%s\nAI_SERVICE_IMAGE=%s\n' \
  "${FRONTEND_IMAGE:-talentpulse-frontend:ci}" "${BACKEND_IMAGE:-talentpulse-backend:ci}" \
  "${AI_IMAGE:-talentpulse-ai:ci}" > "$release/images.env"
compose() {
  docker compose --env-file "$RUNTIME_DIR/site.env" --env-file "$release/images.env" -f "$release/compose.yml" "$@"
}
cleanup() {
  status=$?
  if (( status != 0 )); then
    compose ps -a
    compose logs --no-color --tail=12
  fi
  compose down -v --remove-orphans
  rm -rf -- "$DEPLOY_ROOT"
}
trap cleanup EXIT

bash "$release/deploy.sh"
test "$(readlink -f "$DEPLOY_ROOT/current")" = "$release"
origin=http://127.0.0.1:18080
curl -fsS "$origin/" > "$DEPLOY_ROOT/index.html"
curl -fsS "$origin/jobs/ci-spa-fallback" | cmp "$DEPLOY_ROOT/index.html" -
curl -fsS "$origin/api/v1/health/ready" | python3 -m json.tool >/dev/null
curl -fsS "$origin/socket.io/?EIO=4&transport=polling" | grep -q '"sid"'
test "$(curl -sS -o /dev/null -w '%{http_code}' "$origin/assets/missing.js")" = 404
