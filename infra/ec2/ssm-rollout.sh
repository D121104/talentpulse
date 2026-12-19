#!/usr/bin/env bash
# Executed by AWS-RunShellScript on the one designated EC2 host.
set -euo pipefail
umask 077
root=/opt/talentpulse-ec2
release_id=${1:?}
region=${2:?}
frontend=${3:?}
backend=${4:?}
ai=${5:?}
run_seed=${6:-false}

test -r "$root/runtime/site.env" || { printf 'Initialize %s/runtime first.\n' "$root" >&2; exit 1; }
mkdir -p "$root/releases"
exec 9>"$root/deploy.lock"
flock -n 9 || { printf 'Another rollout is running.\n' >&2; exit 1; }

export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
container=''
cleanup() {
  if [[ -n "$container" ]]; then docker rm "$container" >/dev/null || true; fi
  rm -rf -- "$DOCKER_CONFIG"
}
trap cleanup EXIT
aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "${frontend%%/*}"
docker pull "$frontend"
release=$(mktemp -d "$root/releases/${release_id}.XXXXXX")
container=$(docker create "$frontend")
docker cp "$container:/opt/talentpulse/." "$release/"
printf 'FRONTEND_IMAGE=%s\nBACKEND_IMAGE=%s\nAI_SERVICE_IMAGE=%s\n' "$frontend" "$backend" "$ai" > "$release/images.env"
DEPLOY_ROOT="$root" RUN_SEED="$run_seed" bash "$release/deploy.sh"
