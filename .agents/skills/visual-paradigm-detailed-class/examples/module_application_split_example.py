"""Generate two focused Detailed Class Diagrams split by workflow:
1. Candidate Application & AI CV Matching (4 Packages: Client, Model, Backend, AI-Service)
2. HR Review & Interview Scheduling (3 Packages: Client, Model, Backend)

Reuses core routing, model loading, XML auditing, and Visual Paradigm CLI verification
from `.agents/skills/visual-paradigm-detailed-class/scripts/detailed_class_builder.py`.
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(r"d:\Workspace\Fullstack\talentpulse")
SKILL_SCRIPTS = ROOT / ".agents" / "skills" / "visual-paradigm-detailed-class" / "scripts"
sys.path.insert(0, str(SKILL_SCRIPTS))

from detailed_class_builder import (  # noqa: E402
    DEFAULT_CHROME_EXE,
    DEFAULT_VP_SCRIPTS,
    IdGen,
    PackageGridRouter,
    audit_detailed_xml,
    fmt_attr,
    fmt_op,
    load_model_xml,
    op,
    place_mult_rect,
    verify_with_vp_cli,
)

VP_DIR = ROOT / "docs" / "vp"
MOD_DIR = VP_DIR / "module-application-interview"
MODEL_CD_XML = MOD_DIR / "class-application-interview.xml"
BACKUP_XML = VP_DIR / "class-diagram" / "project.sample-backup.xml"
DATA_ZIP = VP_DIR / "data.zip"
IMG_DIR = ROOT / "docs" / "images"

AUTHOR = "PCM"
NOW = "2026-11-29T13:00:00.000"


def filter_model(
    all_attrs: dict[str, list[tuple[str, str, bool]]],
    all_assocs: list[dict],
    allowed_names: set[str],
) -> list[dict]:
    allowed_keys = {f"m_{n}" for n in allowed_names}
    return [a for a in all_assocs if a["from"] in allowed_keys and a["to"] in allowed_keys]


def add_cls(
    classes: list[dict],
    pkg: str,
    key: str,
    name: str,
    col: int,
    row: int,
    stereo: str | None,
    attrs: list[tuple[str, str, bool]],
    ops: list[dict],
) -> None:
    classes.append(
        {
            "pkg": pkg,
            "key": key,
            "name": name,
            "col": col,
            "row": row,
            "stereo": stereo,
            "attrs": [(a, t, arr, "private") for a, t, arr in attrs],
            "ops": ops,
        }
    )


def build_candidate_apply_spec(
    model_attrs: dict[str, list[tuple[str, str, bool]]],
    model_assocs: list[dict],
) -> dict:
    """Sơ đồ 1: Chức năng Ứng viên nộp hồ sơ & AI CV Matching (4 packages)."""
    classes: list[dict] = []

    # ------------------------------------------------------------------
    # PACKAGE 1: Client (Top-Left, 4 cols x 4 rows)
    # ------------------------------------------------------------------
    add_cls(
        classes, "Client", "c_JobDetailPage", "JobDetailPage.tsx", 0, 0, None,
        [
            ("btnApplyNow", "Button", False),
            ("btnApplyRelated", "Button", False),
            ("btnSaveJob", "Button", False),
            ("btnShare", "Button", False),
            ("btnApplicantCount", "Button", False),
            ("modalApply", "JobApplyModal", False),
            ("linkMyCv", "Link", False),
            ("job", "Job", False),
            ("relatedJobs", "Job", True),
            ("appliedInfo", "Object", False),
        ],
        [
            op("loadJobData", "void"),
            op("loadApplicantStatus", "void"),
            op("handleConfirmUnlockApplicantCount", "void"),
            op("handleToggleSave", "void"),
            op("handleShare", "void"),
        ],
    )
    add_cls(
        classes, "Client", "c_JobApplyModal", "JobApplyModal.tsx", 1, 0, None,
        [
            ("btnTabUploaded", "Button", False),
            ("btnTabOnline", "Button", False),
            ("btnTabUploadNew", "Button", False),
            ("selCvRadio", "Select", False),
            ("inCvFile", "Input", False),
            ("inCoverLetter", "Input", False),
            ("btnSubmit", "Button", False),
            ("btnCancel", "Button", False),
            ("job", "Job", False),
            ("uploadedCvs", "UserCV", True),
            ("onlineCvs", "OnlineCV", True),
        ],
        [
            op("loadUserCvs", "void"),
            op("handleFileUpload", "void", [("file", "File")]),
            op("handleSubmit", "void", [("e", "FormEvent")]),
        ],
    )
    add_cls(
        classes, "Client", "c_AppliedJobsPage", "AppliedJobsPage.tsx", 2, 0, None,
        [
            ("btnStatusTabs", "Button", True),
            ("btnWithdraw", "Button", False),
            ("btnRemindHR", "Button", False),
            ("modalWithdraw", "Modal", False),
            ("inWithdrawReason", "Input", False),
            ("applications", "AppliedJobItem", True),
        ],
        [
            op("fetchData", "void"),
            op("handleRemindHR", "void", [("appId", "String"), ("companyName", "String")]),
            op("handleWithdrawApplication", "void"),
            op("toggleAccordion", "void", [("id", "String")]),
        ],
    )

    add_cls(
        classes, "Client", "c_cvApi", "cvApi", 0, 1, "API",
        [],
        [
            op("findUserCvs", "UserCV[]", [("accessToken", "String")]),
            op("createUserCv", "UserCV", [("dto", "CreateUserCVDto"), ("accessToken", "String")]),
            op("findOnlineCvs", "OnlineCV[]", [("accessToken", "String")]),
            op("uploadCvFile", "Object", [("file", "File"), ("accessToken", "String")]),
            op("grantMatchingConsent", "AiCvMatchingConsent", [("policy", "AiCvMatchingConsentPolicy"), ("accessToken", "String")]),
            op("revokeMatchingConsent", "AiCvMatchingConsent", [("policy", "AiCvMatchingConsentPolicy"), ("accessToken", "String")]),
        ],
    )
    add_cls(
        classes, "Client", "c_applicationsApi", "applicationsApi", 1, 1, "API",
        [],
        [op("create", "AppliedJobItem", [("input", "CreateApplicationInput"), ("accessToken", "String")])],
    )

    add_cls(
        classes, "Client", "c_CreateUserCVDto", "CreateUserCVDto", 0, 2, "DTO",
        [
            ("url", "String", False),
            ("title", "String", False),
            ("description", "String", False),
            ("isPrimary", "Boolean", False),
            ("isSearchable", "Boolean", False),
            ("fileType", "String", False),
            ("parsedText", "String", False),
            ("skills", "String", True),
            ("education", "String", True),
            ("experience", "String", True),
            ("certificates", "String", True),
        ],
        [],
    )
    add_cls(
        classes, "Client", "c_CreateApplicationInput", "CreateApplicationInput", 1, 2, "DTO",
        [
            ("cvId", "String", False),
            ("jobId", "String", False),
            ("companyId", "String", False),
            ("coverLetter", "String", False),
        ],
        [],
    )
    add_cls(
        classes, "Client", "c_AiCvMatchingConsentPolicy", "AiCvMatchingConsentPolicy", 2, 2, "DTO",
        [
            ("scope", "String", False),
            ("consentVersion", "String", False),
            ("policyHash", "String", False),
        ],
        [],
    )
    add_cls(
        classes, "Client", "c_employerApi", "employerApi", 3, 2, "API",
        [],
        [op("withdrawApplication", "Object", [("id", "String"), ("accessToken", "String"), ("options", "Object")])],
    )
    add_cls(
        classes, "Client", "c_AiCvMatchingConsent", "AiCvMatchingConsent", 0, 3, "DTO",
        [
            ("_id", "String", False),
            ("status", "String", False),
            ("grantedAt", "String", False),
            ("revokedAt", "String", False),
        ],
        [],
    )
    add_cls(
        classes, "Client", "c_AppliedJobItem", "AppliedJobItem", 1, 3, "DTO",
        [
            ("_id", "String", False),
            ("status", "ApplicationStatusType", False),
            ("version", "Number", False),
            ("withdrawnAt", "String", False),
            ("withdrawReason", "String", False),
            ("coverLetter", "String", False),
            ("createdAt", "String", False),
            ("updatedAt", "String", False),
            ("matchScore", "Number", False),
            ("history", "Object", True),
            ("onlineCvId", "String", False),
            ("cvId", "Object", False),
            ("companyId", "Object", False),
            ("jobId", "Object", False),
        ],
        [],
    )

    # ------------------------------------------------------------------
    # PACKAGE 2: Model (Bottom-Left, 4 cols x 3 rows — 11 candidate/AI entities)
    # ------------------------------------------------------------------
    allowed_model = {
        "Company", "Job", "User", "AiCvConsent",
        "Notification", "Application", "OnlineCV", "AiCvConsentEvent",
        "CVMatchResult", "UserCV", "ApplicationAiConsentEvent",
    }
    model_grid = [
        ("Company", 0, 0),
        ("Job", 1, 0),
        ("User", 2, 0),
        ("AiCvConsent", 3, 0),
        ("Notification", 0, 1),
        ("Application", 1, 1),
        ("OnlineCV", 2, 1),
        ("AiCvConsentEvent", 3, 1),
        ("CVMatchResult", 1, 2),
        ("UserCV", 2, 2),
        ("ApplicationAiConsentEvent", 3, 2),
    ]
    for mname, mcol, mrow in model_grid:
        add_cls(classes, "Model", f"m_{mname}", mname, mcol, mrow, None, model_attrs[mname], [])

    # ------------------------------------------------------------------
    # PACKAGE 3: Backend (Top-Right, 4 cols x 5 rows — NestJS Apply + Consent + CV Match Queue)
    # ------------------------------------------------------------------
    add_cls(
        classes, "Backend", "b_AiCvConsentsController", "AiCvConsentsController", 0, 0, "Controller",
        [("consentsService", "AiCvConsentsService", False)],
        [
            op("grant", "AiCvConsent", [("dto", "GrantAiCvConsentDto"), ("user", "User")]),
            op("revoke", "AiCvConsent", [("dto", "RevokeAiCvConsentDto"), ("user", "User")]),
            op("policy", "Object", [("scope", "String")]),
            op("current", "AiCvConsent", [("user", "User")]),
            op("currentByScope", "AiCvConsent", [("scope", "String"), ("user", "User")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_ApplicationsController", "ApplicationsController", 0, 1, "Controller",
        [("applicationsService", "ApplicationsService", False)],
        [
            op("create", "Application", [("dto", "CreateApplicationDto"), ("user", "User")]),
            op("findByUser", "Application[]", [("user", "User")]),
            op("findOne", "Application", [("id", "String")]),
            op("remindHR", "Object", [("id", "String"), ("user", "User")]),
            op("withdraw", "Application", [("id", "String"), ("dto", "WithdrawApplicationDto")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_UsersService", "UsersService", 0, 2, "Service",
        [],
        [
            op("findOne", "User", [("id", "String")]),
            op("findAllByCompanyId", "User[]", [("companyId", "String")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_JobsService", "JobsService", 1, 2, "Service",
        [],
        [op("findOne", "Job", [("id", "String")])],
    )
    add_cls(
        classes, "Backend", "b_NotificationsService", "NotificationsService", 0, 3, "Service",
        [],
        [op("create", "Notification", [("dto", "CreateNotificationDto")])],
    )

    add_cls(
        classes, "Backend", "b_AiCvConsentsService", "AiCvConsentsService", 1, 0, "Service",
        [
            ("consentRepo", "Repository<AiCvConsent>", False),
            ("eventRepo", "Repository<AiCvConsentEvent>", False),
        ],
        [
            op("grant", "AiCvConsent", [("userId", "String"), ("dto", "GrantAiCvConsentDto")]),
            op("revoke", "AiCvConsent", [("userId", "String"), ("dto", "RevokeAiCvConsentDto")]),
            op("getCurrent", "AiCvConsent", [("userId", "String"), ("scope", "String")]),
            op("getCurrentForActiveScope", "AiCvConsent", [("userId", "String")]),
            op("getPolicyMetadata", "Object", [("scope", "String")]),
            op("hasValidConsent", "Boolean", [("userId", "String"), ("scope", "String"), ("version", "String")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_ApplicationsService", "ApplicationsService", 1, 1, "Service",
        [
            ("applicationRepo", "Repository<Application>", False),
            ("cvMatchResultRepo", "Repository<CVMatchResult>", False),
            ("applicationConsentEventRepo", "Repository<ApplicationAiConsentEvent>", False),
            ("dataSource", "DataSource", False),
            ("jobsService", "JobsService", False),
            ("usersService", "UsersService", False),
            ("userCVsService", "UserCVsService", False),
            ("onlineCVsService", "OnlineCVsService", False),
            ("notificationsService", "NotificationsService", False),
            ("cvProcessingService", "CVProcessingService", False),
        ],
        [
            op("create", "Application", [("dto", "CreateApplicationDto"), ("user", "User")]),
            op("findByUser", "Application[]", [("user", "User")]),
            op("findOne", "Application", [("id", "String")]),
            op("remindHR", "Object", [("id", "String"), ("user", "User")]),
            op("withdraw", "Application", [("id", "String"), ("dto", "WithdrawApplicationDto")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_UserCVsService", "UserCVsService", 2, 2, "Service",
        [],
        [op("findOne", "UserCV", [("id", "String"), ("user", "User")])],
    )
    add_cls(
        classes, "Backend", "b_OnlineCVsService", "OnlineCVsService", 3, 2, "Service",
        [],
        [op("findOne", "OnlineCV", [("id", "String"), ("user", "User")])],
    )
    add_cls(
        classes, "Backend", "b_CVProcessingService", "CVProcessingService", 1, 3, "Service",
        [
            ("cvMatchResultRepo", "Repository<CVMatchResult>", False),
            ("cvProcessingQueue", "Queue", False),
        ],
        [
            op("enqueueEligibleApplication", "void", [("applicationId", "String")]),
            op("enqueueReadyCV", "void", [("cvId", "String")]),
            op("enqueueReadyOnlineCV", "void", [("onlineCvId", "String")]),
            op("reconcileAutomaticMatches", "void"),
            op("deleteByApplication", "void", [("applicationId", "String")]),
        ],
    )

    add_cls(
        classes, "Backend", "b_ApplicationStateMachine", "ApplicationStateMachine", 2, 1, "Helper",
        [("ALLOWED_TRANSITIONS", "Map", False)],
        [
            op("isTerminal", "Boolean", [("status", "ApplicationStatus")]),
            op("validateTransition", "void", [("ctx", "TransitionContext")]),
            op("getStatusLabel", "String", [("status", "ApplicationStatus")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_CVProcessingProcessor", "CVProcessingProcessor", 2, 3, "Processor",
        [
            ("cvMatchResultRepo", "Repository<CVMatchResult>", False),
            ("userCvRepo", "Repository<UserCV>", False),
            ("jobRepo", "Repository<Job>", False),
            ("applicationRepo", "Repository<Application>", False),
            ("companyRepo", "Repository<Company>", False),
            ("aiServiceClient", "AiServiceClient", False),
        ],
        [
            op("handleProcessCV", "Object", [("job", "BullJob")]),
            op("loadCanonical", "Object", [("data", "CVProcessingJobData")], "private"),
            op("isEligible", "Boolean", [("data", "Object"), ("result", "CVMatchResult"), ("cv", "Object")], "private"),
            op("aiRequest", "Object", [("cv", "Object"), ("job", "Job"), ("company", "Company")], "private"),
            op("compatibility", "Object", [("match", "MatchResponse")], "private"),
        ],
    )
    add_cls(
        classes, "Backend", "b_AiServiceClient", "AiServiceClient", 3, 3, "Service",
        [("transport", "AiServiceTransport", False), ("scopes", "Object", False)],
        [
            op("matchCv", "MatchResponse", [("request", "MatchRequest")]),
            op("checkReadiness", "Boolean", [("timeoutMs", "Number")]),
        ],
    )

    add_cls(
        classes, "Backend", "b_GrantAiCvConsentDto", "GrantAiCvConsentDto", 2, 0, "DTO",
        [
            ("scope", "AiCvConsentScope", False),
            ("consentVersion", "String", False),
            ("policyHash", "String", False),
            ("source", "String", False),
            ("sourceMetadata", "Object", False),
        ],
        [],
    )
    add_cls(
        classes, "Backend", "b_RevokeAiCvConsentDto", "RevokeAiCvConsentDto", 3, 0, "DTO",
        [
            ("scope", "AiCvConsentScope", False),
            ("consentVersion", "String", False),
            ("policyHash", "String", False),
            ("source", "String", False),
            ("sourceMetadata", "Object", False),
        ],
        [],
    )
    add_cls(
        classes, "Backend", "b_CreateApplicationDto", "CreateApplicationDto", 3, 1, "DTO",
        [
            ("cvId", "String", False),
            ("cvSource", "String", False),
            ("jobId", "String", False),
            ("companyId", "String", False),
            ("coverLetter", "String", False),
            ("aiRankingConsent", "Boolean", False),
        ],
        [],
    )
    add_cls(
        classes, "Backend", "b_WithdrawApplicationDto", "WithdrawApplicationDto", 4, 2, "DTO",
        [("reason", "String", False), ("expectedVersion", "Number", False)],
        [],
    )

    # ------------------------------------------------------------------
    # PACKAGE 4: AI-Service (Bottom-Right, 4 cols x 3 rows — /internal/v1/cv/match only)
    # ------------------------------------------------------------------
    add_cls(
        classes, "AI-Service", "a_MatchRequest", "MatchRequest", 0, 0, "Schema",
        [
            ("identity", "MatchIdentity", False),
            ("cv_id", "UUID", False),
            ("job_id", "UUID", False),
            ("content_hash", "String", False),
            ("content_version", "String", False),
            ("job_source_version", "String", False),
            ("idempotency_key", "String", False),
            ("locale", "String", False),
            ("candidate", "CVProfile", False),
            ("job", "JobProfile", False),
        ],
        [],
    )
    add_cls(
        classes, "AI-Service", "a_CVAnalysisRouter", "CVAnalysisRouter", 1, 0, "Router",
        [],
        [
            op("match_cv", "MatchResponse", [("payload", "MatchRequest"), ("http_request", "Request")]),
            op("resolve_match_service", "MatchService", [("state", "Object")], "private"),
        ],
    )
    add_cls(
        classes, "AI-Service", "a_MatchResponse", "MatchResponse", 2, 0, "Schema",
        [
            ("request_id", "UUID", False),
            ("trace_id", "UUID", False),
            ("operation_attempt_id", "UUID", False),
            ("cv_id", "UUID", False),
            ("job_id", "UUID", False),
            ("overall_score", "Float", False),
            ("components", "Dict", False),
            ("matched_skills", "String", True),
            ("missing_required_skills", "String", True),
            ("strengths", "String", True),
            ("gaps", "String", True),
            ("explanation", "String", False),
            ("degraded", "Boolean", False),
            ("scoring_version", "String", False),
            ("semantic_component_version", "String", False),
        ],
        [],
    )
    add_cls(
        classes, "AI-Service", "a_CVProfile", "CVProfile", 0, 1, "Schema",
        [
            ("skills", "String", True),
            ("years_experience", "Float", False),
            ("level", "ExperienceLevel", False),
            ("location", "String", False),
            ("work_modes", "WorkMode", True),
        ],
        [],
    )
    add_cls(
        classes, "AI-Service", "a_MatchService", "MatchService", 1, 1, "Service",
        [
            ("SCORING_VERSION", "String", False),
            ("_semantic", "SemanticScorer", False),
            ("_base_weights", "Dict", False),
            ("_level_order", "Dict", False),
        ],
        [
            op("match", "MatchResponse", [("request", "MatchRequest")]),
            op("_skill_score", "Tuple", [("required", "List"), ("preferred", "List")], "private"),
            op("_experience_score", "Tuple", [("candidate", "CVProfile"), ("job", "JobProfile")], "private"),
            op("_location_compatibility", "Tuple", [("candidate", "CVProfile"), ("job", "JobProfile")], "private"),
            op("_work_mode_compatibility", "Tuple", [("candidate", "CVProfile"), ("job", "JobProfile")], "private"),
            op("_normalize", "String", [("value", "String")], "private"),
            op("_ordered_unique", "List", [("values", "List")], "private"),
            op("_merge_unique", "List", [("groups", "List")], "private"),
            op("_explanation", "String", [("score", "Float"), ("strengths", "List"), ("gaps", "List")], "private"),
        ],
    )
    add_cls(
        classes, "AI-Service", "a_SemanticScorer", "SemanticScorer", 2, 1, "Protocol",
        [],
        [op("score", "Float", [("candidate", "CVProfile"), ("job", "JobProfile")])],
    )
    add_cls(
        classes, "AI-Service", "a_JobProfile", "JobProfile", 3, 1, "Schema",
        [
            ("required_skills", "String", True),
            ("preferred_skills", "String", True),
            ("min_years_experience", "Float", False),
            ("max_years_experience", "Float", False),
            ("level", "ExperienceLevel", False),
            ("location", "String", False),
            ("work_modes", "WorkMode", True),
        ],
        [],
    )
    add_cls(
        classes, "AI-Service", "a_SkillNormalizer", "SkillNormalizer", 0, 2, "Helper",
        [("SKILL_NORMALIZATION_VERSION", "String", False), ("_ALIASES", "Dict", False)],
        [
            op("canonical_skill", "String", [("value", "String")]),
            op("split_skills", "String[]", [("values", "Iterable")]),
        ],
    )
    add_cls(
        classes, "AI-Service", "a_UnavailableSemanticScorer", "UnavailableSemanticScorer", 1, 2, "Service",
        [("version", "String", False)],
        [op("score", "Float", [("candidate", "CVProfile"), ("job", "JobProfile")])],
    )
    add_cls(
        classes, "AI-Service", "a_EmbeddingSemanticScorer", "EmbeddingSemanticScorer", 2, 2, "Service",
        [("version", "String", False), ("_provider", "EmbeddingProvider", False)],
        [op("score", "Float", [("candidate", "CVProfile"), ("job", "JobProfile")])],
    )
    add_cls(
        classes, "AI-Service", "a_EmbeddingProvider", "EmbeddingProvider", 3, 2, "Protocol",
        [],
        [op("embed_query", "Float[]", [("text", "String")])],
    )

    # Connectors (Model associations + plain 2-ended Associations + real inheritance/realization)
    conns: list[dict] = filter_model(model_attrs, model_assocs, allowed_model)
    add_dir = lambda f, t: conns.append({"kind": "DirAssoc", "from": f, "to": t})
    add_real = lambda p, i: conns.append({"kind": "Realization", "from": p, "to": i})
    add_gen = lambda p, c: conns.append({"kind": "Generalization", "from": p, "to": c})

    # Client internal
    add_dir("c_JobDetailPage", "c_JobApplyModal")
    add_dir("c_JobDetailPage", "c_applicationsApi")
    add_dir("c_JobApplyModal", "c_cvApi")
    add_dir("c_JobApplyModal", "c_applicationsApi")
    add_dir("c_JobApplyModal", "c_CreateUserCVDto")
    add_dir("c_JobApplyModal", "c_CreateApplicationInput")
    add_dir("c_AppliedJobsPage", "c_employerApi")
    add_dir("c_AppliedJobsPage", "c_cvApi")
    add_dir("c_AppliedJobsPage", "c_AppliedJobItem")
    add_dir("c_AppliedJobsPage", "c_AiCvMatchingConsent")

    add_dir("c_cvApi", "c_CreateUserCVDto")
    add_dir("c_cvApi", "c_AiCvMatchingConsentPolicy")
    add_dir("c_cvApi", "c_AiCvMatchingConsent")
    add_gen("c_AiCvMatchingConsentPolicy", "c_AiCvMatchingConsent")
    add_dir("c_applicationsApi", "c_CreateApplicationInput")
    add_dir("c_applicationsApi", "c_AppliedJobItem")

    # Client -> Model
    add_dir("c_JobDetailPage", "m_Job")
    add_dir("c_JobApplyModal", "m_UserCV")
    add_dir("c_JobApplyModal", "m_OnlineCV")
    add_dir("c_cvApi", "m_UserCV")
    add_dir("c_cvApi", "m_OnlineCV")

    # Client -> Backend
    add_dir("c_cvApi", "b_AiCvConsentsController")
    add_dir("c_applicationsApi", "b_ApplicationsController")
    add_dir("c_employerApi", "b_ApplicationsController")

    # Backend internal
    add_dir("b_AiCvConsentsController", "b_AiCvConsentsService")
    add_dir("b_AiCvConsentsController", "b_GrantAiCvConsentDto")
    add_dir("b_AiCvConsentsController", "b_RevokeAiCvConsentDto")
    add_dir("b_ApplicationsController", "b_ApplicationsService")
    add_dir("b_ApplicationsController", "b_CreateApplicationDto")
    add_dir("b_ApplicationsController", "b_WithdrawApplicationDto")

    add_dir("b_ApplicationsService", "b_ApplicationStateMachine")
    add_dir("b_ApplicationsService", "b_CVProcessingService")
    add_dir("b_ApplicationsService", "b_UsersService")
    add_dir("b_ApplicationsService", "b_JobsService")
    add_dir("b_ApplicationsService", "b_UserCVsService")
    add_dir("b_ApplicationsService", "b_OnlineCVsService")
    add_dir("b_ApplicationsService", "b_NotificationsService")
    add_dir("b_CVProcessingService", "b_CVProcessingProcessor")
    add_dir("b_CVProcessingProcessor", "b_AiServiceClient")

    # Backend -> Model
    add_dir("b_AiCvConsentsService", "m_AiCvConsent")
    add_dir("b_AiCvConsentsService", "m_AiCvConsentEvent")
    add_dir("b_ApplicationsService", "m_Application")
    add_dir("b_ApplicationsService", "m_CVMatchResult")
    add_dir("b_ApplicationsService", "m_ApplicationAiConsentEvent")
    add_dir("b_CVProcessingService", "m_CVMatchResult")
    add_dir("b_CVProcessingProcessor", "m_CVMatchResult")
    add_dir("b_CVProcessingProcessor", "m_UserCV")
    add_dir("b_CVProcessingProcessor", "m_Job")
    add_dir("b_CVProcessingProcessor", "m_Application")
    add_dir("b_CVProcessingProcessor", "m_Company")
    add_dir("b_UsersService", "m_User")
    add_dir("b_JobsService", "m_Job")
    add_dir("b_UserCVsService", "m_UserCV")
    add_dir("b_OnlineCVsService", "m_OnlineCV")
    add_dir("b_NotificationsService", "m_Notification")

    # Backend -> AI-Service
    add_dir("b_AiServiceClient", "a_CVAnalysisRouter")

    # AI-Service internal
    add_dir("a_CVAnalysisRouter", "a_MatchService")
    add_dir("a_CVAnalysisRouter", "a_MatchRequest")
    add_dir("a_CVAnalysisRouter", "a_MatchResponse")
    add_dir("a_MatchRequest", "a_CVProfile")
    add_dir("a_MatchRequest", "a_JobProfile")
    add_dir("a_MatchService", "a_SemanticScorer")
    add_dir("a_MatchService", "a_SkillNormalizer")
    add_dir("a_MatchService", "a_CVProfile")
    add_dir("a_MatchService", "a_JobProfile")
    add_dir("a_MatchService", "a_MatchResponse")
    add_real("a_SemanticScorer", "a_EmbeddingSemanticScorer")
    add_real("a_SemanticScorer", "a_UnavailableSemanticScorer")
    add_dir("a_EmbeddingSemanticScorer", "a_EmbeddingProvider")

    return {"classes": classes, "connectors": conns}


def build_hr_review_interview_spec(
    model_attrs: dict[str, list[tuple[str, str, bool]]],
    model_assocs: list[dict],
) -> dict:
    """Sơ đồ 2: Chức năng HR duyệt hồ sơ & Lên lịch phỏng vấn (3 packages: Client, Model, Backend)."""
    classes: list[dict] = []

    # ------------------------------------------------------------------
    # PACKAGE 1: Client (Top-Left, 3 cols x 4 rows)
    # ------------------------------------------------------------------
    add_cls(
        classes, "Client", "c_EmployerDashboardPage", "EmployerDashboardPage.tsx", 0, 0, None,
        [
            ("btnNavTabs", "Button", True),
            ("btnNotifications", "Button", False),
            ("btnPostJob", "Button", False),
            ("company", "Company", False),
            ("statsData", "Object", False),
        ],
        [
            op("fetchDashboardData", "void"),
            op("refreshAll", "void"),
            op("handleNavigateTab", "void", [("tab", "String"), ("extraData", "Object")]),
        ],
    )
    add_cls(
        classes, "Client", "c_CandidateManagementTab", "CandidateManagementTab.tsx", 1, 0, None,
        [
            ("inSearchName", "Input", False),
            ("selJobFilter", "Select", False),
            ("selStatusFilter", "Select", False),
            ("tblApplications", "Table", False),
            ("selRowStatus", "Select", False),
            ("btnExportCsv", "Button", False),
            ("modalCvDetail", "Modal", False),
            ("modalInterviewEmail", "Modal", False),
            ("cbSendEmail", "CheckBox", False),
            ("inEmailSubject", "Input", False),
            ("inEmailContent", "Input", False),
            ("inNote", "Input", False),
            ("applications", "ApplicationItem", True),
            ("jobs", "Job", True),
            ("viewingApp", "ApplicationItem", False),
        ],
        [
            op("fetchJobs", "void"),
            op("fetchApplications", "ApplicationItem[]"),
            op("handleViewCv", "void", [("app", "ApplicationItem")]),
            op("handleUpdateStatus", "void", [("appId", "String"), ("status", "ApplicationStatus")]),
            op("handleStatusSelectChange", "void", [("app", "ApplicationItem"), ("nextStatus", "ApplicationStatus")]),
            op("handleConfirmInterviewStatus", "void", [("e", "FormEvent")]),
            op("handleExportCSV", "void"),
        ],
    )
    add_cls(
        classes, "Client", "c_InterviewCalendarTab", "InterviewCalendarTab.tsx", 2, 0, None,
        [
            ("btnStatusFilters", "Button", True),
            ("btnOpenSchedule", "Button", False),
            ("btnPrevWeek", "Button", False),
            ("btnToday", "Button", False),
            ("btnNextWeek", "Button", False),
            ("tblCalendarMatrix", "Table", False),
            ("modalRoundDetail", "Modal", False),
            ("btnSendOnlineInvite", "Button", False),
            ("modalSchedule", "Modal", False),
            ("selCandidateApp", "Select", False),
            ("inTitle", "Input", False),
            ("selRoundType", "Select", False),
            ("inScheduleDate", "Input", False),
            ("inStartTime", "Input", False),
            ("inEndTime", "Input", False),
            ("cbIsOnline", "CheckBox", False),
            ("inLocation", "Input", False),
            ("inNotes", "Input", False),
            ("cbSendEmailInvite", "CheckBox", False),
            ("rounds", "InterviewRoundItem", True),
            ("selectedRound", "InterviewRoundItem", False),
            ("candidatesList", "ApplicationItem", True),
        ],
        [
            op("fetchCalendar", "void"),
            op("fetchCandidates", "void"),
            op("handleOpenScheduleModal", "void", [("prefillDate", "String"), ("prefillTime", "String")]),
            op("handleCreateInterview", "void", [("e", "FormEvent")]),
            op("handleSendOnlineInvite", "void", [("round", "InterviewRoundItem")]),
        ],
    )
    add_cls(
        classes, "Client", "c_ApplicationItem", "ApplicationItem", 0, 1, "DTO",
        [
            ("_id", "String", False),
            ("status", "ApplicationStatusType", False),
            ("version", "Number", False),
            ("coverLetter", "String", False),
            ("createdAt", "String", False),
            ("updatedAt", "String", False),
            ("history", "Object", True),
            ("jobId", "Object", False),
            ("userId", "Object", False),
            ("onlineCvId", "String", False),
            ("cvId", "Object", False),
        ],
        [],
    )
    add_cls(
        classes, "Client", "c_employerApi", "employerApi", 1, 1, "API",
        [],
        [
            op("getApplications", "Object", [("query", "Object"), ("token", "String")]),
            op("getApplicationsByJob", "Object", [("jobId", "String"), ("query", "Object")]),
            op("getApplicationsByCompany", "Object", [("query", "Object"), ("token", "String")]),
            op("getApplicationDetail", "ApplicationItem", [("id", "String"), ("token", "String")]),
            op("markApplicationAsViewed", "ApplicationItem", [("id", "String"), ("token", "String")]),
            op("updateApplicationStatus", "ApplicationItem", [("id", "String"), ("status", "String")]),
            op("getCalendarInterviews", "InterviewRoundItem[]", [("params", "Object"), ("token", "String")]),
            op("getInterviews", "InterviewRoundItem[]", [("params", "Object"), ("token", "String")]),
            op("createInterviewRound", "InterviewRoundItem", [("data", "CreateInterviewRoundPayload")]),
            op("updateInterviewRound", "InterviewRoundItem", [("id", "String"), ("data", "Object")]),
            op("confirmInterview", "InterviewRoundItem", [("id", "String"), ("data", "Object")]),
            op("sendOnlineInterviewInvite", "InterviewRoundItem", [("id", "String"), ("msg", "String")]),
        ],
    )
    add_cls(
        classes, "Client", "c_CreateInterviewRoundPayload", "CreateInterviewRoundPayload", 2, 1, "DTO",
        [
            ("applicationId", "String", False),
            ("title", "String", False),
            ("roundType", "InterviewRoundType", False),
            ("roundNumber", "Number", False),
            ("scheduledAt", "String", False),
            ("scheduledEndAt", "String", False),
            ("isOnline", "Boolean", False),
            ("location", "String", False),
            ("notes", "String", False),
            ("interviewerIds", "String", True),
            ("sendEmailInvite", "Boolean", False),
        ],
        [],
    )
    add_cls(
        classes, "Client", "c_InterviewRoundItem", "InterviewRoundItem", 0, 2, "DTO",
        [
            ("_id", "String", False),
            ("applicationId", "String", False),
            ("companyId", "String", False),
            ("roundNumber", "Number", False),
            ("title", "String", False),
            ("roundType", "InterviewRoundType", False),
            ("status", "InterviewRoundStatus", False),
            ("scheduledAt", "String", False),
            ("scheduledEndAt", "String", False),
            ("durationMinutes", "Number", False),
            ("location", "String", False),
            ("isOnline", "Boolean", False),
            ("notes", "String", False),
            ("description", "String", False),
            ("result", "InterviewResult", False),
            ("candidateFeedback", "String", False),
            ("interviewerFeedback", "String", False),
            ("feedback", "String", False),
            ("score", "Number", False),
            ("inviteSentAt", "String", False),
            ("confirmedAt", "String", False),
            ("declinedAt", "String", False),
            ("startedAt", "String", False),
            ("endedAt", "String", False),
            ("version", "Number", False),
            ("company", "Object", False),
            ("application", "Object", False),
            ("participants", "InterviewParticipantItem", True),
        ],
        [],
    )
    add_cls(
        classes, "Client", "c_InterviewParticipantItem", "InterviewParticipantItem", 1, 2, "DTO",
        [
            ("_id", "String", False),
            ("roundId", "String", False),
            ("userId", "String", False),
            ("role", "String", False),
            ("joinedAt", "String", False),
            ("leftAt", "String", False),
            ("feedback", "String", False),
            ("rating", "Number", False),
            ("user", "Object", False),
        ],
        [],
    )

    # ------------------------------------------------------------------
    # PACKAGE 2: Model (Bottom-Left, 3 cols x 3 rows — 9 non-AI entities)
    # ------------------------------------------------------------------
    allowed_model = {
        "Company", "Job", "User",
        "Notification", "Application", "OnlineCV",
        "InterviewRound", "InterviewParticipant", "UserCV",
    }
    model_grid = [
        ("Company", 0, 0),
        ("Job", 1, 0),
        ("User", 2, 0),
        ("Notification", 0, 1),
        ("Application", 1, 1),
        ("OnlineCV", 2, 1),
        ("InterviewRound", 0, 2),
        ("InterviewParticipant", 1, 2),
        ("UserCV", 2, 2),
    ]
    for mname, mcol, mrow in model_grid:
        add_cls(classes, "Model", f"m_{mname}", mname, mcol, mrow, None, model_attrs[mname], [])

    # ------------------------------------------------------------------
    # PACKAGE 3: Backend (Right Column, 4 cols x 5 rows — NestJS HR Review + Interviews)
    # ------------------------------------------------------------------
    add_cls(
        classes, "Backend", "b_ApplicationsController", "ApplicationsController", 0, 0, "Controller",
        [("applicationsService", "ApplicationsService", False)],
        [
            op("findAll", "Object", [("qs", "Object"), ("user", "User")]),
            op("findByJob", "Object", [("jobId", "String"), ("qs", "Object")]),
            op("findOne", "Application", [("id", "String")]),
            op("markAsViewed", "Application", [("id", "String"), ("user", "User")]),
            op("updateStatus", "Application", [("id", "String"), ("dto", "UpdateApplicationStatusDto")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_InterviewsController", "InterviewsController", 0, 1, "Controller",
        [("interviewsService", "InterviewsService", False)],
        [
            op("create", "InterviewRound", [("dto", "CreateInterviewRoundDto"), ("user", "User")]),
            op("getCalendar", "InterviewRound[]", [("startDate", "String"), ("endDate", "String")]),
            op("confirm", "InterviewRound", [("id", "String"), ("dto", "ConfirmInterviewDto")]),
            op("sendOnlineInvite", "InterviewRound", [("id", "String"), ("dto", "SendInterviewInviteDto")]),
            op("findAll", "InterviewRound[]", [("filter", "InterviewFilterDto"), ("user", "User")]),
            op("findOne", "InterviewRound", [("id", "String"), ("user", "User")]),
            op("update", "InterviewRound", [("id", "String"), ("dto", "UpdateInterviewRoundDto")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_UsersService", "UsersService", 0, 2, "Service",
        [],
        [
            op("findOne", "User", [("id", "String")]),
            op("findAllByCompanyId", "User[]", [("companyId", "String")]),
            op("getUserEntitlements", "Object", [("userId", "String")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_JobsService", "JobsService", 0, 3, "Service",
        [],
        [op("findOneForInternal", "Job", [("id", "String")])],
    )

    add_cls(
        classes, "Backend", "b_ApplicationsService", "ApplicationsService", 1, 0, "Service",
        [
            ("applicationRepo", "Repository<Application>", False),
            ("companyRepo", "Repository<Company>", False),
            ("jobsService", "JobsService", False),
            ("usersService", "UsersService", False),
            ("notificationsService", "NotificationsService", False),
            ("mailQueue", "Queue", False),
        ],
        [
            op("findAll", "Object", [("qs", "Object"), ("user", "User")]),
            op("findByJob", "Object", [("jobId", "String"), ("qs", "Object")]),
            op("findOne", "Application", [("id", "String")]),
            op("markAsViewed", "Application", [("id", "String"), ("user", "User")]),
            op("updateStatus", "Application", [("id", "String"), ("dto", "UpdateApplicationStatusDto")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_InterviewsService", "InterviewsService", 1, 1, "Service",
        [
            ("roundRepo", "Repository<InterviewRound>", False),
            ("participantRepo", "Repository<InterviewParticipant>", False),
            ("applicationRepo", "Repository<Application>", False),
            ("applicationsService", "ApplicationsService", False),
            ("notificationsService", "NotificationsService", False),
            ("usersService", "UsersService", False),
            ("mailQueue", "Queue", False),
        ],
        [
            op("create", "InterviewRound", [("dto", "CreateInterviewRoundDto"), ("user", "User")]),
            op("confirm", "InterviewRound", [("id", "String"), ("dto", "ConfirmInterviewDto")]),
            op("sendOnlineInvite", "InterviewRound", [("id", "String"), ("dto", "SendInterviewInviteDto")]),
            op("update", "InterviewRound", [("id", "String"), ("dto", "UpdateInterviewRoundDto")]),
            op("getCalendarMatrix", "InterviewRound[]", [("companyId", "String"), ("startDate", "String")]),
            op("findAll", "InterviewRound[]", [("filter", "InterviewFilterDto"), ("user", "User")]),
            op("findOne", "InterviewRound", [("id", "String"), ("user", "User")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_NotificationsService", "NotificationsService", 1, 2, "Service",
        [],
        [op("create", "Notification", [("dto", "CreateNotificationDto")])],
    )

    add_cls(
        classes, "Backend", "b_ApplicationStateMachine", "ApplicationStateMachine", 2, 0, "Helper",
        [("ALLOWED_TRANSITIONS", "Map", False)],
        [
            op("isTerminal", "Boolean", [("status", "ApplicationStatus")]),
            op("validateTransition", "void", [("ctx", "TransitionContext")]),
            op("getStatusLabel", "String", [("status", "ApplicationStatus")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_MailProcessor", "MailProcessor", 2, 1, "Processor",
        [("mailService", "MailService", False)],
        [op("handleSendApplicationStatusEmail", "void", [("job", "Job")])],
    )
    add_cls(
        classes, "Backend", "b_MailService", "MailService", 2, 2, "Service",
        [("mailerService", "MailerService", False)],
        [
            op("sendApplicationStatusEmail", "void", [("data", "Object")]),
            op("sendInterviewInvite", "void", [("email", "String"), ("subject", "String"), ("content", "String")]),
        ],
    )
    add_cls(
        classes, "Backend", "b_InterviewFilterDto", "InterviewFilterDto", 1, 3, "DTO",
        [
            ("startDate", "String", False),
            ("endDate", "String", False),
            ("status", "String", False),
            ("applicationId", "String", False),
        ],
        [],
    )
    add_cls(
        classes, "Backend", "b_SendInterviewInviteDto", "SendInterviewInviteDto", 3, 3, "DTO",
        [("customMessage", "String", False)],
        [],
    )

    add_cls(
        classes, "Backend", "b_UpdateApplicationStatusDto", "UpdateApplicationStatusDto", 3, 0, "DTO",
        [
            ("status", "ApplicationStatus", False),
            ("expectedVersion", "Number", False),
            ("note", "String", False),
            ("reason", "String", False),
            ("sendEmail", "Boolean", False),
            ("customEmailSubject", "String", False),
            ("customEmailContent", "String", False),
        ],
        [],
    )
    add_cls(
        classes, "Backend", "b_CreateInterviewRoundDto", "CreateInterviewRoundDto", 3, 1, "DTO",
        [
            ("applicationId", "String", False),
            ("title", "String", False),
            ("roundType", "InterviewRoundType", False),
            ("roundNumber", "Number", False),
            ("scheduledAt", "String", False),
            ("scheduledEndAt", "String", False),
            ("isOnline", "Boolean", False),
            ("location", "String", False),
            ("notes", "String", False),
            ("interviewerIds", "String", True),
            ("sendEmailInvite", "Boolean", False),
        ],
        [],
    )
    add_cls(
        classes, "Backend", "b_UpdateInterviewRoundDto", "UpdateInterviewRoundDto", 3, 2, "DTO",
        [
            ("title", "String", False),
            ("scheduledAt", "String", False),
            ("scheduledEndAt", "String", False),
            ("roundType", "InterviewRoundType", False),
            ("status", "InterviewRoundStatus", False),
            ("result", "InterviewResult", False),
            ("location", "String", False),
            ("notes", "String", False),
            ("interviewerFeedback", "String", False),
            ("score", "Number", False),
            ("expectedVersion", "Number", False),
        ],
        [],
    )
    add_cls(
        classes, "Backend", "b_ConfirmInterviewDto", "ConfirmInterviewDto", 2, 3, "DTO",
        [("action", "String", False), ("feedback", "String", False)],
        [],
    )

    # Connectors (Model associations + plain 2-ended solid Associations)
    conns: list[dict] = filter_model(model_attrs, model_assocs, allowed_model)
    add_dir = lambda f, t: conns.append({"kind": "DirAssoc", "from": f, "to": t})

    # Client internal
    add_dir("c_EmployerDashboardPage", "c_CandidateManagementTab")
    add_dir("c_EmployerDashboardPage", "c_InterviewCalendarTab")
    add_dir("c_EmployerDashboardPage", "c_employerApi")
    add_dir("c_CandidateManagementTab", "c_employerApi")
    add_dir("c_CandidateManagementTab", "c_ApplicationItem")
    add_dir("c_InterviewCalendarTab", "c_employerApi")
    add_dir("c_InterviewCalendarTab", "c_CreateInterviewRoundPayload")
    add_dir("c_InterviewCalendarTab", "c_InterviewRoundItem")
    add_dir("c_employerApi", "c_ApplicationItem")
    add_dir("c_employerApi", "c_CreateInterviewRoundPayload")
    add_dir("c_employerApi", "c_InterviewRoundItem")
    add_dir("c_InterviewRoundItem", "c_InterviewParticipantItem")

    # Client -> Model
    add_dir("c_EmployerDashboardPage", "m_Company")
    add_dir("c_CandidateManagementTab", "m_Job")

    # Client -> Backend
    add_dir("c_employerApi", "b_ApplicationsController")
    add_dir("c_employerApi", "b_InterviewsController")

    # Backend internal
    add_dir("b_ApplicationsController", "b_ApplicationsService")
    add_dir("b_ApplicationsController", "b_UpdateApplicationStatusDto")
    add_dir("b_InterviewsController", "b_InterviewsService")
    add_dir("b_InterviewsController", "b_CreateInterviewRoundDto")
    add_dir("b_InterviewsController", "b_UpdateInterviewRoundDto")
    add_dir("b_InterviewsController", "b_ConfirmInterviewDto")
    add_dir("b_InterviewsController", "b_SendInterviewInviteDto")
    add_dir("b_InterviewsController", "b_InterviewFilterDto")

    add_dir("b_ApplicationsService", "b_ApplicationStateMachine")
    add_dir("b_ApplicationsService", "b_UsersService")
    add_dir("b_ApplicationsService", "b_JobsService")
    add_dir("b_ApplicationsService", "b_NotificationsService")
    add_dir("b_ApplicationsService", "b_MailProcessor")
    add_dir("b_InterviewsService", "b_ApplicationsService")
    add_dir("b_InterviewsService", "b_UsersService")
    add_dir("b_InterviewsService", "b_NotificationsService")
    add_dir("b_InterviewsService", "b_MailProcessor")
    add_dir("b_MailProcessor", "b_MailService")

    # Backend -> Model
    add_dir("b_ApplicationsService", "m_Application")
    add_dir("b_ApplicationsService", "m_Company")
    add_dir("b_InterviewsService", "m_InterviewRound")
    add_dir("b_InterviewsService", "m_InterviewParticipant")
    add_dir("b_InterviewsService", "m_Application")
    add_dir("b_UsersService", "m_User")
    add_dir("b_JobsService", "m_Job")
    add_dir("b_NotificationsService", "m_Notification")

    return {"classes": classes, "connectors": conns}


def layout_diagram(
    spec: dict,
    pkg_order: tuple[str, ...],
    *_: int,
) -> tuple[dict[str, dict], dict[str, dict], list[int], list[int], int, int]:
    """Compute compact row-packed (Client/Backend) and column-grid (Model/AI-Service) layout with tight spacing."""
    cls_info: dict[str, dict] = {}
    for c in spec["classes"]:
        lines = [c["name"] + "  "]
        if c["stereo"]:
            lines.append(f"<<{c['stereo']}>>")
        for an, at, arr, vis in c["attrs"]:
            lines.append(fmt_attr(an, at, arr, vis))
        for o in c["ops"]:
            lines.append(fmt_op(o))
        max_len = max(len(s) for s in lines)
        w = max(205, round(24 + max_len * 6.45))
        cap_h = 34 if c["stereo"] else 20
        attr_h = (4 + 15 * len(c["attrs"])) if c["attrs"] else 0
        op_h = (4 + 15 * len(c["ops"])) if c["ops"] else 0
        h = cap_h + attr_h + op_h + 6
        cls_info[c["key"]] = {**c, "w": w, "h": h, "cap_h": cap_h}

    by_pkg: dict[str, list[dict]] = defaultdict(list)
    for info in cls_info.values():
        by_pkg[info["pkg"]].append(info)

    outer_m = 80
    pkg_pad_x = 46
    pkg_pad_top = 56
    pkg_pad_bot = 44
    center_gap = 128
    inter_row_gap = 112

    def measure_pkg(pname: str) -> dict:
        items = by_pkg[pname]
        is_grid = pname in ("Model", "AI-Service")
        gap_x = 80 if pname == "Model" else 68
        gap_y = 78 if pname == "Model" else 64
        rows = sorted({i["row"] for i in items})
        row_items = {r: sorted([i for i in items if i["row"] == r], key=lambda x: x["col"]) for r in rows}
        row_h = {r: max(i["h"] for i in row_items[r]) for r in rows}

        if is_grid:
            cols = sorted({i["col"] for i in items})
            col_w = {c: max((i["w"] for i in items if i["col"] == c), default=210) for c in cols}
            inner_w = sum(col_w[c] for c in cols) + gap_x * (len(cols) - 1)
            meta: dict = {"mode": "grid", "cols": cols, "col_w": col_w}
        else:
            row_w = {r: sum(i["w"] for i in row_items[r]) + gap_x * (len(row_items[r]) - 1) for r in rows}
            inner_w = max(row_w.values())
            meta = {"mode": "row", "row_w": row_w}

        inner_h = sum(row_h[r] for r in rows) + gap_y * (len(rows) - 1)
        return {
            "items": items,
            "rows": rows,
            "row_items": row_items,
            "row_h": row_h,
            "gap_x": gap_x,
            "gap_y": gap_y,
            "inner_w": inner_w,
            "inner_h": inner_h,
            "w": inner_w + 2 * pkg_pad_x,
            "h": inner_h + pkg_pad_top + pkg_pad_bot,
            **meta,
        }

    measured = {p: measure_pkg(p) for p in pkg_order}
    left_w = max(measured["Client"]["w"], measured["Model"]["w"])
    right_pkgs = [p for p in ("Backend", "AI-Service") if p in pkg_order]
    right_w = max(measured[p]["w"] for p in right_pkgs)

    left_x = outer_m
    right_x = outer_m + left_w + center_gap

    pkg_rects: dict[str, dict] = {}
    row_y_gaps: list[tuple[int, int]] = []
    col_x_gaps: list[tuple[int, int]] = []

    def place_pkg(pname: str, px: int, py: int, pw: int) -> int:
        m = measured[pname]
        pkg_rects[pname] = {"x": px, "y": py, "w": pw, "h": m["h"]}
        inner_box_w = pw - 2 * pkg_pad_x
        cy = py + pkg_pad_top
        gap_x, gap_y = m["gap_x"], m["gap_y"]

        if m["mode"] == "grid":
            cols = m["cols"]
            col_w = m["col_w"]
            cx_start = px + pkg_pad_x + (inner_box_w - m["inner_w"]) // 2
            col_x: dict[int, int] = {}
            cur_x = cx_start
            for idx_c, c in enumerate(cols):
                col_x[c] = cur_x
                if idx_c < len(cols) - 1:
                    col_x_gaps.append((cur_x + col_w[c], cur_x + col_w[c] + gap_x))
                cur_x += col_w[c] + gap_x

            for idx_r, r in enumerate(m["rows"]):
                rh = m["row_h"][r]
                for info in m["row_items"][r]:
                    c = info["col"]
                    info["x"] = col_x[c] + (col_w[c] - info["w"]) // 2
                    info["y"] = cy + (rh - info["h"]) // 2
                    info["cx"] = info["x"] + info["w"] // 2
                    info["cy"] = info["y"] + info["h"] // 2
                if idx_r < len(m["rows"]) - 1:
                    row_y_gaps.append((cy + rh, cy + rh + gap_y))
                cy += rh + gap_y
        else:
            for idx_r, r in enumerate(m["rows"]):
                rh = m["row_h"][r]
                rw = m["row_w"][r]
                cur_x = px + pkg_pad_x + (inner_box_w - rw) // 2
                ritems = m["row_items"][r]
                for idx_i, info in enumerate(ritems):
                    info["x"] = cur_x
                    info["y"] = cy + (rh - info["h"]) // 2
                    info["cx"] = info["x"] + info["w"] // 2
                    info["cy"] = info["y"] + info["h"] // 2
                    if idx_i < len(ritems) - 1:
                        col_x_gaps.append((cur_x + info["w"], cur_x + info["w"] + gap_x))
                    cur_x += info["w"] + gap_x
                if idx_r < len(m["rows"]) - 1:
                    row_y_gaps.append((cy + rh, cy + rh + gap_y))
                cy += rh + gap_y
        return py + m["h"]

    cl_bot = place_pkg("Client", left_x, outer_m, left_w)
    mo_y0 = cl_bot + inter_row_gap
    mo_bot = place_pkg("Model", left_x, mo_y0, left_w)

    be_bot = place_pkg("Backend", right_x, outer_m, right_w)
    ai_bot = be_bot
    if "AI-Service" in pkg_order:
        ai_y0 = be_bot + inter_row_gap
        ai_bot = place_pkg("AI-Service", right_x, ai_y0, right_w)

    total_w = right_x + right_w + outer_m
    total_h = max(mo_bot, ai_bot) + outer_m

    def add_lanes(target: list[int], center: int, count: int, step: int = 9) -> None:
        half = (count - 1) // 2
        for k in range(-half, half + 1):
            target.append(center + k * step)

    def merge_lanes(primary: list[int], secondary: list[int], min_gap: int = 8) -> list[int]:
        kept: list[int] = []
        for coord in primary + secondary:
            if all(abs(coord - k) >= min_gap for k in kept):
                kept.append(coord)
        return sorted(kept)

    xs_pri: list[int] = []
    add_lanes(xs_pri, outer_m // 2, 5, 9)
    center_mid_x = ((left_x + left_w) + right_x) // 2
    add_lanes(xs_pri, center_mid_x, 11, 9)
    add_lanes(xs_pri, total_w - outer_m // 2, 5, 9)
    for pr in pkg_rects.values():
        xs_pri.extend([pr["x"] + 13, pr["x"] + 23, pr["x"] + 33])
        xs_pri.extend([pr["x"] + pr["w"] - 13, pr["x"] + pr["w"] - 23, pr["x"] + pr["w"] - 33])
    for x0, x1 in col_x_gaps:
        add_lanes(xs_pri, (x0 + x1) // 2, 5, 9)

    xs_sec: list[int] = []
    for info in cls_info.values():
        xs_sec.extend([info["x"] - 14, info["x"] - 24, info["x"] + info["w"] + 14, info["x"] + info["w"] + 24])

    ys_pri: list[int] = []
    add_lanes(ys_pri, outer_m // 2, 5, 9)
    add_lanes(ys_pri, (cl_bot + mo_y0) // 2, 9, 9)
    if "AI-Service" in pkg_order:
        add_lanes(ys_pri, (be_bot + ai_y0) // 2, 9, 9)
    add_lanes(ys_pri, total_h - outer_m // 2, 5, 9)
    for pr in pkg_rects.values():
        ys_pri.extend([pr["y"] + 24, pr["y"] + 34, pr["y"] + pr["h"] - 14, pr["y"] + pr["h"] - 24])
    for y0, y1 in row_y_gaps:
        add_lanes(ys_pri, (y0 + y1) // 2, 5, 9)

    ys_sec: list[int] = []
    for info in cls_info.values():
        ys_sec.extend([info["y"] - 14, info["y"] + info["h"] + 14])

    xs_all = merge_lanes(xs_pri, xs_sec, min_gap=8)
    ys_all = merge_lanes(ys_pri, ys_sec, min_gap=8)
    return cls_info, pkg_rects, xs_all, ys_all, total_w, total_h


def screenshot_html(html_path: Path, png_path: Path, width: int, height: int) -> None:
    png_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="vp-chrome-") as prof:
        cmd = [
            str(DEFAULT_CHROME_EXE),
            "--headless=new",
            "--disable-gpu",
            f"--user-data-dir={prof}",
            f"--window-size={min(width + 40, 16000)},{min(height + 40, 16000)}",
            "--hide-scrollbars",
            f"--screenshot={png_path}",
            html_path.as_uri(),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def generate_one(
    tag: str,
    id_ns: str,
    diag_name: str,
    spec: dict,
    pkg_order: tuple[str, ...],
    layout_dims: tuple[int, ...],
    out_xml: Path,
    out_chrome_png: Path,
    out_vp_png: Path,
) -> None:
    print(f"\n=== Generating {tag} ({len(spec['classes'])} classes, {len(spec['connectors'])} conns) ===", flush=True)
    cls_info, pkg_rects, xs_all, ys_all, total_w, total_h = layout_diagram(spec, pkg_order, *layout_dims)
    router = PackageGridRouter(cls_info, pkg_rects, xs_all, ys_all)

    tier_map = {p: i for i, p in enumerate(("Model", "AI-Service", "Client", "Backend"))}

    def priority(c: dict) -> tuple[int, int]:
        a, b = cls_info[c["from"]], cls_info[c["to"]]
        same = 0 if a["pkg"] == b["pkg"] else 1
        tier = tier_map[a["pkg"]] if same == 0 else 4
        return (tier, abs(a["cx"] - b["cx"]) + abs(a["cy"] - b["cy"]))

    routed: list[tuple[dict, list[tuple[int, int]]]] = []
    sorted_conns = sorted(spec["connectors"], key=priority)
    for idx_r, c in enumerate(sorted_conns, 1):
        routed.append((c, router.route_pair(c["from"], c["to"])))
        if idx_r % 30 == 0 or idx_r == len(sorted_conns):
            print(f"[{tag} ROUTE] {idx_r}/{len(sorted_conns)}", flush=True)

    ids = IdGen(id_ns)
    src = BACKUP_XML.read_text(encoding="utf-8")
    project_open = src[: src.index("<Models>")]
    models_part = src[src.index("<Models>") : src.index("</Models>")]
    datatypes_xml = "\n".join(line for line in models_part.splitlines() if line.strip().startswith("<DataType "))

    diag_id = ids.next("DG")
    pkg_ids = {p: (ids.next("PK"), ids.next("PS")) for p in pkg_order}

    for info in cls_info.values():
        info["model_id"] = ids.next("CM")
        info["shape_id"] = ids.next("CS")
        info["attr_ids"] = [ids.next("AT") for _ in info["attrs"]]
        info["op_ids"] = [(ids.next("OP"), [ids.next("PR") for _ in o["params"]]) for o in info["ops"]]

    stereo_names = sorted({c["stereo"] for c in spec["classes"] if c["stereo"]})
    stereo_ids = {st: ids.next("ST") for st in stereo_names}
    stereos_xml = "\n".join(
        f'\t<Stereotype Abstract="false" BacklogActivityId="0" BaseType="Class" Documentation_plain="" IconPath_IsNull="true" '
        f'Id="{stereo_ids[st]}" Leaf="false" Name="{escape(st)}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" '
        f'QualityReason_IsNull="true" QualityScore="-1" Root="false" UserIDLastNumericValue="0" UserID_IsNull="true" Visibility="public"/>'
        for st in stereo_names
    )

    z_pkg_base = 2 + len(spec["classes"]) * 2 + 100
    z_conn_base = z_pkg_base + 100

    all_boxes = list(cls_info.values())
    all_segs = [(s0, s1) for _, pts in routed for s0, s1 in zip(pts, pts[1:])]
    placed_rects: list[tuple[int, int, int, int]] = []

    assoc_models: list[str] = []
    real_models: list[str] = []
    gen_models: list[str] = []
    conn_shapes: list[str] = []

    for idx, (c, pts) in enumerate(routed):
        kind = c["kind"]
        a_info, b_info = cls_info[c["from"]], cls_info[c["to"]]
        rel_id = ids.next("RL")
        conn_id = ids.next("CN")
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        bx, by = min(xs) - 10, min(ys) - 10
        bw, bh = max(20, max(xs) - min(xs) + 20), max(20, max(ys) - min(ys) + 20)
        mx, my = pts[len(pts) // 2]
        pts_xml = "\n".join(f'\t\t\t\t\t\t<Point X="{x}.0" Y="{y}.0"/>' for x, y in pts)

        if kind == "Assoc":
            fe_id, fq_id, te_id, tq_id = ids.next("AE"), ids.next("AQ"), ids.next("AE"), ids.next("AQ")
            fa_rect = place_mult_rect(pts[0], pts[1], c["from_mult"], True, c["agg"] != "None", all_boxes, all_segs, placed_rects)
            tb_rect = place_mult_rect(pts[-1], pts[-2], c["to_mult"], False, False, all_boxes, all_segs, placed_rects)
            ax, ay, aw, ah = fa_rect
            tbx, tby, tbw, tbh = tb_rect
            assoc_models.append(
                f'\t\t\t\t\t\t<Association Abstract="false" BacklogActivityId="0" Derived="false" Direction="From To" Documentation_plain="" '
                f'EndRelationshipFromMetaModelElement="{a_info["model_id"]}" EndRelationshipToMetaModelElement="{b_info["model_id"]}" '
                f'FinalSpecialization="false" Id="{rel_id}" Leaf="false" OrderingInProfile="-1" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" '
                f'PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true" Visibility="Unspecified">\n'
                f'\t\t\t\t\t\t\t<FromEnd><AssociationEnd AggregationKind="{c["agg"]}" BacklogActivityId="0" ConnectToCodeModel="1" Derived="false" DerivedUnion="false" '
                f'Documentation_plain="" EndModelElement="{a_info["model_id"]}" Id="{fe_id}" Leaf="false" Multiplicity="{escape(c["from_mult"])}" Navigable="Navigable" '
                f'PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" ReadOnly="false" Static="false" TypeModifier="" Visibility="Unspecified">\n'
                f'\t\t\t\t\t\t\t\t<Qualifier><Qualifier Id="{fq_id}" Name="" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}"/></Qualifier>\n'
                f'\t\t\t\t\t\t\t\t<Type><Class Idref="{a_info["model_id"]}" Name="{escape(a_info["name"])}"/></Type>\n'
                f'\t\t\t\t\t\t\t</AssociationEnd></FromEnd>\n'
                f'\t\t\t\t\t\t\t<ToEnd><AssociationEnd AggregationKind="None" BacklogActivityId="0" ConnectToCodeModel="1" Derived="false" DerivedUnion="false" '
                f'Documentation_plain="" EndModelElement="{b_info["model_id"]}" Id="{te_id}" Leaf="false" Multiplicity="{escape(c["to_mult"])}" Navigable="Navigable" '
                f'PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" ReadOnly="false" Static="false" TypeModifier="" Visibility="Unspecified">\n'
                f'\t\t\t\t\t\t\t\t<Qualifier><Qualifier Id="{tq_id}" Name="" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}"/></Qualifier>\n'
                f'\t\t\t\t\t\t\t\t<Type><Class Idref="{b_info["model_id"]}" Name="{escape(b_info["name"])}"/></Type>\n'
                f'\t\t\t\t\t\t\t</AssociationEnd></ToEnd>\n'
                f'\t\t\t\t\t\t\t<MasterView><Association Idref="{conn_id}"/></MasterView>\n'
                f'\t\t\t\t\t\t</Association>'
            )
            conn_shapes.append(
                f'\t\t\t\t<Association Background="rgb(122, 207, 245)" ConnectorLabelOrientation="4" ConnectorLineJumps="4" ConnectorStyle="Follow Diagram" '
                f'CreatorDiagramType="ClassDiagram" Foreground="rgb(0, 0, 0)" From="{a_info["shape_id"]}" FromConnectType="0" FromPinType="1" '
                f'HasMultiplicityAShape="true" HasMultiplicityBShape="true" HasRoleAShape="false" HasRoleBShape="false" Height="{bh}" Id="{conn_id}" '
                f'MetaModelElement="{rel_id}" Model="{rel_id}" ModelElementNameAlignment="9" PaintThroughLabel="2" RequestRebuild="false" '
                f'RequestRebuildFromEnd="false" RequestRebuildToEnd="false" Selectable="true" ShowConnectorName="2" ShowDirection="false" '
                f'ShowFromMultiplicity="true" ShowNavigationArrows="0" ShowStereotypes="true" ShowToMultiplicity="true" To="{b_info["shape_id"]}" ToConnectType="0" ToPinType="1" '
                f'UseFromShapeCenter="true" UseToShapeCenter="true" Width="{bw}" X="{bx}" Y="{by}" ZOrder="{z_conn_base + idx * 2}">\n'
                f'\t\t\t\t\t<MultiplicityBRectangle Height="{tbh}" Width="{tbw}" X="{tbx}" Y="{tby}"/>\n'
                f'\t\t\t\t\t<MultiplicityARectangle Height="{ah}" Width="{aw}" X="{ax}" Y="{ay}"/>\n'
                f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
                f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0"><Stroke/></Line>\n'
                f'\t\t\t\t\t<Caption Height="0" Side="None" Visible="true" Width="20" X="{mx}" Y="{my}"/>\n'
                f'\t\t\t\t\t<RoleA><MultiplicityCaption Height="{ah}" Width="{aw}" X="{ax}" Y="{ay}"/></RoleA>\n'
                f'\t\t\t\t\t<RoleB><MultiplicityCaption Height="{tbh}" Width="{tbw}" X="{tbx}" Y="{tby}"/></RoleB>\n'
                f'\t\t\t\t\t<Points>\n{pts_xml}\n\t\t\t\t\t</Points>\n'
                f'\t\t\t\t</Association>'
            )
            c["_fa_rect"] = fa_rect
            c["_tb_rect"] = tb_rect
        elif kind == "DirAssoc":
            fe_id, fq_id, te_id, tq_id = ids.next("AE"), ids.next("AQ"), ids.next("AE"), ids.next("AQ")
            assoc_models.append(
                f'\t\t\t\t\t\t<Association Abstract="false" BacklogActivityId="0" Derived="false" Direction="From To" Documentation_plain="" '
                f'EndRelationshipFromMetaModelElement="{a_info["model_id"]}" EndRelationshipToMetaModelElement="{b_info["model_id"]}" '
                f'FinalSpecialization="false" Id="{rel_id}" Leaf="false" OrderingInProfile="-1" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" '
                f'PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true" Visibility="Unspecified">\n'
                f'\t\t\t\t\t\t\t<FromEnd><AssociationEnd AggregationKind="None" BacklogActivityId="0" ConnectToCodeModel="1" Derived="false" DerivedUnion="false" '
                f'Documentation_plain="" EndModelElement="{a_info["model_id"]}" Id="{fe_id}" Leaf="false" Multiplicity="Unspecified" Navigable="Navigable" '
                f'PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" ReadOnly="false" Static="false" TypeModifier="" Visibility="Unspecified">\n'
                f'\t\t\t\t\t\t\t\t<Qualifier><Qualifier Id="{fq_id}" Name="" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}"/></Qualifier>\n'
                f'\t\t\t\t\t\t\t\t<Type><Class Idref="{a_info["model_id"]}" Name="{escape(a_info["name"])}"/></Type>\n'
                f'\t\t\t\t\t\t\t</AssociationEnd></FromEnd>\n'
                f'\t\t\t\t\t\t\t<ToEnd><AssociationEnd AggregationKind="None" BacklogActivityId="0" ConnectToCodeModel="1" Derived="false" DerivedUnion="false" '
                f'Documentation_plain="" EndModelElement="{b_info["model_id"]}" Id="{te_id}" Leaf="false" Multiplicity="Unspecified" Navigable="Navigable" '
                f'PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" ReadOnly="false" Static="false" TypeModifier="" Visibility="Unspecified">\n'
                f'\t\t\t\t\t\t\t\t<Qualifier><Qualifier Id="{tq_id}" Name="" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}"/></Qualifier>\n'
                f'\t\t\t\t\t\t\t\t<Type><Class Idref="{b_info["model_id"]}" Name="{escape(b_info["name"])}"/></Type>\n'
                f'\t\t\t\t\t\t\t</AssociationEnd></ToEnd>\n'
                f'\t\t\t\t\t\t\t<MasterView><Association Idref="{conn_id}"/></MasterView>\n'
                f'\t\t\t\t\t\t</Association>'
            )
            conn_shapes.append(
                f'\t\t\t\t<Association Background="rgb(122, 207, 245)" ConnectorLabelOrientation="4" ConnectorLineJumps="4" ConnectorStyle="Follow Diagram" '
                f'CreatorDiagramType="ClassDiagram" Foreground="rgb(0, 0, 0)" From="{a_info["shape_id"]}" FromConnectType="0" FromPinType="1" '
                f'HasMultiplicityAShape="false" HasMultiplicityBShape="false" HasRoleAShape="false" HasRoleBShape="false" Height="{bh}" Id="{conn_id}" '
                f'MetaModelElement="{rel_id}" Model="{rel_id}" ModelElementNameAlignment="9" PaintThroughLabel="2" RequestRebuild="false" '
                f'RequestRebuildFromEnd="false" RequestRebuildToEnd="false" Selectable="true" ShowConnectorName="2" ShowDirection="false" '
                f'ShowFromMultiplicity="true" ShowNavigationArrows="0" ShowStereotypes="true" ShowToMultiplicity="true" To="{b_info["shape_id"]}" ToConnectType="0" ToPinType="1" '
                f'UseFromShapeCenter="true" UseToShapeCenter="true" Width="{bw}" X="{bx}" Y="{by}" ZOrder="{z_conn_base + idx * 2}">\n'
                f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
                f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0"><Stroke/></Line>\n'
                f'\t\t\t\t\t<Points>\n{pts_xml}\n\t\t\t\t\t</Points>\n'
                f'\t\t\t\t</Association>'
            )
        elif kind == "Realization":
            real_models.append(
                f'\t\t\t\t\t\t<Realization BacklogActivityId="0" Documentation_plain="" '
                f'EndRelationshipFromMetaModelElement="{a_info["model_id"]}" EndRelationshipToMetaModelElement="{b_info["model_id"]}" '
                f'Id="{rel_id}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" Visibility="Unspecified">\n'
                f'\t\t\t\t\t\t\t<MasterView><Realization Idref="{conn_id}"/></MasterView>\n'
                f'\t\t\t\t\t\t</Realization>'
            )
            conn_shapes.append(
                f'\t\t\t\t<Realization Background="rgb(122, 207, 245)" ConnectorLabelOrientation="4" ConnectorLineJumps="4" ConnectorStyle="Follow Diagram" '
                f'Foreground="rgb(0, 0, 0)" From="{a_info["shape_id"]}" FromPinType="1" Height="{bh}" Id="{conn_id}" MetaModelElement="{rel_id}" Model="{rel_id}" '
                f'PaintThroughLabel="2" RequestRebuild="false" Selectable="true" ShowConnectorName="2" ShowStereotypes="true" To="{b_info["shape_id"]}" ToPinType="1" '
                f'UseFromShapeCenter="true" UseToShapeCenter="true" Width="{bw}" X="{bx}" Y="{by}" ZOrder="{z_conn_base + idx * 2}">\n'
                f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
                f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0"><Stroke/></Line>\n'
                f'\t\t\t\t\t<Points>\n{pts_xml}\n\t\t\t\t\t</Points>\n'
                f'\t\t\t\t</Realization>'
            )
        elif kind == "Generalization":
            gen_models.append(
                f'\t\t\t\t\t\t<Generalization Abstract="false" BacklogActivityId="0" ConnectToCodeModel="1" Documentation_plain="" '
                f'From="{a_info["model_id"]}" Id="{rel_id}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" '
                f'Substitutable="false" To="{b_info["model_id"]}" Visibility="Unspecified">\n'
                f'\t\t\t\t\t\t\t<MasterView><Generalization Idref="{conn_id}"/></MasterView>\n'
                f'\t\t\t\t\t\t</Generalization>'
            )
            conn_shapes.append(
                f'\t\t\t\t<Generalization Background="rgb(255, 255, 255)" ConnectorLabelOrientation="4" ConnectorLineJumps="4" ConnectorStyle="Follow Diagram" '
                f'Foreground="rgb(0, 0, 0)" From="{a_info["shape_id"]}" FromConnectType="0" FromPinType="1" Height="{bh}" Id="{conn_id}" '
                f'MetaModelElement="{rel_id}" Model="{rel_id}" ModelElementNameAlignment="9" PaintThroughLabel="2" RequestRebuild="false" '
                f'RequestRebuildFromEnd="false" RequestRebuildToEnd="false" Selectable="true" ShowConnectorName="2" To="{b_info["shape_id"]}" ToConnectType="0" ToPinType="1" '
                f'UseFromShapeCenter="true" UseToShapeCenter="true" Width="{bw}" X="{bx}" Y="{by}" ZOrder="{z_conn_base + idx * 2}">\n'
                f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
                f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0"><Stroke/></Line>\n'
                f'\t\t\t\t\t<Points>\n{pts_xml}\n\t\t\t\t\t</Points>\n'
                f'\t\t\t\t</Generalization>'
            )

    rel_subcontainers = [
        f'\t\t\t\t<ModelRelationshipContainer BacklogActivityId="0" Id="{ids.next("RC")}" Name="Association" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}">\n'
        f'\t\t\t\t\t<ModelChildren>\n' + "\n".join(assoc_models) + '\n\t\t\t\t\t</ModelChildren>\n\t\t\t\t</ModelRelationshipContainer>'
    ]
    if real_models:
        rel_subcontainers.append(
            f'\t\t\t\t<ModelRelationshipContainer BacklogActivityId="0" Id="{ids.next("RC")}" Name="Realization" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}">\n'
            f'\t\t\t\t\t<ModelChildren>\n' + "\n".join(real_models) + '\n\t\t\t\t\t</ModelChildren>\n\t\t\t\t</ModelRelationshipContainer>'
        )
    if gen_models:
        rel_subcontainers.append(
            f'\t\t\t\t<ModelRelationshipContainer BacklogActivityId="0" Id="{ids.next("RC")}" Name="Generalization" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}">\n'
            f'\t\t\t\t\t<ModelChildren>\n' + "\n".join(gen_models) + '\n\t\t\t\t\t</ModelChildren>\n\t\t\t\t</ModelRelationshipContainer>'
        )
    rel_container_xml = (
        f'\t\t<ModelRelationshipContainer BacklogActivityId="0" Documentation_plain="" Id="{ids.next("RC")}" Name="relationships" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}">\n'
        f'\t\t\t<ModelChildren>\n' + "\n".join(rel_subcontainers) + '\n\t\t\t</ModelChildren>\n\t\t</ModelRelationshipContainer>'
    )

    pkg_models_xml: list[str] = []
    pkg_shapes_xml: list[str] = []
    z_order = 2
    z_pkg = z_pkg_base
    for pname in pkg_order:
        pm_id, ps_id = pkg_ids[pname]
        prect = pkg_rects[pname]
        p_classes = [i for i in cls_info.values() if i["pkg"] == pname]
        cls_models_str: list[str] = []
        cls_shapes_str: list[str] = []

        for info in p_classes:
            stereo_block = (
                f'\n\t\t\t\t\t<Stereotypes><Stereotype Idref="{stereo_ids[info["stereo"]]}" Name="{escape(info["stereo"])}"/></Stereotypes>'
                if info["stereo"] else ""
            )
            attr_xml = "\n".join(
                f'\t\t\t\t\t\t<Attribute Abstract="false" Aggregation="None" AllowEmptyName="false" BacklogActivityId="0" ConnectToCodeModel="1" '
                f'Derived="false" DerivedUnion="false" Documentation_plain="" HasGetter="false" HasSetter="false" Id="{aid}" IsID="false" Leaf="false" '
                f'Multiplicity="Unspecified" Name="{escape(aname)}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" '
                f'ReadOnly="false" Scope="instance" Type="{escape(atype)}" TypeModifier="{"[]" if is_arr else ""}" Visibility="{vis}" Visible="true"/>'
                for aid, (aname, atype, is_arr, vis) in zip(info["attr_ids"], info["attrs"])
            )
            op_xml_parts: list[str] = []
            for (oid, pids), o in zip(info["op_ids"], info["ops"]):
                p_inner = ""
                if pids:
                    p_lines = "\n".join(
                        f'\t\t\t\t\t\t\t\t<Parameter BacklogActivityId="0" Direction="in" Documentation_plain="" Id="{pid}" Multiplicity="Unspecified" '
                        f'Name="{escape(pn)}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" Type="{escape(pt)}" TypeModifier=""/>'
                        for pid, (pn, pt) in zip(pids, o["params"])
                    )
                    p_inner = f"\n\t\t\t\t\t\t\t<ModelChildren>\n{p_lines}\n\t\t\t\t\t\t\t</ModelChildren>\n\t\t\t\t\t\t"
                op_xml_parts.append(
                    f'\t\t\t\t\t\t<Operation Abstract="false" BacklogActivityId="0" BodyCondition_IsNull="true" ConnectToCodeModel="1" Documentation_plain="" '
                    f'Id="{oid}" Leaf="false" Lower_IsNull="true" Name="{escape(o["name"])}" Ordered="false" PmAuthor="{AUTHOR}" '
                    f'PmCreateDateTime="{NOW}" PmLastModified="{NOW}" Query="false" ReturnType="{escape(o["ret"])}" ReturnTypeDocumentation_plain="" Scope="instance" Static="false" '
                    f'TypeModifier="" Unique="true" Upper_IsNull="true" Visibility="{o["vis"]}" Visible="true">{p_inner}</Operation>'
                )
            members_inner = "\n".join([x for x in (attr_xml, "\n".join(op_xml_parts)) if x])
            cls_models_str.append(
                f'\t\t\t\t<Class Abstract="false" Active="false" BacklogActivityId="0" BusinessKeyMutable="true" BusinessModel="false" ConnectToCodeModel="1" '
                f'Documentation_plain="" FinalSpecialization="false" Id="{info["model_id"]}" Leaf="false" Name="{escape(info["name"])}" '
                f'PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" Root="false" Visibility="public">{stereo_block}\n'
                f'\t\t\t\t\t<ModelChildren>\n{members_inner}\n\t\t\t\t\t</ModelChildren>\n'
                f'\t\t\t\t\t<MasterView><Class Idref="{info["shape_id"]}" Name="{escape(info["name"])}"/></MasterView>\n'
                f'\t\t\t\t</Class>'
            )

            z_order += 2
            cls_shapes_str.append(
                f'\t\t\t\t\t<Class AttributeSortType="0" Background="rgb(122, 207, 245)" ConnectToPoint="true" ConnectionPointType="2" CoverConnector="false" '
                f'CreatorDiagramType="ClassDiagram" DisplayAsRobustnessAnalysisIcon="true" EnumerationLiteralSortType="0" Foreground="rgb(0, 0, 0)" '
                f'Height="{info["h"]}" Id="{info["shape_id"]}" InterfaceBall="false" KShDrOp="false" KSwCsMbSt="true" LShCmMl="false" LshRfAts="0" '
                f'MShDrAt="false" MSwTpPts="true" MetaModelElement="{info["model_id"]}" Model="{info["model_id"]}" ModelElementNameAlignment="4" '
                f'Name="{escape(info["name"])}" OperationSortType="0" OverrideAppearanceWithStereotypeIcon="true" ParentConnectorDTheta="0.0" '
                f'ParentConnectorHeaderLength="40" ParentConnectorLineLength="10" PresentationOption="4" PrimitiveShapeType="0" ReceptionSortType="0" '
                f'RequestDefaultSize="false" RequestFitSize="false" Selectable="true" ShowAllocatedFrom="0" ShowAllocatedTo="0" ShowAttributeType="1" '
                f'ShowAttributesCodeDetails="0" ShowAttributesPropertyModifiers="0" ShowAttributesType="0" ShowClassMemberConstraints="true" '
                f'ShowEllipsisForUnshownMembers="0" ShowEmptyCompartments="0" ShowEnumerationLiteralType="1" ShowInitialAttributeValue="true" '
                f'ShowOperationParameterDirection="false" ShowOperationProperties="false" ShowOperationRaisedExceptions="false" ShowOperationSignature="true" '
                f'ShowOperationTemplateParameters="false" ShowOperationType="1" ShowOperationsCodeDetails="0" ShowOperationsParameters="0" '
                f'ShowOperationsReturnType="0" ShowOwnerOption="3" ShowParameterNameInOperationSignature="true" ShowParametersCodeDetails="0" '
                f'ShowReceptionType="1" ShowStereotypes="true" ShowStereotypeIconName="0" ShowTaggedValues="0" ShowTypeOption="0" '
                f'SuppressImplied1MultiplicityForAttribute="0" VisibilityStyle="1" Width="{info["w"]}" WpMbs="false" X="{info["x"]}" Y="{info["y"]}" ZOrder="{z_order}">\n'
                f'\t\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
                f'\t\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0"><Stroke/></Line>\n'
                f'\t\t\t\t\t\t<Caption Height="{info["cap_h"]}" InternalHeight="-2147483648" InternalWidth="-2147483648" Side="FreeMove" Visible="true" Width="{info["w"]}" X="0" Y="0"/>\n'
                f'\t\t\t\t\t\t<FillColor Color="rgb(122, 207, 245)" Style="1" Transparency="0" Type="1"/>\n'
                f'\t\t\t\t\t\t<CompartmentFont Value="none"/>\n'
                f'\t\t\t\t\t</Class>'
            )

        pkg_models_xml.append(
            f'\t\t<Package Abstract="false" BacklogActivityId="0" ConnectToCodeModel="1" DefaultDiagramId_IsNull="true" Documentation_plain="" '
            f'Id="{pm_id}" Leaf="false" Name="{escape(pname)}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" Root="false" Visibility="public">\n'
            f'\t\t\t<ModelChildren>\n' + "\n".join(cls_models_str) + '\n\t\t\t</ModelChildren>\n'
            f'\t\t\t<MasterView><Package Idref="{ps_id}" Name="{escape(pname)}"/></MasterView>\n'
            f'\t\t</Package>'
        )
        z_pkg += 2
        pkg_shapes_xml.append(
            f'\t\t\t\t<Package Background="rgb(122, 207, 245)" ConnectToPoint="false" ConnectionPointType="2" CoverConnector="false" '
            f'Foreground="rgb(0, 0, 0)" Height="{prect["h"]}" Id="{ps_id}" MetaModelElement="{pm_id}" Model="{pm_id}" ModelElementNameAlignment="1" '
            f'Name="{escape(pname)}" OverrideAppearanceWithStereotypeIcon="true" ParentConnectorDTheta="0.0" PresentationOption="4" PrimitiveShapeType="0" '
            f'RequestDefaultSize="false" RequestFitSize="false" Selectable="true" ShowAllocatedFrom="0" ShowAllocatedTo="0" ShowOwnerOption="3" '
            f'ShowPackageNameStyle="2" ShowStereotypeIconName="0" ShowTaggedValues="0" Width="{prect["w"]}" X="{prect["x"]}" Y="{prect["y"]}" ZOrder="{z_pkg}">\n'
            f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
            f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0"><Stroke/></Line>\n'
            f'\t\t\t\t\t<FillColor Color="rgb(122, 207, 245)" Style="1" Transparency="0" Type="1"/>\n'
            f'\t\t\t\t\t<DiagramElementChildren>\n' + "\n".join(cls_shapes_str) + '\n\t\t\t\t\t</DiagramElementChildren>\n'
            f'\t\t\t\t</Package>'
        )

    full_xml = (
        f'{project_open}<Models>\n{datatypes_xml}\n{stereos_xml}\n{rel_container_xml}\n'
        + "\n".join(pkg_models_xml)
        + f'\n\t</Models>\n\t<Diagrams>\n'
        f'\t\t<ClassDiagram AlignToGrid="false" AutoFitShapesSize="false" Background="rgb(255, 255, 255)" '
        f'ConnectionPointStyle="0" ConnectorLabelOrientation="0" ConnectorStyle="1" DiagramBackground="rgb(255, 255, 255)" '
        f'Documentation_plain="" GridColor="rgb(192, 192, 192)" GridVisible="false" Height="{total_h}" HideEmptyCompartmentsInErd="false" '
        f'Id="{diag_id}" Maximized="true" Name="{escape(diag_name)}" PaintConnectorThroughLabel="false" PmAuthor="{AUTHOR}" '
        f'PmCreateDateTime="{NOW}" PmLastModified="{NOW}" ShowActivityStateNodeCaption="524287" ShowAssociationNavigationArrows="3" '
        f'ShowAttributeType="1" ShowClassEmptyCompartments="2" ShowConnectorName="2" ShowOperationsParameters="1" ShowOperationsReturnType="1" '
        f'ShowOperationSignature="true" ShowPackageNameStyle="0" ShowStereotypes="true" ShowFromMultiplicity="true" ShowToMultiplicity="true" '
        f'Visible="true" Width="{total_w}" X="0" Y="0" ZoomRatio="1.0">\n'
        f'\t\t\t<Shapes>\n' + "\n".join(pkg_shapes_xml) + '\n\t\t\t</Shapes>\n'
        f'\t\t\t<Connectors>\n' + "\n".join(conn_shapes) + '\n\t\t\t</Connectors>\n'
        f'\t\t</ClassDiagram>\n\t</Diagrams>\n</Project>\n'
    )

    out_xml.parent.mkdir(parents=True, exist_ok=True)
    out_xml.write_text(full_xml, encoding="utf-8")
    if DATA_ZIP.exists():
        shutil.copy2(DATA_ZIP, out_xml.parent / "data.zip")

    metrics = audit_detailed_xml(out_xml)
    print(f"[{tag} AUDIT] {metrics} canvas=({total_w},{total_h})", flush=True)
    assert (
        metrics["dependencies"] == 0
        and metrics["arrowed_assocs"] == 0
        and metrics["non_ortho"] == 0
        and metrics["box_hits"] == 0
        and metrics["u_turns"] == 0
        and metrics["col_overlaps"] == 0
    ), metrics

    # Chrome SVG fast preview
    svg_parts = [
        f'<svg viewBox="0 0 {total_w} {total_h}" width="{total_w}" height="{total_h}" xmlns="http://www.w3.org/2000/svg" '
        f'style="background:#fff;font-family:Dialog,Segoe UI,Arial,sans-serif;">'
    ]
    for pname in pkg_order:
        pr = pkg_rects[pname]
        px, py, pw, ph = pr["x"], pr["y"], pr["w"], pr["h"]
        svg_parts.append(f'<rect x="{px}" y="{py-22}" width="110" height="22" fill="rgb(122,207,245)" stroke="#000" stroke-width="1.3"/>')
        svg_parts.append(f'<rect x="{px}" y="{py}" width="{pw}" height="{ph}" fill="rgb(122,207,245)" fill-opacity="0.45" stroke="#000" stroke-width="1.5"/>')
        svg_parts.append(f'<text x="{px+pw/2}" y="{py+16}" font-size="12.5" font-weight="700" text-anchor="middle">{escape(pname)}</text>')

    for c, pts in routed:
        k = c["kind"]
        dash = ' stroke-dasharray="6,4"' if k == "Realization" else ""
        pstr = " ".join(f"{x},{y}" for x, y in pts)
        svg_parts.append(f'<polyline points="{pstr}" fill="none" stroke="#000" stroke-width="1.2"{dash}/>')
        if k == "Assoc":
            if c["agg"] != "None":
                x0, y0 = pts[0]
                x1, y1 = pts[1]
                dx = 1 if x1 > x0 else (-1 if x1 < x0 else 0)
                dy = 1 if y1 > y0 else (-1 if y1 < y0 else 0)
                px_, py_ = -dy, dx
                d_pts = f"{x0},{y0} {x0+dx*6+px_*4},{y0+dy*6+py_*4} {x0+dx*12},{y0+dy*12} {x0+dx*6-px_*4},{y0+dy*6-py_*4}"
                fill_c = "#000" if c["agg"] == "Composited" else "#fff"
                svg_parts.append(f'<polygon points="{d_pts}" fill="{fill_c}" stroke="#000" stroke-width="1.2"/>')
            ax, ay, aw, ah = c["_fa_rect"]
            bx_, by_, bw_, bh_ = c["_tb_rect"]
            svg_parts.append(f'<text x="{ax+aw/2}" y="{ay+12}" font-size="11" font-weight="600" text-anchor="middle">{escape(c["from_mult"])}</text>')
            svg_parts.append(f'<text x="{bx_+bw_/2}" y="{by_+12}" font-size="11" font-weight="600" text-anchor="middle">{escape(c["to_mult"])}</text>')
        elif k in ("Realization", "Generalization"):
            x0, y0 = pts[1]
            x1, y1 = pts[0]
            dx = 1 if x1 > x0 else (-1 if x1 < x0 else 0)
            dy = 1 if y1 > y0 else (-1 if y1 < y0 else 0)
            px_, py_ = -dy, dx
            t_pts = f"{x1},{y1} {x1-dx*10+px_*5},{y1-dy*10+py_*5} {x1-dx*10-px_*5},{y1-dy*10-py_*5}"
            svg_parts.append(f'<polygon points="{t_pts}" fill="#fff" stroke="#000" stroke-width="1.2"/>')

    for info in cls_info.values():
        x, y, w, h = info["x"], info["y"], info["w"], info["h"]
        svg_parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="rgb(122,207,245)" stroke="#000" stroke-width="1.3"/>')
        ch = info["cap_h"]
        svg_parts.append(f'<line x1="{x}" y1="{y+ch}" x2="{x+w}" y2="{y+ch}" stroke="#000" stroke-width="1.0"/>')
        if info["stereo"]:
            svg_parts.append(f'<text x="{x+w/2}" y="{y+13}" font-size="10.5" text-anchor="middle">&lt;&lt;{escape(info["stereo"])}&gt;&gt;</text>')
            svg_parts.append(f'<text x="{x+w/2}" y="{y+27}" font-size="11.5" font-weight="700" text-anchor="middle">{escape(info["name"])}</text>')
        else:
            svg_parts.append(f'<text x="{x+w/2}" y="{y+14}" font-size="11.5" font-weight="700" text-anchor="middle">{escape(info["name"])}</text>')
        cy = y + ch
        if info["attrs"]:
            for i, (an, at, arr, vis) in enumerate(info["attrs"]):
                svg_parts.append(f'<text x="{x+7}" y="{cy+14+i*15}" font-size="10.5">{escape(fmt_attr(an, at, arr, vis))}</text>')
            cy += 4 + 15 * len(info["attrs"])
            if info["ops"]:
                svg_parts.append(f'<line x1="{x}" y1="{cy}" x2="{x+w}" y2="{cy}" stroke="#000" stroke-width="1.0"/>')
        if info["ops"]:
            for i, o in enumerate(info["ops"]):
                svg_parts.append(f'<text x="{x+7}" y="{cy+14+i*15}" font-size="10.5">{escape(fmt_op(o))}</text>')

    svg_parts.append("</svg>")
    with tempfile.TemporaryDirectory(prefix="vp-html-") as tmpd:
        html_p = Path(tmpd) / "preview.html"
        scale = min(1.0, 14000 / max(total_w, total_h))
        html_p.write_text(f"<!DOCTYPE html><html><body style='margin:0'>{''.join(svg_parts)}</body></html>", encoding="utf-8")
        if scale < 1.0:
            scaled_svg = svg_parts[0].replace(f'width="{total_w}" height="{total_h}"', f'width="{int(total_w*scale)}" height="{int(total_h*scale)}"')
            html_p.write_text(f"<!DOCTYPE html><html><body style='margin:0'>{scaled_svg}{''.join(svg_parts[1:])}</body></html>", encoding="utf-8")
        screenshot_html(html_p, out_chrome_png, int(total_w * scale), int(total_h * scale))
    print(f"[{tag} CHROME] Wrote {out_chrome_png}", flush=True)

    rt = verify_with_vp_cli(out_xml, out_vp_png=out_vp_png, vp_scripts=DEFAULT_VP_SCRIPTS)
    print(f"[{tag} VP ROUNDTRIP] {rt} -> {out_vp_png}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate split Detailed Class Diagrams.")
    parser.add_argument("--only", choices=("apply", "hr", "all"), default="all")
    args = parser.parse_args()

    model_attrs, model_assocs = load_model_xml(MODEL_CD_XML)

    # 1. Candidate Apply & AI CV Matching (4 packages)
    if args.only in ("apply", "all"):
        generate_one(
            tag="CANDIDATE-APPLY",
            id_ns="DC3",
            diag_name="Detailed Class Diagram - Candidate Application & AI CV Matching",
            spec=build_candidate_apply_spec(model_attrs, model_assocs),
            pkg_order=("Client", "Model", "Backend", "AI-Service"),
            layout_dims=(4, 4, 4, 3, 5, 3),
            out_xml=MOD_DIR / "detailed-class-candidate-apply.xml",
            out_chrome_png=IMG_DIR / "detailed-class-candidate-apply-chrome.png",
            out_vp_png=IMG_DIR / "detailed-class-candidate-apply.png",
        )

    # 2. HR Review & Interview Scheduling (3 packages — no AI-Service)
    if args.only in ("hr", "all"):
        generate_one(
            tag="HR-INTERVIEW",
            id_ns="DC4",
            diag_name="Detailed Class Diagram - HR Review & Interview Scheduling",
            spec=build_hr_review_interview_spec(model_attrs, model_assocs),
            pkg_order=("Client", "Model", "Backend"),
            layout_dims=(3, 4, 4, 3, 5, 0),
            out_xml=MOD_DIR / "detailed-class-hr-review-interview.xml",
            out_chrome_png=IMG_DIR / "detailed-class-hr-review-interview-chrome.png",
            out_vp_png=IMG_DIR / "detailed-class-hr-review-interview.png",
        )


if __name__ == "__main__":
    main()
