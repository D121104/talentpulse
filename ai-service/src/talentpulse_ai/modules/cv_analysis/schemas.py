from enum import StrEnum
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


def _parse_uuid(value: object) -> UUID:
    return value if isinstance(value, UUID) else UUID(str(value))


UuidValue = Annotated[UUID, BeforeValidator(_parse_uuid)]
VersionValue = Annotated[
    str, Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9][A-Za-z0-9._:-]*$")
]
Sha256Value = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
LocaleValue = Annotated[
    str, Field(min_length=2, max_length=16, pattern=r"^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{2,8})?$")
]


class MatchIdentity(StrictModel):
    request_id: UuidValue
    trace_id: UuidValue
    operation_attempt_id: UuidValue


class MediaType(StrEnum):
    PDF = "application/pdf"
    DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _parse_media_type(value: object) -> MediaType:
    return value if isinstance(value, MediaType) else MediaType(str(value))


MediaTypeInput = Annotated[MediaType, BeforeValidator(_parse_media_type)]


class CVParseRequest(StrictModel):
    cv_id: UUID = Field(strict=False)
    filename: Annotated[str, Field(min_length=1, max_length=255)]
    media_type: MediaTypeInput
    content_base64: Annotated[str, Field(min_length=4, max_length=7_000_000)]
    content_version: Annotated[int, Field(ge=1, le=2_147_483_647)] = 1

    @field_validator("filename")
    @classmethod
    def filename_has_supported_extension(cls, value: str) -> str:
        suffix = value.rsplit(".", 1)[-1].lower() if "." in value else ""
        if suffix not in {"pdf", "docx"}:
            raise ValueError("filename must end in .pdf or .docx")
        return value

    @model_validator(mode="after")
    def media_type_matches_extension(self) -> "CVParseRequest":
        expected = "pdf" if self.media_type is MediaType.PDF else "docx"
        if not self.filename.lower().endswith(f".{expected}"):
            raise ValueError("media_type does not match filename extension")
        return self


class JobProfile(StrictModel):
    required_skills: list[Annotated[str, Field(min_length=1, max_length=100)]] = Field(
        default_factory=list, max_length=200
    )


MAX_EXTRACTED_TEXT_CHARS = 100_000
MAX_STRUCTURED_ITEMS = 50
MAX_STRUCTURED_ITEM_CHARS = 500
MAX_PARSE_WARNINGS = 20
MAX_PARSE_WARNING_CHARS = 240


FactKind = Literal[
    "skill",
    "duration",
    "role",
    "project",
    "date_range",
    "education",
    "certificate",
    "language",
    "other",
]


class GroundedFact(StrictModel):
    kind: FactKind
    value: str = Field(min_length=1, max_length=100)
    excerpt: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def value_is_grounded(self) -> "GroundedFact":
        if not self.value.strip() or self.value not in self.excerpt:
            raise ValueError("fact value must be copied verbatim from excerpt")
        return self


class CVParseResponse(StrictModel):
    grounded_facts: list[GroundedFact] = Field(default_factory=list, max_length=60)
    cv_id: UUID = Field(strict=False)
    content_version: int = Field(ge=1, le=2_147_483_647)
    media_type: MediaTypeInput
    content_sha256: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
    extracted_text: Annotated[str, Field(max_length=MAX_EXTRACTED_TEXT_CHARS)]
    text_char_count: int = Field(ge=0, le=MAX_EXTRACTED_TEXT_CHARS)
    skills: list[Annotated[str, Field(min_length=1, max_length=MAX_STRUCTURED_ITEM_CHARS)]] = Field(
        default_factory=list, max_length=MAX_STRUCTURED_ITEMS
    )
    education: list[Annotated[str, Field(min_length=1, max_length=MAX_STRUCTURED_ITEM_CHARS)]] = (
        Field(default_factory=list, max_length=MAX_STRUCTURED_ITEMS)
    )
    experience: list[Annotated[str, Field(min_length=1, max_length=MAX_STRUCTURED_ITEM_CHARS)]] = (
        Field(default_factory=list, max_length=MAX_STRUCTURED_ITEMS)
    )
    certificates: list[
        Annotated[str, Field(min_length=1, max_length=MAX_STRUCTURED_ITEM_CHARS)]
    ] = Field(default_factory=list, max_length=MAX_STRUCTURED_ITEMS)
    warnings: list[Annotated[str, Field(min_length=1, max_length=MAX_PARSE_WARNING_CHARS)]] = Field(
        default_factory=list, max_length=MAX_PARSE_WARNINGS
    )
    parser_version: Annotated[str, Field(min_length=1, max_length=40)] = "llm-facts-v2"

    @model_validator(mode="after")
    def text_count_matches_extracted_text(self) -> "CVParseResponse":
        if self.text_char_count != len(self.extracted_text):
            raise ValueError("text_char_count must match extracted_text length")
        if any(fact.excerpt not in self.extracted_text for fact in self.grounded_facts):
            raise ValueError("fact excerpt must occur in extracted_text")
        return self


class EvidenceInput(StrictModel):
    cv_text: str = Field(min_length=0, max_length=MAX_EXTRACTED_TEXT_CHARS)
    jd_text: str = Field(min_length=0, max_length=12_000)
    cv_facts: list[GroundedFact] | None = Field(default=None, max_length=60)

    @model_validator(mode="after")
    def facts_are_grounded(self) -> "EvidenceInput":
        if "cv_facts" in self.model_fields_set and self.cv_facts is None:
            raise ValueError("cv_facts must be an array when supplied")
        if any(fact.excerpt not in self.cv_text for fact in self.cv_facts or []):
            raise ValueError("fact excerpt must occur in cv_text")
        return self


class EvidenceCriterion(StrictModel):
    id: str = Field(min_length=1, max_length=120)
    label: str = Field(min_length=1, max_length=500)
    priority: Literal["required", "preferred", "unclear"]
    status: Literal["met", "not_met", "unknown"]
    jd_excerpt: str | None = Field(min_length=1, max_length=500)
    cv_excerpt: str | None = Field(min_length=1, max_length=500)


class EvidenceCounts(StrictModel):
    met: int = Field(ge=0, le=40)
    not_met: int = Field(ge=0, le=40)
    unknown: int = Field(ge=0, le=40)
    total: int = Field(ge=0, le=40)


class EvidenceAssessment(StrictModel):
    version: Literal["requirement-evidence-v1"] = "requirement-evidence-v1"
    criteria: list[EvidenceCriterion] = Field(max_length=40)
    required: EvidenceCounts
    preferred: EvidenceCounts
    required_score: float | None = Field(ge=0, le=1)
    extraction_degraded: bool


class MatchRequest(StrictModel):
    identity: MatchIdentity
    cv_id: UuidValue
    job_id: UuidValue
    content_hash: Sha256Value
    content_version: VersionValue
    job_source_version: VersionValue
    idempotency_key: Annotated[
        str, Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9][A-Za-z0-9._:-]*$")
    ]
    locale: LocaleValue
    job: JobProfile
    evidence_input: EvidenceInput

    @field_validator("idempotency_key")
    @classmethod
    def trimmed_idempotency_key(cls, value: str) -> str:
        if value != value.strip():
            raise ValueError("idempotency_key must be trimmed")
        return value


class MatchResponse(StrictModel):
    assessment: EvidenceAssessment
    request_id: UuidValue
    trace_id: UuidValue
    operation_attempt_id: UuidValue
    cv_id: UuidValue
    job_id: UuidValue
    content_hash: Sha256Value
    content_version: VersionValue
    job_source_version: VersionValue
    idempotency_key: Annotated[
        str, Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9][A-Za-z0-9._:-]*$")
    ]
    locale: LocaleValue
    overall_score: float = Field(ge=0, le=1)
    degraded: bool
    scoring_version: Literal["requirement-evidence-v1"]
