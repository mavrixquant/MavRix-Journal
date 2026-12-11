import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Copy, Printer, ArrowLeft, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { usePublicReportCard } from '@/shared/api/reports';
import ReportCardView from '@/shared/reports/ReportCardView';
import '@/shared/reports/ReportCardView.css';

function PublicReportSkeleton() {
  return (
    <div className="rc-card" aria-busy="true" aria-label="Loading report card">
      <div className="rc-hero">
        <div className="rc-identity">
          <div className="h-[82px] w-[82px] animate-pulse rounded-2xl bg-white/[0.06]" />
          <div className="flex flex-1 flex-col gap-2.5">
            <div className="h-3.5 w-44 animate-pulse rounded bg-white/[0.06]" />
            <div className="h-8 w-64 animate-pulse rounded bg-white/[0.08]" />
            <div className="h-3.5 w-80 max-w-full animate-pulse rounded bg-white/[0.05]" />
          </div>
        </div>
        <div className="h-[104px] w-56 animate-pulse rounded-xl bg-white/[0.06]" />
      </div>
      <div className="rc-kpi-grid">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[106px] animate-pulse rounded-xl bg-white/[0.05]" />
        ))}
      </div>
      <div className="h-[250px] w-full animate-pulse rounded-xl bg-white/[0.04]" />
    </div>
  );
}

export default function PublicReportCardPage() {
  const { token } = useParams();
  const { data: report, isLoading, isError, error, refetch, isFetching } = usePublicReportCard(token);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success('Public report link copied');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Unable to copy link');
    }
  };

  return (
    <div className="rc-public-page">
      <header className="rc-public-topbar no-print">
        <Link to="/" className="rc-brand-lockup">
          <span className="rc-brand-mark">M</span>
          <div className="flex flex-col">
            <span className="text-sm font-bold tracking-tight text-[#F2F4F8]">
              MavRix Journal
            </span>
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#9098A9]">
              {report?.meta?.shareType === 'trade'
                ? 'Public Trade Breakdown · No Login Required'
                : report?.meta?.shareType === 'trades'
                  ? 'Public Trades Report · No Login Required'
                  : 'Public Performance Report · No Login Required'}
            </span>
          </div>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {report && (
            <>
              <button type="button" className="rc-action-btn" onClick={handleCopy}>
                {copied ? <Check size={15} color="#18D49E" /> : <Copy size={15} />}
                <span>{copied ? 'Copied' : 'Copy link'}</span>
              </button>
              <button
                type="button"
                className="rc-action-btn"
                onClick={() => window.print()}
              >
                <Printer size={15} />
                <span>Print / PDF</span>
              </button>
            </>
          )}
          <Link to="/journal" className="rc-action-btn is-primary">
            Open Journal
          </Link>
        </div>
      </header>

      <main className="rc-shell" style={{ padding: 0 }}>
        {isLoading ? (
          <PublicReportSkeleton />
        ) : isError || !report ? (
          <div className="rc-card items-center py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-[#F45866]">
              <ShieldAlert size={22} />
            </div>
            <h1 className="rc-main-name" style={{ fontSize: '1.6rem' }}>
              {error?.status === 503
                ? 'Maintenance in Progress'
                : 'Report Card Unavailable'}
            </h1>
            <p className="max-w-md text-sm text-[#9098A9]">
              {error?.status === 404
                ? 'This shared report link is invalid or has been revoked by its owner.'
                : error?.status === 503
                  ? 'Scheduled maintenance is currently underway. Please try again in a moment.'
                  : error?.message || 'Unable to load this report card right now.'}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              {error?.status !== 404 && (
                <button
                  type="button"
                  className="rc-action-btn is-primary"
                  disabled={isFetching}
                  onClick={() => refetch()}
                >
                  {isFetching ? 'Retrying...' : 'Try Again'}
                </button>
              )}
              <Link to="/" className="rc-action-btn">
                <ArrowLeft size={15} />
                <span>Return to MavRix Home</span>
              </Link>
            </div>
          </div>
        ) : (
          <ReportCardView report={report} />
        )}
      </main>
    </div>
  );
}
