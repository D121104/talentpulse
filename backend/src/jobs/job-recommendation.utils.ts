import { Job } from './entities/job.entity';
import { OnlineCV } from 'src/online-cvs/entities/online-cv.entity';

export type RecommendationMode = 'PERSONALIZED' | 'POPULAR_FALLBACK';

export interface CandidateRecommendationSignals {
  skills: string[];
  titles: string[];
  preferredLocation?: string | null;
  expectedSalaryVndMonthly?: number | null;
  experienceCount?: number;
}

export interface ScoredJobRecommendation {
  job: Omit<Job, 'syncLocation'> & { applicantCount?: number };
  matchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  matchReasons: string[];
  applicantCount: number;
  isApplied: boolean;
  recommendationMode: RecommendationMode;
}

const VIETNAMESE_CHAR_FOLD: Record<string, string> = {
  à: 'a', á: 'a', ạ: 'a', ả: 'a', ã: 'a',
  â: 'a', ầ: 'a', ấ: 'a', ậ: 'a', ẩ: 'a', ẫ: 'a',
  ă: 'a', ằ: 'a', ắ: 'a', ặ: 'a', ẳ: 'a', ẵ: 'a',
  è: 'e', é: 'e', ẹ: 'e', ẻ: 'e', ẽ: 'e',
  ê: 'e', ề: 'e', ế: 'e', ệ: 'e', ể: 'e', ễ: 'e',
  ì: 'i', í: 'i', ị: 'i', ỉ: 'i', ĩ: 'i',
  ò: 'o', ó: 'o', ọ: 'o', ỏ: 'o', õ: 'o',
  ô: 'o', ồ: 'o', ố: 'o', ộ: 'o', ổ: 'o', ỗ: 'o',
  ơ: 'o', ờ: 'o', ớ: 'o', ợ: 'o', ở: 'o', ỡ: 'o',
  ù: 'u', ú: 'u', ụ: 'u', ủ: 'u', ũ: 'u',
  ư: 'u', ừ: 'u', ứ: 'u', ự: 'u', ử: 'u', ữ: 'u',
  ỳ: 'y', ý: 'y', ỵ: 'y', ỷ: 'y', ỹ: 'y',
  đ: 'd',
};

const SKILL_ALIASES: Record<string, string> = {
  reactjs: 'react',
  'react.js': 'react',
  nodejs: 'node',
  'node.js': 'node',
  nextjs: 'next',
  'next.js': 'next',
  vuejs: 'vue',
  'vue.js': 'vue',
  ts: 'typescript',
  js: 'javascript',
  postgres: 'postgresql',
  mongo: 'mongodb',
  k8s: 'kubernetes',
  py: 'python',
  'c#': 'csharp',
  '.net': 'dotnet',
  tailwind: 'tailwindcss',
};

const TITLE_STOP_WORDS = new Set([
  'va', 'cho', 'voi', 'tai', 'nhan', 'vien', 'ky', 'su', 'chuyen',
  'thuc', 'tap', 'sinh', 'truong', 'pho', 'quan', 'ly', 'va', 'developer',
  'engineer', 'specialist', 'staff',
]);

export function foldVietnameseText(value: string): string {
  return value
    .toLowerCase()
    .split('')
    .map((ch) => VIETNAMESE_CHAR_FOLD[ch] ?? ch)
    .join('')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function normalizeSkillKey(raw: string): string {
  const cleaned = foldVietnameseText(raw).replace(/\s+/g, ' ');
  return SKILL_ALIASES[cleaned] || cleaned;
}

export function extractCityKey(rawLocation?: string | null): string | null {
  if (!rawLocation) return null;
  const folded = foldVietnameseText(rawLocation);
  if (folded.includes('ha noi') || folded.includes('hanoi')) return 'ha noi';
  if (
    folded.includes('ho chi minh') ||
    folded.includes('hcm') ||
    folded.includes('sai gon')
  ) {
    return 'ho chi minh';
  }
  if (folded.includes('da nang')) return 'da nang';
  if (folded.includes('hai phong')) return 'hai phong';
  if (folded.includes('can tho')) return 'can tho';
  if (folded.includes('binh duong')) return 'binh duong';
  return folded || null;
}

export function extractSignalsFromOnlineCv(cv: OnlineCV): {
  skills: string[];
  titles: string[];
} {
  const skills: string[] = [];
  const seen = new Set<string>();

  const pushSkill = (val?: string | null) => {
    const trimmed = typeof val === 'string' ? val.trim() : '';
    if (!trimmed) return;
    const key = normalizeSkillKey(trimmed);
    if (!key || seen.has(key)) return;
    seen.add(key);
    skills.push(trimmed);
  };

  if (Array.isArray(cv.skills)) {
    for (const entry of cv.skills) {
      if (typeof entry === 'string') {
        pushSkill(entry);
      } else if (entry && typeof entry === 'object' && entry.name) {
        pushSkill(entry.name);
      }
    }
  }

  if (Array.isArray(cv.projects)) {
    for (const proj of cv.projects) {
      if (Array.isArray(proj?.technologies)) {
        for (const tech of proj.technologies) {
          pushSkill(tech);
        }
      }
    }
  }

  const titles = [cv.position, cv.title]
    .map((t) => (typeof t === 'string' ? t.trim() : ''))
    .filter(Boolean);

  return { skills, titles };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasTextToken(foldedHaystack: string, normalizedNeedle: string): boolean {
  if (!normalizedNeedle) return false;
  if (normalizedNeedle.length <= 2) {
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(normalizedNeedle)}([^a-z0-9]|$)`);
    return pattern.test(foldedHaystack);
  }
  return foldedHaystack.includes(normalizedNeedle);
}

function extractTitleTokens(titles: string[]): string[] {
  const tokens = new Set<string>();
  for (const title of titles) {
    const parts = foldVietnameseText(title)
      .split(/[^a-z0-9#+]+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2 && !TITLE_STOP_WORDS.has(p));
    parts.forEach((p) => tokens.add(p));
  }
  return Array.from(tokens);
}

export function scoreJobForCandidate(params: {
  job: Job;
  signals: CandidateRecommendationSignals;
  applicantCount: number;
  isApplied: boolean;
  usePopularFallback: boolean;
  now?: Date;
}): ScoredJobRecommendation {
  const {
    job,
    signals,
    applicantCount,
    isApplied,
    usePopularFallback,
    now = new Date(),
  } = params;

  const isActiveHot = Boolean(
    job.isHot &&
      (!job.boostExpiresAt ||
        new Date(job.boostExpiresAt).getTime() > now.getTime()),
  );
  const createdMs = job.createdAt ? new Date(job.createdAt).getTime() : 0;
  const ageDays =
    createdMs > 0 ? Math.max(0, (now.getTime() - createdMs) / 86400000) : 30;

  if (usePopularFallback) {
    const popScore = Math.min(45, applicantCount * 6);
    const hotScore = isActiveHot ? 15 : 0;
    const featuredScore = job.isFeatured ? 8 : 0;
    const urgentScore = job.isUrgent ? 5 : 0;
    const freshnessScore = ageDays <= 7 ? 10 : ageDays <= 21 ? 5 : 0;
    const fallbackTotal = Math.min(
      95,
      Math.max(20, 20 + popScore + hotScore + featuredScore + urgentScore + freshnessScore),
    );
    const reasons: string[] = [];
    if (applicantCount > 0) {
      reasons.push(`Phổ biến với ${applicantCount} lượt ứng tuyển`);
    }
    if (isActiveHot) reasons.push('Tin tuyển dụng nổi bật');
    if (reasons.length === 0) reasons.push('Vị trí mới đang mở tuyển');

    return {
      job: { ...job, isHot: isActiveHot, applicantCount },
      matchScore: Math.round(fallbackTotal),
      matchedSkills: [],
      missingSkills: Array.isArray(job.skills) ? job.skills.slice(0, 4) : [],
      matchReasons: reasons,
      applicantCount,
      isApplied,
      recommendationMode: 'POPULAR_FALLBACK',
    };
  }

  const candidateSkillPairs = new Map<string, string>();
  for (const s of signals.skills) {
    const key = normalizeSkillKey(s);
    if (key && !candidateSkillPairs.has(key)) {
      candidateSkillPairs.set(key, s);
    }
  }

  const jobSkills = Array.isArray(job.skills)
    ? job.skills.filter((s) => typeof s === 'string' && s.trim())
    : [];
  const foldedJobText = foldVietnameseText(
    `${job.name || ''} ${job.description || ''}`,
  );
  const foldedJobTitle = foldVietnameseText(job.name || '');

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];
  const matchedKeys = new Set<string>();

  for (const rawJobSkill of jobSkills) {
    const jobKey = normalizeSkillKey(rawJobSkill);
    if (candidateSkillPairs.has(jobKey)) {
      matchedSkills.push(rawJobSkill);
      matchedKeys.add(jobKey);
    } else {
      missingSkills.push(rawJobSkill);
    }
  }

  // Fallback text check for candidate skills mentioned in title/description but omitted from job.skills
  for (const [candKey, candLabel] of candidateSkillPairs.entries()) {
    if (!matchedKeys.has(candKey) && hasTextToken(foldedJobText, candKey)) {
      matchedSkills.push(candLabel);
      matchedKeys.add(candKey);
    }
  }

  let skillScore = 0;
  if (jobSkills.length > 0) {
    const exactMatches = jobSkills.filter((js) =>
      candidateSkillPairs.has(normalizeSkillKey(js)),
    ).length;
    const textOnlyBonus = matchedSkills.length > exactMatches ? 6 : 0;
    const ratio = exactMatches / jobSkills.length;
    skillScore = ratio * 45 + (exactMatches >= 2 ? 10 : exactMatches === 1 ? 5 : 0) + textOnlyBonus;
  } else if (matchedSkills.length > 0) {
    skillScore = Math.min(45, matchedSkills.length * 14);
  }
  skillScore = Math.min(55, skillScore);

  // 2. Title & position alignment (0-20)
  let titleScore = 0;
  const titleTokens = extractTitleTokens(signals.titles);
  if (titleTokens.length > 0 && foldedJobTitle) {
    const matchedTitleTokens = titleTokens.filter((tk) =>
      hasTextToken(foldedJobTitle, tk),
    );
    titleScore = Math.min(20, matchedTitleTokens.length * 7);
  }

  // 3. Location / Remote alignment (0-10)
  let locationScore = 0;
  const isRemote = foldVietnameseText(job.workingModel || '').includes('remote');
  const jobCity = extractCityKey(job.location);
  const candCity = extractCityKey(signals.preferredLocation);
  if (isRemote || (jobCity && candCity && jobCity === candCity)) {
    locationScore = 10;
  } else if (!candCity || !jobCity) {
    locationScore = 4;
  }

  // 4. Salary & Level compatibility (0-10)
  let salaryLevelScore = 4;
  const numericSalary = job.salary != null ? Number(job.salary) : 0;
  if (
    !numericSalary ||
    numericSalary <= 0 ||
    !signals.expectedSalaryVndMonthly ||
    numericSalary >= signals.expectedSalaryVndMonthly * 0.85
  ) {
    salaryLevelScore += 4;
  }
  if (isActiveHot) salaryLevelScore += 2;
  salaryLevelScore = Math.min(10, salaryLevelScore);

  // 5. Freshness bonus (0-5)
  const freshnessScore = ageDays <= 7 ? 5 : ageDays <= 21 ? 3 : 1;

  const rawTotal =
    skillScore + titleScore + locationScore + salaryLevelScore + freshnessScore;
  const matchScore = Math.max(0, Math.min(99, Math.round(rawTotal)));

  const matchReasons: string[] = [];
  if (jobSkills.length > 0 && matchedSkills.length > 0) {
    const exactMatchedCount = jobSkills.filter((js) =>
      candidateSkillPairs.has(normalizeSkillKey(js)),
    ).length;
    if (exactMatchedCount > 0) {
      matchReasons.push(
        `Khớp ${exactMatchedCount}/${jobSkills.length} kỹ năng yêu cầu`,
      );
    } else {
      matchReasons.push(`Liên quan kỹ năng ${matchedSkills.slice(0, 2).join(', ')}`);
    }
  } else if (matchedSkills.length > 0) {
    matchReasons.push(`Khớp kỹ năng ${matchedSkills.slice(0, 2).join(', ')}`);
  }
  if (titleScore >= 7) {
    matchReasons.push('Đúng định hướng vị trí ứng tuyển');
  }
  if (locationScore === 10) {
    matchReasons.push(isRemote ? 'Hỗ trợ làm việc từ xa (Remote)' : 'Phù hợp khu vực ưu tiên');
  }
  if (applicantCount >= 3) {
    matchReasons.push(`${applicantCount} ứng viên đã ứng tuyển`);
  }

  return {
    job: { ...job, isHot: isActiveHot, applicantCount },
    matchScore,
    matchedSkills: matchedSkills.slice(0, 6),
    missingSkills: missingSkills.slice(0, 5),
    matchReasons: matchReasons.slice(0, 3),
    applicantCount,
    isApplied,
    recommendationMode: 'PERSONALIZED',
  };
}
