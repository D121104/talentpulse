import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { LandingPartnerCompany, useLandingStats } from '../../lib/landingStats';

function PartnerLogo({ partner }: { partner: LandingPartnerCompany }) {
  const [imgError, setImgError] = useState(false);

  if (partner.logo && !imgError) {
    return (
      <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 overflow-hidden flex items-center justify-center shrink-0 p-0.5">
        <img
          src={partner.logo}
          alt={partner.name}
          onError={() => setImgError(true)}
          className="w-full h-full object-contain rounded"
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div className="w-8 h-8 rounded-lg bg-slate-200/60 dark:bg-slate-700/60 flex items-center justify-center shrink-0">
      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
        {partner.name.charAt(0).toUpperCase()}
      </span>
    </div>
  );
}

export default function PartnersMarquee() {
  const { t } = useTranslation();
  const { stats, loading } = useLandingStats();
  const partners = stats?.partners ?? [];

  if (!loading && partners.length === 0) {
    return null;
  }

  const PartnerItem = ({ partner }: { partner: LandingPartnerCompany }) => (
    <Link
      to={`/companies/${partner._id}`}
      className="flex items-center gap-2.5 mx-8 text-slate-500 dark:text-slate-400 hover:text-primary dark:hover:text-primary-light transition-colors duration-300 cursor-pointer shrink-0"
    >
      <PartnerLogo partner={partner} />
      <span className="text-base sm:text-lg font-bold tracking-tight whitespace-nowrap">
        {partner.name}
      </span>
    </Link>
  );

  return (
    <section className="bg-white dark:bg-slate-950 py-10 border-b border-gray-100 dark:border-slate-800">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="text-center text-xs font-medium text-slate-400 dark:text-slate-500 uppercase tracking-[0.2em] mb-8">
          {t('partners.title')}
        </p>
      </div>

      {loading ? (
        <div className="mx-auto max-w-6xl px-4 flex items-center justify-center gap-8 overflow-hidden">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-2.5 shrink-0 animate-pulse">
              <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800" />
              <div className="h-5 w-28 rounded-md bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      ) : (
        <div className="relative flex w-full items-center overflow-hidden pause-on-hover">
          <div className="flex gap-0 animate-marquee-item" style={{ animation: 'marquee 40s linear infinite' }}>
            {partners.map((p) => (
              <PartnerItem key={`a-${p._id}`} partner={p} />
            ))}
            {partners.map((p) => (
              <PartnerItem key={`b-${p._id}`} partner={p} />
            ))}
          </div>
          <div
            className="flex gap-0 animate-marquee-item"
            style={{ animation: 'marquee 40s linear infinite' }}
            aria-hidden="true"
          >
            {partners.map((p) => (
              <PartnerItem key={`c-${p._id}`} partner={p} />
            ))}
            {partners.map((p) => (
              <PartnerItem key={`d-${p._id}`} partner={p} />
            ))}
          </div>

          {/* Edge Masks */}
          <div className="pointer-events-none absolute inset-y-0 left-0 w-32 bg-gradient-to-r from-white dark:from-slate-950" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-32 bg-gradient-to-l from-white dark:from-slate-950" />
        </div>
      )}
    </section>
  );
}
