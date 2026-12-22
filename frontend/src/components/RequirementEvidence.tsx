import { useTranslation } from 'react-i18next';

export interface RequirementEvidenceAssessment {
  version: 'requirement-evidence-v1';
  criteria: Array<{ id: string; label: string; priority: 'required' | 'preferred' | 'unclear'; status: 'met' | 'not_met' | 'unknown'; jd_excerpt: string | null; cv_excerpt: string | null }>;
  required: { met: number; not_met: number; unknown: number; total: number };
  preferred: { met: number; not_met: number; unknown: number; total: number };
  required_score: number | null;
  extraction_degraded: boolean;
}

export function isRequirementEvidence(value: unknown): value is RequirementEvidenceAssessment {
  if (!value || typeof value !== 'object') return false;
  const a = value as Partial<RequirementEvidenceAssessment>;
  const counts = (v: unknown) => !!v && typeof v === 'object' && ['met', 'not_met', 'unknown', 'total'].every(k => Number.isInteger((v as Record<string, unknown>)[k]) && Number((v as Record<string, unknown>)[k]) >= 0);
  return a.version === 'requirement-evidence-v1' && typeof a.extraction_degraded === 'boolean' && counts(a.required) && counts(a.preferred) &&
    (a.required_score === null || (typeof a.required_score === 'number' && Number.isFinite(a.required_score) && a.required_score >= 0 && a.required_score <= 1)) &&
    Array.isArray(a.criteria) && a.criteria.every(c => c && typeof c.id === 'string' && typeof c.label === 'string' && ['required', 'preferred', 'unclear'].includes(c.priority) && ['met', 'not_met', 'unknown'].includes(c.status) && (c.jd_excerpt === null || typeof c.jd_excerpt === 'string') && (c.cv_excerpt === null || typeof c.cv_excerpt === 'string'));
}

export default function RequirementEvidence({ assessment }: { assessment: RequirementEvidenceAssessment }) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const status = en ? { met: 'Demonstrated', not_met: 'Does not meet', unknown: 'Not enough evidence' } : { met: 'Đã chứng minh', not_met: 'Không đáp ứng', unknown: 'Chưa đủ bằng chứng' };
  const priority = en ? { required: 'Required', preferred: 'Preferred', unclear: 'Priority unclear' } : { required: 'Bắt buộc', preferred: 'Ưu tiên', unclear: 'Chưa rõ mức ưu tiên' };
  return <section aria-label={en ? 'CV–JD evidence' : 'Đối chiếu CV–JD'} className="min-w-0 space-y-3 text-sm text-slate-700 dark:text-slate-200 [overflow-wrap:anywhere]">
    <p className="font-semibold">{en ? `CV demonstrates ${assessment.required.met}/${assessment.required.total} required criteria` : `CV đã chứng minh ${assessment.required.met}/${assessment.required.total} yêu cầu bắt buộc`}</p>
    <p>{priority.preferred}: {assessment.preferred.met}/{assessment.preferred.total} {en ? 'demonstrated (separate from required criteria)' : 'đã chứng minh (tính riêng với yêu cầu bắt buộc)'}</p>
    {assessment.required_score === null && <p role="status">{en ? 'No score available.' : 'Chưa đủ dữ liệu để tính điểm.'}</p>}
    {assessment.extraction_degraded && <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-800 dark:bg-amber-950 dark:text-amber-200">{en ? 'Extraction is incomplete. Review the source documents.' : 'Trích xuất chưa đầy đủ. Cần kiểm tra lại tài liệu gốc.'}</p>}
    <ul className="space-y-3">
      {assessment.criteria.map((c, index) => <li key={`${c.id}-${index}`} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <h5 className="font-semibold">{c.label}</h5>
        <p className="my-2">{priority[c.priority]} · <span className={c.status === 'met' ? 'text-emerald-700 dark:text-emerald-300' : c.status === 'not_met' ? 'text-rose-700 dark:text-rose-300' : 'text-amber-800 dark:text-amber-300'}>{status[c.status]}</span></p>
        <dl className="grid gap-3 sm:grid-cols-2">{(['jd_excerpt', 'cv_excerpt'] as const).map(key => <div key={key} className="min-w-0"><dt className="font-medium">{key === 'jd_excerpt' ? 'JD' : 'CV'}</dt><dd className="whitespace-pre-wrap">{c[key] ? <q>{c[key]}</q> : (en ? 'No recorded evidence' : 'Chưa có bằng chứng được ghi nhận')}</dd></div>)}</dl>
      </li>)}
    </ul>
    <p className="text-xs text-slate-600 dark:text-slate-400">{en ? 'Unknown means insufficient evidence, not a failed requirement. This comparison supports human review; it is not a hiring decision.' : 'Chưa đủ bằng chứng không có nghĩa là không đáp ứng. Kết quả hỗ trợ người đọc kiểm tra hồ sơ, không phải quyết định tuyển dụng.'}</p>
  </section>;
}
