#!/usr/bin/env bash
set -euo pipefail

# Keep these inputs in sync with the files copied by each Dockerfile.
content_tag() {
  local hash
  hash=$(git ls-tree -r HEAD -- infra/ec2/docker-bake.hcl "$@" | sha256sum)
  printf 'content-v1-%s\n' "${hash%% *}"
}

image_digest() {
  aws ecr describe-images --repository-name "$1" --image-ids "imageTag=$2" \
    --query 'imageDetails[0].imageDigest' --output text
}

case "${1:-}" in
  plan)
    [[ "$REGISTRY" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com$ ]]
    targets=()
    for service in FRONTEND BACKEND AI; do
      repo_var="${service}_REPOSITORY"
      repo=${!repo_var}
      [[ "$repo" =~ ^[a-z0-9][a-z0-9._/-]*$ ]]
      case "$service" in
        FRONTEND) tag=$(content_tag frontend/{Dockerfile,.dockerignore,package.json,package-lock.json,index.html,tsconfig.json,vite.config.ts,public,src} infra/ec2/{Caddyfile,compose.yml,deploy.sh}) ;;
        BACKEND) tag=$(content_tag backend/{Dockerfile.demo,.dockerignore,package.json,package-lock.json,nest-cli.json,tsconfig.json,tsconfig.build.json,src}) ;;
        AI) tag=$(content_tag ai-service/{Dockerfile,.dockerignore,pyproject.toml,uv.lock,src}) ;;
      esac
      printf '%s_TAG=%s/%s:%s\n' "$service" "$REGISTRY" "$repo" "$tag" >> "$GITHUB_ENV"
      if digest=$(image_digest "$repo" "$tag" 2>&1); then
        [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
        printf '%s: reusing %s\n' "$service" "$digest"
      elif [[ "$digest" == *'(ImageNotFoundException)'* ]]; then
        targets+=("${service,,}")
        printf '%s: no image for %s; will build\n' "$service" "$tag"
      else
        printf '%s\n' "$digest" >&2
        exit 1
      fi
    done
    printf 'targets=%s\n' "$(IFS=,; printf '%s' "${targets[*]}")" >> "$GITHUB_OUTPUT"
    ;;
  resolve)
    for service in FRONTEND BACKEND AI; do
      repo_var="${service}_REPOSITORY"
      tag_var="${service}_TAG"
      repo=${!repo_var}
      ref=${!tag_var}
      digest=$(image_digest "$repo" "${ref##*:}")
      [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
      printf '%s_IMAGE=%s@%s\n' "$service" "${ref%:*}" "$digest" >> "$GITHUB_ENV"
    done
    ;;
  *) printf 'Usage: %s {plan|resolve}\n' "$0" >&2; exit 2 ;;
esac
