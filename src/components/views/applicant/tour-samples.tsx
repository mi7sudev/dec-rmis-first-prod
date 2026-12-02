"use client";

// ============================================================================
// RMIS — Guided-tour sample previews (Task 41, user direction: "i want like
// the tour has its own sample so even the user did not applied yet or has no
// jobs posted he can still see what it will looks like … the tour will
// display the actual visual of what will actually happen").
//
// Two faithful mocks rendered INSIDE the applicant walkthrough's coach cards:
//   · SamplePostingCard    — what a register row on the Job Opportunities
//     board looks like (title + place + closing date + requirement pills +
//     the Apply pill), for users browsing an empty board.
//   · SampleApplicationCard — the real "Your Applications" journey card
//     (title, status badge, place, applied date, the REAL JourneyStepper
//     and the Next Step block), for users with no applications yet —
//     PARAMETERIZED by stored status so the walkthrough can give each
//     pipeline stage its OWN tour step (user direction 2026-11-19:
//     steps 4-6 = Submitted / Under evaluation / Shortlisted).
//
// FIDELITY CONTRACT: these are composed from the SAME parts the real
// surfaces render — the reui Badge, the JourneyStepper (journey-vocabulary
// drives stage → label/hue/glyphs/progress), the journey-card anatomy and
// the system card tokens — so the sample can never drift from the truth.
// Mock data is explicitly tagged ("Sample" corner tag) and the whole card
// is aria-hidden + pointer-events-none: it is a picture, not a control.
// Task 42 — the walkthrough coach card grew the centered-width fix + the
// segmented progress chrome, and these samples ride the roomier geometry:
// uniform p-4 padding (the old p-3 phone compaction answered a ~50vw card
// that no longer exists), the meta rows spaced for the wider card, and the
// full Next-Step hint readable on every breakpoint.
// ============================================================================

import { CalendarDays, LoaderCircleIcon, MapPin } from "lucide-react";
import { Badge } from "@/components/reui/badge";
import { formatDate } from "@/lib/client";
import {
  journeyBadgeVariant,
  journeyProgress,
  nextStepHint,
  stageVariant,
} from "@/components/views/applicant/journey-vocabulary";
import { JourneyStepper } from "@/components/views/applicant/journey-stepper";

/** The shared "Sample" corner tag — a quiet fog pill pinned over the card's
 *  top edge so the preview is honest without breaking the visual. */
function SampleTag() {
  return (
    <span className="absolute -top-2.5 right-3 z-10 rounded-full border border-divider bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-graphite shadow-xs">
      Sample
    </span>
  );
}

/** Sample of a Job Opportunities register row — mock position, real card
 *  anatomy. Statuses/dates are computed (closing date always ~3 weeks out)
 *  so the preview never reads stale. */
export function SamplePostingCard() {
  return (
    <div className="relative w-full pt-1">
      <SampleTag />
      <div className="dlg-card w-full p-4 text-left" aria-hidden="true">
        <div className="flex items-start justify-between gap-2.5">
          <h4 className="min-w-0 text-sm font-semibold leading-snug text-ink">
            Science Research Specialist II
          </h4>
          <span className="dlg-cta shrink-0 px-3.5 py-1.5 text-xs font-medium">Apply</span>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-stone">
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> MIRDC Compound, Bicutan, Taguig City
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-stone">
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> Closing{" "}
          <span className="num">{formatDate(new Date(Date.now() + 21 * 86400000))}</span>
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className="dlg-pill bg-fog px-2 py-0.5 text-[10px] font-medium text-graphite">
            Salary Grade 19
          </span>
          <span className="dlg-pill bg-fog px-2 py-0.5 text-[10px] font-medium text-graphite">
            1 vacancy
          </span>
          <span className="dlg-pill bg-fog px-2 py-0.5 text-[10px] font-medium text-graphite">
            Permanent
          </span>
        </div>
      </div>
    </div>
  );
}

/** The shared journey-card anatomy, PARAMETERIZED BY STORED STATUS — the
 *  exact surface an applicant tracks progress on, rendered from the real
 *  components (stepper position, live review spinner, stage badge hue and
 *  the stage's Next Step hint all derive from the same journeyProgress
 *  mapping the live cards run, so the sample can never drift). */
function SampleJourneyCard({ status }: { status: string }) {
  const { stage, label, reviewing } = journeyProgress(status);
  const badgeVariant = journeyBadgeVariant(stageVariant(label));

  return (
    <div className="dlg-card w-full p-4 text-left" aria-hidden="true">
      {/* Same header anatomy as ApplicationJourneyCard: title leads, the
          status badge rides the same first line. */}
      <div className="flex items-start justify-between gap-2.5">
        <h4 className="min-w-0 text-base font-medium leading-snug text-ink sm:text-lg">
          Science Research Specialist II
        </h4>
        <Badge
          variant={badgeVariant}
          size="xs"
          className="shrink-0 font-semibold max-sm:px-2.5 max-sm:py-1 max-sm:text-xs max-sm:[&>svg]:size-3.5 sm:text-[11px]"
        >
          {reviewing && (
            <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
          )}
          {label}
        </Badge>
      </div>
      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-stone sm:mt-2">
        <MapPin className="h-4 w-4" aria-hidden="true" /> MIRDC Compound, Bicutan, Taguig City
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-stone">
        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> Applied{" "}
        <span className="num">{formatDate(new Date())}</span>
      </p>

      {/* The REAL stepper — same component the live cards render. */}
      <JourneyStepper status={status} />

      {/* Same closing Next Step block as the real card (the two-line clamp
          rides everywhere here — the stack reads compactly and the full
          hint is the live card's job). */}
      <div className="mt-1.5 border-t border-divider pt-1.5 sm:mt-3 sm:pt-2.5">
        <p className="eyebrow hidden text-stone sm:block">Next Step</p>
        <p className="mt-0 text-[11px] leading-snug text-stone line-clamp-2 sm:mt-1 sm:text-xs sm:leading-relaxed">
          {nextStepHint(stage)}
        </p>
      </div>
    </div>
  );
}

/** Sample of the "Your Applications" journey card at ONE stage — the exact
 *  surface an applicant tracks progress on, rendered from the real
 *  components at the given stored status (stepper position, live review
 *  spinner, stage badge hue and the stage's Next Step hint all derive from
 *  the same journeyProgress mapping the live cards run, so the sample can
 *  never drift). The walkthrough mounts it once per pipeline stage
 *  (steps 4-6: APPLIED → UNDER_REVIEW → SHORTLISTED). */
export function SampleApplicationCard({ status = "UNDER_REVIEW" }: { status?: string }) {
  return (
    <div className="relative w-full pt-1">
      <SampleTag />
      <SampleJourneyCard status={status} />
    </div>
  );
}
