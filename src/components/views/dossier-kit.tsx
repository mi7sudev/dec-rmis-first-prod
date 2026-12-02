"use client";

// ============================================================================
// RMIS — Dossier visual kit. The ONE source for the candidate-credential
// presentation language, shared by the review workspace modal AND the full
// candidate profile page (2026-11-24 user direction: "match the Full Profile
// page to the Review Queue modal — same ui ux, enterprise minimalist"). Every
// piece below was extracted byte-identical from review-workspace.tsx's
// dossier pass so the modal renders pixel-identical after the move:
//   · DossierSectionCard — dlg-card + icon-chip header + count pill (plus the
//     decision-rail jump/flash affordances, optional)
//   · DossierAbout — composed bio + contact tiles + personal-facts grid +
//     character references
//   · ExperienceTimeline — the white stat strip + reui timeline (gutter
//     month-year ranges, hollow rail dots, tenure pills)
//   · EducationList / TrainingList / EligibilityList / AwardList — the
//     shadowed white entry cards
//   · DossierDocuments — kind-chip document rows with the shared preview
//     modal (preview state owned here, so hosts stay lean)
// Rows are schemaless snapshot rows (ReviewSnapshotRow on the wire; the live
// admin-payload rows are structurally identical projections), so one renderer
// serves both the frozen dossier snapshots and the live registry.
// ============================================================================

import { useState, type ReactNode, type RefObject } from "react";
import { Eye, Mail, MapPin, Phone, UserRound, type LucideIcon } from "lucide-react";
import { EmptyNote, IconChip, StatusPill, type ChipTone } from "@/components/ui/shell";
import { pillClass } from "@/lib/status-ui";
import { formatDate, humanize } from "@/lib/client";
import {
  DocumentPreviewModal, documentStatusChip, fileKind, type PreviewDoc,
} from "@/components/ui/document-preview";
import { cn } from "@/lib/utils";
import {
  Timeline, TimelineContent, TimelineDate, TimelineHeader,
  TimelineIndicator, TimelineItem, TimelineSeparator, TimelineTitle,
} from "@/components/reui/timeline";

// ── Wire shape ──────────────────────────────────────────────────────────────

/** A schemaless credential row — the frozen snapshot row (ReviewSnapshotRow)
 *  or the live admin-payload row; both carry the same PDS projections. */
export type DossierRow = Record<string, unknown>;

// ── Display helpers ─────────────────────────────────────────────────────────

export function str(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  const s = String(v).trim();
  return s;
}

export function snapshotDisplayDate(v: unknown): string {
  const s = str(v);
  if (!s) return "";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : formatDate(d);
}

/** "Jun 2011" — month-year compact of a snapshot date (day dropped) for the
    Work Experience timeline gutter. Falls back to the raw display string. */
function monthYearCompact(v: unknown): string {
  const d = snapshotDisplayDate(v);
  return d.replace(/\s\d{1,2},/, "") || d;
}

/** "2 yrs 6 mos" duration from an experience row's date range. */
function experienceDuration(row: DossierRow): string {
  const from = new Date(str(row.dateFrom)).getTime();
  const to = row.isPresentWork === true ? Date.now() : new Date(str(row.dateTo)).getTime();
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return "";
  const months = Math.max(0, Math.floor((to - from) / (30.44 * 86_400_000)));
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} yr${y === 1 ? "" : "s"}` : "", m ? `${m} mo${m === 1 ? "" : "s"}` : ""]
    .filter(Boolean)
    .join(" ");
}

/** Row duration in whole months (date-range based; the Work Experience
    headline strip totals these when a row carries no yearDecimal). Mirrors
    experienceDuration's math without formatting. */
function rowMonths(row: DossierRow): number {
  const from = new Date(str(row.dateFrom)).getTime();
  const to = row.isPresentWork === true ? Date.now() : new Date(str(row.dateTo)).getTime();
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return 0;
  return Math.max(0, Math.floor((to - from) / (30.44 * 86_400_000)));
}

/** Document extension label → icon-chip tone (the Documents tab's colored
    file tiles: PDF rose, DOC blue, XLS emerald, IMG gold, other slate). */
function docKindTone(label: string): ChipTone {
  const k = label.toUpperCase();
  if (k.includes("PDF")) return "rose";
  if (k.includes("DOC")) return "blue";
  if (k.includes("XLS")) return "emerald";
  if (k.includes("IMG")) return "gold";
  return "slate";
}

// ── Dossier section card ────────────────────────────────────────────────────

/** Plain dossier card (title + optional count pill + body) — the reference
    design's stacked "About" / "Work Experience" card anatomy.
    Evaluator pass (2026-11-21): the card doubles as a JUMP TARGET — the
    decision rail's "view evidence in dossier" links and the credentials
    chips scroll a card into view and flash a ring so the evaluator always
    sees where they landed. cardRef + flash are optional and default off,
    so every existing call site renders pixel-identical.
    Visual pass (2026-11-21 "less dull"): optional icon-chip header — each
    dossier card leads with its dimension glyph on a tone tile, giving the
    left column a color rhythm instead of seven identical gray titles. */
export function DossierSectionCard({
  title,
  count,
  icon,
  tone = "blue",
  children,
  cardRef,
  flash,
}: {
  title: string;
  count?: number;
  icon?: LucideIcon;
  tone?: ChipTone;
  children: ReactNode;
  cardRef?: RefObject<HTMLDivElement | null>;
  flash?: boolean;
}) {
  return (
    <section
      ref={cardRef}
      className={cn(
        "dlg-card scroll-mt-4 p-5 transition-shadow duration-300",
        flash && "ring-2 ring-[var(--primary)]/55"
      )}
    >
      <div className="flex items-center gap-2.5">
        {icon && <IconChip icon={icon} tone={tone} size={28} iconSize={14} />}
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {typeof count === "number" && (
          <span className="dlg-pill num bg-white px-2 py-0.5 text-[11px] font-medium text-stone">{count}</span>
        )}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

// ── About card ──────────────────────────────────────────────────────────────

// Composed bio (experience → education → eligibility) plus the contact rows,
// personal facts and character references — the reference design's About
// card. Grounded in the schemaless profile row, so the frozen review
// snapshot and the live registry payload feed it identically.

export function DossierAbout({
  profile,
  refs,
  exps,
  edus,
  eligs,
  fallbackEmail,
  extraContact,
}: {
  profile: DossierRow;
  /** Character references; when omitted they are read off
      profile.characterReferences (the snapshot's embedding). */
  refs?: DossierRow[];
  exps: DossierRow[];
  edus: DossierRow[];
  eligs: DossierRow[];
  /** Second-choice email when the profile row carries none (the dossier
      applicant projection). */
  fallbackEmail?: string | null;
  /** Additional contact rows below the canonical email / phone / address
      trio (the full profile page carries every phone on record). */
  extraContact?: { icon: LucideIcon; value: string }[];
}) {
  const p = profile;
  const referenceRows = refs ?? (Array.isArray(p.characterReferences) ? (p.characterReferences as DossierRow[]) : []);

  // Experience span → opening sentence.
  let earliest: number | null = null;
  let latestEnd: number | null = null;
  for (const r of exps) {
    const f = Date.parse(str(r.dateFrom));
    if (!Number.isNaN(f)) earliest = earliest === null ? f : Math.min(earliest, f);
    const t = r.isPresentWork === true ? Date.now() : Date.parse(str(r.dateTo));
    if (!Number.isNaN(t)) latestEnd = latestEnd === null ? t : Math.max(latestEnd, t);
  }
  const years =
    earliest !== null && latestEnd !== null ? Math.floor((latestEnd - earliest) / (365.25 * 86_400_000)) : 0;
  const current = exps.find((r) => r.isPresentWork === true) ?? exps[exps.length - 1];
  const openLabel =
    years >= 1
      ? `${years}+ year${years === 1 ? "" : "s"} of professional experience`
      : exps.length
        ? "Early-career professional"
        : "";
  const s1 = exps.length
    ? `${openLabel || "Work history on file"}${
        current
          ? `, most recently as ${str(current.positionTitle) || "a role"}${
              str(current.employerName) ? ` at ${str(current.employerName)}` : ""
            }`
          : ""
      }.`
    : "";
  const edu = edus[0];
  const eduCourse = edu ? str(edu.course) || str(edu.degree) : "";
  const s2 = edu
    ? `Holds ${str(edu.educationLevel) || "a degree"}${eduCourse ? ` in ${eduCourse}` : ""}${
        str(edu.schoolName) ? ` from ${str(edu.schoolName)}` : ""
      }${str(edu.yearGraduated) ? `, graduated ${str(edu.yearGraduated)}` : ""}.`
    : "";
  const eligTitles = eligs.map((e) => str(e.title) || str(e.eligibilityTitle)).filter(Boolean);
  const s3 = eligTitles.length
    ? `Civil service eligibility: ${eligTitles.slice(0, 2).join(" and ")}${eligTitles.length > 2 ? ", among others" : ""}.`
    : "";
  const bio = [s1, s2, s3].filter(Boolean).join(" ") || "No profile summary on file yet — review the credential sections below.";

  const contact = [
    { icon: Mail, value: str(p.emailAddress) || str(fallbackEmail) },
    { icon: Phone, value: str(p.mobileNumber) || str(p.contactNumber) },
    { icon: MapPin, value: str(p.presentAddress) },
    ...(extraContact ?? []),
  ].filter((r) => r.value);
  const facts = [
    { label: "Gender", value: str(p.gender) },
    { label: "Civil status", value: str(p.civilStatus) },
    { label: "Birth date", value: snapshotDisplayDate(p.birthDate) },
    { label: "Birth place", value: str(p.birthPlace) },
  ].filter((f) => f.value);

  return (
    <DossierSectionCard title="About" icon={UserRound} tone="slate">
      <p className="text-sm leading-relaxed text-stone">{bio}</p>
      {contact.length > 0 && (
        <div className="mt-3 space-y-1.5 rounded-xl bg-white p-3 shadow-sm">
          {contact.map(({ icon: Icon, value }, i) => (
            <p key={i} className="flex items-center gap-2.5 text-[13px] text-stone">
              <span
                aria-hidden
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--info-bg)] text-[var(--info)]"
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0 truncate" title={value}>
                {value}
              </span>
            </p>
          ))}
        </div>
      )}
      {facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {facts.map((f) => (
            <div key={f.label} className="min-w-0 rounded-lg bg-white px-2.5 py-2 shadow-sm">
              <dt className="text-[11px] uppercase tracking-wide text-pebble">{f.label}</dt>
              <dd className="num mt-0.5 truncate text-[13px] font-semibold text-ink" title={f.value}>
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {referenceRows.length > 0 && (
        <div className="mt-3 rounded-xl bg-white p-3 shadow-sm">
          <p className="text-[13px] font-medium text-stone">Character references</p>
          <ul className="mt-1.5 space-y-1">
            {referenceRows.map((r, i) => (
              <li key={i} className="text-[13px] text-ink">
                {[str(r.name), str(r.address), str(r.telephone) || str(r.contactNumber)].filter(Boolean).join(" · ") || "-"}
              </li>
            ))}
          </ul>
        </div>
      )}
    </DossierSectionCard>
  );
}

// ── Experience timeline ─────────────────────────────────────────────────────

/** Reference-style Work Experience — reui vertical timeline (c-timeline-2).
    Evaluator pass (2026-11-21): a headline strip above the list carries the
    #1 fact the experience requirement leans on — total years + role count +
    the current role — so the evaluator gets the span without summing rows
    by eye. yearDecimal (the requirements engine's own input) leads; the
    date-range month total is the fallback for legacy snapshots. Rows with
    an ongoing employment wear a green Current pill.
    Visual pass (2026-11-21, user direction "use the reui timeline"): the
    rows ride the ReUI timeline — a month-year range sits in a right-aligned
    gutter beside the rail (sm+; stacks above the entry on mobile), the
    employer + Current pill headline the item, the role and the full-
    precision date · employment line trail below, and the tenure pill holds
    the right edge (the classic ATS tenure read). defaultValue 0 keeps the
    binary completed spine off — history rows are facts, not progress
    steps; the current employer's dot fills via an inner glyph instead. */
export function ExperienceTimeline({ rows }: { rows: DossierRow[] }) {
  if (!rows.length) return <EmptyNote>No work experience entries on file.</EmptyNote>;
  const decimalTotal = rows.reduce(
    (s, w) => s + (typeof w.yearDecimal === "number" ? (w.yearDecimal as number) : 0),
    0
  );
  const years = decimalTotal > 0 ? decimalTotal : rows.reduce((s, w) => s + rowMonths(w), 0) / 12;
  const rounded = years >= 10 ? Math.round(years) : Math.round(years * 10) / 10;
  const current = rows.find((r) => r.isPresentWork === true);
  const currentLabel = current
    ? [str(current.positionTitle), str(current.employerName)].filter(Boolean).join(" · ")
    : "";
  return (
    <div className="space-y-5">
      {(years > 0 || currentLabel) && (
        <div className="flex flex-wrap items-stretch divide-x divide-divider overflow-hidden rounded-xl bg-white shadow-sm">
          {years > 0 && (
            <div className="px-4 py-2.5">
              <p className="num text-lg font-semibold leading-6 text-ink">
                {rounded} <span className="text-xs font-medium text-stone">yr{years >= 2 ? "s" : ""}</span>
              </p>
              <p className="text-[11px] leading-4 text-stone">Total experience</p>
            </div>
          )}
          <div className="px-4 py-2.5">
            <p className="num text-lg font-semibold leading-6 text-ink">{rows.length}</p>
            <p className="text-[11px] leading-4 text-stone">Role{rows.length === 1 ? "" : "s"} on file</p>
          </div>
          {currentLabel && (
            <div className="min-w-0 flex-1 basis-40 px-4 py-2.5">
              <p className="truncate text-[13px] font-medium leading-6 text-ink" title={currentLabel}>
                {currentLabel}
              </p>
              <p className="text-[11px] leading-4 text-stone">Current role</p>
            </div>
          )}
        </div>
      )}
      <Timeline defaultValue={0} className="w-full">
        {rows.map((r, i) => {
          const employer = str(r.employerName);
          const role = str(r.positionTitle);
          const dur = experienceDuration(r);
          const isPresent = r.isPresentWork === true;
          const fromC = monthYearCompact(r.dateFrom);
          const toC = isPresent ? "Present" : monthYearCompact(r.dateTo);
          const gutter = fromC || toC ? `${fromC || "—"} – ${toC || "—"}` : "—";
          return (
            <TimelineItem
              key={i}
              step={i + 1}
              className="sm:group-data-[orientation=vertical]/timeline:ms-40"
            >
              <TimelineHeader>
                <TimelineSeparator />
                {/* Gutter range (sm+): month-year precision right-aligned
                    beside the rail; stacks above the entry on mobile. */}
                <TimelineDate className="num text-[11px] font-semibold text-stone sm:group-data-[orientation=vertical]/timeline:absolute sm:group-data-[orientation=vertical]/timeline:-left-40 sm:group-data-[orientation=vertical]/timeline:w-28 sm:group-data-[orientation=vertical]/timeline:text-right">
                  {gutter}
                </TimelineDate>
                <div className="flex items-start justify-between gap-3">
                  <TimelineTitle className="flex min-w-0 flex-1 items-center gap-2 text-[13.5px] font-semibold text-ink sm:-mt-0.5">
                    <span className="truncate">{employer || role || "—"}</span>
                    {isPresent && <span className={pillClass("ok") + " shrink-0"}>Current</span>}
                  </TimelineTitle>
                  {dur && (
                    <span className="num shrink-0 rounded-full bg-fog px-2.5 py-1 text-[11px] font-semibold text-ink">
                      {dur}
                    </span>
                  )}
                </div>
                {/* Hollow rail dot per the c-timeline-2 pattern; the current
                    employer's dot fills via an inner glyph. */}
                <TimelineIndicator className="flex items-center justify-center">
                  {isPresent && <span aria-hidden className="block size-1.5 rounded-full bg-primary" />}
                </TimelineIndicator>
              </TimelineHeader>
              <TimelineContent className="mt-0.5">
                {employer && role && <p className="text-[13px] leading-5 text-stone">{role}</p>}
                <p className="num mt-0.5 text-xs leading-4 text-stone">
                  {[
                    (str(r.dateFrom) || str(r.dateTo)) &&
                      `${snapshotDisplayDate(r.dateFrom) || "—"} – ${
                        isPresent ? "Present" : snapshotDisplayDate(r.dateTo) || "—"
                      }`,
                    str(r.statusOfEmployment),
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
              </TimelineContent>
            </TimelineItem>
          );
        })}
      </Timeline>
    </div>
  );
}

// ── Credential lists ────────────────────────────────────────────────────────

export function EducationList({ rows }: { rows: DossierRow[] }) {
  if (!rows.length) return <EmptyNote>No education entries on file.</EmptyNote>;
  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="rounded-lg bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-medium text-ink">{str(r.degree) || str(r.course) || str(r.specifyOthers) || "-"}</p>
            {r.ongoing === true && <span className={pillClass("neutral") + " shrink-0"}>Ongoing</span>}
          </div>
          <p className="mt-1 text-xs text-stone">
            {[str(r.educationLevel), str(r.schoolName)].filter(Boolean).join(" · ") || "-"}
          </p>
          <p className="num mt-0.5 text-xs text-stone">
            {[str(r.yearFrom) && `${str(r.yearFrom)}–${str(r.yearTo) || (r.ongoing ? "Present" : "")}`, str(r.yearGraduated) && `Graduated ${str(r.yearGraduated)}`, str(r.unitsEarned) && `${str(r.unitsEarned)} units`]
              .filter(Boolean)
              .join(" · ") || "-"}
          </p>
          {str(r.awards) && <p className="mt-1 text-xs text-stone">Honors: {str(r.awards)}</p>}
        </div>
      ))}
    </div>
  );
}

export function TrainingList({ rows }: { rows: DossierRow[] }) {
  if (!rows.length) return <EmptyNote>No training entries on file.</EmptyNote>;
  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="rounded-lg bg-white p-4 shadow-sm">
          <p className="text-sm font-medium text-ink">{str(r.title) || "-"}</p>
          <p className="num mt-1 text-xs text-stone">
            {[str(r.typeOfTraining), str(r.numberHours) && `${str(r.numberHours)} hrs`, str(r.hourDecimal) && `${str(r.hourDecimal)} hrs`]
              .filter(Boolean)
              .join(" · ") || "-"}
          </p>
          <p className="num mt-0.5 text-xs text-stone">
            {snapshotDisplayDate(r.dateFrom) || snapshotDisplayDate(r.dateTo)
              ? `${snapshotDisplayDate(r.dateFrom) || "-"} – ${snapshotDisplayDate(r.dateTo) || "-"}`
              : "-"}
          </p>
        </div>
      ))}
    </div>
  );
}

export function EligibilityList({ rows }: { rows: DossierRow[] }) {
  if (!rows.length) return <EmptyNote>No eligibility records on file.</EmptyNote>;
  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="rounded-lg bg-white p-4 shadow-sm">
          <p className="text-sm font-medium text-ink">{str(r.title) || str(r.eligibilityTitle) || "-"}</p>
          <p className="num mt-1 text-xs text-stone">
            {[str(r.rating) && `Rating: ${str(r.rating)}`, snapshotDisplayDate(r.examDate), str(r.examPlace), str(r.licenseNumber) && `License ${str(r.licenseNumber)}`]
              .filter(Boolean)
              .join(" · ") || "-"}
          </p>
        </div>
      ))}
    </div>
  );
}

export function AwardList({ rows }: { rows: DossierRow[] }) {
  if (!rows.length) return <EmptyNote>No awards or accomplishments on file.</EmptyNote>;
  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="rounded-lg bg-white p-4 shadow-sm">
          <p className="text-sm font-medium text-ink">{str(r.details) || "-"}</p>
          <p className="num mt-1 text-xs text-stone">
            {[str(r.recognitionType), str(r.scope), str(r.provider), snapshotDisplayDate(r.dateGranted)]
              .filter(Boolean)
              .join(" · ") || "-"}
          </p>
        </div>
      ))}
    </div>
  );
}

// ── Documents ───────────────────────────────────────────────────────────────

/** Kind-chip document rows + the shared preview modal (preview state owned
    here so every host — review modal tab and full profile page — renders the
    exact same row anatomy and viewer). */
export function DossierDocuments({ docs }: { docs: PreviewDoc[] }) {
  const [previewDoc, setPreviewDoc] = useState<PreviewDoc | null>(null);
  if (docs.length === 0) return <EmptyNote>No documents uploaded.</EmptyNote>;
  return (
    <>
      <div className="space-y-3">
        {docs.map((doc) => {
          const chip = documentStatusChip(doc);
          const kindLabel = fileKind(doc.originalName);
          const tone = docKindTone(kindLabel);
          const toneClass =
            tone === "rose" ? "chip-rose" : tone === "blue" ? "chip-blue" : tone === "emerald" ? "chip-emerald" : tone === "gold" ? "chip-gold" : "chip-slate";
          return (
            <div key={doc.id ?? doc.filePath} className="flex items-center gap-3 rounded-lg bg-white p-4 shadow-sm">
              <span className={cn("chip h-9 w-9 shrink-0 text-[10px] font-bold tracking-wide", toneClass)} aria-hidden>
                {kindLabel}
              </span>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setPreviewDoc(doc)}
                  className="focus-ring block w-full cursor-pointer truncate rounded text-left text-sm font-medium text-ink transition-colors hover:text-primary"
                  title={doc.originalName}
                >
                  {doc.originalName}
                </button>
                <p className="num mt-0.5 text-xs text-stone">
                  {humanize(doc.category)} · {Math.max(1, Math.round(doc.size / 1024))} KB · {formatDate(doc.createdAt)}
                </p>
              </div>
              {chip && <StatusPill status={chip.label} variant={chip.variant} pulse={chip.pulse} className="shrink-0" />}
              <button
                type="button"
                onClick={() => setPreviewDoc(doc)}
                aria-label={`View ${doc.originalName}`}
                className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone transition-colors hover:bg-fog hover:text-ink"
              >
                <Eye className="h-4 w-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
      <DocumentPreviewModal
        doc={previewDoc}
        open={previewDoc !== null}
        onOpenChange={(o) => {
          if (!o) setPreviewDoc(null);
        }}
      />
    </>
  );
}
