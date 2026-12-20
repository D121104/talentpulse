#!/usr/bin/env bash
set -euo pipefail

tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export GITHUB_ENV="$tmp/env" GITHUB_OUTPUT="$tmp/output"
export REGISTRY=123456789012.dkr.ecr.ap-southeast-2.amazonaws.com
export FRONTEND_REPOSITORY=frontend BACKEND_REPOSITORY=backend AI_REPOSITORY=ai
export FRONTEND_TAG="$REGISTRY/frontend:content-v1-fixture"
export BACKEND_TAG="$REGISTRY/backend:content-v1-fixture"
export AI_TAG="$REGISTRY/ai:content-v1-fixture"
export DIGEST=sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef

aws() {
  case "$*" in
    *describe-images*)
      if [[ ${FAIL_LOOKUP:-false} == true ]]; then
        printf 'An error occurred (AccessDeniedException)\n' >&2
        return 254
      elif [[ " ${MISSING:-} " == *" $4 "* ]]; then
        printf 'An error occurred (ImageNotFoundException)\n' >&2
        return 254
      fi
      printf '%s\n' "$DIGEST"
      ;;
    *image-scan-complete*)
      if [[ $5 == backend ]]; then
        case ${SCAN_ERROR:-} in
          transient)
            if [[ ! -e "$GITHUB_OUTPUT.scan-retried" ]]; then
              : > "$GITHUB_OUTPUT.scan-retried"
              printf 'Waiter ImageScanComplete failed (ScanNotFoundException)\n' >&2
              return 255
            fi
            ;;
          missing) printf 'Waiter ImageScanComplete failed (ScanNotFoundException)\n' >&2; return 255 ;;
          denied) printf 'Waiter ImageScanComplete failed (AccessDeniedException)\n' >&2; return 255 ;;
        esac
      fi
      return 0
      ;;
    *describe-image-scan-findings*)
      if [[ ${EMPTY_FINDINGS:-false} != true ]]; then
        printf '{"CRITICAL":%s}\n' "${CRITICAL:-0}"
      fi
      ;;
    *) return 1 ;;
  esac
}
export -f aws
sleep() { printf '%s\n' "$1" >> "$GITHUB_OUTPUT.scan-sleeps"; }
export -f sleep

for expected in 'frontend,backend,ai' 'backend' ''; do
  : > "$GITHUB_OUTPUT"
  : > "$GITHUB_ENV"
  MISSING=${expected//,/ } bash infra/ec2/release-images.sh plan
  [[ $(< "$GITHUB_OUTPUT") == "targets=$expected" ]]
  [[ $(wc -l < "$GITHUB_ENV") -eq 3 ]]
done
if MISSING='' FAIL_LOOKUP=true bash infra/ec2/release-images.sh plan; then
  printf 'An ECR access error must fail the plan.\n' >&2
  exit 1
fi

: > "$GITHUB_ENV"
MISSING='' EMPTY_FINDINGS=true bash infra/ec2/release-images.sh scan
grep -Fxq "FRONTEND_IMAGE=$REGISTRY/frontend@$DIGEST" "$GITHUB_ENV"
grep -Fxq "BACKEND_IMAGE=$REGISTRY/backend@$DIGEST" "$GITHUB_ENV"
grep -Fxq "AI_IMAGE=$REGISTRY/ai@$DIGEST" "$GITHUB_ENV"
if MISSING='' CRITICAL=1 bash infra/ec2/release-images.sh scan; then
  printf 'A critical ECR finding must fail the release.\n' >&2
  exit 1
fi

: > "$GITHUB_ENV"
SCAN_ERROR=transient bash infra/ec2/release-images.sh scan
grep -Fxq "BACKEND_IMAGE=$REGISTRY/backend@$DIGEST" "$GITHUB_ENV"
[[ $(wc -l < "$GITHUB_OUTPUT.scan-sleeps") -eq 1 ]]

for error in missing denied; do
  : > "$GITHUB_ENV"
  : > "$GITHUB_OUTPUT.scan-sleeps"
  if SCAN_ERROR=$error bash infra/ec2/release-images.sh scan; then
    printf 'ECR scan error %s must block release.\n' "$error" >&2
    exit 1
  fi
  [[ $(wc -l < "$GITHUB_ENV") -eq 1 ]]
  expected_sleeps=0
  if [[ $error == missing ]]; then expected_sleeps=5; fi
  [[ $(wc -l < "$GITHUB_OUTPUT.scan-sleeps") -eq $expected_sleeps ]]
done
