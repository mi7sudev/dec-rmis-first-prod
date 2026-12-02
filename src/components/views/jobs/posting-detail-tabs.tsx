"use client";

// ============================================================================
// RMIS — Shared job-posting DETAIL sections (Task 39).
// Extracted VERBATIM from views/jobs/job-posting-detail.tsx so the job
// posting PAGE and the applicant's application-detail MODAL render the exact
// same "Description | Requirements" tab anatomy (user directive: the
// application modal must match the job detail UI/UX). Exports:
//   sgLabel     — Salary Grade caption ("SG19/1")
//   RichOrPlain — rich HTML body when present, else pre-line plain text
//   INK_CTA     — the posting pane's fixed dark-ink slab CTA; the class string
//                 lives in ui/buttons (inkSlabBtn) like every other button —
//                 re-exported here for the pane's import surface
//   DetailTabs  — the "Description | Requirements" tab section (Task 30:
//                 Description = Overview + Compensation + Timeline;
//                 Requirements = Qualifications + MQR + Competency Requirements)
// RichOrPlain moved with DetailTabs because the page's remaining call site
// (the mobile sheet's Competency Requirements fold) imports it back from here; the
// mobile drawer keeps its own 15px SheetRich reading size.
// 2026-11-24 design-language pass: full tablist keyboard support (roving
// tabindex + arrow keys), hairline/voice tokens aligned with the ladder
// (divider hairlines, stone inactive tabs, eyebrow fact labels), 5-step
// rhythm, semibold section headings.
// ============================================================================

import { useRef, useState } from "react";
import { Clock } from "lucide-react";
import { deadlineState, formatDate } from "@/lib/client";
import { CollapsibleSection } from "@/components/jobs/collapsible-section";
import { inkSlabBtn } from "@/components/ui/buttons";
import type { JobWire } from "@/lib/router";

export function sgLabel(grade: string | null | undefined, step: string | null | undefined): string {
  if (!grade) return "-";
  return step ? `SG${grade}/${step}` : `SG${grade}`;
}

export function RichOrPlain({ html, text }: { html?: string | null; text?: string | null }) {
  if (html && html.trim()) {
    return (
      <div
        className="rich-text text-sm leading-relaxed text-stone"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  if (text && text.trim()) {
    return <p className="whitespace-pre-line text-sm leading-relaxed text-stone">{text}</p>;
  }
  return <p className="text-sm text-stone">Not provided.</p>;
}

/* The posting pane's fixed dark-ink slab CTA — the single source is
   ui/buttons.ts (inkSlabBtn); re-exported under the pane's historical name. */
export { inkSlabBtn as INK_CTA } from "@/components/ui/buttons";

export function DetailTabs({ job }: { job: JobWire }) {
  const pos = job.position;
  const dl = deadlineState(job.deadlineDate);
  const [tab, setTab] = useState<"description" | "requirements">("description");
  // Full tablist keyboard contract — roving tabindex + ArrowLeft/ArrowRight
  // (the ARIA tabs pattern the manual tablist was missing).
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const onTablistKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const idx = tabs.findIndex((t) => t.id === tab);
    const next = e.key === "ArrowRight" ? (idx + 1) % tabs.length : (idx - 1 + tabs.length) % tabs.length;
    setTab(tabs[next].id);
    tabRefs.current[next]?.focus();
  };

  const mqrRows: [string, string | null | undefined][] = [
    ["Education", pos?.cscEducation],
    ["Work Experience", pos?.cscWorkExperience],
    ["Training", pos?.cscTraining],
    ["Eligibility", pos?.cscEligibilityGroup],
    ["License / Certification", pos?.license],
  ];
  const visibleMqr = mqrRows.filter(([, v]) => v && !/^(n\/?a|none|na)\.?$/i.test(v.trim()));

  const tabs = [
    { id: "description", label: "Description" },
    { id: "requirements", label: "Requirements" },
  ] as const;

  return (
    <section aria-label="Position information" className="mt-5">
      <div
        role="tablist"
        aria-label="Position information sections"
        onKeyDown={onTablistKeyDown}
        className="flex gap-6 border-b border-divider"
      >
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`job-tab-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            aria-selected={tab === t.id}
            aria-controls={`job-panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`focus-ring relative min-h-[48px] px-1 text-sm transition-colors ${
              tab === t.id
                ? "font-medium text-ink after:bg-primary"
                : "text-stone hover:text-ink after:bg-transparent"
            } after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Description tab (Task 30) — what the job IS: the Overview plus the
          offer facts (compensation + timeline). */}
      <div
        role="tabpanel"
        id="job-panel-description"
        aria-labelledby="job-tab-description"
        hidden={tab !== "description"}
        className="space-y-5 pt-5"
      >
        <div>
          <h2 className="text-base font-semibold text-ink">Overview</h2>
          <div className="mt-2.5">
            <RichOrPlain html={job.briefDescriptionHtml} text={job.briefDescription} />
          </div>
        </div>

        <div>
          <h2 className="text-base font-semibold text-ink">Compensation Package</h2>
          <div className="mt-2.5">
            <RichOrPlain html={job.compensationHtml} text={job.compensationPackage} />
          </div>
        </div>

        <div>
          <h2 className="text-base font-semibold text-ink">Timeline</h2>
          {/* Task 91 (user request) — the Processing tile is gone from the
              applicant-facing tabs (job sheet + application detail modal):
              the processing date is an internal HR scheduling fact. Staff
              still see it in the job workspace record; the API nulls the
              field for non-staff viewers. Published + Deadline remain. */}
          <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-cloud/60 p-4">
              <p className="eyebrow">Published</p>
              <p className="num mt-1 text-sm font-medium text-ink">{formatDate(job.publishDate ?? job.publishedAt)}</p>
            </div>
            <div className="rounded-xl bg-cloud/60 p-4">
              <p className="eyebrow">Deadline</p>
              <p
                className={`num mt-1 flex items-center gap-1.5 text-sm font-medium ${
                  dl.overdue ? "text-[var(--bad)]" : "text-ink"
                }`}
              >
                {/* Hue never carries state alone — the overdue date gets the
                    same Clock glyph the recruitment table pairs with it. */}
                {dl.overdue && <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                {formatDate(job.deadlineDate)}
                {job.deadlineDate ? ` · ${dl.label}` : ""}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Requirements tab (Task 30, user direction) — everything the
          applicant must bring: the posting's Qualifications text, the CSC
          minimum qualification requirements, and the folded Competency
          Requirements
          (Task 25/26 — the content runs a full page long, so it stays a
          dropdown). */}
      <div
        role="tabpanel"
        id="job-panel-requirements"
        aria-labelledby="job-tab-requirements"
        hidden={tab !== "requirements"}
        className="space-y-5 pt-5"
      >
        {(job.otherQualificationsHtml?.trim() || job.otherQualifications?.trim()) && (
          <div>
            <h2 className="text-base font-semibold text-ink">Qualifications</h2>
            <div className="mt-2.5">
              <RichOrPlain html={job.otherQualificationsHtml} text={job.otherQualifications} />
            </div>
          </div>
        )}

        <div>
          <h2 className="text-base font-semibold text-ink">Minimum Qualification Requirements</h2>
          <div className="mt-1">
            {visibleMqr.length > 0 ? (
              visibleMqr.map(([label, value], i) => (
                <div
                  key={label}
                  className={`grid gap-1 py-3.5 sm:grid-cols-[200px_1fr] sm:gap-4 ${
                    i > 0 ? "border-t border-divider" : ""
                  }`}
                >
                  <p className="text-sm font-medium text-ink">{label}</p>
                  <p className="text-sm leading-relaxed text-stone">{value}</p>
                </div>
              ))
            ) : (
              <p className="py-3.5 text-sm text-stone">
                No minimum requirements published for this position.
              </p>
            )}
          </div>
        </div>

        {/* Task 25/26 — Competency Requirements renders as a DROPDOWN: the content runs
            a full page long, so it stays folded until the reader opens it and
            never covers the rest of the requirements. */}
        {job.position?.keyCompetency?.trim() && (
          <CollapsibleSection title="Competency Requirements">
            <RichOrPlain html={job.position.keyCompetency} text={null} />
          </CollapsibleSection>
        )}
      </div>
    </section>
  );
}
