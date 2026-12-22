export interface FeaturedCityOption {
  name: string;
  aliases?: string[];
  featured?: boolean;
}

export const FEATURED_CITIES: FeaturedCityOption[] = [
  { name: 'Hà Nội', aliases: ['ha noi', 'hn'], featured: true },
  { name: 'Hồ Chí Minh', aliases: ['ho chi minh', 'hcm', 'tphcm', 'sai gon'], featured: true },
  { name: 'Đà Nẵng', aliases: ['da nang'], featured: true },
  { name: 'Hải Phòng', aliases: ['hai phong'], featured: true },
  { name: 'Cần Thơ', aliases: ['can tho'], featured: true },
  { name: 'Bình Dương', aliases: ['binh duong'], featured: true },
  { name: 'Đồng Nai', aliases: ['dong nai', 'bien hoa'] },
  { name: 'Bắc Ninh', aliases: ['bac ninh'] },
  { name: 'Hưng Yên', aliases: ['hung yen'] },
  { name: 'Quảng Ninh', aliases: ['quang ninh', 'ha long'] },
  { name: 'Bà Rịa - Vũng Tàu', aliases: ['vung tau', 'ba ria'] },
  { name: 'Khánh Hòa', aliases: ['khanh hoa', 'nha trang'] },
  { name: 'Thừa Thiên Huế', aliases: ['hue', 'thua thien hue'] },
  { name: 'Thái Nguyên', aliases: ['thai nguyen'] },
  { name: 'Long An', aliases: ['long an'] },
  { name: 'Nghệ An', aliases: ['nghe an', 'vinh'] },
  { name: 'Lâm Đồng', aliases: ['lam dong', 'da lat'] },
];

export const JOB_LEVEL_OPTIONS = [
  { id: 'Intern', label: 'Intern', desc: 'Thực tập sinh' },
  { id: 'Fresher', label: 'Fresher', desc: 'Dưới 1 năm kinh nghiệm' },
  { id: 'Junior', label: 'Junior', desc: '1 - 2 năm kinh nghiệm' },
  { id: 'Middle', label: 'Middle', desc: '2 - 4 năm kinh nghiệm' },
  { id: 'Senior', label: 'Senior', desc: '5+ năm kinh nghiệm' },
  { id: 'Lead', label: 'Lead / Trưởng nhóm', desc: 'Quản lý nhóm kỹ thuật' },
  { id: 'Manager', label: 'Manager / Trưởng phòng', desc: 'Quản lý bộ phận' },
  { id: 'Director', label: 'Director / Giám đốc', desc: 'Cấp quản lý cấp cao' },
];

export interface SalaryPresetOption {
  id: string;
  label: string;
  desc: string;
  min?: number;
  max?: number;
  negotiable?: boolean;
}

export const SALARY_PRESETS: SalaryPresetOption[] = [
  { id: '', label: 'Tất cả mức lương', desc: 'Không giới hạn khoảng lương' },
  { id: '0-10000000', label: 'Dưới 10 triệu', desc: '< 10 triệu VNĐ', min: 0, max: 10000000 },
  {
    id: '10000000-15000000',
    label: '10 - 15 triệu',
    desc: '10M - 15M VNĐ',
    min: 10000000,
    max: 15000000,
  },
  {
    id: '15000000-20000000',
    label: '15 - 20 triệu',
    desc: '15M - 20M VNĐ',
    min: 15000000,
    max: 20000000,
  },
  {
    id: '20000000-25000000',
    label: '20 - 25 triệu',
    desc: '20M - 25M VNĐ',
    min: 20000000,
    max: 25000000,
  },
  {
    id: '25000000-30000000',
    label: '25 - 30 triệu',
    desc: '25M - 30M VNĐ',
    min: 25000000,
    max: 30000000,
  },
  {
    id: '30000000-50000000',
    label: '30 - 50 triệu',
    desc: '30M - 50M VNĐ',
    min: 30000000,
    max: 50000000,
  },
  {
    id: '50000000-999999999',
    label: 'Trên 50 triệu',
    desc: '> 50 triệu VNĐ',
    min: 50000000,
    max: 999999999,
  },
  {
    id: 'negotiable',
    label: 'Thỏa thuận',
    desc: 'Lương thương lượng khi phỏng vấn',
    negotiable: true,
  },
];

export const WORKING_MODEL_OPTIONS = [
  { id: '', label: 'Tất cả' },
  { id: 'Onsite', label: 'Onsite' },
  { id: 'Hybrid', label: 'Hybrid' },
  { id: 'Remote', label: 'Remote' },
];

export function normalizeFilterText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function parseSalaryPresetValue(presetId: string): {
  minSalary?: number;
  maxSalary?: number;
  negotiable?: boolean;
} {
  if (!presetId) return {};
  if (presetId === 'negotiable') return { negotiable: true };

  const [minStr, maxStr] = presetId.split('-');
  const minSalary = Number(minStr);
  const maxSalary = Number(maxStr);
  return {
    ...(Number.isFinite(minSalary) ? { minSalary } : {}),
    ...(Number.isFinite(maxSalary) ? { maxSalary } : {}),
  };
}

export function formatShortSalaryLabel(salary: number | string | null | undefined): string {
  if (salary === null || salary === undefined || salary === '' || salary === 0 || salary === '0') {
    return 'Thỏa thuận';
  }
  const num = typeof salary === 'string' ? parseFloat(salary) : salary;
  if (!Number.isFinite(num) || num <= 0) return 'Thỏa thuận';
  if (num >= 1000000) {
    const millions = Math.round((num / 1000000) * 10) / 10;
    return `${millions}tr`;
  }
  if (num >= 1000) {
    return `${Math.round(num / 1000)}k`;
  }
  return `${num}đ`;
}

export function buildGoogleMapsDirectionsUrl(
  destLat: number,
  destLon: number,
  origin?: { lat: number; lon: number } | null,
): string {
  const params = new URLSearchParams({
    api: '1',
    destination: `${destLat},${destLon}`,
    travelmode: 'driving',
  });
  if (
    origin &&
    Number.isFinite(origin.lat) &&
    Number.isFinite(origin.lon)
  ) {
    params.set('origin', `${origin.lat},${origin.lon}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export interface JobLocationCluster<T> {
  key: string;
  lat: number;
  lon: number;
  distanceKm: number | null;
  roadDistanceKm: number | null;
  durationMinutes: number | null;
  jobs: T[];
}

export function formatJobDistanceMeta(job: {
  roadDistanceKm?: number | null;
  durationMinutes?: number | null;
  distanceKm?: number | null;
}): {
  pinLabel: string;
  badgeLabel: string;
  etaLabel: string | null;
  isStraightLine: boolean;
} {
  if (job.roadDistanceKm != null && Number.isFinite(job.roadDistanceKm)) {
    const etaLabel =
      job.durationMinutes != null && Number.isFinite(job.durationMinutes)
        ? `~${job.durationMinutes} phút`
        : null;
    return {
      pinLabel: `${job.roadDistanceKm} km`,
      badgeLabel: etaLabel ? `${job.roadDistanceKm} km · ${etaLabel}` : `${job.roadDistanceKm} km`,
      etaLabel,
      isStraightLine: false,
    };
  }

  if (job.distanceKm != null && Number.isFinite(job.distanceKm)) {
    return {
      pinLabel: `${job.distanceKm} km`,
      badgeLabel: `${job.distanceKm} km (chim bay)`,
      etaLabel: null,
      isStraightLine: true,
    };
  }

  return {
    pinLabel: 'Gần bạn',
    badgeLabel: 'Gần bạn',
    etaLabel: null,
    isStraightLine: true,
  };
}

export function clusterJobsByLocation<
  T extends {
    lat?: number | null;
    lon?: number | null;
    distanceKm?: number | null;
    roadDistanceKm?: number | null;
    durationMinutes?: number | null;
  },
>(jobs: T[]): JobLocationCluster<T>[] {
  const map = new Map<string, JobLocationCluster<T>>();

  for (const job of jobs) {
    if (job.lat == null || job.lon == null || !Number.isFinite(job.lat) || !Number.isFinite(job.lon)) {
      continue;
    }

    const key = `${job.lat.toFixed(4)},${job.lon.toFixed(4)}`;
    const existing = map.get(key);
    if (existing) {
      existing.jobs.push(job);
      if (
        job.distanceKm != null &&
        (existing.distanceKm == null || job.distanceKm < existing.distanceKm)
      ) {
        existing.distanceKm = job.distanceKm;
      }
      if (
        job.roadDistanceKm != null &&
        (existing.roadDistanceKm == null || job.roadDistanceKm < existing.roadDistanceKm)
      ) {
        existing.roadDistanceKm = job.roadDistanceKm;
        existing.durationMinutes = job.durationMinutes ?? existing.durationMinutes;
      }
    } else {
      map.set(key, {
        key,
        lat: job.lat,
        lon: job.lon,
        distanceKm: job.distanceKm ?? null,
        roadDistanceKm: job.roadDistanceKm ?? null,
        durationMinutes: job.durationMinutes ?? null,
        jobs: [job],
      });
    }
  }

  return Array.from(map.values());
}

export interface ZoomClusterInput {
  clusterKey: string;
  lat: number;
  lon: number;
  jobCount: number;
  distanceKm: number | null;
  roadDistanceKm: number | null;
  durationMinutes: number | null;
  companyName?: string | null;
  companyLogo?: string | null;
  sampleJobId?: string | null;
  sampleJobName?: string | null;
  sampleSalary?: number | null;
  sampleWorkingModel?: string | null;
}

export interface MapDisplayNode<T extends ZoomClusterInput = ZoomClusterInput> {
  id: string;
  lat: number;
  lon: number;
  totalJobs: number;
  clusters: T[];
  isMultiLocation: boolean;
  distanceKm: number | null;
  roadDistanceKm: number | null;
  durationMinutes: number | null;
}

export function projectLatLonToWorldPx(
  lat: number,
  lon: number,
  zoom: number,
): { x: number; y: number } {
  const scale = 256 * 2 ** zoom;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const radLat = (clampedLat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * scale;
  const y =
    (0.5 -
      Math.log((1 + Math.sin(radLat)) / (1 - Math.sin(radLat))) /
        (4 * Math.PI)) *
    scale;
  return { x, y };
}

export function getClusterRadiusPxForZoom(zoom: number): number {
  if (zoom <= 10) return 82;
  if (zoom <= 11) return 70;
  if (zoom <= 12) return 58;
  if (zoom <= 13) return 46;
  if (zoom <= 14) return 34;
  if (zoom <= 15) return 22;
  return 0;
}

export function clusterPinsForZoom<T extends ZoomClusterInput>(
  clusters: T[],
  zoom: number,
): MapDisplayNode<T>[] {
  if (!clusters || clusters.length === 0) return [];

  const valid = clusters
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon))
    .slice()
    .sort((a, b) => b.jobCount - a.jobCount);

  const radiusPx = getClusterRadiusPxForZoom(zoom);

  if (radiusPx <= 0) {
    return valid.map((c) => ({
      id: c.clusterKey,
      lat: c.lat,
      lon: c.lon,
      totalJobs: c.jobCount,
      clusters: [c],
      isMultiLocation: false,
      distanceKm: c.distanceKm,
      roadDistanceKm: c.roadDistanceKm,
      durationMinutes: c.durationMinutes,
    }));
  }

  const radiusSq = radiusPx * radiusPx;
  const projected = valid.map((item) => ({
    item,
    pt: projectLatLonToWorldPx(item.lat, item.lon, zoom),
  }));

  const groups: Array<{
    sumX: number;
    sumY: number;
    weight: number;
    latSum: number;
    lonSum: number;
    clusters: T[];
    totalJobs: number;
    distanceKm: number | null;
    roadDistanceKm: number | null;
    durationMinutes: number | null;
  }> = [];

  for (const { item, pt } of projected) {
    let bestGroup: (typeof groups)[number] | null = null;
    let bestDistSq = radiusSq;

    for (const group of groups) {
      const cx = group.sumX / group.clusters.length;
      const cy = group.sumY / group.clusters.length;
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      const distSq = dx * dx + dy * dy;
      if (distSq <= bestDistSq) {
        bestDistSq = distSq;
        bestGroup = group;
      }
    }

    const weight = Math.max(1, item.jobCount);
    if (bestGroup) {
      bestGroup.clusters.push(item);
      bestGroup.sumX += pt.x;
      bestGroup.sumY += pt.y;
      bestGroup.latSum += item.lat * weight;
      bestGroup.lonSum += item.lon * weight;
      bestGroup.weight += weight;
      bestGroup.totalJobs += item.jobCount;
      if (
        item.distanceKm != null &&
        (bestGroup.distanceKm == null || item.distanceKm < bestGroup.distanceKm)
      ) {
        bestGroup.distanceKm = item.distanceKm;
      }
      if (
        item.roadDistanceKm != null &&
        (bestGroup.roadDistanceKm == null ||
          item.roadDistanceKm < bestGroup.roadDistanceKm)
      ) {
        bestGroup.roadDistanceKm = item.roadDistanceKm;
        bestGroup.durationMinutes =
          item.durationMinutes ?? bestGroup.durationMinutes;
      }
    } else {
      groups.push({
        sumX: pt.x,
        sumY: pt.y,
        weight,
        latSum: item.lat * weight,
        lonSum: item.lon * weight,
        clusters: [item],
        totalJobs: item.jobCount,
        distanceKm: item.distanceKm,
        roadDistanceKm: item.roadDistanceKm,
        durationMinutes: item.durationMinutes,
      });
    }
  }

  return groups.map((group) => {
    const sortedKeys = group.clusters.map((c) => c.clusterKey).sort();
    const isMultiLocation = group.clusters.length > 1;
    const single = group.clusters[0];
    return {
      id: isMultiLocation ? `area:${sortedKeys.join('|')}` : single.clusterKey,
      lat: isMultiLocation ? group.latSum / group.weight : single.lat,
      lon: isMultiLocation ? group.lonSum / group.weight : single.lon,
      totalJobs: group.totalJobs,
      clusters: group.clusters,
      isMultiLocation,
      distanceKm: group.distanceKm,
      roadDistanceKm: group.roadDistanceKm,
      durationMinutes: group.durationMinutes,
    };
  });
}
