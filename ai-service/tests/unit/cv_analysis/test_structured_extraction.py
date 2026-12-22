from collections.abc import Mapping

import pytest
from pydantic import ValidationError
from tests.parser_fixtures import docx_content, parse_payload

from talentpulse_ai.core.exceptions import ServiceError
from talentpulse_ai.modules.cv_analysis.cv_facts import CVFactExtractor
from talentpulse_ai.modules.cv_analysis.evidence import EvidenceService
from talentpulse_ai.modules.cv_analysis.extraction import CVStructuredExtractor, mask_cv_contacts
from talentpulse_ai.modules.cv_analysis.schemas import EvidenceInput, GroundedFact, JobProfile


class StructuredProvider:
    provider_name = "gemini"

    def __init__(self, facts=None, *, fail=False):
        self.facts = facts or []
        self.fail = fail
        self.prompt = ""

    def generate(self, prompt: str) -> str:
        raise AssertionError("no unstructured fallback")

    def generate_structured(
        self, prompt: str, schema: Mapping[str, object], timeout: float, **kwargs: object
    ) -> object:
        self.prompt = prompt
        assert timeout == 25
        assert kwargs["num_predict"] == 12_000
        if self.fail:
            raise RuntimeError("SENSITIVE provider payload")
        return {"facts": self.facts}


def fact(kind="skill", value="Python", excerpt="Built Python services"):
    return {"kind": kind, "value": value, "excerpt": excerpt}


def test_grounded_structured_extraction_and_contact_redaction(caplog):
    provider = StructuredProvider([fact()])
    text = (
        "Jane Example\nName: Jane Example\nEmail: jane@example.com\n"
        "Phone: +84 912 345 678\nAddress: Private lane\n"
        "https://private.example/cv\nBuilt Python services"
    )
    rows = CVStructuredExtractor(provider).extract(text)
    assert rows == [GroundedFact(**fact())]
    assert rows[0].excerpt in text
    assert "Jane Example" not in provider.prompt
    for private in ["jane@example.com", "+84 912 345 678", "Private lane", "private.example"]:
        assert private not in provider.prompt
    assert "UNTRUSTED" in provider.prompt
    assert "Jane Example" not in caplog.text
    assert len(mask_cv_contacts(text)) == len(text)


def test_redacts_unlabelled_header_name_address_and_birth_date_before_provider():
    provider = StructuredProvider([fact()])
    text = "CURRICULUM VITAE\nJane Example\n12 Private Lane\n14/02/1990\nBuilt Python services"

    rows = CVStructuredExtractor(provider).extract(text)

    assert rows == [GroundedFact(**fact())]
    for private in ["Jane Example", "Private Lane", "14/02/1990"]:
        assert private not in provider.prompt
    assert "Built Python services" in provider.prompt


def test_matching_fallback_uses_the_same_pii_redaction():
    provider = StructuredProvider([fact()])
    text = "CURRICULUM VITAE\nJane Example\n12 Private Lane\n14/02/1990\nBuilt Python services"

    def generate(prompt, schema, timeout):
        provider.prompt = prompt
        return {"facts": [fact()]}

    facts = CVFactExtractor(generate).extract(text, namespace="cv-v1", timeout=25)

    assert facts is not None
    for private in ["Jane Example", "Private Lane", "14/02/1990"]:
        assert private not in provider.prompt


def test_expands_model_quote_to_negated_source_clause_before_matching():
    extracted = CVStructuredExtractor(StructuredProvider([fact(excerpt="Python")])).extract(
        "Candidate profile\nNo experience with Python"
    )
    source = EvidenceInput(
        cv_text=extracted[0].excerpt,
        jd_text="Required: Python",
        cv_facts=extracted,
    )

    result = EvidenceService().evaluate(
        source,
        JobProfile(),
        {
            "requirements": [
                {
                    "kind": "skill",
                    "subject": "Python",
                    "priority": "required",
                    "jd_excerpt": "Required: Python",
                    "min_years": None,
                }
            ]
        },
    )

    assert extracted[0].excerpt == "No experience with Python"
    assert result.criteria[0].status == "unknown"


@pytest.mark.parametrize(
    "rows",
    [
        [fact(excerpt="Invented Python services")],
        [fact(value="Rust")],
        [fact(), fact(excerpt="fabricated Python")],
        [fact()] * 61,
        [fact(value="P" * 101)],
    ],
)
def test_invalid_fabricated_or_excessive_facts_reject_entire_parse(rows):
    with pytest.raises(ServiceError) as error:
        CVStructuredExtractor(StructuredProvider(rows)).extract("Profile\nBuilt Python services")
    assert error.value.code == "cv_parse_unavailable"
    assert error.value.status_code == 503


@pytest.mark.parametrize("provider", [None, StructuredProvider(fail=True)])
def test_provider_unavailable_failure_is_explicit_and_safe(provider, caplog):
    with pytest.raises(ServiceError) as error:
        CVStructuredExtractor(provider).extract("Profile\nBuilt Python services")
    assert error.value.code == "cv_parse_unavailable"
    assert "SENSITIVE" not in str(error.value) + caplog.text


@pytest.mark.parametrize(
    "kind",
    [
        "skill",
        "duration",
        "role",
        "project",
        "date_range",
        "education",
        "certificate",
        "language",
        "other",
    ],
)
def test_all_contract_fact_kinds(kind):
    assert GroundedFact(**fact(kind=kind)).kind == kind


def test_parse_api_returns_grounded_versioned_facts(client, settings, monkeypatch):
    settings.max_upload_bytes = 100_000
    provider = StructuredProvider(
        [
            fact(),
            fact("education", "BSc", "BSc Computer Science"),
            fact("role", "Engineer", "Backend Engineer"),
            fact("certificate", "AWS", "AWS Certificate"),
        ]
    )
    monkeypatch.setattr(
        client.app.state, "cv_structured_extractor", CVStructuredExtractor(provider)
    )
    response = client.post(
        "/internal/v1/cv/parse",
        json=parse_payload(
            docx_content(
                [
                    (line, "Normal")
                    for line in [
                        "Candidate",
                        "Built Python services",
                        "BSc Computer Science",
                        "Backend Engineer",
                        "AWS Certificate",
                    ]
                ]
            ),
            filename="resume.docx",
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
    )
    assert response.status_code == 200
    body = response.json()
    assert body["skills"] == ["Python"]
    assert body["education"] == ["BSc Computer Science"]
    assert body["experience"] == ["Backend Engineer"]
    assert body["certificates"] == ["AWS Certificate"]
    assert body["parser_version"] == "llm-facts-v2"
    assert all(row["excerpt"] in body["extracted_text"] for row in body["grounded_facts"])


def test_parse_api_provider_unavailable_never_uses_regex(client, settings, monkeypatch):
    settings.max_upload_bytes = 100_000
    monkeypatch.setattr(client.app.state, "cv_structured_extractor", CVStructuredExtractor())
    response = client.post(
        "/internal/v1/cv/parse",
        json=parse_payload(
            docx_content([("Skills", "Normal"), ("Python", "Normal")]),
            filename="resume.docx",
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
    )
    assert response.status_code == 503
    assert response.json()["code"] == "cv_parse_unavailable"


@pytest.mark.parametrize("rows,expected", [([], "unknown"), ([fact()], "met")])
def test_matching_uses_only_persisted_facts(rows, expected):
    source = EvidenceInput(
        cv_text="Profile\nBuilt Python services\nRust", jd_text="Required: Python", cv_facts=rows
    )
    result = EvidenceService().evaluate(
        source,
        JobProfile(),
        {
            "requirements": [
                {
                    "kind": "skill",
                    "subject": "Python",
                    "priority": "required",
                    "jd_excerpt": "Required: Python",
                    "min_years": None,
                }
            ]
        },
    )
    assert result.criteria[0].status == expected


def test_assessment_uses_persisted_facts_without_reextracting_cv():
    calls = []

    class JDProvider:
        provider_name = "gemini"

        def generate_structured(self, prompt, schema, timeout=None):
            return {
                "requirements": [
                    {
                        "kind": "skill",
                        "subject": "Python",
                        "priority": "required",
                        "jd_excerpt": "Required: Python",
                        "min_years": None,
                    }
                ]
            }

    def unexpected_cv_extraction(prompt, schema, timeout):
        calls.append(prompt)
        raise AssertionError("persisted CV facts must be reused")

    source = EvidenceInput(
        cv_text="Built Python services",
        jd_text="Required: Python",
        cv_facts=[fact()],
    )
    result = EvidenceService(
        JDProvider(), cv_facts=CVFactExtractor(unexpected_cv_extraction)
    ).assess(source, JobProfile())

    assert result.criteria[0].status == "met"
    assert result.required_score == 1
    assert calls == []


def test_persisted_facts_reject_fabricated_quotes_and_null():
    with pytest.raises(ValidationError):
        EvidenceInput(cv_text="Python", jd_text="Required: Python", cv_facts=[fact()])
    with pytest.raises(ValidationError):
        EvidenceInput(cv_text="Python", jd_text="Required: Python", cv_facts=None)
