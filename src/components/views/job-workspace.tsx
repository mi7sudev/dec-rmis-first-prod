"use client";

// ============================================================================
// RMIS — Job workspace (spec §7.10, `#/job?id=<id>&tab=`). Header with
// count-aware delete confirm, edit dialog; Overview (safe-rendered rich text +
// sticky summary + mini pipeline), Pipeline kanban, Candidates — all from the
// evaluator queue filtered to this job.
// Task 11 (user direction) — the cross-job "Send interview invitations" bulk
// send moved off the Review Queue: the button lives INSIDE the pipeline
// kanban of a specific job — a column-scoped pill in the Shortlisted column
// — so the cohort is visibly and structurally scoped to THIS posting only.
// Enterprise-minimal pass (2026-11-24): LedgerRow summary, border-divider
// hairlines, shared ghost recipes, busy-gated delete confirm.
// 2026-11-24b — UI/UX consistency batch (visual only): the candidates list
// rows and the mini-pipeline ledger ride the shared AsideRow/LedgerRow
// primitives (no locally re-typed rows), the not-found and error states keep
// the full PageHeader anatomy (back link + eyebrow + title), the loading
// skeleton mirrors the loaded grid geometry (340px rail at lg → 400px at xl),
// and the interview-invitation Video glyph drops its decorative blue (blue
// fill commits; a composer pill is a lens, not a commitment).
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "@/lib/toast";
import {
  ClipboardList, FileText,
  Pencil, SquareKanban, Trash2, Video,
} from "lucide-react";
import {
  AsideRow, ErrorCard, LedgerRow, Monogram, PageHeader, RefreshButton, RichSection, SectionCard, SkeletonRows, StatusPill, EmptyNote, EmptyState, VerdictPill, nameInitials,
} from "@/components/ui/shell";
import {
  KanbanAvatar, KanbanCardBody, KANBAN_CARD, PipelineBoard,
} from "@/components/ui/kanban";
import { DataLedger } from "@/components/ui/data-ledger";
import { Skeleton } from "@/components/ui/skeleton";
import type { DataGridFeatures } from "@/components/reui/data-grid/data-grid";
import type { ColumnDef } from "@tanstack/react-table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/motion/tabs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { apiFetch, appliedAgo, deadlineState, errorMessage, formatCurrency, formatDate, fullName, humanize } from "@/lib/client";
import { PIPELINE_STAGES, stageForStatus } from "@/lib/status";
import { bucketByStage, fetchQueue, type QueueRow } from "@/lib/pipeline-board";
import { navigate, useHashRoute, type JobWire } from "@/lib/router";
import { canUse } from "@/lib/capabilities";
import { useSession } from "@/components/session-provider";
import { DivisionScopeBanner } from "@/components/views/division-scope-banner";
import { useSilentPoll } from "@/lib/use-silent-poll";
import { cn } from "@/lib/utils";
import { JobFormDialog, JobStatusPill } from "@/components/views/recruitment";
import { NoticeFormDialog } from "@/components/views/review-workspace";
import { ghostBadModifier, ghostBtn, ghostBadBtn, ctaBtn, rowCtaBtn } from "@/components/ui/buttons";

// QueueRow (the /api/evaluator/queue wire) lives in lib/pipeline-board.ts —
// the ONE client seam for every staff board (Task 81-b).

const TABS = ["overview", "pipeline", "candidates"] as const;
type TabKey = (typeof TABS)[number];

// Content panels (RichSection), empty notes, empty states and monogram
// initials are the shared shell primitives (ui/shell) — no local copies.

export default function JobWorkspace() {
  const { params } = useHashRoute();
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0;
  const rawTab = (params.tab || "overview") as TabKey;
  const tab: TabKey = TABS.includes(rawTab) ? rawTab : "overview";
  // 2026-11-25 officers pass — view-only roles read the workspace: Edit /
  // Delete hide (jobs.manage/jobs.delete), the pipeline board renders read-
  // only (drag = PATCH → review.decide) and the bulk-invitation pill hides.
  const { user } = useSession();
  const canManageJobs = canUse(user?.capabilities, "jobs.manage");
  const canDecide = canUse(user?.capabilities, "review.decide");

  const [job, setJob] = useState<JobWire | null>(null);
  const [queue, setQueue] = useState<QueueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  // Task 11 — per-posting bulk interview invitations (moved off the Review
  // Queue): composer scoped to THIS job's shortlisted cohort.
  const [bulkInviteOpen, setBulkInviteOpen] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!valid) return;
      if (!silent) setError(null);
      try {
        const [jobs, q] = await Promise.all([
          apiFetch<JobWire[]>("/api/jobs?limit=200"),
          fetchQueue(),
        ]);
        setJob(jobs.find((j) => j.id === id) ?? null);
        setQueue(q.filter((r) => r.job?.id === id));
      } catch (e) {
        if (!silent) setError(errorMessage(e, "Failed to load the job posting"));
      }
    },
    [id, valid]
  );

  useEffect(() => {
    void load();
  }, [load]);

  // 30 s silent poll + refetch-on-focus — the ONE shared polling hook.
  useSilentPoll({ intervalMs: 30_000, load });

  const apps = useMemo(() => queue ?? [], [queue]);
  const pipeline = useMemo(() => bucketByStage(apps), [apps]);
  // Task 11 — THIS job's shortlisted application ids for the bulk send.
  const shortlistedIds = useMemo(() => pipeline["Shortlisted"].map((r) => r.id), [pipeline]);

  // 2026-11-25 (user) — the Candidates tab's reui table columns: the SAME
  // anatomy the review queue's list speaks (avatar+identity, Applied, Status,
  // Verdict, View action). One posting backs every row, so the Position
  // column of the queue collapses away here.
  const candidateColumns: ColumnDef<DataGridFeatures, QueueRow>[] = [
    {
      accessorFn: (row) => fullName(row.applicant),
      id: "candidate",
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
      header: "Status",
      cell: ({ row }) => <StatusPill status={row.original.status} />,
      size: 110,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="h-6 w-20 rounded-full" /> },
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
        const name = fullName(row.original.applicant);
        return (
          <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={rowCtaBtn}
              aria-label={`View profile of ${name}`}
              title="View profile"
              onClick={() => navigate("candidate", { id: String(row.original.applicantId) })}
            >
              View
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 17L17 7M17 7H8M17 7v9" />
              </svg>
            </button>
          </div>
        );
      },
      size: 92,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="ml-auto h-8 w-16" /> },
    },
  ];

  /** The pipeline's kanban card — click opens the review workspace. The
      PipelineBoard wraps it in the drag machinery; this stays the click
      target. */
  const renderPipelineCard = useCallback(
    (app: QueueRow) => {
      const position = app.job.position?.positionTitle || app.job.title;
      const name = fullName(app.applicant);
      return (
        <button
          type="button"
          className={KANBAN_CARD + " focus-ring w-full cursor-pointer p-3.5 text-left"}
          onClick={() => navigate("evaluator-review", { id: String(app.id) })}
          aria-label={`Review application from ${name}`}
        >
          <KanbanCardBody
            name={name}
            position={humanize(position)}
            appliedLabel={`Applied ${appliedAgo(app.dateApplied)}`}
            match={{ metCount: app.match?.metCount ?? 0, requiredCount: app.match?.requiredCount ?? 0 }}
            tags={app.tags ?? []}
          />
        </button>
      );
    },
    []
  );

  const deleteJob = async () => {
    if (!job) return;
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/jobs/${job.id}?scope=all`, { method: "DELETE" });
      toast.success("Job posting deleted", {
        description: apps.length > 0 ? `${apps.length} linked application(s) and their snapshots were removed.` : undefined,
      });
      setDeleteOpen(false);
      navigate("recruitment");
    } catch (e) {
      toast.error(errorMessage(e, "Failed to delete the job posting"));
    } finally {
      setDeleteBusy(false);
    }
  };

  if (!valid) {
    return (
      // 2026-11-24b — every state keeps the page anatomy: the shared
      // PageHeader (back → eyebrow → title, mirroring the loaded header's
      // back/eyebrow) rides above the quiet EmptyState — a bare state card
      // never replaces the page frame.
      <div className="space-y-6">
        <PageHeader
          back={{ label: "Back to Jobs", onClick: () => navigate("recruitment") }}
          eyebrow="Recruitment"
          title="Job posting"
        />
        <div className="dlg-card py-6">
          <EmptyState
            icon={ClipboardList}
            title="No job selected"
            description="Open a posting from recruitment to see its workspace."
            action={
              <button type="button" className={ctaBtn} onClick={() => navigate("recruitment")}>
                Go to recruitment
              </button>
            }
          />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      // 2026-11-24b — the error path keeps the page anatomy too: PageHeader
      // above the ErrorCard + Retry (never a bare error surface).
      <div className="space-y-6">
        <PageHeader
          back={{ label: "Back to Jobs", onClick: () => navigate("recruitment") }}
          eyebrow="Recruitment"
          title="Job posting"
        />
        <ErrorCard
          title="Couldn't load the job posting"
          description={error}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  if (!job) {
    return (
      // Geometry-stable loading state: the header band (eyebrow → title →
      // description), the pill tab strip and the Overview split — the same
      // grid geometry as the loaded layout (340px rail at lg, 400px at xl;
      // 2026-11-24b — the skeleton previously held a single 340px column at
      // xl, so the rail jumped 60px wider the moment data landed).
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <Skeleton className="h-10 w-72 rounded-full" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="dlg-card space-y-4 p-6">
            <Skeleton className="h-4 w-40" />
            <SkeletonRows rows={4} />
          </div>
          <div className="space-y-5">
            <div className="dlg-card space-y-3 p-6">
              <Skeleton className="h-4 w-24" />
              <SkeletonRows rows={5} rowClassName="h-7" />
            </div>
            <div className="dlg-card space-y-3 p-6">
              <Skeleton className="h-4 w-20" />
              <SkeletonRows rows={3} rowClassName="h-7" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const pos = job.position;
  const dl = deadlineState(job.deadlineDate);
  const vitals = [job.positionType, pos?.itemNumber, pos?.division, pos?.section].filter(Boolean).join(" · ");
  const salary =
    pos?.salaryAmount != null
      ? formatCurrency(pos.salaryAmount)
      : null;
  const sgStep = [pos?.salaryGrade, pos?.salaryStep].filter(Boolean).join(" · ");

  return (
    <div className="space-y-6">
      {/* Enterprise page header (PageHeader) — shared anatomy across all views,
          with the labelled back affordance for detail pages */}
      <PageHeader
        back={{ label: "Back to Jobs", onClick: () => navigate("recruitment") }}
        eyebrow="Recruitment"
        title={job.title}
        titleAside={<JobStatusPill job={job} />}
        description={vitals || "-"}
        actions={
          <>
            <RefreshButton onRefresh={() => load(true)} />
            {canManageJobs && (
              <button type="button" className={ghostBtn} onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" aria-hidden />
                Edit
              </button>
            )}
            {canManageJobs && (
              <button type="button" className={ghostBadBtn} onClick={() => setDeleteOpen(true)}>
                <Trash2 className="h-4 w-4" aria-hidden />
                Delete
              </button>
            )}
          </>
        }
      />

      {/* 2026-11-25 officers pass — division scope context for officers. */}
      <DivisionScopeBanner />

      <Tabs
        variant="pill"
        value={tab}
        onValueChange={(v) => navigate("job", { id: String(id), tab: v })}
      >
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="pipeline">Pipeline</TabsTrigger>
          <TabsTrigger value="candidates">Candidates</TabsTrigger>
        </TabsList>

        {/* Overview */}
        <TabsContent value="overview">
          {/* The reference split (review workspace): content left, rail right,
              340px at lg widening to 400px at xl. */}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_400px]">
            <SectionCard bodyClassName="space-y-6" title="Posting description" icon={FileText} chipTone="plum">
              <RichSection heading="md" title="Brief description" html={job.briefDescriptionHtml} text={job.briefDescription} />
              <RichSection heading="md" title="Compensation package" html={job.compensationHtml} text={job.compensationPackage} />
              <RichSection heading="md" title="Other qualifications" html={job.otherQualificationsHtml} text={job.otherQualifications} />
              {!job.briefDescriptionHtml && !job.briefDescription && !job.compensationHtml && !job.compensationPackage && !job.otherQualificationsHtml && !job.otherQualifications && (
                <EmptyNote>No description published for this posting.</EmptyNote>
              )}
            </SectionCard>

            {/* Sticky summary */}
            <div className="space-y-5 self-start lg:sticky lg:top-6">
              <SectionCard title="Summary" icon={ClipboardList} chipTone="slate">
                {(
                  [
                    ["Vacancies", job.numberOfVacancy ?? "-", true],
                    ["Monthly salary", salary ?? "-", true],
                    ["SG · step", sgStep || "-", false],
                    ["Applications", apps.length, true],
                    ["Published", formatDate(job.publishDate), true],
                    [
                      "Deadline",
                      <span key="d" className={dl.overdue ? "text-[var(--bad)]" : undefined}>
                        {formatDate(job.deadlineDate)}
                        {dl.overdue ? " · closed" : ""}
                      </span>,
                      true,
                    ],
                    ["Processing", formatDate(job.processingDate), true],
                  ] as [string, React.ReactNode, boolean][]
                ).map(([label, value, num]) => (
                  <LedgerRow key={label} label={label} value={value} num={num} />
                ))}
              </SectionCard>

              {/* Mini pipeline — 2026-11-24b: the hand-typed hairline rows are
                  the shared LedgerRow now (string stage label · num count),
                  the same seam the Summary card above speaks. The per-row
                  StatusDot retired with the local re-type — LedgerRow's
                  string-typed label slot has no adornment position; the full
                  dot+glyph vocabulary stays on the Pipeline kanban tab. */}
              <SectionCard title="Pipeline" icon={SquareKanban} chipTone="amber">
                {PIPELINE_STAGES.map((stage) => (
                  <LedgerRow key={stage} label={stage} value={pipeline[stage].length} num />
                ))}
              </SectionCard>
            </div>
          </div>
        </TabsContent>

        {/* Pipeline — reference board: bordered columns with dot + label + count headers.
            Task 11 — the invitation send lives INSIDE the kanban: the
            Shortlisted column carries the per-posting composer pill (user
            direction), fanning out to THIS job's shortlist only.
            2026-11-24b — the composer's Video glyph rides the ghost button's
            quiet ink: blue fill is reserved for actions that COMMIT something
            (this pill only opens the composer). */}
        <TabsContent value="pipeline">
          {/* ReUI dnd board — Task 11's invitation send lives INSIDE the
              kanban via the column action: the Shortlisted column carries the
              per-posting composer pill (user direction), fanning out to THIS
              job's shortlist only. Dragging a card to another stage moves the
              application through the same guarded confirm as the other
              boards; click still opens the review workspace. */}
          <PipelineBoard
            rows={apps}
            // 2026-11-25 officers pass — without review.decide the board is
            // read-only: onStatusChange omitted → no drag handles at all, no
            // bulk invitation pill. Click still opens the dossier.
            onStatusChange={
              canDecide
                ? (id, status) =>
                    setQueue((q) =>
                      q
                        ? q.map((r) =>
                            r.id === id ? { ...r, status, stage: stageForStatus(status) } : r
                          )
                        : q
                    )
                : undefined
            }
            renderCard={renderPipelineCard}
            renderColumnAction={
              canDecide
                ? (stage) =>
                    stage === "Shortlisted" && shortlistedIds.length > 0 ? (
                      <button
                        type="button"
                        className={cn(ghostBtn, "w-full px-3 text-xs")}
                        aria-label={`Send interview invitations to all ${shortlistedIds.length} shortlisted applicants of this job`}
                        title={`Email every shortlisted applicant of this posting (${shortlistedIds.length})`}
                        onClick={() => setBulkInviteOpen(true)}
                      >
                        <Video className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="truncate">Send interview invitations ({shortlistedIds.length})</span>
                      </button>
                    ) : undefined
                : undefined
            }
          />
        </TabsContent>

        {/* Candidates — 2026-11-25 (user): the tab now speaks the SAME reui
            table anatomy as the review queue's list (DataLedger: sticky
            header, hairline rows, 70dvh cap) — the former AsideRow stack
            didn't match the tables on the rest of the page. The default
            BLUE profile avatars stay (the user's reference): the monogram
            is the app's avatar law everywhere now. */}
        <TabsContent value="candidates">
          {apps.length === 0 ? (
            <div className="dlg-card p-6 sm:p-10">
              <EmptyState
                icon={ClipboardList}
                title="No candidates yet"
                description="Applications appear here once candidates apply to this posting."
              />
            </div>
          ) : (
            <DataLedger
              columns={candidateColumns}
              data={apps}
              recordCount={apps.length}
              isLoading={queue === null}
              getRowId={(row) => String(row.id)}
              onRowClick={(row) => navigate("candidate", { id: String(row.applicantId) })}
              compactHiddenColumnIds={["dateApplied", "verdict"]}
              compactPinnedColumnId="candidate"
              compactColumnSizes={{ candidate: 190, status: 104 }}
              emptyMessage="Applications appear here once candidates apply to this posting."
            />
          )}
        </TabsContent>
      </Tabs>

      {/* Edit dialog */}
      <JobFormDialog open={editOpen} onOpenChange={setEditOpen} job={job} onSaved={() => void load(true)} />

      {/* Task 11 — per-posting interview invitation composer (shared
          NoticeFormDialog in bulk mode): fans out to the SHORTLISTED cohort
          of THIS posting only. A single-id cohort rides the single-notice
          endpoint (the dialog's own isBulk switch). */}
      {bulkInviteOpen && (
        <NoticeFormDialog
          applicationId={shortlistedIds[0] ?? 0}
          kind="interview"
          bulkIds={shortlistedIds}
          bulkContextLabel={job.title}
          onClose={() => setBulkInviteOpen(false)}
          onSent={() => void load(true)}
        />
      )}

      {/* Count-aware delete confirm (spec §6.2 / §7.10) */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this posting?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete “{job.title}”
              {apps.length > 0
                ? ` and its ${apps.length} linked application${apps.length === 1 ? "" : "s"} (including their PDS snapshots).`
                : "."}{" "}
              This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={cn(ghostBadModifier, "min-h-[44px] px-4 text-sm font-medium")}
              disabled={deleteBusy}
              onClick={(e) => {
                e.preventDefault();
                void deleteJob();
              }}
            >
              {deleteBusy ? "Deleting…" : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
