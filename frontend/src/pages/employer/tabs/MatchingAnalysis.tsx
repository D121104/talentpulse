import type { AIRankedCandidate } from '../../../lib/employerApi';
import RequirementEvidence, {
  isRequirementEvidence,
} from '../../../components/RequirementEvidence';

export default function MatchingAnalysis({ candidate }: { candidate: AIRankedCandidate }) {
  const assessment = candidate.aiAnalysis?.assessment;
  if (!candidate.analysisAvailable || !isRequirementEvidence(assessment)) return null;
  return <RequirementEvidence assessment={assessment} />;
}
