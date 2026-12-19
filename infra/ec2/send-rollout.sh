#!/usr/bin/env bash
set -euo pipefail

parameters=$(python3 - <<'PY'
import json
import os
import re
import shlex
from pathlib import Path


def checked(name, pattern):
    value = os.environ.get(name, "")
    if not re.fullmatch(pattern, value):
        raise SystemExit(f"Invalid deployment parameter: {name}")
    return value


release = checked("GITHUB_SHA", r"[a-f0-9]{40}")
region = checked("AWS_REGION", r"[a-z]{2}(?:-[a-z0-9]+)+-\d+")
checked("INSTANCE_ID", r"i-(?:[a-f0-9]{8}|[a-f0-9]{17})")
images = [
    checked(key, r"\d{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com/[a-z0-9._/-]+@sha256:[a-f0-9]{64}")
    for key in ("FRONTEND_IMAGE", "BACKEND_IMAGE", "AI_IMAGE")
]
if len({image.split("/", 1)[0] for image in images}) != 1:
    raise SystemExit("All app images must use the same registry")
run_seed = os.environ.get("RUN_SEED", "false")
if run_seed not in ("true", "false"):
    raise SystemExit("Invalid deployment parameter: RUN_SEED")
script = Path("infra/ec2/ssm-rollout.sh").read_text()
cmd = shlex.join(["bash", "-s", "--", release, region, *images, run_seed])
print(json.dumps({"commands": [f"{cmd} <<'TALENTPULSE_ROLLOUT'\n{script}\nTALENTPULSE_ROLLOUT"], "executionTimeout": ["2400"]}))
PY
)
command_id=$(aws ssm send-command --document-name AWS-RunShellScript \
  --instance-ids "$INSTANCE_ID" --parameters "$parameters" --timeout-seconds 120 \
  --query 'Command.CommandId' --output text)
printf 'SSM command: %s\n' "$command_id"

deadline=$((SECONDS + 2500))
while (( SECONDS < deadline )); do
  if status=$(aws ssm get-command-invocation --command-id "$command_id" --instance-id "$INSTANCE_ID" --query Status --output text 2>&1); then
    case "$status" in
      Pending|InProgress|Delayed|Cancelling) ;;
      *)
        aws ssm get-command-invocation --command-id "$command_id" --instance-id "$INSTANCE_ID" \
          --query '{status:Status,output:StandardOutputContent,error:StandardErrorContent}'
        [[ "$status" == Success ]]
        exit
        ;;
    esac
  elif [[ "$status" != *InvocationDoesNotExist* ]]; then
    printf '%s\n' "$status" >&2
    exit 1
  fi
  sleep 10
done
printf 'Timed out waiting for SSM command %s.\n' "$command_id" >&2
exit 1
