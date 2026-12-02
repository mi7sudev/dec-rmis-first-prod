"use client";

// ============================================================================
// RMIS — The auto-recovery circuit breaker (shared law, pass 2026-11-24b).
//
// The machine: an error boundary may attempt recovery on its own, but a
// DETERMINISTIC error would otherwise bounce (or reload) forever — so the
// attempts are budgeted: at most `maxAttempts` inside a sliding `windowMs`
// window, tracked in sessionStorage (per tab), each attempt firing after
// `delayMs`. Beyond the budget the manual path (buttons the boundary already
// renders) is the only way forward — exactly as before.
//
// WHY THIS MODULE EXISTS: error.tsx and global-error.tsx carried the same
// breaker as two copy-pasted effects whose constants had drifted (30 s /
// 1.5 s route-level vs 60 s / 2.0 s shell-level) under a comment claiming
// "the same guard". The drift is now DATA — one module, two call sites, and
// the two different windows are explicit named decisions (a route re-render
// is cheap and safe to retry briskly; a full shell reload is expensive and
// must pace itself). This is machine #27 in src/lib/state-machines.ts —
// change behavior here, not in the boundaries.
//
// CONTRACT (preserved byte-for-byte from the previous in-file versions):
//   · same sessionStorage keys ("rmis.error-autoreset" /
//     "rmis.global-error-reload") — budgets already on disk keep working.
//   · storage-unavailable → the hook silently stays on the manual path
//     (never throws, never auto-recovers).
//   · the effect runs once per error; the recovery callback is read through
//     a latest-ref so its identity can never re-arm the budget.
// ============================================================================

import { useEffect, useRef, useState } from "react";

export type AutoRecoveryOptions = {
  /** The thrown error — re-arming on a NEW error is correct; on the same one is not. */
  error: Error & { digest?: string };
  /** sessionStorage key (per tab, per breaker). */
  storageKey: string;
  /** Sliding window that bounds the attempts (ms). */
  windowMs: number;
  /** Maximum auto attempts inside the window before the manual-only state. */
  maxAttempts: number;
  /** Delay before the recovery action fires (ms). */
  delayMs: number;
  /** The recovery action — reset() for route errors, reload for shell crashes. */
  recover: () => void;
  /** Surface the error for ops (the console is what a staff report quotes). */
  onError?: (error: Error) => void;
};

export function useAutoRecovery(options: AutoRecoveryOptions): { autoPending: boolean } {
  const { error, storageKey, windowMs, maxAttempts, delayMs } = options;
  const [autoPending, setAutoPending] = useState(false);

  // Latest-ref pattern, effect-owned (react-hooks/refs: refs are written
  // AFTER render commit, never during render): recover/onError may be inline
  // closures at the call site; their identity must never re-run the budget
  // effect. This update effect is declared FIRST, so the refs are fresh by
  // the time the scheduling effect below reads them.
  const recoverRef = useRef(options.recover);
  const onErrorRef = useRef(options.onError);
  useEffect(() => {
    recoverRef.current = options.recover;
    onErrorRef.current = options.onError;
  });

  useEffect(() => {
    onErrorRef.current?.(error);

    try {
      const now = Date.now();
      const raw = sessionStorage.getItem(storageKey);
      const stamps: number[] = raw ? JSON.parse(raw) : [];
      const recent = stamps.filter((ts) => now - ts < windowMs);
      if (recent.length >= maxAttempts) return; // budget exhausted — manual-only
      recent.push(now);
      sessionStorage.setItem(storageKey, JSON.stringify(recent));
      setAutoPending(true);
      const t = window.setTimeout(() => recoverRef.current(), delayMs);
      return () => window.clearTimeout(t);
    } catch {
      /* storage unavailable — stay on the manual path */
    }
  }, [error, storageKey, windowMs, maxAttempts, delayMs]);

  return { autoPending };
}
