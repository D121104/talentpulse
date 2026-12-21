"""Synthetic regression checks, not a benchmark of live models or OCR quality."""

from __future__ import annotations

import io
from collections.abc import Callable
from math import isclose
from uuid import UUID

from docx import Document

from talentpulse_ai.core.config import Settings
from talentpulse_ai.core.exceptions import ServiceError
from talentpulse_ai.modules.cv_analysis.matching import MatchService
from talentpulse_ai.modules.cv_analysis.parser import CVParser
from talentpulse_ai.modules.cv_analysis.schemas import (
    CVProfile,
    JobProfile,
    MatchIdentity,
    MatchRequest,
    MatchResponse,
    MediaType,
    WorkMode,
)


def _docx(lines: list[str], *, table: bool = False) -> bytes:
    document = Document()
    if table:
        cells = document.add_table(rows=1, cols=len(lines)).rows[0].cells
        for cell, text in zip(cells, lines, strict=True):
            cell.text = text
    else:
        for line in lines:
            document.add_paragraph(line)
    output = io.BytesIO()
    document.save(output)
    return output.getvalue()


def _match(candidate: CVProfile, job: JobProfile, job_number: int = 2) -> MatchResponse:
    identity = UUID(int=1)
    return MatchService().match(
        MatchRequest(
            identity=MatchIdentity(
                request_id=identity, trace_id=identity, operation_attempt_id=identity
            ),
            cv_id=identity,
            job_id=UUID(int=job_number),
            content_hash="0" * 64,
            content_version="synthetic-v1",
            job_source_version="synthetic-v1",
            idempotency_key=f"offline-cv-{job_number}",
            locale="en",
            candidate=candidate,
            job=job,
        )
    )


def evaluate_offline_cv() -> dict[str, object]:
    """Run real parsing/matching with synthetic data and no configured providers.

    Each case has an id, boolean passed flag and safe summary. Failures do not
    prevent subsequent cases from running. Ranking sorts real match scores; it
    does not evaluate retrieval, hosted inference, semantic embeddings or OCR.
    """
    # model_construct supplies declared defaults without reading .env or process
    # settings. This isolated parser needs no deployment/provider configuration.
    parser = CVParser(Settings.model_construct(cv_ocr_enabled=False))
    cases: list[dict[str, object]] = []

    def run(case_id: str, summary: str, check: Callable[[], bool]) -> None:
        try:
            passed = bool(check())
            detail = summary if passed else f"Failed: {summary}"
        except Exception as exc:
            passed = False
            # Never include exception messages, document text or provider payloads.
            detail = f"{summary} (unexpected {type(exc).__name__})"
        cases.append({"id": case_id, "passed": passed, "summary": detail})

    def english_sections() -> bool:
        result = parser.parse(
            _docx(
                [
                    "Skills",
                    "Python, FastAPI, PostgreSQL",
                    "Education",
                    "BSc Synthetic Computing",
                    "Experience",
                    "Synthetic Backend Engineer",
                    "Certificates",
                    "Synthetic Cloud Certificate",
                ]
            ),
            MediaType.DOCX,
        )
        return (
            result.skills == ["Python", "FastAPI", "PostgreSQL"]
            and result.education == ["BSc Synthetic Computing"]
            and result.experience == ["Synthetic Backend Engineer"]
            and result.certificates == ["Synthetic Cloud Certificate"]
            and not result.warnings
        )

    def vietnamese_table() -> bool:
        result = parser.parse(
            _docx(["Kỹ năng: Python, SQL", "Học vấn: Cử nhân giả lập"], table=True),
            MediaType.DOCX,
        )
        return result.skills == ["Python", "SQL"] and result.education == ["Cử nhân giả lập"]

    def project_boundary() -> bool:
        result = parser.parse(
            _docx(
                [
                    "Skills",
                    "Python",
                    "Personal Projects",
                    "Synthetic dashboard",
                    "Certificates",
                    "Synthetic Certificate",
                ]
            ),
            MediaType.DOCX,
        )
        return (
            result.skills == ["Python"]
            and result.certificates == ["Synthetic Certificate"]
            and bool(result.warnings)
        )

    def rejects(content: bytes, media_type: MediaType, expected: str) -> bool:
        try:
            parser.parse(content, media_type)
        except ServiceError as exc:
            return exc.code == expected
        return False

    def scoring() -> bool:
        result = _match(
            CVProfile(skills=["python"], years_experience=2.0),
            JobProfile(required_skills=["Python", "SQL"], min_years_experience=4.0),
        )
        return (
            isclose(result.overall_score, 0.5)
            and result.matched_skills == ["Python"]
            and result.missing_required_skills == ["SQL"]
            and isclose(result.components["skills"].score, 0.5)
            and isclose(result.components["experience"].score, 0.5)
            and isclose(result.components["skills"].weight, 0.7)
            and isclose(result.components["experience"].weight, 0.3)
            and result.degraded
            and "semantic" not in result.components
        )

    def unknown_skills() -> bool:
        result = _match(CVProfile(), JobProfile(required_skills=["Python"]))
        return (
            result.overall_score == 0.0
            and not result.missing_required_skills
            and not result.matched_skills
            and not result.components["skills"].available
            and result.components["skills"].weight == 0.0
        )

    def ranking() -> bool:
        parsed = parser.parse(_docx(["Skills: Python, SQL"]), MediaType.DOCX)
        candidate = CVProfile(skills=parsed.skills)
        jobs = [(2, ["Java", "Spring"]), (3, ["Python"]), (4, ["Python", "Docker"])]
        results = [
            _match(candidate, JobProfile(required_skills=skills), number) for number, skills in jobs
        ]
        ranked = sorted(results, key=lambda item: (-item.overall_score, str(item.job_id)))
        return [item.job_id.int for item in ranked] == [3, 4, 2] and [
            item.overall_score for item in ranked
        ] == [1.0, 0.5, 0.0]

    def compatibility() -> bool:
        candidate = CVProfile(
            skills=["Python"], location="Synthetic North", work_modes=[WorkMode.REMOTE]
        )
        baseline = _match(candidate, JobProfile(required_skills=["Python"]))
        conflict = _match(
            candidate,
            JobProfile(
                required_skills=["Python"], location="Synthetic South", work_modes=[WorkMode.ONSITE]
            ),
        )
        return baseline.overall_score == conflict.overall_score == 1.0 and all(
            conflict.components[name].available
            and conflict.components[name].score == 0.0
            and conflict.components[name].weight == 0.0
            for name in ("location", "work_mode")
        )

    run("cv-parse-en-docx", "English DOCX structured sections are preserved.", english_sections)
    run("cv-parse-vi-table", "Vietnamese DOCX table sections are extracted.", vietnamese_table)
    run("cv-parse-project-boundary", "Project text does not leak into skills.", project_boundary)
    run(
        "cv-parse-empty",
        "Empty uploads are rejected safely.",
        lambda: rejects(b"", MediaType.DOCX, "empty_file"),
    )
    run(
        "cv-parse-signature",
        "Invalid PDF signatures are rejected safely.",
        lambda: rejects(b"synthetic-not-pdf", MediaType.PDF, "invalid_file_signature"),
    )
    run("cv-match-score", "Skill/experience weights and missing-skill evidence agree.", scoring)
    run("cv-match-unknown", "Unknown candidate skills are not claimed missing.", unknown_skills)
    run("cv-job-ranking", "Parsed CV ranks full, partial and unrelated jobs in order.", ranking)
    run(
        "cv-match-compatibility",
        "Compatibility is reported separately from scoring.",
        compatibility,
    )
    passed_count = sum(case["passed"] is True for case in cases)
    return {
        "mode": "offline",
        "passed": passed_count == len(cases),
        "cases": cases,
        "summary": {
            "total": len(cases),
            "passed": passed_count,
            "failed": len(cases) - passed_count,
        },
    }
