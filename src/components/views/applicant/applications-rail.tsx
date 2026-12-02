"use client";

// ============================================================================
// RMIS — "Your Applications" rail (header + application cards + the
// application-history drawer). Extracted verbatim from applicant-home.tsx
// (architecture candidate ⑥). 2026-11-24 (user directive): the cards are the
// reui c-item-10 application card (shared applicant/application-item-card) —
// the SAME card the desktop "Application History" drawer carries ("update
// the application cards on mobile view to have that new application card
// that we have on desktop view"). The former §7.3 whole-card-button journey
// card (applicant/journey-card.tsx) is RETIRED — its anatomy survives in the
// walkthrough's sample visuals (applicant/tour-samples) only.
// Rendered MOBILE-ONLY today (applicant-home mounts it inside lg:hidden —
// the desktop home is hero → mini profile → the full Job Opportunities
// board): compact opportunity banner → this list, each card's "Open" button
// launching the §7.7 detail modal, and the header's "View All" pill opening
// the application-history drawer (QA 2026-10-21, user directive).
// ============================================================================

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { type ApplicationWire } from "@/lib/router";
import { ApplicationItemCard } from "@/components/views/applicant/application-item-card";
import { ApplicationsHistoryDrawer } from "@/components/views/applicant/application-history-drawer";

/** "Your Applications" rail — header + c-item-10 application cards ("Open"
 *  launches the detail modal) and a "View All" pill that opens the
 *  application-history drawer (QA 2026-10-21, user directive). Each rail
 *  copy owns its drawer instance; only the visible copy's button is
 *  reachable, so the two never fight. The tour hook rides the `tour` prop —
 *  the engine resolves duplicate hooks to the first VISIBLE match (Task 41),
 *  so one selector covers every breakpoint copy. */
export function ApplicationsRail({
  apps,
  onOpen,
  domId,
  titleId,
  tour,
}: {
  apps: ApplicationWire[];
  onOpen: (app: ApplicationWire) => void;
  domId?: string;
  titleId?: string;
  /** [data-tour] hook value — safe on every breakpoint copy (the tour
   *  engine picks the visible one). */
  tour?: string;
}) {
  // "View All" → application-history drawer (QA 2026-10-21, user directive).
  const [historyOpen, setHistoryOpen] = useState(false);
  return (
    <>
      <section
        {...(domId ? { id: domId } : {})}
        {...(tour ? { "data-tour": tour } : {})}
        aria-labelledby={titleId}
        className="min-w-0 scroll-mt-24"
      >
        <div className="flex items-end justify-between gap-2">
          {/* Dashboard-mock section header (2026-11-30 applicant-home mobile
              replica; 2026-11-30 font-matching pass — user directive: "match
              the same font styling used on the desktop CAREERS → Job
              Opportunities header AND decrease its size"): the header now
              wears the PageHeader's own anatomy at a reduced step — the
              institutional grey micro-eyebrow, the 5×22 .section-tick bar
              preceding the Manrope 600 .section-heading title at 19px
              (desktop step: 21px; the rail's former 30px display step is
              retired). */}
          <div className="min-w-0">
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-inst-ink-2">
              Your Applications
            </p>
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="section-tick" />
              <h2
                id={titleId}
                className="section-heading font-display text-[19px] leading-[1.2]"
              >
                In Progress
              </h2>
            </div>
          </div>
          {/* View All — opens the application-history drawer (QA 2026-10-21,
              user directive). Hidden while the rail is empty (the empty
              state's Browse Positions CTA owns that moment). */}
          {apps.length > 0 && (
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-haspopup="dialog"
              className="focus-ring inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border border-divider/70 bg-card px-4 py-2 text-sm font-semibold text-ink shadow-sm transition hover:shadow-md"
            >
              View All <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="mt-6">
          {apps.length === 0 ? (
            // 2026-11-30 (user directive — mobile shows APPLICATIONS here
            // while the desktop keeps them in the right-side history
            // drawer): the empty rail wears the operator's OWN "No
            // applications yet" banner art at full rail width, replacing
            // both the former ApplicationsArt stack and the old "No open
            // positions right now" swap-in.
            // 2026-11-30 FINAL pass (user directive — "THIS IS THE UPDATED
            // AND CORRECT IMAGE FOR 'mobileviewapplicationstatus' IN MOBILE
            // VIEW WITHOUT THE BROWSE POSITIONS BUTTON"): the banner swaps
            // to the operator's pill-free art
            // (public/mobileviewnoapplicationstatus.png, 2172×724 — the
            // re-upload drops the baked Browse Positions button entirely),
            // and with the baked pill gone the transparent overlay button
            // is retired with it — the banner is pure reference art now
            // (sr-only copy keeps the message screen-reader readable;
            // navigation lives in the Job Openings card's "View All Jobs"
            // pill above and the history drawer's own Browse Positions
            // CTA).
            <div className="pb-4 pt-2">
              <div>
                <img
                  src="/mobileviewnoapplicationstatus.png"
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="block w-full select-none"
                />
                <span className="sr-only">
                  No applications yet. Browse open positions to begin your application.
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 pb-1 sm:gap-4">
              {apps.map((app) => (
                <ApplicationItemCard key={app.id} app={app} onOpen={onOpen} />
              ))}
            </div>
          )}
        </div>
      </section>
      <ApplicationsHistoryDrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        apps={apps}
        onOpen={onOpen}
      />
    </>
  );
}
