import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Check,
  Copy,
  Printer,
  ArrowLeft,
  ShieldAlert,
  MessageSquarePlus,
  Download,
  Eye,
  Share2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  usePublicReportCard,
  usePublicTearSheetByHandle,
  usePublicAnnotations,
  useCreatePublicAnnotation,
} from '@/shared/api/reports';
import ReportCardView from '@/shared/reports/ReportCardView';
import {
  exportPrivacyPngCard,
  exportReportTradesCsv,
  buildSocialShareText,
} from '@/shared/reports/reportExport';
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
  const { token, handle } = useParams();
  const byToken = usePublicReportCard(token);
  const byHandle = usePublicTearSheetByHandle(handle);

  const activeQuery = handle ? byHandle : byToken;
  const { data: report, isLoading, isError, error, refetch, isFetching } = activeQuery;

  const resolvedToken = report?.share?.token || token || '';
  const mentorEnabled = Boolean(report?.share?.mentorEnabled || report?.tearSheet?.mentorEnabled);
  const hasTrades = Boolean(Array.isArray(report?.trades) && report.trades.length > 0);

  const { data: annotationsData } = usePublicAnnotations(resolvedToken, {
    enabled: Boolean(resolvedToken && mentorEnabled),
  });
  const createAnnotation = useCreatePublicAnnotation(resolvedToken);

  const [copied, setCopied] = useState(false);
  const [mentorName, setMentorName] = useState('');
  const [mentorComment, setMentorComment] = useState('');
  const [mentorTradeId, setMentorTradeId] = useState('');

  const tradeChoices = [
    ...(report?.singleTrade?.id ? [report.singleTrade] : []),
    ...((report?.trades || []).filter((t) => t?.id)),
  ];
  const selectedTradeId = mentorTradeId || tradeChoices[0]?.id || '';
  const annotations = annotationsData?.annotations || [];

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

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(buildSocialShareText(report, window.location.href));
      toast.success('Summary & link copied for sharing');
    } catch {
      toast.error('Unable to copy summary');
    }
  };

  const handlePostAnnotation = async (e) => {
    e.preventDefault();
    if (!selectedTradeId) {
      toast.error('Include trades on the tearsheet to attach a trade annotation');
      return;
    }
    if (!mentorName.trim() || !mentorComment.trim()) {
      toast.error('Enter your name and feedback comment');
      return;
    }
    try {
      await createAnnotation.mutateAsync({
        tradeId: selectedTradeId,
        authorName: mentorName.trim(),
        comment: mentorComment.trim(),
      });
      setMentorComment('');
      toast.success('Mentor annotation posted');
    } catch (err) {
      toast.error(err?.message || 'Could not post annotation');
    }
  };

  return (
    <div className="rc-public-page">
      <header className="rc-public-topbar no-print">
        <Link to="/" className="rc-brand-lockup">
          <img src="/pwa-192x192.png" alt="MavRix" className="rc-brand-mark" />
          <div className="flex flex-col">
            <span className="text-sm font-bold tracking-tight text-[#F2F4F8]">
              MavRix Journal
            </span>
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#9098A9]">
              {handle
                ? `@${handle} Verified Tearsheet · No Login Required`
                : report?.meta?.shareType === 'trade'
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
              <button type="button" className="rc-action-btn" onClick={handleCopySummary}>
                <Share2 size={15} />
                <span>Share Post</span>
              </button>
              <button
                type="button"
                className="rc-action-btn"
                onClick={() => {
                  if (exportPrivacyPngCard(report)) {
                    toast.success('Privacy PNG downloaded');
                  } else {
                    toast.error('Could not render PNG card');
                  }
                }}
              >
                <Download size={15} />
                <span>PNG</span>
              </button>
              {hasTrades && (
                <button
                  type="button"
                  className="rc-action-btn"
                  onClick={() => exportReportTradesCsv(report)}
                >
                  <Download size={15} />
                  <span>CSV</span>
                </button>
              )}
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
                ? 'This shared report link is invalid, expired, or has been revoked by its owner.'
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
          <div className="space-y-5">
            {report.share && (
              <div className="rc-public-meta-strip no-print">
                <span className="inline-flex items-center gap-1.5">
                  <Eye size={13} aria-hidden="true" />
                  {report.share.viewCount ?? 1} views
                </span>
                <span>
                  {report.meta?.snapshotOnly ? 'Frozen Snapshot' : 'Live Sync Link'}
                </span>
                {report.share.expiresAt && (
                  <span>
                    Expires {new Date(report.share.expiresAt).toLocaleDateString()}
                  </span>
                )}
                {report.share.createdAt && (
                  <span>
                    Shared {new Date(report.share.createdAt).toLocaleDateString()}
                  </span>
                )}
              </div>
            )}

            <ReportCardView report={report} />

            {mentorEnabled && (
              <section className="rc-panel no-print" aria-label="Mentor Annotations">
                <div className="rc-panel-head">
                  <div className="flex items-center gap-2">
                    <MessageSquarePlus size={16} color="#E4B45A" />
                    <h2 className="rc-panel-title">Mentor &amp; Review Annotations</h2>
                  </div>
                  <span className="rc-panel-note">
                    {annotations.length} note{annotations.length === 1 ? '' : 's'}
                  </span>
                </div>

                {annotations.length > 0 && (
                  <div className="mb-3 space-y-2">
                    {annotations.map((ann) => (
                      <div key={ann.id} className="rounded-lg border border-white/[0.07] bg-[#0B0D12] p-3">
                        <div className="flex items-center justify-between text-xs">
                          <strong className="text-[#E4B45A]">{ann.authorName}</strong>
                          <span className="font-mono text-[10px] text-[#9098A9]">
                            {new Date(ann.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#C7CEDB]">{ann.comment}</p>
                      </div>
                    ))}
                  </div>
                )}

                {tradeChoices.length > 0 ? (
                  <form onSubmit={handlePostAnnotation} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                    <select
                      value={selectedTradeId}
                      onChange={(e) => setMentorTradeId(e.target.value)}
                      className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs text-white"
                    >
                      {tradeChoices.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.date} · {t.symbol} ({t.direction})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={mentorName}
                      onChange={(e) => setMentorName(e.target.value)}
                      placeholder="Coach / Mentor name"
                      maxLength={60}
                      className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={mentorComment}
                      onChange={(e) => setMentorComment(e.target.value)}
                      placeholder="Leave execution feedback..."
                      maxLength={1000}
                      className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs text-white sm:col-span-1"
                    />
                    <button
                      type="submit"
                      disabled={createAnnotation.isPending}
                      className="rc-action-btn is-primary justify-center"
                    >
                      {createAnnotation.isPending ? 'Posting...' : 'Post Annotation'}
                    </button>
                  </form>
                ) : (
                  <p className="rc-panel-note">
                    Enable &quot;Include all trades taken&quot; on this tearsheet to let mentors attach feedback to specific trades.
                  </p>
                )}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
