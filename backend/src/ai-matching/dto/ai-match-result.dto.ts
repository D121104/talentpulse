export interface IHRMatchingAnalysis {
  assessment: RequirementEvidenceAssessment;
}

export interface ICandidateMatchResult {
  applicationId: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  candidateAvatar?: string;
  cvId: string;
  onlineCvId?: string | null;
  cvTitle: string;
  cvUrl: string;
  matchScore: number | null;
  scoreKind: 'requirement-evidence-v1';
  matchedSkills: string[];
  missingSkills: string[];
  shortExplanation: string;
  analysisAvailable: boolean;
  aiAnalysis?: IHRMatchingAnalysis;
  applicationStatus: string;
  appliedAt: string;
}

export interface INoConsentCandidateItem {
  applicationId: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  candidateAvatar?: string;
  cvId: string;
  onlineCvId?: string | null;
  cvTitle: string;
  cvUrl: string;
  applicationStatus: string;
  appliedAt: string;
}

export interface IAIRankingResponse {
  jobId: string;
  jobName: string;
  totalApplications: number;
  rankedCandidates: ICandidateMatchResult[];
  noConsentCount?: number;
  noConsentCandidates?: INoConsentCandidateItem[];
  processedAt: string;
  processingStatus?: {
    total: number;
    completed: number;
    processing: number;
    pending: number;
    failed: number;
    stale?: number;
  };
}
import type { RequirementEvidenceAssessment } from '../ai-service.match-parse';
