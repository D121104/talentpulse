import { useEffect, useState } from 'react';
import { apiRequest } from './api';

export type LandingCategoryKey =
  | 'it'
  | 'marketing'
  | 'finance'
  | 'design'
  | 'sales'
  | 'hr'
  | 'healthcare'
  | 'engineering';

export interface LandingPartnerCompany {
  _id: string;
  name: string;
  logo: string | null;
  isPremium: boolean;
  openJobs: number;
}

export interface LandingStats {
  activeJobs: number;
  activeCompanies: number;
  candidates: number;
  categoryCounts: Record<LandingCategoryKey, number>;
  partners: LandingPartnerCompany[];
}

const CACHE_TTL_MS = 30_000;
let cachedStats: LandingStats | null = null;
let cachedAt = 0;
let inflightPromise: Promise<LandingStats | null> | null = null;

export async function fetchLandingStats(force = false): Promise<LandingStats | null> {
  const now = Date.now();
  if (!force && cachedStats && now - cachedAt < CACHE_TTL_MS) {
    return cachedStats;
  }

  if (!inflightPromise) {
    inflightPromise = apiRequest<LandingStats>('/jobs/landing-stats')
      .then((res) => {
        if (res && typeof res.activeJobs === 'number') {
          cachedStats = res;
          cachedAt = Date.now();
          return res;
        }
        return cachedStats;
      })
      .catch(() => cachedStats)
      .finally(() => {
        inflightPromise = null;
      });
  }

  return inflightPromise;
}

export function useLandingStats(): {
  stats: LandingStats | null;
  loading: boolean;
} {
  const [stats, setStats] = useState<LandingStats | null>(() => cachedStats);
  const [loading, setLoading] = useState<boolean>(() => cachedStats === null);

  useEffect(() => {
    let active = true;
    void fetchLandingStats().then((data) => {
      if (!active) return;
      if (data) {
        setStats(data);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  return { stats, loading };
}

export function useCountUp(target: number | null, durationMs = 700): number | null {
  const [displayValue, setDisplayValue] = useState<number | null>(() =>
    target === null ? null : target,
  );

  useEffect(() => {
    if (target === null) {
      setDisplayValue(null);
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || target <= 0) {
      setDisplayValue(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(target * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    setDisplayValue(0);
    rafId = requestAnimationFrame(tick);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [target, durationMs]);

  return displayValue;
}
