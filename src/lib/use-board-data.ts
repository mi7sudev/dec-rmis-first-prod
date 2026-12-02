"use client";

// ============================================================================
// RMIS — the ONE board-data hook (§13 board contract, 2026-11-28 deepening).
//
// The board-loader seam. Every data board used to hand-roll the same
// discipline around its fetcher: the data/error/syncing state trio, the
// loud-vs-silent split (a LOUD failure surfaces the error; a SILENT failure
// — poll tick or focus refetch — keeps the last good data, per the §13
// polling contract "a silent failure never wipes visible rows"), the mount
// fetch, and the shared silent poll. ~19 loaders re-typed that discipline;
// the variance between them was NOT in the discipline — it was in
// presentation (ErrorCard vs toast vs inline) and a few deliberate extras
// (public-landing's JSON-diff skip, recruitment's vacancy snapshot,
// contact-requests' loud-wipe-to-[]).
//
// This hook owns the UNIFORM discipline behind a small interface and takes
// a pure fetcher as the only caller-specific part:
//
//   const { data, error, syncing, load } = useBoardData({
//     fetch: () => apiFetch<AnnouncementWire[]>("/api/announcements"),
//     failureMessage: "Unable to load announcements",
//     pollMs: 60_000,        // cadence law (see use-silent-poll); omit = load once
//   });
//
// LAWS (data, not options — boards that deliberately deviate stay hand-rolled):
//   • success            → data replaced, error cleared. Clear-on-success is
//                          the law: fresh data must never stay hidden behind
//                          a stale error card (fixes analytics, whose clone
//                          cleared the error only on LOUD entries, so a
//                          silent success after a loud failure kept the
//                          ErrorCard up over fresh rows).
//   • silent failure     → data and error untouched (keep-last-good).
//   • loud failure       → error = errorMessage(e, failureMessage); data
//                          untouched (the board decides wipe semantics —
//                          contact-requests' deliberate loud-wipe stays in
//                          its own loader).
//   • mount              → one loud load on mount (and whenever the fetcher
//                          identity changes — filter-dependent fetchers
//                          re-arm automatically, same loader-ref law as
//                          useSilentPoll).
//   • poll/focus         → useSilentPoll at pollMs; omitting pollMs skips the
//                          interval but KEEPS the refetch-on-focus (part of
//                          the §13 board discipline, not an option).
//
// Adopted (2026-11-28): applicant/announcements-panel, analytics. Deliberate
// exceptions that keep their own loaders: public-landing + job-posting-detail
// (JSON-diff skip), recruitment (vacancy snapshot side-effect),
// contact-requests (loud-wipe law), review-queue (badge delay), and the
// toast-on-error boards (presentation lives with them).
// ============================================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/client";
import { useSilentPoll } from "@/lib/use-silent-poll";

export function useBoardData<T>(opts: {
  /** Pure fetcher — the ONLY caller-specific part. Read through a ref, so
   *  inline/filter-dependent fetchers never re-arm the poller. */
  fetch: () => Promise<T>;
  /** Fallback message when the failure carries no usable Error message. */
  failureMessage: string;
  /** Cadence-law poll in ms (see use-silent-poll's table). Omit = no
   *  interval (the refetch-on-focus stays armed either way). */
  pollMs?: number;
  /** Default true. False suspends the poll without unmounting it. */
  enabled?: boolean;
}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const fetchRef = useRef(opts.fetch);
  useEffect(() => {
    fetchRef.current = opts.fetch;
  });

  const load = useCallback(async (silent = false) => {
    setSyncing(true);
    try {
      const next = await fetchRef.current();
      setData(next);
      setError(null);
    } catch (e) {
      // §13 polling contract — a silent failure keeps the last good data AND
      // the error surface untouched; only a LOUD failure surfaces the error.
      if (!silent) setError(errorMessage(e, opts.failureMessage));
    } finally {
      setSyncing(false);
    }
  }, [opts.failureMessage]);

  // Mount fetch (loud) — re-runs when the fetcher identity changes.
  useEffect(() => {
    void load();
  }, [load]);

  // Poll + focus refetch. Hooks are unconditional (rules of hooks); the
  // enabled gate suspends the interval when pollMs is omitted — the focus
  // refetch stays armed either way (§13 discipline).
  useSilentPoll({
    intervalMs: opts.pollMs ?? 30_000,
    load,
    enabled: opts.pollMs != null && (opts.enabled ?? true),
  });

  return { data, error, syncing, load };
}
