import json
from uuid import uuid4

from fastapi.testclient import TestClient

from talentpulse_ai.core.config import Settings, get_settings
from talentpulse_ai.infrastructure.llm.deterministic import DeterministicGenerationProvider
from talentpulse_ai.infrastructure.vectorstore.memory import InMemoryVectorRetriever
from talentpulse_ai.main import create_app
from talentpulse_ai.modules.cv_analysis.evidence import EvidenceService
from talentpulse_ai.modules.cv_analysis.matching import MatchService


def test_embedding_failure_preserves_degraded_match_contract(
    client, valid_match_payload, monkeypatch
) -> None:
    from talentpulse_ai.core.exceptions import ProviderFailure, ProviderFailureDetails

    calls = []

    def fail(*args, **kwargs):
        calls.append(True)
        raise ProviderFailure(
            "SYNTHETIC_PRIVATE_PROVIDER_MESSAGE",
            details=ProviderFailureDetails(
                provider="cohere",
                model="synthetic-model",
                category="rate_limited",
                provider_status=429,
                provider_code="SyntheticQuotaExceeded",
            ),
        )

    monkeypatch.setattr(client.app.state.embedding_provider, "embed_query", fail)
    response = client.post("/internal/v1/cv/match", json=valid_match_payload)

    assert calls
    assert response.status_code == 200
    body = response.json()
    assert body["degraded"] is True
    assert "semantic" not in body["components"]
    for key, value in valid_match_payload["identity"].items():
        assert body[key] == value
    for key in (
        "cv_id",
        "job_id",
        "content_hash",
        "content_version",
        "job_source_version",
        "idempotency_key",
        "locale",
    ):
        assert body[key] == valid_match_payload[key]
    for internal in (
        "ai_provider_failure",
        "SYNTHETIC_PRIVATE_PROVIDER_MESSAGE",
        "category",
        "provider_status",
        "provider_code",
        "provider_message",
        "SyntheticQuotaExceeded",
        "synthetic-model",
    ):
        assert internal not in response.text


def test_legacy_match_omits_assessment(client, valid_match_payload):
    response = client.post("/internal/v1/cv/match", json=valid_match_payload)
    assert response.status_code == 200
    assert "assessment" not in response.json()


def test_evidence_response_keeps_nested_nulls_and_skips_legacy_scoring(
    client, valid_match_payload, monkeypatch
):
    def forbidden(*args, **kwargs):
        raise AssertionError("evidence flow must not invoke legacy embedding scoring")

    monkeypatch.setattr(client.app.state.embedding_provider, "embed_query", forbidden)
    monkeypatch.setattr(
        client.app.state, "matching_service", MatchService(evidence_service=EvidenceService())
    )
    valid_match_payload["evidence_input"] = {"cv_text": "Python", "jd_text": "Required Python"}
    response = client.post("/internal/v1/cv/match", json=valid_match_payload)
    assert response.status_code == 200
    body = response.json()
    assert body["scoring_version"] == "requirement-evidence-v1"
    assert body["overall_score"] == 0
    assert body["assessment"]["required_score"] is None
    assert body["assessment"]["version"] == "requirement-evidence-v1"
    assert body["assessment"]["extraction_degraded"] is True


def test_empty_evidence_returns_degraded_assessment_instead_of_422(
    client, valid_match_payload, monkeypatch
):
    monkeypatch.setattr(
        client.app.state, "matching_service", MatchService(evidence_service=EvidenceService())
    )
    for evidence_input in (
        {"cv_text": "", "jd_text": "Required Python"},
        {"cv_text": "Python", "jd_text": ""},
    ):
        payload = {**valid_match_payload, "evidence_input": evidence_input}
        response = client.post("/internal/v1/cv/match", json=payload)

        assert response.status_code == 200
        body = response.json()
        assert body["overall_score"] == 0
        assert body["assessment"]["required_score"] is None
        assert body["assessment"]["extraction_degraded"] is True


def test_evidence_exact_quotes_and_nullable_cv_excerpt_serialize(
    client, valid_match_payload, monkeypatch
):
    class Provider:
        def generate(self, prompt):
            raise AssertionError("structured only")

        def generate_structured(self, prompt, schema, timeout=None):
            return {
                "requirements": [
                    {
                        "kind": "skill",
                        "subject": "Python",
                        "min_years": None,
                        "priority": "required",
                        "jd_excerpt": "Required Python",
                    }
                ]
            }

    monkeypatch.setattr(
        client.app.state,
        "matching_service",
        MatchService(evidence_service=EvidenceService(Provider())),
    )
    valid_match_payload["evidence_input"] = {"cv_text": "Java", "jd_text": "Required Python"}
    response = client.post("/internal/v1/cv/match", json=valid_match_payload)
    assert response.status_code == 200
    assessment = response.json()["assessment"]
    assert assessment["criteria"][0]["cv_excerpt"] is None
    assert assessment["criteria"][0]["jd_excerpt"] == "Required Python"
    assert assessment["criteria"][0]["status"] == "unknown"


def test_evidence_text_limit(client, valid_match_payload):
    valid_match_payload["evidence_input"] = {"cv_text": "x" * 100_001, "jd_text": "Required Python"}
    assert client.post("/internal/v1/cv/match", json=valid_match_payload).status_code == 422


def test_analysis_provider_failure_preserves_controlled_error(client, monkeypatch) -> None:
    from unittest.mock import Mock

    from tests.unit.cv_analysis.test_analysis import payload

    from talentpulse_ai.core.exceptions import ProviderFailure, ProviderFailureDetails
    from talentpulse_ai.infrastructure.llm.ollama import OllamaGenerationAdapter

    calls = []

    def fail(*args, **kwargs):
        calls.append(True)
        raise ProviderFailure(
            "SYNTHETIC_PRIVATE_PROVIDER_MESSAGE",
            details=ProviderFailureDetails(
                provider="gemini",
                model="synthetic-model",
                category="rate_limited",
                provider_status=429,
                provider_code="SyntheticQuotaExceeded",
            ),
        )

    provider = Mock(spec=OllamaGenerationAdapter)
    provider.generate_structured.side_effect = fail
    monkeypatch.setattr(client.app.state.match_analysis_service, "provider", provider)
    response = client.post("/internal/v1/cv/match-analysis", json=payload())

    assert calls
    assert response.status_code == 502
    assert response.json() == {
        "code": "analysis_provider_failed",
        "message": "Analysis generation failed.",
    }


def test_hosted_analysis_keeps_response_contract_and_rejects_unsupported_evidence(
    client, monkeypatch
) -> None:
    from tests.unit.cv_analysis.test_analysis import output, payload

    from talentpulse_ai.modules.cv_analysis.schemas import MatchAnalysisRequest

    class HostedProvider:
        provider_name = "gemini"
        model_name = "synthetic-gemini"

        def __init__(self, result):
            self.result = result

        def generate_structured(self, prompt, schema, timeout=None, *, num_predict=None):
            return self.result

    raw_request = payload()
    request = MatchAnalysisRequest.model_validate(raw_request)
    provider = HostedProvider(output(request))
    monkeypatch.setattr(client.app.state.match_analysis_service, "provider", provider)
    response = client.post("/internal/v1/cv/match-analysis", json=raw_request)

    assert response.status_code == 200
    assert response.json()["identity"] == raw_request["identity"]
    assert response.json()["analysis_version_key"] == "a" * 64
    assert response.json()["narrative_version"] == "match-narrative-v1"
    assert response.json()["source"] == "llm"

    invalid = output(request)
    invalid["strengths"][0]["evidence"] = ["g0"]
    monkeypatch.setattr(
        client.app.state.match_analysis_service, "provider", HostedProvider(invalid)
    )
    rejected = client.post("/internal/v1/cv/match-analysis", json=raw_request)
    assert rejected.status_code == 502
    assert rejected.json()["code"] == "invalid_analysis_output"


class SpyEmbedding:
    dimensions = 4
    model_name = "deterministic-match-v1"

    def __init__(self) -> None:
        self.queries: list[str] = []

    def embed_query(self, text: str) -> list[float]:
        self.queries.append(text)
        return [1.0, 0.0, 0.0, 0.0]


def test_bedrock_profile_extracts_cv_and_jd_separately(valid_match_payload, monkeypatch):
    requests = []

    class BedrockClient:
        def converse(self, **request):
            requests.append(request)
            prompt = request["messages"][0]["content"][0]["text"]
            if "UNTRUSTED_CV_JSON" in prompt:
                assert "Required 3 years Python" not in prompt
                assert "person@example.com" not in prompt
                output = {
                    "facts": [{"kind": "duration", "value": "Python", "excerpt": "Python: 2 years"}]
                }
            else:
                assert "Python: 2 years" not in prompt
                output = {
                    "requirements": [
                        {
                            "kind": "min_years",
                            "subject": "Python",
                            "priority": "required",
                            "jd_excerpt": "Required 3 years Python",
                            "min_years": 3,
                        }
                    ]
                }
            return {"output": {"message": {"content": [{"text": json.dumps(output)}]}}}

    monkeypatch.setattr(
        "talentpulse_ai.main.create_bedrock_client_with_timeout",
        lambda region, timeout: BedrockClient(),
    )
    settings = Settings(
        environment="test",
        auth_required=False,
        generation_provider="bedrock",
        bedrock_region="us-east-1",
        bedrock_model="amazon.nova-lite-v1:0",
    )
    application = create_app(
        settings,
        embedding_provider=SpyEmbedding(),
        vector_retriever=InMemoryVectorRetriever(dimensions=4),
        generation_provider=DeterministicGenerationProvider(),
    )
    application.dependency_overrides[get_settings] = lambda: settings
    valid_match_payload["evidence_input"] = {
        "cv_text": "Python: 2 years\nperson@example.com",
        "jd_text": "Required 3 years Python",
    }
    with TestClient(application) as client:
        response = client.post("/internal/v1/cv/match", json=valid_match_payload)

    assert response.status_code == 200, response.text
    assert response.json()["assessment"]["required"]["not_met"] == 1
    assert [request["modelId"] for request in requests] == ["global.moonshotai.kimi-k3.1"] * 2
    assert all("outputConfig" in request for request in requests)


def test_match_route_uses_composition_root_embedding_provider() -> None:
    valid_match_payload: dict[str, object] = {
        "identity": {
            "request_id": str(uuid4()),
            "trace_id": str(uuid4()),
            "operation_attempt_id": str(uuid4()),
        },
        "cv_id": str(uuid4()),
        "job_id": str(uuid4()),
        "content_hash": "a" * 64,
        "content_version": "cv-content-v1",
        "job_source_version": "job-source-v1",
        "idempotency_key": "cv-match:test:cv-content-v1:job-source-v1",
        "locale": "en",
        "candidate": {
            "skills": ["Python", "PostgreSQL"],
            "years_experience": 4.0,
            "level": "mid",
            "location": "Hanoi",
            "work_modes": ["hybrid"],
        },
        "job": {
            "required_skills": ["python", "Docker"],
            "preferred_skills": ["PostgreSQL"],
            "min_years_experience": 3.0,
            "level": "mid",
            "location": "Hanoi",
        },
    }
    settings = Settings(auth_required=False)
    embedding = SpyEmbedding()
    application = create_app(
        settings,
        embedding_provider=embedding,
        vector_retriever=InMemoryVectorRetriever(dimensions=4),
        generation_provider=DeterministicGenerationProvider(),
    )
    application.dependency_overrides[get_settings] = lambda: settings

    try:
        with TestClient(application) as client:
            response = client.post("/internal/v1/cv/match", json=valid_match_payload)
    finally:
        application.dependency_overrides.clear()

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["degraded"] is False
    assert body["semantic_component_version"] == "deterministic-match-v1"
    assert body["components"]["semantic"]["available"] is True
    assert len(embedding.queries) == 2
