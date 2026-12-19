import type { ApplicationItem, CandidatePublicItem, MatchingAnalysisComponent } from './employerApi';

export type ApplicationAiDisplayStatus =
  | 'COMPLETED'
  | 'PENDING'
  | 'PROCESSING'
  | 'FAILED'
  | 'MISSING'
  | 'STALE'
  | 'UNAVAILABLE'
  | 'NO_CONSENT';

/** Distinguish explicit AI non-consent from other unavailable states for HR views. */
export function resolveApplicationAiScoreStatus(app: {
  aiScore?: ApplicationItem['aiScore'];
  aiRankingConsentGranted?: boolean | null;
}): ApplicationAiDisplayStatus {
  const status = app.aiScore?.status;
  if (status === 'COMPLETED') return 'COMPLETED';
  if (app.aiRankingConsentGranted === false) return 'NO_CONSENT';
  if (
    (status === 'UNAVAILABLE' || status === undefined) &&
    app.aiRankingConsentGranted !== true
  ) {
    return 'NO_CONSENT';
  }
  return status ?? 'MISSING';
}

export function storedCandidateScore(jobId: string | null, score?: CandidatePublicItem['aiScore']) {
  return jobId && score?.status === 'COMPLETED' ? analysisPercent(score.overallScore) : null;
}

export function analysisPercent(value: unknown): string | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
    ? `${Math.round(value * 100)}%` : null;
}

export function analysisComponent(component?: MatchingAnalysisComponent, compatibility = false) {
  const available = component?.available === true && analysisPercent(component.score) !== null && analysisPercent(component.weight) !== null;
  return {
    score: available ? analysisPercent(component?.score) : null,
    weight: compatibility ? '0%' : analysisPercent(component?.weight),
    available,
    evidence: analysisTexts(component?.evidence),
  };
}

export function analysisTexts(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && !!item.trim()) : [];
}
