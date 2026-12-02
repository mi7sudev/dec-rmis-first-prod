"use client";

// ============================================================================
// RMIS — the reui c-item-10 application card. Extracted verbatim from the
// application-history drawer (2026-11-23 rebuild) into ONE shared component
// so every surface that lists applications speaks the exact same card:
//   · the desktop "Application History" drawer (hero "View All Applications"
//     pill + the mobile rail's View All open it), and
//   · the MOBILE "Your Applications" rail on the applicant home (user
//     directive 2026-11-24: "update the application cards on mobile view to
//     have that new application card that we have on desktop view" — the
//     former §7.3 whole-card-button journey card retires from the rail).
// Mapping (from the drawer's template note):
//   · "Project" caption (+ folder icon)  → "Application"
//   · "Website Redesign" title           → the Job Title
//   · "Complete overhaul …" description  → the Applied Date and Division
//   · "In Progress" badge                → the Application Status (the ONE
//     applicant status badge — journeyBadgeVariant hue family, spinning
//     loader while HR holds the application)
//   · "Open" action button               → opens the §7.7 detail modal
//   · ItemFooter                         → the "Application Step" — the reui
//     c-stepper-7 dot stepper (application-step-stepper.tsx) carrying the
//     Submitted → Under Review → Decision story.
// ============================================================================

import { FolderIcon, LoaderCircleIcon } from "lucide-react";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemHeader,
  ItemTitle,
} from "@/components/ui/item";
import { formatDate } from "@/lib/client";
import { type ApplicationWire } from "@/lib/router";
import { jobPlace } from "@/lib/job-meta";
// Decision-reason visibility (review fix 2026-11-28, spec: persisted rejection
// reasons are visible to the applicant retrospectively) — the stage mapping
// decides whether this application carries a decision note.
import { stageForStatus } from "@/lib/status";
import { ApplicationStepStepper } from "@/components/views/applicant/application-step-stepper";
import {
  journeyBadgeVariant,
  journeyInReview,
  journeyProgress,
  stageVariant,
} from "@/components/views/applicant/journey-vocabulary";

/** The c-item-10 application card — "Application" caption + status badge in
 *  the header, the job title, "Applied <date> · <division>" description, an
 *  "Open" action (the caller's §7.7 detail modal) and the c-stepper-7
 *  "Application Step" footer. */
export function ApplicationItemCard({
  app,
  onOpen,
}: {
  app: ApplicationWire;
  /** Open the §7.7 application detail modal for this card's "Open" action. */
  onOpen?: (app: ApplicationWire) => void;
}) {
  const { label } = journeyProgress(app.status);
  // The reui Badge wears the SAME functional hue the StatusPill system
  // speaks (stageVariant) — mapped onto the Badge's light variant family.
  const badgeVariant = journeyBadgeVariant(stageVariant(label));
  const place = app.job ? jobPlace(app.job) : null;
  const title = app.job?.title ?? "Position";
  // The decision's persisted reason (written by HR on the decision dialog /
  // batch confirm) — shown verbatim once the application sits in the
  // decision stage, so the "why" survives backtracking on every listing
  // surface, not just the detail modal.
  const decisionReason =
    stageForStatus(app.status) === "Rejected" ? app.reason?.trim() || null : null;

  return (
    <Item variant="outline">
      <ItemHeader>
        <div className="flex items-center gap-2">
          <FolderIcon className="text-muted-foreground size-3.5" aria-hidden="true" />
          <span className="text-muted-foreground text-xs">Application</span>
        </div>
        <Badge variant={badgeVariant} size="xs" className="font-semibold">
          {journeyInReview(label) && (
            <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
          )}
          {label}
        </Badge>
      </ItemHeader>
      <ItemContent>
        <ItemTitle>{title}</ItemTitle>
        {/* "Applied Date and Division" — the template's marketing blurb
            slot. num keeps the date tabular; the division speaks the shared
            jobPlace read (division full name → agency address fallback). */}
        <ItemDescription>
          Applied <span className="num">{formatDate(app.dateApplied)}</span>
          {place ? ` · ${place}` : ""}
        </ItemDescription>
        {decisionReason && (
          <p className="text-stone mt-1.5 text-xs leading-5">
            <span className="text-ink font-semibold">Reason: </span>
            {decisionReason}
          </p>
        )}
      </ItemContent>
      <ItemActions>
        <Button
          variant="outline"
          size="sm"
          aria-haspopup="dialog"
          aria-label={`Open application details: ${title}`}
          onClick={() => onOpen?.(app)}
        >
          Open
        </Button>
      </ItemActions>
      {/* ItemFooter = the "Application Step" (user directive) — the c-stepper-7
          dot stepper fills the slot the template gave to the avatar group +
          progress bar; no avatars. */}
      <ItemFooter>
        <ApplicationStepStepper status={app.status} className="w-full" />
      </ItemFooter>
    </Item>
  );
}
