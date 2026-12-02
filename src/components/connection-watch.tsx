"use client";

// ============================================================================
// RMIS — Connection watch (user QA 2026-11: "the preview died" repeatedly).
// The server keeps running while the BROWSER-side session (preview panel,
// tunnel, stale tab) loses the backend. This component watches /api/health
// from inside the page so a dead connection becomes VISIBLE and self-heals.
//
// THE MACHINE (explicit — machine pass 2026-11-19):
//
//   state      failCount  event            → next state / effect
//   ─────────  ─────────  ───────────────  ─────────────────────────────────
//   ok         0..1       probe ok         stay ok            · poll 20 s
//   ok         ≥2         probe fail       offline            · pill "Connection lost", poll 5 s
//   offline    any        probe ok         recovered          · pill "Back online", countdown 3 → 0 → reload
//   offline    any        probe fail       stay offline       · poll 5 s
//   recovered  any        probe ok         stay recovered     · countdown owns the transition (the old
//                                                           machine flipped back to ok mid-countdown,
//                                                           unmounting the pill and leaving an
//                                                           UNCANCELLABLE reload running — fixed)
//   recovered  any        probe fail       offline            · countdown cancelled (reloading into a
//                                                           dead server would land on a browser
//                                                           error page; the pill is the truthful state)
//   recovered  —          "Cancel" tap     ok                 · no reload, calm cadence resumes
//
// Deliberately passive while ok: no banners, no reloads, nothing that can
// surprise a working session. A background tab is exactly where preview
// sessions die unnoticed — the watch re-probes immediately on return to the
// foreground with a fresh failure budget.
// ============================================================================

import { useEffect, useRef, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";

type Phase = "ok" | "offline" | "recovered";

const OK_POLL_MS = 20_000;
const FAIL_POLL_MS = 5_000;
const FAILS_TO_DECLARE = 2;
const RELOAD_COUNTDOWN_S = 3;

export default function ConnectionWatch() {
  const [phase, setPhase] = useState<Phase>("ok");
  const [countdown, setCountdown] = useState<number | null>(null);
  // The ref is the machine's live state for the probe loop (defined once at
  // mount); `transition` keeps it and the rendered mirror in lockstep — the
  // ref is never written during render.
  const phaseRef = useRef<Phase>("ok");
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;

    const clear = () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
    const schedule = (ms: number) => {
      clear();
      timer = window.setTimeout(() => void tick(), ms);
    };

    let failCount = 0;

    const transition = (next: Phase) => {
      phaseRef.current = next;
      setPhase(next);
    };

    const tick = async () => {
      if (!alive) return;
      let ok = false;
      try {
        // 2026-11-30 — probe deadline: a probe that never answers used to
        // freeze the whole state machine on this await (no failure counted,
        // no offline declared). 8s sits under both cadences (20s/5s), so a
        // hung probe now resolves as a failure the machine can act on.
        const res = await fetch("/api/health", {
          cache: "no-store",
          signal: AbortSignal.timeout(8_000),
        });
        // 2026-11-26 — a 403 here is the Phase 4 blocklist refusal (handleApi
        // refuses a blocked source BEFORE the health handler runs). The SERVER
        // answered, so the backend is alive — counting it as a failure would
        // show a blocked visitor the "Connection lost" pill and then reload
        // them into the same refusal forever. Only a real outage (network
        // error / 5xx) trips the offline machine.
        ok = res.ok || res.status === 403;
      } catch {
        ok = false;
      }
      if (!alive) return;
      if (!ok) {
        failCount += 1;
        // A failure during the recovery countdown cancels the pending reload.
        if (phaseRef.current === "recovered") {
          setCountdown(null);
          transition("offline");
          wasOfflineRef.current = true;
          schedule(FAIL_POLL_MS);
          return;
        }
        if (failCount >= FAILS_TO_DECLARE) {
          wasOfflineRef.current = true;
          transition("offline");
        }
        schedule(FAIL_POLL_MS);
      } else {
        // During the recovery countdown the transition to ok belongs to the
        // countdown (reload or Cancel) — the probe only keeps watching.
        if (phaseRef.current === "recovered") {
          schedule(OK_POLL_MS);
          return;
        }
        if (wasOfflineRef.current) {
          wasOfflineRef.current = false;
          failCount = 0;
          transition("recovered");
          setCountdown(RELOAD_COUNTDOWN_S);
          // Keep polling on the calm cadence in case the user cancels the
          // reload — the watch must stay live either way.
          schedule(OK_POLL_MS);
          return;
        }
        failCount = 0;
        transition("ok");
        schedule(OK_POLL_MS);
      }
    };

    schedule(OK_POLL_MS);

    // A background tab is exactly where preview sessions die unnoticed —
    // re-check immediately on return to the foreground.
    const onVisible = () => {
      if (!document.hidden) {
        failCount = 0; // foreground return gets a fresh failure budget
        void tick();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      alive = false;
      clear();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Recovery countdown → one guarded reload (only after a REAL outage).
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      window.location.reload();
      return;
    }
    const t = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);

  if (phase === "ok") return null;

  const offline = phase === "offline";

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 left-1/2 z-[80] -translate-x-1/2 lg:bottom-4"
    >
      <div
        role="status"
        className={`flex min-h-[44px] items-center gap-3 rounded-full px-5 py-2.5 text-sm font-medium text-white shadow-[0_12px_32px_-12px_rgba(4,26,46,0.55)] ${
          offline ? "bg-[#b42318]" : "bg-[#047857]"
        }`}
      >
        {offline ? (
          <>
            <WifiOff className="size-4 shrink-0" aria-hidden />
            <span>Connection lost — watching for the server…</span>
            <RefreshCw className="size-4 shrink-0 animate-spin" aria-hidden />
          </>
        ) : (
          <>
            <span>Back online — reloading in {countdown ?? 0}s</span>
            <button
              type="button"
              onClick={() => {
                setCountdown(null);
                phaseRef.current = "ok";
                setPhase("ok");
              }}
              className="ml-1 inline-flex min-h-[32px] items-center rounded-full border border-white/50 px-3 text-xs font-semibold transition-colors hover:bg-white/15"
            >
              Cancel
            </button>
          </>
        )}
      </div>
    </div>
  );
}
