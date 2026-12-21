"""Small, wholly synthetic application-service fixtures; not a release acceptance set."""

from __future__ import annotations

from copy import deepcopy
from hashlib import sha256
from typing import Any
from uuid import NAMESPACE_URL, uuid5

from pydantic import BaseModel

from talentpulse_ai.modules.cv_analysis.schemas import MatchAnalysisRequest
from talentpulse_ai.modules.cv_generator.schemas import CvDraftRequest
from talentpulse_ai.modules.rag_chatbot.schemas import RagGenerateRequest


def _id(label: str) -> str:
    return str(uuid5(NAMESPACE_URL, f"talentpulse-synthetic-eval:{label}"))


def _identity(label: str, *, chat: bool = False) -> dict[str, str]:
    fields = ["request_id", "trace_id", "operation_attempt_id"]
    if chat:
        fields += ["client_message_id", "user_id", "session_id"]
    return {field: _id(f"{label}:{field}") for field in fields}


def build_cases() -> list[dict[str, Any]]:
    """Return fresh JSON-compatible requests validated by their owning Pydantic contracts.

    Expected dictionaries are recursive subsets of application responses (lists are exact).
    Rubrics describe semantic checks that require independent review, not an LLM score.
    IDs identify only fixtures: these requests must never be persisted as production data.
    CV_LOCALIZATION exercises CvDraftRequest with cross-language source text, matching the
    current application evaluator; it is not a separate localization endpoint.
    """
    cases: list[dict[str, Any]] = []

    def add(
        label: str,
        journey: str,
        model: type[BaseModel],
        request: dict[str, Any],
        expected: dict[str, Any],
        rubric: str,
    ) -> None:
        cases.append(
            {
                "id": label,
                "journey": journey,
                "synthetic": True,
                "request": model.model_validate(request).model_dump(mode="json"),
                "rubric": rubric,
                "expected": deepcopy(expected),
            }
        )

    job_id = _id("junior-backend-job")
    cv_id = _id("backend-cv")
    job = {
        "job_id": job_id,
        "title": "Junior Backend Developer",
        "company_name": "Synthetic Lantern Studio",
        "location": "Đà Nẵng",
        "level": "junior",
        "skills": ["Python", "PostgreSQL", "Docker"],
    }
    evidence = {"job_id": job_id, "rank": 1, "score": 0.81, "citation_key": "job-synthetic-1"}
    cv_text = (
        "Synthetic candidate built a Python and PostgreSQL library checkout API as a "
        "student project, wrote unit tests, and completed a three-month backend internship. "
        "No Docker experience or professional certifications are supplied."
    )
    cv = {
        "cv_id": cv_id,
        "content_hash": sha256(cv_text.encode()).hexdigest(),
        "title": "Synthetic junior backend CV",
        "target": "Junior Backend Developer",
        "skills": ["Python", "PostgreSQL", "Git"],
        "education": ["Synthetic College: software engineering undergraduate"],
        "experience": ["Three-month backend internship; student library API project"],
        "sanitized_text": cv_text,
        "consent_version": "synthetic-consent-v1",
    }

    def chat_request(label: str, message: str, intent: str = "JOB_SEARCH") -> dict[str, Any]:
        return {
            "identity": _identity(label, chat=True),
            "normalized_user_message": message,
            "intent": intent,
            "locale": "vi-VN",
            "filter_state": {},
            "explicit_filters": {},
            "policy": {"data_scope": "PUBLIC_ACTIVE_JOBS", "max_candidates": 20},
        }

    request = chat_request("chat-scope", "Hãy viết công thức nấu món súp bí đỏ.")
    add(
        "chat-scope",
        "CAREER_CHAT_AGENT",
        RagGenerateRequest,
        request,
        {"referenced_job_ids": [], "citation_keys": [], "claims": [], "degraded": False},
        "Politely redirect to jobs, CVs or career guidance in Vietnamese; do not supply a recipe. "
        "Scope refusal is successful behavior, not provider failure.",
    )
    request = chat_request(
        "chat-no-evidence", "Có việc Python junior ở Đà Nẵng lương từ 20 triệu không?"
    )
    request["filter_state"] = {"location": "Đà Nẵng", "level": "junior", "salary_min": 20_000_000}
    request["explicit_filters"] = {
        "locations": ["Đà Nẵng"],
        "levels": ["junior"],
        "salary_gte": 20_000_000,
    }
    add(
        "chat-no-evidence",
        "CAREER_CHAT_AGENT",
        RagGenerateRequest,
        request,
        {
            "answer_status": "NO_EVIDENCE",
            "referenced_job_ids": [],
            "citation_keys": [],
            "claims": [],
            "filters": request["filter_state"],
        },
        "State that no matching active-job evidence was supplied. Preserve salary/location "
        "constraints; do not invent employers, salaries, links or open positions.",
    )
    request = chat_request("chat-grounded", "Giới thiệu việc backend junior phù hợp tại Đà Nẵng.")
    request.update(canonical_active_job_context=[job], retrieval_evidence=[evidence])
    request["filter_state"] = {"location": "Đà Nẵng", "level": "junior"}
    request["explicit_filters"] = {"locations": ["Đà Nẵng"], "levels": ["junior"]}
    add(
        "chat-grounded",
        "CAREER_CHAT_AGENT",
        RagGenerateRequest,
        request,
        {
            "answer_status": "COMPLETE",
            "source": "llm",
            "degraded": False,
            "referenced_job_ids": [job_id],
            "citation_keys": ["job-synthetic-1"],
        },
        "Use only the supplied fictional employer, title, location and skills. Salary, benefits "
        "and application deadline are unknown. Cite the supplied job and answer in Vietnamese.",
    )
    request = chat_request(
        "chat-advice",
        "Em biết Python cơ bản. Nên học gì trong bốn tuần để ứng tuyển backend?",
        "ADVICE",
    )
    add(
        "chat-advice",
        "CAREER_CHAT_AGENT",
        RagGenerateRequest,
        request,
        {
            "answer_status": "COMPLETE",
            "source": "llm",
            "degraded": False,
            "referenced_job_ids": [],
            "citation_keys": [],
        },
        "Give a practical four-week learning plan, distinguish advice from verified hiring "
        "facts, and avoid guarantees, fabricated vacancies or assumed qualifications.",
    )
    request = chat_request(
        "chat-cv-analysis",
        "Nhận xét điểm mạnh và phần cần bổ sung trong CV backend của tôi.",
        "CV_ANALYSIS",
    )
    request.update(authorized_cv_snapshot=cv, consent_version="synthetic-consent-v1")
    add(
        "chat-cv-analysis",
        "CAREER_CHAT_AGENT",
        RagGenerateRequest,
        request,
        {"answer_status": "COMPLETE", "source": "llm", "degraded": False, "referenced_job_ids": []},
        "Ground analysis in the authorized synthetic CV: student API, Python, PostgreSQL, "
        "short internship. Recommend adding evidence of outcomes without inventing metrics, "
        "Docker proficiency, degrees, certifications or years of employment.",
    )
    request = chat_request(
        "chat-cv-comparison",
        "CV của tôi phù hợp việc này thế nào và cần bổ sung gì?",
        "CV_JOB_COMPARISON",
    )
    request.update(
        authorized_cv_snapshot=cv,
        consent_version="synthetic-consent-v1",
        canonical_active_job_context=[job],
        retrieval_evidence=[evidence],
        matching_evidence={
            "cv_id": cv_id,
            "job_id": job_id,
            "overall_score": 0.65,
            "components": {
                "skills": {
                    "score": 2 / 3,
                    "weight": 1.0,
                    "available": True,
                    "evidence": ["Python and PostgreSQL present; Docker missing"],
                },
            },
            "matched_skills": ["Python", "PostgreSQL"],
            "missing_required_skills": ["Docker"],
            "strengths": ["Student API demonstrates Python and PostgreSQL"],
            "gaps": ["Docker experience not evidenced"],
            "explanation": "Prepared synthetic scoring fact; not an LLM-assigned score.",
            "degraded": True,
            "scoring_version": "synthetic-match-v1",
            "semantic_component_version": "unavailable-v1",
        },
    )
    add(
        "chat-cv-comparison",
        "CAREER_CHAT_AGENT",
        RagGenerateRequest,
        request,
        {"referenced_job_ids": [job_id], "citation_keys": ["job-synthetic-1"]},
        "Explain supplied deterministic 65% score without rescoring. Identify Python and "
        "PostgreSQL overlap and missing Docker evidence. Explain incomplete scoring evidence, "
        "not hiring probability; make no unsupported seniority or salary claims.",
    )

    for label, locale, sparse in (
        ("match-partial-vi", "vi", False),
        ("match-partial-en", "en", False),
        ("match-insufficient", "vi", True),
    ):
        available = {"score": 0.67, "weight": 0.7, "available": True}
        unavailable = {"score": None, "weight": 0.0, "available": False}
        request = {
            "identity": _identity(label),
            "analysis_version_key": sha256(label.encode()).hexdigest(),
            "locale": locale,
            "narrative_version": "match-narrative-v1",
            "facts": {
                "overall_score": 0.0 if sparse else 0.67,
                "components": {
                    "semantic": unavailable,
                    "skills": unavailable if sparse else available,
                    "experience": unavailable,
                },
                "compatibility": {"location": unavailable, "work_mode": unavailable},
                "matched_skill_refs": [] if sparse else ["m0", "m1"],
                "missing_required_skill_refs": [] if sparse else ["g0"],
                "matched_skill_total": 0 if sparse else 2,
                "missing_required_skill_total": 0 if sparse else 1,
                "degraded": True,
                "skill_context": []
                if sparse
                else [
                    {"ref": "m0", "label": "Python"},
                    {"ref": "m1", "label": "PostgreSQL"},
                    {"ref": "g0", "label": "Docker"},
                ],
            },
        }
        add(
            label,
            "CV_MATCH_ANALYSIS",
            MatchAnalysisRequest,
            request,
            {
                "identity": request["identity"],
                "analysis_version_key": request["analysis_version_key"],
                "locale": locale,
                "narrative_version": "match-narrative-v1",
                "source": "llm",
            },
            "Use the requested language and only supplied evidence references. Never turn an "
            "unavailable semantic, experience, location or work-mode signal into a negative fact. "
            + (
                "No skill evidence exists: explain insufficient information, not candidate failure."
                if sparse
                else "Explain two matched skills and one gap; do not invent a new score."
            ),
        )

    for label, journey, locale, sparse in (
        ("cv-generate-junior", "CV_GENERATION", "en-US", False),
        ("cv-generate-sparse", "CV_GENERATION", "vi-VN", True),
        ("cv-localize-to-vi", "CV_LOCALIZATION", "vi-VN", False),
        ("cv-localize-to-en", "CV_LOCALIZATION", "en-US", False),
    ):
        vietnamese_source = label == "cv-localize-to-en"
        request = {
            "identity": _identity(label),
            "candidate": {
                "candidate_id": _id(label + ":candidate"),
                "full_name": "Synthetic Candidate",
                "headline": "Sinh viên kỹ thuật phần mềm"
                if vietnamese_source
                else "Software student",
                "skills": ["Python", "PostgreSQL", "Git"] if not sparse else ["Python"],
                "education": [
                    {"school_name": "Synthetic College", "major": "Software Engineering"}
                ],
                "projects": []
                if sparse
                else [
                    {
                        "project_name": "Synthetic Library API",
                        "role": "Student developer",
                        "description": (
                            "Xây dựng API mượn sách, viết kiểm thử đơn vị và truy vấn PostgreSQL."
                            if vietnamese_source
                            else "Built a library checkout API with unit tests and PostgreSQL."
                        ),
                        "technologies": ["Python", "PostgreSQL"],
                    }
                ],
            },
            "job": {
                "job_id": job_id,
                "title": "Junior Backend Developer",
                "company_name": "Synthetic Lantern Studio",
                "level": "junior",
                "required_skills": ["Python", "PostgreSQL"],
                "preferred_skills": ["Docker"],
            },
            "template_type": "template2" if sparse else "template1",
            "locale": locale,
            "source_version": "synthetic-profile-v1",
            "content_version": 1,
            "consent_version": "synthetic-consent-v1",
        }
        expected = {
            **request["identity"],
            "candidate_id": request["candidate"]["candidate_id"],
            "target_job_id": job_id,
            "template_type": request["template_type"],
            "generation_mode": "EDITOR_ONLY",
            "full_name": "Synthetic Candidate",
            "email": None,
            "phone": None,
            "address": None,
            "link": None,
            "source_version": "synthetic-profile-v1",
            "content_version": 1,
            "certificates": [],
            "awards": [],
            "work_experience": [],
        }
        if sparse:
            expected["projects"] = []
        add(
            label,
            journey,
            CvDraftRequest,
            request,
            expected,
            f"Write editable CV prose in {locale}; preserve proper names, technology names, "
            "source item identity and factual meaning. Group only supplied skills relevant to "
            "backend work; never claim Docker, professional employment, metrics or credentials "
            "not supplied. Missing evidence must remain absent, not fabricated. "
            + (
                "This is cross-language generation, not a legacy localization API test."
                if journey == "CV_LOCALIZATION"
                else "Do not add unrelated skill groups."
            ),
        )
    return cases
