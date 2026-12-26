import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';

import Portal from '@/shared/components/Portal';
import { useAuth } from '@/app/providers/AuthProvider';
import { usePageAccess } from '@/app/providers/usePageAccess';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import {
  PAGE_TOURS,
  TOUR_VERSION,
  WORKSPACE_TOUR,
  WORKSPACE_TOUR_ID,
  resolveTourPageKey,
} from './pageTours';

export const START_TOUR_EVENT = 'mavrix:start-tour';
const SESSION_DISMISS_PREFIX = 'mavrix:tour:dismissed:';
const CARD_W = 370;
const VIEWPORT_PAD = 16;
const SPOT_PAD = 8;

function isElementVisible(el) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return false;
  }
  return true;
}

function getCardPosition(rect, preferSide, cardHeight) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_W, vw - VIEWPORT_PAD * 2);

  if (!rect || vw < 768) {
    return {
      top: Math.max(VIEWPORT_PAD, Math.round((vh - cardHeight) / 2)),
      left: Math.max(VIEWPORT_PAD, Math.round((vw - width) / 2)),
      width,
    };
  }

  const gap = 18;
  let top;
  let left;

  if (preferSide === 'right' && rect.right + gap + width <= vw - VIEWPORT_PAD) {
    left = rect.right + gap;
    top = rect.top + rect.height / 2 - cardHeight / 2;
  } else if (rect.bottom + gap + cardHeight <= vh - VIEWPORT_PAD) {
    top = rect.bottom + gap;
    left = rect.left + rect.width / 2 - width / 2;
  } else if (rect.top - gap - cardHeight >= VIEWPORT_PAD) {
    top = rect.top - gap - cardHeight;
    left = rect.left + rect.width / 2 - width / 2;
  } else if (rect.left - gap - width >= VIEWPORT_PAD) {
    left = rect.left - gap - width;
    top = rect.top + rect.height / 2 - cardHeight / 2;
  } else {
    top = vh - cardHeight - VIEWPORT_PAD;
    left = vw / 2 - width / 2;
  }

  return {
    top: Math.max(VIEWPORT_PAD, Math.min(vh - cardHeight - VIEWPORT_PAD, Math.round(top))),
    left: Math.max(VIEWPORT_PAD, Math.min(vw - width - VIEWPORT_PAD, Math.round(left))),
    width,
  };
}

function buildSpotlightPath(vw, vh, rect) {
  if (!rect) return `M0,0 H${vw} V${vh} H0 Z`;
  const x = Math.max(4, rect.left - SPOT_PAD);
  const y = Math.max(4, rect.top - SPOT_PAD);
  const w = Math.min(vw - x - 4, rect.width + SPOT_PAD * 2);
  const h = Math.min(vh - y - 4, rect.height + SPOT_PAD * 2);
  const r = Math.min(10, w / 2, h / 2);

  return [
    `M0,0 H${vw} V${vh} H0 Z`,
    `M${x + r},${y}`,
    `H${x + w - r} Q${x + w},${y} ${x + w},${y + r}`,
    `V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h}`,
    `H${x + r} Q${x},${y + h} ${x},${y + h - r}`,
    `V${y + r} Q${x},${y} ${x + r},${y} Z`,
  ].join(' ');
}

const CSS = `
  .ot-overlay {
    position: fixed;
    inset: 0;
    z-index: 1200;
    pointer-events: auto;
  }
  .ot-svg {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    pointer-events: auto;
  }
  .ot-ring {
    position: fixed;
    border-radius: 10px;
    border: 1.5px solid var(--accent, #E4B45A);
    box-shadow: 0 0 0 4px rgba(228, 180, 90, 0.14);
    pointer-events: none;
    transition: top 0.22s ease, left 0.22s ease, width 0.22s ease, height 0.22s ease;
  }
  .ot-card {
    position: fixed;
    z-index: 1201;
    box-sizing: border-box;
    background: #10131A;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 12px;
    padding: 20px;
    color: #EEF0F5;
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
    transition: top 0.22s ease, left 0.22s ease;
  }
  .ot-progress-track {
    height: 3px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
    margin-bottom: 16px;
  }
  .ot-progress-fill {
    height: 100%;
    background: var(--accent, #E4B45A);
    border-radius: 99px;
    transition: width 0.24s ease;
  }
  .ot-head {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 10px;
  }
  .ot-icon {
    width: 34px;
    height: 34px;
    flex-shrink: 0;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(228, 180, 90, 0.12);
    color: var(--accent, #E4B45A);
  }
  .ot-step-meta {
    font-size: 11.5px;
    font-weight: 500;
    color: #8E99AB;
    font-variant-numeric: tabular-nums;
    margin-bottom: 2px;
  }
  .ot-title {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    letter-spacing: -0.015em;
    color: #EEF0F5;
    line-height: 1.3;
  }
  .ot-close {
    margin-left: auto;
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    border-radius: 6px;
    border: 1px solid transparent;
    background: transparent;
    color: #8E99AB;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background 0.14s, color 0.14s;
  }
  .ot-close:hover { background: rgba(255, 255, 255, 0.08); color: #EEF0F5; }
  .ot-body {
    margin: 0 0 12px;
    font-size: 13.5px;
    line-height: 1.55;
    color: #B6BFCE;
  }
  .ot-shortcut {
    margin-bottom: 14px;
    font-family: var(--font-mono);
    font-size: 11.5px;
    color: #8E99AB;
  }
  .ot-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }
  .ot-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }
  .ot-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 12px;
    border-radius: 7px;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    transition: background 0.14s, border-color 0.14s, color 0.14s;
  }
  .ot-btn-ghost {
    border: none;
    background: transparent;
    color: #8E99AB;
    padding: 0 6px;
  }
  .ot-btn-ghost:hover { color: #EEF0F5; }
  .ot-btn-sec {
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.04);
    color: #EEF0F5;
  }
  .ot-btn-sec:hover { background: rgba(255, 255, 255, 0.09); }
  .ot-btn-primary {
    border: 1px solid transparent;
    background: var(--accent, #E4B45A);
    color: #0B0D12;
    font-weight: 600;
  }
  .ot-btn-primary:hover { filter: brightness(1.06); }
  .ot-card button:focus-visible {
    outline: 2px solid #60A5FA;
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .ot-ring, .ot-card, .ot-progress-fill { transition: none; }
  }
`;

/**
 * Unified first-time Workspace Overview + Live Per-Page Spotlight Tour.
 *
 * Eligibility rule for per-page tours:
 *   - Wait until server `statusKnown && isSyncedForUser` and `settings hydrated`.
 *   - Strictly REQUIRE `underneathStatus === 'live' && state === 'accessible' && canVisit && !lockedPro && !previewMode`.
 *   - Skips any page in `in_development`, `maintenance`, `site_maintenance`, `disabled`, or Pro-locked — even for admins!
 *   - On first login ever, Workspace Overview runs first; per-page tours wait until it completes.
 */
export default function OnboardingTour({ onOpenChange } = {}) {
  const { user } = useAuth();
  const { settings, update, hydrated } = useSettings();
  const { statusKnown, isSyncedForUser, getPageAccess } = usePageAccess();
  const location = useLocation();
  const navigate = useNavigate();

  const [activeTour, setActiveTour] = useState(null); // { id, label, steps, isWorkspace }
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [cardHeight, setCardHeight] = useState(240);
  const cardRef = useRef(null);

  const completedAt = settings.preferences?.onboardingCompletedAt ?? null;
  const completedVersion = Number(settings.preferences?.onboardingVersion || 0);
  const workspaceDone = Boolean(completedAt && completedVersion >= TOUR_VERSION);
  const completedPageTours = useMemo(() => {
    const raw = settings.preferences?.completedPageTours;
    return raw && typeof raw === 'object' ? raw : {};
  }, [settings.preferences?.completedPageTours]);

  const currentPageKey = useMemo(
    () => resolveTourPageKey(location.pathname),
    [location.pathname]
  );

  const isLiveForTour = useCallback(
    (pageKey) => {
      if (!pageKey || !statusKnown || !isSyncedForUser) return false;
      const access = getPageAccess(pageKey);
      return (
        access.underneathStatus === 'live' &&
        access.state === 'accessible' &&
        access.canVisit === true &&
        !access.lockedPro &&
        !access.previewMode
      );
    },
    [statusKnown, isSyncedForUser, getPageAccess]
  );

  const sessionKeyFor = useCallback(
    (tourId) => `${SESSION_DISMISS_PREFIX}${user?.id || 'anon'}:${tourId}`,
    [user?.id]
  );

  const hasSessionDismissed = useCallback(
    (tourId) => {
      try {
        return sessionStorage.getItem(sessionKeyFor(tourId)) === '1';
      } catch {
        return false;
      }
    },
    [sessionKeyFor]
  );

  const markCompleted = useCallback(
    (tourId) => {
      try {
        sessionStorage.setItem(sessionKeyFor(tourId), '1');
      } catch {
        /* ignore */
      }
      if (tourId === WORKSPACE_TOUR_ID) {
        update('preferences', {
          onboardingCompletedAt: new Date().toISOString(),
          onboardingVersion: TOUR_VERSION,
        });
      } else {
        update('preferences', {
          completedPageTours: {
            ...completedPageTours,
            [tourId]: new Date().toISOString(),
          },
        });
      }
    },
    [sessionKeyFor, update, completedPageTours]
  );

  const finishTour = useCallback(
    (goToAccounts = false) => {
      if (activeTour) markCompleted(activeTour.id);
      setActiveTour(null);
      setStepIdx(0);
      if (goToAccounts) navigate('/manage/accounts');
    },
    [activeTour, markCompleted, navigate]
  );

  const activeTourId = activeTour?.id ?? null;
  const wasOpenRef = useRef(false);
  useEffect(() => {
    const isOpen = Boolean(activeTourId);
    if (isOpen) {
      wasOpenRef.current = true;
      onOpenChange?.(true);
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      onOpenChange?.(false);
    }
  }, [activeTourId, onOpenChange]);

  // Close active tour if the user navigates away to a different route
  const tourOpenedPathRef = useRef(null);
  useEffect(() => {
    if (!activeTour) return;
    if (tourOpenedPathRef.current && tourOpenedPathRef.current !== location.pathname) {
      setActiveTour(null);
      setStepIdx(0);
    }
  }, [location.pathname, activeTour]);

  // Auto-launch: Workspace tour first, then per-page tour for every LIVE major page on first visit
  useEffect(() => {
    if (!user || !hydrated || activeTour) return undefined;

    // 1. First-login workspace overview
    if (!workspaceDone) {
      if (hasSessionDismissed(WORKSPACE_TOUR_ID)) return undefined;
      const t = setTimeout(() => {
        tourOpenedPathRef.current = location.pathname;
        setStepIdx(0);
        setActiveTour({ ...WORKSPACE_TOUR, isWorkspace: true });
      }, 450);
      return () => clearTimeout(t);
    }

    // 2. First visit to any LIVE major page (strictly skip dev / maintenance / disabled / pro-locked)
    if (!currentPageKey) return undefined;
    const def = PAGE_TOURS[currentPageKey];
    if (!def || !def.steps?.length) return undefined;
    if (completedPageTours[currentPageKey]) return undefined;
    if (hasSessionDismissed(currentPageKey)) return undefined;
    if (!isLiveForTour(currentPageKey)) return undefined;

    const t = setTimeout(() => {
      tourOpenedPathRef.current = location.pathname;
      setStepIdx(0);
      setActiveTour({
        id: currentPageKey,
        label: def.label,
        steps: def.steps,
        isWorkspace: false,
      });
    }, 550);
    return () => clearTimeout(t);
  }, [
    user,
    hydrated,
    activeTour,
    workspaceDone,
    currentPageKey,
    completedPageTours,
    hasSessionDismissed,
    isLiveForTour,
    location.pathname,
  ]);

  // Manual replay event:
  //   detail.scope === 'workspace' -> replay Workspace Overview
  //   detail.scope === 'page'      -> replay current page tour (if live), else Workspace
  //   detail.pageKey               -> replay specific live page tour
  useEffect(() => {
    const onStart = (e) => {
      const detail = e?.detail || {};
      const scope = detail.scope || 'page';
      const targetKey = detail.pageKey || currentPageKey;

      if (scope !== 'workspace' && targetKey && PAGE_TOURS[targetKey] && isLiveForTour(targetKey)) {
        const def = PAGE_TOURS[targetKey];
        tourOpenedPathRef.current = location.pathname;
        setStepIdx(0);
        setActiveTour({
          id: targetKey,
          label: def.label,
          steps: def.steps,
          isWorkspace: false,
        });
        return;
      }

      tourOpenedPathRef.current = location.pathname;
      setStepIdx(0);
      setActiveTour({ ...WORKSPACE_TOUR, isWorkspace: true });
    };
    window.addEventListener(START_TOUR_EVENT, onStart);
    return () => window.removeEventListener(START_TOUR_EVENT, onStart);
  }, [currentPageKey, isLiveForTour, location.pathname]);

  const steps = activeTour?.steps || [];
  const step = steps[stepIdx] || steps[0];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === steps.length - 1;

  const measure = useCallback(() => {
    if (!activeTour || !step) return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });

    if (!step.target) {
      setTargetRect(null);
      return;
    }

    const el = document.querySelector(step.target);
    if (isElementVisible(el)) {
      const r = el.getBoundingClientRect();
      setTargetRect({
        top: r.top,
        left: r.left,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      });
    } else {
      setTargetRect(null);
    }
  }, [activeTour, step]);

  useLayoutEffect(() => {
    measure();
    if (!activeTour) return undefined;

    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    const id = requestAnimationFrame(measure);
    const settleTimer = window.setTimeout(measure, 420);

    let observer = null;
    if (typeof ResizeObserver === 'function' && step?.target) {
      const el = document.querySelector(step.target);
      if (el) {
        observer = new ResizeObserver(measure);
        observer.observe(el);
      }
    }

    return () => {
      cancelAnimationFrame(id);
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      if (observer) observer.disconnect();
    };
  }, [activeTour, stepIdx, step?.target, measure]);

  useLayoutEffect(() => {
    if (!activeTour || !cardRef.current) return;
    const h = cardRef.current.getBoundingClientRect().height;
    if (h > 40) setCardHeight(h);
  }, [activeTour, stepIdx]);

  useEffect(() => {
    if (!activeTour) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishTour(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLast) finishTour(false);
        else setStepIdx((i) => Math.min(steps.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTour, isLast, steps.length, finishTour]);

  const cardPos = useMemo(
    () => getCardPosition(viewport.w >= 768 ? targetRect : null, step?.preferSide, cardHeight),
    [viewport.w, targetRect, step?.preferSide, cardHeight]
  );

  if (!activeTour || !step) return null;

  const Icon = step.icon || Compass;
  const pct = ((stepIdx + 1) / steps.length) * 100;
  const showSpotlight = Boolean(targetRect && viewport.w >= 768);
  const pathD = buildSpotlightPath(viewport.w, viewport.h, showSpotlight ? targetRect : null);

  return (
    <Portal>
      <style>{CSS}</style>
      <div className="ot-overlay" role="presentation">
        <svg
          className="ot-svg"
          viewBox={`0 0 ${viewport.w} ${viewport.h}`}
          preserveAspectRatio="none"
          onClick={() => finishTour(false)}
          aria-hidden="true"
        >
          <path d={pathD} fill="rgba(5, 7, 11, 0.72)" fillRule="evenodd" />
        </svg>

        {showSpotlight && (
          <div
            className="ot-ring"
            aria-hidden="true"
            style={{
              top: Math.max(4, targetRect.top - SPOT_PAD),
              left: Math.max(4, targetRect.left - SPOT_PAD),
              width: Math.min(viewport.w - 8, targetRect.width + SPOT_PAD * 2),
              height: Math.min(viewport.h - 8, targetRect.height + SPOT_PAD * 2),
            }}
          />
        )}

        <div
          ref={cardRef}
          className="ot-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ot-dialog-title"
          style={{
            top: cardPos.top,
            left: cardPos.left,
            width: cardPos.width,
          }}
        >
          <div className="ot-progress-track" aria-hidden="true">
            <div className="ot-progress-fill" style={{ width: `${pct}%` }} />
          </div>

          <div className="ot-head">
            <div className="ot-icon" aria-hidden="true">
              <Icon size={17} />
            </div>
            <div>
              <div className="ot-step-meta">
                {activeTour.label} · {stepIdx + 1} of {steps.length}
              </div>
              <h2 id="ot-dialog-title" className="ot-title">
                {step.title}
              </h2>
            </div>
            <button
              type="button"
              className="ot-close"
              onClick={() => finishTour(false)}
              aria-label="Skip walkthrough"
              title="Skip (Esc)"
            >
              <X size={15} />
            </button>
          </div>

          <p className="ot-body">{step.body}</p>

          {step.shortcut && <div className="ot-shortcut">Shortcut: {step.shortcut}</div>}

          <div className="ot-foot">
            <button
              type="button"
              className="ot-btn ot-btn-ghost"
              onClick={() => finishTour(false)}
            >
              Skip
            </button>

            <div className="ot-actions">
              {!isFirst && (
                <button
                  type="button"
                  className="ot-btn ot-btn-sec"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                >
                  <ArrowLeft size={13} />
                  Back
                </button>
              )}

              {isLast ? (
                <>
                  {activeTour.isWorkspace && (
                    <button
                      type="button"
                      className="ot-btn ot-btn-sec"
                      onClick={() => finishTour(true)}
                    >
                      Add account
                    </button>
                  )}
                  <button
                    type="button"
                    className="ot-btn ot-btn-primary"
                    onClick={() => finishTour(false)}
                  >
                    {activeTour.isWorkspace ? 'Get started' : 'Got it'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="ot-btn ot-btn-primary"
                  onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                >
                  Next
                  <ArrowRight size={13} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
