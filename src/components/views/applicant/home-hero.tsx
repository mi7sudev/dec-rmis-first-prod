"use client";

// ============================================================================
// RMIS — Applicant home hero pieces: the desktop (lg+) "Job Openings"
// opportunity hero and the phones' compact twin banner. Extracted verbatim
// from applicant-home.tsx (architecture candidate ⑥). The two hero copies
// carry the SAME contents on their own type scales.
// 2026-11-30 (DESKTOP dashboard-mock replica — user directive "UPDATE THE
// DESKTOP HOME PAGE TO MATCH THE EXACT SAME REPLICA OF THIS"): the desktop
// hero drops the flat enterprise-minimal card for the mock's white
// rounded-[24px] lift card — light-blue "APPLY NOW" pill → bold "Job
// Openings" display line → live open-positions description → the vivid-blue
// "View All Applications →" pill — with the OPERATOR-SUPPLIED top-section
// art (upload/homepagetopsectionbg.png → public/homepagetopsectionbg.png:
// applicant at laptop + briefcase-x + checklist window) in its own right
// column. That art is the CORRECT top-section image for BOTH desktop and
// mobile view (same-day directive) — the mobile banner swaps to it below.
// ============================================================================

import type { ComponentType, CSSProperties } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { IconChip, type ChipTone } from "@/components/ui/shell";
import { navigate } from "@/lib/router";
import { cn } from "@/lib/utils";

/** Reference stat tile — soft duotone chip, muted caption, SEMIBOLD label,
 *  and the trailing chevron (the kebab is retired). Flat card treatment:
 *  white surface + hairline border, NO shadow, hover = border deepen only.
 *  The chip glyph is the user's duotone card art (ApplicationsIcon /
 *  BookmarksIcon). */
export function StatCard({
  icon,
  tone,
  caption,
  label,
  onClick,
}: {
  icon: ComponentType<{ className?: string; style?: CSSProperties }>;
  tone: ChipTone;
  caption: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="focus-ring flex items-center gap-3.5 rounded-2xl border border-border bg-card p-4 text-left transition-colors duration-200 hover:border-[var(--brand-500)]/35"
    >
      <IconChip icon={icon} tone={tone} size={48} iconSize={24} className="shrink-0 rounded-xl" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs text-stone">{caption}</span>
        <span className="block truncate font-display text-[17px] font-semibold leading-snug text-ink">{label}</span>
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-ash" />
    </button>
  );
}

/** DESKTOP (lg+) opportunity hero — the dashboard mock's hero card replica
 *  (user directive 2026-11-30, desktop replica pass): the white
 *  rounded-[24px] lift card carrying the light-blue "Apply Now" pill → the
 *  bold "Job Openings" display line → the live open-positions description →
 *  the vivid-blue "View All Applications →" pill, with the operator-supplied
 *  TOP-SECTION ART (upload/homepagetopsectionbg.png →
 *  public/homepagetopsectionbg.png — applicant at laptop + briefcase-x +
 *  checklist window) in its OWN right column, vertically centered. That art
 *  is the CORRECT top-section image for BOTH desktop and mobile view
 *  (same-day directive); its baked white canvas melts into the white card
 *  (no seam, no text ever runs under the art — EmptyBoardScene precedent),
 *  so dark mode keeps the near-white surface for the same reason.
 *  The CTA keeps its 2026-11-23 behavior: it OPENS THE RIGHT-SIDE
 *  APPLICATIONS DRAWER (onViewAllApplications) — the walkthrough hook rides
 *  along unchanged. */
export function OpportunityHero({
  openJobsCount,
  onViewAllApplications,
  className,
}: {
  openJobsCount: number;
  /** The hero CTA — opens the application-history drawer (the right-side
   *  panel the mobile rail's View All already opens). */
  onViewAllApplications: () => void;
  /** Stretch hook — the caller passes "h-full" so the hero fills the row. */
  className?: string;
}) {
  return (
    <section
      data-tour="apply-now"
      aria-labelledby="job-openings-title"
      className={cn(
        "rounded-[24px] bg-card p-6 shadow-[0_18px_44px_rgba(30,54,102,0.10)] dark:bg-[#F7FAFF] dark:shadow-none dark:ring-1 dark:ring-white/10 xl:px-8 xl:py-7",
        className
      )}
    >
      {/* The mock's two-column card: copy column (pill → title → description
          → CTA) with the top-section art in its OWN right column, centered —
          the baked white canvas melts into the white card. */}
      <div className="flex h-full items-center gap-5 xl:gap-7">
        <div className="min-w-0 flex-1">
          <span className="inline-flex items-center rounded-full bg-[#DFE9FC] px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#2456D8] dark:bg-[#1E2A3C] dark:text-[#7FA8EF]">
            Apply Now
          </span>
          <h2
            id="job-openings-title"
            className="mt-3.5 text-[38px] font-bold leading-[1.02] tracking-[-0.02em] text-ink xl:text-[44px]"
          >
            Job Openings
          </h2>
          <p className="mt-3 max-w-md text-[15px] leading-[1.55] text-[#4B5563] dark:text-[#A9B7CF]">
            {openJobsCount} {openJobsCount === 1 ? "position is" : "positions are"} open across
            DOST-MIRDC. Review the postings to find the position that matches your qualifications.
          </p>
          <button
            type="button"
            onClick={onViewAllApplications}
            aria-haspopup="dialog"
            // The walkthrough's desktop hook for "Track your applications"
            // (2026-11-25): the desktop home no longer carries the rail that
            // [data-tour="my-applications"] pointed at — applications live
            // behind THIS button's history drawer on lg+. The tour step's
            // selector lists both hooks; firstVisible picks the visible one
            // per breakpoint (phone: rail · desktop: this button).
            data-tour="view-applications"
            className="focus-ring mt-6 inline-flex h-12 items-center gap-2.5 rounded-[14px] bg-[#1D66F0] px-6 text-[16px] font-semibold text-white shadow-[0_14px_30px_rgba(29,102,240,0.30)] transition hover:brightness-110 active:brightness-95"
          >
            View All Applications
            <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </div>
        <img
          src="/homepagetopsectionbg.png"
          alt=""
          aria-hidden="true"
          draggable={false}
          className="w-[240px] shrink-0 select-none xl:w-[300px] 2xl:w-[340px]"
        />
      </div>
    </section>
  );
}

/** MOBILE-ONLY opportunity banner — the dashboard mock's hero card replica
 *  (user directive 2026-11-30: "TAKE A DEEPER LOOK AT THIS IMAGE … APPLY IT
 *  TO THE APPLICANT HOME PAGE ON MOBILE VIEW" — Modern RMIS Job Applicant
 *  Dashboard.png): the white rounded-[24px] lift card carrying the light-blue
 *  "Apply Now" pill → bold "Job Openings" display line → the live open-
 *  positions description ("Review the openings…" per the mock) → the deep-
 *  navy gradient "View All Jobs" pill with the trailing chevron.
 *  2026-11-30 (correct-image directive): the art swaps to the OPERATOR'S
 *  top-section image (public/homepagetopsectionbg.png — the same art the
 *  desktop hero carries; "the correct img for the top section … is both for
 *  desktop and mobile view") in a slightly wider column so the full scene
 *  reads at phone scale.
 *  2026-11-30 MOBILE TOP-SECTION BACKDROP pass (user directive — "use the
 *  screenshot as the exact visual reference … homepagetopsectionbg behind
 *  the Job Openings top section, matching placement/sizing/alignment/
 *  visible area; it must not cover the card, text, buttons or
 *  illustration"): the reference mock
 *  (upload/pasted_image_1796058386712.png) shows the SAME art as a
 *  FULL-BLEED backdrop behind the card — a ~24px strip of its soft top wash
 *  above the card (white→blue toward the right) and its blue blob shoulder
 *  on the right edge, while the busy illustration stays fully hidden behind
 *  the opaque card. Reproduced here without touching the card:
 *    · the section is wrapped in a full-bleed relative wrapper that CANCELS
 *      the shell's px-4/py-6 gutters (-mx-4 -mt-6) and restores them as its
 *      own padding (px-4 pt-6) — the CARD's position stays pixel-identical;
 *      the backdrop fills the restored 24px top strip and the 16px side
 *      gutters (phones only: sm:* resets restore the exact previous tablet
 *      flow, and the wrapper keeps lg:hidden so desktop never sees it).
 *    · the backdrop is the SAME preserved asset
 *      (public/homepagetopsectionbg.png — not replaced, not recreated):
 *      absolutely positioned top-left at w-[105.5%] max-w-none at its
 *      NATURAL ratio (a UNIFORM scale at every phone width — no stretch,
 *      no distortion, object-free strips): the card's right edge maps to
 *      asset x ≈ 1399, past the art's LAST object (the plant's pot baseline
 *      reaches x≈1391), so EVERY
 *      busy element (checkmark · briefcase bubble · applicant · laptop ·
 *      checklist window · rays · plant) stays fully hidden behind the
 *      opaque card, while the visible strips sample only the art's own
 *      clean margins — the soft top wash above the card (the mock's
 *      white→blue strip) and the pale blob wash on the right edge. The
 *      24px bottom mask-image melts the backdrop into the canvas below
 *      the card; the card's drop shadow covers the seam.
 *    · the image is clipped by its own absolute inset-0 overflow-hidden
 *      layer — the wrapper itself does NOT clip, so the card's 44px drop
 *      shadow still renders below the card untouched.
 *  2026-11-30 MOBILE CARD REPLICA pass (user directive — REF
 *  upload/pasted_image_1796060438600.png: "THIS IS THE CORRECT HEIGHT AND
 *  LAYOUT OF THE TOP SECTION JOB OPENINGS CARD I WANT THE EXACT SAME
 *  REPLICA OF THIS WHILE KEEPING OUR CURRENT homepagetopsectionbg FOR IT
 *  DONT REPLACE IT"): the card abandons the two-column grid for the
 *  reference's own arrangement — pill → "Job Openings" display line → the
 *  description running the FULL card width (2 lines at the reference's
 *  ≈533px design width; 3 lines at phone widths) → a big airy gap → the
 *  "View All Jobs" pill, with the PRESERVED homepagetopsectionbg art
 *  scaled UP to 42% of the card width, anchored bottom-right behind the
 *  copy (its own white canvas melts into the card — no seam, and its top
 *  zone stays clear of the description's line tails at every phone
 *  width). Padding and gaps follow the reference's own metrics measured
 *  off the mock (card 988×499 ≈ 2:1): px-4 ≈ the mock's 4.7% left pad,
 *  pt-3.5 ≈ its 3.9% top pad, mt-1.5 pill→title, mt-2.5 title→desc, mt-7
 *  desc→button (the mock's airy 8.7%-of-width gap), pb-3.5. The card
 *  drops from 312px to ≈250px tall at 390 — the reference's flat rhythm
 *  with every element size kept phone-readable.
 *  2026-11-30 PHONE TWO-COLUMN pass (user directive — REF
 *  upload/pasted_image_1796061995035.png: "Fix the Applicant Home Page Job
 *  Openings section in mobile view to match the layout in the SECOND
 *  reference image … text and buttons positioned on the LEFT, illustration
 *  positioned on the RIGHT, with both sides vertically aligned inside a
 *  compact Job Openings card"): the card now ships as TWO breakpoint
 *  copies inside the same wrapper —
 *    · PHONE (<640): a proper two-column flex card — the text column
 *      (badge → "Job Openings" → description → CTA) on the LEFT with the
 *      PRESERVED homepagetopsectionbg art as its own RIGHT flex column,
 *      vertically centered by the row (items-center), never below the
 *      text/button, natural ratio (width-only sizing — no stretch), 42%
 *      of the row (the reference's ~40-48% art share). The 0-state
 *      description is the operator's exact shortened copy ("No positions
 *      are currently open at DOST-MIRDC. Please check back for future
 *      opportunities.") at 12.5px/1.45 (the directive's reduced size +
 *      line spacing); the open-positions state keeps the live-count copy
 *      (a static "no positions" string would lie with postings on the
 *      board). The CTA shrinks to the compact pill (h-9, px-4, 13.5px) so
 *      it fits the left column; the title clamps 20→26px so "Job
 *      Openings" stays one line down to 320px phones.
 *    · TABLET (640–1023): the 2026-11-30 replica card VERBATIM (user:
 *      "Do not modify the desktop or tablet layouts") — hidden on phones
 *      via hidden sm:block; the phone card is sm:hidden.
 *  2026-11-30 FINAL pass (user directive — issue screenshot
 *  upload/pasted_image_1796063338557.png: "THERE IS AN ADDITIONAL IMAGE
 *  BEHIND THE CARD AND THE IMAGE IS KINDA SMALL ON MOBILE VIEW"): the
 *  full-bleed backdrop wrapper is RETIRED — the preserved art no longer
 *  paints behind/around the card (it leaked below the card's bottom edge
 *  at phone widths), and the card now sits in the normal content flow
 *  like every other section (the wrapper drops its negative margins and
 *  full-bleed padding, keeping only pb-4 sm:pb-0 spacing). The phone
 *  card's art column widens 42% → 45% (48% from 360px up) and the column
 *  gap tightens to 10px so the illustration reads at phone scale without
 *  pushing the copy. The rail's counterpart banner swaps to the
 *  operator's final PILL-FREE art (upload/mobileviewnoapplicationstatus-
 *  .png re-upload — no baked Browse Positions button → the rail's
 *  transparent overlay button is retired with it).
 *  The mock's agency token reads "DOST-PCIEERD" — the system's own agency
 *  (DOST-MIRDC) stays, and the count stays LIVE from /api/jobs. Dark mode:
 *  the card keeps a near-white surface (the vector's canvas is baked white —
 *  the EmptyBoardScene precedent). */
export function MobileOpportunityBanner({ openJobsCount }: { openJobsCount: number }) {
  return (
    <div className="pb-4 sm:pb-0 lg:hidden">

      {/* PHONE (<640) — the reference's two-column compact card: copy
          column on the LEFT (pill → title → description → CTA), the
          preserved art as its own RIGHT column, vertically centered by
          items-center and never below the copy. Its baked white canvas
          melts into the white card (no seam, no distortion — width-only
          sizing keeps the natural ratio). */}
      <section
        aria-label="Explore job opportunities"
        className="relative rounded-[24px] bg-card p-4 shadow-[0_18px_44px_rgba(30,54,102,0.10)] dark:bg-[#F7FAFF] dark:shadow-none dark:ring-1 dark:ring-white/10 sm:hidden"
      >
        <div className="relative flex items-center gap-2.5">
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center rounded-full bg-[#DFE9FC] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#2456D8] dark:bg-[#1E2A3C] dark:text-[#7FA8EF]">
              Apply Now
            </span>
            <h2 className="mt-1.5 text-[length:clamp(20px,6.2vw,26px)] font-bold leading-[1.05] tracking-[-0.02em] text-ink">
              Job Openings
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-[1.45] text-[#4B5563] dark:text-[#A9B7CF]">
              {openJobsCount === 0
                ? "No positions are currently open at DOST-MIRDC. Please check back for future opportunities."
                : `${openJobsCount} ${openJobsCount === 1 ? "position is" : "positions are"} open across DOST-MIRDC. Review the openings to find the position that matches your qualifications.`}
            </p>
            <button
              type="button"
              onClick={() => navigate("job-opportunities")}
              // 2026-11-30 color-parity directive: the phone CTA wears the
              // DESKTOP hero's exact "View All Applications" treatment
              // (vivid-blue #1D66F0 fill + its matching blue shadow) — the
              // former deep-navy gradient read as a different system on
              // phones. Size/padding/radius untouched (color-only swap).
              className="focus-ring mt-3 inline-flex h-9 items-center gap-1.5 rounded-[12px] bg-[#1D66F0] px-4 text-[13.5px] font-semibold text-white shadow-[0_10px_22px_rgba(29,102,240,0.30)] transition hover:brightness-110 active:brightness-95"
            >
              View All Jobs
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
          <img
            src="/homepagetopsectionbg.png"
            alt=""
            aria-hidden="true"
            draggable={false}
            className="pointer-events-none w-[45%] shrink-0 select-none min-[360px]:w-[48%]"
          />
        </div>
      </section>

      {/* TABLET (640–1023) — the 2026-11-30 replica card VERBATIM (user:
          "Do not modify the desktop or tablet layouts"); hidden on phones
          so the two-column card above owns <640. */}
      <section
        aria-label="Explore job opportunities"
        className="relative hidden rounded-[24px] bg-card p-4 pt-3.5 pb-3.5 shadow-[0_18px_44px_rgba(30,54,102,0.10)] dark:bg-[#F7FAFF] dark:shadow-none dark:ring-1 dark:ring-white/10 sm:block lg:hidden"
      >
        {/* The preserved top-section art, scaled up and anchored bottom-right
            behind the copy — the reference's own arrangement (its white
            canvas melts into the card; the copy column paints above it). */}
        <img
          src="/homepagetopsectionbg.png"
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none absolute bottom-0 right-0 w-[42%] select-none"
        />
        {/* The reference's flow: pill → title → full-width description →
            airy gap → CTA (the art rides bottom-right behind this stack). */}
        <div className="relative flex flex-col items-start">
          <span className="inline-flex items-center rounded-full bg-[#DFE9FC] px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#2456D8] dark:bg-[#1E2A3C] dark:text-[#7FA8EF]">
            Apply Now
          </span>
          <h2 className="mt-1.5 text-[30px] font-bold leading-[1.05] tracking-[-0.02em] text-ink">
            Job Openings
          </h2>
          <p className="mt-2.5 text-[14.5px] leading-[1.55] text-[#4B5563] dark:text-[#A9B7CF]">
            {openJobsCount} {openJobsCount === 1 ? "position is" : "positions are"} open across
            DOST-MIRDC. Review the openings to find the position that matches your qualifications.
          </p>
          <button
            type="button"
            onClick={() => navigate("job-opportunities")}
            // Same color-parity directive on the tablet copy: the desktop
            // hero's vivid blue (#1D66F0) replaces the navy gradient so
            // every <lg breakpoint reads one system. Size/padding/radius
            // untouched (color-only swap).
            className="focus-ring mt-7 inline-flex h-[52px] items-center gap-2 rounded-[14px] bg-[#1D66F0] px-7 text-[17px] font-semibold text-white shadow-[0_14px_30px_rgba(29,102,240,0.30)] transition hover:brightness-110 active:brightness-95"
          >
            View All Jobs
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
}
