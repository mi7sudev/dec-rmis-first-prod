"use client";

// ============================================================================
// RMIS — the ONE silent-poll hook (spec §13, machine pass 2026-11-19).
//
// Owns the three concerns every data poller used to hand-roll (11 separate
// setInterval effects drifted across 15s/20s/30s cadences, four different
// focus-refresh implementations, one double-fire bug):
//
//   1. interval       — calls the loader with `silent=true` on the cadence law
//                       below; a tick landing on a HIDDEN tab is skipped
//                       (panels pause with the browser, nothing piles up);
//   2. focus refetch  — via useFocusRefresh: returning to the foreground
//                       refetches immediately, foreground-return only, 5 s
//                       dedupe so a focus event right after a poll never
//                       double-hits the API;
//   3. loader identity — the loader is read through a ref, so callers may
//                       pass unstable (inline) or filter-dependent loaders
//                       without re-arming the interval.
//
// Keep-last-good on failure is the LOADER's job (§13 polling contract: a
// silent failure never wipes visible rows; a loud failure renders an
// ErrorCard). Initial fetches stay in the caller's mount/filter effects.
//
// CADENCE LAW (whole app — new pollers must fit this table):
//   15 s          evaluator review queue + applicant home (live pipelines
//                 people act on right now)
//   30 s          every other staff/public data board
//   60 s          session heartbeat (session-provider — bespoke hook)
//   adaptive 20s/5s  connection-watch health probe (bespoke hook)
// ============================================================================

import { useCallback, useEffect, useRef } from "react";
import { useFocusRefresh } from "@/lib/use-focus-refresh";

export function useSilentPoll(opts: {
  intervalMs: number;
  /** Loader called as `load(true)` on every tick / focus refetch. */
  load: (silent: boolean) => void;
  /** Default true. False suspends the poll without unmounting it. */
  enabled?: boolean;
}) {
  const { intervalMs, load, enabled = true } = opts;

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => {
      if (!document.hidden) void loadRef.current(true);
    }, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, enabled]);

  useFocusRefresh(
    useCallback(() => {
      if (!document.hidden) void loadRef.current(true);
    }, [])
  );
}
