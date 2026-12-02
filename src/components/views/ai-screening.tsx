"use client";

// ============================================================================
// RMIS — Screening (titled "Screening"; the three-panel staff screening
// workspace: candidate list · dossier · analysis-and-decision rail).
//
// ── EXACT REPLICA pass (user directive 2026-11-30; fidelity QA round 2) ────
// The page mirrors the provided reference screenshot end to end:
//   • FONT — the view runs on .font-inter (the mock's neutral UI grotesque);
//     the rest of the system keeps Manrope.
//   • Page header — big bold "Screening" (28px) + the one-line subtitle
//     "Review and evaluate candidates for the selected position." (the
//     shell's animated Workspace › Screening breadcrumb owns the trail).
//   • LEFT — search field with an in-field filters toggle (SlidersHorizontal),
//     three inline lenses (All Stages · All Positions · Sort: Newest),
//     CANDIDATES micro-header with the blue count pill, rounded candidate
//     rows (monogram avatar, name, match pill, "Applying for …" /
//     "Applied … ago"), and a pagination footer ("Showing 1-6 of N
//     candidates" + ‹ 1 2 … › pager, 6 rows per page).
//   • CENTER — dossier: 56px monogram hero with the status badge and the
//     Send Email / View Profile actions, the icon stat band (Applied On ·
//     Job Applied · Current Stage · Requirements), the SIX reference tabs
//     (Overview / Experience / Education / Eligibility / Awards / Documents
//     — user QA 2026-11-30: Eligibility is a NAV DESTINATION, never a stray
//     section stranded at the bottom of the Overview; user QA 2026-12-01:
//     Awards and Documents are SEPARATE nav destinations — never combined),
//     the About block
//     (grounded bio + pipe-separated contact/fact rows) and the credential
//     sections as bg-fog rounded cards with counts in their headers. The
//     Overview tab carries About + Work Experience + Training so the
//     checklist training jump keeps a landing target; Eligibility owns its
//     own tab and the checklist eligibility jump selects it directly.
//   • RIGHT — exactly three cards: Requirements Match (solid green header
//     check, large verdict ring, "N of M requirements matched", View
//     details → expands the checklist), Screening Checklist ("Expand all"
//     toggle, solid status circles, expandable evidence + dossier jump
//     chips), Decision (blue Shortlist CTA, white Not Shortlisted with the
//     ban glyph, the info note with the notify email) — the notices ledger
//     stays inside the Decision card below a hairline.
//
// Canvas law (same directive): the page's pale-blue reference background is
// promoted to the SYSTEM canvas — .workspace-canvas in globals.css now wears
// the mock's sampled gradient (top-right sky wedge + bottom-right echo over
// the #eaf1fb base) for every shell, desktop and mobile alike.
//
// Behavior law unchanged: same data seams as the Applications page (GET
// /api/evaluator/queue, GET /api/evaluator/applications/[id] + /notice,
// PATCH decision, notice + email sends), identical capability gates, silent
// 15s queue poll + focus refresh, deep links (#/ai-screening?id=…). The AI
// Summary card stays exclusive to the Applications door — the replica rail
// is exactly three cards.
// ============================================================================

import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight, ArrowUpRight, Award, Ban, BadgeCheck, BookOpen, Briefcase,
  BriefcaseBusiness, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft,
  ChevronRight, Eye, ExternalLink, FileText, GraduationCap, Highlighter, History,
  Inbox, Info, LayoutGrid, ListChecks, Mail, MapPin, Minus, Phone, ScanSearch,
  Search, SlidersHorizontal, Sparkles, UserRound, X, XCircle, type LucideIcon,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { Input } from "@/components/motion/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  EmptyState, ErrorCard, MonogramAvatar, StatusPill,
} from "@/components/ui/shell";
import { DocumentPreviewModal, documentStatusChip, fileKind, type PreviewDoc } from "@/components/ui/document-preview";
import { StageDot } from "@/components/ui/kanban";
import { ctaBtn, ghostBtn, ghostBadModifier } from "@/components/ui/buttons";
import { apiFetch, appliedAgo, errorMessage, formatDate, formatDateTime, fullName, humanize } from "@/lib/client";
import { fetchQueue, type QueueRow } from "@/lib/pipeline-board";
import { PIPELINE_STAGES, stageForStatus, getStatusMeta, type StageKey } from "@/lib/status";
import { pillClass, deliveryStatusMeta } from "@/lib/status-ui";
import { verdictMetaOf } from "@/lib/verdict";
import { NOTICE_KIND_LABELS, type NoticeKind } from "@/lib/notice-types";
import type { RequirementCheck, RequirementsReport } from "@/lib/requirements";
import type { ReviewDossier, ReviewDocumentRow } from "@/lib/review-dossier-types";
import { canUse } from "@/lib/capabilities";
import { useSession } from "@/components/session-provider";
import { useSilentPoll } from "@/lib/use-silent-poll";
import { navigate, useHashRoute } from "@/lib/router";
import { divisionFullName } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { snapshotDisplayDate, str } from "@/components/views/dossier-kit";
// Shared dialog surfaces — the ONE decision/email/notice composers (2026-11-26):
// the screening page mounts the same dialogs the Applications workspace uses,
// so behavior and validation can never drift between the two doors.
import {
  DecisionDialog, DirectEmailDialog, NoticeFormDialog, NoticeRecordDialog,
} from "@/components/views/review-workspace";

// ── Wire shapes ─────────────────────────────────────────────────────────────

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

type NoticeSendResultShape = {
  email: { status: string; to?: string; error?: string | null };
  sms: { status: string; to?: string; error?: string | null };
};

// ── Panel chrome (the two-level surface law) ────────────────────────────────

/** THE screening surface — white card, one hairline, one whisper shadow.
 *  Everything on this page sits directly inside one of these; no nested
 *  card chrome below this level. `@container`: every panel is a SIZE
 *  context so its interior responds to ITS OWN width. */
const PANEL =
  "@container overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_1px_2px_rgb(15_35_60/0.06)]";

/** Section micro-header — the quiet 11px caps voice (CANDIDATES, Notices). */
function MicroHeader({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("text-[11px] font-bold uppercase tracking-[0.09em] text-stone", className)}>
      {children}
    </p>
  );
}

// ── Filter popup (dropdown polish, user QA 2026-11-26) ───────────────────────
// The popup floats BELOW its trigger like a proper popover (sideOffset 6),
// sized to at least the trigger's own width (--anchor-width) and capped by
// the live viewport space, wearing the panel surface law.

function FilterSelectContent({ children }: { children: React.ReactNode }) {
  return (
    <SelectContent
      alignItemWithTrigger={false}
      sideOffset={6}
      className="max-h-[min(var(--available-height),17rem)] min-w-[max(var(--anchor-width),11rem)] max-w-[min(var(--available-width),22rem)] rounded-xl border-border/70 bg-popover p-1 shadow-[0_10px_28px_-12px_rgb(15_35_60/0.28)]"
    >
      <SelectGroup>{children}</SelectGroup>
    </SelectContent>
  );
}

/** Popup option row — 13px ink label with a visible "…" only on overflow. */
function FilterItemLabel({ label }: { label: string }) {
  return (
    <span title={label} className="block w-full min-w-0 truncate text-[13px] text-foreground">
      {label}
    </span>
  );
}

// ── Requirements visuals ─────────────────────────────────────────────────────

function toneVar(tone: string): string {
  switch (tone) {
    case "ok":
    case "emerald":
      return "var(--ok)";
    case "bad":
    case "rose":
      return "var(--bad)";
    case "warn":
    case "gold":
      return "var(--warn)";
    case "info":
    case "blue":
      return "var(--brand-500)";
    default:
      return "var(--stone)";
  }
}

/** Radial match ring — the match card's hero numeral. Wears the verdict's
    functional color; static SVG so the rail stays cheap to render. */
function MatchGauge({ pct, tone }: { pct: number; tone: string }) {
  const size = 84;
  const stroke = 8;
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
      className="shrink-0"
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
        className="num fill-[var(--ink)] text-[18px] font-bold tracking-tight"
      >
        {pct}%
      </text>
    </svg>
  );
}

/** One quiet segment per relevant standard — green met, amber verify,
    red missing. Rendered only when a check needs attention. */
function ScorecardStrip({ checks }: { checks: RequirementCheck[] }) {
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
          className="h-1 flex-1 rounded-full"
          style={{
            background:
              c.status === "MET" ? "var(--ok)" : c.status === "NOT_MET" ? "var(--bad)" : "var(--warn)",
          }}
        />
      ))}
    </div>
  );
}

/** Solid status circle — the checklist row's leading glyph (replica):
    green check, amber eye, rose X — white ink on the semantic fill. */
function statusCircle(status: string): { icon: typeof Check; cls: string } {
  switch (status) {
    case "MET":
      return { icon: Check, cls: "bg-[var(--ok)] text-white" };
    case "NOT_MET":
      return { icon: X, cls: "bg-[var(--bad)] text-white" };
    case "REVIEW":
      return { icon: Eye, cls: "bg-[var(--warn)] text-white" };
    default:
      return { icon: Minus, cls: "bg-cloud text-stone" };
  }
}

// ── Credential card renderers (replica: bg-fog rounded cards) ────────────────

function ExperienceCards({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return <p className="mt-3 text-[13px] text-stone">No work experience entries on file.</p>;
  return (
    <div className="mt-3 space-y-2.5">
      {rows.map((r, i) => {
        const employer = str(r.employerName);
        const role = str(r.positionTitle);
        const isPresent = r.isPresentWork === true;
        const durFrom = new Date(str(r.dateFrom));
        const durTo = isPresent ? new Date() : new Date(str(r.dateTo));
        let tenure = "";
        if (!Number.isNaN(durFrom.getTime()) && !Number.isNaN(durTo.getTime()) && durTo >= durFrom) {
          const m = Math.max(0, Math.floor((durTo.getTime() - durFrom.getTime()) / (30.44 * 86_400_000)));
          const y = Math.floor(m / 12);
          const mm = m % 12;
          tenure = [y ? `${y} yr${y === 1 ? "" : "s"}` : "", mm ? `${mm} mo${mm === 1 ? "" : "s"}` : ""]
            .filter(Boolean)
            .join(" ");
        }
        return (
          <div key={i} className="rounded-xl bg-fog p-3.5">
            <div className="flex items-center justify-between gap-2">
              {/* Pill rides OUTSIDE the truncating span so the Current badge
                  stays whole while long employers ellipsize (replica). */}
              <p className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{employer || role || "—"}</span>
                {isPresent && <span className={cn(pillClass("ok"), "shrink-0")}>Current</span>}
              </p>
              {tenure && <span className="num shrink-0 text-[11.5px] font-medium text-stone">{tenure}</span>}
            </div>
            {employer && role && <p className="mt-1 truncate text-[13px] text-stone">{role}</p>}
            <p className="num mt-1 text-[12px] text-stone">
              {`${formatDate(str(r.dateFrom)) || "—"} – ${isPresent ? "Present" : formatDate(str(r.dateTo)) || "—"}`}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function EducationCards({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return <p className="mt-3 text-[13px] text-stone">No education entries on file.</p>;
  return (
    <div className="mt-3 space-y-2.5">
      {rows.map((r, i) => (
        <div key={i} className="rounded-xl bg-fog p-3.5">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 truncate text-[14px] font-semibold text-ink">
              {str(r.degree) || str(r.course) || str(r.specifyOthers) || "—"}
            </p>
            {r.ongoing === true && <span className={cn(pillClass("neutral"), "shrink-0")}>Ongoing</span>}
          </div>
          <p className="mt-1 truncate text-[13px] text-stone">
            {[str(r.educationLevel), str(r.schoolName)].filter(Boolean).join(" · ") || "—"}
          </p>
          <p className="num mt-1 text-[12px] text-stone">
            {[
              str(r.yearFrom) && `${str(r.yearFrom)}–${str(r.yearTo) || (r.ongoing ? "Present" : "")}`,
              str(r.yearGraduated) && `Graduated ${str(r.yearGraduated)}`,
              str(r.unitsEarned) && `${str(r.unitsEarned)} units`,
            ]
              .filter(Boolean)
              .join(" · ") || "—"}
          </p>
          {str(r.awards) && <p className="mt-1 text-[12px] text-stone">Honors: {str(r.awards)}</p>}
        </div>
      ))}
    </div>
  );
}

function TrainingCards({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return <p className="mt-3 text-[13px] text-stone">No training entries on file.</p>;
  return (
    <div className="mt-3 space-y-2.5">
      {rows.map((r, i) => (
        <div key={i} className="rounded-xl bg-fog p-3.5">
          <p className="truncate text-[14px] font-semibold text-ink">{str(r.title) || "—"}</p>
          <p className="mt-1 truncate text-[12px] text-stone">
            {[
              str(r.typeOfTraining),
              str(r.numberHours) && `${str(r.numberHours)} hrs`,
              formatDate(str(r.dateFrom)) && `${formatDate(str(r.dateFrom))} – ${formatDate(str(r.dateTo)) || "—"}`,
            ]
              .filter(Boolean)
              .join(" · ") || "—"}
          </p>
        </div>
      ))}
    </div>
  );
}

function EligibilityCards({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return <p className="mt-3 text-[13px] text-stone">No eligibility records on file.</p>;
  return (
    <div className="mt-3 space-y-2.5">
      {rows.map((r, i) => (
        <div key={i} className="rounded-xl bg-fog p-3.5">
          <p className="truncate text-[14px] font-semibold text-ink">
            {str(r.title) || str(r.eligibilityTitle) || "—"}
          </p>
          <p className="mt-1 truncate text-[12px] text-stone">
            {[
              str(r.rating) && `Rating: ${str(r.rating)}`,
              formatDate(str(r.examDate)),
              str(r.licenseNumber) && `License ${str(r.licenseNumber)}`,
            ]
              .filter(Boolean)
              .join(" · ") || "—"}
          </p>
        </div>
      ))}
    </div>
  );
}

function AwardCards({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return <p className="mt-3 text-[13px] text-stone">No awards or accomplishments on file.</p>;
  return (
    <div className="mt-3 space-y-2.5">
      {rows.map((r, i) => (
        <div key={i} className="rounded-xl bg-fog p-3.5">
          <p className="truncate text-[14px] font-semibold text-ink">{str(r.details) || "—"}</p>
          <p className="mt-1 truncate text-[12px] text-stone">
            {[str(r.recognitionType), str(r.scope), str(r.provider), formatDate(str(r.dateGranted))]
              .filter(Boolean)
              .join(" · ") || "—"}
          </p>
        </div>
      ))}
    </div>
  );
}

/** Kind-chip document rows + the shared preview modal, on fog cards. */
function DocumentRows({ docs }: { docs: ReviewDocumentRow[] }) {
  const [previewDoc, setPreviewDoc] = useState<PreviewDoc | null>(null);
  if (!docs.length) return <p className="mt-3 text-[13px] text-stone">No documents uploaded.</p>;
  return (
    <>
      <div className="mt-3 space-y-2.5">
        {docs.map((doc) => {
          const chip = documentStatusChip(doc);
          const kindLabel = fileKind(doc.originalName);
          const k = kindLabel.toUpperCase();
          const toneClass = k.includes("PDF")
            ? "chip-rose"
            : k.includes("DOC")
              ? "chip-blue"
              : k.includes("XLS")
                ? "chip-emerald"
                : k.includes("IMG")
                  ? "chip-gold"
                  : "chip-slate";
          return (
            <div key={doc.id ?? doc.filePath} className="flex items-center gap-3 rounded-xl bg-fog p-3">
              <span className={cn("chip h-8 w-8 shrink-0 text-[9px] font-bold tracking-wide", toneClass)} aria-hidden>
                {kindLabel}
              </span>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setPreviewDoc(doc)}
                  className="focus-ring block w-full cursor-pointer truncate rounded text-left text-[13px] font-medium text-ink transition-colors hover:text-primary"
                  title={doc.originalName}
                >
                  {doc.originalName}
                </button>
                <p className="num mt-0.5 text-[11.5px] font-medium text-stone">
                  {humanize(doc.category)} · {Math.max(1, Math.round(doc.size / 1024))} KB · {formatDate(doc.createdAt)}
                </p>
              </div>
              {chip && (
                <span className="shrink-0">
                  <StatusPill status={chip.label} variant={chip.variant} pulse={chip.pulse} />
                </span>
              )}
              <button
                type="button"
                onClick={() => setPreviewDoc(doc)}
                aria-label={`View ${doc.originalName}`}
                className="focus-ring grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone transition-colors hover:bg-cloud hover:text-ink"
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

// ── Dossier section shell (replica section headers) ──────────────────────────

/** One dossier section: blue icon + 15px semibold title, count at the far
    right, content below on the panel surface. `border` separates it from
    the previous section; `flashKey` + `flash` light the jump-target glow;
    `innerRef` anchors checklist jumps. */
function DossierSection({
  icon: Icon,
  title,
  count,
  border = false,
  flash,
  flashKey,
  innerRef,
  children,
}: {
  icon: LucideIcon;
  title: string;
  count?: number;
  border?: boolean;
  flash?: string | null;
  flashKey?: string;
  innerRef?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  return (
    <section
      ref={innerRef}
      className={cn(
        "scroll-mt-4 px-5 py-4 transition-shadow duration-300",
        border && "border-b border-divider/60",
        flashKey && flash === flashKey && "bg-[var(--wash)]/45 ring-2 ring-inset ring-[var(--primary)]/40"
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="h-4 w-4 shrink-0 text-[var(--brand-500)]" aria-hidden />
          <h3 className="text-[16px] font-semibold leading-6 text-ink">{title}</h3>
        </div>
        {typeof count === "number" && count > 0 && (
          <span className="num shrink-0 text-[13px] font-medium text-stone">{count}</span>
        )}
      </div>
      {children}
    </section>
  );
}

// ── Dossier section tabs (replica navs — SIX destinations; user QA
//    2026-11-30 pulled Eligibility out of the Overview's tail into the navs,
//    and user QA 2026-12-01 split Awards & Documents into their own
//    destinations — "DON'T COMBINE THE AWARD AND DOCUMENTS") ──

const DOSSIER_SECTIONS = [
  { value: "overview", label: "Overview" },
  { value: "experience", label: "Experience" },
  { value: "education", label: "Education" },
  { value: "eligibility", label: "Eligibility" },
  { value: "awards", label: "Awards" },
  { value: "docs", label: "Documents" },
] as const;

type DossierSectionValue = (typeof DOSSIER_SECTIONS)[number]["value"];

// ── Filters ──────────────────────────────────────────────────────────────────

type StageFilterValue = "All" | StageKey;
type SortValue = "newest" | "oldest" | "match" | "name";

const STAGE_OPTIONS: { value: StageFilterValue; label: string }[] = [
  { value: "All", label: "All Stages" },
  ...PIPELINE_STAGES.map((s) => ({ value: s as StageFilterValue, label: s })),
];

const SORT_OPTIONS: { value: SortValue; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "match", label: "Best match" },
  { value: "name", label: "Name A–Z" },
];

const PAGE_SIZE = 6;

function matchPct(row: QueueRow): number | null {
  const m = row.match;
  if (!m || m.requiredCount <= 0) return null;
  return Math.round((m.metCount / m.requiredCount) * 100);
}

/** Pager model — numbers with "…" gaps (1 2 … N), replica footer. */
function pageList(total: number, current: number): (number | "…")[] {
  if (total <= 6) return Array.from({ length: total }, (_, i) => i + 1);
  const wanted = new Set<number>([1, 2, total, current - 1, current, current + 1]);
  const sorted = [...wanted].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  let prev = 0;
  for (const p of sorted) {
    if (p - prev > 1) out.push("…");
    out.push(p);
    prev = p;
  }
  return out;
}

/** Replica name voice — the reference renders names in title case while the
 *  PDS stores them in mixed/all-caps entry styles ("REYNALDO BAYOT",
 *  "Clarence Ann Soliven"). A display-only normalizer for THIS page: lower
 *  + re-capitalize each word, keep roman-numeral suffixes (II III IV) caps.
 *  Presentation only — stored records are never rewritten. */
function replicaName(raw: string): string {
  return raw
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const bare = word.replace(/\./g, "");
      if (/^(ii|iii|iv|v)$/i.test(bare)) return bare.toUpperCase();
      return word.toLowerCase().replace(/(^|[-'])([a-z])/g, (m, sep, ch) => sep + ch.toUpperCase());
    })
    .join(" ");
}

// ── The page ─────────────────────────────────────────────────────────────────

function AiScreeningBody() {
  const { user } = useSession();
  const canDecide = canUse(user?.capabilities, "review.decide");
  const { params } = useHashRoute();

  // Queue state
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const [rowsErr, setRowsErr] = useState<string | null>(null);
  const [rowsLoading, setRowsLoading] = useState(true);

  // Lenses + pagination + the in-field filter toggle (replica)
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<StageFilterValue>("All");
  const [positionId, setPositionId] = useState("all");
  const [sort, setSort] = useState<SortValue>("newest");
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(true);

  // Selection + dossier state
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const deep = Number(params.id);
    return Number.isInteger(deep) && deep > 0 ? deep : null;
  });
  const [dossier, setDossier] = useState<ReviewDossier | null>(null);
  const [notices, setNotices] = useState<NoticeRow[] | null>(null);
  const [dossierErr, setDossierErr] = useState<string | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);

  // Action + dialog state (same law as the review workspace)
  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    status: string;
    title: string;
    description: string;
    destructive?: boolean;
  } | null>(null);
  const [decisionKind, setDecisionKind] = useState<"Shortlisted" | "Rejected" | null>(null);
  const [noticeKind, setNoticeKind] = useState<"interview" | "skills_exam" | null>(null);
  const [regretOpen, setRegretOpen] = useState(false);
  const [regretBusy, setRegretBusy] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);

  // Dossier jump + flash (rail → dossier cross-links)
  const [dossierTab, setDossierTab] = useState<DossierSectionValue>("overview");
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<number | null>(null);
  const tabBodyRef = useRef<HTMLDivElement>(null);
  const trainAnchorRef = useRef<HTMLElement | null>(null);
  useEffect(
    () => () => {
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    },
    []
  );
  const jumpToSection = useCallback((dimension: RequirementCheck["dimension"]) => {
    const flashAndScroll = (el: HTMLElement | null, key: string) => {
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      setFlash(key);
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => setFlash(null), 1800);
    };
    // Training lives inside the Overview tab (its only home — the replica's
    // navs carry the five credential destinations) — land on Overview and
    // glow its section. Eligibility owns its OWN tab now (user QA
    // 2026-11-30), so its jump rides the generic select-and-flash below.
    if (dimension === "training") {
      setDossierTab("overview");
      window.setTimeout(() => flashAndScroll(trainAnchorRef.current, "training"), 80);
      return;
    }
    setDossierTab(dimension);
    window.setTimeout(() => flashAndScroll(tabBodyRef.current, dimension), 80);
  }, []);

  // ── Data seams (identical to the Applications page) ────────────────────────

  const loadQueue = useCallback(async (silent = false) => {
    if (!silent) {
      setRowsErr(null);
      setRowsLoading(true);
    }
    try {
      setRows(await fetchQueue());
    } catch (e) {
      if (!silent) setRowsErr(errorMessage(e, "Failed to load the queue"));
    } finally {
      if (!silent) setRowsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);
  // 15s — the live-pipeline cadence (lib/use-silent-poll law).
  useSilentPoll({ intervalMs: 15000, load: () => void loadQueue(true) });

  const loadDossier = useCallback(async (id: number, silent = false) => {
    if (!silent) {
      setDossierErr(null);
      setDossierLoading(true);
    }
    try {
      const [p, n] = await Promise.all([
        apiFetch<ReviewDossier>(`/api/evaluator/applications/${id}`),
        apiFetch<{ notices: NoticeRow[] }>(`/api/evaluator/applications/${id}/notice`),
      ]);
      setDossier(p);
      setNotices(n.notices);
    } catch (e) {
      if (!silent) setDossierErr(errorMessage(e, "Failed to load the application"));
    } finally {
      if (!silent) setDossierLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) {
      void loadDossier(selectedId);
      setDossierTab("overview");
    } else {
      setDossier(null);
      setNotices(null);
    }
  }, [selectedId, loadDossier]);

  const refresh = useCallback(() => {
    void loadQueue(true);
    if (selectedId) void loadDossier(selectedId, true);
  }, [loadQueue, loadDossier, selectedId]);

  const decide = async (status: string) => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await apiFetch(`/api/evaluator/applications/${selectedId}`, { method: "PATCH", body: { status } });
      const label = getStatusMeta(status).label;
      if (status === "Applied") {
        toast.info("Returned to the review queue", { description: "No notification was sent to the applicant." });
      } else {
        toast.success(`Applicant marked as ${label}`, {
          description: email
            ? `A notification email was sent to ${email}.`
            : "No email on record; HR will contact the applicant directly.",
        });
      }
      setConfirmAction(null);
      refresh();
    } catch (e) {
      toast.error(errorMessage(e, "Failed to update the application"));
    } finally {
      setBusy(false);
    }
  };

  const sendRegret = async () => {
    if (!selectedId) return;
    setRegretBusy(true);
    try {
      const res = await apiFetch<NoticeSendResultShape>(`/api/evaluator/applications/${selectedId}/notice`, {
        method: "POST",
        body: { type: "regret" },
      });
      toast.success("Regret letter sent", {
        description: `Email: ${res.email?.status ?? "unknown"} · SMS: ${res.sms?.status ?? "unknown"}`,
      });
      setRegretOpen(false);
      refresh();
    } catch (e) {
      toast.error(errorMessage(e, "Failed to send the regret letter"));
    } finally {
      setRegretBusy(false);
    }
  };

  // ── Derived list ───────────────────────────────────────────────────────────

  const positions = useMemo(() => {
    const map = new Map<number, string>();
    for (const r of rows ?? []) {
      if (!map.has(r.jobId)) {
        map.set(r.jobId, r.job.position?.positionTitle || r.job.title);
      }
    }
    return Array.from(map.entries())
      .map(([value, label]) => ({ value: String(value), label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [rows]);

  const filtered = useMemo(() => {
    const list = rows ?? [];
    const needle = q.trim().toLowerCase();
    const out = list.filter((r) => {
      if (stage !== "All" && stageForStatus(r.status) !== stage) return false;
      if (positionId !== "all" && String(r.jobId) !== positionId) return false;
      if (needle) {
        const hay = [
          fullName(r.applicant),
          r.applicant.emailAddress ?? "",
          r.job.position?.positionTitle || r.job.title,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    const nameOf = (r: QueueRow) => fullName(r.applicant).toLowerCase();
    const sorters: Record<SortValue, (a: QueueRow, b: QueueRow) => number> = {
      newest: (a, b) => new Date(b.dateApplied).getTime() - new Date(a.dateApplied).getTime(),
      oldest: (a, b) => new Date(a.dateApplied).getTime() - new Date(b.dateApplied).getTime(),
      match: (a, b) => (matchPct(b) ?? -1) - (matchPct(a) ?? -1) || nameOf(a).localeCompare(nameOf(b)),
      name: (a, b) => nameOf(a).localeCompare(nameOf(b)),
    };
    return [...out].sort(sorters[sort]);
  }, [rows, q, stage, positionId, sort]);

  // DECISION LENS TINT (user directive 2026-12-01 — refs upload/pasted_image_
  // 1796070215473.png + pasted_image_1796070265189.png; refined same day —
  // "Shortlisted should be green like the green on the kanban header"): with
  // the stage lens pinned to a decision stage, every candidate row wears THAT
  // kanban column header's pale wash — Shortlisted rows take the Shortlisted
  // header's green (var(--viz-2), Recovery Green) and Rejected rows the
  // Rejected header's red (var(--bad)) — the PipelineBoard column header's
  // color-mix(in srgb, <stage> 14%, var(--background)) formula (STAGE_HEADER
  // in ui/kanban.tsx) — so a decision-shaped queue reads like the board it
  // feeds. The single list component serves desktop and mobile alike.
  const decisionTint: "green" | "red" | null =
    stage === "Shortlisted" ? "green" : stage === "Rejected" ? "red" : null;

  // Lens changes snap back to the first page.
  useEffect(() => {
    setPage(1);
  }, [q, stage, positionId, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  // Auto-select the FIRST VISIBLE candidate of page 1 once the queue lands
  // (deep links win) — the opening state must show WHICH row is on stage.
  useEffect(() => {
    if (rows && rows.length > 0 && selectedId === null && filtered.length > 0) {
      setSelectedId(filtered[0].id);
    }
  }, [rows, filtered, selectedId]);

  // Deep links stay live: #/ai-screening?id=<applicationId> navigates hash-only
  // (no remount), so the id is re-read from the route on every change.
  const deepId = Number(params.id);
  useEffect(() => {
    if (Number.isInteger(deepId) && deepId > 0) setSelectedId(deepId);
  }, [deepId]);

  // Keep the selected candidate's page in view WHEN THE SELECTION CHANGES or
  // when the queue first lands (deep links can point past page 1). The sync
  // deliberately does NOT re-run on every silent poll: the 15 s live poll
  // rebuilds `filtered` and a [filtered, selectedId] dep would yank the pager
  // back to the selected row's page every 15 s while the user browses (user
  // QA 2026-12-01 — the pager must not snap back under them). `landed`
  // carries the one legit re-sync (deep link → queue arrives); a no-op when
  // the row is filtered out or already on-page.
  const landed = filtered.length > 0;
  useEffect(() => {
    if (!selectedId || !landed) return;
    const idx = filtered.findIndex((r) => r.id === selectedId);
    if (idx >= 0) {
      const p = Math.floor(idx / PAGE_SIZE) + 1;
      setPage((prev) => (prev === p ? prev : p));
    }
    // `filtered` is read at effect time on PURPOSE — selection change / first
    // landing only; silent polls must not re-run this sync.
  }, [selectedId, landed]);

  const stageNow = dossier ? stageForStatus(dossier.status) : null;
  const applicantName = dossier ? fullName(dossier.applicant) : "Candidate";
  const email = dossier?.applicant.emailAddress ?? null;
  const regretAlreadySent = (notices ?? []).some(
    (n) => n.type === "regret" && (n.status === "sent" || n.status === "mock")
  );

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    // FIT-TO-SCREEN workspace: lg+ the view fills the desktop scroller
    // EXACTLY (min-h-full + flex-1 panel grid, panes scroll internally);
    // below lg the stack flows naturally with its own mobile caps.
    // font-inter — the replica's voice (the mock's neutral UI grotesque);
    // every other view keeps the Manrope system voice.
    <div className="font-inter flex flex-col gap-3 lg:h-full">
      {/* Page header — the replica title block (the trail above it is the
          shell's Workspace › Screening breadcrumb). */}
      <header>
        <h1 className="text-[28px] font-bold leading-[1.2] tracking-tight text-ink">Screening</h1>
        <p className="mt-1 text-[14px] leading-snug text-stone">
          Review and evaluate candidates for the selected position.
        </p>
      </header>

      {rowsErr ? (
        <ErrorCard title="Couldn't load the screening queue" description={rowsErr} onRetry={() => void loadQueue()} />
      ) : (
        // Panel widths (replica proportions): the candidate list ~22.5vw
        // (260–372px), the dossier the flexible middle, the analysis rail
        // ~18vw (232–336px). The signed-in shell's expanded nav rail costs
        // 256px the mock never spends (it draws the collapsed icon rail), so
        // the side clamps give that width BACK to the dossier — its replica
        // 47% share is what keeps the hero actions on the name row and the
        // stat band's four cells honest. Floors keep the dossier usable at
        // the 1024px lg entry; 1366+ renders are dominated by the vw terms.
        <div className="fit-grid-rows grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[clamp(260px,22.5vw,372px)_minmax(0,1fr)_clamp(232px,18vw,336px)]">
          {/* ══ LEFT — candidate list panel ══════════════════════════════════ */}
          <aside className={cn(PANEL, "flex flex-col")} aria-label="Candidate list">
            <div className="border-b border-divider/60 p-3.5">
              <Input
                value={q}
                onChange={setQ}
                leftIcon={<Search className="h-4 w-4" aria-hidden />}
                rightIcon={
                  <button
                    type="button"
                    aria-label={filtersOpen ? "Hide filters" : "Show filters"}
                    aria-pressed={filtersOpen}
                    onClick={() => setFiltersOpen((v) => !v)}
                    className="grid h-11 w-11 place-items-center rounded-lg text-stone transition-colors hover:bg-fog hover:text-ink focus-ring"
                  >
                    <SlidersHorizontal className="h-4 w-4" aria-hidden />
                  </button>
                }
                placeholder="Search candidates..."
                aria-label="Search candidates"
              />
              {filtersOpen && (
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  <StageSelect
                    value={stage}
                    onChange={(v) => {
                      setStage(v);
                      setPage(1);
                    }}
                  />
                  <PositionSelect
                    value={positionId}
                    onChange={(v) => {
                      setPositionId(v);
                      setPage(1);
                    }}
                    options={[{ value: "all", label: "All Positions" }, ...positions]}
                  />
                  <SortSelect
                    value={sort}
                    onChange={(v) => {
                      setSort(v);
                      setPage(1);
                    }}
                  />
                </div>
              )}
            </div>
            <div className="flex items-center justify-between px-3.5 pb-1 pt-3">
              <MicroHeader>Candidates</MicroHeader>
              <span
                className="num rounded-full bg-[var(--wash)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand-600)]"
                aria-live="polite"
              >
                {filtered.length}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto scroll-thin max-lg:max-h-[420px]">
              {rowsLoading && rows === null ? (
                <div className="space-y-1 px-2 py-1">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="flex items-start gap-3 rounded-xl px-3 py-3">
                      <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <Skeleton className="h-3.5 w-2/3" />
                        <Skeleton className="h-3 w-full" />
                        <Skeleton className="h-3 w-1/2" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filtered.length === 0 ? (
                <div className="px-3.5 py-10 text-center">
                  <p className="text-[13px] font-medium text-ink">No candidates in scope</p>
                  <p className="mt-1 text-xs text-stone">Adjust the search or filters to widen the list.</p>
                </div>
              ) : (
                // REPLICA ROWS: rounded wash-on-active rows (no ledger dividers) —
                // the selected candidate is a soft blue card with the brand
                // accent bar pinned to its left edge. DECISION LENS TINT
                // (2026-12-01): with the stage lens on a decision stage the rows
                // wash THAT kanban column header's pale tint — green for
                // Shortlisted, red for Rejected (see decisionTint).
                <ul className="space-y-1 px-2 pb-2">
                  {paged.map((row) => (
                    <CandidateRow
                      key={row.id}
                      row={row}
                      active={row.id === selectedId}
                      tint={decisionTint ?? undefined}
                      onSelect={() => setSelectedId(row.id)}
                    />
                  ))}
                </ul>
              )}
            </div>
            {/* Pagination footer (replica) */}
            {filtered.length > 0 && (
              <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-divider/60 px-3.5 py-2.5">
                <p className="num text-[12px] text-stone">
                  Showing {(safePage - 1) * PAGE_SIZE + 1}-{Math.min(safePage * PAGE_SIZE, filtered.length)} of{" "}
                  {filtered.length} candidate{filtered.length === 1 ? "" : "s"}
                </p>
                <nav aria-label="Candidate list pagination" className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPage(Math.max(1, safePage - 1))}
                    disabled={safePage <= 1}
                    aria-label="Previous page"
                    className="focus-ring grid h-7 w-7 place-items-center rounded-md text-stone transition-colors hover:bg-fog hover:text-ink disabled:pointer-events-none disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  {pageList(totalPages, safePage).map((p, i) =>
                    p === "…" ? (
                      <span key={`gap-${i}`} aria-hidden className="grid h-7 w-5 place-items-center text-[12px] text-stone">
                        …
                      </span>
                    ) : (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPage(p)}
                        aria-current={p === safePage ? "page" : undefined}
                        className={cn(
                          // Enterprise-minimal pager (user QA 2026-12-01 —
                          // ref upload/pasted_image_1796078234729.png): bare
                          // hairline-less numbers at rest; the current page is
                          // the ONLY framed element — the light blue wash pill
                          // (12% --viz-1 over the canvas) with brand ink.
                          "focus-ring num grid h-7 min-w-7 place-items-center rounded-lg px-1.5 text-[12px] font-medium transition-colors",
                          p === safePage
                            ? "bg-[color:color-mix(in_srgb,var(--viz-1)_12%,var(--background))] text-[var(--brand-600)]"
                            : "text-stone hover:bg-fog hover:text-ink"
                        )}
                      >
                        {p}
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                    disabled={safePage >= totalPages}
                    aria-label="Next page"
                    className="focus-ring grid h-7 w-7 place-items-center rounded-md text-stone transition-colors hover:bg-fog hover:text-ink disabled:pointer-events-none disabled:opacity-40"
                  >
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </nav>
              </div>
            )}
          </aside>

          {/* ══ CENTER — dossier panel ═══════════════════════════════════════ */}
          <section className={cn(PANEL, "overflow-y-auto scroll-thin")} aria-label="Candidate dossier">
            {!selectedId ? (
              <div className="grid h-full min-h-[320px] place-items-center p-8">
                <EmptyState
                  icon={Inbox}
                  title="No candidate selected"
                  description="Pick a candidate on the left to open their dossier here."
                />
              </div>
            ) : dossierLoading && !dossier ? (
              <DossierSkeleton />
            ) : dossierErr ? (
              <div className="p-5">
                <ErrorCard
                  title="Couldn't load the dossier"
                  description={dossierErr}
                  onRetry={() => selectedId && void loadDossier(selectedId)}
                />
              </div>
            ) : !dossier ? null : (
              <DossierView
                dossier={dossier}
                canDecide={canDecide}
                onEmail={() => setEmailOpen(true)}
                tab={dossierTab}
                onTab={(v) => setDossierTab(v as DossierSectionValue)}
                flash={flash}
                tabBodyRef={tabBodyRef}
                trainAnchorRef={trainAnchorRef}
              />
            )}
          </section>

          {/* ══ RIGHT — analysis + decision rail (replica: three cards) ══════ */}
          {!selectedId || !dossier ? (
            <aside className={cn(PANEL, "hidden lg:block")} aria-label="Analysis and decision">
              <div className="grid h-full place-items-center p-8 text-center">
                <div>
                  <span aria-hidden className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-fog text-stone">
                    <Sparkles className="h-5 w-5" />
                  </span>
                  <p className="mt-3 text-[13px] font-medium text-ink">Analysis rail</p>
                  <p className="mt-1 text-xs text-stone">Select a candidate to see their match and decide.</p>
                </div>
              </div>
            </aside>
          ) : (
            // Analysis rail — gap-3 keeps the three cards visually one
            // instrument. Rail-edge fade wrapper: scrolled cards dissolve at
            // the pane's bottom boundary instead of hard-clipping.
            <div className="relative min-h-0">
              <aside className="flex h-full flex-col gap-3 overflow-y-auto scroll-thin pb-3" aria-label="Analysis and decision">
                <RequirementsAndChecklist report={dossier.requirements} onJump={jumpToSection} />
                <DecisionPanel
                  canDecide={canDecide}
                  stage={stageNow}
                  email={email}
                  notices={notices}
                  regretAlreadySent={regretAlreadySent}
                  regretBusy={regretBusy}
                  onStartReview={() =>
                    setConfirmAction({
                      status: "Under Review",
                      title: "Start the review?",
                      description: "The application moves to Under Review. The applicant is NOT notified.",
                    })
                  }
                  onShortlist={() => setDecisionKind("Shortlisted")}
                  onReject={() => setDecisionKind("Rejected")}
                  onFlip={() =>
                    setConfirmAction({
                      status: "Rejected",
                      title: "Mark as Not Shortlisted?",
                      description: email
                        ? `The decision will be flipped and a regret letter will be emailed to ${email}.`
                        : "The decision will be flipped. No email on record; HR will contact the applicant directly.",
                      destructive: true,
                    })
                  }
                  onReturn={() =>
                    setConfirmAction({
                      status: "Applied",
                      title: "Return to review queue?",
                      description: "This reverts the application to Applied and does NOT notify the applicant.",
                    })
                  }
                  onInterview={() => setNoticeKind("interview")}
                  onSkillsExam={() => setNoticeKind("skills_exam")}
                  onRegret={() => setRegretOpen(true)}
                />
              </aside>
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-7 rounded-b-2xl bg-gradient-to-t from-[var(--workspace)] via-[color-mix(in_srgb,var(--workspace)_70%,transparent)] to-transparent"
              />
            </div>
          )}
        </div>
      )}

      {/* ── Dialogs — the shared composers from the review workspace ───────── */}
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

      {decisionKind && dossier && (
        <DecisionDialog
          applicationId={dossier.id}
          decision={decisionKind}
          email={email}
          onClose={() => setDecisionKind(null)}
          onDecided={refresh}
        />
      )}

      {noticeKind && dossier && (
        <NoticeFormDialog applicationId={dossier.id} kind={noticeKind} onClose={() => setNoticeKind(null)} onSent={refresh} />
      )}

      {emailOpen && dossier && email && (
        <DirectEmailDialog applicationId={dossier.id} to={email} onClose={() => setEmailOpen(false)} onSent={refresh} />
      )}
    </div>
  );
}

// ── Candidate row (replica: rounded wash-on-active rows) ─────────────────

/** DECISION LENS WASHES — the kanban STAGE_HEADER formula per decision stage:
 *  each wash is the stage's header color color-mixed over the canvas (14%
 *  resting, 19% hover, 22% active — the same ramp the red lens shipped) and
 *  `bar` is the selected-row accent color. Green = the Shortlisted column
 *  header (var(--viz-2), Recovery Green); red = the Rejected header
 *  (var(--bad)). Static class strings keep the Tailwind JIT compiling every
 *  wash; both vars flip with dark mode exactly like the board headers. */
const DECISION_WASH: Record<
  "green" | "red",
  { rest: string; hover: string; active: string; bar: string }
> = {
  green: {
    rest: "bg-[color:color-mix(in_srgb,var(--viz-2)_14%,var(--background))]",
    hover: "hover:bg-[color:color-mix(in_srgb,var(--viz-2)_19%,var(--background))]",
    active: "bg-[color:color-mix(in_srgb,var(--viz-2)_22%,var(--background))]",
    bar: "var(--viz-2)",
  },
  red: {
    rest: "bg-[color:color-mix(in_srgb,var(--bad)_14%,var(--background))]",
    hover: "hover:bg-[color:color-mix(in_srgb,var(--bad)_19%,var(--background))]",
    active: "bg-[color:color-mix(in_srgb,var(--bad)_22%,var(--background))]",
    bar: "var(--bad)",
  },
};

function CandidateRow({
  row,
  active,
  onSelect,
  tint,
}: {
  row: QueueRow;
  active: boolean;
  onSelect: () => void;
  /** DECISION LENS TINT (2026-12-01): the stage lens is Shortlisted/Rejected —
   *  rows wash THAT kanban column header's pale tint (green var(--viz-2) for
   *  Shortlisted, red var(--bad) for Rejected — 14% over the canvas, the
   *  STAGE_HEADER formula in ui/kanban.tsx); hover deepens to 19% and the
   *  active row to 22% + a matching accent bar so the "you are here" cue
   *  never fights the wash. */
  tint?: "green" | "red";
}) {
  const name = replicaName(fullName(row.applicant));
  const position = row.job.position?.positionTitle || row.job.title;
  const pct = matchPct(row);
  const tone = verdictMetaOf(row.match?.verdict)?.variant ?? "";
  const wash = tint ? DECISION_WASH[tint] : null;
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
        className={cn(
          "focus-ring relative flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors",
          active
            ? wash
              ? wash.active
              : "bg-[var(--wash)]"
            : wash
              ? cn(wash.rest, wash.hover)
              : "hover:bg-fog"
        )}
      >
        {/* Selected accent — the single strongest "you are here" cue (it takes
            the lens stage's header color under the decision tint so the bar
            stays on-palette). */}
        <span
          aria-hidden
          className={cn(
            "absolute inset-y-1.5 left-0 w-[3px] rounded-full transition-opacity",
            active ? "opacity-100" : "opacity-0"
          )}
          style={{ background: wash ? wash.bar : "var(--primary)" }}
        />
        <MonogramAvatar name={name} size={40} src={row.applicant.avatarUrl} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 truncate text-[14px] font-semibold text-ink">{name}</p>
            {pct !== null && (
              <span
                className="num shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{
                  background: `color-mix(in srgb, ${toneVar(tone)} 12%, transparent)`,
                  color: toneVar(tone),
                }}
              >
                {pct}%
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-[12px] leading-snug text-stone">Applying for {humanize(position)}</p>
          <p className="num mt-0.5 text-[11.5px] font-medium text-stone">Applied {appliedAgo(row.dateApplied)}</p>
        </div>
      </button>
    </li>
  );
}

// ── Toolbar selects (reui c-select-26 grammar, compact triggers) ─────────────

function StageSelect({
  value,
  onChange,
}: {
  value: StageFilterValue;
  onChange: (v: StageFilterValue) => void;
}) {
  const selected = STAGE_OPTIONS.find((o) => o.value === value) ?? STAGE_OPTIONS[0];
  return (
    <Select
      items={STAGE_OPTIONS}
      value={selected}
      onValueChange={(item) => {
        const next = (item as { value: StageFilterValue } | null)?.value ?? "All";
        onChange(next);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label="Filter by stage"
        className="w-full gap-1 rounded-lg border-border/70 bg-background px-2 text-[12px] font-medium text-foreground"
      >
        <SelectValue>
          {(item: { value: StageFilterValue; label: string }) => (
            <span className="flex min-w-0 items-center gap-1.5">
              {item.value !== "All" && <StageDot stage={item.value} className="shrink-0" />}
              <span className="truncate">{item.label}</span>
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <FilterSelectContent>
        {STAGE_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option} className="rounded-lg">
            <span className="flex min-w-0 items-center gap-2">
              {option.value !== "All" && <StageDot stage={option.value} className="shrink-0" />}
              <FilterItemLabel label={option.label} />
            </span>
          </SelectItem>
        ))}
      </FilterSelectContent>
    </Select>
  );
}

function PositionSelect({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  const selected = options.find((o) => o.value === value) ?? options[0];
  return (
    <Select
      items={options}
      value={selected}
      onValueChange={(item) => {
        const next = (item as { value: string } | null)?.value ?? "all";
        onChange(next);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label="Filter by position"
        className="w-full gap-1 rounded-lg border-border/70 bg-background px-2 text-[12px] font-medium text-foreground"
      >
        <SelectValue>
          {(item: { label: string }) => <span className="truncate">{item.label}</span>}
        </SelectValue>
      </SelectTrigger>
      <FilterSelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option} className="rounded-lg">
            <FilterItemLabel label={option.label} />
          </SelectItem>
        ))}
      </FilterSelectContent>
    </Select>
  );
}

function SortSelect({
  value,
  onChange,
}: {
  value: SortValue;
  onChange: (v: SortValue) => void;
}) {
  const selected = SORT_OPTIONS.find((o) => o.value === value) ?? SORT_OPTIONS[0];
  return (
    <Select
      items={SORT_OPTIONS}
      value={selected}
      onValueChange={(item) => {
        const next = (item as { value: SortValue } | null)?.value ?? "newest";
        onChange(next);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label="Sort candidates"
        className="w-full gap-1 rounded-lg border-border/70 bg-background px-2 text-[12px] font-medium text-foreground"
      >
        <SelectValue>
          {(item: { label: string }) => (
            <span className="truncate text-stone">
              Sort: <span className="font-medium text-foreground">{item.label}</span>
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <FilterSelectContent>
        {SORT_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option} className="rounded-lg">
            <FilterItemLabel label={option.label} />
          </SelectItem>
        ))}
      </FilterSelectContent>
    </Select>
  );
}

// ── Dossier panel (center) ───────────────────────────────────────────────────

function DossierSkeleton() {
  return (
    <div className="p-5">
      <div className="flex items-start gap-3.5">
        <Skeleton className="h-14 w-14 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-3.5 w-1/3" />
        </div>
        <Skeleton className="h-9 w-28 rounded-md" />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 @sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-14 rounded-xl" />
        ))}
      </div>
      <Skeleton className="mt-5 h-10 w-full" />
      <div className="mt-6 space-y-2">
        <Skeleton className="h-3.5 w-24" />
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-16 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

function DossierView({
  dossier,
  canDecide,
  onEmail,
  tab,
  onTab,
  flash,
  tabBodyRef,
  trainAnchorRef,
}: {
  dossier: ReviewDossier;
  canDecide: boolean;
  onEmail: () => void;
  tab: DossierSectionValue;
  onTab: (v: string) => void;
  flash: string | null;
  tabBodyRef: React.RefObject<HTMLDivElement | null>;
  trainAnchorRef: React.RefObject<HTMLElement | null>;
}) {
  const name = replicaName(fullName(dossier.applicant));
  const positionTitle = dossier.job.position?.positionTitle || dossier.job.title;
  const division = dossier.job.position?.division ? divisionFullName(dossier.job.position.division) : null;
  const stageLabel = getStatusMeta(dossier.status).label;
  const email = dossier.applicant.emailAddress ?? null;
  const snap = dossier.snapshots;

  // Composed bio (grounded in the schemaless profile row, never invented).
  const p = snap.profile ?? {};
  let earliest: number | null = null;
  let latestEnd: number | null = null;
  for (const r of snap.experiences) {
    const f = Date.parse(str(r.dateFrom));
    if (!Number.isNaN(f)) earliest = earliest === null ? f : Math.min(earliest, f);
    const t = r.isPresentWork === true ? Date.now() : Date.parse(str(r.dateTo));
    if (!Number.isNaN(t)) latestEnd = latestEnd === null ? t : Math.max(latestEnd, t);
  }
  const years = earliest !== null && latestEnd !== null ? Math.floor((latestEnd - earliest) / (365.25 * 86_400_000)) : 0;
  const current = snap.experiences.find((r) => r.isPresentWork === true) ?? snap.experiences[snap.experiences.length - 1];
  const openLabel =
    years >= 1
      ? `${years}+ year${years === 1 ? "" : "s"} of professional experience`
      : snap.experiences.length
        ? "Early-career professional"
        : "";
  const s1 = snap.experiences.length
    ? `${openLabel || "Work history on file"}${
        current
          ? `, most recently as ${str(current.positionTitle) || "a role"}${
              str(current.employerName) ? ` at ${str(current.employerName)}` : ""
            }`
          : ""
      }.`
    : "";
  const edu = snap.educations[0];
  const eduCourse = edu ? str(edu.course) || str(edu.degree) : "";
  const s2 = edu
    ? `Holds ${str(edu.educationLevel) || "a degree"}${eduCourse ? ` in ${eduCourse}` : ""}${
        str(edu.schoolName) ? ` from ${str(edu.schoolName)}` : ""
      }${str(edu.yearGraduated) ? `, graduated ${str(edu.yearGraduated)}` : ""}.`
    : "";
  const eligTitles = snap.eligibilities.map((e) => str(e.title) || str(e.eligibilityTitle)).filter(Boolean);
  const s3 = eligTitles.length
    ? `Civil service eligibility: ${eligTitles.slice(0, 2).join(" and ")}${eligTitles.length > 2 ? ", among others" : ""}.`
    : "";
  const bio = [s1, s2, s3].filter(Boolean).join(" ") || "No profile summary on file yet — review the credential sections below.";

  const contactEmail = str(p.emailAddress) || dossier.applicant.emailAddress || "";
  const contactPhone = str(p.mobileNumber) || dossier.applicant.contactNumber || dossier.applicant.mobileNumber || "";
  const contactAddress = str(p.presentAddress);
  const facts = [
    { label: "Gender", value: str(p.gender) || dossier.applicant.gender || "" },
    { label: "Civil Status", value: str(p.civilStatus) },
    { label: "Birth Date", value: snapshotDisplayDate(p.birthDate) },
  ].filter((f) => f.value);

  const prior = dossier.priorRejections ?? null;

  return (
    <div>
      {/* Hero — 56px monogram, status badge, position + division, actions.
          Row 1: avatar + name/pill on the left, Send Email / View Profile on
          the right (the replica's top-right actions). Row 2: the position +
          division lines span the panel at the name's indent so the
          department never truncates (user QA 2026-11-30 — "depts" clarity). */}
      <div className="p-5 pb-4">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <MonogramAvatar name={name} size={56} src={dossier.applicant?.avatarUrl} />
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 pt-1">
              <h2 className="text-[24px] font-bold leading-8 tracking-tight text-ink">{name}</h2>
              <StatusPill status={dossier.status} />
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canDecide && (
              <button
                type="button"
                className={cn(ctaBtn, "px-4")}
                disabled={!email}
                title={email ? "Send a direct email to the applicant" : "No email on record for this applicant"}
                onClick={onEmail}
              >
                <Mail className="h-4 w-4" aria-hidden />
                Send Email
              </button>
            )}
            <button type="button" className={cn(ghostBtn, "px-4")} onClick={() => navigate("candidate", { id: String(dossier.applicant.id) })}>
              View Profile
              <ExternalLink className="h-4 w-4 text-stone" aria-hidden />
            </button>
          </div>
        </div>
        <div className="mt-2.5 pl-[66px]">
          <p className="flex min-w-0 items-center gap-1.5 text-[14px] text-stone">
            <Briefcase className="h-3.5 w-3.5 shrink-0 text-pebble" aria-hidden />
            <span className="min-w-0 truncate">{humanize(positionTitle)}</span>
          </p>
          {division && (
            <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[14px] text-stone">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-pebble" aria-hidden />
              <span className="min-w-0 truncate">{division}</span>
            </p>
          )}
        </div>
      </div>

      {/* Stat band — icon tiles + hairline-divided facts (replica) */}
      <dl className="grid grid-cols-2 gap-px border-y border-divider/60 bg-divider/40 @lg:grid-cols-4">
        {[
          { icon: CalendarDays, label: "Applied On", value: formatDate(dossier.dateApplied) },
          { icon: BriefcaseBusiness, label: "Job Applied", value: positionTitle },
          { icon: LayoutGrid, label: "Current Stage", value: stageLabel },
          {
            icon: ListChecks,
            label: "Requirements",
            value:
              dossier.requirements.requiredCount > 0
                ? `${dossier.requirements.metCount} / ${dossier.requirements.requiredCount} met`
                : "—",
          },
        ].map((m) => (
          <div key={m.label} className="flex min-w-0 items-center gap-2 bg-card px-3 py-3">
            <span
              aria-hidden
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[var(--wash)] text-[var(--brand-600)]"
            >
              <m.icon className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <dt className="truncate text-[12px] leading-4 text-stone">{m.label}</dt>
              <dd className="mt-0.5 truncate text-[14px] font-semibold text-ink" title={m.value}>
                {m.value}
              </dd>
            </div>
          </div>
        ))}
      </dl>

      {/* Prior-application note (MOM 2026-10-13) — quiet warn line */}
      {prior && prior.count > 0 && (
        <div className="flex items-start gap-2 border-b border-divider/60 px-5 py-3">
          <History className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warn)]" aria-hidden />
          <p className="text-xs leading-relaxed text-stone">
            <span className="font-semibold text-ink">Previously rejected for this posting</span> —{" "}
            {prior.count === 1 ? "1 earlier application" : `${prior.count} earlier applications`} from this applicant
            {prior.lastDate ? `, last applied ${formatDate(prior.lastDate)}` : ""}. Review the updated credentials
            before deciding.
          </p>
        </div>
      )}

      {/* Tabs — the replica's FIVE nav destinations, active = blue underline */}
      <div className="border-b border-divider/60 px-5">
        <div
          role="tablist"
          aria-label="Dossier sections"
          className="-mx-1 flex gap-0.5 overflow-x-auto px-1 scrollbar-none"
        >
          {DOSSIER_SECTIONS.map((s) => {
            const active = tab === s.value;
            return (
              <button
                key={s.value}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => onTab(s.value)}
                className={cn(
                  "focus-ring relative shrink-0 rounded-lg px-2 py-3 text-[14px] transition-colors",
                  active ? "font-semibold text-[var(--primary)]" : "font-medium text-stone hover:text-ink"
                )}
              >
                {s.label}
                {/* active underline — anchored at bottom-0 (INSIDE the button):
                    an overflow pairing rule turns -bottom-px into a full
                    vertical scrollbar on the tablist (user QA 2026-11-26). */}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-1.5 bottom-0 h-[2px] rounded-full transition-opacity",
                    active ? "opacity-100" : "opacity-0"
                  )}
                  style={{ background: "var(--primary)" }}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab body — jump-target glow lives here for experience/education */}
      <div
        ref={tabBodyRef}
        className={cn(
          "scroll-mt-4 rounded-b-xl transition-shadow duration-300",
          flash === tab && "ring-2 ring-inset ring-[var(--primary)]/55"
        )}
      >
        {tab === "overview" && (
          <>
            <DossierSection icon={FileText} title="About" border>
              <p className="mt-2.5 text-[14px] leading-relaxed text-stone">{bio}</p>
              <div className="mt-3 space-y-2">
                {(contactEmail || contactPhone) && (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-stone">
                    {contactEmail && (
                      <>
                        <Mail className="h-4 w-4 shrink-0 text-pebble" aria-hidden />
                        <span className="min-w-0 max-w-full truncate" title={contactEmail}>
                          {contactEmail}
                        </span>
                      </>
                    )}
                    {contactEmail && contactPhone && (
                      <span aria-hidden className="text-pebble">
                        |
                      </span>
                    )}
                    {contactPhone && (
                      <>
                        <Phone className="h-4 w-4 shrink-0 text-pebble" aria-hidden />
                        <span className="num">{contactPhone}</span>
                      </>
                    )}
                  </p>
                )}
                {contactAddress && (
                  <p className="flex min-w-0 items-center gap-2 text-[14px] text-stone">
                    <MapPin className="h-4 w-4 shrink-0 text-pebble" aria-hidden />
                    <span className="min-w-0" title={contactAddress}>
                      {contactAddress}
                    </span>
                  </p>
                )}
                {facts.length > 0 && (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-stone">
                    <UserRound className="h-4 w-4 shrink-0 text-pebble" aria-hidden />
                    {facts.map((f, i) => (
                      <span key={f.label} className="inline-flex items-center gap-2">
                        {i > 0 && (
                          <span aria-hidden className="text-pebble">
                            |
                          </span>
                        )}
                        <span>
                          {f.label} <span className="font-medium text-stone">{f.value}</span>
                        </span>
                      </span>
                    ))}
                  </p>
                )}
              </div>
            </DossierSection>
            <DossierSection
              icon={BriefcaseBusiness}
              title="Work Experience"
              count={snap.experiences.length}
              border
            >
              <ExperienceCards rows={snap.experiences} />
            </DossierSection>
            {/* Training — the Overview's LAST section (Eligibility moved to
                its own tab; user QA 2026-11-30). Keeps the checklist's
                training jump target anchored here. */}
            <DossierSection
              icon={BookOpen}
              title="Training"
              count={snap.trainings.length}
              flash={flash}
              flashKey="training"
              innerRef={trainAnchorRef}
            >
              <TrainingCards rows={snap.trainings} />
            </DossierSection>
          </>
        )}
        {tab === "eligibility" && (
          <DossierSection
            icon={BadgeCheck}
            title="Eligibility"
            count={snap.eligibilities.length}
            flash={flash}
            flashKey="eligibility"
          >
            <EligibilityCards rows={snap.eligibilities} />
          </DossierSection>
        )}
        {tab === "experience" && (
          <DossierSection
            icon={BriefcaseBusiness}
            title="Work Experience"
            count={snap.experiences.length}
            flash={flash}
            flashKey="experience"
          >
            <ExperienceCards rows={snap.experiences} />
          </DossierSection>
        )}
        {tab === "education" && (
          <DossierSection
            icon={GraduationCap}
            title="Education"
            count={snap.educations.length}
            flash={flash}
            flashKey="education"
          >
            <EducationCards rows={snap.educations} />
          </DossierSection>
        )}
        {tab === "awards" && (
          // User QA 2026-12-01 — Awards is its OWN destination (border-less
          // single-section tab, matching its siblings).
          <DossierSection icon={Award} title="Awards" count={snap.awards.length}>
            <AwardCards rows={snap.awards} />
          </DossierSection>
        )}
        {tab === "docs" && (
          <DossierSection icon={FileText} title="Documents" count={snap.documents.length}>
            <DocumentRows docs={snap.documents} />
          </DossierSection>
        )}
      </div>
    </div>
  );
}

// ── Scroll-aware fade container ─────────────────────────────────────────────

/** A capped-height scroll list whose bottom edge fades out while more rows sit
 *  below the fold. The fade disappears the moment the list is scrolled to its
 *  last row (or never needed at all). */
function ScrollableFade({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [canScrollMore, setCanScrollMore] = useState(false);
  const sync = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setCanScrollMore(
      el.scrollHeight > el.clientHeight + 2 &&
        el.scrollTop + el.clientHeight < el.scrollHeight - 6,
    );
  }, []);
  useEffect(() => {
    sync();
    // One delayed re-check catches late layout (fonts, expanded rows).
    const t = window.setTimeout(sync, 80);
    return () => window.clearTimeout(t);
  });
  return (
    <div className="relative">
      <div
        ref={ref}
        onScroll={sync}
        className={cn("overflow-y-auto scroll-thin pb-1", className)}
      >
        {children}
      </div>
      {canScrollMore ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-card via-card/80 to-transparent"
        />
      ) : null}
    </div>
  );
}

// ── Requirements Match + Screening Checklist (replica rail, cards 1–2) ───────

function RequirementsAndChecklist({
  report,
  onJump,
}: {
  report: RequirementsReport;
  onJump: (dimension: RequirementCheck["dimension"]) => void;
}) {
  const relevant = report.checks.filter((c) => c.status !== "NOT_REQUIRED");
  const notRequired = report.checks.filter((c) => c.status === "NOT_REQUIRED");
  // Unmet checks start expanded so the reviewer sees the why immediately.
  const [openSet, setOpenSet] = useState<Set<number>>(() => {
    return new Set(relevant.map((c, i) => (c.status !== "MET" ? i : -1)).filter((i) => i >= 0));
  });
  const checklistRef = useRef<HTMLElement | null>(null);
  const pct = report.requiredCount > 0 ? Math.round((report.metCount / report.requiredCount) * 100) : null;
  const gaugeTone = verdictMetaOf(report.verdict)?.variant ?? "";
  const allOpen = relevant.length > 0 && relevant.every((_, i) => openSet.has(i));
  const toggleRow = (i: number) =>
    setOpenSet((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  // "View details →" (replica) — expands every row and glides to the card.
  const viewDetails = () => {
    setOpenSet(new Set(relevant.map((_, i) => i)));
    checklistRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const hasFlags = relevant.some((c) => c.status === "NOT_MET" || c.status === "REVIEW");

  return (
    <>
      {/* Card 1 — Requirements Match */}
      <section className={cn(PANEL, "shrink-0 p-4")} aria-label="Requirements match">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="grid h-5 w-5 shrink-0 place-items-center rounded-full"
            style={{ background: "var(--ok)" }}
          >
            <Check className="h-3 w-3 text-white" />
          </span>
          <h3 className="text-[16px] font-semibold leading-6 text-ink">Requirements Match</h3>
        </div>
        {pct !== null ? (
          <>
            <div className="mt-3.5 flex items-center gap-4">
              <MatchGauge pct={pct} tone={gaugeTone} />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold leading-5 text-ink">
                  {report.metCount} of {report.requiredCount} requirements matched
                </p>
                <button
                  type="button"
                  onClick={viewDetails}
                  className="focus-ring mt-1.5 inline-flex items-center gap-1 rounded-md text-[13px] font-medium text-[var(--brand-600)] transition-colors hover:text-[var(--brand-500)]"
                >
                  View details
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            </div>
            {hasFlags && (
              <div className="mt-3.5">
                <ScorecardStrip checks={report.checks} />
              </div>
            )}
          </>
        ) : (
          <p className="mt-3 text-[13px] text-stone">No published standards to check.</p>
        )}
      </section>

      {/* Card 2 — Screening Checklist */}
      <section
        ref={checklistRef}
        className={cn(PANEL, "shrink-0 scroll-mt-3 p-4")}
        aria-label="Screening checklist"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[16px] font-semibold leading-6 text-ink">Screening Checklist</h3>
          {relevant.length > 0 && (
            <button
              type="button"
              onClick={() => setOpenSet(allOpen ? new Set() : new Set(relevant.map((_, i) => i)))}
              className="focus-ring inline-flex shrink-0 items-center gap-0.5 rounded-md px-1 py-0.5 text-[12.5px] font-medium text-[var(--brand-600)] transition-colors hover:bg-fog"
              aria-expanded={allOpen}
            >
              {allOpen ? "Collapse all" : "Expand all"}
              <ChevronDown
                className={cn("h-3.5 w-3.5 transition-transform", allOpen && "rotate-180")}
                aria-hidden
              />
            </button>
          )}
        </div>
        {report.checks.length > 0 ? (
          <>
            <ScrollableFade className="mt-1.5 max-h-[360px]">
              {relevant.map((c, i) => {
                const circle = statusCircle(c.status);
                const dim = DIMENSION_META[c.dimension];
                const open = openSet.has(i);
                return (
                  <div key={i}>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => toggleRow(i)}
                      className="focus-ring flex w-full items-start gap-2.5 rounded-lg py-2.5 text-left"
                    >
                      <span
                        aria-hidden
                        className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full", circle.cls)}
                      >
                        <circle.icon className="h-3 w-3" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium text-ink">
                          {c.standard || dim.label}
                        </span>
                        <span className="mt-0.5 block truncate text-[12px] text-stone">
                          {c.applicantSummary || "nothing on file"}
                        </span>
                      </span>
                      <ChevronDown
                        className={cn(
                          "mt-1.5 h-3.5 w-3.5 shrink-0 text-pebble transition-transform",
                          open && "rotate-180"
                        )}
                        aria-hidden
                      />
                    </button>
                    {open && (
                      <div className="pb-3 pl-[30px] pr-1">
                        <p className="text-xs leading-relaxed text-stone">{c.standard || "—"}</p>
                        {c.evidence.length > 0 && (
                          <ul className="mt-2 space-y-1.5">
                            {c.evidence.map((ev, j) => (
                              <li key={j} className="flex items-start gap-2 text-xs leading-relaxed text-stone">
                                <span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[var(--primary)]/70" />
                                <span className="min-w-0">{ev}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onJump(c.dimension)}
                            className="focus-ring inline-flex items-center gap-1 rounded-full bg-[var(--wash)] px-2.5 py-1 text-[11px] font-medium text-[var(--brand-600)] transition-colors hover:bg-[color-mix(in_srgb,var(--brand-500)_16%,var(--wash))]"
                          >
                            View {dim.label.toLowerCase()} in dossier
                            <ArrowUpRight className="h-3 w-3" aria-hidden />
                          </button>
                          {c.shortfall && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bad-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--bad)]">
                              {c.shortfall}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </ScrollableFade>
            {notRequired.length > 0 && (
              <div className="mt-3 rounded-lg bg-fog px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.07em] text-stone">
                  Not required for this posting
                </p>
                <div className="mt-1 space-y-0.5">
                  {notRequired.map((c, i) => {
                    const dim = DIMENSION_META[c.dimension];
                    return (
                      <p key={i} className="flex items-baseline gap-2 text-xs text-stone">
                        <span className="shrink-0 font-medium">{dim.label}:</span>
                        <span className="num min-w-0 truncate" title={c.applicantSummary || "—"}>
                          {c.applicantSummary || "—"}
                        </span>
                      </p>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="mt-3 text-[13px] text-stone">No published standards to check.</p>
        )}
      </section>
    </>
  );
}

const DIMENSION_META: Record<
  RequirementCheck["dimension"],
  { label: string; icon: typeof GraduationCap }
> = {
  education: { label: "Education", icon: GraduationCap },
  experience: { label: "Experience", icon: BriefcaseBusiness },
  training: { label: "Training", icon: BookOpen },
  eligibility: { label: "Eligibility", icon: BadgeCheck },
};

// ── Decision panel (right rail, card 3 — replica) ────────────────────────────

function DecisionPanel({
  canDecide,
  stage,
  email,
  notices,
  regretAlreadySent,
  regretBusy,
  onStartReview,
  onShortlist,
  onReject,
  onFlip,
  onReturn,
  onInterview,
  onSkillsExam,
  onRegret,
}: {
  canDecide: boolean;
  stage: StageKey | null;
  email: string | null;
  notices: NoticeRow[] | null;
  regretAlreadySent: boolean;
  regretBusy: boolean;
  onStartReview: () => void;
  onShortlist: () => void;
  onReject: () => void;
  onFlip: () => void;
  onReturn: () => void;
  onInterview: () => void;
  onSkillsExam: () => void;
  onRegret: () => void;
}) {
  // The clicked notice's stored email record — the SAME record dialog the
  // Applications workspace opens (ONE dialog, two doors).
  const [recordEmailId, setRecordEmailId] = useState<number | null>(null);
  const actionable = canDecide && (stage === "Applied" || stage === "Under Review");
  const revisable = canDecide && stage === "Shortlisted";
  const regrettable = canDecide && stage === "Rejected";
  return (
    <section className={cn(PANEL, "shrink-0 p-4")} aria-label="Decision">
      <div className="flex items-center gap-2">
        <Highlighter className="h-4 w-4 shrink-0 text-stone" aria-hidden />
        <h3 className="text-[16px] font-semibold leading-6 text-ink">Decision</h3>
      </div>

      {(actionable || revisable || regrettable) && (
        <div className="mt-3.5 space-y-2.5">
          {stage === "Applied" && (
            <button type="button" className={cn(ctaBtn, "w-full")} onClick={onStartReview}>
              <ScanSearch className="h-4 w-4" aria-hidden />
              Start Review
            </button>
          )}
          {actionable && (
            <>
              <button type="button" className={cn(ctaBtn, "w-full")} onClick={onShortlist}>
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                Shortlist
              </button>
              <button type="button" className={cn(ghostBtn, "w-full")} onClick={onReject}>
                <Ban className="h-4 w-4 text-stone" aria-hidden />
                Not Shortlisted
              </button>
            </>
          )}
          {revisable && (
            <>
              <p className="text-xs text-stone">Changing the decision notifies the applicant.</p>
              <button type="button" className={cn(ghostBtn, ghostBadModifier, "w-full")} onClick={onFlip}>
                <XCircle className="h-4 w-4 text-[var(--bad)]" aria-hidden />
                Flip to Not Shortlisted
              </button>
              <button type="button" className={cn(ghostBtn, "w-full")} onClick={onReturn}>
                <History className="h-4 w-4 text-stone" aria-hidden />
                Return to Review
              </button>
            </>
          )}
          {regrettable && (
            <button
              type="button"
              className={cn(ghostBtn, ghostBadModifier, "w-full")}
              disabled={regretAlreadySent || regretBusy}
              onClick={onRegret}
            >
              {regretAlreadySent ? "Regret letter sent" : regretBusy ? "Sending…" : "Send Regret Letter"}
            </button>
          )}
          <div className="flex items-start gap-1.5 pt-0.5">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pebble" aria-hidden />
            <p className="text-[12px] leading-relaxed text-stone">
              {email
                ? `Decision updates will be emailed to ${email}.`
                : "No email on record; HR will contact the applicant directly."}
            </p>
          </div>
        </div>
      )}

      {/* Notices ledger — always visible (read for view-only roles) */}
      <div className="mt-3.5 border-t border-divider/60 pt-3">
        <div className="flex items-center justify-between">
          <MicroHeader>Notices</MicroHeader>
          {revisable && (
            <span className="flex gap-1.5">
              <button
                type="button"
                onClick={onInterview}
                className="focus-ring rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--brand-600)] transition-colors hover:bg-fog"
              >
                Interview
              </button>
              <button
                type="button"
                onClick={onSkillsExam}
                className="focus-ring rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--brand-600)] transition-colors hover:bg-fog"
              >
                Skills exam
              </button>
            </span>
          )}
        </div>
        <ScrollableFade className="mt-2 max-h-44 space-y-1">
          {notices === null ? (
            <p className="text-xs text-stone">Loading…</p>
          ) : notices.length === 0 ? (
            <p className="text-xs text-stone">No notices sent yet.</p>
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
                  <span className="block truncate text-ink">{n.label ?? NOTICE_KIND_LABELS[n.type] ?? n.type}</span>
                  <span className="block truncate text-[11px] text-stone" title={n.subject}>
                    {n.subject || "—"}
                  </span>
                </span>
                <span className="flex shrink items-center gap-2 text-stone">
                  <span className="num">{formatDateTime(n.sentAt)}</span>
                  <span className={pillClass(deliveryStatusMeta(n.status).variant)}>
                    {deliveryStatusMeta(n.status).label}
                  </span>
                </span>
              </button>
            ))
          )}
        </ScrollableFade>
      </div>

      {/* The clicked notice's stored email record */}
      {recordEmailId !== null && <NoticeRecordDialog emailId={recordEmailId} onClose={() => setRecordEmailId(null)} />}
    </section>
  );
}

// React Compiler-friendly: memo keeps the shell's background re-renders cheap
// for this self-contained page (mirrors ReviewWorkspace's boundary pass).
const AiScreening = memo(AiScreeningBody);
export default AiScreening;
