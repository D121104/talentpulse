// Keep these aligned with cv_analysis/matching.py, skills.py and parser.py.
export const CURRENT_MATCH_SCORING_VERSION = 'cv-job-match-v3';
export const EVIDENCE_MATCH_SCORING_VERSION = 'requirement-evidence-v1';
export const READABLE_MATCH_SCORING_VERSIONS = [
  CURRENT_MATCH_SCORING_VERSION,
  EVIDENCE_MATCH_SCORING_VERSION,
] as const;
export const CURRENT_SKILL_NORMALIZATION_VERSION = 'skill-normalization-v2';
export const CURRENT_CV_PARSER_VERSION = 'structured-parser-v2';

export function hasCurrentMatchingVersions(result: {
  scoringVersion?: string;
  normalizationVersion?: string;
}): boolean {
  return (
    READABLE_MATCH_SCORING_VERSIONS.some(
      (version) => version === result.scoringVersion,
    ) && result.normalizationVersion === CURRENT_SKILL_NORMALIZATION_VERSION
  );
}
