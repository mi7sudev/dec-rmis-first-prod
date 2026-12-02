"use client";

// ============================================================================
// RMIS — Posting detail anatomy (the "complete detail of the job").
// Extracted verbatim from the Job Opportunities board's right-hand pane
// (jobs/applicant-jobs-board.tsx) so TWO surfaces speak the exact same
// posting language:
//   · the board's sticky detail pane (list ↔ detail explorer), and
//   · the dedicated posting page — #/job-opportunities?job=<id> (the numeric
//     ?job= param dispatches JobPostingDetail over the board; #/job-detail is
//     NOT a registered route — see lib/router.ts aliases + the state-machine
//     registry) —
//     the destination the applicant home's "Read full description" button
//     deep-links to (user request: that button must open the COMPLETE job
//     page where the apply flow lives, not the Job Opportunities list; only
//     "View All" routes to the list).
// Contents: display title + Applied pill, icon meta rows (the queue modal's
// divide-divider strip: ash icons, stone 13px labels, tabular salary) with
// full division names, posted age, brand-blue Apply (locked when
// applied/overdue) + ghost Save, then the full body — brief description
// paragraphs and the Responsibilities / Qualifications / Compensation
// sections (sanitized rich HTML when present, else plain-text disc bullets).
// QA fix — Competency Requirements: the public frontpage's posting pane
// (public-landing.tsx) has always folded the position's keyCompetency rich
// HTML into a CollapsibleSection after Compensation, but this shared pane
// (the LOGGED-IN Job Opportunities board) stopped at Compensation — the
// section was silently missing for signed-in applicants. The fold now
// renders here verbatim (same component, same order, same copy) so both
// posting panes — anonymous and authenticated — speak the same description.
// (The data was never missing: toJobWire ships position.keyCompetency to
// every surface; only this renderer omitted it.)
// `backLabel` lets the host tune the mobile back affordance (the board pane
// returns to its register; the standalone page returns to the home).
// ============================================================================

import {
  AlertCircle,
  Banknote,
  Bookmark,
  Briefcase,
  Building2,
  ChevronLeft,
  Clock,
  MapPin,
} from "lucide-react";
import { ctaBtn, ghostBtn } from "@/components/ui/buttons";
import { StatusPill } from "@/components/ui/shell";
import { CollapsibleSection } from "@/components/jobs/collapsible-section";
import { formatCurrency, formatDate, humanize, timeAgo } from "@/lib/client";
import { divisionFullName } from "@/lib/constants";
import type { JobWire } from "@/lib/router";
import { postedAt, jobDeadlinePassed } from "@/lib/job-meta";
import { cn } from "@/lib/utils";

/** Plain-text posting section rendered as a disc bullet list. */
export function TextBullets({ text }: { text: string }) {
  const items = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);
  if (items.length === 0) return null;
  return (
    <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed text-stone">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

/** Posting section: sanitized rich HTML when present, else text bullets.
 *  Section titles wear the MERMS anatomy (tick bar + bold navy 21px heading)
 *  — verbatim parity with the public frontpage's posting pane
 *  (user directive 2026-11-19: the board pane must read exactly like the
 *  frontpage's). */
export function PostingSection({ title, html, text }: { title: string; html: string | null; text: string | null }) {
  if (html && html.trim()) {
    return (
      <section className="space-y-3">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="section-tick" />
          <h3 className="section-heading text-[21px] leading-[1.2]">{title}</h3>
        </div>
        <div className="rich-text text-base leading-relaxed text-stone" dangerouslySetInnerHTML={{ __html: html }} />
      </section>
    );
  }
  if (text && text.trim()) {
    return (
      <section className="space-y-3">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="section-tick" />
          <h3 className="section-heading text-[21px] leading-[1.2]">{title}</h3>
        </div>
        <TextBullets text={text} />
      </section>
    );
  }
  return null;
}

export function JobDetail({
  job,
  saved,
  applied,
  onApply,
  onSave,
  onBack,
  backLabel = "Back to job list",
}: {
  job: JobWire;
  saved: boolean;
  applied: boolean;
  onApply: () => void;
  onSave: () => void;
  onBack: () => void;
  /** Mobile back affordance — the board pane returns to its register, the
      standalone posting page (#/job-opportunities?job=<id>) returns to the
      home's Job Openings. */
  backLabel?: string;
}) {
  const pos = job.position;
  const title = pos?.positionTitle || job.title || "Position Title Unavailable";
  const salary = pos?.salaryAmount ?? null;
  const deadline = job.deadlineDate;
  const overdue = jobDeadlinePassed(deadline);
  const applyLocked = overdue || applied;

  const meta: { icon: typeof MapPin; label: string; num?: boolean; danger?: boolean }[] = [];
  // Division meta rows read the full updated division name (MOM 2026-10-13).
  if (job.position?.division) meta.push({ icon: Building2, label: divisionFullName(job.position.division) });
  if (job.positionType) meta.push({ icon: Briefcase, label: humanize(job.positionType) });
  if (salary != null)
    meta.push({
      icon: Banknote,
      label: `${formatCurrency(salary)} per month${
        pos?.salaryGrade ? ` · SG ${pos.salaryGrade}${pos.salaryStep ? `/${pos.salaryStep}` : ""}` : ""
      }`,
      num: true,
    });
  meta.push({
    icon: Clock,
    label: overdue ? "Closed: deadline passed" : deadline ? `Closes ${formatDate(deadline)}` : "Open until filled",
    num: !overdue && !deadline,
    danger: overdue,
  });

  return (
    <div>
      {/* Mobile — back to the host surface (the inline-action voice: brand ink
          + the quiet fog pill on hover) */}
      <button
        type="button"
        onClick={onBack}
        className="focus-ring mb-4 inline-flex items-center gap-1.5 rounded px-1 text-sm font-medium text-[var(--primary)] transition-colors hover:bg-fog lg:hidden"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {backLabel}
      </button>

      {/* Posting title — the house page-title step (24px). The pane is a
          document view: it must sit below the hero, not compete. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 className="min-w-0 text-2xl font-medium leading-tight text-ink">{humanize(title)}</h2>
        {applied && <StatusPill status="Applied" variant="info" className="shrink-0" />}
      </div>

      {/* Icon meta rows — the location line is GONE (user: the division row
          right below already carries the same full name, so the pair read as
          duplicates; MOM 2026-10-13 full names kept). Task 69 — the queue
          modal's divide-divider meta strip: ash icons, 13px stone labels,
          tabular salary, hairline row dividers. */}
      <ul className="mt-4 divide-y divide-divider">
        {meta.map((m, i) => (
          <li
            key={i}
            className={cn(
              "flex items-start gap-2.5 py-2 first:pt-0 text-meta last:pb-0",
              m.danger ? "font-medium text-[var(--bad)]" : "text-stone"
            )}
          >
            <m.icon
              className={cn("mt-0.5 h-4 w-4 shrink-0", m.danger ? "text-[var(--bad)]" : "text-ash")}
              aria-hidden="true"
            />
            <span className={cn("min-w-0", m.num && "num")}>{m.label}</span>
          </li>
        ))}
      </ul>

      <p className="num mt-4 text-sm text-stone">Posted {timeAgo(postedAt(job))}</p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onApply}
          disabled={applyLocked}
          title={
            applied
              ? "You already have an active application for this position — track it on your Home"
              : undefined
          }
          className={ctaBtn}
        >
          {applied ? "Applied" : "Apply"}
        </button>
        <button
          type="button"
          onClick={onSave}
          aria-pressed={saved}
          className={ghostBtn}
        >
          <Bookmark className={cn("h-4 w-4", saved && "fill-current")} aria-hidden="true" />
          {saved ? "Saved" : "Save"}
        </button>
        {overdue && (
          <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--bad)]">
            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> Deadline passed
          </span>
        )}
      </div>

      {/* Posting body */}
      <div className="mt-8 space-y-8 border-t border-divider pt-8">
        {job.briefDescription &&
          job.briefDescription
            .split(/\n{2,}/)
            .filter((p) => p.trim())
            .map((p, i) => (
              <p key={i} className="text-base leading-relaxed text-stone">
                {p}
              </p>
            ))}
        <PostingSection
          title="Qualifications"
          html={job.otherQualificationsHtml}
          text={job.otherQualifications}
        />
        <PostingSection title="Compensation" html={job.compensationHtml} text={job.compensationPackage} />
        {/* Competency Requirements — folded, verbatim parity with the public
            frontpage's posting pane (public-landing.tsx): the content runs a
            full page long, so it stays a dropdown until the reader opens it
            and never covers the rest of the details. */}
        {job.position?.keyCompetency?.trim() && (
          <CollapsibleSection title="Competency Requirements" headingClassName="text-lg font-medium">
            <div
              className="rich-text text-base leading-relaxed text-stone"
              dangerouslySetInnerHTML={{ __html: job.position.keyCompetency }}
            />
          </CollapsibleSection>
        )}
      </div>
    </div>
  );
}
