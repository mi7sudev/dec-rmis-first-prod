"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// ============================================================================
// RMIS — Settings page shell (Task 29). The 240px left column carries the
// section nav card plus the active tab's rail content (filters / compact
// stat ledger); the right column is the tab's body. The Audit tab keeps its
// established rail (AuditSummaryRail); every other tab joins the Users-page
// registry anatomy (user direction: filters and cards left, table right).
// Sticky behavior + column tracks match the pre-Task-29 layout 1:1.
//
// 2026-11-25 mobile pass (user: "i will be monitoring from my mobile device")
// — `railAfterOnMobile` serves tabs whose rail is STATS, not filters (the
// audit tab): on a phone the stat rail used to push the ledger ~400px down
// the page before the toolbar was even reached. With the flag, the rail
// reads AFTER the tab body on phones (nav → toolbar → detections → ledger →
// rail) while desktop keeps the sticky left column 1:1. The rail node renders
// twice behind opposite breakpoints — the rail cards are pure props-driven
// renders (no fetches, no local state), so the two mounts can never desync.
// ============================================================================

export function SettingsShell({
  nav,
  rail,
  children,
  railAfterOnMobile = false,
}: {
  nav: ReactNode;
  rail?: ReactNode;
  children: ReactNode;
  railAfterOnMobile?: boolean;
}) {
  if (rail && railAfterOnMobile) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr] lg:items-start">
        {/* Left column at desktop: nav + rail (the rail node hidden on
            phones — its twin renders after the body below). */}
        <div className="flex min-w-0 flex-col gap-2 lg:sticky lg:top-6">
          {nav}
          <div className="hidden lg:flex lg:min-w-0 lg:flex-col lg:gap-2">{rail}</div>
        </div>
        <div className="min-w-0">{children}</div>
        {/* Phone: the stat rail after the ledger (display-none at lg — not a
            grid item, so the desktop placement above is untouched). */}
        <div className="flex min-w-0 flex-col gap-2 lg:hidden">{rail}</div>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr] lg:items-start">
      <div className={cn("flex min-w-0 flex-col gap-2", "lg:sticky lg:top-6")}>
        {nav}
        {rail}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
