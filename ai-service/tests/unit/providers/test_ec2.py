from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from qdrant_client import QdrantClient

from talentpulse_ai.core.config import Settings, get_settings
from talentpulse_ai.infrastructure.provider_factory import create_provider_bundle
from talentpulse_ai.main import create_app


def ec2_settings(**overrides: object) -> Settings:
    values = {
        "environment": "ec2",
        "auth_required": True,
        "jwt_public_key": "configured-public-key",
        "jwt_issuer": "backend",
        "jwt_audience": "ai",
        "jwt_subject": "backend-service",
        "embedding_provider": "ollama",
        "vector_store_provider": "qdrant",
        "generation_provider": "ollama",
        "qdrant_url": "http://qdrant:6333",
        "qdrant_collection": "jobs_ec2_v1",
        "qdrant_alias": "jobs_ec2",
        "qdrant_index_version": "ec2-v1",
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


@pytest.mark.parametrize(
    "embedding,generation",
    [
        ("ollama", "ollama"),
        ("ollama", "bedrock"),
        ("ollama", "gemini"),
        ("cohere", "bedrock"),
        ("cohere", "gemini"),
    ],
)
def test_ec2_factory_and_composition_root_allow_real_providers(monkeypatch, embedding, generation):
    monkeypatch.setattr(
        "talentpulse_ai.infrastructure.provider_factory.boto3.client", lambda *a, **kw: object()
    )
    settings = ec2_settings(
        embedding_provider=embedding,
        generation_provider=generation,
        bedrock_region="us-east-1",
        bedrock_model="test-model",
        gemini_api_key=SecretStr("test-only-key"),
    )
    bundle = create_provider_bundle(settings, qdrant_client=object())
    application = create_app(
        settings,
        embedding_provider=bundle.embedding,
        vector_retriever=bundle.retriever,
        generation_provider=bundle.generation,
    )
    application.dependency_overrides[get_settings] = lambda: settings
    with TestClient(application) as client:
        assert client.get("/health/ready").status_code == 200
        assert client.post("/internal/v1/rag/retrieve", json={}).status_code == 401
        application.state.vector_provider.collection_alias = "wrong"
        assert client.get("/health/ready").status_code == 503


@pytest.mark.parametrize("environment", ["ec2", "demo", "production"])
def test_nonlocal_modes_reject_deterministic_and_disabled_auth(environment):
    with pytest.raises(RuntimeError):
        create_app(ec2_settings(environment=environment, auth_required=False))
    with pytest.raises(RuntimeError):
        create_app(ec2_settings(environment=environment, embedding_provider="deterministic"))
    with pytest.raises(RuntimeError):
        create_app(ec2_settings(environment=environment, jwt_secret="not-asymmetric"))


@pytest.mark.parametrize("field", ["jwt_public_key", "jwt_issuer", "jwt_audience", "jwt_subject"])
def test_ec2_requires_complete_nonlocal_service_identity(field):
    with pytest.raises(RuntimeError, match="asymmetric JWT configuration"):
        create_app(ec2_settings(**{field: None}))


@pytest.mark.parametrize(
    "url",
    ["http://qdrant:6334", "http://qdrant:6333/", "http://other:6333", "http://qdrant:6333?x=1"],
)
def test_ec2_rejects_other_plaintext_qdrant_endpoints(url):
    with pytest.raises(RuntimeError, match="Qdrant URL"):
        create_provider_bundle(ec2_settings(qdrant_url=url), qdrant_client=object())


@pytest.mark.parametrize("environment", ["demo", "production"])
def test_cloud_modes_still_reject_internal_http(environment):
    with pytest.raises(RuntimeError, match="HTTPS"):
        create_provider_bundle(
            ec2_settings(
                environment=environment,
                embedding_provider="cohere",
                generation_provider="bedrock",
                bedrock_region="us-east-1",
                bedrock_model="test-model",
            ),
            bedrock_client=object(),
            qdrant_client=object(),
        )


def test_local_smoke_uses_deterministic_models_and_qdrant():
    settings = ec2_settings(
        environment="local", embedding_provider="deterministic", generation_provider="deterministic"
    )
    client = QdrantClient(":memory:")
    try:
        bundle = create_provider_bundle(settings, qdrant_client=client)
        assert bundle.embedding.provider_name == "deterministic"
        assert bundle.retriever.provider_name == "qdrant"
        assert callable(bundle.generation.generate)
    finally:
        client.close()


@pytest.mark.parametrize(
    "subject,scope,status",
    [
        ("talentpulse-backend", "rag:retrieve", 200),
        ("other-service", "rag:retrieve", 401),
        (None, "rag:retrieve", 401),
        ("talentpulse-backend", "rag:generate", 403),
    ],
)
def test_ec2_preserves_service_jwt_subject_and_scope(
    client, non_local_auth, valid_rag_retrieve_payload, subject, scope, status
):
    settings, token = non_local_auth
    settings.environment = "ec2"
    response = client.post(
        "/internal/v1/rag/retrieve",
        json=valid_rag_retrieve_payload,
        headers={"Authorization": f"Bearer {token(subject=subject, scope=scope)}"},
    )
    assert response.status_code == status
