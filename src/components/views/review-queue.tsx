"use client";

// ============================================================================
// RMIS — Evaluator review queue (spec §7.8). List (default) and Kanban modes
// over /api/evaluator/queue. 15 s silent poll + focus refresh + manual refresh.
// 2026-11-25 (user): the page is RENAMED "Applications" (title, error copy,
// search a11y label) — the view id stays review-queue, so routes, PARENT_VIEW
// and the rail config survive untouched.
// Stage tabs (list), bulk regret letters with confirm. (User direction
// 2026-10: the "Qualified only" lens was removed — the queue always shows
// every application.) Card / row review actions open the ReviewWorkspace in a
// Dialog. List rows carry an always-visible labeled Review button in the
// primary blue capsule (user direction — no hover-reveal arrow; blue fill for
// UI consistency with the stage tabs). Bevel pass: shared page-header anatomy
// + cloud stat cards, capsule segmented toggles, the exact beui template
// table block (Task 17), quiet round row actions. 4-column kanban keeps the
// shared reference-board
// primitives (dot+label+count columns, pastel avatars, match badge, credential
// tags). Handlers byte-identical.
// Task 11 (user direction): the cross-job "Send interview invitations" bulk
// send was REMOVED from this queue — it emailed every shortlisted applicant
// across ALL postings at once. The send now lives per job listing on the
// Jobs table (recruitment) and the Job workspace Pipeline tab, where the
// cohort is naturally scoped to that one posting.
// Open-profile removal (user direction 2026-10): the "Open profile" quick
// action left BOTH surfaces — the kanban cards' hover icon and the list
// action cell. The ReviewWorkspace already carries the candidate's full
// dossier; a second door onto the profile page was visual noise on the
// cards and a dead extra click in the table.
// Position filter (user direction 2026-11-21; enterprise-minimal refinement
// 2026-11-24): evaluators evaluate BY the posting an applicant applied to.
// 2026-11-25c (user): the position lens LEFT the toolbar — the list table's
// "Position" column header IS the position filter now, the same reui
// c-select-26 header-dropdown grammar as the Status header (the toolbar
// dropdown's per-posting counts ride the dropdown options). Like the stage
// lens it scopes the LIST (rows, regret cohort); kanban keeps its lanes
// scoped by the shared search capsule.
// Status filter (user direction 2026-11-24b): the per-stage chips LEFT the
// toolbar — the list table's "Status" column header IS the stage filter now,
// rendered as the reui c-select-26 pattern (Base UI Select over an `items`
// array, render-function SelectValue, dot-led options; the dots are the RMIS
// StageDot vocabulary — the kanban QA ruling: bare color-only dots read as
// ambiguous). Selecting a stage filters the list rows exactly as the chips
// did (list mode only — kanban keeps its lanes); "All Status" resets it, and
// the toolbar's Clear chip still clears it with the other lenses.
// Search (user direction 2026-11-24, replaces the global header search —
// that trigger and its CommandMenu codebase are retired): a quiet capsule
// input on the SAME 40px toolbar step scopes BOTH modes at once, over the
// candidate's name, email and the applied position. It filters BEFORE the
// header lenses (search → position → stage), so the header selects,
// kanban columns, list rows, scope pill and bulk-regret cohort all speak
// the one filtered scope. The input carries its own inline clear (X); the
// toolbar's Clear chip resets every lens at once.
// Batch select (2026-11-25 user direction): the list table's checkbox column
// + a batch action. 2026-11-25c (user) — the batch action is a CHOICE, not
// "advance to next phase": while rows are checked, three decision buttons
// appear NEXT TO THE SEARCH BAR — Under Review (brand blue), Shortlisted
// (the --ok green its pill wears), Rejected (the --bad red) — the buttons.ts
// doctrine "decision buttons wear the EXACT color of the pipeline status they
// produce". Each opens ONE guarded confirm that speaks the per-row plan (the
// transition law decides who moves and who skips); every moved row fans out
// the §9.3 notification doctrine server-side.
// ============================================================================
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/lib/toast";
import {
  ArrowUpRight, LayoutGrid, List, MailX, X,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ErrorCard, NoteBanner, PageHeader, PriorRejectionPill, RefreshButton, SegmentedControl,
  SkeletonKanban, StatusPill, VerdictPill, dialogScroll,
} from "@/components/ui/shell";
// Task 29 (user) — the list mode joins the Users-page anatomy through the
// shared DataLedger kit (capped-height grid). Task 35 (user): the left stat
// rail is gone — the list table spans the page's full width.
import { DataLedger } from "@/components/ui/data-ledger";
import type { DataGridFeatures } from "@/components/reui/data-grid/data-grid";
// Batch select (2026-11-25 user direction) — the grid's own selection cells:
// they subscribe to the row-selection atom (a hand-rolled checkbox would
// cache its read under React Compiler and go dead) and keep their click off
// the row's onRowClick plumbing.
import {
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from "@/components/reui/data-grid/data-grid-table";
import type { ColumnDef, RowSelectionState } from "@tanstack/react-table";
import { ctaBtn, ctaOkBtn, ctaBadBtn, ghostBadModifier, ghostBadBtn, ghostOkModifier, rowCtaBtn } from "@/components/ui/buttons";
// The shared toolbar anatomy (enterprise-minimal): the lens row renders as
// Toolbar › ToolbarSearch + ToolbarChip — ONE 40px control step at the 8px
// control radius; capsules stay reserved for status pills.
import { Toolbar, ToolbarChip, ToolbarSearch } from "@/components/ui/toolbar";
import {
  KanbanAvatar, KanbanCardBody, KANBAN_CARD, PipelineBoard, StageDot,
} from "@/components/ui/kanban";
import { apiFetch, appliedAgo, errorMessage, formatDate, fullName, humanize } from "@/lib/client";
import { PIPELINE_STAGES, STAGE_TRANSITIONS, stageForStatus, DECISION_TARGET_STAGES, type StageKey } from "@/lib/status";
// Batch decision remarks (2026-11-27a) — the same field the single-decision
// DecisionDialog renders (review-workspace), so the batch confirm speaks the
// identical grammar: "Remarks (optional) — recorded as the decision reason".
import { Textarea } from "@/components/forms/textarea";
import { bucketByStage, fetchQueue, type QueueRow } from "@/lib/pipeline-board";
import { divisionFullName } from "@/lib/constants";
import { canUse } from "@/lib/capabilities";
import { useSession } from "@/components/session-provider";
import { DivisionScopeBanner } from "@/components/views/division-scope-banner";
import { useSilentPoll } from "@/lib/use-silent-poll";
import { cn } from "@/lib/utils";
import { ReviewWorkspace } from "@/components/views/review-workspace";
// Status header filter — the reui c-select-26 pattern (user direction
// 2026-11-24b). The vendored ui/select is the Base UI wrapper the data-grid
// already mounts; it serves the template's whole API surface (`items` on
// Root, render-function SelectValue, object item values,
// alignItemWithTrigger on the popup).
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
// ── Wire shapes ─────────────────────────────────────────────────────────────

// QueueRow (the /api/evaluator/queue wire) lives in lib/pipeline-board.ts —
// the ONE client seam for every staff board (Task 81-b).

// Wire shape of POST /api/evaluator/applications/regrets — mirrors the
// server's createNoticeBatch bucket keys 1:1 (regrets route), including the
// two skip buckets the old type dropped on the floor: `skipped` (no address
// on file) and `final` (terminal stage — irreversible, audit 2026-10-22).
type RegretSummary = {
  total: number;
  sent: number;
  skipped: number;
  alreadySent: number;
  shortlisted: number;
  final: number;
  failed: number;
  notFound: number;
};

// Wire shape of POST /api/evaluator/applications/bulk-status — the batch
// decision summary (2026-11-25c: an explicit TARGET stage per batch, not a
// one-phase advance). Buckets mirror the server's skip vocabulary 1:1 (the
// confirm dialog promises the plan; this reports what actually happened):
// `skipped` counts every application the transition law does not allow into
// the target (already decided, already in that stage, terminal rejected).
type BulkStatusSummary = {
  total: number;
  moved: number;
  skipped: number;
  conflict: number;
  notFound: number;
  failed: number;
};

/** The selection bar's destination choices — DERIVED from the transition
 *  law (DECISION_TARGET_STAGES: the decision stages, i.e. every stage except
 *  the entry stage), so the bar can never drift from the law table (review
 *  fix 2026-11-28 — was a hand-restated literal list). Each choice button
 *  wears the color of the status it produces (buttons.ts doctrine). */
const BATCH_TARGETS = DECISION_TARGET_STAGES;
type BatchTarget = (typeof BATCH_TARGETS)[number];

// (The quiet lens-reset chip is the shared ToolbarChip primitive now — the
// hand-rolled rounded-full capsule class retired with the toolbar refactor.)

// ── Component ─────────────────────────────────────────────────────────────────

/** The queue's kanban card — div with button semantics (a real <button> here
    would invite nesting interactive content and break HTML validity); Enter
    AND Space handled for keyboard parity. Opens the review workspace. The
    PipelineBoard wraps it in the drag machinery; this stays the click target. */
function QueueCard({ row, onOpen }: { row: QueueRow; onOpen: () => void }) {
  const position = row.job.position?.positionTitle || row.job.title;
  const name = fullName(row.applicant);
  return (
    <div
      role="button"
      tabIndex={0}
      // Card shell (KANBAN_CARD) carries the 12px card-step radius and the
      // modal's hover lift (whisper rise + e2 shadow) — the dossier's own
      // credential-card hover language, applied to the queue card.
      className={KANBAN_CARD + " focus-ring cursor-pointer p-3.5 text-left"}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      aria-label={`Review application from ${name}`}
    >
      <KanbanCardBody
        name={name}
        avatarSrc={row.applicant.avatarUrl}
        position={humanize(position)}
        appliedLabel={`Applied ${appliedAgo(row.dateApplied)}`}
        match={{ metCount: row.match?.metCount ?? 0, requiredCount: row.match?.requiredCount ?? 0 }}
        tags={[...(row.tags ?? [])]}
        statusFlag={
          row.priorRejections?.count && row.priorRejections.count > 0 ? (
            // User QA / Task 56 — the prior-rejection badge is a STATUS now:
            // it renders on its own line immediately BEFORE the match
            // percentage. Gating the slot on an actual count keeps healthy
            // cards' badge on the name row's right edge (long names
            // ellipsize instead of stretching every card).
            <PriorRejectionPill count={row.priorRejections.count} />
          ) : undefined
        }
      />
    </div>
  );
}

// ── Status header filter (reui c-select-26) ─────────────────────────────────

/** The list table's "Status" column header IS the stage filter (user
    direction 2026-11-24b — the per-stage chips left the toolbar). The reui
    c-select-26 template, RMIS-dressed: Base UI Select driven by an `items`
    array of { value, label, stage } objects (object item values resolve the
    trigger label automatically), a render-function SelectValue, and a
    dot-led option list — the dots are the RMIS StageDot vocabulary, the same
    shape-coded dots the kanban lane headers wear (bare color-only dots read
    as ambiguous, kanban QA ruling). "All Status" (no dot) is the resting
    value; picking a stage filters the list rows exactly as the chips did. */
type StatusFilterValue = "All" | StageKey;

const STATUS_FILTER_OPTIONS: { value: StatusFilterValue; label: string; stage: StatusFilterValue }[] = [
  { value: "All", label: "All Status", stage: "All" },
  ...PIPELINE_STAGES.map((s) => ({ value: s as StatusFilterValue, label: s, stage: s as StatusFilterValue })),
];

function StatusHeaderSelect({
  value,
  onChange,
}: {
  value: StatusFilterValue;
  onChange: (next: StatusFilterValue) => void;
}) {
  const selected =
    STATUS_FILTER_OPTIONS.find((o) => o.value === value) ?? STATUS_FILTER_OPTIONS[0];
  return (
    <Select
      items={STATUS_FILTER_OPTIONS}
      value={selected}
      onValueChange={(item) => {
        const next = (item as { value: StatusFilterValue } | null)?.value ?? "All";
        onChange(next);
      }}
    >
      {/* The header cell IS the control. The trigger hugs its label (w-fit,
          user QA 2026-11-24 — a full-width trigger threw the chevron into the
          cell's far corner, detached from the "All Status" text). stopPropagation
          guards against any grid header/row click plumbing; the popup portals
          to the body, clearing the sticky header + scroll container entirely. */}
      <SelectTrigger
        size="sm"
        aria-label="Filter applications by status"
        onClick={(e) => e.stopPropagation()}
        className="w-fit rounded-lg border-border/70 bg-background font-medium text-foreground"
      >
        <SelectValue>
          {(item: { label: string; stage: StatusFilterValue }) => (
            <span className="flex min-w-0 items-center gap-2">
              {item.stage !== "All" && <StageDot stage={item.stage} className="shrink-0" />}
              <span className="truncate">{item.label}</span>
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="min-w-[180px]">
        <SelectGroup>
          {STATUS_FILTER_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option}>
              <span className="flex items-center gap-2">
                {option.stage !== "All" && <StageDot stage={option.stage} className="shrink-0" />}
                <span>{option.label}</span>
              </span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

// ── Position header filter (reui c-select-26, 2026-11-25c user direction) ───

/** The list table's "Position" column header IS the position filter — the
    exact grammar the Status header dropdown established (the toolbar's
    capsule select retired): Base UI Select over an `items` array of object
    values, a render-function SelectValue, and the toolbar dropdown's
    right-aligned tabular per-posting counts riding the options. "All
    Positions" is the resting value; the trigger caps at the header cell's
    width so long civil-service titles ellipsize instead of stretching the
    column (the popup widens past the cell to read them in full). */
type PositionFilterOption = { value: string; label: string; count?: number };

const ALL_POSITIONS_OPTION: PositionFilterOption = { value: "all", label: "All Positions" };

function PositionHeaderSelect({
  options,
  value,
  onChange,
}: {
  options: { id: number; label: string; count: number }[];
  value: string;
  onChange: (next: string) => void;
}) {
  // One memoized items array — the selected object must live IN it (Base UI
  // resolves the trigger label off the value's identity, the same contract
  // StatusHeaderSelect honors via its module-level option table).
  const items = useMemo<PositionFilterOption[]>(
    () => [ALL_POSITIONS_OPTION, ...options.map((o) => ({ value: String(o.id), label: o.label, count: o.count }))],
    [options]
  );
  const selected = items.find((o) => o.value === value) ?? ALL_POSITIONS_OPTION;
  return (
    <Select
      items={items}
      value={selected}
      onValueChange={(item) => {
        onChange((item as PositionFilterOption | null)?.value ?? "all");
      }}
    >
      {/* The header cell IS the control — stopPropagation guards the grid's
          header click plumbing; the popup portals to the body, clearing the
          sticky header + scroll container entirely. */}
      <SelectTrigger
        size="sm"
        aria-label="Filter applications by position"
        onClick={(e) => e.stopPropagation()}
        className="max-w-full rounded-lg border-border/70 bg-background font-medium text-foreground"
      >
        <SelectValue>
          {(item: PositionFilterOption) => (
            // Ellipsis comes from the shared trigger's value-slot rules; the
            // title keeps the full civil-service title reachable while the
            // popup lists every option untruncated.
            <span className="min-w-0 truncate" title={item.label}>{item.label}</span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="min-w-[280px] max-w-[360px]">
        <SelectGroup>
          {items.map((option) => (
            <SelectItem key={option.value} value={option}>
              {option.count === undefined ? (
                <span>{option.label}</span>
              ) : (
                <span className="flex min-w-0 flex-1 items-baseline justify-between gap-6">
                  <span className="min-w-0">{option.label}</span>
                  <span className="num shrink-0 text-xs text-ash">{option.count}</span>
                </span>
              )}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export default function ReviewQueue() {
  // QA 2026-02: administrators can assist with review activities — the scope
  // note below makes that access explicit to avoid evaluator overlap.
  const { user } = useSession();
  const isAdmin = user?.role === "ADMIN";
  // 2026-11-25 officers pass — view-only roles (no review.decide) read the
  // queue: the kanban drag board and every mutation affordance hide, and the
  // row CTA reads "View". The server 403s each of these routes regardless.
  const canDecide = canUse(user?.capabilities, "review.decide");
  const [queue, setQueue] = useState<QueueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Task 30 — c-spinner-3: fetch-in-flight flag for the ledger's Spinner badge.
  const [syncing, setSyncing] = useState(false);
  // QA 2026-02 (user direction): List is the default working surface — the
  // kanban board stays available as the secondary spatial overview.
  const [mode, setMode] = useState<"kanban" | "list">("list");
  // Officers never drag — the kanban option is hidden and the board never
  // renders (drag = PATCH, which their capability set forbids).
  const effectiveMode: "kanban" | "list" = canDecide ? mode : "list";
  const [listStage, setListStage] = useState<"All" | StageKey>("All");
  // Position lens (user direction 2026-11-21; 2026-11-25c — the LIST table's
  // Position header dropdown owns it now) — keyed by jobId; "all" = every
  // posting. List-mode lens: list rows and the regret cohort scope to it;
  // kanban keeps its lanes scoped by the shared search capsule.
  const [positionFilter, setPositionFilter] = useState<string>("all");
  // Search lens (2026-11-24) — raw input + the debounced value the filters
  // actually read (the recruitment table's exact 350 ms pattern). Applies to
  // BOTH modes via the shared toolbar below.
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [regretOpen, setRegretOpen] = useState(false);
  const [regretBusy, setRegretBusy] = useState(false);
  // Batch select (2026-11-25 user direction) — the list table's checkbox
  // column + the batch decision action. TanStack rowSelection keyed by row id
  // (getRowId = the application id); the kanban board is untouched (the
  // column exists only in the list mode's column set).
  // 2026-11-25c (user): the batch action is a CHOICE — `bulkTarget` holds the
  // destination stage the confirm dialog is open for (null = closed).
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [bulkTarget, setBulkTarget] = useState<BatchTarget | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  // 2026-11-27a (state-machines honest-completeness pass) — the batch's
  // decision reason. The single decision dialog has always offered remarks
  // ("included as the reason", persisted by the PATCH); the batch rail used
  // to move rows WITHOUT one, so a batch rejection landed reason-less beside
  // reason-carrying single ones — backtracking the applicant revealed no
  // "why". The armed confirm now carries the same optional field, cleared
  // when the dialog closes or the batch settles so the next batch starts
  // clean (mirrors how the selection itself clears).
  const [bulkReason, setBulkReason] = useState("");

  // Perf pass (2026-11-26, user-reported lag) — the silent load is QUIET:
  //   · the "Syncing" badge only shows when the fetch is still in flight
  //     after 400ms (a healthy tick resolves in tens of ms — the badge stays
  //     honest on slow networks without blinking on every tick);
  //   · when the wire data is IDENTICAL to what is already on screen the
  //     state update is skipped, so an idle tick renders NOTHING instead of
  //     re-rendering the whole board twice (badge on → badge off) every 15s.
  // Manual refreshes (silent=false) keep the immediate badge + error surface.
  const lastQueueJsonRef = useRef<string | null>(null);
  const load = useCallback(async (silent = false) => {
    if (!silent) setError(null);
    let badgeTimer: number | undefined;
    if (silent) {
      badgeTimer = window.setTimeout(() => setSyncing(true), 400);
    } else {
      setSyncing(true);
    }
    try {
      const q = await fetchQueue();
      const json = JSON.stringify(q);
      if (json !== lastQueueJsonRef.current) {
        lastQueueJsonRef.current = json;
        setQueue(q);
        if (!silent) setError(null);
      }
    } catch (e) {
      if (!silent) setError(errorMessage(e, "Failed to load applications"));
    } finally {
      if (badgeTimer !== undefined) window.clearTimeout(badgeTimer);
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // 15 s silent poll + refetch-on-focus (spec §13) — the ONE shared polling
  // hook. The queue keeps the fast 15 s cadence: evaluators act on it live.
  // Perf pass (2026-11-26): the poll PAUSES while the review modal is open —
  // the board behind a covering dialog cannot be read, and every background
  // tick used to re-render the whole page (modal included) mid-review. The
  // modal's close handler fires one immediate silent refresh, so the queue
  // is current the moment the dialog is gone; the cadence resumes right after.
  useSilentPoll({ intervalMs: 15_000, load, enabled: selectedId === null });

  // Stable identities for the review modal (2026-11-26): ReviewWorkspace is
  // memoized — closing and post-decision refresh are the SAME callbacks
  // across renders so background queue churn cannot re-render the dossier.
  // Closing also refreshes the queue: anything that changed while the
  // evaluator was inside the modal lands immediately, not on the next tick.
  const closeReview = useCallback(() => {
    setSelectedId(null);
    void load(true);
  }, [load]);
  const refreshQueue = useCallback(() => void load(true), [load]);

  // Debounced search (350 ms) — mirrors the recruitment table's pattern.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim().toLowerCase()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const applications = useMemo(() => queue ?? [], [queue]);

  // Position dropdown options — the postings actually present in the queue,
  // each with its live application count, sorted by title for a stable order.
  // Labels match the Position column exactly (positionTitle → title, humanized).
  const positionOptions = useMemo(() => {
    const map = new Map<number, { label: string; count: number }>();
    for (const r of applications) {
      const label = humanize(r.job.position?.positionTitle || r.job.title);
      const cur = map.get(r.jobId);
      if (cur) cur.count += 1;
      else map.set(r.jobId, { label, count: 1 });
    }
    return [...map.entries()]
      .map(([id, v]) => ({ id, ...v }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [applications]);

  // The search lens — the ONLY both-modes lens. Haystack: candidate name,
  // email, and the applied position (both the civil-service positionTitle and
  // the posting title, humanized exactly as the rows render them).
  const searchFiltered = useMemo(() => {
    if (!debouncedSearch) return applications;
    return applications.filter((r) => {
      const hay = [
        fullName(r.applicant),
        r.applicant.emailAddress,
        humanize(r.job.position?.positionTitle || r.job.title),
        r.job.title,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(debouncedSearch);
    });
  }, [applications, debouncedSearch]);

  // The position lens — a LIST-mode lens now (the Position header dropdown
  // owns it), applied AFTER the search, BEFORE the stage lens
  // (search → position → stage).
  const positionFiltered = useMemo(
    () =>
      positionFilter === "all"
        ? searchFiltered
        : searchFiltered.filter((r) => String(r.jobId) === positionFilter),
    [searchFiltered, positionFilter]
  );

  // True when ANY lens narrows the queue — gates the scope pill and the
  // toolbar's Clear chip (which resets every lens at once, including the
  // two header-dropdown lenses that live in the table now).
  const lensActive = positionFilter !== "all" || debouncedSearch !== "" || listStage !== "All";

  const listRows = useMemo(
    () =>
      listStage === "All"
        ? positionFiltered
        : positionFiltered.filter((r) => stageForStatus(r.status) === listStage),
    [positionFiltered, listStage]
  );

  // ── Batch select (2026-11-25 user direction) ────────────────────────────
  // The selected rows the batch acts on are the VISIBLE selected rows — the
  // selection is scoped to what the lenses show (header checkbox = the rows
  // in view). Ids filtered out of sight keep their check (Excel-like) but
  // never count toward the plan or the action.
  const selectedRows = useMemo(
    () => listRows.filter((r) => rowSelection[String(r.id)]),
    [listRows, rowSelection]
  );

  // The decision plan (2026-11-25c): per TARGET, how many of the selected
  // rows the transition law allows INTO that stage — the client mirror of
  // decideStatusTransition's ok case (fromStage ≠ target and the
  // STAGE_TRANSITIONS table lists it). Each choice button disables when its
  // count is zero; the server re-validates every row regardless.
  const targetPlan = useMemo(() => {
    const counts: Record<BatchTarget, number> = { "Under Review": 0, "Shortlisted": 0, "Rejected": 0 };
    for (const r of selectedRows) {
      const stage = stageForStatus(r.status);
      for (const t of BATCH_TARGETS) {
        if (stage !== t && STAGE_TRANSITIONS[stage].includes(t)) counts[t] += 1;
      }
    }
    return counts;
  }, [selectedRows]);

  // Task 29 (user) — the list mode joins the Users-page anatomy (shared
  // DataLedger): one column set at every width (the grid's scroll area
  // contains phone overflow), rows clickable into the review workspace, and
  // contents preserved 1:1 from the beui mount. No column sorting — the
  // queue has no sort order of its own today (zero behavior change).
  const statusCell = (row: QueueRow) => (
    <div className="flex flex-col items-start gap-1">
      <StatusPill status={row.status} />
      {/* User QA — the prior-rejection flag lives with the status (stacked
          under the stage pill); PriorRejectionPill compacts to "Rejected ×N". */}
      <PriorRejectionPill count={row.priorRejections?.count} />
    </div>
  );
  // Batch select (2026-11-25 user direction) — the checkbox column HR asked
  // for: header select-all over the rows in view, per-row select, the bevel
  // checkbox the grid's own cells carry. Decision-gated (2026-11-25 officers
  // pass): view-only roles can't act on a selection, so they never see the
  // column at all — and the bulk-status route 403s them regardless.
  const selectColumn: ColumnDef<DataGridFeatures, QueueRow> = {
    id: "select",
    header: () => <DataGridTableRowSelectAll />,
    cell: ({ row }) => <DataGridTableRowSelect row={row} />,
    size: 44,
    enableSorting: false,
    enableHiding: false,
    meta: { skeleton: <Skeleton className="h-4.5 w-4.5 rounded-[6px]" /> },
  };
  // The column set is MEMOIZED (2026-11-25c): the 15 s silent poll
  // re-renders the grid with fresh data every tick, and rebuilding the
  // column defs per render (new header closures + new column instances for
  // tanstack) slams the header dropdown popups SHUT while a lens is open —
  // verified in the browser (open popup → poll tick → closed). Stable defs
  // keep the Position/Status header dropdowns open across background
  // refreshes; the deps are exactly what the header closures capture
  // (canDecide gates the select column; setters are identity-stable).
  const queueColumns: ColumnDef<DataGridFeatures, QueueRow>[] = useMemo(() => [
    ...(canDecide ? [selectColumn] : []),
    {
      accessorFn: (row) => fullName(row.applicant),
      id: "applicant",
      header: "Candidate",
      cell: ({ row }) => {
        const r = row.original;
        const name = fullName(r.applicant);
        return (
          <div className="flex items-center gap-3">
            <KanbanAvatar name={name} size={32} src={r.applicant.avatarUrl} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{name}</p>
              <p className="truncate text-xs text-stone">{r.applicant.emailAddress || "No email on record"}</p>
            </div>
          </div>
        );
      },
      size: 204,
      enableSorting: false,
      enableHiding: false,
      meta: { skeleton: <Skeleton className="h-8 w-3/4" /> },
    },
    {
      id: "position",
      // User direction 2026-11-25c — the header IS the position filter (the
      // same reui c-select-26 grammar the Status header dropdown established;
      // the toolbar capsule select retired). 168px: "All Positions" + chevron
      // fits the px-3 cell, long titles ellipsize against the cap.
      header: () => (
        <PositionHeaderSelect
          options={positionOptions}
          value={positionFilter}
          onChange={setPositionFilter}
        />
      ),
      cell: ({ row }) => {
        const r = row.original;
        const position = r.job.position?.positionTitle || r.job.title;
        // Task 24 — Place of assignment retired; the subtitle line speaks
        // the posting's division full name when one is set.
        const place = r.job.position?.division ? divisionFullName(r.job.position.division) : null;
        return (
          <div className="min-w-0">
            <p className="truncate text-[13px] text-ink">{humanize(position)}</p>
            {place && <p className="truncate text-xs text-stone">{place}</p>}
          </div>
        );
      },
      size: 168,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="h-8 w-2/3" /> },
    },
    {
      accessorKey: "dateApplied",
      header: "Applied",
      cell: ({ row }) => (
        <span className="num whitespace-nowrap text-[13px] text-stone">{formatDate(row.original.dateApplied)}</span>
      ),
      size: 96,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="h-4 w-16" /> },
    },
    {
      accessorKey: "status",
      // User direction 2026-11-24b — the header IS the stage filter (reui
      // c-select-26). 168px so the widest trigger label ("Under Review" +
      // StageDot + chevron) fits the px-3 cell without truncating.
      header: () => <StatusHeaderSelect value={listStage} onChange={setListStage} />,
      cell: ({ row }) => statusCell(row.original),
      size: 168,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="h-10 w-24 rounded-full" /> },
    },
    {
      id: "verdict",
      header: "Verdict",
      cell: ({ row }) => <VerdictPill verdict={row.original.match?.verdict} />,
      size: 100,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="h-6 w-16 rounded-full" /> },
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => {
        const r = row.original;
        const decided = stageForStatus(r.status) === "Shortlisted" || stageForStatus(r.status) === "Rejected";
        const name = fullName(r.applicant);
        const viewOnly = !canDecide;
        return (
          <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={rowCtaBtn}
              aria-label={
                decided || viewOnly
                  ? `View application from ${name}`
                  : `Review application from ${name}`
              }
              title={decided || viewOnly ? "View" : "Review"}
              onClick={() => setSelectedId(r.id)}
            >
              {decided || viewOnly ? "View" : "Review"}
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        );
      },
      size: 92,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="ml-auto h-8 w-16" /> },
    },
  ], [canDecide, positionOptions, positionFilter, listStage]);
    const rejectedIds = useMemo(
    // Bulk regrets follow the LIST's full lens chain (position × search) with
    // the stage lens pinned to Rejected — the confirm dialog promises "every
    // rejected-stage application currently filtered", so the cohort is
    // exactly the rejected rows the evaluator is looking at (the regret
    // button only lights while the Status header's Rejected choice is active,
    // so listRows IS the rejected cohort then).
    () => listRows.filter((r) => stageForStatus(r.status) === "Rejected").map((r) => r.id),
    [listRows]
  );

  const kanbanColumns = useMemo(() => bucketByStage(searchFiltered), [searchFiltered]);

  const sendRegrets = async () => {
    setRegretBusy(true);
    try {
      const res = await apiFetch<{ summary: RegretSummary }>("/api/evaluator/applications/regrets", {
        method: "POST",
        body: { applicationIds: rejectedIds },
      });
      const s = res.summary;
      const parts = [
        `${s.sent} sent`,
        `${s.alreadySent} already sent`,
        s.shortlisted ? `${s.shortlisted} shortlisted skipped` : "",
        s.final ? `${s.final} final-stage skipped` : "",
        s.skipped ? `${s.skipped} no address on file` : "",
        s.failed ? `${s.failed} failed` : "",
        s.notFound ? `${s.notFound} not found` : "",
      ].filter(Boolean);
      if (s.sent > 0) {
        toast.success(`Regret letters: ${s.sent} sent`, { description: parts.join(" · ") });
      } else {
        toast.info("No new regret letters sent", { description: parts.join(" · ") });
      }
      setRegretOpen(false);
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Failed to send regret letters"));
    } finally {
      setRegretBusy(false);
    }
  };

  // Batch decision (2026-11-25c user direction) — every selected visible row
  // the transition law allows moves to the CHOSEN target through the
  // bulk-status route (which re-validates the law per row, skips what it
  // doesn't allow, and fans out the §9.3 doctrine per moved applicant —
  // branch-for-branch the single PATCH, rejections included: regret letter,
  // no SMS). The toast reports the summary buckets; the selection clears on
  // success so the next batch starts clean.
  const moveSelection = async (target: BatchTarget) => {
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ summary: BulkStatusSummary }>(
        "/api/evaluator/applications/bulk-status",
        {
          method: "POST",
          body: {
            applicationIds: selectedRows.map((r) => r.id),
            target,
            // Reason parity (2026-11-27a): absent = cleared server-side,
            // exactly like the single PATCH's `reason: remarks || undefined`.
            reason: bulkReason.trim() || undefined,
          },
        }
      );
      const s = res.summary;
      const parts = [
        s.skipped ? `${s.skipped} skipped (no legal move)` : "",
        s.conflict ? `${s.conflict} changed by someone else (refresh to retry)` : "",
        s.notFound ? `${s.notFound} not found` : "",
        s.failed ? `${s.failed} failed` : "",
      ].filter(Boolean);
      if (s.moved > 0) {
        toast.success(`Moved ${s.moved} application${s.moved === 1 ? "" : "s"} to ${target}`, {
          description: parts.join(" · "),
        });
      } else {
        toast.info(`No applications moved to ${target}`, { description: parts.join(" · ") });
      }
      setBulkTarget(null);
      setBulkReason("");
      setRowSelection({});
      await load(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : `Failed to move the selected applications to ${target}`);
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Enterprise page header (PageHeader) — shared anatomy across all views.
          2026-11-25 (user): retitled from "Review Queue" to "Applications". */}
      <PageHeader
        eyebrow="Evaluation"
        title="Applications"
        description="Screen applications, verify minimum qualifications, and advance candidates through the pipeline."
        actions={
          <>
            <StatusPill
              status={`${applications.length} application${applications.length === 1 ? "" : "s"}`}
              variant="neutral"
              className="num"
            />
            <SegmentedControl
              ariaLabel="Applications view mode"
              value={effectiveMode}
              onChange={setMode}
              options={
                canDecide
                  ? [
                      { value: "kanban", label: "Kanban", icon: LayoutGrid },
                      { value: "list", label: "List", icon: List },
                    ]
                  : [{ value: "list", label: "List", icon: List }]
              }
            />
            <RefreshButton onRefresh={() => load(true)} />
          </>
        }
      />
      {/* QA 2026-02: scope of administrator access to Review */}
      {isAdmin && (
        <NoteBanner label="Administrator access">
          you can view and assist with every evaluation in this queue. Scoring decisions and
          recommendations remain the responsibility of the assigned evaluators.
        </NoteBanner>
      )}
      {/* 2026-11-25 officers pass — division-scoped officers see the narrower
          queue explained, not a mysterious shorter list. */}
      <DivisionScopeBanner />

      {/* Error */}
      {error && <ErrorCard title="Couldn't load applications" description={error} onRetry={() => void load()} />}

      {/* Shared lens toolbar (user direction 2026-11-21 · enterprise-minimal
          refinement 2026-11-24) — the ONE shared Toolbar row for BOTH modes:
          the search lens, the batch decision controls (list mode, while rows
          are checked) and the scope readout sit on the same step. Both table
          lenses now live in their column headers (2026-11-25c user: position
          joined status as a c-select-26 header dropdown), so the toolbar
          carries only the shared search — every surface below — list rows,
          kanban columns AND the bulk-regret cohort — still scopes to it. */}
      {!error && queue !== null && (
        <Toolbar ariaLabel="Applications search and actions">
          {/* Search lens (2026-11-24 — replaces the retired global header
              search): the ONE queue search, over candidate name, email and
              position, scoping both modes — now the shared ToolbarSearch
              primitive (40px field, 8px control radius, inline ✕ that clears
              just the query; the Clear chip below resets every lens). */}
          <ToolbarSearch
            label="Search applications"
            placeholder="Search candidate, email, or position…"
            value={search}
            onChange={setSearch}
          />
          {/* Batch decision controls (2026-11-25c user) — appear NEXT TO THE
              SEARCH BAR while rows are checked, list mode, decision-carrying
              roles only. THREE destination choices, each wearing the EXACT
              color of the pipeline status it produces (buttons.ts doctrine:
              Under Review → brand blue, Shortlisted → --ok green, Rejected →
              --bad red). A choice is a commit — the solid fills are the F5
              rule working as designed. Each button opens ONE guarded confirm
              speaking the per-row plan; disabled when no selected row can
              legally enter that stage. Replaces the first-cut "Advance to
              next phase" single action. */}
          {canDecide && effectiveMode === "list" && selectedRows.length > 0 && (
            <div
              role="group"
              aria-label="Batch actions for selected applications"
              className="flex flex-wrap items-center gap-2"
            >
              <StatusPill
                status={`${selectedRows.length} selected`}
                variant="neutral"
                className="num"
              />
              {(
                [
                  { target: "Under Review" as BatchTarget, btn: ctaBtn },
                  { target: "Shortlisted" as BatchTarget, btn: ctaOkBtn },
                  { target: "Rejected" as BatchTarget, btn: ctaBadBtn },
                ]
              ).map(({ target, btn }) => (
                <button
                  key={target}
                  type="button"
                  className={btn}
                  disabled={bulkBusy || targetPlan[target] === 0}
                  onClick={() => setBulkTarget(target)}
                >
                  {target}
                </button>
              ))}
              <ToolbarChip
                onClick={() => setRowSelection({})}
                aria-label="Clear selection"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
                Clear selection
              </ToolbarChip>
            </div>
          )}
          {lensActive && (
            <>
              {/* Lens reset — the quiet ToolbarChip (a filter is a LENS, not
                  a commitment; the active fill is reserved for actions that
                  commit something). Clears EVERY active lens — search,
                  position and the list stage (the two header lenses live in
                  their column headers now) — in one click. */}
              <ToolbarChip
                onClick={() => {
                  setSearch("");
                  setPositionFilter("all");
                  setListStage("All");
                }}
                title="Clear all filters"
                aria-label="Clear all filters"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
                Clear
              </ToolbarChip>
              {/* Scope readout — the same neutral pill the header wears for
                  the queue total, so both counts share one visual grammar.
                  It speaks the ACTIVE mode's full lens chain: list rows scope
                  through the two header lenses too (position × stage), kanban
                  lanes scope through the shared search only. */}
              <StatusPill
                status={`${(effectiveMode === "list" ? listRows : searchFiltered).length} of ${applications.length}`}
                variant="neutral"
                className="num"
              />
            </>
          )}
          {/* The stage lenses lived here as chips until 2026-11-24b (user):
              they moved INTO the list table as the Status column header's
              c-select-26 dropdown — and on 2026-11-25c (user) the position
              capsule joined them in the headers, leaving the toolbar to the
              search + the batch decision controls. The bulk-regret action
              (Rejected only) anchors the row's right end — it lights up from
              the header select's Rejected choice. */}
          {/* 2026-11-25 officers pass — the bulk-regret action is a decision
              (review.decide); view-only roles never see it. */}
          {canDecide && mode === "list" && listStage === "Rejected" && rejectedIds.length > 0 && (
            <button type="button" className={cn(ghostBadBtn, "sm:ml-auto")} onClick={() => setRegretOpen(true)}>
              <MailX className="h-4 w-4" aria-hidden />
              Send regret letters ({rejectedIds.length})
            </button>
          )}
        </Toolbar>
      )}

      {/* Loading skeleton — kanban only; list mode shows the template's own
          skeleton rows inside the bordered table block (Task 17). */}
      {!error && queue === null && effectiveMode === "kanban" && <SkeletonKanban columns={4} />}

      {/* Kanban — ReUI dnd board: drag a card to another stage to move the
          application (one guarded confirm, server-side transition law); click
          still opens the review workspace. */}
      {!error && queue !== null && effectiveMode === "kanban" && (
        <PipelineBoard
          rows={searchFiltered}
          onStatusChange={(id, status) =>
            setQueue((q) =>
              q
                ? q.map((r) =>
                    r.id === id ? { ...r, status, stage: stageForStatus(status) } : r
                  )
                : q
            )
          }
          renderCard={(row) => <QueueCard row={row} onOpen={() => setSelectedId(row.id)} />}
        />
      )}

      {/* List — Task 29 (user): the Users-page registry anatomy; Task 34
          (user): the bulk-regret control lives in the shared lens toolbar
          above (the audit/email grammar) — refinement 2026-11-24 merged them
          onto the position lens's one row.
          Task 35 (user): the left stat rail is REMOVED entirely — the table
          spans the page's full width. 2026-11-24b (user): the per-stage
          chips joined it in retirement — the stage filter IS the table's
          Status column header now (c-select-26 dropdown). The queue renders
          through the shared DataLedger (capped-height grid, sticky header,
          no pagination — the whole queue already loads in one fetch). Rows
          click into the review workspace; kanban mode is untouched.
          2026-11-25 (user): the batch select joins the list — checkbox
          column plus, since 2026-11-25c, the three destination-choice
          buttons in the toolbar NEXT TO THE SEARCH BAR (the old separate
          action bar and its single "Advance to next phase" retired). */}
      {!error && effectiveMode === "list" && (
        <div className="space-y-3">
          <DataLedger
            columns={queueColumns}
            data={listRows}
            recordCount={listRows.length}
            isLoading={queue === null}
            syncing={syncing}
            getRowId={(row) => String(row.id)}
            onRowClick={(row) => setSelectedId(row.id)}
            enableRowSelection={canDecide}
            rowSelection={rowSelection}
            onRowSelectionChange={setRowSelection}
            compactHiddenColumnIds={["applied", "verdict"]}
            compactPinnedColumnId="applicant"
            compactColumnSizes={{ applicant: 190, position: 150 }}
            emptyMessage={
              debouncedSearch !== ""
                ? `No matches for “${search.trim()}” in the selected scope.`
                : positionFilter !== "all"
                  ? listStage === "All"
                    ? "No applications for the selected position yet."
                    : `No applications for the selected position in the ${listStage} stage yet.`
                  : listStage === "All"
                    ? "Applications appear here once candidates apply."
                    : `No applications in the ${listStage} stage yet.`
            }
          />
        </div>
      )}

            {/* Review modal — much wider surface (1440px cap) so the dossier and
          decision rail breathe; bounded dossier sections scroll internally. */}
      <Dialog
        open={selectedId !== null}
        onOpenChange={(v) => {
          if (!v) closeReview();
        }}
      >
        <DialogContent className={cn(dialogScroll, "rounded-3xl border border-border bg-white", "w-[min(96vw,1440px)] sm:max-w-[1440px]")} ariaLabel="Review application">
          <DialogHeader className="sr-only">
            <DialogTitle className="text-xl font-medium text-foreground">Review application</DialogTitle>
            <DialogDescription>Applicant dossier and decision rail</DialogDescription>
          </DialogHeader>
          {selectedId !== null && (
            <ReviewWorkspace
              applicationId={selectedId}
              bounded
              onClose={closeReview}
              onDecided={refreshQueue}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Bulk regret confirm */}
      <AlertDialog open={regretOpen} onOpenChange={setRegretOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send {rejectedIds.length} regret letter{rejectedIds.length === 1 ? "" : "s"}?</AlertDialogTitle>
            <AlertDialogDescription>
              Formal regret emails will be sent to every rejected-stage application currently filtered. Shortlisted
              applications are hard-skipped, and applicants who already received a letter are not emailed again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={cn(ghostBadModifier, "min-h-[44px] px-4 text-sm font-medium")}
              onClick={(e) => {
                e.preventDefault();
                void sendRegrets();
              }}
            >
              {regretBusy ? "Sending…" : "Send letters"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Batch decision confirm — the bulk-regret grammar: ONE guarded
          confirm parameterized by the chosen destination, speaking the exact
          plan (who the transition law allows into the target, who skips and
          why, the §9.3 notification doctrine — regret letters carry no SMS).
          The confirm CTA wears the modifier of the target's own decision
          family: the red ghost for Rejected, the ok ghost otherwise. */}
      <AlertDialog
        open={bulkTarget !== null}
        onOpenChange={(v) => {
          if (!v && !bulkBusy) {
            setBulkTarget(null);
            setBulkReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Move {bulkTarget !== null ? targetPlan[bulkTarget] : 0} application
              {(bulkTarget !== null ? targetPlan[bulkTarget] : 0) === 1 ? "" : "s"} to {bulkTarget}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {bulkTarget !== null &&
                `${targetPlan[bulkTarget]} of the ${selectedRows.length} selected applications will move — the rest skip: already-decided applications are irreversible, and rows already in this stage stay put. Every moved applicant is notified${
                  bulkTarget === "Rejected"
                    ? " by email (the regret letter — no SMS for rejections)."
                    : " by email and SMS where an address is on file."
                }`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* 2026-11-27a — reason parity with the single DecisionDialog: the
              remarks ride the batch PATCH and persist on EVERY row the law
              actually moves, so backtracking any batch-decided applicant
              shows the same "why" a single decision records. The placeholder
              speaks the destination stage. */}
          {bulkTarget !== null && (
            <Textarea
              id="bulk-decision-reason"
              label="Remarks (optional) — recorded as the decision reason on every moved application"
              classNames={{ textarea: "min-h-[80px]" }}
              placeholder={
                bulkTarget === "Rejected"
                  ? "e.g. Does not meet the experience requirement"
                  : bulkTarget === "Shortlisted"
                    ? "e.g. Strong match on the minimum standards"
                    : "e.g. Queue for document verification"
              }
              value={bulkReason}
              maxLength={500}
              onChange={setBulkReason}
            />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={cn(
                bulkTarget === "Rejected" ? ghostBadModifier : ghostOkModifier,
                "min-h-[44px] px-4 text-sm font-medium"
              )}
              onClick={(e) => {
                e.preventDefault();
                if (bulkTarget !== null) void moveSelection(bulkTarget);
              }}
            >
              {bulkBusy ? "Moving…" : `Move to ${bulkTarget ?? ""}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
