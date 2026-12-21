#!/usr/bin/env bash
set -euo pipefail

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
export PYTHONPATH="$root/ai-service/src"
exec uv run --locked --project "$root/ai-service" \
  python -m talentpulse_ai.scripts.evaluation.run_ai_eval "$@"
