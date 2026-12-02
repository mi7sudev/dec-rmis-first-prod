"use client";

// ============================================================================
// RMIS — shared DataLedger kit (Task 29). The Users registry (Tasks 27/28)
// landed a table anatomy the user ratified as the system standard, mounted on
// the reui c-data-grid-2 registry (bunx shadcn add @reui/c-data-grid-2):
// DataGrid › Card p-0 › DataGridContainer › DataGridScrollArea › DataGridTable
// — with NO pagination and the ratified RMIS scroll behavior UNCHANGED (user:
// "the current table behavior is correct — minimum height and maximum
// height"): 70dvh viewport cap with a sticky header and the grid's own
// overlay scrollbar, whole-registry one-page trick, compact eyebrow/num stat
// ledger in the left rail, and the reui asc→desc→clear header-sort affordance
// on sortable columns. Task 34 (user): the FILTERS left the rail for a
// toolbar directly above the table (the audit/email grammar) — the rail now
// carries the stat ledger alone. This module is the single source:
//
//   · DataLedger<T>     — the c-data-grid-2 mount (DataGrid › relative wrap ›
//                         Card p-0 › DataGridContainer › DataGridScrollArea
//                         (70dvh cap) › DataGridTable) with the one-client-
//                         page pagination trick that keeps every loaded row
//                         on screen and sizes the first-paint skeleton. NO
//                         pagination UI — the user direction is explicit:
//                         max height, scroll the rest. Every staff table
//                         (Candidates, Users, Review Queue, Jobs, Contact
//                         Requests) renders through this mount; the Audit
//                         Log and Email Log keep their own c-table-9 control
//                         surface (user exclusion).
//   · RailLedger        — the compact stat card (Task 28 / Task 19 language:
//                         dlg-card-plain, eyebrow labels + num values, 2×2
//                         mini grid on phones, divided rows on lg) with a
//                         matching skeleton state.
//   · ToolbarCounts     — the rail's inline sibling (Task 35, user): the same
//                         stat vocabulary as one quiet pill that lives IN the
//                         toolbar next to the search bar, so the stats stop
//                         consuming a left column and the table spans full
//                         width.
//   · HeaderSortButton  — the template's plain-header look with reui's exact
//                         cycle and 60%-opacity glyph language.
//
// The audit log table is deliberately NOT served here (user direction: the
// audit surface keeps its own control-table anatomy) — and from Task 33
// (user) the Settings email delivery log joined the audit's anatomy too
// (toolbar + measured-fill Table + per-row trace modals). The remaining
// staff tables render through DataLedger inside a two-column registry (stat
// rail left, toolbar + table right).
// ============================================================================

import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/reui/badge";
import { Spinner } from "@/components/ui/spinner";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
// Perf law (2026-11-26, user-reported lag): the whole-registry one-page trick
// means a registry can hold hundreds of rows, and the grid renders EVERY row
// it is handed — measured at 200–600ms of main-thread stall per keystroke on
// a 167-row queue. The grid's own virtual body (data-grid-table-virtual,
// tanstack react-virtual) renders only the viewport window + overscan with
// the same row anatomy (pinned sections, empty state, onRowClick, selection),
// so the cap becomes constant-cost regardless of registry size. The plain
// table stays ONLY for the first-paint skeleton (the virtual body has no
// skeleton mode — it would swap the ratified skeleton rows for a spinner).
import { DataGridTableVirtual } from "@/components/reui/data-grid/data-grid-table-virtual";
import type {
  ColumnDef,
  ColumnOrderState,
  ColumnSizingState,
  OnChangeFn,
  Row,
  RowSelectionState,
  SortingState,
} from "@tanstack/react-table";
import { useTable } from "@tanstack/react-table";
import type { ColumnPinningState, ColumnVisibilityState } from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import { useCompactViewport } from "@/lib/use-compact-viewport";

// First-paint skeleton rows (before the fetch resolves) — the Users page's
// SKELETON_ROWS constant, shared so every ledger predicts the same list.
const SKELETON_ROWS = 25;

// Virtual body tuning — rows carry 2–3 lines (avatar cell, stacked pills),
// so 64px beats the 48px default estimate; the virtualizer measures real
// heights (measureElement) and self-corrects, the estimate only steers the
// first paint. 8-row overscan ≈ half a viewport of look-ahead for fast wheels.
const LEDGER_ROW_ESTIMATE = 64;
const LEDGER_ROW_OVERSCAN = 8;

// Task 28 lesson, encoded: the height cap MUST land on the scroll-area
// VIEWPORT, not the scroll-area root — the viewport is a size-full child of a
// height-auto root, so a root max-h never gives it a definite basis (the grid
// stays content-tall and only the container's overflow-hidden clips it, with
// scrollTop pinned at 0). Constraining the viewport makes it the real
// scroller and mounts the grid's designed overlay scrollbar + sticky header.
export const LEDGER_VIEWPORT_CAP =
  "[&_[data-slot=scroll-area-viewport]]:max-h-[70dvh]";

// ── HeaderSortButton ────────────────────────────────────────────────────────

/** Sort toggle for sortable ledger columns. The c-data-grid-2 template
    renders plain string headers (its SortingState has no UI of its own); the
    DataGridColumnHeader it pairs with in reui's docs pulls in a dropdown
    stack this grid doesn't enable. This keeps the template's plain header
    look and reui's exact cycle (asc → desc → clear) with the same small
    60%-opacity glyph language. */
export function HeaderSortButton({
  label,
  column,
}: {
  label: string;
  column: { getIsSorted: () => false | "asc" | "desc"; toggleSorting: (desc?: boolean) => void; clearSorting: () => void };
}) {
  const sorted = column.getIsSorted();
  return (
    <button
      type="button"
      className="focus-visible:ring-ring/15 -mx-1 flex items-center gap-1.5 rounded px-1 py-1 outline-none focus-visible:ring-[3px]"
      onClick={() => {
        if (sorted === "asc") column.toggleSorting(true);
        else if (sorted === "desc") column.clearSorting();
        else column.toggleSorting(false);
      }}
    >
      {label}
      {sorted === "desc" ? (
        <ArrowDown className="h-3.25 w-3.25 opacity-60" aria-hidden />
      ) : sorted === "asc" ? (
        <ArrowUp className="h-3.25 w-3.25 opacity-60" aria-hidden />
      ) : (
        <ChevronsUpDown className="h-3.25 w-3.25 opacity-60" aria-hidden />
      )}
    </button>
  );
}

// ── RailLedger ──────────────────────────────────────────────────────────────

/** The compact rail stat card — ONE ledger instead of a stack of huge KPI
    tiles (Task 28, user direction): eyebrow label + num value rows, a 2×2
    mini grid on phones and divided single-column rows on lg. Values accept
    any ReactNode (numbers, "1–53" ranges). While `loading`, a matching
    pulse skeleton keeps the rail's height stable. */
export function RailLedger({
  ariaLabel,
  loading = false,
  rows,
  className,
}: {
  ariaLabel: string;
  loading?: boolean;
  rows: { label: string; value: ReactNode }[];
  className?: string;
}) {
  return (
    <section aria-label={ariaLabel} className={cn("dlg-card-plain px-3 py-2", className)}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 lg:grid-cols-1 lg:gap-y-0 lg:divide-y lg:divide-fog/60">
        {loading
          ? Array.from({ length: Math.max(rows.length, 4) }).map((_, i) => (
              <div key={i} className="flex flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between lg:py-2">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-4 w-10 lg:ml-auto" />
              </div>
            ))
          : rows.map((r) => (
              <div key={r.label} className="flex flex-col gap-0.5 lg:flex-row lg:items-baseline lg:justify-between lg:py-2">
                <span className="eyebrow">{r.label}</span>
                <span className="num text-sm font-medium text-ink">{r.value}</span>
              </div>
            ))}
      </div>
    </section>
  );
}

// ── ToolbarCounts ───────────────────────────────────────────────────────────

/** The rail ledger's inline sibling (Task 35, user direction): the same
    label/num vocabulary as RailLedger, but rendered as ONE quiet pill that
    sits in the toolbar next to the search input — the stats stop consuming
    a left-rail column and the table gains the full width. Each row is a
    label + value pair divided by a hairline; a matching skeleton keeps the
    pill's width stable on first paint. Non-interactive by design (no
    hover/focus affordance — these are read-outs, not filters). */
export function ToolbarCounts({
  ariaLabel,
  loading = false,
  rows,
  className,
}: {
  ariaLabel: string;
  loading?: boolean;
  rows: { label: string; value: ReactNode }[];
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-1 rounded-full bg-fog/60 px-4 py-2",
        className
      )}
    >
      {loading
        ? Array.from({ length: Math.max(rows.length, 3) }).map((_, i) => (
            <Skeleton key={i} className="h-3.5 w-16" />
          ))
        : rows.map((r, i) => (
            <span
              key={r.label}
              className={cn(
                "inline-flex items-baseline gap-1.5 whitespace-nowrap",
                i > 0 && "border-l border-border/70 pl-3"
              )}
            >
              <span className="text-xs text-stone">{r.label}</span>
              <span className="num text-sm font-medium text-ink">{r.value}</span>
            </span>
          ))}
    </div>
  );
}

// ── LedgerSyncBadge (reui c-spinner-3) ─────────────────────────────────────

/** The c-spinner-3 "Spinners in Badges" pattern, live on every ledger:
    while the page's fetch is in flight a tinted pill with an inline-start
    Spinner floats over the card's top-right corner — "Loading" (info-light)
    on first paint (the grid is still skeleton rows underneath) and
    "Syncing" (success-light) during the silent poll / focus / filter
    refetches that keep the table live. Idle renders nothing, so the badge
    only ever draws the eye when there is motion to report. Colors ride the
    reui Badge light variants (no solid fills — Task 20 rule). */
function LedgerSyncBadge({
  isLoading,
  syncing,
}: {
  isLoading: boolean;
  syncing: boolean;
}) {
  if (!isLoading && !syncing) return null;
  return (
    <div className="pointer-events-none absolute right-3 top-2 z-50">
      {isLoading ? (
        <Badge variant="info-light" size="sm">
          <Spinner data-icon="inline-start" />
          Loading
        </Badge>
      ) : (
        <Badge variant="success-light" size="sm">
          <Spinner data-icon="inline-start" />
          Syncing
        </Badge>
      )}
    </div>
  );
}

// ── DataLedger ──────────────────────────────────────────────────────────────

/** The staff-grid mount, parameterized. The controlled pagination state
    keeps EVERY loaded row in one client page (and sizes the first-paint
    skeleton at SKELETON_ROWS while `isLoading`); sorting — when a column
    enables it — ranges over the whole loaded list. `recordCount` mirrors the
    Users page's wiring (the real total).

    The mount is the reui c-data-grid-2 anatomy (user directive: "this is the
    ReUI component for the table around the entire system, aside from audit
    log / email log"): the grid body is wrapped in `Card p-0` — overflow-hidden
    clips the sticky header to the card's rounded corners, replacing the flat
    mount's container-clip trick — and NO pagination renders. The relative
    wrap hosts the c-spinner-3 sync badge with the same paint-order trick as
    before (badge last so it floats over the z-40 sticky header). The scroll
    behavior is untouched: the 70dvh viewport cap stays, so the table keeps
    its current minimum-content → maximum-height rhythm. */
export function DataLedger<TData extends object>({
  columns,
  data,
  recordCount,
  isLoading,
  syncing = false,
  getRowId,
  onRowClick,
  emptyMessage,
  initialSorting = [],
  enableRowSelection,
  rowSelection,
  onRowSelectionChange,
  className,
  /** Phone compaction (2026-11-25 mobile-monitor pass): column ids hidden
   *  when the viewport is compact (<640px). Hidden through the grid's OWN
   *  columnVisibility state (never CSS display:none) so the scroll-area
   *  width math, the pinned-boundary dividers and the overlay scrollbar all
   *  recompute coherently. */
  compactHiddenColumnIds = [],
  /** Column pinned to the leading edge on phones — the identity column the
   *  row is about. The rest of the ledger scrolls under the grid's smooth
   *  touch scroll with the pinned boundary divider as the hinge. */
  compactPinnedColumnId,
  /** Per-column size overrides applied ONLY on phones (columnSizing state)
   *  — lets a pinned identity column give back width so a companion pill
   *  column fits the 390px viewport instead of clipping mid-word. */
  compactColumnSizes,
}: {
  columns: ColumnDef<DataGridFeatures, TData>[];
  /** Column ids hidden when the viewport is compact (<640px) — phone
   *  compaction contract (2026-11-25 mobile-monitor pass). */
  compactHiddenColumnIds?: string[];
  /** Column pinned to the leading edge on phones (identity column). */
  compactPinnedColumnId?: string;
  /** Per-column size overrides applied ONLY on phones (columnSizing state). */
  compactColumnSizes?: ColumnSizingState;
  data: TData[];
  recordCount: number;
  isLoading: boolean;
  /** A background (silent) refetch is in flight — renders the c-spinner-3
      "Syncing" badge over the card while the loaded rows stay on screen. */
  syncing?: boolean;
  getRowId: (row: TData) => string;
  onRowClick?: (row: TData) => void;
  emptyMessage?: ReactNode | string;
  initialSorting?: SortingState;
  /** Opt-in row selection (2026-11-25 user direction — the Review Queue's
      batch-select column). `rowSelectionFeature` is registered in
      dataGridFeatures, so enabling is just these three props: a truthy
      enableRowSelection (or per-row predicate) plus the controlled
      rowSelection / onRowSelectionChange pair. The mount never renders
      selection UI itself — the consumer's own select column (the grid's
      DataGridTableRowSelect / DataGridTableRowSelectAll cells) carries it. */
  enableRowSelection?: boolean | ((row: Row<DataGridFeatures, TData>) => boolean);
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  className?: string;
}) {
  const displayPageSize = isLoading ? SKELETON_ROWS : Math.max(recordCount, SKELETON_ROWS);

  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [columnOrder, setColumnOrder] = useState<ColumnOrderState>([]);

  // Phone compaction — derived state (never user-toggled inside DataLedger,
  // so controlled values keyed off the media query are coherent by design).
  const compact = useCompactViewport();
  const columnVisibility = useMemo<ColumnVisibilityState>(() => {
    if (!compact || compactHiddenColumnIds.length === 0) return {};
    return Object.fromEntries(compactHiddenColumnIds.map((id) => [id, false]));
  }, [compact, compactHiddenColumnIds]);
  const columnPinning = useMemo<ColumnPinningState>(
    // TanStack v9 pinning regions are LOGICAL start/end (both arrays must
    // always exist — the pinned header grouping reads .length on each).
    () =>
      compact && compactPinnedColumnId
        ? { start: [compactPinnedColumnId], end: [] }
        : { start: [], end: [] },
    [compact, compactPinnedColumnId]
  );
  const columnSizing = useMemo(() => (compact ? compactColumnSizes ?? {} : {}), [compact, compactColumnSizes]);

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data,
    getRowId,
    enableRowSelection,
    state: {
      pagination: { pageIndex: 0, pageSize: displayPageSize },
      sorting,
      columnOrder,
      rowSelection,
      columnVisibility,
      columnPinning,
      columnSizing,
    },
    onSortingChange: setSorting,
    onColumnOrderChange: setColumnOrder,
    onRowSelectionChange,
  });

  return (
    <DataGrid
      table={table}
      recordCount={recordCount}
      isLoading={isLoading}
      onRowClick={onRowClick}
      emptyMessage={emptyMessage}
      tableLayout={{
        cellBorder: true,
        headerSticky: true,
      }}
    >
      <div className={cn("relative w-full", className)}>
        {/* c-data-grid-2 template body (user directive) — Card p-0 wraps the
            container; overflow-hidden keeps the sticky header inside the
            card's rounded corners. NO DataGridPagination: the scroll area is
            the overflow story (70dvh cap), exactly as before. */}
        <Card className="overflow-hidden p-0">
          <DataGridContainer>
            <DataGridScrollArea className={LEDGER_VIEWPORT_CAP}>
              {/* Skeleton first paint → the plain table's skeleton rows; every
                  real render → the virtual body (constant row cost). The swap
                  happens once per mount (isLoading is only true before the
                  first fetch resolves — silent refreshes keep rows mounted). */}
              {isLoading ? <DataGridTable /> : <DataGridTableVirtual estimateSize={LEDGER_ROW_ESTIMATE} overscan={LEDGER_ROW_OVERSCAN} />}
            </DataGridScrollArea>
          </DataGridContainer>
        </Card>
        {/* Last child ON PURPOSE: the sticky header cells inside the grid
            paint above an earlier sibling regardless of z-index, so the
            spinner badge must come after the grid in paint order to float
            over the header band it overlaps. */}
        <LedgerSyncBadge isLoading={isLoading} syncing={syncing} />
      </div>
    </DataGrid>
  );
}
