"use client";

// ============================================================================
// RMIS — Application history drawer (right panel listing EVERY application)
// as the reui c-item-10 application card. QA 2026-10-21 (user directive):
// opened by the rail header's "View All" pill. 2026-11-23 (user directive):
// the home hero's pill becomes "View All Applications" and opens this same
// right-side drawer, and the row list is REBUILT on the reui c-item-10
// pattern (`bunx --bun shadcn@latest add @reui/c-item-10` — the user then
// re-confirmed "i want the exact same ui as this for the application card").
// 2026-11-24 (user directive): the card itself is EXTRACTED into the shared
// applicant/application-item-card.tsx so the MOBILE rail's cards render the
// exact same c-item-10 card ("update the application cards on mobile view to
// have that new application card that we have on desktop view") — the drawer
// just maps the list onto it now. The mapping note lives with the card.
// The old accordion rows + in-place c-timeline-3 expansion are RETIRED —
// the c-stepper-7 footer carries the Submitted → Under Review → Decision
// story on the card itself.
// ============================================================================

import { Briefcase, X } from "lucide-react";
import { Drawer } from "@/components/motion/drawer";
import { EmptyState } from "@/components/ui/shell";
import { ApplicationsArt } from "@/components/ui/empty-illustrations";
import { type ApplicationWire, navigate } from "@/lib/router";
import { ApplicationItemCard } from "@/components/views/applicant/application-item-card";

/** "Application History" drawer — opened by the home hero's "View All
 *  Applications" pill (desktop, 2026-11-23 user directive) and the rail
 *  header's "View All" pill (mobile). Lists EVERY application on record,
 *  newest first (the caller passes the list pre-sorted), as reui c-item-10
 *  application cards (shared ApplicationItemCard — footer = the c-stepper-7
 *  "Application Step"). "Open" hands the application to the caller's §7.7
 *  detail modal (onOpen); the drawer stays mounted underneath (modal
 *  z-[100] over drawer z-50) so closing the modal returns to the list.
 *  Empty records render the quiet EmptyState with the Browse Positions CTA
 *  (the hero pill is always visible, so an applicant without applications
 *  can still land here). The header runs a size smaller on phones (user
 *  directive: "too big on mobile", tightened twice — hairline padding, 14px
 *  title, 10px meta, 28px close) and keeps the sm+ scale on larger panels.
 *  beui motion/drawer vendored for the panel (focus trap, Escape/backdrop
 *  dismiss, body-scroll lock included). */
export function ApplicationsHistoryDrawer({
  open,
  onOpenChange,
  apps,
  onOpen,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  apps: ApplicationWire[];
  /** Open the §7.7 application detail modal for a card's "Open" action. */
  onOpen?: (app: ApplicationWire) => void;
}) {
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      side="right"
      ariaLabel="Application history"
      className="sm:w-96"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-3.5 pb-2.5 pt-3 sm:px-5 sm:pb-4 sm:pt-5">
        <div className="min-w-0">
          <p className="eyebrow">Your Applications</p>
          <h2 className="mt-0 font-display text-sm font-medium tracking-[0.01em] text-ink sm:mt-1 sm:text-lg">
            Application History
          </h2>
          <p className="mt-0.5 text-[10px] text-stone sm:text-xs">
            {apps.length} {apps.length === 1 ? "application" : "applications"} on record
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Close"
          className="focus-ring grid h-7 w-7 shrink-0 place-items-center rounded-full border border-divider bg-background text-stone transition-colors hover:bg-fog hover:text-ink sm:h-9 sm:w-9"
        >
          <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto scroll-thin">
        {apps.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-5 py-10">
            <EmptyState
              art={<ApplicationsArt />}
              title="No applications yet"
              description="Browse open positions to begin an application."
              action={
                <button
                  type="button"
                  onClick={() => navigate("job-opportunities")}
                  className="dlg-cta inline-flex min-h-[44px] items-center gap-2 px-6 py-2.5 text-sm"
                >
                  <Briefcase className="h-4 w-4" aria-hidden="true" /> Browse Positions
                </button>
              }
            />
          </div>
        ) : (
          <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
            {apps.map((app) => (
              <ApplicationItemCard key={app.id} app={app} onOpen={onOpen} />
            ))}
          </div>
        )}
      </div>
      <div className="border-t border-border px-4 py-3 text-[11px] leading-snug text-stone sm:px-5">
        Open an application to view its complete details.
      </div>
    </Drawer>
  );
}
