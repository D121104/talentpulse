import type { AdminPaginatedResponse, AdminPaginationMeta } from './adminApi';

export function extractPaginatedList<T>(
  payload: AdminPaginatedResponse<T> | T[] | null | undefined,
  fallbackCurrent = 1,
  fallbackPageSize = 15,
): { result: T[]; meta: AdminPaginationMeta } {
  if (Array.isArray(payload)) {
    return {
      result: payload,
      meta: {
        current: fallbackCurrent,
        pageSize: payload.length || fallbackPageSize,
        pages: 1,
        total: payload.length,
      },
    };
  }

  const rawResult = (payload as AdminPaginatedResponse<T> | null | undefined)?.result;
  const result = Array.isArray(rawResult) ? rawResult : [];
  const rawMeta: Partial<AdminPaginationMeta> =
    (payload as AdminPaginatedResponse<T> | null | undefined)?.meta || {};
  const total = Number(rawMeta.total ?? result.length) || 0;
  const pageSize = Number(rawMeta.pageSize ?? fallbackPageSize) || fallbackPageSize;
  const current = Number(rawMeta.current ?? fallbackCurrent) || 1;
  const pages = Number(rawMeta.pages ?? Math.max(1, Math.ceil(total / Math.max(1, pageSize)))) || 1;

  return {
    result,
    meta: { current, pageSize, pages, total },
  };
}
