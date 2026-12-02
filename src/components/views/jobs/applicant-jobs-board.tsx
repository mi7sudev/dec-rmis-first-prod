"use client";

// ============================================================================
// RMIS — Applicant "Job Opportunities" explorer (the frontpage board, brought
// into the workspace). QA 2026-10: the staff Jobs board is RETIRED — the
// route now renders this frontpage-style explorer for
// EVERYONE: applicants, and anonymous visitors straight from the public
// frontpage's "View All Jobs" (the old staff-style board page and its
// jobs-view.tsx codebase are deleted).
// USER DIRECTIVE 2026-11-19 — FULL FRONTPAGE PARITY: the board wears the
// public landing's exact look (user: "make it the same look as the job
// opportunities page that we have on the frontpage"):
//   TOP   · the MERMS navy gradient band (135deg #0a3a66 → #082d50) carrying
//           the white chromatic display headline + "Every open post at
//           DOST-MIRDC." subline + the gold "N closing this week" deadline
//           pill (verbatim frontpage hero anatomy).
//   LEFT  · single-line [search bar] + [Sort] over a register of Cloud Card
//           job cards (clickable summary · division name · place · salary ·
//           clamped snippet · posted age · chevron quick-view + bookmark).
//   RIGHT · the full posting pane — display title, icon meta rows with full
//           division names, posted age, brand-blue Apply + ghost Save,
//           description, Responsibilities / Qualifications / Compensation.
//           The pane is sticky: it grows to full content height when the
//           screen has room and caps at the live viewport (scrolling
//           internally while pinned) when it doesn't. The board row reserves
//           100dvh + 128px so the pane always has travel room.
//   Mobile swaps panes (list → detail with back).
// Applicant deltas vs the public frontpage (deliberate, minimal):
//   · the gold "Applied" pill on cards and the posting pane (from the
//     session-personalized applications array on each job),
//   · Apply routes to the DEDICATED complete-posting page
//     (#/job-opportunities?job=<id>) instead of opening the apply modal —
//     the whole apply/cancel flow (and its gate) lives there; the pane
//     button still disables once an active application exists (tracking and
//     cancellation stay on the home journey cards, exactly as before),
//   · deep links (#/job-opportunities?job=<id>) preselect that posting — the
//     home quick-view's "Read full description" now deep-links to the
//     DEDICATED complete-posting page (#/job-opportunities?job=<id>, see
//     jobs/job-posting-detail.tsx) instead of this list; only "View All" lands
//     here. The deep link stays for legacy bookmarks.
// Data: GET /api/jobs?limit=200 (30s silent poll + refetch on focus — the
// §13 cadence); saves persist in localStorage (lib/use-saved-jobs); applying
// hands off to the dedicated posting page (no modal on the board itself —
// that page carries the shared useApplyFlow gate: sign-in /
// profile-completeness / MQR).
// The posting pane anatomy (JobDetail + sections) lives in the shared
// jobs/posting-detail.tsx — the posting page (#/job-opportunities?job=<id>)
// renders the same component.
// USER DIRECTIVE 2026-11-30 — MOBILE PARITY + ONE ZERO-STATE VECTOR: the
// board's phone view now wears the landing's mobile reference pass (the
// operator's mock) that it was missing: below sm the floating arcs canvas
// replaces the shell's lower-edge waves (app-shell.tsx retires the waves
// from phones), the mock's hero lockup (CAREERS eyebrow + dash · display
// bold navy title · roomy description) replaces the PageHeader, and the
// zero-postings state wears the illustrated scene card
// (ui/empty-board-scene.tsx) on EVERY viewport — the same vector the
// landing's phone view carries; the wide vector4.png artwork retires from
// the boards (desktop centers the scene at the mock's phone-native width).
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  Bookmark,
  ChevronDown,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui/shell";
import { BriefcaseArt, SearchArt } from "@/components/ui/empty-illustrations";
import { EmptyBoardScene } from "@/components/ui/empty-board-scene";
import { Toolbar, ToolbarSearch } from "@/components/ui/toolbar";
import { ctaBtn } from "@/components/ui/buttons";
import { Alert, AlertAction, AlertContent, AlertDescription, AlertIcon } from "@/components/motion/alert";
import {
  MorphSelect,
  MorphSelectContent,
  MorphSelectItem,
  MorphSelectTrigger,
  MorphSelectValue,
} from "@/components/motion/select-morph";
import { apiFetch, deadlineState, errorMessage, formatCurrency, formatDate, humanize, timeAgo } from "@/lib/client";
import { BLOCKED_SOURCE_MESSAGE } from "@/lib/blocked-source-client";
import { useBlockedSource } from "@/lib/use-blocked-source";
import { BlockedSourceNotice } from "@/components/views/security-enforcement-notice";
import { divisionFullName } from "@/lib/constants";
import { useSavedJobs } from "@/lib/use-saved-jobs";
import { useSilentPoll } from "@/lib/use-silent-poll";
import { navigate, useHashRoute, type JobWire } from "@/lib/router";
import { jobPlace, postedAt } from "@/lib/job-meta";
import { isActiveApplicationStatus } from "@/lib/status";
import { cn } from "@/lib/utils";
import { JobQuickSection } from "@/components/views/jobs/job-openings-card";
import { JobDetail } from "./posting-detail";
// 2026-11-30 (user directive): the chromatic Opportunities/Openings headline
// is BACK — the beui reveal rides this board's phone hero and the shared
// CareersPageHeader (landing parity, as the original Task-28 mounting ran).
import { ChromaticTextReveal } from "@/components/motion/chromatic-text-reveal";

// ── Board vocabulary (shared with the frontpage) ────────────────────────────

const TITLE_SELECTED = "text-metric-blue";

type SortKey = "newest" | "deadline" | "salary";

// Task 69 (user, 2026-11-24) — enterprise-minimal consistency pass: the
// board joins the review queue's grammar — shared PageHeader anatomy
// (eyebrow · tick-bar heading) replaces the navy
// marketing hero, the browse row wears the queue's capsule lens step
// (capsule search with inline clear · "Sort" token · "N of M" scope pill),
// and each register card carries the deadline as a tinted dlg-pill
// (bad/warn/fog — the system status tints), with hover/selection on the
// brand tokens + shadow-e1/e2 steps.
// 2026-11-26 (enterprise-minimal pass) — the final flat grammar: the PageHeader
// title is STATIC ink (chromatic reveal retired), the browse row is the SHARED
// Toolbar primitive (ToolbarSearch lens + rounded-md Sort control), every
// card is the flat hairline treatment (rounded-2xl · border-border · bg-card,
// no shadows, no lift; selected = brand border + accent wash), and the old
// hard-coded blue wells read the system tokens (bg-fog / hover:bg-cloud).
// Task 83 (user, 2026-11-21) — the leading job icon is retired from the
// register cards: they read as clean text rows (title · company · vitals
// · snippet), and the vitals row spans the full card width again.

/** Deadline as a tinted status pill — the queue's pill grammar applied to
 *  postings: bad when the deadline passed, warn while closing (today/≤7d),
 *  a quiet fog pill otherwise (concrete date, or "N days left" / "Open until
 *  filled" verbatim from deadlineState). */
function DeadlinePill({
  deadline,
  state,
}: {
  deadline: string | null;
  state: { label: string; overdue: boolean; closingSoon: boolean };
}) {
  if (state.overdue) {
    return (
      <span className="dlg-pill shrink-0 bg-[var(--bad-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--bad)]">
        Deadline passed
      </span>
    );
  }
  if (state.closingSoon) {
    return (
      <span className="dlg-pill shrink-0 bg-[var(--warn-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--warn)]">
        {state.label}
      </span>
    );
  }
  return (
    <span className="dlg-pill shrink-0 bg-fog px-2 py-0.5 text-[11px] font-medium text-graphite">
      {state.label === "Open" && deadline ? `Closes ${formatDate(deadline)}` : state.label}
    </span>
  );
}

// ── Job card (left register — the frontpage card + Applied pill) ───────────
// MOM 2026-10-20 — quick view slimmed to the job description only (the
// facts grid is gone — the detail pane/posting page carries the complete
// facts). Phones: the card summary is static text and the expansion's
// View Details button routes to the complete posting page (?job=<id>).
// User QA 2026-10-21 (mobile dropdown): the expansion now carries ONLY the
// View Details button — the description/qualifications preview is gone from
// the dropdown (it repeated what the complete posting page shows; the
// complete posting is one tap away).

/** The board's job card — ALSO the Bookmarked-Jobs card on the applicant
 *  home (exported; user directive 2026-10-21: "change it with the same card
 *  we used on the job opportunities page, just don't include its dropdown").
 *  QUICK-VIEW CHEVRON IS MOBILE-ONLY (user directive 2026-10-21): on desktop
 *  the dropdown is redundant — selecting the card drives the full posting
 *  pane right beside the list — so the chevron renders only when the card
 *  is NOT interactive (phones). Omit `onToggle` entirely to hard-hide it
 *  (the home does this). Phones: the card summary is static text and the
 *  expansion's View Details button routes to the complete posting page
 *  (?job=<id>). User QA 2026-10-21 (mobile dropdown): the expansion carries
 *  ONLY the View Details button — no description/qualifications preview. */
export function JobListCard({
  job,
  selected,
  expanded,
  saved,
  applied,
  interactive,
  onSelect,
  onToggle,
  onSave,
  onOpenDetails,
}: {
  job: JobWire;
  selected?: boolean;
  expanded?: boolean;
  saved: boolean;
  applied?: boolean;
  /** Desktop only — phones render the summary as static text; the quick
 *      view's View Details button is the mobile path to the full posting. */
  interactive: boolean;
  onSelect: () => void;
  /** Omit to hard-hide the quick-view chevron (desktop board + home). */
  onToggle?: () => void;
  onSave: () => void;
  onOpenDetails: () => void;
}) {
  const reduced = useReducedMotion();
  const pos = job.position;
  const title = pos?.positionTitle || job.title || "Position Title Unavailable";
  const company = pos?.division ? divisionFullName(pos.division) : "DOST-MIRDC";
  const salary = pos?.salaryAmount ?? null;
  const deadline = job.deadlineDate;
  const dl = deadlineState(deadline);

  // Summary block shared by the desktop select target and its mobile
  // static-text fallback (MOM 2026-10-20: phones don't swap panes from the
  // card anymore, so the summary must not read as a control there).
  // Task 83 — the leading IconChip is retired; the vitals row (salary num
  // + deadline pill) sits at the card's full width again.
  const summary = (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3
          className={cn(
            "min-w-0 text-base font-semibold leading-snug",
            selected ? TITLE_SELECTED : "text-ink"
          )}
        >
          {humanize(title)}
        </h3>
        {applied && <StatusPill status="Applied" variant="info" className="shrink-0" />}
      </div>
      {/* Division/agency de-emphasized to the 13px meta step — it must
          read as an attribution, never as a second title. Task 29 (user
          QA) retired the jobPlace line: it repeated the division name. */}
      <p className="mt-0.5 truncate text-[13px] font-medium text-stone">{company}</p>
      {/* Vitals row — salary (num) + the deadline pill. */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {salary != null && <p className="num text-sm text-stone">{formatCurrency(salary)} per month</p>}
        <DeadlinePill deadline={deadline} state={dl} />
      </div>
      {job.briefDescription && (
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-stone">{job.briefDescription}</p>
      )}
    </>
  );

  // Enterprise card surface (2026-11-26 flat pass): the system card treatment
  // — rounded-2xl hairline card on the tokens, NO shadow, NO lift; hover is a
  // border deepen only, and selection reads as the brand border + the pale
  // accent wash (the frontpage's hard-coded blues retire for --brand-500).
  return (
    <article
      className={cn(
        "rounded-2xl border bg-card transition-colors duration-200",
        selected
          ? "border-[var(--brand-500)] bg-accent-wash"
          : "border-border hover:border-[var(--brand-500)]/35"
      )}
    >
      {/* Select target — title, company, vitals, snippet. Desktop taps it to
          drive the detail pane; phones get plain text. */}
      {interactive ? (
        <button
          type="button"
          onClick={onSelect}
          aria-current={selected ? "true" : undefined}
          aria-label={`View ${humanize(title)}`}
          className="focus-ring block w-full px-4 pt-4 text-left sm:px-5 sm:pt-5"
        >
          {summary}
        </button>
      ) : (
        <div className="block w-full px-4 pt-4 text-left sm:px-5 sm:pt-5">{summary}</div>
      )}

      {/* Bottom register — posted age left, quick-view + bookmark right */}
      <div className="flex items-center justify-between gap-2 px-2.5 pb-2 sm:px-3.5">
        {interactive ? (
          <button
            type="button"
            onClick={onSelect}
            className="focus-ring num rounded-md px-2 py-1.5 text-xs text-stone transition-colors hover:text-ink"
            aria-label={`Open ${humanize(title)}`}
          >
            {timeAgo(postedAt(job))}
          </button>
        ) : (
          <span className="num rounded-md px-2 py-1.5 text-xs text-stone">{timeAgo(postedAt(job))}</span>
        )}
        <div className="flex items-center">
          {/* Quick-view chevron — MOBILE ONLY (user directive 2026-10-21):
              on desktop the description already lives in the pane beside
              the list, so the dropdown is redundant and is not rendered. */}
          {!interactive && onToggle && (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={expanded}
              aria-label={expanded ? `Collapse: ${humanize(title)}` : `Quick view: ${humanize(title)}`}
              className="focus-ring grid h-9 w-9 place-items-center rounded-md text-stone transition-colors hover:bg-cloud hover:text-ink"
            >
              <ChevronDown
                className={cn("h-[18px] w-[18px] transition-transform duration-200", expanded && "rotate-180")}
              />
            </button>
          )}
          <button
            type="button"
            onClick={onSave}
            aria-pressed={saved}
            aria-label={saved ? `Remove ${humanize(title)} from saved` : `Save ${humanize(title)}`}
            className="focus-ring grid h-9 w-9 place-items-center rounded-md text-stone transition-colors hover:bg-cloud hover:text-ink"
          >
            <Bookmark className={cn("h-[18px] w-[18px]", saved && "fill-current text-metric-blue")} />
          </button>
        </div>
      </div>

      {/* Quick view — inline expansion, reachable from MOBILE only (the
          chevron that opens it is hidden on desktop). Frontpage parity
          (user directive 2026-11-19): the expansion carries the
          Qualifications section + the View Details button — the same
          contents the public landing's quick view holds. House ease;
          reduced-motion users get a plain opacity crossfade. */}
      <AnimatePresence initial={false}>
        {expanded && onToggle && (
          <motion.div
            key="quickview"
            initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduced ? { opacity: 1 } : { height: "auto", opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={
              reduced
                ? { duration: 0.15, ease: "linear" }
                : { duration: 0.34, ease: [0.22, 1, 0.36, 1] }
            }
            className="overflow-hidden"
          >
            <div className="border-t border-hairline px-4 pb-6 pt-4 sm:px-5 sm:pt-5">
              {/* Frontpage quick-view contents (user directive 2026-11-19):
                  the Qualifications section, the deadline-passed flag, then
                  the View Details button. */}
              <JobQuickSection title="Qualifications" html={job.otherQualificationsHtml} text={job.otherQualifications} />
              {dl.overdue && (
                <p className="mt-6 flex items-center gap-1.5 text-xs font-medium text-[var(--bad)]">
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> Deadline passed
                </p>
              )}
              {/* Phones: the card summary is static text, so this button is
                  the path from the card to the complete posting page
                  (#/job-opportunities?job=<id>). Desktop hides it —
                  selecting the card drives the pane beside the list. */}
              <button
                type="button"
                onClick={onOpenDetails}
                aria-label={`View details: ${humanize(title)}`}
                className={cn(ctaBtn, "focus-ring mt-6 lg:hidden")}
              >
                View Details <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  );
}

// ── View ────────────────────────────────────────────────────────────────────

/** The board's enterprise PageHeader (eyebrow · tick-bar heading ·
 *  description) — extracted so the applicant home can mount the SAME header
 *  inside the hero's column (user directive 2026-11-24 exact-replica layout:
 *  the CAREERS heading sits beside the announcements rail, above the board
 *  grid), while the board itself skips it there via `hideHeader`.
 *  2026-11-30 (user directive): the title is the CHROMATIC REVEAL again —
 *  the beui ChromaticTextReveal word-swap the 2026-11-26 enterprise-minimal
 *  pass retired is restored ("Job" static in the section ink;
 *  "Opportunities ⇄ Openings" sweep on a 10 s rest; var(--section-ink) is
 *  the exact color .section-heading wears in BOTH themes). Same mounting the
 *  public landing uses, so every Job Opportunities heading cycles in step.
 *  2026-11-30 (mobile parity pass): the dedicated board renders this sm+
 *  only — the phone wears the landing's mock hero below sm. */
export function CareersPageHeader({ className }: { className?: string }) {
  return (
    <PageHeader
      className={className}
      eyebrow="Careers"
      title={
        <ChromaticTextReveal
          prefix="Job"
          words={["Opportunities", "Openings"]}
          foregroundColor="var(--section-ink)"
          pauseDuration={10}
        />
      }
      description="Every open post at DOST-MIRDC. Review each posting, then apply before its deadline."
    />
  );
}

export default function ApplicantJobsBoard({
  hideHeader = false,
}: {
  /** Home-mounted board: the CAREERS header is rendered by the caller inside
   *  the hero's column (exact-replica layout) — skip it here. */
  hideHeader?: boolean;
}) {
  const route = useHashRoute();
  // Deep link (#/job-opportunities?job=<id> — legacy bookmarks/links; the home
  // quick-view's "Read full description" goes to the dedicated
  // #/job-opportunities?job=<id> detail page now) preselects that posting
  // once jobs arrive.
  const deepJobId = route.params.job ? Number(route.params.job) : null;

  const [jobs, setJobs] = useState<JobWire[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Last non-null error — keeps the BEUI alert's exit animation populated with
  // content while the message state has already cleared.
  const [lastError, setLastError] = useState<string | null>(null);
  useEffect(() => {
    if (error !== null) setLastError(error);
  }, [error]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  // Single-line browse filter — the frontpage's [search bar] + [Sort] row.
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");
  const [isDesktop, setIsDesktop] = useState(false);
  const lastJson = useRef("");
  const paneRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const { saved, toggle: toggleSave } = useSavedJobs();

  const load = useCallback(async (silent: boolean) => {
    try {
      const data = await apiFetch<JobWire[]>("/api/jobs?limit=200");
      const json = JSON.stringify(data);
      if (!silent || json !== lastJson.current) {
        lastJson.current = json;
        setJobs(data);
      }
      setError(null);
    } catch (e) {
      if (!silent) setError(errorMessage(e, "Failed to load positions"));
    }
  }, []);

  // Mount fetch + 30 s silent poll + refetch on focus (the ONE shared
  // polling hook, spec §13 cadence).
  useEffect(() => {
    void load(false);
  }, [load]);
  useSilentPoll({ intervalMs: 30_000, load });

  // Breakpoint sync — desktop keeps both panes; mobile swaps list ↔ detail.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const openJobs = useMemo(
    () => (jobs ?? []).filter((j) => !deadlineState(j.deadlineDate).overdue),
    [jobs]
  );

  // Active-application map — the gold "Applied" pill source. The jobs API
  // personalizes `applications` per job for the signed-in applicant.
  const appliedIds = useMemo(() => {
    const set = new Set<number>();
    for (const j of jobs ?? []) {
      if ((j.applications ?? []).some((a) => isActiveApplicationStatus(a.status))) set.add(j.id);
    }
    return set;
  }, [jobs]);

  // Filter + sort over the open corpus — the needle covers every line the
  // register cards actually display: title, position title, item number and
  // division name (Task 24 retired place of assignment). Sort = the
  // frontpage trio (Newest · Deadline · Salary desc).
  const filteredOpenJobs = useMemo(() => {
    let list = openJobs;
    const needle = query.trim().toLowerCase();
    if (needle) {
      list = list.filter((j) =>
        `${j.title} ${j.position?.positionTitle ?? ""} ${j.position?.itemNumber ?? ""} ${
          j.position?.division ? divisionFullName(j.position.division) : ""
        } ${jobPlace(j)}`
          .toLowerCase()
          .includes(needle)
      );
    }
    const deadlineTime = (j: JobWire) =>
      j.deadlineDate ? new Date(j.deadlineDate).getTime() : Number.POSITIVE_INFINITY;
    const sorted = [...list];
    if (sort === "newest") {
      sorted.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    } else if (sort === "deadline") {
      sorted.sort((a, b) => deadlineTime(a) - deadlineTime(b));
    } else {
      sorted.sort((a, b) => (b.position?.salaryAmount ?? -1) - (a.position?.salaryAmount ?? -1));
    }
    return sorted;
  }, [openJobs, query, sort]);

  const selectedJob = useMemo(
    () => openJobs.find((j) => j.id === selectedId) ?? null,
    [openJobs, selectedId]
  );

  // Deep-link preselect: once jobs are in, select the requested posting (no
  //-op when it is already selected). Closed/filtered targets fall through to
  // the desktop auto-select below / the plain register on mobile.
  useEffect(() => {
    if (deepJobId == null || Number.isNaN(deepJobId) || jobs === null) return;
    if (openJobs.some((j) => j.id === deepJobId)) setSelectedId(deepJobId);
  }, [deepJobId, jobs, openJobs]);

  // Desktop opens with the first posting pre-selected (frontpage behavior)
  // and snaps to the top of the FILTERED register whenever the current
  // selection is filtered out (search/sort) or closed by a poll — the
  // posting pane never lags the register.
  useEffect(() => {
    if (
      isDesktop &&
      filteredOpenJobs.length > 0 &&
      !filteredOpenJobs.some((j) => j.id === selectedId)
    ) {
      setSelectedId(filteredOpenJobs[0].id);
    }
  }, [isDesktop, filteredOpenJobs, selectedId]);

  useEffect(() => {
    if (selectedId !== null && !openJobs.some((j) => j.id === selectedId)) {
      setSelectedId(openJobs[0]?.id ?? null);
    }
  }, [openJobs, selectedId]);

  // Reference-board behavior — a freshly picked posting opens from the top,
  // even when the previous posting was scrolled deep into its body.
  useEffect(() => {
    if (paneRef.current) paneRef.current.scrollTop = 0;
  }, [selectedId]);

  // Mobile pane swap scroll — inside the workspace shell the page does NOT
  // scroll on phones (the shell's PullToRefresh container is the scroller),
  // so climbing to the nearest scrollable ancestor beats window.scrollTo.
  const swapScrollTop = useCallback(() => {
    let el = rootRef.current?.parentElement ?? null;
    while (el) {
      const style = window.getComputedStyle(el);
      if (el.scrollHeight > el.clientHeight + 1 && /(auto|scroll|overlay)/.test(style.overflowY)) {
        el.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      el = el.parentElement;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const select = useCallback(
    (id: number) => {
      setSelectedId(id);
      if (!window.matchMedia("(min-width: 1024px)").matches) swapScrollTop();
    },
    [swapScrollTop]
  );

  const saveAndToast = useCallback(
    (job: JobWire) => {
      const wasSaved = saved.includes(job.id);
      toggleSave(job.id);
      if (wasSaved) {
        toast.success("Removed from your saved jobs", {
          description: "You can restore it from this message.",
          duration: 6000,
          action: { label: "Undo", onClick: () => toggleSave(job.id) },
        });
      } else {
        toast.success(`Saved ${humanize(job.position?.positionTitle || job.title)}`);
      }
    },
    [saved, toggleSave]
  );

  const showList = isDesktop || selectedId === null;
  const showDetail = isDesktop || selectedId !== null;
  // Blocked-source pass (2026-11-26): the blocklist gate's refusal renders
  // the full Security Enforcement Notice instead of the small destructive
  // alert (user directive — the warning the login door shows must reach
  // every blocked surface, with the @beui/text-scramble typing cascade).
  const sourceBlocked = useBlockedSource();

  return (
    // The workspace shell owns the page chrome (nav rail, breadcrumb, footer)
    // — this view carries the enterprise board anatomy (Task 69): the shared
    // PageHeader, the toolbar lens row, the card register and the sticky
    // posting pane.
    <div ref={rootRef} className="relative flex min-h-full flex-col">
      {/* MOBILE SKY (frontpage parity, user directive 2026-11-30) — the same
          floating arcs the public landing's phone view floats over the
          workspace gradient; the shell's lower-edge waves retire from phones
          (app-shell.tsx) so both job-opportunities surfaces share ONE mobile
          canvas. Light mode only. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden sm:hidden dark:hidden"
      >
        <div className="absolute -right-24 top-8 size-72 rounded-full bg-[#E4EDFA]/70" />
        <div className="absolute -right-20 top-[36%] size-80 rounded-full bg-[#EAF1FB]/70" />
        <div className="absolute -left-24 top-[54%] size-72 rounded-full bg-[#E4EEFA]/70" />
        <div className="absolute -right-16 bottom-[6%] size-64 rounded-full bg-[#DFEAF8]/60" />
        <div className="absolute -left-14 bottom-[20%] size-48 rounded-full bg-[#E9F1FA]/50" />
      </div>

      {/* Enterprise page header (Task 69) — the review queue's exact PageHeader
          anatomy replaces the navy marketing hero: eyebrow · tick-bar heading
          · description. The count pills and the manual RefreshButton are
          retired (user direction 2026-11-24): the board is live — 30 s silent
          poll + focus refetch — so there is nothing to refresh by hand and
          the tallies read as filler next to a dead button.
          2026-11-30 (user directive): the chromatic Opportunities/Openings
          sweep is BACK on both headers — the phone hero and the sm+
          CareersPageHeader cycle "Job Opportunities ⇄ Job Openings" exactly
          like the frontpage.
          2026-11-30 (mobile parity pass): below sm the header is the landing's
          mock hero instead (CAREERS eyebrow + dash · display bold navy title
          · roomy description) — the frontpage's exact phone lockup; the
          PageHeader mounts from sm up. Both carry `relative` so they paint
          over the arcs canvas. */}
      {hideHeader ? null : (
        <>
          <div className="relative sm:hidden">
            <p className="flex items-center gap-3 text-[13px] font-semibold uppercase tracking-[0.24em] text-[#5C6E90] dark:text-[#9DB0CC]">
              Careers
              <span aria-hidden className="h-[3px] w-10 rounded-full bg-[#2E62E9]" />
            </p>
            {/* The landing's exact chromatic phone lockup (2026-11-30 user
                directive — the sweep covers "Opportunities/Openings" here
                too). --chromatic-fg mirrors the h1's navy/dark ink. */}
            <h1 className="mt-3 [--chromatic-fg:#17244B] text-[36px] font-bold leading-[1.06] tracking-[-0.02em] text-[#17244B] dark:text-[#E6ECF6] dark:[--chromatic-fg:#E6ECF6]">
              <ChromaticTextReveal
                prefix="Job"
                words={["Opportunities", "Openings"]}
                foregroundColor="var(--chromatic-fg)"
                pauseDuration={10}
              />
            </h1>
            <p className="mt-3 max-w-[42ch] text-[16.5px] leading-[1.5] text-[#5C6E90] dark:text-[#9DB0CC]">
              Every open post at DOST-MIRDC. Review each posting, then apply
              before its deadline.
            </p>
          </div>
          <CareersPageHeader className="relative hidden sm:block" />
        </>
      )}

      {sourceBlocked || error === BLOCKED_SOURCE_MESSAGE ? (
        // Blocked source — the Security Enforcement Notice replaces the bare
        // "Access denied for this source." alert (user directive 2026-11-26).
        <BlockedSourceNotice className="relative mt-6" />
      ) : (
        <Alert variant="destructive" open={error !== null} className="relative mt-6">
          <AlertIcon />
          <AlertContent>
            <AlertDescription>{error ?? lastError}</AlertDescription>
            {error !== null && (
              <AlertAction>
                <button
                  onClick={() => void load(false)}
                  className="inline-flex min-h-[44px] items-center text-sm font-medium text-metric-blue underline underline-offset-2"
                >
                  Try again
                </button>
              </AlertAction>
            )}
          </AlertContent>
        </Alert>
      )}
      {error !== null ? null : jobs === null ? (
        <div className="relative mt-6 space-y-3.5" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skel h-32" />
          ))}
        </div>
      ) : openJobs.length === 0 ? (
        // Task 41 — the walkthrough's board step targets this wrapper too:
        // an empty board still spotlights (the tour carries a sample posting
        // card so the step teaches even with zero postings).
        // User directive 2026-11-30 — the zero-postings state wears the
        // illustrated scene card (ui/empty-board-scene.tsx — the exact-replica
        // vector pass: one viewBox SVG, whole cast scales together) on EVERY
        // viewport: the same replica the landing carries, phone-native width
        // on phones and scaled up (560/680px) from sm up — nothing drifts.
        <div
          className="relative mx-auto mt-6 w-full max-w-sm sm:max-w-[560px] lg:max-w-[680px]"
          data-tour="jobs-board"
        >
          <EmptyBoardScene />
        </div>
      ) : (
        // Frontpage two-pane board — the posting pane sizes to its own
        // content, capped at the LIVE viewport height; the register is a
        // plain block that scrolls with the page. The grid row reserves
        // 100dvh + 128px so the sticky pane keeps travel room even when the
        // register is shorter than the posting (see the frontpage notes).
        // Task 69 — explicit `grid-cols-1` (minmax(0,1fr)) for the single
        // mobile column: the auto-sized column let the line-clamped snippet's
        // max-content stretch the register ~60px past the phone viewport.
        <div
          className={cn(
            "relative grid grid-cols-1 gap-8 lg:min-h-[calc(100dvh+128px)] lg:grid-cols-[minmax(340px,464px)_minmax(0,1fr)] lg:gap-10",
            // Home mount (header lives in the hero's column): the reference
            // gap between the rail's bottom edge and the search register is
            // a single tight step, not the full headerless-board rhythm.
            hideHeader ? "mt-3" : "mt-6 sm:mt-8"
          )}
        >
          {/* Left · the register — Task 41: the walkthrough's board step
              spotlights THIS (well-sized on every viewport), or the
              empty-state card when no postings exist; the engine picks the
              visible one. */}
          {showList && (
            <div aria-label="Job opportunities list" data-tour="jobs-board" className="scroll-thin">
              {/* Shared toolbar row (2026-11-26 enterprise-minimal pass) — the
                  ONE lens grammar: ToolbarSearch (40px 8px-radius input with
                  leading glyph + inline clear), the Sort control and the
                  "N of M" scope readout while a search is active. Query
                  state is the view's own, exactly as before. */}
              <Toolbar ariaLabel="Job opportunities filters">
                <ToolbarSearch
                  value={query}
                  onChange={setQuery}
                  label="Search positions"
                  placeholder="Search position, item no., or division…"
                  widthClassName="flex-1 sm:max-w-sm"
                />
                <MorphSelect
                  className="w-fit min-w-[150px] shrink-0"
                  value={sort}
                  onValueChange={(v) => setSort(v as SortKey)}
                >
                  <MorphSelectTrigger className="min-h-[40px] rounded-md!">
                    <span className="flex min-w-0 items-center gap-2">
                      <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-ash" aria-hidden />
                      <span className="min-w-0 truncate text-meta">
                        <span className="text-ash">Sort</span>
                        <span className="mx-1.5 opacity-40" aria-hidden>·</span>
                        <MorphSelectValue />
                      </span>
                    </span>
                  </MorphSelectTrigger>
                  <MorphSelectContent>
                    <MorphSelectItem value="newest">Newest</MorphSelectItem>
                    <MorphSelectItem value="deadline">Deadline</MorphSelectItem>
                    <MorphSelectItem value="salary">Salary desc</MorphSelectItem>
                  </MorphSelectContent>
                </MorphSelect>
                {query.trim() !== "" && (
                  <StatusPill
                    status={`${filteredOpenJobs.length} of ${openJobs.length}`}
                    variant="neutral"
                    className="num"
                  />
                )}
              </Toolbar>

              {filteredOpenJobs.length === 0 ? (
                <div className="mt-3.5 rounded-2xl bg-fog text-ash">
                  <EmptyState
                    art={<SearchArt />}
                    title="No positions match your search"
                    description="Try a different term or clear the search to see every opening."
                    action={
                      <button
                        onClick={() => setQuery("")}
                        className="dlg-ghost min-h-[44px] px-6 text-sm"
                      >
                        Clear search
                      </button>
                    }
                  />
                </div>
              ) : (
                <div className="mt-3.5 space-y-3.5">
                  {filteredOpenJobs.map((job) => (
                    <JobListCard
                      key={job.id}
                      job={job}
                      selected={selectedId === job.id}
                      expanded={expandedId === job.id}
                      saved={saved.includes(job.id)}
                      applied={appliedIds.has(job.id)}
                      interactive={isDesktop}
                      onSelect={() => select(job.id)}
                      onToggle={() => setExpandedId(expandedId === job.id ? null : job.id)}
                      onSave={() => saveAndToast(job)}
                      onOpenDetails={() => navigate("job-opportunities", { job: String(job.id) })}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Right · the posting — ONE sticky, viewport-capped scroller. The
              workspace shell has no sticky header above the content column
              on desktop, so the pin offset is the grid's own breathing room. */}
          {showDetail && (
            <div
              ref={paneRef}
              className="scroll-thin lg:sticky lg:top-6 lg:self-start lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:pr-2"
            >
              {selectedJob ? (
                <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
                  <JobDetail
                    job={selectedJob}
                    saved={saved.includes(selectedJob.id)}
                    applied={appliedIds.has(selectedJob.id)}
                    onApply={() => navigate("job-opportunities", { job: String(selectedJob.id) })}
                    onSave={() => saveAndToast(selectedJob)}
                    onBack={() => setSelectedId(null)}
                  />
                </div>
              ) : (
                <div className="rounded-2xl bg-fog text-ash">
                  <EmptyState
                    art={<BriefcaseArt />}
                    title="Select a position"
                    description="Choose a role from the list to read the full posting."
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

    </div>
  );
}
