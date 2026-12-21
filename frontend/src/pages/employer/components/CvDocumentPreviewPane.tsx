import { ExternalLink, FileText } from 'lucide-react';

export function isPreviewableCvUrl(url?: string | null): url is string {
  return Boolean(url && (/^https?:\/\//i.test(url) || url.startsWith('/')));
}

/**
 * Append horizontal fit viewer parameters for PDF links without altering signed query strings.
 */
export function buildCvPreviewSrc(url: string, fileType?: string): string {
  if (!url || url.includes('#')) return url;
  const normalizedType = fileType?.trim().toLowerCase();
  const isPdfLike =
    !normalizedType ||
    normalizedType === 'pdf' ||
    normalizedType === 'online' ||
    /\.pdf(\?|$)/i.test(url);

  return isPdfLike ? `${url}#view=FitH&navpanes=0` : url;
}

interface CvDocumentPreviewPaneProps {
  title?: string | null;
  subtitle?: string;
  url?: string | null;
  fileType?: string;
  openLabel?: string;
}

export function CvDocumentPreviewPane({
  title,
  subtitle,
  url,
  fileType,
  openLabel = 'Mở tệp CV',
}: CvDocumentPreviewPaneProps) {
  const canPreview = isPreviewableCvUrl(url);

  return (
    <div className="flex flex-col gap-3 min-h-[600px] lg:min-h-0 lg:h-full">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/50 px-4 py-3 dark:border-blue-900/40 dark:bg-blue-950/20">
        <div className="flex items-center gap-3 min-w-0">
          <FileText className="h-7 w-7 text-primary shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {title || 'CV ứng viên'}
            </div>
            {subtitle && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {subtitle}
              </div>
            )}
          </div>
        </div>

        {canPreview && (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-primary-dark transition active:scale-95 cursor-pointer shrink-0"
          >
            <span>{openLabel}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      {canPreview ? (
        <div className="flex-1 min-h-[580px] lg:min-h-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
          <iframe
            src={buildCvPreviewSrc(url, fileType)}
            title={title || 'Xem trước CV'}
            className="h-[620px] lg:h-full w-full border-0 bg-white"
          />
        </div>
      ) : (
        <div className="flex flex-1 min-h-[360px] items-center justify-center rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Không có tệp PDF xem trước trực tiếp cho hồ sơ này.
        </div>
      )}
    </div>
  );
}
