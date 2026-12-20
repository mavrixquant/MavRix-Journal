import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, ExternalLink, Globe, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useMyPublicProfile, useUpsertPublicProfile } from '@/shared/api/wave3';

export default function PublicProfileSettingsCard() {
  const { data, isLoading } = useMyPublicProfile();
  const saveMut = useUpsertPublicProfile();

  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [showDollarAmounts, setShowDollarAmounts] = useState(false);
  const [verifiedAccountIds, setVerifiedAccountIds] = useState([]);
  const [copied, setCopied] = useState(false);

  const accounts = data?.accounts || [];

  useEffect(() => {
    if (!data?.profile) return;
    setHandle(data.profile.handle || '');
    setDisplayName(data.profile.displayName || '');
    setBio(data.profile.bio || '');
    setIsPublic(Boolean(data.profile.isPublic));
    setShowDollarAmounts(Boolean(data.profile.showDollarAmounts));
    setVerifiedAccountIds(Array.isArray(data.profile.verifiedAccountIds) ? data.profile.verifiedAccountIds : []);
  }, [data]);

  const toggleAcc = (id) => {
    setVerifiedAccountIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const res = await saveMut.mutateAsync({
        handle,
        displayName,
        bio,
        isPublic,
        showDollarAmounts,
        verifiedAccountIds,
      });
      setHandle(res.profile.handle);
      toast.success(
        res.profile.isPublic
          ? `Public track record live at /trader/${res.profile.handle}`
          : 'Public trader profile saved (private)'
      );
    } catch (err) {
      toast.error(err?.message || 'Could not update public profile');
    }
  };

  const publicUrl = `${window.location.origin}/trader/${handle}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      toast.success('Verified trader URL copied');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Failed to copy URL');
    }
  };

  if (isLoading) return null;

  return (
    <section className="mt-5 rounded-2xl border border-white/10 bg-[#101217] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4B45A]/30 bg-[#E4B45A]/10 text-[#E4B45A]">
            <Globe size={15} />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">Verified Public Trader Profile</h2>
            <p className="text-xs text-[#9098A9]">
              Opt-in public track record hub for prop challenges, allocators, or social proof.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isPublic && handle && (
            <>
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-[#C7CEDB] hover:text-white"
              >
                {copied ? <Check size={12} className="text-[#18D49E]" /> : <Copy size={12} />}
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>
              <Link
                to={`/trader/${handle}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4B45A]/40 bg-[#E4B45A]/10 px-3 py-1.5 text-xs font-semibold text-[#E4B45A] hover:bg-[#E4B45A]/20"
              >
                <ExternalLink size={12} />
                <span>View Public Page</span>
              </Link>
            </>
          )}
        </div>
      </div>

      <form onSubmit={handleSave} className="mt-4 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="text-[11px] text-[#9098A9]">
            Public Handle (/trader/:handle)
            <input
              value={handle}
              onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
              minLength={3}
              maxLength={32}
              required
              placeholder="apex_trader"
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
            />
          </label>

          <label className="text-[11px] text-[#9098A9]">
            Display Name
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={80}
              placeholder="Your trading name"
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white"
            />
          </label>

          <label className="text-[11px] text-[#9098A9]">
            Bio / Strategy Summary
            <input
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={400}
              placeholder="NQ Opening Range & Volatility Trader"
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs font-semibold text-white">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
            />
            <span>Publish Verified Public Track Record</span>
          </label>

          <label className="flex items-center gap-2 text-xs text-[#C7CEDB]">
            <input
              type="checkbox"
              checked={showDollarAmounts}
              onChange={(e) => setShowDollarAmounts(e.target.checked)}
            />
            <span>Show Dollar P&amp;L &amp; Balance (unchecked = % metrics only)</span>
          </label>
        </div>

        {accounts.length > 0 && (
          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[#9098A9]">
              Verified Accounts Included in Public Stats
            </div>
            <div className="flex flex-wrap gap-2">
              {accounts.map((acc) => {
                const active = verifiedAccountIds.includes(acc.id);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => toggleAcc(acc.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-[#18D49E]/50 bg-[#18D49E]/12 text-[#18D49E]'
                        : 'border-white/10 bg-[#0A0C10] text-[#9098A9]'
                    }`}
                  >
                    {acc.name} ({acc.type})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#9098A9]">
            <ShieldCheck size={13} className="text-[#18D49E]" />
            <span>Private notes, tags, emails, and internal account IDs are always redacted server-side.</span>
          </span>
          <button
            type="submit"
            disabled={saveMut.isPending}
            className="rounded-xl bg-[#E4B45A] px-4 py-2 text-xs font-bold text-[#090B0E] hover:brightness-105 disabled:opacity-50"
          >
            {saveMut.isPending ? 'Saving...' : 'Save Public Profile'}
          </button>
        </div>
      </form>
    </section>
  );
}
