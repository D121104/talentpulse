from __future__ import annotations

import pytest
from tests.unit.cv_analysis.test_analysis import output, payload

from talentpulse_ai.core.exceptions import ServiceError
from talentpulse_ai.modules.cv_analysis.analysis import MatchAnalysisService
from talentpulse_ai.modules.cv_analysis.schemas import MatchAnalysisRequest


class HostedStructuredProvider:
    provider_name = "gemini"
    model_name = "synthetic-gemini"

    def __init__(self, value: object) -> None:
        self.value = value
        self.schema: dict[str, object] | None = None

    def generate_structured(self, prompt, schema, timeout=None, *, num_predict=None):
        self.schema = schema
        return self.value


class RepairingStructuredProvider:
    provider_name = "bedrock"
    model_name = "global.moonshotai.kimi-k3.1"

    def __init__(self, *values: object) -> None:
        self.values = list(values)
        self.calls: list[tuple[str, dict[str, object]]] = []

    def generate_structured(self, prompt, schema, timeout=None, *, num_predict=None):
        self.calls.append((prompt, schema))
        return self.values.pop(0)


class HostedTextProvider:
    provider_name = "bedrock"
    model_name = "amazon.nova-lite-v1:0"

    def __init__(self, value: object) -> None:
        self.value = value
        self.prompt: str | None = None

    def generate(self, prompt: str) -> object:
        self.prompt = prompt
        return self.value


def test_hosted_structured_provider_keeps_full_narrative_validation() -> None:
    request = MatchAnalysisRequest.model_validate(payload())
    provider = HostedStructuredProvider(output(request))

    response = MatchAnalysisService(provider).analyze(request)

    assert response.source == "llm"
    assert provider.schema is not None
    assert (
        "g0"
        in provider.schema["properties"]["points_to_verify"]["items"]["properties"]["evidence"][
            "items"
        ]["enum"]
    )


def test_structured_invalid_shape_gets_one_schema_guided_repair() -> None:
    request = MatchAnalysisRequest.model_validate(payload())
    malformed = {"private_output_marker": "do not copy this value"}
    provider = RepairingStructuredProvider(malformed, output(request))

    response = MatchAnalysisService(provider).analyze(request)

    assert response.source == "llm"
    assert len(provider.calls) == 2
    first_prompt, first_schema = provider.calls[0]
    repair_prompt, repair_schema = provider.calls[1]
    assert "private_output_marker" not in first_prompt
    assert "private_output_marker" not in repair_prompt
    assert "did not match the required response structure" in repair_prompt
    assert first_schema == repair_schema


def test_unstructured_provider_is_not_used_for_match_analysis() -> None:
    request = MatchAnalysisRequest.model_validate(payload())
    provider = HostedTextProvider(output(request))

    with pytest.raises(ServiceError) as exc:
        MatchAnalysisService(provider).analyze(request)

    assert exc.value.code == "analysis_provider_unavailable"
    assert provider.prompt is None


def test_hosted_provider_invalid_evidence_is_rejected_after_generation() -> None:
    request = MatchAnalysisRequest.model_validate(payload())
    candidate = output(request)
    candidate["strengths"][0]["evidence"] = ["g0"]
    provider = HostedStructuredProvider(candidate)

    with pytest.raises(ServiceError, match="validation"):
        MatchAnalysisService(provider).analyze(request)


def test_hosted_provider_malformed_schema_output_is_rejected() -> None:
    request = MatchAnalysisRequest.model_validate(payload())
    provider = HostedStructuredProvider({"summary": "not an object"})

    with pytest.raises(ServiceError, match="validation"):
        MatchAnalysisService(provider).analyze(request)
