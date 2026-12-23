from talentpulse_ai.modules.cv_analysis.evidence import EvidenceService
from talentpulse_ai.modules.cv_analysis.schemas import MatchRequest, MatchResponse


class MatchService:
    def __init__(self, evidence_service: EvidenceService | None = None) -> None:
        self._evidence = evidence_service or EvidenceService()

    def match(self, request: MatchRequest) -> MatchResponse:
        assessment = self._evidence.assess(
            request.evidence_input,
            request.job,
            cv_namespace=f"{request.cv_id}:{request.content_version}",
        )
        return MatchResponse(
            **request.identity.model_dump(),
            cv_id=request.cv_id,
            job_id=request.job_id,
            content_hash=request.content_hash,
            content_version=request.content_version,
            job_source_version=request.job_source_version,
            idempotency_key=request.idempotency_key,
            locale=request.locale,
            overall_score=assessment.required_score or 0.0,
            degraded=assessment.extraction_degraded,
            scoring_version=assessment.version,
            assessment=assessment,
        )
