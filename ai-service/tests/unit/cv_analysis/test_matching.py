from unittest.mock import Mock
from uuid import uuid4

from talentpulse_ai.modules.cv_analysis.matching import MatchService
from talentpulse_ai.modules.cv_analysis.schemas import EvidenceAssessment, MatchRequest


def request() -> MatchRequest:
    return MatchRequest(
        identity={
            "request_id": uuid4(),
            "trace_id": uuid4(),
            "operation_attempt_id": uuid4(),
        },
        cv_id=uuid4(),
        job_id=uuid4(),
        content_hash="a" * 64,
        content_version="cv-content-v1",
        job_source_version="job-source-v1",
        idempotency_key="cv-match:test:cv-content-v1:job-source-v1",
        locale="en",
        job={
            "required_skills": ["Python"],
        },
        evidence_input={"cv_text": "Python", "jd_text": "Required Python"},
    )


def test_match_service_returns_only_requirement_evidence_score() -> None:
    assessment = EvidenceAssessment(
        criteria=[
            {
                "id": "r1",
                "label": "Python",
                "priority": "required",
                "status": "met",
                "jd_excerpt": "Required Python",
                "cv_excerpt": "Python",
            }
        ],
        required={"met": 1, "not_met": 0, "unknown": 0, "total": 1},
        preferred={"met": 0, "not_met": 0, "unknown": 0, "total": 0},
        required_score=1.0,
        extraction_degraded=False,
    )
    evidence = Mock()
    evidence.assess.return_value = assessment
    match_request = request()

    result = MatchService(evidence).match(match_request)

    evidence.assess.assert_called_once_with(
        match_request.evidence_input,
        match_request.job,
        cv_namespace=f"{match_request.cv_id}:{match_request.content_version}",
    )
    assert result.scoring_version == "requirement-evidence-v1"
    assert result.assessment == assessment
    assert result.overall_score == 1.0
    assert result.degraded is False
