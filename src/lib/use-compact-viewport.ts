"use client";

// ============================================================================
// RMIS — compact-viewport hook (2026-11-25 mobile-monitor pass).
// One media-query seam for the admin tables' phone compaction: at Tailwind's
// `sm` boundary (<640px) the DataLedger mounts auto-hide secondary columns
// and pins the primary identity column left, so a phone shows the columns
// that matter without hunting a horizontal scrollbar. useSyncExternalStore
// keeps the subscribe/dispose contract explicit (no effect churn per render).
// SSR renders desktop (false) — the grid then re-renders compact on the
// client's first paint, matching the max-sm: CSS utilities used alongside.
// ============================================================================

import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 639.5px)";

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

export function useCompactViewport(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(QUERY).matches : false),
    () => false
  );
}
