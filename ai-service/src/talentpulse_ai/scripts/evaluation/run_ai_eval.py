"""Run offline AI regressions and optionally evaluate a hosted generation provider."""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from talentpulse_ai.scripts.evaluation.hosted_generation_eval import (
    JOURNEYS,
    _live_provider,
    evaluate_application_journeys,
    validate_application_dataset,
)
from talentpulse_ai.scripts.evaluation.job_search_eval import (
    evaluate_baselines,
    load_dataset,
)
from talentpulse_ai.scripts.evaluation.offline_cv_eval import evaluate_offline_cv
from talentpulse_ai.scripts.evaluation.synthetic_journeys import build_cases


def _mismatches(actual: object, expected: Mapping[str, Any], prefix: str = "") -> list[str]:
    if not isinstance(actual, Mapping):
        return [prefix or "response"]
    failed = []
    for key, value in expected.items():
        path = f"{prefix}.{key}" if prefix else key
        if not prefix and key in {"answer_contains", "answer_excludes"}:
            text = "\n".join(block["text"] for block in actual.get("answer_blocks", [])).casefold()
            present = key == "answer_contains"
            if any((term.casefold() in text) != present for term in value):
                failed.append(path)
        elif key not in actual:
            failed.append(path)
        elif isinstance(value, Mapping):
            failed.extend(_mismatches(actual[key], value, path))
        elif actual[key] != value:
            failed.append(path)
    return failed


def _hosted_metrics(result: dict[str, Any], cases: list[dict[str, Any]]) -> dict[str, Any]:
    gold = {case["id"]: case["expected"] for case in cases}
    rows = []
    for row in result["results"]:
        failed = (
            _mismatches(row["response"], gold[row["case_id"]])
            if row["outcome"] == "application_completed"
            else ["application_outcome"]
        )
        rows.append(
            {
                "case_id": row["case_id"],
                "journey": row["journey"],
                "outcome": row["outcome"],
                "passed": not failed,
                "failed_checks": failed,
                "first_pass_contract_valid": row.get("first_pass_contract_valid", False),
                "elapsed_ms": row.get("elapsed_ms"),
            }
        )
    times = sorted(row["elapsed_ms"] for row in rows if row["elapsed_ms"] is not None)
    return {
        "cases": rows,
        "passed": bool(rows) and all(row["passed"] for row in rows),
        "pass_rate": sum(row["passed"] for row in rows) / len(rows) if rows else 0.0,
        "groups": [
            {
                **group,
                "passed_cases": sum(
                    row["passed"] for row in rows if row["journey"] == group["journey"]
                ),
            }
            for group in result["groups"]
        ],
        "p50_ms": times[math.ceil(len(times) * 0.5) - 1] if times else None,
        "p95_ms": times[math.ceil(len(times) * 0.95) - 1] if times else None,
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", choices=("bedrock", "gemini"))
    parser.add_argument("--journey", action="append", choices=JOURNEYS)
    parser.add_argument(
        "--live-retrieval", action="store_true", help="Run against local Ollama and Qdrant."
    )
    parser.add_argument("--output", type=Path, help="Write JSON to a new file; defaults to stdout.")
    args = parser.parse_args(argv)
    if args.journey and not args.provider:
        parser.error("--journey requires --provider")
    if args.output and args.output.exists():
        parser.error("output file already exists")

    try:
        dataset = load_dataset()
        retrieval = evaluate_baselines(dataset)
        constrained = retrieval["baselines"]["lexical_hard_filters"]["query_metrics"]
        retrieval["passed"] = all(
            not (row["filter_violation_count"] or row["lifecycle_exclusion_violations"])
            for row in constrained.values()
        )
        retrieval["query_count"] = len(dataset["queries"])
        cv = evaluate_offline_cv()
        cases = build_cases()
        selected = tuple(dict.fromkeys(args.journey or (case["journey"] for case in cases)))
        validate_application_dataset(cases, minimum_cases_per_journey=0)
        if set(selected) - {case["journey"] for case in cases}:
            parser.error("selected journey has no built-in cases")
        report: dict[str, Any] = {
            "schema_version": "ai-eval-v1",
            "retrieval_baselines": retrieval,
            "offline_cv": cv,
            "live_retrieval": {"status": "not_requested"},
            "hosted": {"status": "not_requested", "available_cases": len(cases)},
            "limitations": [
                "Retrieval baselines are lexical; they do not measure live vector search.",
                "Hosted generation uses prepared synthetic context, not deployed endpoints.",
                "Fixture assertions are regressions, not a human quality score or release gate.",
            ],
        }
        passed = retrieval["passed"] and cv["passed"]
        if args.live_retrieval:
            from talentpulse_ai.scripts.evaluation.live_job_search import (
                LiveEvaluationConfig,
                run_live_evaluation,
            )

            live = run_live_evaluation(LiveEvaluationConfig())
            report["live_retrieval"] = live
            passed = passed and live["status"] == "completed"
        if args.provider:
            try:
                provider, model = _live_provider(args.provider)
            except Exception:
                print("Unable to initialize the selected provider.", file=sys.stderr)
                return 2
            result = evaluate_application_journeys(
                cases, lambda: provider, provider_name=args.provider, journeys=selected
            )
            hosted = _hosted_metrics(result, cases)
            hosted.update(status="completed", provider=args.provider, model=model)
            report["hosted"] = hosted
            passed = passed and hosted["passed"]
        report["passed"] = bool(passed)
        if args.output:
            with args.output.open("x", encoding="utf-8") as handle:
                json.dump(report, handle, ensure_ascii=False, indent=2)
                handle.write("\n")
            print(f"AI evaluation {'passed' if passed else 'failed'}: {args.output}")
        else:
            print(json.dumps(report, ensure_ascii=False, indent=2))
    except (OSError, TypeError, ValueError):
        print("AI evaluation rejected configuration, fixture, or output.", file=sys.stderr)
        return 2
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
