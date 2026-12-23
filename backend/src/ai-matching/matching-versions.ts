// Keep this aligned with cv_analysis/evidence.py.
export const EVIDENCE_MATCH_SCORING_VERSION = 'requirement-evidence-v1';
export const READABLE_MATCH_SCORING_VERSIONS = [
  EVIDENCE_MATCH_SCORING_VERSION,
] as const;

export function hasCurrentMatchingVersions(result: {
  scoringVersion?: string;
}): boolean {
  return READABLE_MATCH_SCORING_VERSIONS.some(
    (version) => version === result.scoringVersion,
  );
}
