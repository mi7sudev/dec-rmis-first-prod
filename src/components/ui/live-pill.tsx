"use client";

// ============================================================================
// RMIS — the Live chip (2026-11-25 realtime pass). The connection truth for
// every realtime console: a pulsing emerald dot + "Live" while the audit-hub
// socket is up, a quiet gray "Reconnecting" while it isn't — a gray chip
// beats a green lie. aria-live polite so screen readers hear the transition
// without the frame chatter (the chip never announces individual events).
// ============================================================================

import { cn } from "@/lib/utils";

export function LivePill({ live, className }: { live: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-white px-2.5 py-1 text-[11px] font-semibold tracking-wide",
        live ? "text-emerald-700" : "text-stone",
        className
      )}
      aria-live="polite"
    >
      <span
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          live ? "bg-emerald-500 animate-pulse" : "bg-ash"
        )}
        aria-hidden
      />
      {live ? "Live" : "Reconnecting"}
    </span>
  );
}
