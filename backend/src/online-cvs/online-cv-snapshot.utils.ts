import { createHash } from 'crypto';
import type { OnlineCV } from './entities/online-cv.entity';
import type { GroundedCVFact } from 'src/ai-matching/ai-service.match-parse';

export interface OnlineCvStructuredFields {
  title: string;
  skills: string[];
  education: string[];
  experience: string[];
  certificates: string[];
}

function normalizeStringArray(values: unknown): string[] {
  if (!Array.isArray(values)) {
    return [];
  }
  return values
    .map((item) => {
      if (typeof item === 'string') {
        return item.trim();
      }
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        if (typeof record.name === 'string') {
          return record.name.trim();
        }
        if (typeof record.title === 'string') {
          return record.title.trim();
        }
      }
      return '';
    })
    .filter((entry) => entry.length > 0);
}

function asMixedList(values: unknown): Array<string | Record<string, unknown>> {
  if (!Array.isArray(values)) {
    return [];
  }
  return values.filter(
    (item): item is string | Record<string, unknown> =>
      typeof item === 'string' || (Boolean(item) && typeof item === 'object'),
  );
}

function strField(record: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
}

export function extractOnlineCvStructuredFields(
  onlineCv: Partial<OnlineCV>,
): OnlineCvStructuredFields {
  const title =
    onlineCv.title?.trim() ||
    onlineCv.position?.trim() ||
    onlineCv.fullName?.trim() ||
    'Online CV';

  const skills = normalizeStringArray(onlineCv.skills);

  const education = asMixedList(onlineCv.education)
    .map((ed) => {
      if (typeof ed === 'string') return ed.trim();
      const school = strField(ed, 'schoolName', 'school');
      const degree = strField(ed, 'degree');
      const major = strField(ed, 'major');
      const desc = strField(ed, 'description');
      const period = strField(ed, 'period');
      const head = [school, degree, major, period].filter(Boolean).join(' - ');
      return desc ? `${head}${head ? ': ' : ''}${desc}` : head;
    })
    .filter(Boolean);

  const experience = asMixedList(onlineCv.workExperience)
    .map((exp) => {
      if (typeof exp === 'string') return exp.trim();
      const company = strField(exp, 'companyName', 'company');
      const position = strField(exp, 'position');
      const period = strField(exp, 'period');
      const desc = strField(exp, 'description');
      const achievements = normalizeStringArray(exp.achievements).join('; ');
      const head = [company, position, period].filter(Boolean).join(' - ');
      const body = [desc, achievements].filter(Boolean).join('; ');
      return body ? `${head}${head ? ': ' : ''}${body}` : head;
    })
    .filter(Boolean);

  const certificates = asMixedList(onlineCv.certificates)
    .map((cert) => {
      if (typeof cert === 'string') return cert.trim();
      const name = strField(cert, 'name');
      const issuer = strField(cert, 'issuer', 'organization');
      const date = strField(cert, 'date');
      return [name, issuer, date].filter(Boolean).join(' - ');
    })
    .filter(Boolean);

  return {
    title,
    skills,
    education,
    experience,
    certificates,
  };
}

export function buildOnlineCvText(
  onlineCv: Partial<OnlineCV>,
  fields: OnlineCvStructuredFields = extractOnlineCvStructuredFields(onlineCv),
): string {
  const blocks: string[] = [];

  if (onlineCv.fullName?.trim()) {
    blocks.push(`Họ và tên: ${onlineCv.fullName.trim()}`);
  }
  if (onlineCv.position?.trim()) {
    blocks.push(`Vị trí: ${onlineCv.position.trim()}`);
  }
  if (
    onlineCv.title?.trim() &&
    onlineCv.title.trim() !== onlineCv.position?.trim()
  ) {
    blocks.push(`Tiêu đề CV: ${onlineCv.title.trim()}`);
  }
  if (onlineCv.careerObjective?.trim()) {
    blocks.push(`Mục tiêu nghề nghiệp: ${onlineCv.careerObjective.trim()}`);
  }
  if (fields.skills.length > 0) {
    blocks.push(`Kỹ năng: ${fields.skills.join(', ')}`);
  }
  if (fields.experience.length > 0) {
    blocks.push(`Kinh nghiệm làm việc:\n${fields.experience.join('\n')}`);
  }
  if (fields.education.length > 0) {
    blocks.push(`Học vấn:\n${fields.education.join('\n')}`);
  }

  const projects = asMixedList(onlineCv.projects)
    .map((proj) => {
      if (typeof proj === 'string') return proj.trim();
      const tech = normalizeStringArray(proj.technologies).join(', ');
      return [
        strField(proj, 'projectName', 'name'),
        strField(proj, 'role'),
        strField(proj, 'description'),
        tech,
      ]
        .filter(Boolean)
        .join(' - ');
    })
    .filter(Boolean);
  if (projects.length > 0) {
    blocks.push(`Dự án:\n${projects.join('\n')}`);
  }

  const activities = asMixedList(onlineCv.activities)
    .map((act) => {
      if (typeof act === 'string') return act.trim();
      return [
        strField(act, 'organizationName'),
        strField(act, 'position'),
        strField(act, 'description'),
      ]
        .filter(Boolean)
        .join(' - ');
    })
    .filter(Boolean);
  if (activities.length > 0) {
    blocks.push(`Hoạt động:\n${activities.join('\n')}`);
  }

  if (fields.certificates.length > 0) {
    blocks.push(`Chứng chỉ: ${fields.certificates.join(', ')}`);
  }

  const awards = asMixedList(onlineCv.awards)
    .map((award) => {
      if (typeof award === 'string') return award.trim();
      return [
        strField(award, 'name'),
        strField(award, 'issuer'),
        strField(award, 'date'),
      ]
        .filter(Boolean)
        .join(' - ');
    })
    .filter(Boolean);
  if (awards.length > 0) {
    blocks.push(`Giải thưởng: ${awards.join(', ')}`);
  }

  return blocks.join('\n\n').trim();
}

export function onlineCvContentHash(onlineCv: Partial<OnlineCV>): string {
  const fields = extractOnlineCvStructuredFields(onlineCv);
  const canonicalPayload = JSON.stringify({
    title: fields.title,
    fullName: onlineCv.fullName?.trim() || '',
    position: onlineCv.position?.trim() || '',
    careerObjective: onlineCv.careerObjective?.trim() || '',
    skills: fields.skills,
    education: fields.education,
    experience: fields.experience,
    certificates: fields.certificates,
    parsedText: buildOnlineCvText(onlineCv, fields),
  });
  return createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');
}

export function onlineCvContentVersion(onlineCv: Partial<OnlineCV>): string {
  if (typeof onlineCv.contentVersion === 'number') {
    return `v${onlineCv.contentVersion}`;
  }
  if (onlineCv.updatedAt instanceof Date) {
    return onlineCv.updatedAt.toISOString();
  }
  return onlineCvContentHash(onlineCv).slice(0, 12);
}

/** Only explicit structured literals present in the supplied evidence are eligible. */
export function onlineCvGroundedFacts(
  cv: Partial<OnlineCV>,
  text: string,
): GroundedCVFact[] | undefined {
  const facts: GroundedCVFact[] = [];
  const add = (kind: GroundedCVFact['kind'], value: string) => {
    if (
      value &&
      value.length <= 100 &&
      text.includes(value) &&
      !facts.some((fact) => fact.kind === kind && fact.value === value)
    )
      facts.push({ kind, value, excerpt: value });
  };
  for (const value of normalizeStringArray(cv.skills)) add('skill', value);
  for (const item of asMixedList(cv.education)) {
    if (typeof item !== 'string') {
      for (const key of ['degree', 'major'])
        add('education', strField(item, key));
    }
  }
  for (const item of asMixedList(cv.certificates)) {
    add(
      'certificate',
      typeof item === 'string' ? item : strField(item, 'name'),
    );
  }
  for (const item of asMixedList(cv.workExperience)) {
    if (typeof item !== 'string') add('role', strField(item, 'position'));
  }
  for (const item of asMixedList(cv.projects)) {
    if (typeof item !== 'string') {
      add('project', strField(item, 'projectName', 'name'));
      for (const value of normalizeStringArray(item.technologies))
        add('skill', value);
    }
  }
  return facts.length ? facts.slice(0, 60) : undefined;
}
