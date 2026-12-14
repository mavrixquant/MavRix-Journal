import { useMemo, useState } from 'react';
import { Globe, ArrowRightLeft, Clock, Radio, Zap, CalendarDays, Plus, Trash2, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { computeKillzoneStatus } from '@mavrix/shared';

import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import { useAuth } from '@/app/providers/AuthProvider';
import { isProUser } from '@/features/plan/PlanGate';
import { useQuantKillzones, useCreateKillzone, useDeleteKillzone } from '@/shared/api/proFeatures';

import useNow from './hooks/useNow';
import {
  NY, fmtClock, fmtDur, fmtTime, isValidTz, browserTz, relDay, tzAbbr, utcLabel,
} from './lib/tz';
import {
  INSTRUMENTS, computeSessions, computeCenters, computeInstrument,
} from './lib/sessionModel';
import SessionRing from './components/SessionRing';
import InstrumentCard from './components/InstrumentCard';
import DstBanner from './components/DstBanner';
import './SessionsPage.css';

function fmtMinEt(min) {
  const m = ((Number(min) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm} ET`;
}

function timeToMin(hhmm) {
  const [h, m] = String(hhmm || '09:30').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export default function SessionsPage() {
  const { user } = useAuth();
  const isPro = isProUser(user);
  const { settings } = useSettings();
  const prefTz = settings.preferences.timezone; // 'auto' or an IANA zone
  const tz = useMemo(() => (isValidTz(prefTz) ? prefTz : browserTz()), [prefTz]);

  const [h12, setH12] = useState(settings.preferences.timeFormat === '12h');
  const now = useNow(1000);
  const o = { h12 };

  const kzQuery = useQuantKillzones();
  const createKz = useCreateKillzone();
  const deleteKz = useDeleteKillzone();
  const customKillzones = useMemo(() => kzQuery.data?.customKillzones ?? [], [kzQuery.data]);
  const kzStatus = useMemo(() => computeKillzoneStatus(now, customKillzones), [now, customKillzones]);

  const [kzName, setKzName] = useState('');
  const [kzStart, setKzStart] = useState('09:30');
  const [kzEnd, setKzEnd] = useState('10:30');
  const [kzNote, setKzNote] = useState('');

  const handleAddKillzone = async (e) => {
    e.preventDefault();
    if (!isPro || !kzName.trim()) return;
    try {
      await createKz.mutateAsync({
        name: kzName.trim(),
        startMin: timeToMin(kzStart),
        endMin: timeToMin(kzEnd),
        category: 'custom',
        note: kzNote.trim(),
      });
      setKzName('');
      setKzNote('');
      toast.success('Custom killzone added');
    } catch (err) {
      toast.error(err?.message || 'Could not add custom killzone');
    }
  };

  const insts = useMemo(() => INSTRUMENTS.map((s) => computeInstrument(s, now)), [now]);

  const forex = insts.find((i) => i.id === 'forex');
  const cme = insts.find((i) => i.id === 'cme');
  const closed = forex.state === 'closed' && cme.state === 'closed';
  const reopenAt = closed ? Math.min(forex.until ?? Infinity, cme.until ?? Infinity) : null;

  const sess = useMemo(() => computeSessions(now, { marketClosed: closed }), [now, closed]);
  const cd = useMemo(() => computeCenters(now), [now]);

  const rows = sess.rows;
  const current = closed ? null : sess.current;
  const next = closed ? null : sess.next;

  usePageHeader({
    title: 'Market Sessions',
    subtitle: closed
      ? `Markets closed · ${tz}`
      : `${current?.name ?? 'Between sessions'} · ${tz}`,
  });

  const ring = closed
    ? {
        label: 'Markets closed',
        name: 'Weekend',
        clock: fmtClock(reopenAt - now),
        sub: 'until futures and FX reopen',
        color: 'var(--ink-2)',
      }
    : current
      ? {
          label: 'Live now',
          name: current.name,
          clock: fmtClock(current.endAt - now),
          sub: `then ${next?.name ?? ''}`,
          color: current.color,
        }
      : {
          label: 'Pre-open',
          name: 'Between sessions',
          clock: fmtClock((next?.startAt ?? now) - now),
          sub: `until ${next?.name ?? 'open'}`,
          color: 'var(--ink-2)',
        };

  const ov = cd.overlap;
  const nxo = cd.nextOverlap;
  const etAbbr = tzAbbr(now, NY);
  const youAbbr = tzAbbr(now, tz);

  return (
    <div className="ssp-root">
      {/* ============ HERO ============ */}
      <section className="ssp-panel ssp-hero">
        <SessionRing
          rows={rows}
          etMinutes={sess.etMinutes}
          dimmed={closed}
          {...ring}
        />

        <div className="ssp-hero-side">
          <div className="ssp-clocks">
            <div className="ssp-tile">
              <span className="ssp-tile-top"><Clock size={12} /> New York</span>
              <span className="ssp-tile-val">{fmtTime(now, NY, { h12, seconds: true })}</span>
              <span className="ssp-tile-sub">{etAbbr} · {utcLabel(now, NY)}</span>
            </div>
            <div className="ssp-tile">
              <span className="ssp-tile-top"><Globe size={12} /> Your time</span>
              <span className="ssp-tile-val">{fmtTime(now, tz, { h12, seconds: true })}</span>
              <span className="ssp-tile-sub">{tz} · {youAbbr}</span>
            </div>
            <div className="ssp-tile">
              <span className="ssp-tile-top"><Radio size={12} /> {closed ? 'Reopens' : 'Next session'}</span>
              <span className="ssp-tile-val">
                {closed ? fmtDur(reopenAt - now) : fmtDur((next?.startAt ?? now) - now)}
              </span>
              <span className="ssp-tile-sub">
                {closed ? relDay(reopenAt, now, tz) : (next?.name ?? '')}
              </span>
            </div>
          </div>

          <div className={`ssp-overlap${ov ? ' is-live' : ''}`}>
            <span className="ssp-overlap-icon"><ArrowRightLeft size={14} /></span>
            {ov ? (
              <div className="ssp-overlap-text">
                <b>{ov.names.join(' × ')} overlap</b>
                <span>Ends in {fmtDur(ov.endsAt - now)}. Liquidity is usually highest here.</span>
              </div>
            ) : nxo ? (
              <div className="ssp-overlap-text">
                <b>No overlap right now</b>
                <span>
                  Next: {nxo.names.join(' × ')} in {fmtDur(nxo.startsAt - now)}
                </span>
              </div>
            ) : (
              <div className="ssp-overlap-text"><b>No overlap scheduled</b></div>
            )}
          </div>

          <div className="ssp-centers">
            {cd.centers.map((c) => (
              <div key={c.id} className={`ssp-center${c.open ? ' is-open' : ''}`} style={{ '--k': c.color }}>
                <span className="ssp-center-name">
                  <i className="ssp-dot" /> {c.name}
                </span>
                <span className="ssp-center-time">{fmtTime(now, c.tz, o)}</span>
                <span className="ssp-center-sub">
                  {c.open
                    ? `Closes in ${fmtDur(c.end - now)}`
                    : `Opens in ${fmtDur(c.nextOpen - now)}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ INSTRUMENT HOURS ============ */}
      <div className="ssp-insts">
        {insts.map((inst) => (
          <InstrumentCard key={inst.id} inst={inst} now={now} tz={tz} h12={h12} />
        ))}
      </div>

      {/* ============ ICT KILLZONES & CME MACROS ============ */}
      <section className="ssp-panel">
        <div className="ssp-head">
          <Zap size={14} style={{ color: 'var(--accent)' }} />
          <span className="ssp-title">ICT Killzones &amp; CME Macro Windows</span>
          <span className="ssp-pill" style={{ color: kzStatus.nextMacro?.active ? '#18D49E' : 'var(--accent)', borderColor: 'var(--accent-soft2)' }}>
            {kzStatus.nextMacro?.active
              ? `MACRO LIVE · ${kzStatus.nextMacro.name} (${fmtClock(kzStatus.nextMacro.secLeft * 1000)})`
              : kzStatus.nextMacro
                ? `Next Macro: ${kzStatus.nextMacro.name} in ${fmtDur(kzStatus.nextMacro.secUntil * 1000)}`
                : 'NY Time'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
          <div className="lg:col-span-7 space-y-2">
            {kzStatus.killzones.map((k) => {
              const badgeColor = k.category === 'caution'
                ? 'text-[#F45866]'
                : k.active
                  ? 'text-[#18D49E]'
                  : 'text-[#949CAB]';
              return (
                <div
                  key={k.id}
                  className={`flex items-center justify-between gap-3 rounded-[10px] border px-3 py-2 ${
                    k.active
                      ? 'border-[#18D49E]/40 bg-[#18D49E]/[0.06]'
                      : 'border-white/[0.06] bg-white/[0.02]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-[#EEF0F5]">{k.name}</span>
                      {k.isCustom && (
                        <span className="rounded border border-[#E4B45A]/30 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-[#E4B45A]">
                          Custom
                        </span>
                      )}
                    </div>
                    <p className="text-[11.5px] text-[#949CAB] truncate">{k.note}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-right font-mono tabular-nums">
                    <div>
                      <div className="text-[11.5px] text-[#EEF0F5]">
                        {fmtMinEt(k.startMin)} – {fmtMinEt(k.endMin)}
                      </div>
                      <div className={`text-[10.5px] font-semibold ${badgeColor}`}>
                        {k.active
                          ? `LIVE · ${fmtDur(k.secLeft * 1000)} left`
                          : `in ${fmtDur(k.secUntil * 1000)}`}
                      </div>
                    </div>
                    {k.isCustom && (
                      <button
                        type="button"
                        onClick={() => deleteKz.mutate(k.id)}
                        className="text-[#949CAB] hover:text-[#F45866]"
                        aria-label={`Delete ${k.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-5 flex flex-col gap-3">
            <div className="rounded-[12px] border border-white/[0.07] bg-[#07080B]/70 p-3.5 space-y-2">
              <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#949CAB]">
                Upcoming CME Algorithmic Macros (ET)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {kzStatus.macros.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-[8px] border px-2.5 py-1.5 font-mono text-[11px] ${
                      m.active
                        ? 'border-[#18D49E]/45 bg-[#18D49E]/10 text-[#18D49E]'
                        : 'border-white/[0.06] bg-white/[0.02] text-[#949CAB]'
                    }`}
                  >
                    <div className="font-semibold text-[#EEF0F5] truncate">{m.name}</div>
                    <div className="text-[10px] tabular-nums">
                      {fmtMinEt(m.startMin)} · {m.active ? 'LIVE' : `in ${fmtDur(m.secUntil * 1000)}`}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[12px] border border-white/[0.07] bg-[#07080B]/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#E4B45A]">
                  Custom Killzone Window
                </span>
                {!isPro && (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#E4B45A]">
                    <Lock size={10} /> Pro
                  </span>
                )}
              </div>
              {isPro ? (
                <form onSubmit={handleAddKillzone} className="space-y-2">
                  <input
                    type="text"
                    placeholder="e.g. Silver Bullet AM"
                    value={kzName}
                    onChange={(e) => setKzName(e.target.value)}
                    className="w-full rounded-[8px] border border-white/10 bg-[#101217] px-2.5 py-1.5 text-[12px] text-[#EEF0F5]"
                    required
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="time"
                      value={kzStart}
                      onChange={(e) => setKzStart(e.target.value)}
                      className="rounded-[8px] border border-white/10 bg-[#101217] px-2 py-1.5 font-mono text-[12px] text-[#EEF0F5]"
                    />
                    <input
                      type="time"
                      value={kzEnd}
                      onChange={(e) => setKzEnd(e.target.value)}
                      className="rounded-[8px] border border-white/10 bg-[#101217] px-2 py-1.5 font-mono text-[12px] text-[#EEF0F5]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Playbook note (optional)"
                      value={kzNote}
                      onChange={(e) => setKzNote(e.target.value)}
                      className="flex-1 rounded-[8px] border border-white/10 bg-[#101217] px-2.5 py-1.5 text-[12px] text-[#EEF0F5]"
                    />
                    <button
                      type="submit"
                      disabled={createKz.isPending}
                      className="inline-flex items-center gap-1 rounded-[8px] bg-[#E4B45A] px-3 py-1.5 font-mono text-[11px] font-bold text-[#07080B]"
                    >
                      <Plus size={12} /> Save
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-[12px] text-[#949CAB] leading-relaxed">
                  Add custom NY/London trading windows (e.g. 10:00–11:00 Silver Bullet) synced across devices and chart overlays with MavRix Pro.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ============ FUTURES ROLLOVER & MARKET HOLIDAYS ============ */}
      <section className="ssp-panel">
        <div className="ssp-head">
          <CalendarDays size={14} style={{ color: 'var(--accent)' }} />
          <span className="ssp-title">CME Quarterly Rollover &amp; US Holiday Schedule</span>
          <span className="ssp-head-sub">Contract transitions &amp; early closes</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4">
          <div className="space-y-2">
            <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#949CAB]">
              Upcoming Equity Index Contract Rolls (ES / NQ / YM / RTY)
            </div>
            {kzStatus.upcomingRolls.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-[10px] border border-white/[0.06] bg-white/[0.02] px-3 py-2"
              >
                <div>
                  <div className="text-[13px] font-semibold text-[#EEF0F5]">{r.label}</div>
                  <div className="font-mono text-[11px] text-[#949CAB]">
                    {r.fromContract} → {r.toContract}
                  </div>
                </div>
                <div className="text-right font-mono text-[11.5px] tabular-nums">
                  <div className="text-[#E4B45A] font-semibold">Roll {r.rollDate}</div>
                  <div className="text-[#949CAB]">Exp {r.expiryDate}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#949CAB]">
              Next Exchange Holidays &amp; Early Closes
            </div>
            {kzStatus.upcomingHolidays.map((h) => (
              <div
                key={`${h.date}_${h.name}`}
                className="flex items-center justify-between rounded-[10px] border border-white/[0.06] bg-white/[0.02] px-3 py-2"
              >
                <span className="text-[12.5px] font-medium text-[#EEF0F5]">{h.name}</span>
                <span
                  className={`font-mono text-[11px] font-semibold tabular-nums ${
                    h.type === 'early_close' ? 'text-[#E4B45A]' : 'text-[#F45866]'
                  }`}
                >
                  {h.date} · {h.type === 'early_close' ? '13:00 ET Close' : 'Closed'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ SESSION SCHEDULE ============ */}
      <section className="ssp-panel">
        <div className="ssp-head">
          <Clock size={14} style={{ color: 'var(--accent)' }} />
          <span className="ssp-title">Session schedule</span>
          <span className="ssp-pill" style={{ color: 'var(--accent)', borderColor: 'var(--accent-soft2)' }}>
            {etAbbr}
          </span>
          <button
            type="button"
            className="ssp-btn"
            onClick={() => setH12((v) => !v)}
            aria-pressed={h12}
            title="Switch between 24-hour and 12-hour time"
          >
            {h12 ? '12h' : '24h'}
          </button>
        </div>

        <div className="ssp-cols" aria-hidden>
          <span />
          <span>Session</span>
          <span>New York</span>
          <span>Your time</span>
          <span>Status</span>
        </div>

        <div className="ssp-srows">
          {rows.map((r) => (
            <div
              key={r.id}
              className={`ssp-srow is-${r.status}`}
              style={{ '--k': r.color, '--p': `${(r.progress * 100).toFixed(1)}%` }}
            >
              <i className="ssp-srow-dot" />
              <div className="ssp-srow-name">
                <b>{r.name}</b>
                <small>{r.desc}</small>
              </div>
              <div className="ssp-srow-time">
                <span>{fmtTime(r.startAt, NY, o)} to {fmtTime(r.endAt, NY, o)}</span>
                <small>{tzAbbr(r.startAt, NY)}</small>
              </div>
              <div className="ssp-srow-time">
                <span>{fmtTime(r.startAt, tz, o)} to {fmtTime(r.endAt, tz, o)}</span>
                <small>{relDay(r.startAt, now, tz)} · {tzAbbr(r.startAt, tz)}</small>
              </div>
              <div className="ssp-srow-state">
                {r.live ? (
                  <>
                    <span className="ssp-live"><i className="ssp-dot" /> Live</span>
                    <small>ends in {fmtDur(r.endAt - now)}</small>
                  </>
                ) : (
                  <>
                    <span>{r.status === 'next' ? 'Up next' : 'Later'}</span>
                    <small>in {fmtDur(r.startAt - now)}</small>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        <p className="ssp-foot">
          Sessions are anchored to New York time, so their position in your clock shifts when US daylight saving changes.
        </p>
      </section>

      {/* ============ DAYLIGHT SAVING ============ */}
      <DstBanner now={now} tz={tz} />
    </div>
  );
}