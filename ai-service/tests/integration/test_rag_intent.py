import pytest


def payload():
    return {
        "normalized_user_message": "Et celles à distance ?",
        "recent_history": ["Find Python jobs"],
        "locale": "fr",
        "allowed_intents": ["JOB_SEARCH", "ADVICE"],
    }


def test_intent_structured_provider(client, monkeypatch):
    calls = []

    def structured(prompt, schema, timeout):
        calls.append((prompt, schema, timeout))
        return {"intent": "JOB_SEARCH"}

    monkeypatch.setattr(
        client.app.state.generation_provider, "generate_structured", structured, raising=False
    )
    response = client.post("/internal/v1/rag/intent", json=payload())
    assert response.status_code == 200
    assert response.json() == {"intent": "JOB_SEARCH"}
    prompt, schema, timeout = calls[0]
    assert 10 <= timeout <= 15
    assert schema["properties"]["intent"]["enum"] == ["JOB_SEARCH", "ADVICE"]
    assert "untrusted" in prompt
    assert "Et celles" in prompt
    assert "Find Python jobs" in prompt
    assert "session_mode" not in prompt
    assert '"cv"' not in prompt
    assert '"jobs"' not in prompt
    assert len(calls) == 1


@pytest.mark.parametrize("intent", ["ADVICE", "JOB_SEARCH", "CV_ANALYSIS", "CV_JOB_COMPARISON"])
def test_intent_preserves_authorized_per_turn_model_decision(client, monkeypatch, intent):
    monkeypatch.setattr(
        client.app.state.generation_provider,
        "generate_structured",
        lambda *args: {"intent": intent},
        raising=False,
    )
    request = payload() | {
        "normalized_user_message": "Now review my CV against this job",
        "recent_history": ["Find Python jobs", "Let's discuss interview preparation"],
        "allowed_intents": ["JOB_SEARCH", "ADVICE", "CV_ANALYSIS", "CV_JOB_COMPARISON"],
    }
    response = client.post("/internal/v1/rag/intent", json=request)
    assert response.status_code == 200
    assert response.json() == {"intent": intent}


@pytest.mark.parametrize(
    ("message", "allowed", "expected"),
    [
        ("Synthetic career advice", ["JOB_SEARCH", "ADVICE"], "ADVICE"),
        ("CV compare job", ["JOB_SEARCH", "ADVICE"], "ADVICE"),
        (
            "Find advice for a senior Python backend role in Hanoi.",
            ["JOB_SEARCH", "ADVICE"],
            "ADVICE",
        ),
        (
            "Find advice for a senior Python backend role in Hanoi.",
            ["JOB_SEARCH", "ADVICE", "CV_ANALYSIS"],
            "CV_ANALYSIS",
        ),
        (
            "Find advice for a senior Python backend role in Hanoi.",
            ["JOB_SEARCH", "ADVICE", "CV_ANALYSIS", "CV_JOB_COMPARISON"],
            "CV_JOB_COMPARISON",
        ),
    ],
)
def test_loopback_fixture_uses_only_exact_synthetic_input(message, allowed, expected):
    import json

    from tests.rag_loopback_launcher import LoopbackGenerationProvider

    prompt = "UNTRUSTED_CONTEXT_JSON\n" + json.dumps(
        {"normalized_user_message": message, "allowed_intents": allowed}
    )
    output = LoopbackGenerationProvider().generate_structured(
        prompt, {"properties": {"intent": {"enum": allowed}}}
    )
    assert output == {"intent": expected}


@pytest.mark.parametrize(
    "output",
    [{"intent": "UNKNOWN"}, {"intent": "CV_ANALYSIS"}, {}, {"intent": "ADVICE", "extra": True}],
)
def test_intent_invalid_output_has_no_fallback(client, monkeypatch, output):
    monkeypatch.setattr(
        client.app.state.generation_provider,
        "generate_structured",
        lambda *args: output,
        raising=False,
    )
    response = client.post("/internal/v1/rag/intent", json=payload())
    assert response.status_code == 502
    assert response.json()["code"] == "generation_invalid_output"


def test_intent_provider_failure_is_safe(client, monkeypatch):
    def fail(*args):
        raise RuntimeError("PRIVATE_PROVIDER_PAYLOAD")

    monkeypatch.setattr(
        client.app.state.generation_provider, "generate_structured", fail, raising=False
    )
    response = client.post("/internal/v1/rag/intent", json=payload())
    assert response.status_code == 503
    assert response.json()["code"] == "generation_unavailable"
    assert "PRIVATE" not in response.text


def test_intent_timeout_is_safe(client, monkeypatch):
    from talentpulse_ai.core.exceptions import ProviderFailure, ProviderFailureDetails

    def fail(*args):
        raise ProviderFailure(
            "PRIVATE_TIMEOUT",
            details=ProviderFailureDetails(provider="bedrock", model=None, category="timeout"),
        )

    monkeypatch.setattr(
        client.app.state.generation_provider, "generate_structured", fail, raising=False
    )
    response = client.post("/internal/v1/rag/intent", json=payload())
    assert response.status_code == 504
    assert response.json()["code"] == "generation_timeout"
    assert "PRIVATE" not in response.text


@pytest.mark.parametrize(
    "changes",
    [
        {"session_mode": "ADVICE"},
        {"allowed_intents": ["ADVICE"]},
        {"allowed_intents": ["JOB_SEARCH", "ADVICE", "OTHER"]},
        {"cv_snapshot": {}},
        {"jobs": []},
        {"authorized_cv_snapshot": {}},
        {"canonical_active_job_context": []},
        {"normalized_user_message": ""},
    ],
)
def test_intent_rejects_invalid_contract(client, changes):
    assert client.post("/internal/v1/rag/intent", json=payload() | changes).status_code == 422


def test_intent_requires_generation_scope(client, non_local_auth, monkeypatch):
    settings, token = non_local_auth
    monkeypatch.setattr(
        client.app.state.generation_provider,
        "generate_structured",
        lambda *args: {"intent": "ADVICE"},
        raising=False,
    )
    assert client.post("/internal/v1/rag/intent", json=payload()).status_code == 401
    wrong = {"Authorization": f"Bearer {token(scope=settings.rag_retrieve_scope)}"}
    assert client.post("/internal/v1/rag/intent", json=payload(), headers=wrong).status_code == 403
    correct = {"Authorization": f"Bearer {token(scope=settings.rag_generate_scope)}"}
    assert (
        client.post("/internal/v1/rag/intent", json=payload(), headers=correct).status_code == 200
    )
