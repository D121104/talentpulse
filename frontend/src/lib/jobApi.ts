import { apiRequest } from './api';

export interface JobCompany {
  _id?: string;
  name?: string;
  logo?: string;
  isActive?: boolean;
  scale?: string;
  address?: string;
  industry?: string;
}

export interface JobItem {
  _id: string;
  name: string;
  description?: string;
  skills?: string[];
  company?: JobCompany;
  salary?: number | string | null;
  level?: string;
  workingModel?: string;
  education?: string;
  benefits?: string[];
  categories?: string[];
  location?: string;
  startDate?: string;
  endDate?: string;
  quantity?: number;
  isHot?: boolean;
  boostedAt?: string | null;
  boostExpiresAt?: string | null;
  isFeatured?: boolean;
  isUrgent?: boolean;
  createdAt?: string;
  updatedAt?: string;
  savedAt?: string | Date;
  isSaved?: boolean;
  _score?: number;
  lat?: number;
  lon?: number;
  distanceKm?: number;
  roadDistanceKm?: number | null;
  durationMinutes?: number | null;
  travelMode?: MapTravelMode;
  routingProvider?: MapRoutingProvider;
}

export type MapTravelMode = 'bike' | 'car';
export type MapRoutingProvider = 'openrouteservice' | 'osrm' | 'straight_line';

export interface MapRoutingMeta {
  mode: MapTravelMode;
  provider: MapRoutingProvider;
  isFallback: boolean;
  fallbackReason?: string;
}

export interface MapRouteResponse {
  origin: { lat: number; lon: number };
  destination: { lat: number; lon: number };
  mode: MapTravelMode;
  provider: MapRoutingProvider;
  distanceKm: number;
  roadDistanceKm: number | null;
  durationMinutes: number | null;
  coordinates: [number, number][];
  isFallback: boolean;
  fallbackReason?: string;
}

export interface RecommendedCvSource {
  key: string;
  label: string;
  type: 'auto' | 'online' | 'upload' | 'profile';
  isPrimary?: boolean;
  skillsCount: number;
}

export type RecommendationMode = 'PERSONALIZED' | 'POPULAR_FALLBACK';

export interface RecommendedJobItem extends JobItem {
  matchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  matchReasons: string[];
  applicantCount: number;
  isApplied: boolean;
  recommendationMode: RecommendationMode;
}

export interface RecommendedJobsResponse {
  meta: {
    current: number;
    pageSize: number;
    pages: number;
    total: number;
    recommendationMode: RecommendationMode;
    isRecommendationEnabled: boolean;
    hasProfileData: boolean;
    hasCv: boolean;
    hasSubscriber: boolean;
    activeSource: string;
    activeSourceLabel: string;
    extractedSkills: string[];
    preferredLocation: string | null;
    expectedSalaryVndMonthly: number | null;
    cvSources: RecommendedCvSource[];
  };
  result: RecommendedJobItem[];
}

export interface SearchJobsParams {
  query?: string;
  location?: string;
  level?: string;
  skills?: string[];
  minSalary?: number;
  maxSalary?: number;
  negotiable?: boolean;
  isHot?: boolean;
  isFeatured?: boolean;
  isUrgent?: boolean;
  companyId?: string;
  sort?: 'relevance' | 'newest' | 'salary_desc' | 'salary_asc';
  page?: number;
  limit?: number;
}

export interface MapClusterItem {
  clusterKey: string;
  lat: number;
  lon: number;
  jobCount: number;
  distanceKm: number | null;
  roadDistanceKm: number | null;
  durationMinutes: number | null;
  travelMode?: MapTravelMode;
  routingProvider?: MapRoutingProvider;
  companyName: string | null;
  companyLogo: string | null;
  sampleJobId: string | null;
  sampleJobName: string | null;
  sampleSalary: number | null;
  sampleWorkingModel: string | null;
}

export interface SearchJobsResponse {
  meta: {
    current: number;
    pageSize: number;
    pages: number;
    total: number;
    routing?: MapRoutingMeta;
    mapClusters?: MapClusterItem[];
  };
  result: JobItem[];
}

export async function searchJobsApi(
  params: SearchJobsParams,
  accessToken?: string | null,
): Promise<SearchJobsResponse> {
  const queryParams = new URLSearchParams();

  if (params.query) queryParams.append('query', params.query.trim());
  if (params.location && params.location !== 'Tất cả địa điểm') {
    queryParams.append('location', params.location.trim());
  }
  if (params.level && params.level !== 'Tất cả cấp bậc') {
    queryParams.append('level', params.level.trim());
  }
  if (params.skills && params.skills.length > 0) {
    queryParams.append('skills', params.skills.join(','));
  }
  if (params.minSalary !== undefined) {
    queryParams.append('minSalary', params.minSalary.toString());
  }
  if (params.maxSalary !== undefined) {
    queryParams.append('maxSalary', params.maxSalary.toString());
  }
  if (params.negotiable !== undefined) {
    queryParams.append('negotiable', params.negotiable ? 'true' : 'false');
  }
  if (params.isHot !== undefined) {
    queryParams.append('isHot', params.isHot ? 'true' : 'false');
  }
  if (params.isFeatured !== undefined) {
    queryParams.append('isFeatured', params.isFeatured ? 'true' : 'false');
  }
  if (params.isUrgent !== undefined) {
    queryParams.append('isUrgent', params.isUrgent ? 'true' : 'false');
  }
  if (params.companyId) {
    queryParams.append('companyId', params.companyId);
  }
  if (params.sort) {
    queryParams.append('sort', params.sort);
  }
  if (params.page) {
    queryParams.append('page', params.page.toString());
  }
  if (params.limit) {
    queryParams.append('limit', params.limit.toString());
  }

  const res = await apiRequest<SearchJobsResponse>(
    `/jobs/search-es?${queryParams.toString()}`,
    {
      accessToken,
    },
  );

  return (
    res || {
      meta: { current: 1, pageSize: 10, pages: 1, total: 0 },
      result: [],
    }
  );
}

export async function getJobDetailApi(
  id: string,
  accessToken?: string | null,
): Promise<JobItem> {
  return await apiRequest<JobItem>(`/jobs/${id}`, { accessToken });
}

export async function getRelatedJobsApi(
  id: string,
  limit = 6,
  accessToken?: string | null,
): Promise<JobItem[]> {
  const res = await apiRequest<JobItem[]>(`/jobs/${id}/related?limit=${limit}`, {
    accessToken,
  });
  return Array.isArray(res) ? res : [];
}

export async function getRecommendedJobsApi(
  params: {
    page?: number;
    limit?: number;
    cvSource?: string;
    minScore?: number;
    location?: string;
    workingModel?: string;
    level?: string;
    excludeApplied?: boolean;
  } = {},
  accessToken?: string | null,
): Promise<RecommendedJobsResponse> {
  const queryParams = new URLSearchParams();
  if (params.page) queryParams.append('page', String(params.page));
  if (params.limit) queryParams.append('limit', String(params.limit));
  if (params.cvSource) queryParams.append('cvSource', params.cvSource);
  if (params.minScore !== undefined && params.minScore > 0) {
    queryParams.append('minScore', String(params.minScore));
  }
  if (params.location && params.location !== 'Tất cả địa điểm') {
    queryParams.append('location', params.location);
  }
  if (params.workingModel && params.workingModel !== 'Tất cả hình thức') {
    queryParams.append('workingModel', params.workingModel);
  }
  if (params.level && params.level !== 'Tất cả cấp bậc') {
    queryParams.append('level', params.level);
  }
  if (params.excludeApplied !== undefined) {
    queryParams.append('excludeApplied', String(params.excludeApplied));
  }

  const qs = queryParams.toString();
  const res = await apiRequest<RecommendedJobsResponse>(
    `/jobs/recommended${qs ? `?${qs}` : ''}`,
    { accessToken },
  );

  return (
    res || {
      meta: {
        current: 1,
        pageSize: params.limit || 12,
        pages: 1,
        total: 0,
        recommendationMode: 'POPULAR_FALLBACK',
        isRecommendationEnabled: true,
        hasProfileData: false,
        hasCv: false,
        hasSubscriber: false,
        activeSource: 'auto',
        activeSourceLabel: 'Tổng hợp CV chính & hồ sơ',
        extractedSkills: [],
        preferredLocation: null,
        expectedSalaryVndMonthly: null,
        cvSources: [],
      },
      result: [],
    }
  );
}

export async function getSearchSuggestionsApi(
  query: string,
  limit = 8,
): Promise<string[]> {
  if (!query || query.trim().length < 2) return [];
  const res = await apiRequest<string[]>(
    `/jobs/search-suggestions?query=${encodeURIComponent(query.trim())}&limit=${limit}`,
  );
  return Array.isArray(res) ? res : [];
}

export async function applyJobApi(
  data: {
    cvId: string;
    jobId: string;
    companyId: string;
    coverLetter?: string;
  },
  accessToken: string,
): Promise<{ _id: string; status: string; message?: string }> {
  return await apiRequest<{ _id: string; status: string; message?: string }>(
    '/applications',
    {
      method: 'POST',
      body: data,
      accessToken,
    },
  );
}

// Utility functions
export function formatSalary(
  salary: number | string | null | undefined,
): string {
  if (
    salary === null ||
    salary === undefined ||
    salary === '' ||
    salary === 0 ||
    salary === '0'
  ) {
    return 'Thỏa thuận';
  }
  const num = typeof salary === 'string' ? parseFloat(salary) : salary;
  if (isNaN(num) || num <= 0) return 'Thỏa thuận';
  if (num >= 1000000) {
    const millions = (num / 1000000).toLocaleString('vi-VN', {
      maximumFractionDigits: 1,
    });
    return `Tới ${millions} triệu`;
  }
  return `${num.toLocaleString('vi-VN')} đ`;
}

const LEVEL_LABELS: Record<string, string> = {
  INTERN: 'Thực tập sinh',
  FRESHER: 'Fresher',
  JUNIOR: 'Junior',
  MIDDLE: 'Middle',
  SENIOR: 'Senior',
  LEAD: 'Trưởng nhóm',
  MANAGER: 'Quản lý',
  DIRECTOR: 'Giám đốc',
};

export function formatJobLevel(level?: string): string {
  if (!level) return '';
  const trimmed = level.trim();
  return LEVEL_LABELS[trimmed.toUpperCase()] ?? trimmed;
}

export function getCompanyInitial(name?: string): string {
  if (!name) return 'TP';
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function formatLocation(loc?: string): string {
  if (!loc) return 'Toàn quốc';
  const parts = loc.split(',');
  const lastPart = parts[parts.length - 1].trim();
  if (lastPart.toLowerCase().includes('hà nội')) return 'Hà Nội';
  if (
    lastPart.toLowerCase().includes('hồ chí minh') ||
    lastPart.toLowerCase().includes('hcm')
  )
    return 'Hồ Chí Minh';
  if (lastPart.toLowerCase().includes('đà nẵng')) return 'Đà Nẵng';
  if (lastPart.toLowerCase().includes('cần thơ')) return 'Cần Thơ';
  if (lastPart.toLowerCase().includes('hải phòng')) return 'Hải Phòng';
  if (lastPart.toLowerCase().includes('bình dương')) return 'Bình Dương';
  return parts.length > 1 ? lastPart : loc;
}

export function formatDaysRemaining(endDate?: string | Date): string {
  if (!endDate) return 'Đang tuyển';
  const end = new Date(endDate).getTime();
  const now = Date.now();
  const diffDays = Math.ceil((end - now) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'Hết hạn';
  if (diffDays === 1) return 'Còn 1 ngày';
  return `Còn ${diffDays} ngày`;
}

export function formatRelativeTime(date?: string | Date): string {
  if (!date) return '';
  const created = new Date(date).getTime();
  const now = Date.now();
  const diffHours = Math.floor((now - created) / (1000 * 60 * 60));
  if (diffHours < 1) return 'Vừa đăng';
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Hôm qua';
  if (diffDays < 30) return `${diffDays} ngày trước`;
  return `${Math.floor(diffDays / 30)} tháng trước`;
}

// ----------------------------------------------------
// Saved Jobs APIs (PostgreSQL + JWT authenticated)
// ----------------------------------------------------

export async function toggleSaveJobApi(
  jobId: string,
  accessToken: string,
): Promise<{ isSaved: boolean; message: string; jobId: string }> {
  return apiRequest<{ isSaved: boolean; message: string; jobId: string }>(
    '/saved-jobs/toggle',
    {
      method: 'POST',
      body: { jobId },
      accessToken,
    },
  );
}

export async function getMySavedJobsApi(
  accessToken: string,
  params: { current?: number; pageSize?: number } = {},
): Promise<SearchJobsResponse> {
  const queryParams = new URLSearchParams();
  if (params.current) queryParams.set('current', String(params.current));
  if (params.pageSize) queryParams.set('pageSize', String(params.pageSize));

  const queryString = queryParams.toString();
  const url = queryString ? `/saved-jobs?${queryString}` : '/saved-jobs';

  return apiRequest<SearchJobsResponse>(url, { accessToken });
}

export async function getMySavedJobIdsApi(
  accessToken: string,
): Promise<string[]> {
  return apiRequest<string[]>('/saved-jobs/ids', { accessToken });
}

export async function removeSavedJobApi(
  jobId: string,
  accessToken: string,
): Promise<{ isSaved: boolean; message: string; jobId: string }> {
  return apiRequest<{ isSaved: boolean; message: string; jobId: string }>(
    `/saved-jobs/${jobId}`,
    {
      method: 'DELETE',
      accessToken,
    },
  );
}

export interface JobApplicantCountStatus {
  isUnlocked: boolean;
  applicantCount: number | null;
  weeklyQuotaUsed: number;
  weeklyQuotaRemaining: number;
  weeklyQuotaMax: number;
  nextResetDate: string;
  isPremium: boolean;
  isAdminOrHr?: boolean;
}

export async function getJobApplicantCountStatusApi(
  jobId: string,
  accessToken?: string | null,
): Promise<JobApplicantCountStatus> {
  return apiRequest<JobApplicantCountStatus>(
    `/jobs/${jobId}/applicant-count-status`,
    {
      accessToken: accessToken || undefined,
    },
  );
}

export async function unlockJobApplicantCountApi(
  jobId: string,
  accessToken: string,
): Promise<JobApplicantCountStatus> {
  return apiRequest<JobApplicantCountStatus>(
    `/jobs/${jobId}/unlock-applicant-count`,
    {
      method: 'POST',
      accessToken,
    },
  );
}

export interface TopHiringCompany {
  _id: string;
  name: string;
  logo?: string | null;
  address?: string | null;
  scale?: string | null;
  taxCode?: string | null;
  isPremium?: boolean;
  openJobs: number;
}

export async function getTopHiringCompaniesApi(
  limit: number = 10,
): Promise<TopHiringCompany[]> {
  return apiRequest<TopHiringCompany[]>(`/companies/top-hiring?limit=${limit}`);
}

export interface CompanyJobMini {
  _id: string;
  name: string;
  salary?: number | null;
  level?: string | null;
  location?: string | null;
  workingModel?: string | null;
  createdAt?: string;
}

export interface CompanyListItem {
  _id: string;
  name: string;
  description?: string | null;
  address?: string | null;
  lat?: number | null;
  lon?: number | null;
  website?: string | null;
  logo?: string | null;
  scale?: string | null;
  taxCode?: string | null;
  isPremium?: boolean;
  premiumExpiresAt?: string | null;
  usersFollow?: string[];
  isFollowed?: boolean;
  jobCount?: number;
  topJobs?: CompanyJobMini[];
  createdAt?: string;
}

export interface CompanyDetail extends CompanyListItem {
  updatedAt?: string;
  hrs?: any[];
  hr?: any;
}

export interface CompanyListResponse {
  meta: {
    current: number;
    pageSize: number;
    pages: number;
    total: number;
  };
  result: CompanyListItem[];
}

export async function getCompaniesDirectoryApi(params: {
  current?: number;
  pageSize?: number;
  search?: string;
  scale?: string;
  userId?: string;
  accessToken?: string;
}): Promise<CompanyListResponse> {
  const query = new URLSearchParams();
  if (params.current) query.set('current', String(params.current));
  if (params.pageSize) query.set('pageSize', String(params.pageSize));
  if (params.search?.trim()) query.set('search', params.search.trim());
  if (params.scale?.trim()) query.set('scale', params.scale.trim());
  if (params.userId) query.set('userId', params.userId);

  return apiRequest<CompanyListResponse>(`/companies?${query.toString()}`, {
    accessToken: params.accessToken,
  });
}

export async function getCompanyDetailApi(
  companyId: string,
  accessToken?: string,
): Promise<CompanyDetail> {
  return apiRequest<CompanyDetail>(`/companies/${companyId}`, {
    accessToken,
  });
}

export async function getCompanyJobsApi(params: {
  companyId: string;
  current?: number;
  pageSize?: number;
  name?: string;
  location?: string;
  level?: string;
  accessToken?: string;
}): Promise<SearchJobsResponse> {
  const query = new URLSearchParams();
  query.set('companyId', params.companyId);
  if (params.current) query.set('current', String(params.current));
  if (params.pageSize) query.set('pageSize', String(params.pageSize));
  if (params.name?.trim()) query.set('name', params.name.trim());
  if (params.location?.trim()) query.set('location', params.location.trim());
  if (params.level?.trim()) query.set('level', params.level.trim());

  return apiRequest<SearchJobsResponse>(`/jobs?${query.toString()}`, {
    accessToken: params.accessToken,
  });
}

export async function followCompanyApi(companyId: string, accessToken: string): Promise<any> {
  return apiRequest('/companies/follow', {
    method: 'POST',
    body: { companyId },
    accessToken,
  });
}

export async function unfollowCompanyApi(companyId: string, accessToken: string): Promise<any> {
  return apiRequest('/companies/unfollow', {
    method: 'POST',
    body: { companyId },
    accessToken,
  });
}

export interface SearchJobsByLocationParams {
  lat: number;
  lon: number;
  radius?: number;
  query?: string;
  level?: string;
  workingModel?: string;
  minSalary?: number;
  maxSalary?: number;
  negotiable?: boolean;
  mode?: MapTravelMode;
  clusterLat?: number;
  clusterLon?: number;
  includeClusters?: boolean;
  page?: number;
  limit?: number;
}

export async function searchJobsByLocationApi(
  params: SearchJobsByLocationParams,
  accessToken?: string | null,
): Promise<SearchJobsResponse> {
  const query = new URLSearchParams();
  query.set('lat', String(params.lat));
  query.set('lon', String(params.lon));
  if (params.radius) query.set('radius', String(params.radius));
  if (params.query?.trim()) query.set('query', params.query.trim());
  if (params.level && params.level !== 'Tất cả cấp bậc') query.set('level', params.level);
  if (params.workingModel && params.workingModel !== 'Tất cả hình thức') {
    query.set('workingModel', params.workingModel);
  }
  if (params.minSalary !== undefined) query.set('minSalary', String(params.minSalary));
  if (params.maxSalary !== undefined) query.set('maxSalary', String(params.maxSalary));
  if (params.negotiable !== undefined) {
    query.set('negotiable', params.negotiable ? 'true' : 'false');
  }
  if (params.mode) query.set('mode', params.mode);
  if (params.clusterLat !== undefined) query.set('clusterLat', String(params.clusterLat));
  if (params.clusterLon !== undefined) query.set('clusterLon', String(params.clusterLon));
  if (params.includeClusters !== undefined) {
    query.set('includeClusters', params.includeClusters ? 'true' : 'false');
  }
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));

  return apiRequest<SearchJobsResponse>(`/jobs/map-search?${query.toString()}`, {
    accessToken,
  });
}

export async function getMapRouteApi(
  params: {
    originLat: number;
    originLon: number;
    destLat: number;
    destLon: number;
    mode?: MapTravelMode;
  },
  accessToken?: string | null,
  signal?: AbortSignal,
): Promise<MapRouteResponse> {
  const query = new URLSearchParams({
    originLat: String(params.originLat),
    originLon: String(params.originLon),
    destLat: String(params.destLat),
    destLon: String(params.destLon),
    mode: params.mode || 'car',
  });

  return apiRequest<MapRouteResponse>(`/jobs/map-route?${query.toString()}`, {
    accessToken,
    signal,
  });
}

export interface CompanyTrustFeedbackPublic {
  userId: string;
  userName: string;
  rating: number;
  comment?: string;
  updatedAt: string;
}

export interface CompanyTrustRatingSummary {
  companyId: string;
  companyName: string;
  avgRating: number;
  totalVotes: number;
  lowRatingCount: number;
  breakdown: Record<'1' | '2' | '3' | '4' | '5', number>;
  myRating: {
    rating: number;
    comment: string;
    updatedAt: string;
  } | null;
  recentFeedbacks: CompanyTrustFeedbackPublic[];
}

export async function getCompanyTrustRatingApi(
  companyId: string,
  accessToken?: string,
): Promise<CompanyTrustRatingSummary> {
  return apiRequest<CompanyTrustRatingSummary>(`/companies/${companyId}/trust-rating`, {
    accessToken: accessToken || undefined,
  });
}

export async function submitCompanyTrustRatingApi(
  companyId: string,
  payload: { rating: number; comment?: string },
  accessToken: string,
): Promise<CompanyTrustRatingSummary> {
  return apiRequest<CompanyTrustRatingSummary>(`/companies/${companyId}/trust-rating`, {
    method: 'POST',
    body: payload,
    accessToken,
  });
}

export type JobReportReasonType =
  | 'SCAM_FEE'
  | 'FAKE_COMPANY'
  | 'WRONG_SALARY_OR_DESC'
  | 'OFF_PLATFORM_SOLICITATION'
  | 'INAPPROPRIATE_CONTENT'
  | 'OTHER';

export async function reportJobApi(
  jobId: string,
  payload: { reason: JobReportReasonType; note?: string },
  accessToken: string,
): Promise<{ jobId: string; reportCount: number; message: string }> {
  return apiRequest(`/jobs/${jobId}/report`, {
    method: 'POST',
    body: payload,
    accessToken,
  });
}

