import json
from pathlib import Path

from talentpulse_ai.scripts.evaluation import run_ai_eval


def test_default_eval_uses_no_hosted_provider(monkeypatch, tmp_path: Path) -> None:
    def unexpected_provider(_name: str) -> None:
        raise AssertionError("offline evaluation must not initialize a hosted provider")

    monkeypatch.setattr(run_ai_eval, "_live_provider", unexpected_provider)
    path = tmp_path / "report.json"

    assert run_ai_eval.main(["--output", str(path)]) == 0

    report = json.loads(path.read_text())
    assert report["passed"] is True
    assert report["retrieval_baselines"]["query_count"] > 0
    assert report["offline_cv"]["cases"]
    assert report["hosted"]["available_cases"] > 0
    assert report["hosted"]["status"] == "not_requested"
    assert report["live_retrieval"]["status"] == "not_requested"


def test_hosted_eval_reports_failed_gold_checks_without_response(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(run_ai_eval, "_live_provider", lambda _name: (object(), "mock-model"))

    def fake_journeys(cases, _provider_factory, *, provider_name, journeys):
        assert provider_name == "bedrock"
        assert journeys == ("CAREER_CHAT_AGENT",)
        case = next(case for case in cases if case["journey"] == journeys[0])
        return {
            "groups": [],
            "results": [
                {
                    "case_id": case["id"],
                    "journey": case["journey"],
                    "outcome": "application_completed",
                    "elapsed_ms": 42,
                    "response": {"raw": "Do not put this in the report"},
                }
            ],
        }

    monkeypatch.setattr(run_ai_eval, "evaluate_application_journeys", fake_journeys)
    path = tmp_path / "report.json"

    assert (
        run_ai_eval.main(
            ["--provider", "bedrock", "--journey", "CAREER_CHAT_AGENT", "--output", str(path)]
        )
        == 1
    )

    serialized = path.read_text()
    report = json.loads(serialized)
    assert not report["passed"]
    assert report["hosted"]["cases"][0]["failed_checks"]
    assert report["hosted"]["p95_ms"] == 42
    assert "Do not put this in the report" not in serialized


def test_gold_matching_requires_fields_and_checks_answer_text() -> None:
    actual = {"nested": {"actual": None, "extra": True}, "answer_blocks": [{"text": "A Matrix"}]}
    assert run_ai_eval._mismatches(actual, {"nested": {"actual": None}}) == []
    assert run_ai_eval._mismatches(actual, {"nested": {"missing": None}}) == ["nested.missing"]
    assert run_ai_eval._mismatches(actual, {"answer_contains": ["matrix"]}) == []
    assert run_ai_eval._mismatches(actual, {"answer_excludes": ["MATRIX"]}) == ["answer_excludes"]
