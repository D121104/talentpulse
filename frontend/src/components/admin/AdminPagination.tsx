import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { AdminPaginationMeta } from '../../lib/adminApi';

interface AdminPaginationProps {
  meta: AdminPaginationMeta;
  itemLabel?: string;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}

export const AdminPagination: React.FC<AdminPaginationProps> = ({
  meta,
  itemLabel = 'bản ghi',
  onPageChange,
  disabled = false,
}) => {
  const { current, pageSize, pages, total } = meta;

  if (total === 0) return null;

  const safePages = Math.max(1, pages || Math.ceil(total / Math.max(1, pageSize)));
  const start = (current - 1) * pageSize + 1;
  const end = Math.min(total, current * pageSize);

  const visiblePages: number[] = [];
  const half = 2;
  const from = Math.max(1, current - half);
  const to = Math.min(safePages, from + 4);
  const adjustedFrom = Math.max(1, to - 4);
  for (let p = adjustedFrom; p <= to; p++) {
    visiblePages.push(p);
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/40 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/40">
      <p className="text-slate-500 dark:text-slate-400">
        Hiển thị <strong className="text-slate-800 dark:text-slate-200">{start}</strong>–
        <strong className="text-slate-800 dark:text-slate-200">{end}</strong> trên tổng{' '}
        <strong className="text-slate-800 dark:text-slate-200">{total}</strong> {itemLabel}
      </p>

      {safePages > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={disabled || current <= 1}
            onClick={() => onPageChange(current - 1)}
            aria-label="Trang trước"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          {adjustedFrom > 1 && (
            <>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPageChange(1)}
                className="h-8 min-w-8 rounded-lg border border-slate-200 bg-white px-2 font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
              >
                1
              </button>
              {adjustedFrom > 2 && <span className="px-1 text-slate-400">...</span>}
            </>
          )}

          {visiblePages.map((p) => (
            <button
              key={p}
              type="button"
              disabled={disabled}
              onClick={() => onPageChange(p)}
              className={`h-8 min-w-8 rounded-lg px-2 font-bold transition cursor-pointer ${
                p === current
                  ? 'bg-primary text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {p}
            </button>
          ))}

          {to < safePages && (
            <>
              {to < safePages - 1 && <span className="px-1 text-slate-400">...</span>}
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPageChange(safePages)}
                className="h-8 min-w-8 rounded-lg border border-slate-200 bg-white px-2 font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
              >
                {safePages}
              </button>
            </>
          )}

          <button
            type="button"
            disabled={disabled || current >= safePages}
            onClick={() => onPageChange(current + 1)}
            aria-label="Trang sau"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
};
