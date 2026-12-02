"use client";

// ============================================================================
// RMIS — "Application Step" footer stepper (reui c-stepper-7, user-supplied
// template 2026-11-23 — "update the stepper again use this new one instead";
// third iteration of the day: c-stepper-3 dot rail → c-stepper-5 numbered
// columns → THIS). The ItemFooter slot of the history drawer's c-item-10
// application cards: each application carries the Submitted → Under Review →
// Decision story as its Application Step.
//
// The template's anatomy minus what the user struck ("dont include the user
// content. previous and next button ... no need for contents details"): no
// StepperPanel/StepperContent, no Previous/Next buttons, and no step titles —
// each equal column is the icon circle over the "STEP N" eyebrow and its
// state Badge — the exact per-step pairs the directive listed ("Step 1
// Completed / Step 2 Pending / Step 3 Pending"):
//   · active  → "In Progress"  (primary-light)
//   · completed → "Completed"  (success-light)
//   · inactive → "Pending"     (secondary, muted)
// The circles keep the template's state treatment (size-8 border-2, inactive
// transparent over the border ring, completed the success fill with the
// white check — the indicators prop), the hairline rail runs per-item from
// beside this circle to just short of the next one (start-9 / top-4 /
// w-[calc(100%-2rem)]) and turns success past a completed step. Icons are
// NOT the template's checkout set (BookUser/CreditCard/Lock) — the journey
// vocabulary's pipeline icons (Task 51): SendHorizontal · SearchCheck ·
// Clock, so the footer and the §7.3 journey cards speak the same step
// language (journeySteps). The c-stepper-44 loading spinner follows the live
// review step while HR holds the application.
// Read-only by design: the journey value is server-owned pipeline state, so
// the template's StepperTrigger button renders as a plain flex div (no
// nested button, no dead focusable — house rule from the c-stepper-7 run),
// and the stepper takes no onValueChange.
// Decided applications keep the ONE functional override the journey surfaces
// share (decisionViz): the decision circle swaps the clock for the ok check
// / bad × on the --ok/--bad fills — a rejection must never read as the
// template's green "completed" (user directive 2026-11-19) — and its badge
// reads Completed with the outcome-neutral tint (success-light on a
// shortlist, secondary-light on a rejection; same mapping as the journey
// cards' stepper).
// Step titles/progress come from the journey vocabulary — the same
// journeyProgress/journeySteps the §7.3 cards' c-stepper-7 speaks, so the
// drawer footer and the journey cards can never disagree about how far an
// application has gotten.
// ============================================================================

import { CheckIcon, LoaderCircleIcon } from "lucide-react";
import { Badge } from "@/components/reui/badge";
import {
  Stepper,
  StepperIndicator,
  StepperItem,
  StepperNav,
  StepperSeparator,
} from "@/components/reui/stepper";
import { cn } from "@/lib/utils";
import {
  decisionViz,
  journeyProgress,
  journeySteps,
} from "@/components/views/applicant/journey-vocabulary";

/** The c-stepper-7 "Application Step" — the history drawer's ItemFooter
 *  stepper. Fully controlled (value = the pipeline step the application has
 *  reached); no onValueChange — the stepper is a read-only status display. */
export function ApplicationStepStepper({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const { stage, reached: value, reviewing } = journeyProgress(status);
  const steps = journeySteps(stage);
  // Decision step rendering — data-driven override (ok check / bad ×), the
  // ONE mapping shared by every journey renderer.
  const { glyph: decisionGlyph, color: decisionColor } = decisionViz(stage, "sm");

  return (
    <Stepper
      value={value}
      indicators={{
        completed: <CheckIcon className="size-3.5" />,
        loading: <LoaderCircleIcon className="size-3.5 animate-spin" />,
      }}
      className={cn("w-full", className)}
    >
      <StepperNav className="gap-3">
        {steps.map((step, index) => {
          const isDecision = index === 2;
          const overridden = isDecision && decisionGlyph != null;
          // The item's effective state — mirrors the port's own derivation
          // (getStepState against the live `value`) plus the decision
          // override — so the badge below keys off it directly (the CSS
          // group-data variants alone would read the overridden decision
          // step as active, i.e. "In Progress", on a decided application).
          const state = overridden
            ? "active"
            : index + 1 < value
              ? "completed"
              : index + 1 === value
                ? "active"
                : "inactive";
          // Per-step state badge — the template's third row, remapped to the
          // pipeline: the decided step has FINISHED (its circle carries the
          // outcome), so it reads Completed like the others — success-light
          // on a shortlist, neutral on a rejection (the outcome itself lives
          // in the circle's ok/bad glyph and the card's header badge).
          const badge =
            state === "completed" || overridden
              ? {
                  text: "Completed",
                  variant:
                    overridden && stage === "Rejected"
                      ? ("secondary-light" as const)
                      : ("success-light" as const),
                }
              : state === "active"
                ? { text: "In Progress", variant: "primary-light" as const }
                : { text: "Pending", variant: "secondary" as const };
          return (
            <StepperItem
              key={step.title}
              step={index + 1}
              // c-stepper-44: the spinner follows the live review step.
              loading={index === 1 && reviewing}
              {...(overridden ? { state: "active" as const } : {})}
              className="relative min-w-0 flex-1 items-start"
            >
              {/* The template's trigger column as a plain DIV — the stepper
                  is read-only, so no nested button (same rule as the §7.3
                  journey cards' c-stepper-7). Left-aligned column: circle,
                  then the "STEP N" eyebrow and the state badge. */}
              <div className="flex grow flex-col items-start justify-center gap-2.5">
                <StepperIndicator
                  className="data-[state=inactive]:border-border data-[state=inactive]:text-muted-foreground data-[state=completed]:bg-success size-8 border-2 data-[state=completed]:text-white data-[state=inactive]:bg-transparent"
                  style={overridden ? { backgroundColor: decisionColor } : undefined}
                >
                  {overridden ? decisionGlyph : step.icon}
                </StepperIndicator>
                <div className="flex flex-col items-start gap-1">
                  <div className="text-muted-foreground text-[10px] font-semibold uppercase">
                    Step {index + 1}
                  </div>
                  <Badge
                    size="sm"
                    variant={badge.variant}
                    className={badge.variant === "secondary" ? "text-muted-foreground" : undefined}
                  >
                    {badge.text}
                  </Badge>
                </div>
              </div>
              {/* Hairline rail — the template's per-item separator: starts
                  beside this circle (start-9, just past the size-8 ring) at
                  the circle line (top-4), runs to just short of the next
                  circle, and turns success once this step is completed. */}
              {steps.length > index + 1 && (
                <StepperSeparator className="group-data-[state=completed]/step:bg-success absolute inset-x-0 start-9 top-4 m-0 group-data-[orientation=horizontal]/stepper-nav:w-[calc(100%-2rem)] group-data-[orientation=horizontal]/stepper-nav:flex-none" />
              )}
            </StepperItem>
          );
        })}
      </StepperNav>
    </Stepper>
  );
}
