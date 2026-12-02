"use client";

// ============================================================================
// RMIS — Candidate registry (spec §7.11). Server-paginated (25/page) master
// list from /api/admin/applicants with debounced search, profile status /
// has-account filters, and list rows with quick-view modal. 20 s silent poll
// + focus refresh keep the page live. Task 17: the roster renders as the
// exact beui template table block (own border, header row, skeleton rows,
// empty state) — no shell, no band. Task 25 (user): the kanban mode is
// retired here — the board lives on the review queue page only — the
// List/Kanban/Refresh switches are gone, and the page is a single-column
// registry: a toolbar lens row (search + live counts + the two profile/
// account lenses) over the full-width roster table. Task 27 (user): the
// roster table itself is
// now the reui DataGrid: DataGrid › DataGridContainer › DataGridScrollArea
// › DataGridTable. Server pagination was kept at first
// (manual pagination wired to /api/admin/applicants), sorting is the
// template's client-side current-page sort, rows keep the avatar/name/
// contact cell, the tinted profile pill, the application count and the
// quick-view action; rows are clickable. Task 28 (user): pagination is
// retired — the whole registry loads in one fetch and the roster is a
// max-height scrollable list (sticky header, grid overlay scrollbar);
// the four KPI cards collapse into one compact rail ledger. Task 30: the
// LedgerSyncBadge (c-spinner-3) floats over the grid while a fetch runs.
// Task 32 (user): the mount re-themes onto the reui c-data-grid pattern —
// now the c-data-grid-2 anatomy (latest user directive: Card p-0 wraps the
// grid across the system; audit/email excepted), still capped-height +
// scrollable, still no pagination UI.
// Task 31 (user): the registry now lives inside the reui Frame container —
// c-frame-11's anatomy on desktop, c-frame-10's on mobile. The two
// templates share one primitive and differ ONLY in the spacing rung, so
// the mount pins the sm rung and re-points the six panel padding vars at
// lg+ (the frame's own gap/px/py are identical across rungs) — CSS-only,
// no JS breakpoint and no hydration flash. FrameHeader carries the page
// identity (the old PageHeader), one FramePanel holds the ratified
// two-column registry untouched. Task 53 (user): the FrameFooter meta line
// ("Live registry — the roster refreshes itself every 20 seconds.") is
// REMOVED — the LedgerSyncBadge already announces the live sync where it
// happens, on the grid itself.
// Task 61 (user, 2026-11-24): the registry is a PLAIN LIST — rows are no
// longer clickable and the quick-view action column is gone; the
// CandidateModal (quick identity + pipeline snapshot) is retired with its
// two doors. The table keeps its contents: Candidate (avatar + name +
// contact), Profile pill, Applications count.
// 2026-11-25 (user): the Candidate cell also carries the ACCOUNT's creation
// date and time ("date created which is the account date and time created")
// — a third quiet line under the contact, only for rows that have a login
// (profile-only applicants have no account to date).
// 2026-11-24 (R4): enterprise-minimal alignment pass — the reui Frame chrome retires for the shared PageHeader + plain space-y-6 list anatomy.
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/motion/select";
// The shared toolbar anatomy (enterprise-minimal): the registry's filter row
// renders as Toolbar › ToolbarSearch — the ONE 40px search lens at the 8px
// control radius (the hand-rolled Input capsule retired).
import { Toolbar, ToolbarSearch } from "@/components/ui/toolbar";
import {
  ErrorCard, PageHeader, StatusPill,
} from "@/components/ui/shell";
import {
  KanbanAvatar,
} from "@/components/ui/kanban";
import { apiFetch, errorMessage, formatDateTime, fullName } from "@/lib/client";
import { useSession } from "@/components/session-provider";
import { DivisionScopeBanner } from "@/components/views/division-scope-banner";
import { variantForCompletion } from "@/lib/status-ui";
// Task 29 — the grid mount moved to the shared DataLedger kit
// (ui/data-ledger): the exact Task 27/28 anatomy (c-data-grid-2 stack,
// 70dvh viewport cap, sticky header, one-client-page pagination, compact
// rail ledger) as the single source every staff table now renders through.
// Task 35 (user): the rail ledger itself leaves the page — its counts ride
// the ToolbarCounts pill next to the search bar instead.
import {
  DataLedger,
  HeaderSortButton,
  ToolbarCounts,
} from "@/components/ui/data-ledger";
import type { DataGridFeatures } from "@/components/reui/data-grid/data-grid";
import type { ColumnDef } from "@tanstack/react-table";
import { useHashRoute } from "@/lib/router";
import { useSilentPoll } from "@/lib/use-silent-poll";

// ── Wire shapes ─────────────────────────────────────────────────────────────

type ApplicantRow = {
  id: number;
  firstName: string | null;
  lastName: string | null;
  emailAddress: string | null;
  mobileNumber: string | null;
  gender: string | null;
  isProfileComplete: boolean;
  avatarUrl?: string | null;
  hasAccount: boolean;
  user: { id: string; email: string; username: string; role: string; blocked: boolean; createdAt?: string | null } | null;
  /** The account's creation timestamp (2026-11-25 user direction) — null
   *  while the applicant has no login. */
  createdAt?: string | null;
  applicationCount: number;
};

// Task 28 (user) — pagination retired: the roster loads EVERYTHING (the API
// caps pageSize at 1000 — fine for this registry) into one client page and
// its height is capped with the overflow scrolling inside the grid's own
// scroll area (the shared DataLedger mount).
const FETCH_PAGE_SIZE = 1000;

// ── Registry ────────────────────────────────────────────────────────────────

export default function Candidates() {
  // QA 2026-02: admins manage ALL registered users here ("Users"); for
  // evaluators the same registry is framed as "Candidates" who applied.
  const { user: sessionUser } = useSession();
  const isAdminView = sessionUser?.role === "ADMIN";
  const { params } = useHashRoute();
  const initialStatus = params.status === "complete" || params.status === "incomplete" ? params.status : "all";

  const [rows, setRows] = useState<ApplicantRow[] | null>(null);
  const [total, setTotal] = useState(0);
  // Task 30 — c-spinner-3: true while any fetch (first load, silent poll,
  // focus refresh, filter round-trip) is in flight; the DataLedger renders
  // the reui Spinner-in-Badge pill over the card while this is up.
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState<"all" | "complete" | "incomplete">(initialStatus as "all" | "complete" | "incomplete");
  const [hasAccount, setHasAccount] = useState<"all" | "yes" | "no">("all");

  // State-registry pass 2026-11-23 — the ?status= deep-link is now REACTIVE:
  // the filter state was seeded once from the route params on mount, so
  // clicking the notifications panel's "incomplete profiles" link while the
  // Candidates view was already open re-rendered but never moved the filter.
  // Same contract as the Settings ?tab= deep-link: params are the truth.
  useEffect(() => {
    if (params.status === "complete" || params.status === "incomplete") {
      setStatus(params.status);
    } else if (params.status === undefined || params.status === "all") {
      setStatus("all");
    }
  }, [params.status]);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setError(null);
      setSyncing(true);
      try {
        // Task 28 — one whole-registry fetch (page 1, pageSize 1000); the
        // roster scrolls instead of paging.
        const sp = new URLSearchParams({ page: "1", pageSize: String(FETCH_PAGE_SIZE) });
        if (debounced) sp.set("search", debounced);
        if (status !== "all") sp.set("status", status);
        if (hasAccount !== "all") sp.set("hasAccount", hasAccount);
        const res = await apiFetch<{ data: ApplicantRow[]; total: number }>(`/api/admin/applicants?${sp.toString()}`);
        setRows(res.data);
        setTotal(res.total);
      } catch (e) {
        if (!silent) setError(errorMessage(e, "Failed to load candidates"));
      } finally {
        setSyncing(false);
      }
    },
    [debounced, status, hasAccount]
  );

  useEffect(() => {
    void load();
  }, [load]);

  // 30 s silent poll + refetch-on-focus (spec §13) — the ONE shared polling
  // hook (was a private 20 s drift; harmonized to the cadence law).
  useSilentPoll({ intervalMs: 30_000, load });

  // Debounced search (350 ms). With the whole list loaded there is no page
  // state to reset (Task 28).
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const list = rows ?? [];
  // Everything is on screen (Task 28): "Showing" spans the whole filtered
  // list, and the completeness/login counts cover every row — not a page.
  const start = total === 0 ? 0 : 1;
  const end = total;
  const completeCount = list.filter((r) => r.isProfileComplete).length;
  const accountsCount = list.filter((r) => r.hasAccount).length;

  // Task 27 — reui DataGrid columns (tanstack ColumnDef, c-data-grid-2
  // shape; now rendered through the shared DataLedger). Contents the beui
  // roster carried: avatar + name + contact Candidate cell, tinted Profile
  // pill, Applications count. Task 61 (user): the quick-view action column
  // is gone and rows no longer click — the registry is a plain list. The
  // grid lays the table out fixed-width from the declared px
  // sizes and absorbs container leftovers in its own filler column, so the
  // set stays inside the rail-era budget (612px total) at every desktop
  // width; below the budget the DataGridScrollArea contains the overflow
  // (phones scroll inside the card, the audit-table pattern).
  const columns = useMemo<ColumnDef<DataGridFeatures, ApplicantRow>[]>(
    () => [
      {
        accessorFn: (r) => fullName(r),
        id: "name",
        header: ({ column }) => <HeaderSortButton label="Candidate" column={column} />,
        cell: ({ row }) => {
          const r = row.original;
          const name = fullName(r);
          return (
            <div className="flex items-center gap-3">
              {/* size={32}: the review-queue ledger's avatar step — the two
                  DataLedger consumers share one row rhythm. */}
              <KanbanAvatar name={name} size={32} src={r.avatarUrl} />
              <div className="min-w-0 space-y-px">
                <div className="truncate text-sm font-medium text-ink">{name}</div>
                <div className="num truncate text-xs text-stone">
                  {[r.emailAddress, r.mobileNumber].filter(Boolean).join(" · ") || "No contact on file"} · #{r.id}
                </div>
                {/* 2026-11-25 (user): the account's creation date AND time —
                    the third line of the Candidate cell, one quiet step under
                    the contact (text-ash) so the hierarchy name › contact ›
                    created reads at a glance. Profile-only rows (no login)
                    render no line at all — there is no account to date. */}
                {r.createdAt && (
                  <div className="num truncate text-xs text-ash">
                    Account created {formatDateTime(r.createdAt)}
                  </div>
                )}
              </div>
            </div>
          );
        },
        size: 280,
        enableSorting: true,
        enableHiding: false,
        meta: {
          skeleton: <Skeleton className="h-8 w-3/4" />,
        },
      },
      {
        accessorKey: "isProfileComplete",
        header: "Profile",
        cell: ({ row }) => (
          <StatusPill
            status={row.original.isProfileComplete ? "Complete" : "Incomplete"}
            variant={variantForCompletion(row.original.isProfileComplete)}
          />
        ),
        size: 132,
        enableSorting: false,
        meta: {
          skeleton: <Skeleton className="h-6 w-20 rounded-full" />,
        },
      },
      {
        accessorKey: "applicationCount",
        header: ({ column }) => <HeaderSortButton label="Applications" column={column} />,
        cell: ({ row }) => (
          <span className="num text-sm text-stone">
            {row.original.applicationCount} application{row.original.applicationCount === 1 ? "" : "s"}
          </span>
        ),
        size: 136,
        enableSorting: true,
        meta: {
          skeleton: <Skeleton className="h-4 w-16" />,
        },
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      {/* 2026-11-24 (R4) — enterprise-minimal alignment: the reui Frame chrome
          (Task 31's pinned spacing rung + CSS-var re-pointing) retires for
          the shared PageHeader anatomy over the plain recruitment-grammar
          list — AppShell already owns the max-width and page padding, so the
          view adds none. Task 25 (user) still governs the contents: no
          view-mode or refresh switches — the registry is a live list (silent
          poll + focus refresh), and the kanban board lives on the review
          queue page only. */}
      <PageHeader
        eyebrow={isAdminView ? "Administration" : "Talent"}
        title={isAdminView ? "Users" : "Candidates"}
        description={
          isAdminView
            ? "All registered system accounts: profiles, logins, and pipeline activity."
            : "Every candidate on file: profiles, logins, and pipeline activity."
        }
      />

      {/* 2026-11-25 officers pass — division-scoped officers see the narrower
          registry explained, not a mysterious shorter list. */}
      <DivisionScopeBanner />

      {/* Task 34 (user): the search and the profile/account lenses live in a
          toolbar directly above the table (the audit/email grammar —
          clickable filters at the top of the table, not beside it). Task 35
          (user): the left stat rail is REMOVED — its four counts ride the
          ToolbarCounts pill next to the search bar, so the table spans the
          page's full width. On phones the pill takes its own full-width row
          between the search and the selects. */}
      <div className="space-y-3">
        {/* Task 34/35 — the registry's toolbar: search stretches, the live
            counts sit right beside it (the rail's exact vocabulary, no left
            column spent), and the two lenses anchor the right end; on phones
            each control takes the full row. */}
        <Toolbar ariaLabel="Candidate registry filters">
          <ToolbarSearch
            label="Search candidates"
            placeholder="Search name, email, employee no., mobile…"
            value={search}
            onChange={setSearch}
            widthClassName="w-full min-w-0 sm:max-w-xl sm:flex-1"
          />
          <ToolbarCounts
            ariaLabel="Registry summary"
            loading={rows === null}
            className="w-full sm:w-auto"
            rows={[
              { label: "Total on file", value: total },
              { label: "Showing", value: `${start}–${end}` },
              { label: "Complete profiles", value: completeCount },
              { label: "Has login", value: accountsCount },
            ]}
          />
          <Select
            className="w-full shrink-0 sm:ml-auto sm:w-44"
            value={status}
            onValueChange={(v) => {
              setStatus(v as typeof status);
            }}
          >
            <SelectTrigger className="min-h-[40px] rounded-md! border-border bg-white">
              <span className="sr-only">Profile status</span>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All profiles</SelectItem>
              <SelectItem value="complete">Complete</SelectItem>
              <SelectItem value="incomplete">Incomplete</SelectItem>
            </SelectContent>
          </Select>
          <Select
            className="w-full shrink-0 sm:w-44"
            value={hasAccount}
            onValueChange={(v) => {
              setHasAccount(v as typeof hasAccount);
            }}
          >
            <SelectTrigger className="min-h-[40px] rounded-md! border-border bg-white">
              <span className="sr-only">Has account</span>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All accounts</SelectItem>
              <SelectItem value="yes">Has login</SelectItem>
              <SelectItem value="no">No login</SelectItem>
            </SelectContent>
          </Select>
        </Toolbar>
        {error ? (
          <ErrorCard
            title="Couldn't load candidates"
            description={error}
            onRetry={() => void load()}
          />
        ) : (
          <>
            {/* Task 27/28 (user) — the roster IS the reui c-data-grid-2
                template, now mounted through the shared DataLedger kit
                (Task 29): DataGrid › Card p-0 › DataGridContainer ›
                DataGridScrollArea (70dvh viewport cap) › DataGridTable,
                no pagination, sticky header, grid skeleton/empty/hover
                affordances. */}
            <DataLedger
              columns={columns}
              data={list}
              recordCount={total}
              isLoading={rows === null}
              syncing={syncing}
              getRowId={(row: ApplicantRow) => String(row.id)}
              compactHiddenColumnIds={["applicationCount"]}
              compactPinnedColumnId="name"
              compactColumnSizes={{ name: 230 }}
              emptyMessage="No candidates match the current search or filters."
            />
          </>
        )}
      </div>
    </div>
  );
}
