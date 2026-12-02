"use client";

// ============================================================================
// RMIS — The Applicant Walkthrough (Task 41, user direction): the global,
// replayable guided tour that walks a new applicant through the ENTIRE
// application journey with the actual screens as the backdrop —
//   Step 1  Profile       — the PDS forms: the first thing to complete
//   Step 2  Job board     — find a posting and apply (sample posting card)
//   Step 3  Applications  — where tracking lives, per breakpoint (2026-11-25
//                           revision: the desktop home no longer carries the
//                           "Your Applications" rail, so the step now targets
//                           BOTH hooks — phones spotlight the home rail, lg+
//                           spotlights the hero's "View All Applications" pill
//                           that opens the history drawer; firstVisible picks
//                           the visible one)
//   Step 4  Sample 1/3     — the journey card at submission (stepper at
//                           step 1, Submitted in progress)
//   Step 5  Sample 2/3     — the card mid-flight (In Review badge + live
//                           spinner, stepper at step 2)
//   Step 6  Sample 3/3     — the card decided (Shortlisted: all steps
//                           Completed + gold star, notice hint)
//   Step 7  Ready          — the journey summary + where to replay
//
// MOUNT POINT: page.tsx renders this OUTSIDE <AppShell> (a sibling), so the
// component SURVIVES the hash-view swaps its route steps trigger — the tour
// engine navigates #/profile → #/job-opportunities → home and this instance
// stays alive across all three (a view-mounted tour would unmount on its
// own navigation). Applicant-only: page.tsx mounts it under that role.
//
// START PATHS:
//   · first visit — the engine's welcome dialog (storageKey
//     rmis.tour.walkthrough.v1, "never again" persistence);
//   · replay — the "Replay the guided tour" button in the Application
//     Process modal (shell/rail-journey-info) dispatches
//     WALKTHROUGH_START_EVENT; the engine's `startEvent` listener restarts
//     at step 1 with the spotlight live. The steps' own `route` fields then
//     steer the navigation, so replay works from ANY view.
//
// CONCURRENCY: the engine's mutual-exclusion registry holds the profile
// page's contextual tours (the completion nudge) while this walkthrough is
// spotlighting, and releases them when it ends — no stacked spotlights.
// ============================================================================

import OnboardingTour, { type TourStep } from "@/components/onboarding-tour";
import {
  SampleApplicationCard,
  SamplePostingCard,
} from "@/components/views/applicant/tour-samples";

export const WALKTHROUGH_START_EVENT = "rmis:walkthrough:start";

/** Fire-and-forget replay — dispatched from the Application Process modal's
 *  "Replay the guided tour" button. Safe to call anywhere; if the applicant
 *  walkthrough is not mounted (staff sessions) the event simply has no
 *  listener. */
export function startApplicantWalkthrough() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(WALKTHROUGH_START_EVENT));
  }
}

// Module-level constant: a STABLE steps identity (the engine keeps the latest
// array in a ref, but a stable identity keeps every effect quiet), and the
// sample visuals are pure JSX with no host state.
const STEPS: TourStep[] = [
  {
    // The FIRST thing a user must do: the profile forms. The selector covers
    // both breakpoint copies of the section navigator — the phones' compact
    // strip and the desktop Profile Progress rail (first VISIBLE wins).
    // 2026-11-25 fix: BOTH are scoped to their NAV elements. The desktop
    // wizard wrapper <section aria-label="Profile sections"> (profile-view
    // line ~804) shares the mobile strip's label and sits between them in
    // DOM order — the unscoped selector matched it first on lg+, so the
    // spotlight wrapped the ENTIRE wizard page instead of the rail.
    route: "profile",
    selector: 'nav[aria-label="Profile sections"], [aria-label="Profile section steps"]',
    title: "Step 1 · Complete your profile",
    body: "Everything starts here. Your profile is the Personal Data Sheet HR evaluates — work through the numbered sections (Personal Information, Educational Background, Work Experience, Training, Eligibility, Awards, and Documents) using the section strip. Each section shows a green check once complete. An accomplished PDS file can also pre-fill the forms for you. Your application can only be submitted once every section is complete.",
  },
  {
    // The job list — with a sample of a posting row for empty boards.
    route: "job-opportunities",
    selector: '[data-tour="jobs-board"]',
    title: "Step 2 · Find a position and apply",
    body: "Every posted vacancy appears on this board with its qualification requirements, salary grade, and closing date. Open a posting to read the complete details, then submit your application — the form carries your profile information over automatically. The sample below shows a posting row:",
    visual: <SamplePostingCard />,
    wide: true,
  },
  {
    // Where tracking lives — PER BREAKPOINT (2026-11-25 revision). The
    // desktop home retired the "Your Applications" rail (user directive
    // 2026-11-21): the hook it carried went mobile-only, so on lg+ this
    // step used to WAIT for a target that never mounted and then hop —
    // desktop applicants lost the tracking step entirely. The selector now
    // lists both hooks and firstVisible picks the visible one: phones
    // spotlight the home rail ([data-tour="my-applications"], the mobile
    // copy's hook), lg+ spotlights the hero's "View All Applications" pill
    // ([data-tour="view-applications"]) whose drawer holds the same cards.
    route: "home",
    selector: '[data-tour="my-applications"], [data-tour="view-applications"]',
    title: "Step 3 · Track your applications",
    body: "Every application you submit lives in Your Applications with its live progress — on your home screen. On larger screens the View All Applications button opens the full panel; on phones the rail sits right on the home screen. From submission through HR evaluation to the decision, the status updates in real time and email notices are sent at every stage, so no follow-up is required.",
  },
  {
    // Sample step 1 of 3 (user direction 2026-11-19: one tour step PER
    // pipeline stage instead of a single stacked preview) — the exact card
    // at the moment of submission: stepper at step 1, nothing evaluating yet.
    title: "Step 4 · Just submitted",
    body: "This is the exact card your application will show once you apply — the progress stepper marks where it stands at any moment. Right after submitting, the card sits at the first step: Submitted is in progress, and the rest is pending until HR begins the evaluation.",
    visual: <SampleApplicationCard status="APPLIED" />,
    wide: true,
  },
  {
    // Sample step 2 of 3 — mid-flight: the live review spinner, badge flips
    // to In Review, the second circle lights up.
    title: "Step 5 · Under evaluation",
    body: "Once HR starts evaluating, the badge flips to In Review — the spinning circle marks the live step — and the second stage lights up while the decision is still pending. The status updates in real time, and an email notice is sent at every change.",
    visual: <SampleApplicationCard status="UNDER_REVIEW" />,
    wide: true,
  },
  {
    // Sample step 3 of 3 — the decision: every step Completed, the green
    // check marks the shortlist (the decision step is ALWAYS the green
    // check / red × — never a star, per the journey-vocabulary directive),
    // the notice hint.
    title: "Step 6 · Shortlisted",
    body: "If HR shortlists your application, every step reads Completed and the green check marks the outcome. A notice is sent to your registered email, and HR will contact you for the next steps.",
    visual: <SampleApplicationCard status="SHORTLISTED" />,
    wide: true,
  },
  {
    // The close: journey summary + where to replay.
    title: "You are ready to apply",
    body: "That is the complete journey: complete your profile, apply to a posted position, and follow its progress from your home screen. You can replay this walkthrough anytime through Application Process in the sidebar or under More on mobile.",
  },
];

export default function ApplicantWalkthrough() {
  return (
    <OnboardingTour
      steps={STEPS}
      // v3 — 2026-11-25 revision: Step 3 regains its desktop target (the
      // hero pill hook — the desktop rail it used to target was retired) and
      // Step 1's desktop spotlight re-tightens onto the Progress rail (a
      // same-labelled wizard wrapper was shadowing it). The bump re-offers
      // the corrected tour to applicants who previously picked "never
      // again" on the v2 cut.
      storageKey="rmis.tour.walkthrough.v3"
      title="Welcome to the Applicant Portal"
      description="This walkthrough covers the complete application journey: completing your profile, finding a position, submitting an application, and tracking its progress. Each step highlights the actual screen, and samples are included so you can see exactly what each stage will look like."
      startEvent={WALKTHROUGH_START_EVENT}
    />
  );
}
