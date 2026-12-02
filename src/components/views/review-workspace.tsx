"use client";

// ============================================================================
// RMIS — Evaluator review workspace (spec §7.9, §9.3).
// Default export = smart wrapper: with an `applicationId` prop it renders the
// workspace body (used inside the review-queue modal); without one it reads
// the deep-link `#/evaluator-review?id=<applicationId>` from useHashRoute and
// renders page-style with a close action back to the review queue.
// LEFT = frozen-snapshot dossier (capsule section tabs), RIGHT = decision
// rail (requirements match, credentials, decisions, notices — the old
// standalone state banner was removed as a duplicate: the status pill
// already lives in the dossier header, and Task 60 retired the rail's
// Direct email card in favor of the header's Send Email action). Enterprise
// polish pass:
// functional status pills/dots only — every handler, fetch, and confirmation
// dialog is unchanged.
// Rail polish (user QA 2026-02): decision buttons wear the EXACT color of
// the status they produce (Start Review = blue CTA → Under Review family,
// Shortlist = solid --ok green → Shortlisted pill, Not Shortlisted = solid
// --bad red → Rejected pill); the Notices card carries icon-led
// meta rows and a quieter empty state (the Direct email card was retired in
// Task 60).
// Declutter pass (user QA 2026-11-23, "remove Credentials on file and the
// qualified/standards recap — the matching panel already says it"): the
// rail's Credentials-on-file grid is retired (the dossier tabs + section
// counts carry the same facts) and the Decision card leads straight with
// its actions — the verdict recap tile and the derived advisory banner
// duplicated the MatchingPanel's gauge, chips and checklist.
// Rail polish 2 (user QA 2026-02): "Requirements match" cards now lead with
// their category (Education / Experience / Training / Eligibility) — the old
// layout buried the dimension in a bottom-right chip that read like a stray
// word after the content — and a segmented scorecard meter visualizes
// "N of M standards met" (one segment per relevant check, colored by its
// status). Dimensions that are not required collapse to a single muted line
// under a "Not required for this posting" caption, killing the old
// "None required" + "Not required" double-say.
// Bevel pass: shared page header with round back affordance, white dossier
// panel with cloud/60 snapshot tiles + capsule tabs, cloud decision-rail
// cards with white/70 interior tiles, brand-blue links, blue decision
// capsules. Zero logic changes.
// Wave-3 premium pass: warm monogram dossier header, gradient ink→ember
// active-tab underline, tone chips on verdict actions, mini emerald/rose
// requirement indicators, IconChip rail headers.
// Decision flow: Shortlist / Not Shortlisted each open a decision composer
// dialog (remarks optional) — its Confirm is guarded by a decision
// confirmation dialog, exactly like the direct-email composer. Decision
// actions now carry solid semantic fills (see Rail polish note above) with
// plain white lucide glyphs. Direct email
// is a composer dialog opened from the header card's "Send Email" action
// (Task 60: the rail's Direct email card — recipient line, attachment note,
// button and history — was removed as a duplicate), with the recipient
// auto-retrieved from the applicant profile.
// Task 31 — the notice and direct-email dialogs run the sign-in/sign-up
// error contract: the submit button is never disabled for required-field
// gaps, clicking validates + shakes the offending fields (official Input
// `error` prop / glue Textarea, via the shared field-errors hook), and a
// field's error clears the moment it is corrected (reward early, punish late).
// Task 32 — both dialogs now CARRY THE SIGN-IN/SIGN-UP LOOK exactly: the
// bordered dialog card, auth header typography, single-column gap-5 flow of
// icon-led fields with reserved error lines, the official StatefulButton
// submit lifecycle, and the block's EXACT error timing via useAuthErrors —
// "flags a field only once it is left, then clears the moment it is fixed"
// (rules derived on every render; touch on blur; submit reveals all gaps).
// Candidate-page redesign (user direction, reference screenshot): the dossier
// reads like a modern ATS candidate page — ONE header card (avatar · name +
// status pill · icon meta · key-facts grid · Send Email · pipeline stepper
// with a days counter), then a STACKED card dossier on the left (About, Work
// Experience, Education, Training, Eligibility, Awards, Documents — the
// capsule tabs are gone) and the decision rail on the right (matching panel
// with a big match % and an expandable check list; credentials as chips).
// Task 25 (user direction) — the grounded AI Summary card (and its
// GET /api/evaluator/applications/[id]/summary LLM route) is RETIRED — not
// part of the agency's process. Every other handler, fetch and dialog is
// unchanged.
// MOM 2026-10-14 (rev 2) — the BEUI pill navs below the "Work Experience"
// card SWITCH content: only the SELECTED section's card renders below the
// strip (default Education) — the exact behavior of the pre-redesign capsule
// tabs, narrowed to Education / Training / Eligibility / Awards / Documents.
// ============================================================================

import { memo, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { toast } from "@/lib/toast";
import {
  AlertTriangle, ArrowUpRight, Award, BadgeCheck, BookOpen, Briefcase, BriefcaseBusiness,
  Check, ChevronDown, Eye, FileText, Gavel, GraduationCap, History, Inbox,
  ListChecks, Mail, MailOpen, MapPin,
  CheckCircle2, MessageSquareWarning, Minus, Mails, Paperclip, Plus, RotateCcw, ScanSearch, Tag, Trash2, Video, X, XCircle,
  type LucideIcon,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
// BEUI Phase 8 — official Input (beui.dev/r/input, vendored at
// src/components/motion/input) + the sanctioned RMIS glue Textarea
// (src/components/forms/textarea): label prop renders the field's own label,
// onChange receives the string. Task 32 adds the official StatefulButton
// submit lifecycle and the auth-exact useAuthErrors timing.
import { Input } from "@/components/motion/input";
import { StatefulButton } from "@/components/motion/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/forms/textarea";
import { useAuthErrors } from "@/components/forms/field-errors";
import {
  EmptyState, ErrorCard, IconChip, MonogramAvatar, PageHeader, SkeletonRows,
  StatusPill, VerdictPill, dialogScroll, type ChipTone,
} from "@/components/ui/shell";
import {
  ghostBtn, ctaBtn, ctaOkBtn, ctaBadBtn, ghostBadModifier, ghostOkModifier,
} from "@/components/ui/buttons";
import { apiFetch, errorMessage, formatDate, formatDateTime, fullName } from "@/lib/client";
import { canUse } from "@/lib/capabilities";
import { useSession } from "@/components/session-provider";
// Dossier visual kit (2026-11-24): the candidate-credential presentation
// language moved to views/dossier-kit so the full candidate profile page
// speaks the EXACT same anatomy (user direction: "same ui ux on the complete
// profile page just like on what we have in review queue modal") — aliased
// here so every modal call site stays unchanged.
import {
  str,
  DossierSectionCard as SectionCard,
  DossierAbout,
  DossierDocuments,
  ExperienceTimeline as WorkExperienceCard,
  EducationList as EducationCards,
  TrainingList as TrainingCards,
  EligibilityList as EligibilityCards,
  AwardList as AwardCards,
} from "@/components/views/dossier-kit";
import { getStatusMeta, isRejectedStatus, stageForStatus } from "@/lib/status";
import { pillClass, deliveryStatusMeta, STAGE_GLYPH } from "@/lib/status-ui";
import { verdictMetaOf } from "@/lib/verdict";
import { noticeKindFromSubject, NOTICE_KIND_LABELS, type NoticeKind } from "@/lib/notice-types";
import { navigate, useHashRoute } from "@/lib/router";
import { divisionFullName } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { RequirementCheck, RequirementsReport } from "@/lib/requirements";
// The GET /api/evaluator/applications/[id] wire shape is the shared Review
// Dossier contract (server seam: lib/review-dossier) — imported, not
// re-declared (architecture candidate ①, 2026-10-22).
import type { ReviewDossier } from "@/lib/review-dossier-types";
// AI Summary card (2026-11-21 user direction) — the evaluator-triggered,
// source-tagged analysis living at the top of the decision rail.
import { AiSummaryCard } from "@/components/views/ai-summary-card";

// ── Wire shapes ────────────────────────────────────────────────────────────

type NoticeRow = {
  id: number;
  type: NoticeKind;
  /** Server-computed display label (NOTICE_KIND_LABELS on the ONE table). */
  label: string;
  subject: string;
  status: string;
  to: string;
  sentAt: string;
};

type NoticeSendResult = {
  type: string;
  email: { status: string; to?: string; error?: string | null };
  sms: { status: string; to?: string; error?: string | null };
};

// ── Small shared visuals ────────────────────────────────────────────────────

// Status pills, verdict pills, the monogram avatar, ledger rows, empty notes
// and the button capsules are the shared shell primitives (ui/shell +
// ui/buttons) — single source of truth, no local copies.
// Verdict meaning captions come from the ONE verdict table (lib/verdict) —
// the former local VERDICT_MEANING copy is retired (machine pass 2026-11-19).

/** Requirement check status → mini matched/missing indicator chip. */
function checkChip(status: string): { icon: typeof Check; tone: ChipTone } {
  switch (status) {
    case "MET":
      return { icon: Check, tone: "emerald" };
    case "NOT_MET":
      return { icon: X, tone: "rose" };
    case "REVIEW":
      return { icon: Eye, tone: "slate" };
    default:
      return { icon: Minus, tone: "slate" };
  }
}

/** Requirement dimension → display label + icon (same icon vocabulary as
    the Credentials on file grid and the dossier tabs). */
const DIMENSION_META: Record<
  RequirementCheck["dimension"],
  { label: string; icon: typeof GraduationCap }
> = {
  education: { label: "Education", icon: GraduationCap },
  experience: { label: "Experience", icon: BriefcaseBusiness },
  training: { label: "Training", icon: BookOpen },
  eligibility: { label: "Eligibility", icon: BadgeCheck },
};

/** Functional tone → the CSS var that draws the matching-panel's gauge ring
    and scorecard segments (all vars flip with dark mode). */
function toneVar(tone: ChipTone): string {
  switch (tone) {
    case "emerald":
      return "var(--ok)";
    case "rose":
      return "var(--bad)";
    case "gold":
      return "var(--warn)";
    case "blue":
      return "var(--brand-500)";
    default:
      return "var(--stone)";
  }
}

/** Verdict variant (status-ui) → chip tone for the gauge ring. */
function verdictTone(variant: string | undefined): ChipTone {
  switch (variant) {
    case "ok":
      return "emerald";
    case "warn":
      return "gold";
    case "bad":
      return "rose";
    case "info":
      return "blue";
    default:
      return "slate";
  }
}

/** Radial match gauge — the matching panel's hero numeral. The ring wears
    the verdict's functional color (ok/warn/bad/brand) so a qualified sweep
    reads green from across the room and a failing one reads red without
    reading a single word. Static SVG (no animation machinery) so the
    bounded modal stays cheap to render. */
function MatchGauge({ pct, tone }: { pct: number; tone: ChipTone }) {
  const size = 92;
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const filled = (Math.min(100, Math.max(0, pct)) / 100) * c;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`${pct} percent of requirements matched`}
      className="shrink-0 drop-shadow-none"
    >
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--divider)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={toneVar(tone)}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${filled} ${c - filled}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x="50%"
        y="50%"
        dominantBaseline="central"
        textAnchor="middle"
        className="num fill-[var(--ink)] text-[19px] font-semibold tracking-tight"
      >
        {pct}%
      </text>
    </svg>
  );
}

/** One segment per relevant standard, colored by its check status — the
    "N of M" story in a single strip (green = met, amber = verify, red =
    missing). Sits under the gauge; the checklist below carries the detail. */
function ScorecardMeter({ checks }: { checks: RequirementCheck[] }) {
  const relevant = checks.filter((c) => c.status !== "NOT_REQUIRED");
  if (relevant.length === 0) return null;
  return (
    <div
      className="flex gap-1"
      role="img"
      aria-label={`${relevant.filter((c) => c.status === "MET").length} of ${relevant.length} standards met`}
    >
      {relevant.map((c, i) => (
        <span
          key={i}
          aria-hidden
          className="h-1.5 flex-1 rounded-full"
          style={{
            background:
              c.status === "MET" ? "var(--ok)" : c.status === "NOT_MET" ? "var(--bad)" : "var(--warn)",
          }}
        />
      ))}
    </div>
  );
}

// ── Dossier presentation language — shared via views/dossier-kit ────────────────

// ── Dossier section tabs (below "Work Experience") ──────────────────────
// MOM 2026-10-14 (rev 2) — user direction: the pill navs below "Work
// Experience" SWITCH content — only the selected section's card is shown
// below the strip (default: Education). The official motion Tabs pill look
// is kept; the earlier jump-link/scroll-spy behavior is retired.

const DOSSIER_SECTIONS = [
  { value: "education", label: "Education", icon: GraduationCap },
  { value: "training", label: "Training", icon: BookOpen },
  { value: "eligibility", label: "Eligibility", icon: BadgeCheck },
  { value: "awards", label: "Awards", icon: Award },
  { value: "documents", label: "Documents", icon: FileText },
] as const;

type DossierSectionValue = (typeof DOSSIER_SECTIONS)[number]["value"];

function DossierSectionNav({
  value,
  onValueChange,
}: {
  value: string;
  onValueChange: (v: string) => void;
}) {
  return (
    <nav aria-label="Dossier sections">
      <Tabs variant="pill" value={value} onValueChange={onValueChange}>
        <TabsList>
          {DOSSIER_SECTIONS.map((s) => (
            <TabsTrigger key={s.value} value={s.value} className="gap-1.5">
              <s.icon className="size-3.5" aria-hidden />
              {s.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </nav>
  );
}

/** Whole days since the application landed (clamped ≥ 0). */
function daysSince(dateIso: string): number {
  const t = new Date(dateIso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
}

// ── Pipeline stepper (header card) ──────────────────────────────────────────
// The reference design's horizontal stage tracker, mapped onto the REAL RMIS
// pipeline (lib/status.ts): Applied → Under Review → Shortlisted — the
// system's terminal stage (Task 60: the offline "Appointment" marker was
// removed per user direction). Rejected collapses the path to Applied →
// (Under Review) → the terminal red node labelled with the stored status —
// glyphs reuse the canonical stage vocabulary.

type StepperNode = {
  key: string;
  label: string;
  icon: LucideIcon;
  state: "done" | "current" | "todo";
  terminal?: boolean;
};

function StageStepper({ status, dateApplied }: { status: string; dateApplied: string }) {
  const stage = stageForStatus(status);
  const days = daysSince(dateApplied);
  const successPath: StepperNode[] = [
    { key: "applied", label: "Applied", icon: STAGE_GLYPH.Applied, state: "todo" },
    { key: "review", label: "Under Review", icon: STAGE_GLYPH["Under Review"], state: "todo" },
    { key: "shortlisted", label: "Shortlisted", icon: STAGE_GLYPH.Shortlisted, state: "todo" },
  ];
  let nodes: StepperNode[];
  if (stage === "Rejected") {
    const terminalLabel = getStatusMeta(status).label;
    nodes = [
      { ...successPath[0], state: "done" },
      { ...successPath[1], state: "todo" },
      {
        key: "terminal",
        label: terminalLabel === "Rejected" ? "Not Shortlisted" : terminalLabel,
        icon: XCircle,
        state: "current",
        terminal: true,
      },
    ];
  } else {
    const idx = successPath.findIndex((n) => n.label === stage);
    nodes = successPath.map((n, i) => ({ ...n, state: i < idx ? "done" : i === idx ? "current" : "todo" }));
  }
  // Visual pass (2026-11-21): the current node wears a soft brand halo —
  // the single strongest "you are here" cue on the header band.
  const nodeStyle = (n: StepperNode): CSSProperties =>
    n.terminal
      ? { background: "var(--bad)", color: "#ffffff", boxShadow: "0 0 0 4px color-mix(in srgb, var(--bad) 14%, transparent)" }
      : n.state === "done"
        ? { background: "var(--primary)", color: "#ffffff" }
        : n.state === "current"
          ? {
              background: "var(--card)",
              border: "2px solid var(--primary)",
              color: "var(--primary)",
              boxShadow: "0 0 0 4px color-mix(in srgb, var(--primary) 14%, transparent)",
            }
          : { background: "var(--card)", border: "1.5px solid var(--divider)", color: "var(--pebble)" };
  const connectorColor = (left: StepperNode, right: StepperNode) =>
    right.terminal ? "var(--bad)" : left.state === "done" ? "var(--primary)" : "var(--divider)";
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <ol aria-label="Application pipeline" className="flex min-w-[320px] flex-1 items-start overflow-x-auto scroll-thin pb-1">
        {nodes.map((n, i) => (
          <li key={n.key} className={cn("flex items-start", i < nodes.length - 1 ? "flex-1" : "shrink-0")}>
            <div className="flex w-[76px] shrink-0 flex-col items-center gap-1 text-center sm:w-20">
              <span aria-hidden className="grid h-10 w-10 place-items-center rounded-full" style={nodeStyle(n)}>
                <n.icon className="h-4 w-4" />
              </span>
              <p
                className={cn(
                  "text-[11px] leading-4",
                  n.state === "current"
                    ? n.terminal
                      ? "font-medium text-[var(--bad)]"
                      : "font-medium text-[var(--primary)]"
                    : "text-stone"
                )}
              >
                <span className="sr-only">Step {i + 1}: </span>
                {n.label}
              </p>
              {n.key === "applied" && (
                <p className="num text-caption leading-tight text-pebble">{formatDate(dateApplied)}</p>
              )}
            </div>
            {i < nodes.length - 1 && (
              <span
                aria-hidden
                className="mt-[18px] h-[3px] min-w-4 flex-1 rounded-full"
                style={{ background: connectorColor(n, nodes[i + 1]) }}
              />
            )}
          </li>
        ))}
      </ol>
      {/* Days counter — the reference card's right end. RMIS tracks the
          application date, not per-stage entry dates, so the caption stays
          honest ("since applied") instead of borrowing "in current stage".
          Visual pass (2026-11-21): white tile with the brand-glass border so
          the numeral pops off the gradient header band. */}
      <div className="shrink-0 rounded-2xl border border-[var(--brand-glass)] bg-white px-5 py-3 text-center shadow-sm">
        <p className="num text-lg font-semibold leading-6 text-[var(--brand-600)]">
          {days === 0 ? "Today" : `${days} day${days === 1 ? "" : "s"}`}
        </p>
        <p className="mt-0.5 text-[11px] leading-4 text-stone">since applied</p>
      </div>
    </div>
  );
}

// ── Snapshot renderers live in views/dossier-kit ──────────────────────────────────────────────────

// ── Decision rail pieces ────────────────────────────────────────────────────

// ── About card lives in views/dossier-kit ────────────────────────────────────────────────────────────
/** Requirement dimension → the dossier jump target its evidence lives in
    (evaluator pass 2026-11-21). */
const DIM_SECTION: Record<RequirementCheck["dimension"], "experience" | DossierSectionValue> = {
  education: "education",
  experience: "experience",
  training: "training",
  eligibility: "eligibility",
};

function MatchingPanel({
  report,
  onJump,
}: {
  report: RequirementsReport;
  /** Dossier jump (evaluator pass 2026-11-21): the expanded check's "view
      evidence in dossier" link scrolls + flashes the matching section card. */
  onJump?: (section: "experience" | DossierSectionValue) => void;
}) {
  // Open-state is a SET now (evaluator pass 2026-11-21): the rows that need
  // the evaluator's attention (REVIEW / NOT_MET) start OPEN so the panel
  // lands on the gaps, not on the passes; an Expand-all control opens every
  // row for a full verification sweep and Collapse-all tidies back up.
  const [openSet, setOpenSet] = useState<Set<number>>(() => {
    const rel = report.checks.filter((c) => c.status !== "NOT_REQUIRED");
    return new Set(rel.map((c, i) => (c.status !== "MET" ? i : -1)).filter((i) => i >= 0));
  });
  const meaning = verdictMetaOf(report.verdict)?.meaning ?? "";
  const relevant = report.checks.filter((c) => c.status !== "NOT_REQUIRED");
  const notRequired = report.checks.filter((c) => c.status === "NOT_REQUIRED");
  const pct = report.requiredCount > 0 ? Math.round((report.metCount / report.requiredCount) * 100) : null;
  const metCount = relevant.filter((c) => c.status === "MET").length;
  const reviewCount = relevant.filter((c) => c.status === "REVIEW").length;
  const missCount = relevant.filter((c) => c.status === "NOT_MET").length;
  // The gauge ring wears the verdict's functional color (qualified = green).
  const gaugeTone = verdictTone(verdictMetaOf(report.verdict)?.variant);
  const allOpen = relevant.length > 0 && relevant.every((_, i) => openSet.has(i));
  const toggleRow = (i: number) =>
    setOpenSet((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <section className="dlg-card p-5">
      <div className="flex items-center gap-3">
        <IconChip icon={ListChecks} tone="blue" size={36} iconSize={16} />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink">Skill &amp; Experience Matching</h3>
          <p className="mt-0.5 text-xs text-stone">{meaning}</p>
        </div>
        <VerdictPill verdict={report.verdict} className="shrink-0" />
      </div>
      {/* Visual pass (2026-11-21 "less dull") — the plain % numeral became
          a radial gauge on a white tile: the ring wears the verdict's
          functional color, the counts + outcome chips ride beside it, and
          the segmented scorecard strip below gives one cell per standard
          (green met · amber verify · red missing). */}
      {pct !== null && (
        <div className="mt-4 flex items-center gap-4 rounded-xl bg-white p-3.5 shadow-sm">
          <MatchGauge pct={pct} tone={gaugeTone} />
          <div className="min-w-0 flex-1">
            <p className="num text-sm font-semibold text-ink">
              {report.metCount} of {report.requiredCount} requirements matched
            </p>
            {/* Outcome chips — the failure mode at a glance: what passed,
                what needs a human eye, what is missing. Chips with a zero
                count stay hidden so a clean sweep reads as one chip. */}
            {relevant.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {metCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--ok)_12%,transparent)] px-2 py-0.5 text-[11px] font-medium text-[var(--ok)]">
                    <Check className="h-3 w-3" aria-hidden />
                    {metCount} met
                  </span>
                )}
                {reviewCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--warn)_12%,transparent)] px-2 py-0.5 text-[11px] font-medium text-[var(--warn)]">
                    <Eye className="h-3 w-3" aria-hidden />
                    {reviewCount} to verify
                  </span>
                )}
                {missCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--bad)_12%,transparent)] px-2 py-0.5 text-[11px] font-medium text-[var(--bad)]">
                    <X className="h-3 w-3" aria-hidden />
                    {missCount} missing
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {/* Segmented scorecard — one cell per relevant standard. */}
      {relevant.length > 0 && (
        <div className="mt-3">
          <ScorecardMeter checks={report.checks} />
        </div>
      )}
      {report.checks.length > 0 ? (
        <div className="mt-3">
          {/* Checklist header — the sweep control (evaluator pass
              2026-11-21): one click opens every row for full verification. */}
          <div className="flex items-center justify-between px-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-pebble">Standards checklist</p>
            <button
              type="button"
              onClick={() => setOpenSet(allOpen ? new Set() : new Set(relevant.map((_, i) => i)))}
              className="focus-ring rounded-md px-2 py-1 text-[11px] font-medium text-[var(--primary)] transition-colors hover:bg-fog"
            >
              {allOpen ? "Collapse all" : "Expand all"}
            </button>
          </div>
          <div className="mt-1.5 max-h-96 space-y-1.5 overflow-y-auto scroll-thin pr-0.5">
          {/* Check list — tile rows (status icon on a tone chip + standard +
              on-file summary); each tile expands in place to the full
              standard, the itemized evidence bullets (the breakdown the
              summary line compresses) AND the jump link to the matching
              dossier section. Visual pass 2026-11-21: the old bare-icon
              hover-rows became white tiles with a ring when open. */}
          {relevant.map((c, i) => {
            const cc = checkChip(c.status);
            const dim = DIMENSION_META[c.dimension];
            const open = openSet.has(i);
            return (
              <div
                key={i}
                className={cn(
                  "rounded-xl bg-white transition-shadow duration-200",
                  open ? "shadow-sm ring-1 ring-[var(--brand-glass)]" : "shadow-sm"
                )}
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggleRow(i)}
                  className="focus-ring flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "chip mt-0.5 h-7 w-7 shrink-0",
                      cc.tone === "emerald" ? "chip-emerald" : cc.tone === "rose" ? "chip-rose" : "chip-gold"
                    )}
                  >
                    <cc.icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-ink">{c.standard || dim.label}</span>
                    <span className="mt-0.5 inline-flex items-center gap-1 text-xs leading-5 text-stone">
                      <dim.icon className="h-3 w-3 shrink-0 text-pebble" aria-hidden />
                      <span className="line-clamp-2">{c.applicantSummary || "nothing on file"}</span>
                    </span>
                  </span>
                  <ChevronDown
                    className={cn("mt-2 h-3.5 w-3.5 shrink-0 text-pebble transition-transform", open && "rotate-180")}
                    aria-hidden
                  />
                </button>
                {open && (
                  <div className="border-t border-divider/70 px-3 pb-3 pt-2.5">
                    <p className="text-[13.5px] leading-relaxed text-ink">{c.standard || "—"}</p>
                    <p className="num mt-1 text-[13px] leading-relaxed text-stone">{c.applicantSummary || "No applicant data on file."}</p>
                    {/* Itemized evidence — what the summary line compresses:
                        the per-entry breakdown the evaluator verifies against. */}
                    {c.evidence.length > 0 && (
                      <ul className="mt-2 space-y-2 rounded-lg bg-fog p-3">
                        {c.evidence.map((ev, j) => (
                          <li key={j} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-stone">
                            <span aria-hidden className="mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--primary)]/60" />
                            <span className="min-w-0">{ev}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {/* Jump to the evidence — the rail-to-dossier cross-link:
                        scrolls + flashes the matching section card so the
                        evaluator never hunts for where a credential lives. */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {onJump && (
                        <button
                          type="button"
                          onClick={() => onJump(DIM_SECTION[c.dimension])}
                          className="focus-ring inline-flex items-center gap-1 rounded-full bg-[var(--wash)] px-2.5 py-1 text-xs font-medium text-[var(--brand-600)] transition-colors hover:bg-[color-mix(in_srgb,var(--brand-500)_16%,var(--wash))]"
                        >
                          View {dim.label.toLowerCase()} in dossier
                          <ArrowUpRight className="h-3 w-3" aria-hidden />
                        </button>
                      )}
                      {c.shortfall && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bad-bg)] px-2.5 py-1 text-xs font-medium text-[var(--bad)]">
                          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
                          <span className="min-w-0">{c.shortfall}</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {/* Dimensions the posting does not require collapse to one muted
              line each — no more "None required" + "Not required" double-say. */}
          {notRequired.length > 0 && (
            <div className="mt-2 rounded-xl border border-dashed border-divider bg-white/50 px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-pebble">
                Not required for this posting
              </p>
              <div className="mt-1.5 space-y-1.5">
                {notRequired.map((c, i) => {
                  const dim = DIMENSION_META[c.dimension];
                  return (
                    <div key={i} className="flex items-center gap-2">
                      <dim.icon className="h-3.5 w-3.5 shrink-0 text-pebble" aria-hidden />
                      <span className="shrink-0 text-xs font-medium text-stone">{dim.label}</span>
                      <span className="num min-w-0 truncate text-right text-xs text-pebble">
                        {c.applicantSummary || "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          </div>
        </div>
      ) : (
        <p className="mt-3 text-[13px] text-stone">No published standards to check.</p>
      )}
    </section>
  );
}

// ── Notice form dialog (interview / skills exam) ────────────────────────────
// MOM 2026-10-13: the dialog gains the setup mode (Face-to-Face or Online —
// an online setup swaps the required venue for a required meeting link), and
// "Notes" becomes "Invitation Details" — long text with NO character limit.
// Exported so the Review Queue can reuse it for the BULK invitation send
// (bulkSend ids present → POSTs to the bulk endpoint instead).
export function NoticeFormDialog({
  applicationId,
  kind,
  bulkIds,
  bulkContextLabel,
  onClose,
  onSent,
}: {
  applicationId: number;
  kind: "interview" | "skills_exam";
  /** MOM 2026-10-13 bulk send — when present (length > 1), the dialog posts
   *  ONE shared payload to /api/evaluator/applications/invitations. */
  bulkIds?: number[];
  bulkContextLabel?: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const [examType, setExamType] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [mode, setMode] = useState<"face_to_face" | "online">("face_to_face");
  const [venue, setVenue] = useState("");
  const [meetingLink, setMeetingLink] = useState("");
  const [contact, setContact] = useState("");
  const [details, setDetails] = useState("");
  // One-day process — the office's real invitations run MULTIPLE stages in a
  // single day (e.g. 1. Face-to-face Interview 12:30 PM, 2. Psychological
  // Assessment 1:00 PM–3:00 PM). Stage 1 is the dialog's main date/time/venue
  // block; these rows carry stages 2..N and flip the email into the "next
  // stages" template with the IMPORTANT REMINDER + work-suspension clauses.
  const [stages, setStages] = useState<{ title: string; time: string; venue: string }[]>([]);
  const [busy, setBusy] = useState(false);
  // Task 32 — official SignUpForm timing: the rules map is computed on EVERY
  // render (an error clears the moment its field is fixed); `shown` reveals a
  // field's rule only once it has been left (onBlur) or the form submitted.
  // examType is optional and stays ruleless. MOM 2026-10-13 — the venue rule
  // applies face-to-face; the meeting-link rule applies online.
  const rules = {
    date: !date.trim() ? "Date is required." : undefined,
    time: !time.trim() ? "Time is required." : undefined,
    ...(mode === "face_to_face"
      ? { venue: !venue.trim() ? "Venue is required for a face-to-face setup." : undefined }
      : { meetingLink: !meetingLink.trim() ? "A meeting link is required for an online setup." : undefined }),
  };
  const { shown, touch, touchAll, reset, hasGaps } =
    useAuthErrors<"date" | "time" | "venue" | "meetingLink">(rules);

  const isBulk = (bulkIds?.length ?? 0) > 1;
  const endpoint = isBulk
    ? "/api/evaluator/applications/invitations"
    : `/api/evaluator/applications/${applicationId}/notice`;

  const submit = async () => {
    touchAll();
    if (hasGaps) return;
    setBusy(true);
    try {
      const sharedPayload = {
        type: kind,
        date: date || undefined,
        time: time || undefined,
        mode,
        venue: venue || undefined,
        meetingLink: mode === "online" ? meetingLink || undefined : undefined,
        contact: contact || undefined,
        notes: details || undefined,
        examType: kind === "skills_exam" ? examType || undefined : undefined,
        extraStages: stages.some((s) => s.title.trim() || s.time.trim() || s.venue.trim())
          ? stages.filter((s) => s.title.trim()).map((s) => ({ title: s.title.trim(), time: s.time.trim() || undefined, venue: s.venue.trim() || undefined }))
          : undefined,
      };
      if (isBulk) {
        const res = await apiFetch<{ summary: { total: number; sent: number; alreadySent: number; notShortlisted: number; failed: number; notFound: number } }>(endpoint, {
          method: "POST",
          body: { ...sharedPayload, applicationIds: bulkIds },
        });
        const s = res.summary;
        const label = kind === "interview" ? "Interview invitations" : "Skills-exam notices";
        const parts = [
          `${s.sent} sent`,
          `${s.alreadySent} already sent`,
          s.notShortlisted ? `${s.notShortlisted} not shortlisted (skipped)` : "",
          s.failed ? `${s.failed} failed` : "",
          s.notFound ? `${s.notFound} not found` : "",
        ].filter(Boolean);
        if (s.sent > 0) toast.success(`${label}: ${s.sent} sent`, { description: parts.join(" · ") });
        else toast.info(`No new ${label.toLowerCase()} sent`, { description: parts.join(" · ") });
      } else {
        const res = await apiFetch<NoticeSendResult>(endpoint, {
          method: "POST",
          body: sharedPayload,
        });
        const label = kind === "interview" ? "Interview invitation" : "Skills-exam notice";
        toast.success(`${label} sent`, {
          description: `Email: ${res.email?.status ?? "unknown"} · SMS: ${res.sms?.status ?? "unknown"}`,
        });
      }
      onSent();
      onClose();
    } catch (e) {
      toast.error(errorMessage(e, "Failed to send the notice"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) {
          reset();
          onClose();
        }
      }}
    >
      {/* Task 32 — the dialog carries the official SignUpForm card anatomy:
          hairline-bordered white card, auth header typography, gap-5 flow
          of icon-led fields with reserved error lines. Task 12 — the panel
          widens responsively on desktop (sm 576 → lg 672 → xl 768 → 2xl 896px)
          so wide monitors get a roomier invitation composer; mobile keeps the
          core BEUI max-w-[26rem] panel untouched. */}
      <DialogContent className={cn(dialogScroll, "rounded-3xl border border-border bg-white", "sm:max-w-xl lg:max-w-2xl xl:max-w-3xl 2xl:max-w-4xl")} ariaLabel={kind === "interview" ? "Send interview invitation" : "Send skills-exam notice"}>
        <DialogHeader>
          <DialogTitle className="text-xl font-medium text-foreground">
            {kind === "interview" ? "Send interview invitation" : "Send skills-exam notice"}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {isBulk
              ? `Fans out as an email plus a companion SMS to ${bulkIds?.length ?? 0} shortlisted applicants${bulkContextLabel ? ` — ${bulkContextLabel}` : ""}. Applicants who already received this notice type are skipped.`
              : "The notice fans out as an email plus a companion SMS to the applicant."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-5">
          {kind === "skills_exam" && (
            <Input
              id="notice-exam-type"
              label="Exam type"
              value={examType}
              onChange={(next) => setExamType(next)}
              placeholder="e.g. Encoding / trade test"
              leftIcon={<Tag />}
              reserveErrorLine
            />
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              id="notice-date"
              type="date"
              label="Date *"
              value={date}
              onChange={setDate}
              onBlur={() => touch("date")}
              error={shown("date")}
              reserveErrorLine
            />
            <Input
              id="notice-time"
              type="time"
              label="Time *"
              value={time}
              onChange={setTime}
              onBlur={() => touch("time")}
              error={shown("time")}
              reserveErrorLine
            />
          </div>
          {/* MOM 2026-10-13 — setup mode: a toggle check between the
              face-to-face and the online setup. */}
          <div>
            <p className="mb-2 text-sm font-medium text-ink">
              Setup mode <span className="ml-0.5 text-[var(--bad)]" aria-hidden="true">*</span>
            </p>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Setup mode">
              {(
                [
                  { id: "face_to_face", label: "Face-to-Face", icon: MapPin },
                  { id: "online", label: "Online", icon: Video },
                ] as const
              ).map((opt) => {
                const selected = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setMode(opt.id)}
                    className={cn(
                      "focus-ring flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors",
                      selected
                        ? "border-metric-blue bg-metric-blue/10 text-ink"
                        : "border-border bg-white text-stone hover:bg-cloud/60"
                    )}
                  >
                    <opt.icon className={cn("h-4 w-4", selected ? "text-metric-blue" : "text-stone")} aria-hidden />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          {mode === "online" ? (
            <Input
              id="notice-meeting-link"
              label="Online meeting link *"
              value={meetingLink}
              onChange={setMeetingLink}
              onBlur={() => touch("meetingLink")}
              placeholder="e.g. https://meet.google.com/..."
              leftIcon={<Video />}
              error={shown("meetingLink")}
              reserveErrorLine
            />
          ) : (
            <Input
              id="notice-venue"
              label="Venue *"
              value={venue}
              onChange={setVenue}
              onBlur={() => touch("venue")}
              placeholder="Building / room"
              leftIcon={<MapPin />}
              error={shown("venue")}
              reserveErrorLine
            />
          )}
          <Input
            id="notice-contact"
            label="HR contact"
            value={contact}
            onChange={(next) => setContact(next)}
            placeholder="Name / number for questions"
            reserveErrorLine
          />
          {/* One-day process — additional stages (2..N). Stage 1 is the main
              date/time/venue block above. Two+ stages switch the emailed
              invitation to the office's "next stages" template. */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-ink">Additional stages (one-day process)</p>
              <button
                type="button"
                onClick={() => setStages((prev) => [...prev, { title: "", time: "", venue: "" }])}
                disabled={stages.length >= 5}
                className={cn(ghostBtn, "tap-44 min-h-[36px] px-3 text-xs")}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                Add a stage
              </button>
            </div>
            <p className="mt-1 px-1 text-xs text-stone">
              Optional — e.g. a Psychological Assessment after the interview. With two or more stages the invitation is sent as a one-day, multi-stage schedule.
            </p>
            {stages.length > 0 && (
              <div className="mt-2 space-y-3">
                {stages.map((stage, i) => (
                  <div key={i} className="rounded-xl border border-border bg-cloud/40 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium uppercase tracking-[0.06em] text-stone">Stage {i + 2}</p>
                      <button
                        type="button"
                        onClick={() => setStages((prev) => prev.filter((_, j) => j !== i))}
                        aria-label={`Remove stage ${i + 2}`}
                        className="inline-flex tap-44 min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--bad)] transition-colors hover:bg-[var(--bad)]/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        Remove
                      </button>
                    </div>
                    <div className="mt-2 flex flex-col gap-3">
                      <Input
                        id={`notice-stage-title-${i}`}
                        label="Stage title *"
                        value={stage.title}
                        onChange={(next) => setStages((prev) => prev.map((s, j) => (j === i ? { ...s, title: next } : s)))}
                        placeholder="e.g. Psychological Assessment"
                        leftIcon={<ListChecks />}
                        reserveErrorLine
                      />
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Input
                          id={`notice-stage-time-${i}`}
                          label="Time"
                          value={stage.time}
                          onChange={(next) => setStages((prev) => prev.map((s, j) => (j === i ? { ...s, time: next } : s)))}
                          placeholder="e.g. 1:00 PM – 3:00 PM"
                          reserveErrorLine
                        />
                        <Input
                          id={`notice-stage-venue-${i}`}
                          label="Venue"
                          value={stage.venue}
                          onChange={(next) => setStages((prev) => prev.map((s, j) => (j === i ? { ...s, venue: next } : s)))}
                          placeholder="Building / room"
                          leftIcon={<MapPin />}
                          reserveErrorLine
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          {/* MOM 2026-10-13 — "Notes" is now "Invitation Details": LONG text,
              no character limit. */}
          <Textarea
            id="notice-invitation-details"
            label="Invitation Details"
            classNames={{ textarea: "min-h-[120px]" }}
            value={details}
            onChange={(next) => setDetails(next)}
            placeholder="Additional details, requirements, or reminders for the applicant (optional)"
            reserveErrorLine
          >
            <p className="px-1 text-xs text-stone">Long text — no character limit.</p>
          </Textarea>
        </div>
        <DialogFooter>
          <button type="button" className={ghostBtn} onClick={onClose}>
            Cancel
          </button>
          {/* Task 32 — official StatefulButton submit lifecycle; never
              disabled for validation gaps. */}
          <StatefulButton
            type="button"
            size="md"
            state={busy ? "loading" : "idle"}
            loadingText="Sending"
            className="min-h-[44px] px-5 py-2.5"
            onClick={() => void submit()}
          >
            Send notice
          </StatefulButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Notice record dialog (the clickable notice trail) ───────────────────────

/** The stored email record behind ONE notice row (2026-11-26 user direction:
    "make the notices clickable so I can see the history or record of the
    email that is sent to the applicant"). Reads GET /api/evaluator/emails/[id]
    — the full ledger row plus the related application's decision context, so
    a regret letter can be read WITH the reason the decision carried. When the
    application on record has a rejection/decision reason and the email is a
    regret or status update, the reason renders as a note beside the delivery.
    Exported for the AI Screening page — both notice surfaces share the ONE
    record dialog. */
type EmailRecord = {
  id: number;
  to: string;
  subject: string;
  bodyText: string | null;
  bodyHtml: string | null;
  provider: string;
  status: string;
  providerRef: string | null;
  error: string | null;
  attachments: { name?: string; bytes?: number }[] | null;
  createdAt: string;
  relatedType: string | null;
  relatedId: number | null;
  application: {
    id: number;
    status: string;
    reason: string | null;
    applicantName: string | null;
    positionTitle: string | null;
  } | null;
};

export function NoticeRecordDialog({ emailId, onClose }: { emailId: number; onClose: () => void }) {
  const [record, setRecord] = useState<EmailRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setRecord(null);
    setError(null);
    apiFetch<EmailRecord>(`/api/evaluator/emails/${emailId}`)
      .then((r) => {
        if (!cancelled) setRecord(r);
      })
      .catch((e) => {
        if (!cancelled) setError(errorMessage(e, "Failed to load the email record"));
      });
    return () => {
      cancelled = true;
    };
  }, [emailId]);

  const kind = record ? noticeKindFromSubject(record.subject) : null;
  const kindLabel = kind ? NOTICE_KIND_LABELS[kind] : "Email record";
  const delivery = record ? deliveryStatusMeta(record.status) : null;
  // The decision reason rides regret/status emails — that is the "why" the
  // user recorded when the decision was made (the MOM regret letter itself
  // keeps its approved fixed wording, so the reason lives HERE).
  const showReason =
    record?.application?.reason != null &&
    record.application.reason.trim() !== "" &&
    (kind === "regret" || kind === "status_update");

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        className={cn(dialogScroll, "rounded-3xl border border-border bg-white", "sm:max-w-xl lg:max-w-2xl")}
        ariaLabel="Email record"
      >
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <IconChip icon={MailOpen} tone="blue" size={32} iconSize={15} />
            <DialogTitle className="min-w-0 truncate text-xl font-medium text-foreground">{kindLabel}</DialogTitle>
            {delivery && <span className={cn("ml-auto shrink-0", pillClass(delivery.variant))}>{delivery.label}</span>}
          </div>
          <DialogDescription className="min-w-0">
            {record ? (
              <>
                <span className="block truncate font-medium text-ink" title={record.subject}>
                  {record.subject || "No subject recorded"}
                </span>
                {record.application && (
                  <span className="num block truncate text-xs">
                    {record.application.applicantName ?? "Applicant"}
                    {record.application.positionTitle ? ` · ${record.application.positionTitle}` : ""}
                    {` · Application #${record.application.id}`}
                  </span>
                )}
              </>
            ) : error ? (
              "The email record could not be loaded."
            ) : (
              "Loading the stored email…"
            )}
          </DialogDescription>
        </DialogHeader>

        {error && <ErrorCard title="Couldn't load the email record" description={error} onRetry={onClose} />}

        {record && (
          <div className="space-y-4">
            {/* Delivery meta — the ledger's own fields */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: "To", value: record.to || "—" },
                { label: "Provider", value: record.provider },
                { label: "Sent at", value: formatDateTime(record.createdAt) },
                { label: "Record", value: `#${record.id}` },
              ].map((m) => (
                <div key={m.label} className="min-w-0 rounded-xl bg-fog/60 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-pebble">{m.label}</p>
                  <p className="mt-0.5 truncate text-xs font-medium text-ink" title={m.value}>
                    {m.value}
                  </p>
                </div>
              ))}
            </div>

            {showReason && (
              <div
                className="rounded-xl border border-[color-mix(in_srgb,var(--bad)_30%,transparent)] bg-[color-mix(in_srgb,var(--bad)_8%,white)] px-4 py-3"
                role="note"
              >
                <p className="text-[13px] leading-relaxed text-ink">
                  <span className="font-semibold">Decision reason on record</span>
                  <span className="mt-0.5 block text-[13px] text-ink">“{record.application?.reason}”</span>
                </p>
              </div>
            )}

            {record.status === "failed" && record.error && (
              <p className="flex items-start gap-1.5 text-xs leading-relaxed text-[var(--bad)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>Delivery failed: {record.error}</span>
              </p>
            )}

            {record.status === "skipped" && (
              <p className="text-xs leading-relaxed text-stone">
                This send was skipped — no deliverable email address was on file, so no message left the system.
              </p>
            )}

            {/* The stored body: the email's own HTML when the provider kept
                one (sandboxed — no scripts, no same-origin), the plain-text
                twin otherwise. */}
            {record.bodyHtml ? (
              <div className="overflow-hidden rounded-xl border border-divider bg-white">
                <iframe
                  title={`${kindLabel} — email body`}
                  sandbox=""
                  srcDoc={`<!doctype html><html><body style="margin:0">${record.bodyHtml}</body></html>`}
                  className="h-[340px] w-full bg-white"
                />
              </div>
            ) : record.bodyText ? (
              <div className="max-h-[340px] overflow-y-auto rounded-xl border border-divider bg-fog/40 p-4 scroll-thin">
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{record.bodyText}</p>
              </div>
            ) : (
              <p className="text-xs text-stone">No message body was stored for this delivery.</p>
            )}

            {record.attachments && record.attachments.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-pebble">Attachments</span>
                {record.attachments.map((a, i) => (
                  <span
                    key={`${a.name ?? "file"}-${i}`}
                    className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border border-divider bg-white px-2.5 py-1 text-xs text-ink"
                  >
                    <Paperclip className="h-3 w-3 shrink-0 text-stone" aria-hidden />
                    <span className="truncate" title={a.name}>{a.name ?? "Attachment"}</span>
                    {typeof a.bytes === "number" && <span className="num shrink-0 text-pebble">{Math.round(a.bytes / 1024)} KB</span>}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ── Decision composer dialog (Shortlist / Not Shortlisted) ──────────────────

/** Composer dialog opened from the Decision card: remarks optional, its
    Confirm guarded by a confirmation dialog — same pattern as the direct
    email composer. Exported for the AI Screening page (2026-11-26 user
    direction) so both decision surfaces share the ONE composer. */
export function DecisionDialog({
  applicationId,
  decision,
  email,
  onClose,
  onDecided,
}: {
  applicationId: number;
  decision: "Shortlisted" | "Rejected";
  email: string | null;
  onClose: () => void;
  onDecided: () => void;
}) {
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const shortlist = decision === "Shortlisted";

  const submit = async () => {
    setBusy(true);
    try {
      await apiFetch(`/api/evaluator/applications/${applicationId}`, {
        method: "PATCH",
        body: { status: decision, reason: remarks.trim() || undefined },
      });
      toast.success(`Applicant marked as ${getStatusMeta(decision).label}`, {
        description: email
          ? `A notification email was sent to ${email}.`
          : "No email on record; HR will contact the applicant directly.",
      });
      setConfirmOpen(false);
      onClose();
      onDecided();
    } catch (e) {
      setConfirmOpen(false);
      toast.error(errorMessage(e, "Failed to update the application"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(v) => !v && onClose()}>
        <DialogContent className={cn(dialogScroll, "rounded-3xl border border-border bg-white", "sm:max-w-lg")} ariaLabel={shortlist ? "Shortlist this applicant" : "Mark as Not Shortlisted"}>
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              {shortlist ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--ok)]" aria-hidden />
              ) : (
                <XCircle className="h-5 w-5 shrink-0 text-[var(--bad)]" aria-hidden />
              )}
              <DialogTitle className="text-xl font-medium text-foreground">
                {shortlist ? "Shortlist this applicant" : "Mark as Not Shortlisted"}
              </DialogTitle>
            </div>
            <DialogDescription>
              {email
                ? `Confirming will notify the applicant at ${email}.`
                : "No email on record; HR will contact the applicant directly."}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            id="decision-remarks"
            label="Remarks (optional) — included as the reason"
            classNames={{ textarea: "min-h-[100px]" }}
            placeholder={shortlist ? "e.g. Strong match on the minimum standards" : "e.g. Does not meet the experience requirement"}
            value={remarks}
            maxLength={500}
            onChange={(next) => setRemarks(next)}
          />
          <DialogFooter>
            <button type="button" className={ghostBtn} onClick={onClose}>
              Cancel
            </button>
            <button type="button" className={ctaBtn} disabled={busy} onClick={() => setConfirmOpen(true)}>
              {shortlist ? (
                <CheckCircle2 className="h-4 w-4 text-[var(--ok)]" aria-hidden />
              ) : (
                <XCircle className="h-4 w-4 text-[var(--bad)]" aria-hidden />
              )}
              Confirm
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Decision confirm */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{shortlist ? "Mark as Shortlisted?" : "Mark as Not Shortlisted?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {email
                ? `A notification email will be sent to ${email}.`
                : "No email on record; HR will contact the applicant directly."}
              {remarks.trim() ? ` Remarks will be included: “${remarks.trim()}”` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={shortlist ? "" : cn(ghostBadModifier, "min-h-[44px] px-4 text-sm font-medium")}
              onClick={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {busy ? "Working…" : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// ── Direct email card ───────────────────────────────────────────────────────
// (Task 60 — the rail's Direct email card was removed per user direction:
// the header card's "Send Email" action opens the same composer. Only the
// DirectEmailDialog below survives.)

/** Composer dialog: subject + content, recipient auto-retrieved from the
    applicant profile (the server re-resolves it on send). Send is guarded by
    a confirmation dialog. Exported for the AI Screening page (2026-11-26
    user direction) — same composer, shared behavior. */
export function DirectEmailDialog({
  applicationId,
  to,
  onClose,
  onSent,
}: {
  applicationId: number;
  to: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Task 32 — official SignUpForm timing: the required Message flags once
  // left (onBlur) or when the Send click reveals every gap — the message is
  // validated BEFORE the confirmation gate opens — and clears the moment it
  // is fixed. Subject carries no required rule in this flow (ruleless).
  const rules = {
    message: !message.trim() ? "Enter your message." : undefined,
  };
  const { shown, touch, touchAll, reset, hasGaps } =
    useAuthErrors<"subject" | "message">(rules);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickFiles = (list: FileList | null) => {
    if (!list) return;
    const next = Array.from(list);
    if (next.length + files.length > 3) {
      toast.error("A maximum of 3 attachments is allowed");
      return;
    }
    if (next.some((f) => f.size > 5 * 1024 * 1024)) {
      toast.error("Each attachment must be 5 MB or smaller");
      return;
    }
    setFiles((prev) => [...prev, ...next].slice(0, 3));
    if (fileRef.current) fileRef.current.value = "";
  };

  const send = async () => {
    if (!message.trim()) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("subject", subject.trim());
      fd.set("message", message.trim());
      for (const f of files) fd.append("attachments", f);
      const res = await apiFetch<{ email: { status: string; error?: string | null }; attachments: number }>(
        `/api/evaluator/applications/${applicationId}/email`,
        { method: "POST", formData: fd }
      );
      if (res.email?.status === "failed") {
        toast.error("Email delivery failed", { description: res.email.error ?? undefined });
      } else {
        toast.success(`Direct email ${res.email?.status}`, {
          description: res.attachments ? `${res.attachments} attachment(s) included.` : undefined,
        });
      }
      setConfirmOpen(false);
      onClose();
      onSent();
    } catch (e) {
      setConfirmOpen(false);
      toast.error(errorMessage(e, "Failed to send the email"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog
        open
        onOpenChange={(v) => {
          if (!v) {
            reset();
            onClose();
          }
        }}
      >
        {/* Task 32 — the dialog carries the official SignUpForm card anatomy:
            hairline-bordered white card, auth header typography, gap-5 flow
            of icon-led fields with reserved error lines. */}
        <DialogContent className={cn(dialogScroll, "rounded-3xl border border-border bg-white", "sm:max-w-lg")} ariaLabel="Send a direct email">
          <DialogHeader>
            <DialogTitle className="text-xl font-medium text-foreground">Send a direct email</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              The recipient is retrieved automatically from the email on the applicant's profile.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-5">
            <Input id="direct-email-to" label="To" value={to} readOnly aria-label="Recipient email" leftIcon={<Mail />} />
            <Input
              id="direct-email-subject"
              label="Subject"
              placeholder="Subject"
              value={subject}
              maxLength={200}
              onChange={(next) => setSubject(next)}
              onBlur={() => touch("subject")}
              leftIcon={<Tag />}
              error={shown("subject")}
              reserveErrorLine
            />
            <Textarea
              id="direct-email-message"
              label="Message *"
              classNames={{ textarea: "min-h-[140px]" }}
              placeholder="Message *"
              value={message}
              maxLength={5000}
              onChange={(next) => setMessage(next)}
              onBlur={() => touch("message")}
              error={shown("message")}
              reserveErrorLine
            />
            <div>
              <label className={cn(ghostBtn, "cursor-pointer")}>
                <Paperclip className="h-4 w-4" aria-hidden />
                Attach files
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => pickFiles(e.target.files)}
                  aria-label="Attach files"
                />
              </label>
              {files.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {files.map((f) => (
                    <li key={f.name} className="flex items-center justify-between gap-2 text-xs text-stone">
                      <span className="truncate">{f.name}</span>
                      <button
                        type="button"
                        className="focus-ring shrink-0 text-[var(--bad)] hover:underline"
                        onClick={() => setFiles((prev) => prev.filter((x) => x !== f))}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <DialogFooter>
            <button type="button" className={ghostBtn} onClick={onClose}>
              Cancel
            </button>
            {/* Task 32 — official StatefulButton; the Send click validates the
                message BEFORE the confirmation gate opens, and the button is
                never disabled for validation gaps. The actual send happens
                behind the confirm dialog, so this button stays idle. */}
            <StatefulButton
              type="button"
              size="md"
              state="idle"
              disabled={busy}
              className="min-h-[44px] px-5 py-2.5"
              onClick={() => {
                touchAll();
                if (hasGaps) return;
                setConfirmOpen(true);
              }}
            >
              Send email
            </StatefulButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send confirm */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send this email?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be delivered to {to}.{files.length > 0 ? ` ${files.length} attachment(s) will be included.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              {busy ? "Sending…" : "Send email"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// ── The workspace BODY (shared by modal + page) ─────────────────────────────

function ReviewWorkspaceBody({
  applicationId,
  onClose,
  onDecided,
  bounded = false,
}: {
  applicationId: number;
  onClose?: () => void;
  onDecided?: () => void;
  /** Modal mode: dossier sections get bounded min/max heights with internal
      scroll (the full-page evaluator view keeps natural flow). */
  bounded?: boolean;
}) {
  // 2026-11-25 officers pass — view-only roles (no review.decide) read the
  // dossier: every decision/notice/email affordance hides (the server 403s
  // each route anyway) and the AI card hides entirely (its POST bills the
  // provider — ROUTE_CAPABILITIES now requires review.decide for it).
  const { user } = useSession();
  const canDecide = canUse(user?.capabilities, "review.decide");
  const [payload, setPayload] = useState<ReviewDossier | null>(null);
  const [notices, setNotices] = useState<NoticeRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ status: string; title: string; description: string; destructive?: boolean } | null>(null);
  // Decision composer — Shortlist / Not Shortlisted each open the dialog.
  const [decisionKind, setDecisionKind] = useState<"Shortlisted" | "Rejected" | null>(null);
  const [busy, setBusy] = useState(false);
  const [noticeKind, setNoticeKind] = useState<"interview" | "skills_exam" | null>(null);
  const [regretOpen, setRegretOpen] = useState(false);
  const [regretBusy, setRegretBusy] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  // The clicked notice's stored email record (GET /api/evaluator/emails/[id]).
  const [recordEmailId, setRecordEmailId] = useState<number | null>(null);
  // MOM 2026-10-14 (rev 2) — the dossier section tabs below "Work
  // Experience": only the SELECTED section's card renders below the strip
  // (default Education); switching tabs swaps the card in place.
  const [dossierTab, setDossierTab] = useState<DossierSectionValue>("education");
  // Evaluator pass (2026-11-21) — rail→dossier cross-links: the matching
  // panel's "view evidence" links and the credentials chips scroll the
  // target dossier card into view and flash a ring for ~1.8 s, so the
  // evaluator never hunts for where a credential lives.
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<number | null>(null);
  const experienceCardRef = useRef<HTMLDivElement>(null);
  const tabCardRef = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    },
    []
  );
  const jumpToSection = useCallback((section: "experience" | DossierSectionValue) => {
    const flashAndScroll = (el: HTMLElement | null, key: string) => {
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      setFlash(key);
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => setFlash(null), 1800);
    };
    if (section === "experience") {
      flashAndScroll(experienceCardRef.current, "experience");
      return;
    }
    setDossierTab(section);
    // Let React commit the newly selected tab card before scrolling to it.
    window.setTimeout(() => flashAndScroll(tabCardRef.current, section), 80);
  }, []);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setError(null);
      try {
        const [p, n] = await Promise.all([
          apiFetch<ReviewDossier>(`/api/evaluator/applications/${applicationId}`),
          apiFetch<{ notices: NoticeRow[] }>(`/api/evaluator/applications/${applicationId}/notice`),
        ]);
        setPayload(p);
        setNotices(n.notices);
      } catch (e) {
        if (!silent) setError(errorMessage(e, "Failed to load the application"));
      }
    },
    [applicationId]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const refetch = useCallback(() => void load(true), [load]);

  const stage = payload ? stageForStatus(payload.status) : "Applied";
  const applicantName = payload ? fullName(payload.applicant) : "Applicant";
  const email = payload?.applicant.emailAddress ?? null;

  const decide = async (status: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/evaluator/applications/${applicationId}`, {
        method: "PATCH",
        body: { status },
      });
      const label = getStatusMeta(status).label;
      const silentRevert = status === "Applied";
      if (silentRevert) {
        toast.info("Returned to the review queue", { description: "No notification was sent to the applicant." });
      } else {
        toast.success(`Applicant marked as ${label}`, {
          description: email ? `A notification email was sent to ${email}.` : "No email on record; HR will contact the applicant directly.",
        });
      }
      setConfirmAction(null);
      onDecided?.();
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Failed to update the application"));
    } finally {
      setBusy(false);
    }
  };

  const sendRegret = async () => {
    setRegretBusy(true);
    try {
      const res = await apiFetch<NoticeSendResult>(`/api/evaluator/applications/${applicationId}/notice`, {
        method: "POST",
        body: { type: "regret" },
      });
      toast.success("Regret letter sent", {
        description: `Email: ${res.email?.status ?? "unknown"} · SMS: ${res.sms?.status ?? "unknown"}`,
      });
      setRegretOpen(false);
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Failed to send the regret letter"));
    } finally {
      setRegretBusy(false);
    }
  };

  const openConfirm = (status: string) => {
    const label = getStatusMeta(status).label;
    const consequence = email
      ? `An email will be sent to ${email}.`
      : "No email on record; HR will contact the applicant directly.";
    setConfirmAction({
      status,
      title: `Mark as ${label}?`,
      description: consequence,
      destructive: status === "Rejected",
    });
  };

  const regretAlreadySent = (notices ?? []).some((n) => n.type === "regret" && (n.status === "sent" || n.status === "mock"));
  // Labels speak the ONE notice-kind table (lib/notice-types) — but rows
  // carry the server-computed label already, so the map is only a fallback.
  const noticeLabel = NOTICE_KIND_LABELS;

  if (error) {
    return (
      <ErrorCard
        title="Couldn't load the application"
        description={error}
        onRetry={() => void load()}
        secondary={
          onClose ? (
            <button type="button" className={ghostBtn} onClick={onClose}>
              Close
            </button>
          ) : undefined
        }
      />
    );
  }

  if (!payload) {
    return (
      <div className="space-y-5">
        {/* Header card skeleton — identity row, key-facts row, stepper band */}
        <div className="dlg-card space-y-5 p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <Skeleton className="h-14 w-14 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
            </div>
            <Skeleton className="h-9 w-28 rounded-full" />
          </div>
          <div className="flex flex-wrap gap-8">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </div>
          <Skeleton className="h-12 w-full rounded-2xl" />
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="space-y-5">
            <div className="dlg-card space-y-3 p-5">
              <Skeleton className="h-4 w-16" />
              <SkeletonRows rows={3} />
            </div>
            <div className="dlg-card space-y-3 p-5">
              <Skeleton className="h-4 w-36" />
              <SkeletonRows rows={2} />
            </div>
          </div>
          <div className="space-y-5">
            <div className="dlg-card space-y-3 p-5">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-8 w-16" />
              <SkeletonRows rows={3} rowClassName="h-7" />
            </div>
            <div className="dlg-card space-y-3 p-5">
              <Skeleton className="h-4 w-36" />
              <SkeletonRows rows={3} rowClassName="h-7" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const positionTitle = payload.job.position?.positionTitle || payload.job.title;
  // Task 24 — Place of assignment retired; the header's MapPin line speaks
  // the posting's division full name when one is set.
  const place = payload.job.position?.division
    ? divisionFullName(payload.job.position.division)
    : null;
  // MOM 2026-10-13 — the evaluator must see re-application history: this
  // applicant previously applied (and was rejected) for THIS job listing.
  const prior = payload.priorRejections ?? null;
  const stageLabel = getStatusMeta(payload.status).label;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_400px]">
      {/* ── LEFT column: hero → prior-application notice → dossier. Sharing
          the column with the About/section cards lets the decision rail
          (AI Summary first) rise to the modal's top edge and ride beside
          the hero instead of starting below it. ── */}
      <div className="min-w-0 space-y-5">
      {/* ── Header card: identity → icon meta → key-facts grid → Send Email →
          pipeline stepper (reference candidate-page anatomy).
          Visual pass (2026-11-21 "less dull"): the flat cloud card became a
          hero band — a wash→cloud gradient surface, the avatar on a white
          ring, and the key facts as white stat tiles with the Send Email
          action riding the row's right end. ── */}
      <div
        className="dlg-card p-5 sm:p-6"
        style={{ background: "linear-gradient(135deg, var(--wash) 0%, var(--cloud) 60%, var(--cloud) 100%)" }}
      >
        <div className="flex flex-wrap items-start gap-4">
          <span className="rounded-full bg-card p-1 shadow-sm">
            <MonogramAvatar name={applicantName} size={56} warm src={payload.applicant?.avatarUrl} />
          </span>
          <div className="min-w-0 flex-1 basis-56">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 className="text-xl font-semibold leading-tight tracking-[0.01em] text-ink sm:text-2xl">{applicantName}</h2>
              <StatusPill status={payload.status} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-body-gray">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Briefcase className="h-3.5 w-3.5 shrink-0 text-stone" aria-hidden />
                <span className="truncate">{positionTitle}</span>
              </span>
              {place && (
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-stone" aria-hidden />
                  <span className="truncate">{place}</span>
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="focus-ring ml-auto inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-divider bg-card px-4 text-sm font-medium text-ink transition-colors hover:bg-fog"
            onClick={() => navigate("candidate", { id: String(payload.applicant.id) })}
          >
            Full profile
            <ArrowUpRight className="h-4 w-4 text-stone" aria-hidden />
          </button>
        </div>

        {/* Key facts as stat tiles + the primary send action (the reference's
            meta grid — the tiles give each fact a surface of its own so the
            row reads as a dashboard strip instead of loose text) */}
        <div className="mt-5 flex flex-wrap items-stretch gap-2.5">
          {[
            { label: "Applied on", value: formatDate(payload.dateApplied) },
            { label: "Job applied", value: positionTitle },
            { label: "Current stage", value: stageLabel },
            {
              label: "Requirements",
              value:
                payload.requirements.requiredCount > 0
                  ? `${payload.requirements.metCount} of ${payload.requirements.requiredCount} met`
                  : "—",
            },
          ].map((m) => (
            <div key={m.label} className="min-w-0 flex-1 basis-36 rounded-xl bg-white px-3.5 py-2.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-pebble">{m.label}</p>
              <p className="mt-0.5 truncate text-sm font-semibold text-ink" title={m.value}>
                {m.value}
              </p>
            </div>
          ))}
          <div className="flex items-center">
            {canDecide && (
              <button
                type="button"
                className={ctaBtn}
                disabled={!email}
                title={email ? "Send a direct email to the applicant" : "No email on record for this applicant"}
                onClick={() => setEmailOpen(true)}
              >
                <Mail className="h-4 w-4" aria-hidden />
                Send Email
              </button>
            )}
          </div>
        </div>

        {/* Pipeline stepper + days counter */}
        <div className="mt-5 border-t border-divider pt-5">
          <StageStepper status={payload.status} dateApplied={payload.dateApplied} />
        </div>
      </div>

      {/* 2026-11-26 user direction — the recorded decision reason rides the
          dossier on reopen: rejecting WITH a reason means anyone who opens or
          backtracks this application sees WHY it was rejected, right under
          the identity card where the decision context lives. */}
      {isRejectedStatus(payload.status) && payload.reason && payload.reason.trim() !== "" && (
        <div
          className="flex items-start gap-2.5 rounded-xl border border-[color-mix(in_srgb,var(--bad)_35%,transparent)] bg-[color-mix(in_srgb,var(--bad)_8%,white)] px-4 py-3"
          role="note"
        >
          <IconChip icon={MessageSquareWarning} tone="rose" size={28} iconSize={14} />
          <p className="min-w-0 text-[13px] leading-relaxed text-ink">
            <span className="font-semibold">Decision reason on record</span>
            <span className="mt-0.5 block break-words">“{payload.reason}”</span>
          </p>
        </div>
      )}

      {/* MOM 2026-10-13 — previously-rejected indicator for this posting. */}
      {prior && (
        <div
          className="flex items-start gap-2.5 rounded-xl border border-[color-mix(in_srgb,var(--warn)_35%,transparent)] bg-[color-mix(in_srgb,var(--warn)_10%,white)] px-4 py-3"
          role="note"
        >
          <IconChip icon={History} tone="gold" size={28} iconSize={14} />
          <p className="text-[13px] leading-relaxed text-ink">
            <span className="font-semibold">Previously rejected for this posting</span>
            {" "}
            — {prior.count === 1 ? "1 earlier application" : `${prior.count} earlier applications`} from this
            applicant for this job listing
            {prior.lastDate ? `, last applied ${formatDate(prior.lastDate)}` : ""}. Review the applicant's updated
            credentials before deciding.
            {prior.lastReason ? (
              <span className="block text-stone">Last recorded reason: “{prior.lastReason}”</span>
            ) : null}
          </p>
        </div>
      )}

      <DossierAbout
        profile={payload.snapshots.profile ?? {}}
        exps={payload.snapshots.experiences}
        edus={payload.snapshots.educations}
        eligs={payload.snapshots.eligibilities}
        fallbackEmail={payload.applicant.emailAddress}
      />
          <SectionCard
            title="Work Experience"
            icon={BriefcaseBusiness}
            tone="blue"
            count={payload.snapshots.experiences.length || undefined}
            cardRef={experienceCardRef}
            flash={flash === "experience"}
          >
            <WorkExperienceCard rows={payload.snapshots.experiences} />
          </SectionCard>
          {/* MOM 2026-10-14 (rev 2) — section tabs below "Work Experience":
              only the SELECTED section's card shows below the strip (default
              Education); switching tabs swaps the card in place. */}
          <DossierSectionNav value={dossierTab} onValueChange={(v) => setDossierTab(v as DossierSectionValue)} />
          {dossierTab === "education" && (
            <SectionCard
              title="Education"
              icon={GraduationCap}
              tone="blue"
              count={payload.snapshots.educations.length || undefined}
              cardRef={tabCardRef}
              flash={flash === "education"}
            >
              <EducationCards rows={payload.snapshots.educations} />
            </SectionCard>
          )}
          {dossierTab === "training" && (
            <SectionCard
              title="Training"
              icon={BookOpen}
              tone="gold"
              count={payload.snapshots.trainings.length || undefined}
              cardRef={tabCardRef}
              flash={flash === "training"}
            >
              <TrainingCards rows={payload.snapshots.trainings} />
            </SectionCard>
          )}
          {dossierTab === "eligibility" && (
            <SectionCard
              title="Eligibility"
              icon={BadgeCheck}
              tone="emerald"
              count={payload.snapshots.eligibilities.length || undefined}
              cardRef={tabCardRef}
              flash={flash === "eligibility"}
            >
              <EligibilityCards rows={payload.snapshots.eligibilities} />
            </SectionCard>
          )}
          {dossierTab === "awards" && (
            <SectionCard
              title="Awards"
              icon={Award}
              tone="rose"
              count={payload.snapshots.awards.length || undefined}
              cardRef={tabCardRef}
              flash={flash === "awards"}
            >
              <AwardCards rows={payload.snapshots.awards} />
            </SectionCard>
          )}
          {dossierTab === "documents" && (
            <SectionCard
              title="Documents"
              icon={FileText}
              tone="slate"
              count={payload.snapshots.documents.length || undefined}
              cardRef={tabCardRef}
              flash={flash === "documents"}
            >
              <DossierDocuments docs={payload.snapshots.documents} />
            </SectionCard>
          )}
        </div>

        {/* ── RIGHT: decision rail — inside the modal it never exceeds the
            dialog interior (92dvh − dialog padding), so the rail scrolls
            internally and the dialog itself never scrolls. */}
        <div
          className={`space-y-4 self-start lg:sticky lg:top-6 ${
            bounded ? "lg:max-h-[calc(92dvh-4rem)]" : "lg:max-h-[calc(100dvh-3rem)]"
          } lg:overflow-y-auto scroll-thin`}
        >
          {/* key: a fresh analysis state per applicant — opening another
              application right after one was summarized must never show the
              previous applicant's stored analysis. 2026-11-25 officers pass:
              the AI card is evaluator-only (its POST bills the provider). */}
          {canDecide && (
            <AiSummaryCard key={payload.id} applicationId={payload.id} applicantName={applicantName} />
          )}
          <MatchingPanel report={payload.requirements} onJump={jumpToSection} />

        {/* (The standalone "Applied · Awaiting review." banner was removed —
            the dossier header already carries the live status pill, so the
            rail goes straight to the decision actions. Declutter pass
            2026-11-23: the Credentials-on-file grid and the Decision card's
            verdict recap + advisory banner were retired with it — the
            MatchingPanel above already carries the verdict, the counts and
            the per-standard checklist.) */}

        {(canDecide && (stage === "Applied" || stage === "Under Review")) && (
          <div className="dlg-card space-y-3 p-4">
            <div className="flex items-center gap-2.5">
              <IconChip icon={Gavel} tone="slate" size={28} iconSize={13} />
              <h3 className="text-[15px] font-medium leading-6 text-ink">Decision</h3>
            </div>
            {/* Evaluator pass (2026-11-21) — the verdict rides WITH the
                actions. Declutter pass (2026-11-23): the verdict recap tile
                and the derived advisory banner were removed — the
                MatchingPanel's gauge, outcome chips and checklist already
                carry that story, and the duplicated recap pushed the actual
                actions below the fold. */}
            <div className="space-y-2">
              {/* Status-colored actions — each button wears the color of the
                  pipeline status it produces (blue → Under Review, green →
                  Shortlisted, red → Rejected). */}
              {stage === "Applied" && (
                <button type="button" className={ctaBtn + " w-full"} onClick={() => openConfirm("Under Review")}>
                  <ScanSearch className="h-4 w-4" aria-hidden />
                  Start Review
                </button>
              )}
              <button type="button" className={ctaOkBtn + " w-full"} onClick={() => setDecisionKind("Shortlisted")}>
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                Shortlist
              </button>
              <button
                type="button"
                className={ctaBadBtn + " w-full"}
                onClick={() => setDecisionKind("Rejected")}
              >
                <XCircle className="h-4 w-4" aria-hidden />
                Not Shortlisted
              </button>
            </div>
            <p className="text-[13px] leading-relaxed text-stone">
              {email
                ? `Decision notices will be emailed to ${email}.`
                : "No email on record; HR will contact the applicant directly."}
            </p>
          </div>
        )}

        {/* Revise decision — Shortlisted stage ONLY. This gate is a literal
            subset of STAGE_TRANSITIONS (lib/status.ts): Shortlisted is the
            one decided stage whose moves (Applied / Rejected) the server law
            permits. The Rejected stage is TERMINAL (audit 2026-10-22, MOM
            2026-10-13 — irreversible; re-application is the sanctioned path),
            so flip/return buttons here would PATCH into a guaranteed 409 —
            the old Rejected branch rendered controls that could never
            succeed (user QA 2026-11-18 machine pass). */}
        {canDecide && stage === "Shortlisted" && (
          <div className="dlg-card space-y-3 p-4">
            <div className="flex items-center gap-2.5">
              <IconChip icon={History} tone="slate" size={28} iconSize={13} />
              <h3 className="text-[15px] font-medium leading-6 text-ink">Revise decision</h3>
            </div>
            <p className="text-xs text-stone">Changing the decision notifies the applicant.</p>
            <button
              type="button"
              className={cn(ghostBtn, "w-full", stage === "Shortlisted" ? ghostBadModifier : ghostOkModifier)}
              onClick={() =>
                stage === "Shortlisted"
                  ? setConfirmAction({
                      status: "Rejected",
                      title: "Mark as Not Shortlisted?",
                      description: email
                        ? `The decision will be flipped and a regret letter will be emailed to ${email}.`
                        : "The decision will be flipped. No email on record; HR will contact the applicant directly.",
                      destructive: true,
                    })
                  : setConfirmAction({
                      status: "Shortlisted",
                      title: "Mark as Shortlisted?",
                      description: email
                        ? `The decision will be flipped and the shortlist notice will be emailed to ${email}.`
                        : "The decision will be flipped. No email on record; HR will contact the applicant directly.",
                    })
              }
            >
              {stage === "Shortlisted" ? (
                <>
                  <XCircle className="h-4 w-4 text-[var(--bad)]" aria-hidden />
                  Flip to Not Shortlisted
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[var(--ok)]" aria-hidden />
                  Flip to Shortlisted
                </>
              )}
            </button>
            <button
              type="button"
              className={ghostBtn + " w-full"}
              onClick={() =>
                setConfirmAction({
                  status: "Applied",
                  title: "Return to review queue?",
                  description: "This reverts the application to Applied and does NOT notify the applicant.",
                })
              }
            >
              <RotateCcw className="h-4 w-4 text-stone" aria-hidden />
              Return to Review
            </button>
          </div>
        )}

        {/* Notices — every email tied to this application; each row opens the
            stored email record (2026-11-26 user direction). */}
        <div className="dlg-card space-y-3 p-4">
          <div className="flex items-center gap-2.5">
            <IconChip icon={Mails} tone="slate" size={28} iconSize={13} />
            <h3 className="text-[15px] font-medium leading-6 text-ink">Notices</h3>
          </div>
          <p className="-mt-1.5 text-[11px] leading-relaxed text-stone">
            Every email sent to this applicant — click one to view the record.
          </p>
          <div className="max-h-56 space-y-1 overflow-y-auto scroll-thin">
            {notices === null ? (
              <p className="text-xs text-stone">Loading…</p>
            ) : notices.length === 0 ? (
              <p className="flex items-center gap-1.5 text-xs text-stone">
                <Mails className="h-3.5 w-3.5 shrink-0 text-pebble" aria-hidden />
                No notices sent yet.
              </p>
            ) : (
              notices.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setRecordEmailId(n.id)}
                  className="focus-ring flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-1.5 py-1.5 text-left text-xs transition-colors hover:bg-fog/70"
                  aria-label={`View the record of this ${n.label} sent ${formatDateTime(n.sentAt)}`}
                  title="Click to view the email record"
                >
                  <span className="min-w-0 flex-1 basis-32">
                    <span className="block truncate text-ink">{n.label ?? noticeLabel[n.type] ?? n.type}</span>
                    <span className="block truncate text-[11px] text-stone" title={n.subject}>
                      {n.subject || "—"}
                    </span>
                  </span>
                  <span className="flex shrink items-center gap-2 text-pebble">
                    <span className="num">{formatDateTime(n.sentAt)}</span>
                    <span className={pillClass(deliveryStatusMeta(n.status).variant)}>{deliveryStatusMeta(n.status).label}</span>
                  </span>
                </button>
              ))
            )}
          </div>
          {canDecide && stage === "Shortlisted" && (
            <div className="space-y-2">
              <button type="button" className={ghostBtn + " w-full"} onClick={() => setNoticeKind("interview")}>
                Send Interview Invitation
              </button>
              <button type="button" className={ghostBtn + " w-full"} onClick={() => setNoticeKind("skills_exam")}>
                Send Skills-Exam Notice
              </button>
            </div>
          )}
          {canDecide && stage === "Rejected" && (
            <button
              type="button"
              className={cn(ghostBtn, ghostBadModifier, "w-full")}
              disabled={regretAlreadySent || regretBusy}
              onClick={() => setRegretOpen(true)}
            >
              {regretAlreadySent ? "Regret letter sent" : regretBusy ? "Sending…" : "Send Regret Letter"}
            </button>
          )}
        </div>

        {/* Task 60 — the Direct email card was removed from this rail: the
            header card's "Send Email" action opens the same composer. */}
      </div>

      {/* Decision confirm */}
      <AlertDialog open={confirmAction !== null} onOpenChange={(v) => !v && setConfirmAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmAction?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmAction?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={confirmAction?.destructive ? cn(ghostBadModifier, "min-h-[44px] px-4 text-sm font-medium") : ""}
              onClick={(e) => {
                e.preventDefault();
                if (confirmAction) void decide(confirmAction.status);
              }}
            >
              {busy ? "Working…" : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Regret confirm */}
      <AlertDialog open={regretOpen} onOpenChange={setRegretOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send the regret letter?</AlertDialogTitle>
            <AlertDialogDescription>
              {email
                ? `A formal regret letter will be emailed to ${email}.`
                : "No email on record; the send will be logged as skipped and HR will contact the applicant directly."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={cn(ghostBadModifier, "min-h-[44px] px-4 text-sm font-medium")}
              onClick={(e) => {
                e.preventDefault();
                void sendRegret();
              }}
            >
              Send regret letter
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Decision composer */}
      {decisionKind && (
        <DecisionDialog
          applicationId={applicationId}
          decision={decisionKind}
          email={email}
          onClose={() => setDecisionKind(null)}
          onDecided={() => {
            onDecided?.();
            void load(true);
          }}
        />
      )}

      {/* Notice form */}
      {noticeKind && (
        <NoticeFormDialog
          applicationId={applicationId}
          kind={noticeKind}
          onClose={() => setNoticeKind(null)}
          onSent={refetch}
        />
      )}

      {/* Direct email composer — the header card's "Send Email" action */}
      {emailOpen && email && (
        <DirectEmailDialog
          applicationId={applicationId}
          to={email}
          onClose={() => setEmailOpen(false)}
          onSent={refetch}
        />
      )}

      {/* The clicked notice's stored email record */}
      {recordEmailId !== null && <NoticeRecordDialog emailId={recordEmailId} onClose={() => setRecordEmailId(null)} />}
    </div>
  );
}

// ── The modal boundary (2026-11-26 perf pass) ────────────────────────────────
// The modal host (review-queue) re-renders on every queue state change — the
// 15s silent poll, each search keystroke, each lens/selection toggle. Without
// a boundary every one of those re-rendered the ENTIRE dossier inside the open
// Dialog (~2130 lines: hero, dossier cards, matching checklist, dialogs) even
// though nothing in it depended on the queue — measured at 300–800ms of
// main-thread stall per background tick while the evaluator reads the dossier,
// which is precisely the "slower when viewing the review modal" report. memo
// turns those renders into no-ops: the body only re-renders when its own
// applicationId / bounded change or its (stable) callbacks fire. The caller
// must pass identity-stable onClose/onDecided — review-queue provides
// useCallback'd ones (closeReview / refreshQueue).
export const ReviewWorkspace = memo(ReviewWorkspaceBody);

// ── Deep-link page (default export, prop-detection wrapper) ─────────────────

function ReviewWorkspacePage() {
  const { params } = useHashRoute();
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0;
  const close = useCallback(() => navigate("review-queue"), []);

  return (
    <div className="space-y-6">
      {/* Enterprise page header (PageHeader) — labelled back affordance + title */}
      <PageHeader
        back={{ label: "Back to Applications", onClick: close }}
        title="Review Workspace"
        description="Applicant dossier and decision rail."
      />
      {valid ? (
        <ReviewWorkspace applicationId={id} onClose={close} />
      ) : (
        <div className="dlg-card py-6">
          <EmptyState
            icon={FileText}
            title="No application selected"
            description="Open a review from the queue to see the applicant dossier."
            action={
              <button type="button" className={ctaBtn} onClick={close}>
                Go to applications
              </button>
            }
          />
        </div>
      )}
    </div>
  );
}

export default function ReviewWorkspaceRoute(props: {
  applicationId?: number;
  onClose?: () => void;
  onDecided?: () => void;
}) {
  if (typeof props.applicationId === "number") {
    return <ReviewWorkspace applicationId={props.applicationId} onClose={props.onClose} onDecided={props.onDecided} />;
  }
  return <ReviewWorkspacePage />;
}
