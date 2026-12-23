import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RequirementEvidence, { isRequirementEvidence, type RequirementEvidenceAssessment } from '../src/components/RequirementEvidence';
import MatchingAnalysis from '../src/pages/employer/tabs/MatchingAnalysis';
import type { AIRankedCandidate } from '../src/lib/employerApi';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'vi' }, t: (key: string) => key }) }));

const assessment: RequirementEvidenceAssessment = {
  version: 'requirement-evidence-v1',
  criteria: [
    { id: '1', label: 'Python', priority: 'required', status: 'met', jd_excerpt: 'Python required', cv_excerpt: '<script>alert(1)</script>' },
    { id: '2', label: 'Kinh nghiệm', priority: 'required', status: 'not_met', jd_excerpt: '5 years', cv_excerpt: '2 years' },
    { id: '3', label: 'AWS', priority: 'preferred', status: 'unknown', jd_excerpt: 'AWS preferred', cv_excerpt: null },
  ],
  required: { met: 1, not_met: 1, unknown: 0, total: 2 },
  preferred: { met: 0, not_met: 0, unknown: 1, total: 1 },
  required_score: 0.5, extraction_degraded: false,
};

describe('requirement evidence', () => {
  it('keeps preferred separate, distinguishes unmet from unknown and renders excerpts as text', () => {
    const { container } = render(<RequirementEvidence assessment={assessment} />);
    expect(screen.getByText('CV đã chứng minh 1/2 yêu cầu bắt buộc')).toBeTruthy();
    expect(screen.getByText(/Ưu tiên: 0\/1/)).toBeTruthy();
    expect(screen.getByText('Không đáp ứng')).toBeTruthy();
    expect(screen.getByText('Chưa đủ bằng chứng')).toBeTruthy();
    expect(screen.getByText('<script>alert(1)</script>')).toBeTruthy();
    expect(container.querySelector('script')).toBeNull();
  });

  it('shows degraded/no-score without a zero percentage', () => {
    const { container } = render(<RequirementEvidence assessment={{ ...assessment, required_score: null, extraction_degraded: true }} />);
    expect(screen.getByText('Chưa đủ dữ liệu để tính điểm.')).toBeTruthy();
    expect(screen.getByText(/Trích xuất chưa đầy đủ/)).toBeTruthy();
    expect(container.textContent).not.toContain('0%');
  });

  it('validates persisted wire data and rejects unsupported/malformed assessments', () => {
    expect(isRequirementEvidence(JSON.parse(JSON.stringify(assessment)))).toBe(true);
    expect(isRequirementEvidence({ ...assessment, version: 'old' })).toBe(false);
    expect(isRequirementEvidence({ ...assessment, criteria: [{ ...assessment.criteria[0], cv_excerpt: {} }] })).toBe(false);
    expect(isRequirementEvidence({ ...assessment, required_score: NaN })).toBe(false);
  });

  it('honors the HR analysis privilege gate even when an assessment is present', () => {
    const candidate = { analysisAvailable: false, aiAnalysis: { assessment } } as AIRankedCandidate;
    const { container, rerender } = render(<MatchingAnalysis candidate={candidate} />);
    expect(container.textContent).toBe('');
    rerender(<MatchingAnalysis candidate={{ ...candidate, analysisAvailable: true }} />);
    expect(screen.getByText('CV đã chứng minh 1/2 yêu cầu bắt buộc')).toBeTruthy();
  });

  it('does not render historical scores without an evidence assessment', () => {
    const { container } = render(
      <MatchingAnalysis candidate={{ analysisAvailable: true } as AIRankedCandidate} />,
    );
    expect(container.textContent).toBe('');
  });
});
