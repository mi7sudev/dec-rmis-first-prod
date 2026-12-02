"use client";

// ============================================================================
// RMIS — Guided onboarding tour (QA 2026-02, applicant module item 1).
// A dependency-free spotlight walkthrough for first-time users: a welcome
// dialog offers "Start the guided tour" or "Skip", then each step spotlights
// a page element ([data-tour] hooks) with a coach card (Back / Next / Skip).
// Dismissal persists to localStorage so the tour never nags again. The
// spotlight uses the classic box-shadow cutout: one absolutely-positioned
// ring element casts the dim over the rest of the page, so no second
// backdrop layer is needed and the target stays fully interactive-looking.
// Task 20 — steps whose target is missing or display:none at the current
// viewport (the home's Job Openings pane is desktop-only now) are skipped
// automatically instead of spotlighting empty space.
// Task 15 — the spotlight ring + coach card now render through a PORTAL to
// document.body. Below lg the workspace shell wraps pages in a
// PullToRefresh scroller whose inner layer carries will-change:transform —
// that turns the layer into a CONTAINING BLOCK for position:fixed, so the
// spotlight/coach silently anchored to it (the coach landed ~1800px above
// the viewport on the profile page's phone layout). Portaling to body
// anchors both elements to the real viewport on every screen; the welcome
// dialog was already safe (Radix portals its own overlay).
// Task 88 — nudge mode: `autoStart` skips the welcome dialog and opens the
// spotlight straight away (for context-triggered reminders such as the
// "all sections done → Mark Profile as Complete" nudge), and `persist`
// selects where dismissal is remembered: "local" (default — never show
// again, the classic walkthrough) or "session" (remind once per browser
// session until the triggering condition clears — a nudge may legitimately
// need to resurface on the next visit if the action was skipped).
// Task 41 (user direction — the enterprise product-tour pass, cf. online
// banking / crypto onboarding): the tour engine grew the four capabilities
// the applicant walkthrough needs —
//   1. ROUTE STEPS (`route`): a step can navigate the SPA to another hash
//      view before spotlighting. The engine navigates (lib/router), then
//      POLLS for the step's target (the view must mount + fetch first);
//      the coach card stays hidden while waiting and the skip logic holds
//      off, so a slow fetch never skips a step that would have appeared.
//      8 s without the target → the normal skip path takes over.
//   2. SELECTORLESS STEPS: `selector` is optional — a step without one
//      renders the coach card centered (modal style). This carries the
//      walkthrough's SAMPLE steps, which preview surfaces the user may not
//      have yet (no applications, no postings) — the tour shows the actual
//      visual regardless of account state.
//   3. RICH VISUALS (`visual` + `wide`): a step can embed a ReactNode —
//      the walkthrough mounts faithful sample cards (real Badge + real
//      JourneyStepper with mock data) inside the coach card, so "the tour
//      displays the actual visual of what will actually happen".
//   4. ON-DEMAND START (`startEvent`): a window CustomEvent that restarts
//      the tour from step 1, clearing the dismissal for the session — the
//      "Replay the guided tour" button in the Application Process modal
//      dispatches it.
//   Plus two quiet correctness fixes that fall out of the above:
//   · MULTI-COPY TARGETS: targets are resolved with querySelectorAll +
//     first-VISIBLE match, not querySelector — the applications rail
//     renders a desktop and a mobile copy of the same [data-tour] hook,
//     and the old first-match lookup could pin the hidden copy.
//   · MUTUAL EXCLUSION: a module-level registry of live tours; an instance
//     that wants to start while another tour is active (the global
//     walkthrough navigating onto the profile page while the profile nudge
//     mounts) DEFERS until the active one ends, instead of stacking two
//     spotlights. Deferred tours that get unmounted while waiting simply
//     never show (nothing is persisted), which is the correct outcome.
// Task 42 (user report: the centered sample card reads "too thin" on
// phones) — the coach card grew the enterprise anatomy the walkthrough's
// sample steps were missing:
//   · CENTERED WIDTH FIX: the modal-style (selectorless) card had NO
//     explicit width — a position:fixed element shrink-wraps against the
//     available space its left:50% offset leaves, which capped the card at
//     ~50vw and squeezed Step 4's sample to a sliver on phones. The width
//     is now CSS-driven min(px, 100vw - gutters) — wide on desktop, nearly
//     edge-to-edge with 16px margins on phones, and rotation-safe (min()
//     re-resolves without a re-render).
//   · SEGMENTED PROGRESS: a hairline bar row under the step counter — one
//     segment per step, brand fill for past, stretched segment for active,
//     divider gray ahead — the at-a-glance position cue every product tour
//     (banking/crypto onboarding) carries.
//   · QUICK-DISMISS X: a corner close beside the step counter (the footer
//     Skip stays); Back/Next ride a hairline footer divider, stepped up to
//     40px targets with 13px labels.
// ============================================================================

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Compass, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { navigate } from "@/lib/router";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type TourStep = {
  /** CSS selector of the element to spotlight (e.g. `[data-tour="apply-now"]`).
   *  Optional — a selectorless step renders the coach card centered (the
   *  walkthrough's sample-preview steps). Multiple matches (a hook rendered
   *  per breakpoint) resolve to the first VISIBLE one. */
  selector?: string;
  /** Hash VIEW to navigate to before spotlighting (e.g. "profile"). The
   *  engine waits for the selector to appear after the navigation; only
   *  meaningful together with `selector`. */
  route?: string;
  title: string;
  body: string;
  /** Rich sample content rendered inside the coach card below the body —
   *  the tour's own preview of the surface (mock cards with real parts). */
  visual?: ReactNode;
  /** Wider coach card for steps carrying visuals (clamped to the viewport). */
  wide?: boolean;
};

type Rect = { top: number; left: number; width: number; height: number };

const PAD = 8;

// ── Mutual exclusion (Task 41) ──────────────────────────────────────────────
// Every live tour instance registers its id here while it is showing
// (welcome dialog or spotlight). A second tour that boots while the set is
// non-empty defers until "ended" fires, instead of stacking two spotlights.
const activeTours = new Set<number>();
let tourIdSeq = 0;
const tourEndedListeners = new Set<() => void>();
function notifyTourEnded() {
  tourEndedListeners.forEach((l) => l());
}

/** First VISIBLE match of a selector — an element hidden by the viewport
 *  breakpoint (display:none) has no client rects and never spotlights. */
function firstVisible(selector: string): Element | null {
  const nodes = document.querySelectorAll(selector);
  for (const node of nodes) {
    if (node.getClientRects().length > 0) return node;
  }
  return null;
}

/** Current hash VIEW (the segment lib/router parses), for route-step compares. */
function currentHashView(): string {
  if (typeof window === "undefined") return "home";
  return window.location.hash.replace(/^#\/?/, "").split("?")[0] || "home";
}

export default function OnboardingTour({
  steps,
  storageKey,
  title = "Welcome!",
  description,
  autoStart = false,
  persist = "local",
  startEvent,
}: {
  steps: TourStep[];
  /** Dismissal flag — once set (any value) the tour never shows again (in
   *  the storage chosen by `persist`). */
  storageKey: string;
  title?: string;
  description: string;
  /** Nudge mode — skip the welcome dialog and open the spotlight directly. */
  autoStart?: boolean;
  /** Where dismissal persists: "local" = never again (default),
   *  "session" = once per browser session. */
  persist?: "local" | "session";
  /** Window CustomEvent name that restarts this tour on demand (from step 1,
   *  spotlight straight away) — the replay affordance in the Application
   *  Process modal dispatches it. */
  startEvent?: string;
}) {
  const [phase, setPhase] = useState<"welcome" | "active" | "done">("welcome");
  // One-tick gate: nothing renders until the dismissal check has run. This
  // keeps SSR safe (no window access at render), hides the welcome dialog
  // for the single frame before the check (imperceptible — the component
  // only ever mounts client-side), and lets autoStart open the spotlight
  // without a dialog flash.
  const [checked, setChecked] = useState(false);
  // Task 41 — another tour is showing; hold every pixel until it ends.
  const [deferred, setDeferred] = useState(false);
  // Task 41 — a route step is navigating/waiting for its target to mount.
  const [routing, setRouting] = useState(false);
  // Travel direction of the last Next/Back press — the skip walk continues
  // in that direction so Back never bounces forward. State, not refs: the
  // React-compiler immutability rule forbids mutating values that effects
  // read, and this pair participates in the skip effect.
  const [nav, setNav] = useState<{ dir: 1 | -1; prev: number | null }>({ dir: 1, prev: null });
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [tick, setTick] = useState(0);
  const rafRef = useRef(0);
  const tourIdRef = useRef(++tourIdSeq);
  // Latest steps via ref: callers pass an inline array literal (new identity
  // on every host render — e.g. the applicant home's 30 s poll), and the
  // follow-scroll below must fire on STEP changes only, not on every host
  // re-render, or it would yank the viewport back to the target mid-visit.
  const stepsRef = useRef(steps);
  useEffect(() => {
    stepsRef.current = steps;
  }, [steps]);

  // Register/unregister in the live-tour registry. `isLive` flips only on
  // real boundaries (boot → showing, showing → done) — the welcome→active
  // transition stays "live", so the cleanup's end-notification can never
  // fire mid-tour and wrongly release another tour's deferral.
  const isLive = checked && phase !== "done" && !deferred;
  useEffect(() => {
    if (!isLive) return;
    const id = tourIdRef.current;
    activeTours.add(id);
    return () => {
      if (activeTours.delete(id)) notifyTourEnded();
    };
  }, [isLive]);

  // Deferred boot: re-run the start check when the active tour ends.
  useEffect(() => {
    if (!deferred) return;
    const onEnded = () => {
      if (activeTours.size === 0) setDeferred(false);
    };
    tourEndedListeners.add(onEnded);
    return () => {
      tourEndedListeners.delete(onEnded);
    };
  }, [deferred]);

  // Check the dismissal flag (in the storage chosen by `persist`), then
  // either offer the welcome (default) or — in nudge mode — open the
  // spotlight directly. Re-runs after a deferral clears. A tour that wants
  // to start while ANOTHER tour is live defers instead of stacking.
  // `phase` is read but intentionally not a dependency: a tour that booted
  // while another was live must defer exactly once and then keep its phase.
  // The `checked` gate opens once on mount (client-only by then) so the
  // dismissal read never runs during SSR.
  useEffect(() => {
    setChecked(true);
  }, []);
  useEffect(() => {
    if (!checked || deferred) return;
    if (phase !== "done" && [...activeTours].some((id) => id !== tourIdRef.current)) {
      setDeferred(true);
      return;
    }
    try {
      const store = persist === "session" ? window.sessionStorage : window.localStorage;
      if (store.getItem(storageKey)) {
        setPhase("done");
        return;
      }
    } catch {
      /* storage unavailable — default to showing the tour */
    }
    if (autoStart) setPhase("active");
  }, [checked, deferred, storageKey, persist, autoStart]);

  // Task 41 — on-demand start (replay): jump to step 1 with the spotlight
  // active, bypassing both the dismissal flag and the welcome dialog.
  useEffect(() => {
    if (!startEvent) return;
    const onStart = () => {
      setDeferred(false);
      setNav({ dir: 1, prev: null });
      setIndex(0);
      setTick((t) => t + 1);
      setPhase("active");
    };
    window.addEventListener(startEvent, onStart);
    return () => window.removeEventListener(startEvent, onStart);
  }, [startEvent]);

  const finish = useCallback(() => {
    setPhase("done");
    try {
      const store = persist === "session" ? window.sessionStorage : window.localStorage;
      store.setItem(storageKey, "1");
    } catch {
      /* ignore */
    }
  }, [storageKey, persist]);

  // Task 41 — route steps: navigate, then poll for the target. `routing`
  // keeps the coach card hidden while the view mounts and its data lands;
  // the measure loop re-checks through the same 400 ms cadence once routing
  // clears. ROUTE STEPS ARE OWNED ENTIRELY BY THIS EFFECT — including the
  // timeout path (advance like the skip walk would, or finish). The skip
  // effect below must never judge a route step, because on the render pass
  // where the step activates, `routing` is still false and the target has
  // not mounted yet — the old skip-first ordering hopped straight past every
  // route step to the first selectorless one.
  useEffect(() => {
    if (phase !== "active") {
      setRouting(false);
      return;
    }
    const step = stepsRef.current[index];
    if (!step?.route) {
      setRouting(false);
      return;
    }
    const route = step.route;
    const advance = () => {
      // The route failed to produce its target — walk to the next visible
      // step in the travel direction (never straight back), else finish.
      const visibleAt = (i: number) => {
        const s = stepsRef.current[i];
        if (!s?.selector) return true;
        return !!firstVisible(s.selector);
      };
      const order = nav.dir === 1
        ? stepsRef.current.map((_, i) => i)
        : stepsRef.current.map((_, i) => i).reverse();
      const target = order.find((i) => i !== index && i !== nav.prev && visibleAt(i));
      setNav({ dir: nav.dir, prev: index });
      setRouting(false);
      if (target !== undefined) {
        setIndex(target);
        setTick((t) => t + 1);
      } else {
        finish();
      }
    };
    let cancelled = false;
    setRouting(true);
    const startedAt = Date.now();
    const attempt = () => {
      if (cancelled) return;
      if (currentHashView() !== route) {
        navigate(route);
      }
      const ready = step.selector ? firstVisible(step.selector) : document.body;
      if (ready) {
        if (!cancelled) {
          setRouting(false);
          setTick((t) => t + 1);
        }
        return;
      }
      // 8 s without the target — advance past the step (route ownership).
      if (Date.now() - startedAt > 8000) {
        if (!cancelled) advance();
        return;
      }
      window.setTimeout(attempt, 120);
    };
    attempt();
    return () => {
      cancelled = true;
    };
  }, [phase, index]);

  const measure = useCallback(() => {
    if (phase !== "active" || routing) return;
    const step = steps[index];
    if (!step) return;
    // Selectorless steps (the sample previews) have no box — the centered
    // coach card carries them.
    if (!step.selector) {
      setRect(null);
      return;
    }
    const el = firstVisible(step.selector);
    // Missing OR display:none targets (viewport-dependent sections) have no
    // box to spotlight — fall back to the centered coach card.
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [phase, routing, index, steps]);

  // Re-measure on layout changes while active.
  useEffect(() => {
    if (phase !== "active" || routing) return;
    const schedule = () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    const t = window.setInterval(schedule, 400); // catch layout shifts
    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.clearInterval(t);
    };
  }, [phase, routing, measure, tick]);

  // QA fix — follow the highlighted element. The spotlight is viewport-fixed,
  // so a target below the fold left it parked off-screen with no cue to scroll
  // (most visible on phones, where the applicant-home sections stack). Bring
  // each new step's target into view: centered, smooth unless the user prefers
  // reduced motion. The scroll listener above re-measures along the way, so
  // the spotlight glides with the element instead of jumping. Fires only when
  // the tour activates or the step changes (never on host re-renders).
  useEffect(() => {
    if (phase !== "active" || routing) return;
    const step = stepsRef.current[index];
    if (!step?.selector) return;
    const el = firstVisible(step.selector);
    if (!el) return;
    let raf = 0;
    raf = requestAnimationFrame(() => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({
        block: "center",
        inline: "nearest",
        behavior: reduced ? "auto" : "smooth",
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [phase, routing, index]);

  // Task 20 — skip steps whose [data-tour] target isn't rendered at the
  // current viewport (e.g. the home's Job Openings pane is desktop-only, so
  // on phones that step would spotlight empty space). A hidden/missing
  // target hops to the nearest visible step in the travel direction — never
  // back to the step just left — and the tour ends early when nothing
  // visible remains ahead. Selectorless steps are always "visible"; route
  // steps never reach this walk (the routing effect owns them).
  useEffect(() => {
    if (phase !== "active" || routing) return;
    const step = stepsRef.current[index];
    if (!step) {
      finish();
      return;
    }
    // Route steps are owned by the routing effect above (navigation + poll +
    // timeout advance) — never judge them here; see the ordering note there.
    if (step.route) return;
    const visible = (i: number) => {
      const s = stepsRef.current[i];
      if (!s?.selector) return true;
      return !!firstVisible(s.selector);
    };
    if (visible(index)) return;
    const ordered = nav.dir === 1
      ? stepsRef.current.map((_, i) => i)
      : stepsRef.current.map((_, i) => i).reverse();
    const prev = nav.prev;
    const target = ordered.find((i) => i !== index && i !== prev && visible(i));
    if (target !== undefined) setIndex(target);
    else finish();
  }, [phase, routing, index, finish, tick, nav]);

  if (!checked || phase === "done" || deferred) return null;

  const step = steps[index];
  if (!step) return null;
  const last = index === steps.length - 1;

  // Visible portion of the target, in viewport coordinates. Tall targets —
  // the job board column, the applications rail, the profile navigator —
  // extend past the viewport, and BOTH the spotlight ring and the coach-card
  // placement must reason about what is actually on screen (desktop QA
  // 2026-11: the card used to park at the viewport top ON TOP of the very
  // surface it describes, and the ring spotlighted a mostly-offscreen rect
  // so the dim never read). null when no target is spotlighted.
  const vis = rect
    ? {
        top: Math.max(0, rect.top),
        bottom: Math.min(window.innerHeight, rect.top + rect.height),
        left: Math.max(0, rect.left),
        right: Math.min(window.innerWidth, rect.left + rect.width),
      }
    : null;

  // Coach card placement, in priority order:
  //   1. BELOW the visible target when the card fully fits;
  //   2. ABOVE when it fully fits;
  //   3. DOCKED BESIDE the visible target (right, then left) — tall columns
  //      and full-height rails leave no room above or below, and covering
  //      the spotlighted surface defeats the tour (desktop QA, steps 2-3);
  //   4. Last resort — parked at the viewport top over the target's visible
  //      span (narrow screens where a tall target fills everything).
  // All positions clamp to the viewport with a 16px margin. Visual steps run
  // wider and reserve headroom for their sample. Task 42 — the CENTERED
  // (selectorless) card gets an explicit CSS min() width: without one, the
  // fixed element shrink-wraps against the half-viewport its left:50% leaves
  // available (~50vw — the "too thin" sample card on phones). min() also
  // re-resolves on rotation for free.
  const cardStyle = (() => {
    if (!rect || !vis) {
      return {
        top: "50%",
        left: "50%",
        transform: "translate(-50%,-50%)",
        width: step.wide ? "min(460px, calc(100vw - 32px))" : "min(400px, calc(100vw - 32px))",
      } as React.CSSProperties;
    }
    const CARD_W = Math.min(step.wide ? 430 : 340, window.innerWidth - 32);
    const CARD_H = Math.min(step.wide ? 540 : 310, window.innerHeight - 32);
    const clampX = (x: number) => Math.min(Math.max(16, x), window.innerWidth - CARD_W - 16);
    const clampY = (y: number) => Math.min(Math.max(16, y), window.innerHeight - CARD_H - 16);
    // Horizontally centered over the VISIBLE span of the target.
    const overX = clampX((vis.left + vis.right) / 2 - CARD_W / 2);
    const below = vis.bottom + 12;
    if (below + CARD_H <= window.innerHeight - 16) {
      return { top: below, left: overX, width: CARD_W } as React.CSSProperties;
    }
    const above = vis.top - CARD_H - 12;
    if (above >= 16) {
      return { top: above, left: overX, width: CARD_W } as React.CSSProperties;
    }
    const centerY = clampY((vis.top + vis.bottom) / 2 - CARD_H / 2);
    if (vis.right + 16 + CARD_W <= window.innerWidth - 16) {
      return { top: centerY, left: vis.right + 16, width: CARD_W } as React.CSSProperties;
    }
    if (vis.left - 16 - CARD_W >= 16) {
      return { top: centerY, left: vis.left - CARD_W - 16, width: CARD_W } as React.CSSProperties;
    }
    return { top: 16, left: overX, width: CARD_W } as React.CSSProperties;
  })();

  return (
    <>
      {/* Spotlight + dim + coach card — Task 15: portal to document.body so
          the fixed positioning is viewport-anchored even inside transformed
          ancestors (the mobile PullToRefresh scroller layer). Hidden while a
          route step is still navigating to its target. */}
      {phase === "active" && !routing &&
        createPortal(
          <>
            {step.selector && vis && (
              <div
                className="pointer-events-none fixed z-[70]"
                style={{
                  top: vis.top - PAD,
                  left: vis.left - PAD,
                  width: vis.right - vis.left + PAD * 2,
                  height: vis.bottom - vis.top + PAD * 2,
                  borderRadius: 20,
                  boxShadow: "0 0 0 9999px rgba(31, 32, 37, 0.55), 0 0 0 4px rgba(255,255,255,0.9)",
                  transition: "all 260ms cubic-bezier(0.22,1,0.36,1)",
                }}
                aria-hidden="true"
              />
            )}

            <div
              key={`${index}-${tick}`}
              role="dialog"
              aria-modal="false"
              aria-label={`Tour step ${index + 1} of ${steps.length}: ${step.title}`}
              className="dlg-card-plain fixed z-[71] max-h-[85dvh] animate-in fade-in scroll-thin overflow-y-auto slide-in-from-bottom-2 duration-200 p-5 shadow-e4 sm:p-6"
              style={cardStyle}
            >
              {/* Header — the step counter leads, the quick-dismiss X rides
                  the same line (the footer Skip tour stays as the labelled
                  path out; the X is the corner affordance product tours
                  carry). */}
              <div className="flex items-center justify-between gap-3">
                <p className="eyebrow">
                  Step {index + 1} of {steps.length}
                </p>
                <button
                  type="button"
                  onClick={finish}
                  aria-label="End the guided tour"
                  className="tap-44 -mr-1.5 -mt-1 grid h-7 w-7 place-items-center rounded-md text-stone transition-colors hover:bg-fog hover:text-ink"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {/* Segmented progress (Task 42) — one hairline per step: past
                  steps hold a muted brand fill, the ACTIVE step runs double
                  width in full brand, upcoming stay divider gray. The
                  at-a-glance position cue every enterprise product tour
                  carries. */}
              <div className="mt-2.5 flex items-center gap-1" aria-hidden="true">
                {steps.map((_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "h-1 rounded-full transition-all duration-300",
                      i === index ? "flex-[2] bg-primary" : i < index ? "flex-1 bg-primary/40" : "flex-1 bg-divider"
                    )}
                  />
                ))}
              </div>
              <h2 className="mt-3 text-[17px] font-medium leading-snug text-ink">{step.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-body-gray">{step.body}</p>
              {step.visual && (
                <div className="mt-4" aria-hidden="true">
                  {step.visual}
                </div>
              )}
              {/* Footer — actions ride a hairline divider so the sample card
                  above reads as content, not as chrome. */}
              <div className="mt-5 flex items-center justify-between gap-2 border-t border-divider pt-4">
                <button
                  type="button"
                  onClick={finish}
                  className="tap-44 min-h-[36px] text-[13px] text-stone underline underline-offset-2 hover:text-ink"
                >
                  Skip tour
                </button>
                <div className="flex items-center gap-2">
                  {index > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setNav({ dir: -1, prev: index });
                        setIndex((i) => Math.max(0, i - 1));
                        setTick((t) => t + 1);
                      }}
                      className="dlg-ghost tap-44 min-h-[40px] px-4 text-[13px]"
                    >
                      Back
                    </button>
                  )}
                  <button
                    type="button"
                    autoFocus
                    onClick={() => {
                      if (last) finish();
                      else {
                        setNav({ dir: 1, prev: index });
                        setIndex((i) => i + 1);
                        setTick((t) => t + 1);
                      }
                    }}
                    className="dlg-cta tap-44 min-h-[40px] px-5 text-[13px] font-medium"
                  >
                    {last ? "Finish" : "Next"}
                  </button>
                </div>
              </div>
            </div>
          </>,
          document.body
        )}

      {/* Welcome dialog */}
      <Dialog
        open={phase === "welcome"}
        onOpenChange={(open) => {
          if (!open) finish(); // dismissed via X / outside click = skip
        }}
      >
        <DialogContent className="dlg-card-plain sm:max-w-md" ariaLabel={title}>
          <DialogHeader>
            <div className="mb-1 flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-cloud text-metric-blue">
                <Compass className="h-5 w-5" aria-hidden="true" />
              </span>
              <DialogTitle className="text-2xl font-medium leading-[1.1] text-ink">{title}</DialogTitle>
            </div>
            <DialogDescription className="text-sm leading-relaxed text-body-gray">
              {description}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:flex-col sm:gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => setPhase("active")}
              className="dlg-cta min-h-[44px] w-full px-5 py-2.5 text-sm font-medium"
            >
              Start the guided tour
            </button>
            <button
              type="button"
              onClick={finish}
              className="dlg-ghost min-h-[44px] w-full px-5 py-2.5 text-sm"
            >
              Skip tour
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
