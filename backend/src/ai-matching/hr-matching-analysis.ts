import {
  Application,
  ApplicationStatus,
} from 'src/applications/entities/application.entity';
import { ApplicationAiScoreSummary } from 'src/applications/dto/application-ai-score.dto';
import { onlineCvContentHash } from 'src/online-cvs/online-cv-snapshot.utils';
import { getJobSourceVersion } from 'src/job-indexing/job-indexing.normalization';
import { CVMatchResult } from './entities/cv-match-result.entity';
import {
  RequirementEvidenceAssessment,
  validateRequirementEvidenceAssessment,
} from './ai-service.match-parse';
import {
  EVIDENCE_MATCH_SCORING_VERSION,
  hasCurrentMatchingVersions,
} from './matching-versions';

export function persistedEvidenceAssessment(
  result: CVMatchResult,
): RequirementEvidenceAssessment | undefined {
  if (result.scoringVersion !== EVIDENCE_MATCH_SCORING_VERSION)
    return undefined;
  try {
    return validateRequirementEvidenceAssessment(
      result.compatibility?.assessment,
    );
  } catch {
    return undefined;
  }
}

export function mapHRMatchingAnalysis(
  result: CVMatchResult,
): { assessment: RequirementEvidenceAssessment } | undefined {
  const assessment = persistedEvidenceAssessment(result);
  return assessment ? { assessment } : undefined;
}

export const ELIGIBLE_AI_MATCH_APPLICATION_STATUSES: readonly ApplicationStatus[] =
  [
    ApplicationStatus.PENDING,
    ApplicationStatus.REVIEWING,
    ApplicationStatus.CONSIDERING,
    ApplicationStatus.INTERVIEWING,
    ApplicationStatus.SUITABLE,
    ApplicationStatus.APPROVED,
  ];

const ELIGIBLE_AI_MATCH_STATUS_SET = new Set<ApplicationStatus>(
  ELIGIBLE_AI_MATCH_APPLICATION_STATUSES,
);

export function isEligibleAiMatchApplicationStatus(
  status: ApplicationStatus,
): boolean {
  return ELIGIBLE_AI_MATCH_STATUS_SET.has(status);
}

function resolveApplicationCvState(
  app: Application,
  result?: CVMatchResult,
): {
  eligible: boolean;
  matchesResult: boolean;
  currentHash: string | null;
} {
  if (
    app.cvId &&
    !app.onlineCvId &&
    app.cv &&
    app.cv._id === app.cvId &&
    app.cv.userId === app.userId &&
    !app.cv.isDeleted &&
    !app.cv.deletedAt
  ) {
    return {
      eligible: true,
      matchesResult: Boolean(
        result && result.cvId === app.cvId && !result.onlineCvId,
      ),
      currentHash: app.cv.contentHash || null,
    };
  }
  if (
    !app.cvId &&
    app.onlineCvId &&
    app.onlineCv &&
    app.onlineCv._id === app.onlineCvId &&
    app.onlineCv.userId === app.userId &&
    !app.onlineCv.isDeleted &&
    !app.onlineCv.deletedAt
  ) {
    const hash = onlineCvContentHash(app.onlineCv);
    return {
      eligible: true,
      matchesResult: Boolean(
        result && result.onlineCvId === app.onlineCvId && !result.cvId,
      ),
      currentHash: hash || null,
    };
  }
  return { eligible: false, matchesResult: false, currentHash: null };
}

export function applicationAiScore(
  app: Application,
  result?: CVMatchResult,
): ApplicationAiScoreSummary {
  const cvState = resolveApplicationCvState(app, result);
  if (
    !app.aiRankingConsentGranted ||
    !app.aiRankingConsentVersion ||
    !app.aiRankingConsentPolicyHash ||
    !app.aiRankingConsentAt ||
    app.isDeleted ||
    app.deletedAt ||
    !isEligibleAiMatchApplicationStatus(app.status) ||
    !cvState.eligible ||
    !app.user ||
    app.user._id !== app.userId ||
    app.user.isDeleted ||
    app.user.deletedAt
  ) {
    return { status: 'UNAVAILABLE', overallScore: null };
  }
  if (
    !result ||
    result.isDeleted ||
    result.deletedAt ||
    result.applicationId !== app._id ||
    !cvState.matchesResult ||
    result.userId !== app.userId ||
    result.jobId !== app.jobId
  ) {
    return { status: 'MISSING', overallScore: null };
  }
  if (
    (result.status === 'PENDING' || result.status === 'PROCESSING') &&
    cvState.currentHash &&
    app.job &&
    app.company &&
    !app.job.isDeleted &&
    !app.job.deletedAt &&
    !app.company.isDeleted &&
    !app.company.deletedAt &&
    app.companyId === app.job.company?._id
  ) {
    return { status: result.status, overallScore: null };
  }
  if (
    !cvState.currentHash ||
    result.contentHash !== cvState.currentHash ||
    !app.job ||
    !app.company ||
    app.job.isDeleted ||
    app.job.deletedAt ||
    app.company.isDeleted ||
    app.company.deletedAt ||
    app.companyId !== app.job.company?._id ||
    result.jobSourceVersion !== getJobSourceVersion(app.job, app.company) ||
    (result.status === 'COMPLETED' && !hasCurrentMatchingVersions(result))
  ) {
    return { status: 'STALE', overallScore: null };
  }
  const assessment = persistedEvidenceAssessment(result);
  if (!assessment) return { status: 'STALE', overallScore: null };
  return {
    status: result.status,
    scoreKind: EVIDENCE_MATCH_SCORING_VERSION,
    overallScore:
      result.status === 'COMPLETED' ? assessment.required_score : null,
  };
}
