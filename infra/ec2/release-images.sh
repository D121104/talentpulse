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
  scan)
    for service in FRONTEND BACKEND AI; do
      repo_var="${service}_REPOSITORY"
      tag_var="${service}_TAG"
      repo=${!repo_var}
      ref=${!tag_var}
      digest=$(image_digest "$repo" "${ref##*:}")
      [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
      # ECR may not expose the scan record immediately after an image push.
      for attempt in {1..6}; do
        if scan_error=$(aws ecr wait image-scan-complete --repository-name "$repo" --image-id "imageDigest=$digest" 2>&1); then
          break
        fi
        if [[ "$scan_error" != *'(ScanNotFoundException)'* || "$attempt" -eq 6 ]]; then
          printf '%s\n' "$scan_error" >&2
          exit 1
        fi
        printf 'ECR scan not yet visible for %s (%s); retrying in 10 seconds.\n' "$repo" "$digest" >&2
        sleep 10
      done
      aws ecr describe-image-scan-findings --repository-name "$repo" --image-id "imageDigest=$digest" \
        --query 'imageScanFindings.findingSeverityCounts' --output json |
        python3 -c 'import json,sys; raw=sys.stdin.read().strip(); counts=(json.loads(raw) if raw else {}) or {}; critical=counts.get("CRITICAL",0); high=counts.get("HIGH",0); medium=counts.get("MEDIUM",0); print(f"::warning::ECR findings for {sys.argv[1]}: {critical} critical, {high} high, {medium} medium"); sys.exit(critical > 0)' "$repo"
      printf '%s_IMAGE=%s@%s\n' "$service" "${ref%:*}" "$digest" >> "$GITHUB_ENV"
    done
    ;;
  *) printf 'Usage: %s {plan|scan}\n' "$0" >&2; exit 2 ;;
esac
