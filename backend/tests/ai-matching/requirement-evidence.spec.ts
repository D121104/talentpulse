import { validateRequirementEvidenceAssessment } from '../../src/ai-matching/ai-service.match-parse';

const assessment = () => ({
  version: 'requirement-evidence-v1',
  criteria: [{ id: 'r1', label: 'TypeScript', priority: 'required', status: 'met', jd_excerpt: 'TypeScript required', cv_excerpt: 'Used TypeScript' }],
  required: { met: 1, not_met: 0, unknown: 0, total: 1 },
  preferred: { met: 0, not_met: 0, unknown: 0, total: 0 },
  required_score: 1,
  extraction_degraded: false,
});

describe('requirement evidence boundary', () => {
  it('accepts verified evidence and its deterministic coverage', () => {
    expect(validateRequirementEvidenceAssessment(assessment())).toEqual(assessment());
  });
  it.each([
    (v: ReturnType<typeof assessment>) => { v.required.total = 2; },
    (v: ReturnType<typeof assessment>) => { v.required_score = 0.5; },
    (v: ReturnType<typeof assessment>) => { v.criteria[0].cv_excerpt = ''; },
    (v: ReturnType<typeof assessment>) => { v.criteria.push({ ...v.criteria[0] }); v.required.met = 2; v.required.total = 2; },
    (v: ReturnType<typeof assessment>) => { v.extraction_degraded = true; },
  ])('rejects inconsistent rows, counts and ratios', (mutate) => {
    const value = assessment(); mutate(value);
    expect(() => validateRequirementEvidenceAssessment(value)).toThrow();
  });
  it('returns no score when no required criteria exist', () => {
    const value = { ...assessment(), criteria: [], required: { met: 0, not_met: 0, unknown: 0, total: 0 }, required_score: null };
    expect(validateRequirementEvidenceAssessment(value).required_score).toBeNull();
  });
});
