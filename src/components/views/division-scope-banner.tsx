"use client";

// ============================================================================
// RMIS — Division scope banner (2026-11-25 officers pass). Rendered on the
// staff list surfaces a division-scoped officer can reach (review queue,
// candidates registry, recruitment). Explains WHY the list is narrower than
// an evaluator's — the officer belongs to one division, so only that
// division's postings, applicants and applications are shown. Renders
// nothing for unscoped sessions (system tiers, unrestricted officers).
// ============================================================================

import { MapPin } from "lucide-react";
import { useSession } from "@/components/session-provider";
import { isSystemRoleKey } from "@/lib/capabilities";
import { divisionLabel } from "@/lib/router";

export function DivisionScopeBanner({ className = "" }: { className?: string }) {
  const { user } = useSession();
  if (!user || isSystemRoleKey(user.role) || !user.division) return null;
  return (
    <div
      role="note"
      aria-label="Division scope notice"
      className={`flex items-center gap-2 rounded-xl border border-border/70 bg-fog/60 px-3.5 py-2 text-[13px] text-stone ${className}`}
    >
      <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-metric-blue" />
      <span>
        <span className="font-medium text-ink">Division view:</span>{" "}
        {divisionLabel(user.division)} — only this division&apos;s postings and
        the applicants behind them are shown.
      </span>
    </div>
  );
}
