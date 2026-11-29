"""Generate Detailed Class Diagram (4 Packages: Client, Model, Backend, AI-Service)
for Module 2.5.2 (Application, Interview Scheduling & AI Matching) in Visual Paradigm 16.1.1 XML.

Conforms 100% to:
- Codebase ground truth across React UI (.tsx), *Api.ts, NestJS MVC Controllers/Services/Workers/DTOs,
  FastAPI AI-Service Router/MatchService/Scorers/Schemas, and Module 2.5.2 Entities.
- Project guidelines: 4 VP <Package> containers, Model exact copy (13 entities / 301 attrs / 23 assocs),
  project.xml UI control naming conventions + stereotypes, zero-overlap orthogonal routing.
"""

from __future__ import annotations

import heapq
import os
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(r"d:\Workspace\Fullstack\talentpulse")
sys.path.insert(0, str(ROOT / ".agents" / "skills" / "visual-paradigm-uml" / "scripts"))

from vp_ortho_router import seg_hits_box, simplify_ortho  # noqa: E402

VP_DIR = ROOT / "docs" / "vp"
MOD_DIR = VP_DIR / "module-application-interview"
MODEL_CD_XML = MOD_DIR / "class-application-interview.xml"
BACKUP_XML = VP_DIR / "class-diagram" / "project.sample-backup.xml"
DATA_ZIP = VP_DIR / "data.zip"
OUT_XML = MOD_DIR / "detailed-class-application-interview.xml"
OUT_IMG_CHROME = ROOT / "docs" / "images" / "detailed-class-application-interview-chrome.png"
OUT_IMG_VP = ROOT / "docs" / "images" / "detailed-class-application-interview.png"
VP_SCRIPTS = Path(r"C:\Program Files\Visual Paradigm CE 17.2\scripts")
CHROME_EXE = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")

AUTHOR = "PCM"
NOW = "2026-11-29T00:30:00.000"


class IdGen:
    def __init__(self, ns: str = "DC2") -> None:
        self.ns = ns
        self.n = 0

    def next(self, prefix: str) -> str:
        self.n += 1
        return f"{self.ns}{prefix}{self.n:011d}"


def load_model_truth() -> tuple[dict[str, list[tuple[str, str, bool]]], list[dict]]:
    """Extract exact 13 entities (301 attrs) and 23 associations from class-application-interview.xml."""
    tree = ET.parse(MODEL_CD_XML)
    models = tree.getroot().find("./Models")
    id_to_name: dict[str, str] = {}
    attrs_by_name: dict[str, list[tuple[str, str, bool]]] = {}
    for cls in models.findall("./Class"):
        if "Id" in cls.attrib and cls.find("./ModelChildren") is not None:
            cname = cls.attrib["Name"]
            cid = cls.attrib["Id"]
            id_to_name[cid] = cname
            attrs_by_name[cname] = [
                (
                    a.attrib["Name"],
                    a.attrib.get("Type", ""),
                    a.attrib.get("TypeModifier", "") == "[]",
                )
                for a in cls.findall("./ModelChildren/Attribute")
            ]
    assocs: list[dict] = []
    for a in models.findall(".//Association"):
        if "Id" in a.attrib and a.find("./FromEnd/AssociationEnd") is not None:
            fe = a.find("./FromEnd/AssociationEnd")
            te = a.find("./ToEnd/AssociationEnd")
            assocs.append(
                {
                    "kind": "Assoc",
                    "from": f"m_{id_to_name[fe.attrib['EndModelElement']]}",
                    "to": f"m_{id_to_name[te.attrib['EndModelElement']]}",
                    "agg": fe.attrib.get("AggregationKind", "None"),
                    "from_mult": fe.attrib.get("Multiplicity", "1"),
                    "to_mult": te.attrib.get("Multiplicity", "0..*"),
                }
            )
    assert len(attrs_by_name) == 13, f"Expected 13 Model classes, got {len(attrs_by_name)}"
    assert sum(len(v) for v in attrs_by_name.values()) == 301, "Expected 301 Model attrs"
    assert len(assocs) == 23, f"Expected 23 Model associations, got {len(assocs)}"
    return attrs_by_name, assocs


def op(name: str, ret: str = "void", params: list[tuple[str, str]] | None = None, vis: str = "public") -> dict:
    return {"name": name, "ret": ret, "params": params or [], "vis": vis}


def fmt_attr(aname: str, atype: str, is_arr: bool, vis: str = "private") -> str:
    sym = "-" if vis == "private" else "+"
    return f"{sym} {aname} : {atype}{'[]' if is_arr else ''}"


def fmt_op(o: dict) -> str:
    sym = "-" if o["vis"] == "private" else "+"
    pstr = ", ".join(f"{pn} : {pt}" for pn, pt in o["params"])
    ret_part = f" : {o['ret']}" if o["ret"] else ""
    return f"{sym} {o['name']}({pstr}){ret_part}"


def build_spec(model_attrs: dict[str, list[tuple[str, str, bool]]], model_assocs: list[dict]) -> dict:
    classes: list[dict] = []

    # ------------------------------------------------------------------
    # PACKAGE 1: Client (Top-Left, 4 cols x 6 rows: UI .tsx + <<API>> + <<DTO>>)
    # ------------------------------------------------------------------
    def add_cls(pkg: str, key: str, name: str, col: int, row: int, stereo: str | None, attrs: list[tuple[str, str, bool]], ops: list[dict]):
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

    add_cls(
        "Client", "c_JobDetailPage", "JobDetailPage.tsx", 0, 0, None,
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
        "Client", "c_JobApplyModal", "JobApplyModal.tsx", 1, 0, None,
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
        "Client", "c_JobDetailsPage", "JobDetailsPage.tsx", 2, 0, None,
        [
            ("selCv", "Select", False),
            ("inCoverLetter", "Input", False),
            ("btnApply", "Button", False),
            ("job", "Job", False),
            ("uploadedCvs", "UserCV", True),
        ],
        [op("apply", "void")],
    )
    add_cls(
        "Client", "c_AppliedJobsPage", "AppliedJobsPage.tsx", 3, 0, None,
        [
            ("btnStatusTabs", "Button", True),
            ("btnWithdraw", "Button", False),
            ("btnRemindHR", "Button", False),
            ("btnConfirmInterview", "Button", False),
            ("btnDeclineInterview", "Button", False),
            ("modalWithdraw", "Modal", False),
            ("inWithdrawReason", "Input", False),
            ("modalDecline", "Modal", False),
            ("inDeclineReason", "Input", False),
            ("applications", "AppliedJobItem", True),
            ("interviews", "InterviewRoundItem", True),
        ],
        [
            op("fetchData", "void"),
            op("handleRemindHR", "void", [("appId", "String"), ("companyName", "String")]),
            op("handleWithdrawApplication", "void"),
            op("handleConfirmInterview", "void", [("roundId", "String")]),
            op("handleDeclineInterview", "void"),
            op("toggleAccordion", "void", [("id", "String")]),
        ],
    )

    add_cls(
        "Client", "c_EmployerDashboardPage", "EmployerDashboardPage.tsx", 0, 1, None,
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
        "Client", "c_CandidateManagementTab", "CandidateManagementTab.tsx", 1, 1, None,
        [
            ("inSearchName", "Input", False),
            ("selJobFilter", "Select", False),
            ("selStatusFilter", "Select", False),
            ("tblApplications", "Table", False),
            ("selRowStatus", "Select", False),
            ("btnAiRanking", "Button", False),
            ("btnExportCsv", "Button", False),
            ("modalCvDetail", "Modal", False),
            ("modalAiRanking", "Modal", False),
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
            op("handleOpenAiRanking", "void", [("jobId", "String")]),
            op("handleOpenRankedCandidateDetail", "void", [("candidate", "AIRankedCandidate")]),
            op("handleConfirmInterviewStatus", "void", [("e", "FormEvent")]),
            op("handleExportCSV", "void"),
        ],
    )
    add_cls(
        "Client", "c_CandidateNarrative", "CandidateNarrative.tsx", 2, 1, None,
        [
            ("btnToggleAnalysis", "Button", False),
            ("expanded", "Boolean", False),
            ("result", "MatchNarrative", False),
            ("loading", "Boolean", False),
            ("failure", "String", False),
        ],
        [
            op("load", "void"),
            op("statement", "Object", [("item", "Object"), ("idx", "Number")]),
        ],
    )
    add_cls(
        "Client", "c_InterviewCalendarTab", "InterviewCalendarTab.tsx", 3, 1, None,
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
        "Client", "c_cvApi", "cvApi", 0, 2, "API",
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
        "Client", "c_applicationsApi", "applicationsApi", 1, 2, "API",
        [],
        [
            op("create", "AppliedJobItem", [("input", "CreateApplicationInput"), ("accessToken", "String")]),
        ],
    )
    add_cls(
        "Client", "c_employerApi", "employerApi", 2, 2, "API",
        [],
        [
            op("getApplications", "Object", [("query", "Object"), ("token", "String")]),
            op("getApplicationsByJob", "Object", [("jobId", "String"), ("query", "Object")]),
            op("getApplicationsByCompany", "Object", [("query", "Object"), ("token", "String")]),
            op("getApplicationDetail", "ApplicationItem", [("id", "String"), ("token", "String")]),
            op("markApplicationAsViewed", "ApplicationItem", [("id", "String"), ("token", "String")]),
            op("updateApplicationStatus", "ApplicationItem", [("id", "String"), ("status", "String")]),
            op("withdrawApplication", "ApplicationItem", [("id", "String"), ("data", "Object")]),
            op("getAIRankedCandidates", "AIRankedCandidate[]", [("jobId", "String"), ("topN", "Number")]),
            op("getMatchNarrative", "MatchNarrative", [("jobId", "String"), ("appId", "String")]),
            op("getCalendarInterviews", "InterviewRoundItem[]", [("params", "Object"), ("token", "String")]),
            op("getInterviews", "InterviewRoundItem[]", [("params", "Object"), ("token", "String")]),
            op("createInterviewRound", "InterviewRoundItem", [("data", "CreateInterviewRoundPayload")]),
            op("updateInterviewRound", "InterviewRoundItem", [("id", "String"), ("data", "Object")]),
            op("confirmInterview", "InterviewRoundItem", [("id", "String"), ("data", "Object")]),
            op("sendOnlineInterviewInvite", "InterviewRoundItem", [("id", "String"), ("msg", "String")]),
        ],
    )

    # Row 3..5 inside Client: Frontend Request/Response DTOs (<<DTO>>)
    add_cls(
        "Client", "c_CreateUserCVDto", "CreateUserCVDto", 0, 3, "DTO",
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
        "Client", "c_CreateApplicationInput", "CreateApplicationInput", 1, 3, "DTO",
        [
            ("cvId", "String", False),
            ("jobId", "String", False),
            ("companyId", "String", False),
            ("coverLetter", "String", False),
        ],
        [],
    )
    add_cls(
        "Client", "c_ApplicationItem", "ApplicationItem", 2, 3, "DTO",
        [
            ("_id", "String", False),
            ("aiScore", "Object", False),
            ("status", "ApplicationStatusType", False),
            ("version", "Number", False),
            ("withdrawnAt", "String", False),
            ("withdrawReason", "String", False),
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
        "Client", "c_CreateInterviewRoundPayload", "CreateInterviewRoundPayload", 3, 3, "DTO",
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
        "Client", "c_AiCvMatchingConsentPolicy", "AiCvMatchingConsentPolicy", 0, 4, "DTO",
        [
            ("scope", "String", False),
            ("consentVersion", "String", False),
            ("policyHash", "String", False),
        ],
        [],
    )
    add_cls(
        "Client", "c_AppliedJobItem", "AppliedJobItem", 1, 4, "DTO",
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
    add_cls(
        "Client", "c_AIRankedCandidate", "AIRankedCandidate", 2, 4, "DTO",
        [
            ("analysisVersionKey", "String", False),
            ("applicationId", "String", False),
            ("candidateId", "String", False),
            ("candidateName", "String", False),
            ("candidateEmail", "String", False),
            ("cvId", "String", False),
            ("cvTitle", "String", False),
            ("cvUrl", "String", False),
            ("matchScore", "Number", False),
            ("analysisAvailable", "Boolean", False),
            ("aiAnalysis", "HRMatchingAnalysis", False),
            ("matchedSkills", "String", True),
            ("missingSkills", "String", True),
            ("shortExplanation", "String", False),
            ("applicationStatus", "String", False),
            ("appliedAt", "String", False),
        ],
        [],
    )
    add_cls(
        "Client", "c_InterviewRoundItem", "InterviewRoundItem", 3, 4, "DTO",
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
        "Client", "c_AiCvMatchingConsent", "AiCvMatchingConsent", 0, 5, "DTO",
        [
            ("_id", "String", False),
            ("status", "String", False),
            ("grantedAt", "String", False),
            ("revokedAt", "String", False),
        ],
        [],
    )
    add_cls(
        "Client", "c_MatchNarrative", "MatchNarrative", 1, 5, "DTO",
        [
            ("analysisVersionKey", "String", False),
            ("locale", "String", False),
            ("source", "String", False),
            ("fallbackReason", "String", False),
            ("narrativeVersion", "String", False),
            ("analysis", "Object", False),
            ("evidenceLabels", "Object", False),
        ],
        [],
    )
    add_cls(
        "Client", "c_HRMatchingAnalysis", "HRMatchingAnalysis", 2, 5, "DTO",
        [
            ("source", "String", False),
            ("textLocale", "String", False),
            ("components", "Record<String, MatchingAnalysisComponent>", False),
            ("compatibility", "Record<String, MatchingAnalysisComponent>", False),
            ("matchedSkills", "String", True),
            ("missingRequiredSkills", "String", True),
            ("strengths", "String", True),
            ("gaps", "String", True),
            ("versions", "Object", False),
            ("degraded", "Boolean", False),
            ("explanation", "Object", False),
        ],
        [],
    )
    add_cls(
        "Client", "c_InterviewParticipantItem", "InterviewParticipantItem", 3, 5, "DTO",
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
    # PACKAGE 2: Model (Bottom-Left, 4 cols x 4 rows — EXACT COPY)
    # ------------------------------------------------------------------
    model_grid = [
        ("Company", 0, 0),
        ("Job", 1, 0),
        ("User", 2, 0),
        ("AiCvConsent", 3, 0),
        ("Notification", 0, 1),
        ("Application", 1, 1),
        ("OnlineCV", 2, 1),
        ("AiCvConsentEvent", 3, 1),
        ("InterviewRound", 0, 2),
        ("CVMatchResult", 1, 2),
        ("UserCV", 2, 2),
        ("InterviewParticipant", 0, 3),
        ("ApplicationAiConsentEvent", 1, 3),
    ]
    for mname, mcol, mrow in model_grid:
        add_cls("Model", f"m_{mname}", mname, mcol, mrow, None, model_attrs[mname], [])

    # ------------------------------------------------------------------
    # PACKAGE 3: Backend (Top-Right, 5 cols x 6 rows — NestJS MVC)
    # ------------------------------------------------------------------
    # Col 0: Controllers & Core Cross-Module Services facing Model
    add_cls(
        "Backend", "b_AiCvConsentsController", "AiCvConsentsController", 0, 0, "Controller",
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
        "Backend", "b_ApplicationsController", "ApplicationsController", 0, 1, "Controller",
        [("applicationsService", "ApplicationsService", False)],
        [
            op("create", "Application", [("dto", "CreateApplicationDto"), ("user", "User")]),
            op("findAll", "Object", [("qs", "Object"), ("user", "User")]),
            op("findByUser", "Application[]", [("user", "User")]),
            op("findByJob", "Object", [("jobId", "String"), ("qs", "Object")]),
            op("searchByCV", "Application[]", [("jobId", "String"), ("query", "Object")]),
            op("getAIRankedCandidates", "Object", [("jobId", "String"), ("topN", "Number")]),
            op("findOne", "Application", [("id", "String")]),
            op("getMatchAnalysis", "Object", [("jobId", "String"), ("appId", "String"), ("dto", "MatchAnalysisDto")]),
            op("markAsViewed", "Application", [("id", "String"), ("user", "User")]),
            op("updateStatus", "Application", [("id", "String"), ("dto", "UpdateApplicationStatusDto")]),
            op("remindHR", "Object", [("id", "String"), ("user", "User")]),
            op("withdraw", "Application", [("id", "String"), ("dto", "WithdrawApplicationDto")]),
            op("remove", "Object", [("id", "String"), ("user", "User")]),
        ],
    )
    add_cls(
        "Backend", "b_InterviewsController", "InterviewsController", 0, 2, "Controller",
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
        "Backend", "b_UsersService", "UsersService", 0, 3, "Service",
        [],
        [
            op("findOne", "User", [("id", "String")]),
            op("findAllByCompanyId", "User[]", [("companyId", "String")]),
            op("getUserEntitlements", "Object", [("userId", "String")]),
        ],
    )
    add_cls(
        "Backend", "b_JobsService", "JobsService", 0, 4, "Service",
        [],
        [
            op("findOne", "Job", [("id", "String")]),
            op("findOneForInternal", "Job", [("id", "String")]),
        ],
    )
    add_cls(
        "Backend", "b_NotificationsService", "NotificationsService", 0, 5, "Service",
        [],
        [
            op("create", "Notification", [("dto", "CreateNotificationDto")]),
        ],
    )

    # Col 1: Core Domain Services & CV cross-module helpers
    add_cls(
        "Backend", "b_AiCvConsentsService", "AiCvConsentsService", 1, 0, "Service",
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
        "Backend", "b_ApplicationsService", "ApplicationsService", 1, 1, "Service",
        [
            ("applicationRepo", "Repository<Application>", False),
            ("cvMatchResultRepo", "Repository<CVMatchResult>", False),
            ("applicationConsentEventRepo", "Repository<ApplicationAiConsentEvent>", False),
            ("companyRepo", "Repository<Company>", False),
            ("dataSource", "DataSource", False),
            ("jobsService", "JobsService", False),
            ("usersService", "UsersService", False),
            ("userCVsService", "UserCVsService", False),
            ("onlineCVsService", "OnlineCVsService", False),
            ("notificationsService", "NotificationsService", False),
            ("aiCvConsentsService", "AiCvConsentsService", False),
            ("cvProcessingService", "CVProcessingService", False),
            ("aiServiceClient", "AiServiceClient", False),
            ("mailQueue", "Queue", False),
        ],
        [
            op("create", "Application", [("dto", "CreateApplicationDto"), ("user", "User")]),
            op("findAll", "Object", [("qs", "Object"), ("user", "User")]),
            op("findByJob", "Object", [("jobId", "String"), ("qs", "Object")]),
            op("findByUser", "Application[]", [("user", "User")]),
            op("findOne", "Application", [("id", "String")]),
            op("markAsViewed", "Application", [("id", "String"), ("user", "User")]),
            op("updateStatus", "Application", [("id", "String"), ("dto", "UpdateApplicationStatusDto")]),
            op("searchByCV", "Application[]", [("jobId", "String"), ("query", "Object")]),
            op("getAIRankedCandidates", "Object", [("jobId", "String"), ("topN", "Number")]),
            op("getMatchAnalysis", "Object", [("jobId", "String"), ("appId", "String"), ("dto", "MatchAnalysisDto")]),
            op("remindHR", "Object", [("id", "String"), ("user", "User")]),
            op("withdraw", "Application", [("id", "String"), ("dto", "WithdrawApplicationDto")]),
            op("remove", "Object", [("id", "String"), ("user", "User")]),
        ],
    )
    add_cls(
        "Backend", "b_InterviewsService", "InterviewsService", 1, 2, "Service",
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
        "Backend", "b_UserCVsService", "UserCVsService", 1, 3, "Service",
        [],
        [op("findOne", "UserCV", [("id", "String"), ("user", "User")])],
    )
    add_cls(
        "Backend", "b_OnlineCVsService", "OnlineCVsService", 1, 4, "Service",
        [],
        [op("findOne", "OnlineCV", [("id", "String"), ("user", "User")])],
    )
    add_cls(
        "Backend", "b_CVProcessingService", "CVProcessingService", 1, 5, "Service",
        [
            ("cvMatchResultRepo", "Repository<CVMatchResult>", False),
            ("cvProcessingQueue", "Queue", False),
        ],
        [
            op("enqueueEligibleApplication", "void", [("applicationId", "String")]),
            op("enqueueReadyCV", "void", [("cvId", "String")]),
            op("enqueueReadyOnlineCV", "void", [("onlineCvId", "String")]),
            op("reconcileAutomaticMatches", "void"),
            op("getRankedCandidates", "CVMatchResult[]", [("jobId", "String"), ("topN", "Number")]),
            op("getProcessingStatus", "Object", [("jobId", "String")]),
            op("reprocessFailedCVs", "Number", [("jobId", "String")]),
            op("deleteByApplication", "void", [("applicationId", "String")]),
        ],
    )

    # Col 2: Workers, StateMachine & AI Boundary Client
    add_cls(
        "Backend", "b_GrantAiCvConsentDto", "GrantAiCvConsentDto", 2, 0, "DTO",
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
        "Backend", "b_ApplicationStateMachine", "ApplicationStateMachine", 2, 1, "Helper",
        [
            ("ALLOWED_TRANSITIONS", "Map", False),
        ],
        [
            op("isTerminal", "Boolean", [("status", "ApplicationStatus")]),
            op("validateTransition", "void", [("ctx", "TransitionContext")]),
            op("getStatusLabel", "String", [("status", "ApplicationStatus")]),
        ],
    )
    add_cls(
        "Backend", "b_MailProcessor", "MailProcessor", 2, 2, "Processor",
        [("mailService", "MailService", False)],
        [op("handleSendApplicationStatusEmail", "void", [("job", "Job")])],
    )
    add_cls(
        "Backend", "b_MailService", "MailService", 2, 3, "Service",
        [("mailerService", "MailerService", False)],
        [
            op("sendApplicationStatusEmail", "void", [("data", "Object")]),
            op("sendInterviewInvite", "void", [("email", "String"), ("subject", "String"), ("content", "String")]),
        ],
    )
    add_cls(
        "Backend", "b_CVProcessingProcessor", "CVProcessingProcessor", 2, 4, "Processor",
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
        "Backend", "b_AiServiceClient", "AiServiceClient", 2, 5, "Service",
        [
            ("transport", "AiServiceTransport", False),
            ("scopes", "Object", False),
        ],
        [
            op("matchCv", "MatchResponse", [("request", "MatchRequest")]),
            op("analyzeMatch", "MatchNarrative", [("request", "NarrativeRequest")]),
            op("checkReadiness", "Boolean", [("timeoutMs", "Number")]),
        ],
    )

    # Col 3 & Col 4: NestJS Request DTOs (<<DTO>>)
    add_cls(
        "Backend", "b_RevokeAiCvConsentDto", "RevokeAiCvConsentDto", 3, 0, "DTO",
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
        "Backend", "b_CreateApplicationDto", "CreateApplicationDto", 3, 1, "DTO",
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
        "Backend", "b_UpdateApplicationStatusDto", "UpdateApplicationStatusDto", 3, 2, "DTO",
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
        "Backend", "b_CreateInterviewRoundDto", "CreateInterviewRoundDto", 3, 3, "DTO",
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
        "Backend", "b_UpdateInterviewRoundDto", "UpdateInterviewRoundDto", 3, 4, "DTO",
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
        "Backend", "b_InterviewFilterDto", "InterviewFilterDto", 3, 5, "DTO",
        [
            ("startDate", "String", False),
            ("endDate", "String", False),
            ("status", "String", False),
            ("applicationId", "String", False),
        ],
        [],
    )

    add_cls(
        "Backend", "b_WithdrawApplicationDto", "WithdrawApplicationDto", 4, 0, "DTO",
        [("reason", "String", False), ("expectedVersion", "Number", False)],
        [],
    )
    add_cls(
        "Backend", "b_MatchAnalysisDto", "MatchAnalysisDto", 4, 1, "DTO",
        [("locale", "String", False), ("analysisVersionKey", "String", False)],
        [],
    )
    add_cls(
        "Backend", "b_ConfirmInterviewDto", "ConfirmInterviewDto", 4, 2, "DTO",
        [("action", "String", False), ("feedback", "String", False)],
        [],
    )
    add_cls(
        "Backend", "b_SendInterviewInviteDto", "SendInterviewInviteDto", 4, 3, "DTO",
        [("customMessage", "String", False)],
        [],
    )

    # ------------------------------------------------------------------
    # PACKAGE 4: AI-Service (Bottom-Right, 5 cols x 3 rows — FastAPI + Full Matching Logic)
    # ------------------------------------------------------------------
    add_cls(
        "AI-Service", "a_MatchRequest", "MatchRequest", 0, 0, "Schema",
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
        "AI-Service", "a_MatchAnalysisRequest", "MatchAnalysisRequest", 1, 0, "Schema",
        [
            ("identity", "MatchIdentity", False),
            ("analysis_version_key", "String", False),
            ("locale", "String", False),
            ("narrative_version", "String", False),
            ("facts", "AnalysisFacts", False),
        ],
        [],
    )
    add_cls(
        "AI-Service", "a_CVAnalysisRouter", "CVAnalysisRouter", 2, 0, "Router",
        [],
        [
            op("match_cv", "MatchResponse", [("payload", "MatchRequest"), ("http_request", "Request")]),
            op("match_analysis", "MatchAnalysisResponse", [("payload", "MatchAnalysisRequest"), ("http_request", "Request")]),
            op("resolve_match_service", "MatchService", [("state", "Object")], "private"),
        ],
    )
    add_cls(
        "AI-Service", "a_MatchResponse", "MatchResponse", 3, 0, "Schema",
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
        "AI-Service", "a_MatchAnalysisResponse", "MatchAnalysisResponse", 4, 0, "Schema",
        [
            ("identity", "MatchIdentity", False),
            ("analysis_version_key", "String", False),
            ("locale", "String", False),
            ("narrative_version", "String", False),
            ("source", "String", False),
            ("summary", "AnalysisStatement", False),
            ("strengths", "AnalysisStatement", True),
            ("points_to_verify", "AnalysisStatement", True),
        ],
        [],
    )

    add_cls(
        "AI-Service", "a_CVProfile", "CVProfile", 0, 1, "Schema",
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
        "AI-Service", "a_MatchService", "MatchService", 1, 1, "Service",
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
        "AI-Service", "a_SemanticScorer", "SemanticScorer", 2, 1, "Protocol",
        [],
        [op("score", "Float", [("candidate", "CVProfile"), ("job", "JobProfile")])],
    )
    add_cls(
        "AI-Service", "a_MatchAnalysisService", "MatchAnalysisService", 3, 1, "Service",
        [("provider", "Object", False)],
        [op("analyze", "MatchAnalysisResponse", [("request", "MatchAnalysisRequest")])],
    )
    add_cls(
        "AI-Service", "a_JobProfile", "JobProfile", 4, 1, "Schema",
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
        "AI-Service", "a_SkillNormalizer", "SkillNormalizer", 0, 2, "Helper",
        [
            ("SKILL_NORMALIZATION_VERSION", "String", False),
            ("_ALIASES", "Dict", False),
        ],
        [
            op("canonical_skill", "String", [("value", "String")]),
            op("split_skills", "String[]", [("values", "Iterable")]),
        ],
    )
    add_cls(
        "AI-Service", "a_UnavailableSemanticScorer", "UnavailableSemanticScorer", 1, 2, "Service",
        [("version", "String", False)],
        [op("score", "Float", [("candidate", "CVProfile"), ("job", "JobProfile")])],
    )
    add_cls(
        "AI-Service", "a_EmbeddingSemanticScorer", "EmbeddingSemanticScorer", 2, 2, "Service",
        [("version", "String", False), ("_provider", "EmbeddingProvider", False)],
        [op("score", "Float", [("candidate", "CVProfile"), ("job", "JobProfile")])],
    )
    add_cls(
        "AI-Service", "a_EmbeddingProvider", "EmbeddingProvider", 3, 2, "Protocol",
        [],
        [op("embed_query", "Float[]", [("text", "String")])],
    )

    # ------------------------------------------------------------------
    # CONNECTORS
    # ------------------------------------------------------------------
    conns: list[dict] = list(model_assocs)

    def add_dir(fk: str, tk: str):
        conns.append({"kind": "DirAssoc", "from": fk, "to": tk})

    def add_dep(fk: str, tk: str):
        # Use solid Association connectors throughout per user requirement (no dashed Dependency lines)
        conns.append({"kind": "DirAssoc", "from": fk, "to": tk})

    def add_real(parent_proto: str, child_impl: str):
        # Remember VP XML Realization puts parent/protocol on From and child/impl on To
        conns.append({"kind": "Realization", "from": parent_proto, "to": child_impl})

    def add_gen(parent_cls: str, child_cls: str):
        # Remember VP XML Generalization puts Parent on From and Child subclass on To
        conns.append({"kind": "Generalization", "from": parent_cls, "to": child_cls})

    # Client internal UI <-> API <-> Frontend DTOs
    add_dir("c_JobDetailPage", "c_JobApplyModal")
    add_dir("c_JobDetailPage", "c_applicationsApi")
    add_dir("c_JobApplyModal", "c_cvApi")
    add_dir("c_JobApplyModal", "c_applicationsApi")
    add_dir("c_JobApplyModal", "c_CreateUserCVDto")
    add_dir("c_JobApplyModal", "c_CreateApplicationInput")
    add_dir("c_JobDetailsPage", "c_applicationsApi")
    add_dir("c_JobDetailsPage", "c_cvApi")
    add_dir("c_JobDetailsPage", "c_CreateApplicationInput")
    add_dir("c_AppliedJobsPage", "c_applicationsApi")
    add_dir("c_AppliedJobsPage", "c_employerApi")
    add_dir("c_AppliedJobsPage", "c_cvApi")
    add_dir("c_AppliedJobsPage", "c_AppliedJobItem")
    add_dir("c_AppliedJobsPage", "c_InterviewRoundItem")
    add_dir("c_AppliedJobsPage", "c_AiCvMatchingConsent")
    add_dir("c_EmployerDashboardPage", "c_CandidateManagementTab")
    add_dir("c_EmployerDashboardPage", "c_InterviewCalendarTab")
    add_dir("c_EmployerDashboardPage", "c_employerApi")
    add_dir("c_CandidateManagementTab", "c_CandidateNarrative")
    add_dir("c_CandidateManagementTab", "c_employerApi")
    add_dir("c_CandidateManagementTab", "c_ApplicationItem")
    add_dir("c_CandidateManagementTab", "c_AIRankedCandidate")
    add_dir("c_CandidateManagementTab", "c_HRMatchingAnalysis")
    add_dir("c_CandidateNarrative", "c_employerApi")
    add_dir("c_CandidateNarrative", "c_MatchNarrative")
    add_dir("c_InterviewCalendarTab", "c_employerApi")
    add_dir("c_InterviewCalendarTab", "c_CreateInterviewRoundPayload")
    add_dir("c_InterviewCalendarTab", "c_InterviewRoundItem")

    # Client API <-> Frontend DTOs & DTO hierarchy
    add_dir("c_cvApi", "c_CreateUserCVDto")
    add_dir("c_cvApi", "c_AiCvMatchingConsentPolicy")
    add_dir("c_cvApi", "c_AiCvMatchingConsent")
    add_gen("c_AiCvMatchingConsentPolicy", "c_AiCvMatchingConsent")
    add_dir("c_applicationsApi", "c_CreateApplicationInput")
    add_dir("c_applicationsApi", "c_AppliedJobItem")
    add_dir("c_employerApi", "c_ApplicationItem")
    add_dir("c_employerApi", "c_AIRankedCandidate")
    add_dir("c_employerApi", "c_MatchNarrative")
    add_dir("c_employerApi", "c_CreateInterviewRoundPayload")
    add_dir("c_employerApi", "c_InterviewRoundItem")
    add_dir("c_AIRankedCandidate", "c_HRMatchingAnalysis")
    add_dir("c_InterviewRoundItem", "c_InterviewParticipantItem")

    # Client -> Model (typed domain entity references)
    add_dir("c_JobDetailPage", "m_Job")
    add_dir("c_JobDetailsPage", "m_Job")
    add_dir("c_JobApplyModal", "m_UserCV")
    add_dir("c_JobApplyModal", "m_OnlineCV")
    add_dir("c_cvApi", "m_UserCV")
    add_dir("c_cvApi", "m_OnlineCV")
    add_dir("c_EmployerDashboardPage", "m_Company")

    # Client API -> Backend Controllers (HTTP REST boundary)
    add_dep("c_applicationsApi", "b_ApplicationsController")
    add_dep("c_employerApi", "b_ApplicationsController")
    add_dep("c_employerApi", "b_InterviewsController")
    add_dep("c_cvApi", "b_AiCvConsentsController")

    # Backend Controllers -> Services
    add_dir("b_ApplicationsController", "b_ApplicationsService")
    add_dir("b_InterviewsController", "b_InterviewsService")
    add_dir("b_AiCvConsentsController", "b_AiCvConsentsService")

    # Backend Controllers -> DTOs
    add_dep("b_ApplicationsController", "b_CreateApplicationDto")
    add_dep("b_ApplicationsController", "b_UpdateApplicationStatusDto")
    add_dep("b_ApplicationsController", "b_WithdrawApplicationDto")
    add_dep("b_ApplicationsController", "b_MatchAnalysisDto")
    add_dep("b_InterviewsController", "b_CreateInterviewRoundDto")
    add_dep("b_InterviewsController", "b_UpdateInterviewRoundDto")
    add_dep("b_InterviewsController", "b_ConfirmInterviewDto")
    add_dep("b_InterviewsController", "b_SendInterviewInviteDto")
    add_dep("b_InterviewsController", "b_InterviewFilterDto")
    add_dep("b_AiCvConsentsController", "b_GrantAiCvConsentDto")
    add_dep("b_AiCvConsentsController", "b_RevokeAiCvConsentDto")

    # Backend Core Service wiring & async queues
    add_dep("b_ApplicationsService", "b_ApplicationStateMachine")
    add_dir("b_ApplicationsService", "b_AiCvConsentsService")
    add_dir("b_ApplicationsService", "b_CVProcessingService")
    add_dir("b_ApplicationsService", "b_AiServiceClient")
    add_dir("b_ApplicationsService", "b_UsersService")
    add_dir("b_ApplicationsService", "b_JobsService")
    add_dir("b_ApplicationsService", "b_UserCVsService")
    add_dir("b_ApplicationsService", "b_OnlineCVsService")
    add_dir("b_ApplicationsService", "b_NotificationsService")
    add_dep("b_ApplicationsService", "b_MailProcessor")
    add_dir("b_InterviewsService", "b_ApplicationsService")
    add_dir("b_InterviewsService", "b_UsersService")
    add_dir("b_InterviewsService", "b_NotificationsService")
    add_dep("b_InterviewsService", "b_MailProcessor")
    add_dep("b_CVProcessingService", "b_CVProcessingProcessor")
    add_dir("b_CVProcessingProcessor", "b_AiServiceClient")
    add_dir("b_MailProcessor", "b_MailService")

    # Backend -> Model (TypeORM @InjectRepository / cross-module persistence)
    add_dep("b_ApplicationsService", "m_Application")
    add_dep("b_ApplicationsService", "m_CVMatchResult")
    add_dep("b_ApplicationsService", "m_ApplicationAiConsentEvent")
    add_dep("b_ApplicationsService", "m_Company")
    add_dep("b_InterviewsService", "m_InterviewRound")
    add_dep("b_InterviewsService", "m_InterviewParticipant")
    add_dep("b_InterviewsService", "m_Application")
    add_dep("b_AiCvConsentsService", "m_AiCvConsent")
    add_dep("b_AiCvConsentsService", "m_AiCvConsentEvent")
    add_dep("b_CVProcessingService", "m_CVMatchResult")
    add_dep("b_CVProcessingProcessor", "m_CVMatchResult")
    add_dep("b_CVProcessingProcessor", "m_UserCV")
    add_dep("b_CVProcessingProcessor", "m_Job")
    add_dep("b_CVProcessingProcessor", "m_Application")
    add_dep("b_CVProcessingProcessor", "m_Company")
    add_dep("b_UsersService", "m_User")
    add_dep("b_JobsService", "m_Job")
    add_dep("b_UserCVsService", "m_UserCV")
    add_dep("b_OnlineCVsService", "m_OnlineCV")
    add_dep("b_NotificationsService", "m_Notification")

    # Backend -> AI-Service HTTP/JWT boundary
    add_dep("b_AiServiceClient", "a_CVAnalysisRouter")

    # AI-Service internal
    add_dir("a_CVAnalysisRouter", "a_MatchService")
    add_dir("a_CVAnalysisRouter", "a_MatchAnalysisService")
    add_dep("a_CVAnalysisRouter", "a_MatchRequest")
    add_dep("a_CVAnalysisRouter", "a_MatchResponse")
    add_dep("a_CVAnalysisRouter", "a_MatchAnalysisRequest")
    add_dep("a_CVAnalysisRouter", "a_MatchAnalysisResponse")
    add_dir("a_MatchRequest", "a_CVProfile")
    add_dir("a_MatchRequest", "a_JobProfile")
    add_dir("a_MatchService", "a_SemanticScorer")
    add_dep("a_MatchService", "a_SkillNormalizer")
    add_dep("a_MatchService", "a_CVProfile")
    add_dep("a_MatchService", "a_JobProfile")
    add_dep("a_MatchService", "a_MatchResponse")
    add_real("a_SemanticScorer", "a_EmbeddingSemanticScorer")
    add_real("a_SemanticScorer", "a_UnavailableSemanticScorer")
    add_dir("a_EmbeddingSemanticScorer", "a_EmbeddingProvider")
    add_dep("a_MatchAnalysisService", "a_MatchAnalysisRequest")
    add_dep("a_MatchAnalysisService", "a_MatchAnalysisResponse")

    return {"classes": classes, "connectors": conns}


class PackageGridRouter:
    """Multi-package non-uniform orthogonal channel A* router with 0 collinear overlaps."""

    OPP_H = {0: 1, 1: 0, 2: 3, 3: 2}

    def __init__(
        self,
        cls_info: dict[str, dict],
        pkg_rects: dict[str, dict],
        xs_all: list[int],
        ys_all: list[int],
    ) -> None:
        self.cls_info = cls_info
        self.pkg_rects = pkg_rects
        self.xs_all = xs_all
        self.ys_all = ys_all
        self.nx = len(xs_all)
        self.ny = len(ys_all)

        self.valid_h = [
            [not self.seg_hits_any(xs_all[ix], ys_all[iy], xs_all[ix + 1], ys_all[iy], pad=5) for iy in range(self.ny)]
            for ix in range(self.nx - 1)
        ]
        self.valid_v = [
            [not self.seg_hits_any(xs_all[ix], ys_all[iy], xs_all[ix], ys_all[iy + 1], pad=5) for iy in range(self.ny - 1)]
            for ix in range(self.nx)
        ]
        self.used_ports: dict[tuple[str, str], list[int]] = defaultdict(list)
        self.reserved_h: dict[int, list[tuple[int, int]]] = defaultdict(list)
        self.reserved_v: dict[int, list[tuple[int, int]]] = defaultdict(list)

    def seg_hits_any(self, x1: int, y1: int, x2: int, y2: int, pad: int = 5, own: tuple[str, ...] = ()) -> bool:
        for k, info in self.cls_info.items():
            eff_pad = 0 if k in own else pad
            if seg_hits_box(x1, y1, x2, y2, info, pad=eff_pad):
                return True
        return False

    def port_is_free(self, key: str, side: str, coord: int, min_gap: int = 12) -> bool:
        return all(abs(coord - u) >= min_gap for u in self.used_ports[(key, side)])

    def overlaps_h(self, y: int, x0: int, x1: int, pad: int = 2) -> bool:
        if x0 == x1:
            return False
        lo, hi = (x0, x1) if x0 < x1 else (x1, x0)
        return any(min(hi, b) - max(lo, a) >= -pad for a, b in self.reserved_h.get(y, ()))

    def overlaps_v(self, x: int, y0: int, y1: int, pad: int = 2) -> bool:
        if y0 == y1:
            return False
        lo, hi = (y0, y1) if y0 < y1 else (y1, y0)
        return any(min(hi, b) - max(lo, a) >= -pad for a, b in self.reserved_v.get(x, ()))

    def overlaps_seg(self, p0: tuple[int, int], p1: tuple[int, int], pad: int = 2) -> bool:
        if p0 == p1:
            return False
        return self.overlaps_h(p0[1], p0[0], p1[0], pad=pad) if p0[1] == p1[1] else self.overlaps_v(p0[0], p0[1], p1[1], pad=pad)

    def crosses_seg(self, p0: tuple[int, int], p1: tuple[int, int]) -> int:
        if p0[1] == p1[1]:
            lo, hi = sorted((p0[0], p1[0]))
            y = p0[1]
            return sum(1 for vx, segs in self.reserved_v.items() if lo < vx < hi for y0, y1 in segs if y0 < y < y1)
        lo, hi = sorted((p0[1], p1[1]))
        x = p0[0]
        return sum(1 for hy, segs in self.reserved_h.items() if lo < hy < hi for x0, x1 in segs if x0 < x < x1)

    def free_port_candidates(self, box: dict, side: str, target_box: dict) -> list[int]:
        if side in ("T", "B"):
            lo, hi = box["x"] + 14, box["x"] + box["w"] - 14
            span = max(0, (hi - lo) // 2)
            steps = span // 13
            cands = [box["cx"]]
            for k in range(1, steps + 1):
                if box["cx"] + k * 13 <= hi:
                    cands.append(box["cx"] + k * 13)
                if box["cx"] - k * 13 >= lo:
                    cands.append(box["cx"] - k * 13)
            cands = [p for p in cands if self.port_is_free(box["key"], side, p)]
            cands.sort(key=lambda p: abs(p - target_box["cx"]) * 2 + abs(p - box["cx"]) // 4)
            return cands
        lo, hi = box["y"] + 16, box["y"] + box["h"] - 14
        span = max(0, (hi - lo) // 2)
        steps = span // 13
        cands = [box["cy"]]
        for k in range(1, steps + 1):
            if box["cy"] + k * 13 <= hi:
                cands.append(box["cy"] + k * 13)
            if box["cy"] - k * 13 >= lo:
                cands.append(box["cy"] - k * 13)
        cands = [p for p in cands if self.port_is_free(box["key"], side, p)]
        cands.sort(key=lambda p: abs(p - target_box["cy"]) * 2 + abs(p - box["cy"]) // 4)
        return cands

    def border_point(self, box: dict, side: str, coord: int) -> tuple[int, int]:
        if side == "L":
            return (box["x"] - 1, coord)
        if side == "R":
            return (box["x"] + box["w"] + 1, coord)
        if side == "T":
            return (coord, box["y"] - 1)
        return (coord, box["y"] + box["h"] + 1)

    def port_access_indices(self, box: dict, side: str, coord: int) -> list[tuple[int, int]]:
        if side == "L":
            xs = [ix for ix in range(self.nx - 1, -1, -1) if self.xs_all[ix] <= box["x"] - 12]
            ys = sorted(range(self.ny), key=lambda iy: abs(self.ys_all[iy] - coord))[:7]
            res = [(ix, iy) for ix in xs[:14] for iy in ys if not self.seg_hits_any(box["x"] - 1, coord, self.xs_all[ix], coord, own=(box["key"],)) and not self.seg_hits_any(self.xs_all[ix], coord, self.xs_all[ix], self.ys_all[iy], own=(box["key"],))]
        elif side == "R":
            xs = [ix for ix in range(self.nx) if self.xs_all[ix] >= box["x"] + box["w"] + 12]
            ys = sorted(range(self.ny), key=lambda iy: abs(self.ys_all[iy] - coord))[:7]
            res = [(ix, iy) for ix in xs[:14] for iy in ys if not self.seg_hits_any(box["x"] + box["w"] + 1, coord, self.xs_all[ix], coord, own=(box["key"],)) and not self.seg_hits_any(self.xs_all[ix], coord, self.xs_all[ix], self.ys_all[iy], own=(box["key"],))]
        elif side == "T":
            ys = [iy for iy in range(self.ny - 1, -1, -1) if self.ys_all[iy] <= box["y"] - 12]
            xs = sorted(range(self.nx), key=lambda ix: abs(self.xs_all[ix] - coord))[:7]
            res = [(ix, iy) for iy in ys[:14] for ix in xs if not self.seg_hits_any(coord, box["y"] - 1, coord, self.ys_all[iy], own=(box["key"],)) and not self.seg_hits_any(coord, self.ys_all[iy], self.xs_all[ix], self.ys_all[iy], own=(box["key"],))]
        else:
            ys = [iy for iy in range(self.ny) if self.ys_all[iy] >= box["y"] + box["h"] + 12]
            xs = sorted(range(self.nx), key=lambda ix: abs(self.xs_all[ix] - coord))[:7]
            res = [(ix, iy) for iy in ys[:14] for ix in xs if not self.seg_hits_any(coord, box["y"] + box["h"] + 1, coord, self.ys_all[iy], own=(box["key"],)) and not self.seg_hits_any(coord, self.ys_all[iy], self.xs_all[ix], self.ys_all[iy], own=(box["key"],))]
        return res

    def astar(
        self,
        starts: list[tuple[int, int, int, tuple[int, int], tuple[tuple[int, int], ...]]],
        goal_map: dict[tuple[int, int], list[tuple[int, tuple[int, int], tuple[tuple[int, int], ...]]]],
        goal_pt: tuple[int, int],
        allowed_pkgs: set[str],
        same_pkg: str | None = None,
    ) -> list[tuple[int, int]] | None:
        gx, gy = goal_pt
        pq: list[tuple[int, int, int, int, int]] = []
        best: dict[tuple[int, int, int], int] = {}
        parent: dict[tuple[int, int, int], tuple[int, int, int] | None] = {}
        start_meta: dict[tuple[int, int, int], tuple[tuple[int, int], ...]] = {}

        disallowed_boxes = [r for pname, r in self.pkg_rects.items() if pname not in allowed_pkgs]
        keep_rect = self.pkg_rects[same_pkg] if same_pkg else None
        all_top_y = min(r["y"] for r in self.pkg_rects.values())
        all_bot_y = max(r["y"] + r["h"] for r in self.pkg_rects.values())
        all_left_x = min(r["x"] for r in self.pkg_rects.values())
        all_right_x = max(r["x"] + r["w"] for r in self.pkg_rects.values())

        for cost, ix, iy, hd, npt, init_segs in starts:
            if any(self.overlaps_seg(s0, s1) for s0, s1 in init_segs):
                continue
            c = cost + sum(self.crosses_seg(s0, s1) * 1800 for s0, s1 in init_segs)
            st = (ix, iy, hd)
            if st not in best or c < best[st]:
                best[st] = c
                parent[st] = None
                start_meta[st] = init_segs
                h = abs(npt[0] - gx) + abs(npt[1] - gy)
                heapq.heappush(pq, (c + h, c, ix, iy, hd))

        best_end: tuple[int, tuple[int, int, int], tuple[tuple[int, int], ...]] | None = None
        while pq:
            f, g, ix, iy, hd = heapq.heappop(pq)
            st = (ix, iy, hd)
            if g != best.get(st):
                continue
            if best_end is not None and f >= best_end[0]:
                break

            x, y = self.xs_all[ix], self.ys_all[iy]
            if (ix, iy) in goal_map:
                for extra_cost, _, end_segs in goal_map[(ix, iy)]:
                    if any(self.overlaps_seg(s0, s1) for s0, s1 in end_segs):
                        continue
                    tot = g + extra_cost + sum(self.crosses_seg(s0, s1) * 1800 for s0, s1 in end_segs)
                    if best_end is None or tot < best_end[0]:
                        best_end = (tot, st, end_segs)

            for nd, (dx, dy) in enumerate(((1, 0), (-1, 0), (0, 1), (0, -1))):
                if hd == self.OPP_H[nd]:
                    continue
                nix, niy = ix + dx, iy + dy
                if not (0 <= nix < self.nx and 0 <= niy < self.ny):
                    continue
                if dx > 0 and not self.valid_h[ix][iy]:
                    continue
                if dx < 0 and not self.valid_h[ix - 1][iy]:
                    continue
                if dy > 0 and not self.valid_v[ix][iy]:
                    continue
                if dy < 0 and not self.valid_v[ix][iy - 1]:
                    continue

                nxp, nyp = self.xs_all[nix], self.ys_all[niy]
                if self.overlaps_seg((x, y), (nxp, nyp), pad=1):
                    continue
                step = abs(nxp - x) + abs(nyp - y)
                if nd != hd:
                    step += 750
                step += self.crosses_seg((x, y), (nxp, nyp)) * 1800
                # Strongly penalize traversing unrelated packages or exiting outer perimeter
                if keep_rect is not None:
                    kx1, ky1 = keep_rect["x"] + 6, keep_rect["y"] + 6
                    kx2, ky2 = keep_rect["x"] + keep_rect["w"] - 6, keep_rect["y"] + keep_rect["h"] - 6
                    if not (kx1 <= nxp <= kx2 and ky1 <= nyp <= ky2):
                        step += 120000
                else:
                    if nyp < all_top_y or nyp > all_bot_y or nxp < all_left_x or nxp > all_right_x:
                        step += 80000
                    for pb in disallowed_boxes:
                        if seg_hits_box(x, y, nxp, nyp, pb, pad=0):
                            step += 80000
                            break

                ng = g + step
                nst = (nix, niy, nd)
                if ng < best.get(nst, 10**18):
                    best[nst] = ng
                    parent[nst] = st
                    heapq.heappush(pq, (ng + abs(nxp - gx) + abs(nyp - gy), ng, nix, niy, nd))

        if best_end is None:
            return None
        _, st, end_segs = best_end
        chain: list[tuple[int, int, int]] = []
        cur: tuple[int, int, int] | None = st
        while cur is not None:
            chain.append(cur)
            cur = parent[cur]
        chain.reverse()
        init_segs = start_meta[chain[0]]
        pts: list[tuple[int, int]] = [init_segs[0][0]]
        for s0, s1 in init_segs:
            pts.append(s1)
        for ix, iy, _ in chain[1:]:
            pts.append((self.xs_all[ix], self.ys_all[iy]))
        for s0, s1 in end_segs:
            pts.append(s1)
        return simplify_ortho(pts)

    def preferred_sides(self, a: dict, b: dict) -> list[tuple[str, str]]:
        dx = b["cx"] - a["cx"]
        dy = b["cy"] - a["cy"]
        pairs: list[tuple[str, str]] = []
        # Same package close alignment or cross package direction
        if abs(dx) >= abs(dy):
            pairs.append(("R", "L") if dx >= 0 else ("L", "R"))
            pairs.append(("B", "T") if dy >= 0 else ("T", "B"))
        else:
            pairs.append(("B", "T") if dy >= 0 else ("T", "B"))
            pairs.append(("R", "L") if dx >= 0 else ("L", "R"))
        for sa in ("R", "B", "L", "T"):
            for sb in ("L", "T", "R", "B"):
                if (sa, sb) not in pairs:
                    pairs.append((sa, sb))
        return pairs

    def commit(self, fk: str, tk: str, pts: list[tuple[int, int]]) -> list[tuple[int, int]]:
        for end_k, pt in ((fk, pts[0]), (tk, pts[-1])):
            box = self.cls_info[end_k]
            px, py = pt
            if abs(px - (box["x"] - 1)) <= 2:
                self.used_ports[(end_k, "L")].append(py)
            elif abs(px - (box["x"] + box["w"] + 1)) <= 2:
                self.used_ports[(end_k, "R")].append(py)
            elif abs(py - (box["y"] - 1)) <= 2:
                self.used_ports[(end_k, "T")].append(px)
            else:
                self.used_ports[(end_k, "B")].append(px)
        for p0, p1 in zip(pts, pts[1:]):
            if p0[1] == p1[1]:
                self.reserved_h[p0[1]].append((min(p0[0], p1[0]), max(p0[0], p1[0])))
            else:
                self.reserved_v[p0[0]].append((min(p0[1], p1[1]), max(p0[1], p1[1])))
        return pts

    def route_pair(self, fk: str, tk: str) -> list[tuple[int, int]]:
        a, b = self.cls_info[fk], self.cls_info[tk]
        allowed_pkgs = {a["pkg"], b["pkg"]}
        side_pairs = self.preferred_sides(a, b)

        # Try straight horizontal or vertical shot when aligned cleanly
        for sa, sb in side_pairs[:2]:
            pa_c = self.free_port_candidates(a, sa, b)
            pb_c = self.free_port_candidates(b, sb, a)
            if sa in ("L", "R") and sb in ("L", "R"):
                shared = sorted(set(pa_c) & set(pb_c), key=lambda y: abs(y - (a["cy"] + b["cy"]) // 2))
                for py in shared:
                    if sa == "R" and sb == "L" and a["x"] + a["w"] < b["x"]:
                        p0, p1 = (a["x"] + a["w"] + 1, py), (b["x"] - 1, py)
                    elif sa == "L" and sb == "R" and b["x"] + b["w"] < a["x"]:
                        p0, p1 = (a["x"] - 1, py), (b["x"] + b["w"] + 1, py)
                    else:
                        continue
                    if not self.seg_hits_any(p0[0], p0[1], p1[0], p1[1], own=(fk, tk)) and not self.overlaps_seg(p0, p1):
                        if self.crosses_seg(p0, p1) == 0:
                            return self.commit(fk, tk, [p0, p1])
            elif sa in ("T", "B") and sb in ("T", "B"):
                shared = sorted(set(pa_c) & set(pb_c), key=lambda x: abs(x - (a["cx"] + b["cx"]) // 2))
                for px in shared:
                    if sa == "B" and sb == "T" and a["y"] + a["h"] < b["y"]:
                        p0, p1 = (px, a["y"] + a["h"] + 1), (px, b["y"] - 1)
                    elif sa == "T" and sb == "B" and b["y"] + b["h"] < a["y"]:
                        p0, p1 = (px, a["y"] - 1), (px, b["y"] + b["h"] + 1)
                    else:
                        continue
                    if not self.seg_hits_any(p0[0], p0[1], p1[0], p1[1], own=(fk, tk)) and not self.overlaps_seg(p0, p1):
                        if self.crosses_seg(p0, p1) == 0:
                            return self.commit(fk, tk, [p0, p1])

        dir_map = {"R": 0, "L": 1, "B": 2, "T": 3}
        for batch in (side_pairs[:4], side_pairs):
            starts = []
            goal_map: dict[tuple[int, int], list[tuple[int, tuple[int, int], tuple[tuple[int, int], ...]]]] = defaultdict(list)
            for sa, sb in batch:
                pa_c = self.free_port_candidates(a, sa, b)[:6]
                pb_c = self.free_port_candidates(b, sb, a)[:6]
                for ca in pa_c:
                    p0 = self.border_point(a, sa, ca)
                    for ix, iy in self.port_access_indices(a, sa, ca):
                        npt = (self.xs_all[ix], self.ys_all[iy])
                        segs = ((p0, (npt[0], p0[1])), ((npt[0], p0[1]), npt)) if sa in ("L", "R") else ((p0, (p0[0], npt[1])), ((p0[0], npt[1]), npt))
                        hd = dir_map[sa] if segs[1][0] == segs[1][1] else (dir_map["B"] if segs[1][1][1] > segs[1][0][1] else dir_map["T"]) if sa in ("L", "R") else (dir_map["R"] if segs[1][1][0] > segs[1][0][0] else dir_map["L"])
                        if segs[1][0] == segs[1][1]:
                            segs = (segs[0],)
                        if any(self.seg_hits_any(s0[0], s0[1], s1[0], s1[1], own=(fk, tk)) for s0, s1 in segs):
                            continue
                        cost = abs(npt[0] - p0[0]) + abs(npt[1] - p0[1]) + (600 if len(segs) > 1 else 0) + (abs(ca - (a["cy"] if sa in ("L", "R") else a["cx"])) // 4)
                        starts.append((cost, ix, iy, hd, npt, segs))
                for cb in pb_c:
                    p1 = self.border_point(b, sb, cb)
                    for ix, iy in self.port_access_indices(b, sb, cb):
                        npt = (self.xs_all[ix], self.ys_all[iy])
                        segs = ((npt, (npt[0], p1[1])), ((npt[0], p1[1]), p1)) if sb in ("L", "R") else ((npt, (p1[0], npt[1])), ((p1[0], npt[1]), p1))
                        if segs[0][0] == segs[0][1]:
                            segs = (segs[1],)
                        if any(self.seg_hits_any(s0[0], s0[1], s1[0], s1[1], own=(fk, tk)) for s0, s1 in segs):
                            continue
                        cost = abs(p1[0] - npt[0]) + abs(p1[1] - npt[1]) + (600 if len(segs) > 1 else 0) + (abs(cb - (b["cy"] if sb in ("L", "R") else b["cx"])) // 4)
                        goal_map[(ix, iy)].append((cost, npt, segs))
            if starts and goal_map:
                same_pkg = a["pkg"] if a["pkg"] == b["pkg"] else None
                pts = self.astar(starts, goal_map, (b["cx"], b["cy"]), allowed_pkgs, same_pkg=same_pkg)
                if pts is not None:
                    return self.commit(fk, tk, pts)

        raise RuntimeError(f"Failed orthogonal route for {fk} -> {tk}")


def rect_hits_rect(a: tuple[int, int, int, int], b: tuple[int, int, int, int], pad: int = 2) -> bool:
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return not (ax + aw + pad <= bx or bx + bw + pad <= ax or ay + ah + pad <= by or by + bh + pad <= ay)


def rect_hits_seg(rx: int, ry: int, rw: int, rh: int, p0: tuple[int, int], p1: tuple[int, int], pad: int = 2) -> bool:
    x1, y1, x2, y2 = rx - pad, ry - pad, rx + rw + pad, ry + rh + pad
    if p0[0] == p1[0]:
        lo, hi = min(p0[1], p1[1]), max(p0[1], p1[1])
        return x1 <= p0[0] <= x2 and hi >= y1 and lo <= y2
    lo, hi = min(p0[0], p1[0]), max(p0[0], p1[0])
    return y1 <= p0[1] <= y2 and hi >= x1 and lo <= x2


def place_mult_rect(
    p0: tuple[int, int],
    p1: tuple[int, int],
    text: str,
    is_from: bool,
    diamond: bool,
    all_boxes: list[dict],
    all_segs: list[tuple[tuple[int, int], tuple[int, int]]],
    placed_rects: list[tuple[int, int, int, int]],
) -> tuple[int, int, int, int]:
    w = 27 if len(text) <= 3 else 32
    h = 15
    dx = 1 if p1[0] > p0[0] else (-1 if p1[0] < p0[0] else 0)
    dy = 1 if p1[1] > p0[1] else (-1 if p1[1] < p0[1] else 0)
    base_off = 16 if (is_from and diamond) else 6
    cands: list[tuple[int, int]] = []
    if dx != 0:
        for extra in (0, 14, 28):
            off = base_off + extra
            cx = p0[0] + dx * off if dx > 0 else p0[0] - off - w
            cands.append((cx, p0[1] - h - 3))
            cands.append((cx, p0[1] + 4))
    else:
        for off in (14, 4, 26):
            cy = p0[1] + dy * off if dy > 0 else p0[1] - off - h
            cands.append((p0[0] + 6, cy))
            cands.append((p0[0] - w - 6, cy))
    for cx, cy in cands:
        cand = (int(cx), int(cy), w, h)
        if any(rect_hits_rect(cand, (b["x"], b["y"], b["w"], b["h"]), pad=1) for b in all_boxes):
            continue
        if any(rect_hits_seg(*cand, s0, s1, pad=1) for s0, s1 in all_segs):
            continue
        if any(rect_hits_rect(cand, r, pad=2) for r in placed_rects):
            continue
        placed_rects.append(cand)
        return cand
    fb = (int(cands[0][0]), int(cands[0][1]), w, h)
    placed_rects.append(fb)
    return fb


def layout_packages(spec: dict) -> tuple[dict[str, dict], dict[str, dict], list[int], list[int], int, int]:
    """Compute balanced 2x2 Quadrant Macro Grid (Client+Model Left, Backend+AI-Service Right)."""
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
        w = max(215, round(24 + max_len * 6.45))
        cap_h = 34 if c["stereo"] else 20
        attr_h = (4 + 15 * len(c["attrs"])) if c["attrs"] else 0
        op_h = (4 + 15 * len(c["ops"])) if c["ops"] else 0
        h = cap_h + attr_h + op_h + 6
        cls_info[c["key"]] = {
            **c,
            "w": w,
            "h": h,
            "cap_h": cap_h,
        }

    # Group by package
    by_pkg: dict[str, list[dict]] = defaultdict(list)
    for info in cls_info.values():
        by_pkg[info["pkg"]].append(info)

    # Left Macro Block shares 4 columns between Client and Model for straight vertical drop
    left_cols = 4
    left_col_w = [
        max((i["w"] for p in ("Client", "Model") for i in by_pkg[p] if i["col"] == c), default=240)
        for c in range(left_cols)
    ]
    # Right Macro Block shares 5 columns between Backend and AI-Service
    right_cols = 5
    right_col_w = [
        max((i["w"] for p in ("Backend", "AI-Service") for i in by_pkg[p] if i["col"] == c), default=240)
        for c in range(right_cols)
    ]

    outer_m = 160
    intra_col_gap = 180
    center_gap = 330  # Wide vertical highway between Client/Model and Backend/AI-Service
    intra_row_gap = 170
    pkg_pad_x = 65
    pkg_pad_top = 75
    pkg_pad_bot = 60
    inter_row_gap = 280  # Wide horizontal highway between top & bottom packages

    # Compute X coordinates
    left_cx: dict[int, int] = {}
    left_cr: dict[int, int] = {}
    cur_x = outer_m + pkg_pad_x
    for c in range(left_cols):
        left_cx[c] = cur_x
        left_cr[c] = cur_x + left_col_w[c]
        cur_x += left_col_w[c] + (intra_col_gap if c < left_cols - 1 else 0)
    left_block_right = cur_x

    right_cx: dict[int, int] = {}
    right_cr: dict[int, int] = {}
    cur_x = left_block_right + pkg_pad_x + center_gap + pkg_pad_x
    for c in range(right_cols):
        right_cx[c] = cur_x
        right_cr[c] = cur_x + right_col_w[c]
        cur_x += right_col_w[c] + (intra_col_gap if c < right_cols - 1 else 0)
    right_block_right = cur_x

    # Compute Y coordinates independently for Left stack (Client + Model) and Right stack (Backend + AI-Service)
    def layout_stack(pkg_top: str, pkg_bot: str, top_rows: int, bot_rows: int):
        top_rh = [max((i["h"] for i in by_pkg[pkg_top] if i["row"] == r), default=120) for r in range(top_rows)]
        bot_rh = [max((i["h"] for i in by_pkg[pkg_bot] if i["row"] == r), default=120) for r in range(bot_rows)]
        top_ry, top_rb = {}, {}
        cy = outer_m + pkg_pad_top
        for r in range(top_rows):
            top_ry[r] = cy
            top_rb[r] = cy + top_rh[r]
            cy += top_rh[r] + (intra_row_gap if r < top_rows - 1 else 0)
        top_box_y0 = outer_m
        top_box_y1 = top_rb[top_rows - 1] + pkg_pad_bot

        bot_box_y0 = top_box_y1 + inter_row_gap
        bot_ry, bot_rb = {}, {}
        cy = bot_box_y0 + pkg_pad_top
        for r in range(bot_rows):
            bot_ry[r] = cy
            bot_rb[r] = cy + bot_rh[r]
            cy += bot_rh[r] + (intra_row_gap if r < bot_rows - 1 else 0)
        bot_box_y1 = bot_rb[bot_rows - 1] + pkg_pad_bot
        return (top_ry, top_rb, top_rh, top_box_y0, top_box_y1), (bot_ry, bot_rb, bot_rh, bot_box_y0, bot_box_y1)

    (cl_ry, cl_rb, cl_rh, cl_y0, cl_y1), (mo_ry, mo_rb, mo_rh, mo_y0, mo_y1) = layout_stack("Client", "Model", 6, 4)
    (be_ry, be_rb, be_rh, be_y0, be_y1), (ai_ry, ai_rb, ai_rh, ai_y0, ai_y1) = layout_stack("Backend", "AI-Service", 6, 3)

    # Align Model top somewhat cleanly or keep exact stack bottom
    total_w = right_block_right + pkg_pad_x + outer_m
    total_h = max(mo_y1, ai_y1) + outer_m

    pkg_rects = {
        "Client": {
            "x": outer_m,
            "y": cl_y0,
            "w": (left_block_right + pkg_pad_x) - outer_m,
            "h": cl_y1 - cl_y0,
        },
        "Model": {
            "x": outer_m,
            "y": mo_y0,
            "w": (left_block_right + pkg_pad_x) - outer_m,
            "h": mo_y1 - mo_y0,
        },
        "Backend": {
            "x": right_cx[0] - pkg_pad_x,
            "y": be_y0,
            "w": (right_block_right + pkg_pad_x) - (right_cx[0] - pkg_pad_x),
            "h": be_y1 - be_y0,
        },
        "AI-Service": {
            "x": right_cx[0] - pkg_pad_x,
            "y": ai_y0,
            "w": (right_block_right + pkg_pad_x) - (right_cx[0] - pkg_pad_x),
            "h": ai_y1 - ai_y0,
        },
    }

    row_maps = {
        "Client": (left_cx, left_col_w, cl_ry, cl_rh),
        "Model": (left_cx, left_col_w, mo_ry, mo_rh),
        "Backend": (right_cx, right_col_w, be_ry, be_rh),
        "AI-Service": (right_cx, right_col_w, ai_ry, ai_rh),
    }

    for info in cls_info.values():
        cx_map, cw_list, ry_map, rh_list = row_maps[info["pkg"]]
        c, r = info["col"], info["row"]
        info["x"] = cx_map[c] + (cw_list[c] - info["w"]) // 2
        info["y"] = ry_map[r] + (rh_list[r] - info["h"]) // 2
        info["cx"] = info["x"] + info["w"] // 2
        info["cy"] = info["y"] + info["h"] // 2

    # Build grid lane coordinates (xs_all, ys_all)
    def lanes_around(center: int, count: int, step: int = 11) -> list[int]:
        half = (count - 1) // 2
        return [center + k * step for k in range(-half, half + 1)]

    xs_set: set[int] = set()
    xs_set.update(lanes_around(outer_m // 2, 7))
    for c in range(left_cols - 1):
        xs_set.update(lanes_around((left_cr[c] + left_cx[c + 1]) // 2, 15))
    # Central vertical highway (25 lanes)
    center_mid_x = ((left_block_right + pkg_pad_x) + (right_cx[0] - pkg_pad_x)) // 2
    xs_set.update(lanes_around(center_mid_x, 25))
    for c in range(right_cols - 1):
        xs_set.update(lanes_around((right_cr[c] + right_cx[c + 1]) // 2, 15))
    xs_set.update(lanes_around(total_w - outer_m // 2, 7))

    ys_set: set[int] = set()
    ys_set.update(lanes_around(outer_m // 2, 7))
    for r in range(5):
        ys_set.update(lanes_around((cl_rb[r] + cl_ry[r + 1]) // 2, 15))
    ys_set.update(lanes_around((cl_y1 + mo_y0) // 2, 19))
    for r in range(3):
        ys_set.update(lanes_around((mo_rb[r] + mo_ry[r + 1]) // 2, 15))
    for r in range(5):
        ys_set.update(lanes_around((be_rb[r] + be_ry[r + 1]) // 2, 15))
    ys_set.update(lanes_around((be_y1 + ai_y0) // 2, 19))
    for r in range(2):
        ys_set.update(lanes_around((ai_rb[r] + ai_ry[r + 1]) // 2, 15))
    ys_set.update(lanes_around(total_h - outer_m // 2, 7))

    return cls_info, pkg_rects, sorted(xs_set), sorted(ys_set), total_w, total_h


def audit_detailed_xml(xml_path: Path) -> dict:
    root = ET.parse(xml_path).getroot()
    ids = [e.attrib["Id"] for e in root.iter() if "Id" in e.attrib]
    assert len(ids) == len(set(ids)), "Duplicate IDs!"
    id_set = set(ids)
    ref_attrs = (
        "Idref", "MetaModelElement", "Model", "From", "To",
        "EndModelElement", "EndRelationshipFromMetaModelElement", "EndRelationshipToMetaModelElement",
    )
    bad = [(e.tag, a, e.attrib[a]) for e in root.iter() for a in ref_attrs if a in e.attrib and e.attrib[a] not in id_set]
    assert not bad, f"Broken refs: {bad[:5]}"

    cls_boxes: dict[str, dict] = {}
    pkg_boxes: dict[str, dict] = {}
    cls_zs: list[int] = []
    pkg_zs: list[int] = []
    for sh in root.findall("./Diagrams/ClassDiagram/Shapes//Package"):
        pkg_boxes[sh.attrib["Id"]] = {
            "x": int(float(sh.attrib["X"])), "y": int(float(sh.attrib["Y"])),
            "w": int(float(sh.attrib["Width"])), "h": int(float(sh.attrib["Height"])),
            "name": sh.attrib.get("Name", ""),
        }
        pkg_zs.append(int(sh.attrib.get("ZOrder", 0)))
    for sh in root.findall("./Diagrams/ClassDiagram/Shapes//Class"):
        cls_boxes[sh.attrib["Id"]] = {
            "x": int(float(sh.attrib["X"])), "y": int(float(sh.attrib["Y"])),
            "w": int(float(sh.attrib["Width"])), "h": int(float(sh.attrib["Height"])),
            "name": sh.attrib.get("Name", ""),
        }
        cls_zs.append(int(sh.attrib.get("ZOrder", 0)))

    if pkg_zs and cls_zs:
        assert max(cls_zs) < min(pkg_zs), f"ZOrder hazard: max(cls)={max(cls_zs)} >= min(pkg)={min(pkg_zs)}"

    # Check package containment & disjointness
    plist = list(pkg_boxes.values())
    for i in range(len(plist)):
        for j in range(i + 1, len(plist)):
            a, b = plist[i], plist[j]
            assert not rect_hits_rect((a["x"], a["y"], a["w"], a["h"]), (b["x"], b["y"], b["w"], b["h"]), pad=10), f"Packages overlap: {a['name']} vs {b['name']}"

    h_segs: dict[int, list[tuple[int, int, int]]] = defaultdict(list)
    v_segs: dict[int, list[tuple[int, int, int]]] = defaultdict(list)
    port_groups: dict[tuple[str, str], list[int]] = defaultdict(list)
    non_ortho = box_hits = u_turns = 0

    conns = list(root.findall("./Diagrams/ClassDiagram/Connectors/*"))
    for eid, c in enumerate(conns):
        pts = [(int(float(p.attrib["X"])), int(float(p.attrib["Y"]))) for p in c.findall("./Points/Point")]
        for p0, p1 in zip(pts, pts[1:]):
            if p0[0] != p1[0] and p0[1] != p1[1]:
                non_ortho += 1
            elif p0[1] == p1[1]:
                lo, hi = sorted((p0[0], p1[0]))
                h_segs[p0[1]].append((lo, hi, eid))
            else:
                lo, hi = sorted((p0[1], p1[1]))
                v_segs[p0[0]].append((lo, hi, eid))
            for sh in cls_boxes.values():
                if seg_hits_box(p0[0], p0[1], p1[0], p1[1], sh, pad=0):
                    box_hits += 1
        for i in range(len(pts) - 2):
            dx1, dy1 = pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]
            dx2, dy2 = pts[i + 2][0] - pts[i + 1][0], pts[i + 2][1] - pts[i + 1][1]
            if dx1 * dx2 + dy1 * dy2 < 0:
                u_turns += 1
        for end_attr, pt in (("From", pts[0]), ("To", pts[-1])):
            sid = c.attrib.get(end_attr, "")
            if sid in cls_boxes:
                sh = cls_boxes[sid]
                px, py = pt
                if abs(px - (sh["x"] - 1)) <= 2:
                    port_groups[(sid, "L")].append(py)
                elif abs(px - (sh["x"] + sh["w"] + 1)) <= 2:
                    port_groups[(sid, "R")].append(py)
                elif abs(py - (sh["y"] - 1)) <= 2:
                    port_groups[(sid, "T")].append(px)
                elif abs(py - (sh["y"] + sh["h"] + 1)) <= 2:
                    port_groups[(sid, "B")].append(px)

    col_overlaps = 0
    for mp in (h_segs, v_segs):
        for lst in mp.values():
            for i in range(len(lst)):
                for j in range(i + 1, len(lst)):
                    a0, b0, e0 = lst[i]
                    a1, b1, e1 = lst[j]
                    if e0 != e1 and min(b0, b1) - max(a0, a1) >= 0:
                        col_overlaps += 1

    crossings = sum(
        1
        for y, hl in h_segs.items()
        for hx0, hx1, he in hl
        for x, vl in v_segs.items()
        if hx0 < x < hx1
        for vy0, vy1, ve in vl
        if he != ve and vy0 < y < vy1
    )
    min_port_gap = min(
        (lst[i + 1] - lst[i] for vals in port_groups.values() for lst in [sorted(vals)] for i in range(len(lst) - 1)),
        default=999,
    )
    return {
        "packages": len(pkg_boxes),
        "classes": len(cls_boxes),
        "connectors": len(conns),
        "dependencies": sum(1 for c in conns if c.tag == "Dependency"),
        "arrowed_assocs": sum(1 for c in conns if c.tag == "Association" and c.attrib.get("ShowNavigationArrows", "0") != "0"),
        "generalizations": sum(1 for c in conns if c.tag == "Generalization"),
        "realizations": sum(1 for c in conns if c.tag == "Realization"),
        "unique_ids": len(ids),
        "non_ortho": non_ortho,
        "box_hits": box_hits,
        "u_turns": u_turns,
        "col_overlaps": col_overlaps,
        "crossings": crossings,
        "min_port_gap": min_port_gap,
    }


def screenshot_html(html_path: Path, png_path: Path, width: int, height: int) -> None:
    png_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="vp-chrome-") as prof:
        cmd = [
            str(CHROME_EXE),
            "--headless=new",
            "--disable-gpu",
            f"--user-data-dir={prof}",
            f"--window-size={min(width + 40, 16000)},{min(height + 40, 16000)}",
            "--hide-scrollbars",
            f"--screenshot={png_path}",
            html_path.as_uri(),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main() -> None:
    model_attrs, model_assocs = load_model_truth()
    spec = build_spec(model_attrs, model_assocs)
    cls_info, pkg_rects, xs_all, ys_all, total_w, total_h = layout_packages(spec)

    router = PackageGridRouter(cls_info, pkg_rects, xs_all, ys_all)

    # Order connectors: Model internal first, then AI-Service, Client internal, Backend internal, then cross-package
    def priority(c: dict) -> tuple[int, int]:
        a, b = cls_info[c["from"]], cls_info[c["to"]]
        same = 0 if a["pkg"] == b["pkg"] else 1
        tier = {"Model": 0, "AI-Service": 1, "Client": 2, "Backend": 3}[a["pkg"]] if same == 0 else 4
        dist = abs(a["cx"] - b["cx"]) + abs(a["cy"] - b["cy"])
        return (tier, dist)

    routed: list[tuple[dict, list[tuple[int, int]]]] = []
    sorted_conns = sorted(spec["connectors"], key=priority)
    for idx_r, c in enumerate(sorted_conns, 1):
        pts = router.route_pair(c["from"], c["to"])
        routed.append((c, pts))
        if idx_r % 30 == 0 or idx_r == len(sorted_conns):
            print(f"[ROUTE] {idx_r}/{len(sorted_conns)}", flush=True)

    ids = IdGen("DC2")
    src = BACKUP_XML.read_text(encoding="utf-8")
    project_open = src[: src.index("<Models>")]
    models_part = src[src.index("<Models>") : src.index("</Models>")]
    datatypes_xml = "\n".join(line for line in models_part.splitlines() if line.strip().startswith("<DataType "))

    diag_id = ids.next("DG")
    pkg_ids = {p: (ids.next("PK"), ids.next("PS")) for p in ("Client", "Model", "Backend", "AI-Service")}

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

    # Relationships in ModelRelationshipContainer
    all_boxes = list(cls_info.values())
    all_segs = [(s0, s1) for _, pts in routed for s0, s1 in zip(pts, pts[1:])]
    placed_rects: list[tuple[int, int, int, int]] = []

    assoc_models: list[str] = []
    dep_models: list[str] = []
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
        elif kind == "Dependency":
            dep_models.append(
                f'\t\t\t\t\t\t<Dependency BacklogActivityId="0" Documentation_plain="" '
                f'EndRelationshipFromMetaModelElement="{a_info["model_id"]}" EndRelationshipToMetaModelElement="{b_info["model_id"]}" '
                f'Id="{rel_id}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" Visibility="Unspecified">\n'
                f'\t\t\t\t\t\t\t<MasterView><Dependency Idref="{conn_id}"/></MasterView>\n'
                f'\t\t\t\t\t\t</Dependency>'
            )
            conn_shapes.append(
                f'\t\t\t\t<Dependency Background="rgb(122, 207, 245)" ConnectorLabelOrientation="4" ConnectorLineJumps="4" ConnectorStyle="Follow Diagram" '
                f'Foreground="rgb(0, 0, 0)" From="{a_info["shape_id"]}" FromPinType="1" Height="{bh}" Id="{conn_id}" MetaModelElement="{rel_id}" Model="{rel_id}" '
                f'PaintThroughLabel="2" RequestRebuild="false" Selectable="true" ShowConnectorName="2" ShowStereotypes="true" To="{b_info["shape_id"]}" ToPinType="1" '
                f'UseFromShapeCenter="true" UseToShapeCenter="true" Width="{bw}" X="{bx}" Y="{by}" ZOrder="{z_conn_base + idx * 2}">\n'
                f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
                f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0"><Stroke/></Line>\n'
                f'\t\t\t\t\t<Points>\n{pts_xml}\n\t\t\t\t\t</Points>\n'
                f'\t\t\t\t</Dependency>'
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
    if dep_models:
        rel_subcontainers.append(
            f'\t\t\t\t<ModelRelationshipContainer BacklogActivityId="0" Id="{ids.next("RC")}" Name="Dependency" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}">\n'
            f'\t\t\t\t\t<ModelChildren>\n' + "\n".join(dep_models) + '\n\t\t\t\t\t</ModelChildren>\n\t\t\t\t</ModelRelationshipContainer>'
        )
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
    for pname in ("Client", "Model", "Backend", "AI-Service"):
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
                    f'Id="{oid}" Leaf="false" Lower_IsNull="true" Name="{escape(o["name"])}" Ordered="false" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" '
                    f'PmLastModified="{NOW}" Query="false" ReturnType="{escape(o["ret"])}" ReturnTypeDocumentation_plain="" Scope="instance" Static="false" '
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

    diag_name = "Detailed Class Diagram - Application, Interview & AI Matching"
    full_xml = (
        f'{project_open}<Models>\n{datatypes_xml}\n{stereos_xml}\n'
        f'{rel_container_xml}\n'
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

    OUT_XML.parent.mkdir(parents=True, exist_ok=True)
    OUT_XML.write_text(full_xml, encoding="utf-8")
    if DATA_ZIP.exists():
        shutil.copy2(DATA_ZIP, OUT_XML.parent / "data.zip")

    metrics = audit_detailed_xml(OUT_XML)
    print(f"[AUDIT] {metrics} canvas=({total_w},{total_h})", flush=True)
    assert metrics["non_ortho"] == 0 and metrics["box_hits"] == 0 and metrics["u_turns"] == 0 and metrics["col_overlaps"] == 0, metrics

    # Render fast SVG preview via Chrome (scaled if needed) AND official Visual Paradigm CE export
    svg_parts = [
        f'<svg viewBox="0 0 {total_w} {total_h}" width="{total_w}" height="{total_h}" xmlns="http://www.w3.org/2000/svg" '
        f'style="background:#fff;font-family:Dialog,Segoe UI,Arial,sans-serif;">'
    ]
    for pname in ("Client", "Model", "Backend", "AI-Service"):
        pr = pkg_rects[pname]
        px, py, pw, ph = pr["x"], pr["y"], pr["w"], pr["h"]
        svg_parts.append(f'<rect x="{px}" y="{py-22}" width="110" height="22" fill="rgb(122,207,245)" stroke="#000" stroke-width="1.3"/>')
        svg_parts.append(f'<rect x="{px}" y="{py}" width="{pw}" height="{ph}" fill="rgb(122,207,245)" fill-opacity="0.45" stroke="#000" stroke-width="1.5"/>')
        svg_parts.append(f'<text x="{px+pw/2}" y="{py+16}" font-size="12.5" font-weight="700" text-anchor="middle">{escape(pname)}</text>')

    for c, pts in routed:
        k = c["kind"]
        dash = ' stroke-dasharray="6,4"' if k in ("Dependency", "Realization") else ""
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
            bx, by, bw, bh = c["_tb_rect"]
            svg_parts.append(f'<text x="{ax+aw/2}" y="{ay+12}" font-size="11" font-weight="600" text-anchor="middle">{escape(c["from_mult"])}</text>')
            svg_parts.append(f'<text x="{bx+bw/2}" y="{by+12}" font-size="11" font-weight="600" text-anchor="middle">{escape(c["to_mult"])}</text>')
        elif k == "Dependency":
            x0, y0 = pts[-2]
            x1, y1 = pts[-1]
            dx = 1 if x1 > x0 else (-1 if x1 < x0 else 0)
            dy = 1 if y1 > y0 else (-1 if y1 < y0 else 0)
            px_, py_ = -dy, dx
            svg_parts.append(f'<polyline points="{x1-dx*9+px_*4},{y1-dy*9+py_*4} {x1},{y1} {x1-dx*9-px_*4},{y1-dy*9-py_*4}" fill="none" stroke="#000" stroke-width="1.3"/>')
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
    OUT_IMG_CHROME.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="vp-html-") as tmpd:
        html_p = Path(tmpd) / "preview.html"
        html_p.write_text(f"<!DOCTYPE html><html><body style='margin:0'>{''.join(svg_parts)}</body></html>", encoding="utf-8")
        # Scale down viewport if huge so Chrome fits inside max texture limit while preserving crisp vector preview
        scale = min(1.0, 14000 / max(total_w, total_h))
        if scale < 1.0:
            scaled_svg = svg_parts[0].replace(f'width="{total_w}" height="{total_h}"', f'width="{int(total_w*scale)}" height="{int(total_h*scale)}"')
            html_p.write_text(f"<!DOCTYPE html><html><body style='margin:0'>{scaled_svg}{''.join(svg_parts[1:])}</body></html>", encoding="utf-8")
        screenshot_html(html_p, OUT_IMG_CHROME, int(total_w * scale), int(total_h * scale))
    print(f"[CHROME] Wrote {OUT_IMG_CHROME}")

    # Visual Paradigm CLI verification + official ExportXML PNG export
    with tempfile.TemporaryDirectory(prefix="vp-verify-") as tmpd:
        tdp = Path(tmpd)
        vpp = tdp / "detailed_verify.vpp"
        exp_dir = tdp / "exp"
        exp_dir.mkdir()
        r_imp = subprocess.run(
            ["cmd", "/c", "ImportXML.bat", "-project", str(vpp), "-file", str(OUT_XML)],
            cwd=str(VP_SCRIPTS),
            capture_output=True,
            text=True,
        )
        r_exp = subprocess.run(
            ["cmd", "/c", "ExportXML.bat", "-project", str(vpp), "-out", str(exp_dir), "-simple"],
            cwd=str(VP_SCRIPTS),
            capture_output=True,
            text=True,
        )
        print(f"[VP CLI] Import={r_imp.returncode} Export={r_exp.returncode}", flush=True)
        assert r_imp.returncode == 0 and r_exp.returncode == 0, (r_imp.stdout, r_exp.stdout)
        exp_xml = ET.parse(exp_dir / "project.xml").getroot()
        pkg_cnt = len(exp_xml.findall("./Models/Package"))
        cls_cnt = len(exp_xml.findall("./Models/Package/ModelChildren/Class"))
        d_shapes = len(exp_xml.findall("./Diagrams/ClassDiagram/Shapes//Class"))
        d_pkgs = len(exp_xml.findall("./Diagrams/ClassDiagram/Shapes/Package"))
        d_conns = len(exp_xml.findall("./Diagrams/ClassDiagram/Connectors/*"))
        print(f"[VP ROUNDTRIP] Packages={pkg_cnt} ModelClasses={cls_cnt} diagPkgs={d_pkgs} diagClasses={d_shapes} diagConns={d_conns}", flush=True)
        png_files = list(exp_dir.glob("*.png"))
        if png_files:
            shutil.copy2(png_files[0], OUT_IMG_VP)
            print(f"[VP PNG] Copied native VP export {png_files[0].name} -> {OUT_IMG_VP}", flush=True)


if __name__ == "__main__":
    main()
