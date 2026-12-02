"use client";

// ============================================================================
// RMIS — Admin dashboard (spec §7.12, `#/operations`). Needs-attention KPI
// tiles (total headline), the compact Audit Log + Email Notices tables, and
// the aside (Active recruitment + Recent activity). Data: /api/admin/stats +
// /api/jobs + /api/admin/audit-logs + /api/admin/email; 30 s silent poll +
// focus refresh.
//
// Enterprise consistency pass (user: "the admin dashboard ui is inconsistent
// to the rest of the system"): every surface now speaks the post-Task-17
// language — white bordered rounded-2xl blocks + hairline row rules, the same
// anatomy as the beui roster/tables and the SectionCard family on Analytics.
//
// Task 47 (user): the right Overview aside (Applicants / Active jobs /
// Applications / Shortlisted counters, the "Open Analytics" button and the
// System signals recap) is RETIRED — those numbers already live on Analytics
// and the Needs-attention ledger. Active recruitment + Recent activity MOVE
// into the aside as the replacement. The freed main-column space carries the
// compact Audit Log table and, below it, the Email Notices table — both the
// EXACT c-table-9 anatomy of the Settings tabs (Frame › FramePanel p-0 ›
// ui/table; Avatar + Badge + mono target + right time), sharing the badge
// vocabulary through ui/log-badges so the two surfaces cannot drift. Rows
// navigate to the full Settings control surfaces (search / filters / trace
// modals live there); the dashboard tables are the at-a-glance mirrors fed by
// the newest 8 rows of the same APIs.
//
// 2026-11-24 enterprise-minimal alignment pass: aside lists remount on Frame ›
// FramePanel, the CTA comes from ui/buttons, section titles step to card-heading.
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import { Briefcase, Clock, Inbox, Mail, ScrollText } from "lucide-react";
import {
  AsideRow, EmptyState, ErrorCard, Monogram, nameInitials, PageHeader, RefreshButton, SkeletonRows, StatCell, StatLedger,
  StatLedgerSkeleton, StatusPill,
} from "@/components/ui/shell";
import { apiFetch, deadlineState, errorMessage, formatDate, formatDateTime, fullName, humanize, timeAgo } from "@/lib/client";
import { navigate } from "@/lib/router";
import { stageForStatus, PIPELINE_STAGES } from "@/lib/status";
import { STAGE_VIZ } from "@/lib/status-ui";
import { useSilentPoll } from "@/lib/use-silent-poll";
import { useAuditLive } from "@/lib/use-audit-live";
import { ctaBtn, sectionGhostBtn } from "@/components/ui/buttons";
import { Badge } from "@/components/reui/badge";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { auditBadgeVariant, auditInitials, emailBadgeVariant, emailInitials } from "@/components/ui/log-badges";
import { LivePill } from "@/components/ui/live-pill";

type Stats = {
  totalUsers: number;
  admins: number;
  applicants: number;
  evaluators: number;
  activeJobs: number;
  totalApplications: number;
  pendingReview: number;
  shortlisted: number;
  rejected: number;
  byStatus: { status: string; count: number }[];
  recent: {
    id: number;
    status: string;
    dateApplied: string;
    applicant: { id: number; firstName: string | null; lastName: string | null };
    jobId: number;
    jobTitle: string;
    positionTitle: string | null;
  }[];
  needsAttention: {
    failedLogins24h: number;
    deadlinesThisWeek: number;
    blockedUsers: number;
    incompleteProfiles: number;
  };
};

type JobRow = {
  id: number;
  title: string;
  positionType: string | null;
  numberOfVacancy: number | null;
  deadlineDate: string | null;
  publishedAt: string;
  isActive: boolean;
  applicationCount: number;
  position: { division: string | null } | null;
};

/** Wire of GET /api/admin/audit-logs (only the fields the compact table
    draws — the full wire carries filters/summary the dashboard doesn't use). */
type AuditEvent = {
  id: number;
  timestamp: string;
  userLabel: string | null;
  userRole: string | null;
  action: string;
  description: string | null;
  avatarUrl?: string | null;
};

/** Wire of GET /api/admin/email (the EmailLog delivery ledger). */
type EmailNotice = {
  id: number;
  to: string;
  subject?: string;
  message?: string;
  status: string;
  error: string | null;
  createdAt: string;
};

/** Dashboard tables are snapshots — the newest N rows of each log. */
const LOG_ROWS = 8;

/** Tiny stacked pipeline bar for the stat card aside — built only from byStatus
    wire data; stage colors come straight from the imported STAGE_VIZ map
    (same tokens as the analytics funnel — the old local alias is retired). */
function PipelineSpark({ byStatus }: { byStatus: { status: string; count: number }[] }) {
  const buckets = PIPELINE_STAGES.map((stage) => ({
    stage,
    count: byStatus.reduce((sum, d) => (stageForStatus(d.status) === stage ? sum + d.count : sum), 0),
  }));
  const total = buckets.reduce((sum, b) => sum + b.count, 0);
  if (total === 0) return null;
  return (
    // rounded-full: with a single populated stage the old square bar read as a
    // stray blue dash on the numeral baseline — capped ends make it a bar.
    <span className="flex h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-fog" aria-hidden>
      {buckets.map((b) =>
        b.count > 0 ? (
          <span
            key={b.stage}
            style={{ width: `${(b.count / total) * 100}%`, background: STAGE_VIZ[b.stage] }}
          />
        ) : null
      )}
    </span>
  );
}

export default function CommandCenter() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [jobs, setJobs] = useState<JobRow[] | null>(null);
  const [audit, setAudit] = useState<AuditEvent[] | null>(null);
  const [email, setEmail] = useState<EmailNotice[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setError(null);
    try {
      const [s, j, a, m] = await Promise.all([
        apiFetch<Stats>("/api/admin/stats"),
        apiFetch<JobRow[]>("/api/jobs?limit=50"),
        apiFetch<{ data: AuditEvent[] }>(`/api/admin/audit-logs?page=1&pageSize=${LOG_ROWS}`),
        apiFetch<{ logs: EmailNotice[] }>(`/api/admin/email?limit=${LOG_ROWS}`),
      ]);
      setStats(s);
      setJobs(j);
      setAudit(a.data);
      setEmail(m.logs);
    } catch (e) {
      if (!silent) setError(errorMessage(e, "Failed to load the dashboard"));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // 30s silent poll + refetch-on-focus — the ONE shared polling hook.
  useSilentPoll({ intervalMs: 30_000, load });

  // 2026-11-25 realtime pass — the compact Audit Log is LIVE: the audit-hub
  // socket fires a debounced silent refetch the instant a row lands
  // (user QA: "make the mini audit log on the dashboard of the admin live
  // or realtime so that i can see the live updates"). The 30s poll above
  // stays as the outage fallback; the Live chip speaks the connection truth.
  const { live: auditLive } = useAuditLive(() => void load(true));

  const activeJobs = useMemo(() => (jobs ?? []).filter((j) => j.isActive).slice(0, 6), [jobs]);
  const attentionTotal = stats
    ? stats.pendingReview +
      stats.needsAttention.deadlinesThisWeek +
      stats.needsAttention.incompleteProfiles +
      stats.needsAttention.failedLogins24h
    : 0;

  // Shared enterprise page header (PageHeader) — identical anatomy on every
  // workspace view across all roles (Task 35 layout refactor). Refresh uses
  // the ONE shared RefreshButton (it owns its own spin state).
  const header = (
    <PageHeader
      eyebrow="Operations"
      title="Dashboard"
      description="Live operational snapshot of recruitment, pipeline health, and system activity."
      actions={<RefreshButton onRefresh={() => load(true)} />}
    />
  );

  if (error) {
    return (
      <div className="space-y-6">
        {header}
        <ErrorCard
          title="Couldn't load the dashboard"
          description={error}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  if (!stats || jobs === null || audit === null || email === null) {
    return (
      <div className="space-y-6">
        {header}
        <StatLedgerSkeleton />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <SkeletonRows rows={2} rowClassName="h-6 w-40" />
            <SkeletonRows rows={5} rowClassName="h-16 rounded-lg" />
            <SkeletonRows rows={5} rowClassName="h-16 rounded-lg" />
          </div>
          {/* Aside skeleton mirrors the real two-panel geometry: each panel is
              the same Frame › FramePanel mount with three row-height bars. */}
          <div className="space-y-3" aria-hidden>
            {[0, 1].map((panel) => (
              <Frame key={panel} spacing="xs">
                <FramePanel className="p-0!">
                  <SkeletonRows rows={3} rowClassName="h-16" />
                </FramePanel>
              </Frame>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* min-w-0: table meta text must not widen the auto track on phones */}
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {/* Needs attention */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-card-heading text-ink">Needs attention</h2>
              <span className="text-xs text-stone">
                <span className="num">{attentionTotal}</span> item{attentionTotal === 1 ? "" : "s"} across the board
              </span>
            </div>
            {/* Institutional stat ledger (shared StatLedger): one white band,
                hairline gaps, the numbers carry the hierarchy — no boxed
                cards, no icon chips. */}
            <StatLedger>
              <StatCell
                label="Awaiting review"
                value={stats.pendingReview}
                hint="Open →"
                onClick={() => navigate("review-queue")}
                aside={<PipelineSpark byStatus={stats.byStatus} />}
              />
              <StatCell
                label="Deadlines this week"
                value={stats.needsAttention.deadlinesThisWeek}
                hint="Open →"
                onClick={() => navigate("recruitment")}
              />
              <StatCell
                label="Incomplete profiles"
                value={stats.needsAttention.incompleteProfiles}
                hint="Open →"
                onClick={() => navigate("candidates", { status: "incomplete" })}
              />
              <StatCell
                label="Failed logins"
                value={stats.needsAttention.failedLogins24h}
                hint="Last 24 h · Open →"
                onClick={() => navigate("settings", { tab: "audit" })}
              />
            </StatLedger>
          </section>

          {/* Audit log — the compact mirror of the Settings Audit Log table
              (Task 47): the exact c-table-9 anatomy (Frame › FramePanel p-0 ›
              Table; Avatar + Action Badge + mono Target + right Time), the
              newest 8 events. Rows hand off to the full Settings control
              surface — search, filters, and the per-event trace modals live
              there; this table is the at-a-glance stream. */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-card-heading text-ink">Audit log</h2>
                <LivePill live={auditLive} />
              </div>
              {/* Section-header action pills use the pointer-first compact
                  sectionGhostBtn (36px visual on fine pointers, 40px + tap-44
                  halo on touch) — the full 44px ghostBtn stays reserved for
                  page-level action rows. Same recipe on the Email notices and
                  Active recruitment headers below. */}
              <button type="button" className={sectionGhostBtn} onClick={() => navigate("settings", { tab: "audit" })}>
                View all
              </button>
            </div>
            <Frame spacing="xs">
              <FramePanel className="p-0!">
                {/* overflow-x-auto: at the ⅔ column width the four columns
                    just fit — on phones the table scrolls instead of
                    clipping the right-hand Time column (the audit-table
                    scroll pattern). */}
                {/* Column-width pass (user QA 2026-11-26): lg+ table-fixed
                    proportional tracks matching the Settings audit ledger —
                    cells use the available width on desktop. */}
                <div className="overflow-x-auto">
                <Table className="lg:table-fixed">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="lg:w-[26%]">User</TableHead>
                      <TableHead className="lg:w-[17%]">Action</TableHead>
                      <TableHead>Target</TableHead>
                      <TableHead className="text-right lg:w-[96px]">Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {audit.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4}>
                          <EmptyState icon={ScrollText} tone="plum" title="No audit events yet" compact />
                        </TableCell>
                      </TableRow>
                    ) : (
                      audit.map((r) => (
                        <TableRow
                          key={r.id}
                          tabIndex={0}
                          aria-label={`Open in the full Audit Log: ${humanize(r.action)}`}
                          title="Open the full Audit Log"
                          onClick={() => navigate("settings", { tab: "audit" })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              navigate("settings", { tab: "audit" });
                            }
                          }}
                          className="cursor-pointer transition-colors hover:bg-fog/60 focus-ring"
                        >
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <Avatar size="sm">
                                {r.avatarUrl ? <AvatarImage src={r.avatarUrl} alt={r.userLabel ?? "System"} /> : null}
                                <AvatarFallback>{auditInitials(r.userLabel)}</AvatarFallback>
                              </Avatar>
                              <span
                                className="min-w-0 max-w-[110px] flex-1 truncate text-sm font-medium sm:max-w-[170px] lg:max-w-none"
                                title={r.userLabel ?? "System"}
                              >
                                {r.userLabel ?? "System"}
                                {r.userRole ? (
                                  <span className="ml-1.5 text-xs text-stone">{r.userRole}</span>
                                ) : null}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={auditBadgeVariant(r.action)} size="sm" className="max-w-full">
                              <span className="max-w-[140px] truncate lg:max-w-full" title={humanize(r.action)}>
                                {humanize(r.action)}
                              </span>
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            <span
                              className="block max-w-[140px] truncate sm:max-w-[230px] lg:max-w-full"
                              title={r.description ?? undefined}
                            >
                              {r.description ?? "-"}
                            </span>
                          </TableCell>
                          <TableCell
                            className="num text-stone whitespace-nowrap text-right text-sm"
                            title={formatDateTime(r.timestamp)}
                          >
                            {timeAgo(r.timestamp)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
                </div>
              </FramePanel>
            </Frame>
          </section>

          {/* Email notices — the compact mirror of the Settings Email Notices
              delivery ledger (Task 47): Recipient monogram · Status Badge ·
              mono Subject · right When, the newest 8 deliveries. Rows hand
              off to the Settings tab, where the delivery traces live. */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-card-heading text-ink">Email notices</h2>
              <button type="button" className={sectionGhostBtn} onClick={() => navigate("settings", { tab: "email" })}>
                View all
              </button>
            </div>
            <Frame spacing="xs">
              <FramePanel className="p-0!">
                <div className="overflow-x-auto">
                <Table className="lg:table-fixed">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="lg:w-[26%]">Recipient</TableHead>
                      <TableHead className="lg:w-[18%]">Status</TableHead>
                      <TableHead>Subject</TableHead>
                      <TableHead className="text-right lg:w-[110px]">When</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {email.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4}>
                          <EmptyState icon={Mail} tone="emerald" title="No email deliveries yet" compact />
                        </TableCell>
                      </TableRow>
                    ) : (
                      email.map((l) => (
                        <TableRow
                          key={l.id}
                          tabIndex={0}
                          aria-label={`Open in Email Notices: ${l.subject ?? l.message ?? l.to}`}
                          title="Open Email Notices"
                          onClick={() => navigate("settings", { tab: "email" })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              navigate("settings", { tab: "email" });
                            }
                          }}
                          className="cursor-pointer transition-colors hover:bg-fog/60 focus-ring"
                        >
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <Avatar size="sm">
                                <AvatarFallback>{emailInitials(l.to)}</AvatarFallback>
                              </Avatar>
                              <span
                                className="min-w-0 max-w-[120px] flex-1 truncate font-mono text-sm sm:max-w-[200px] lg:max-w-none"
                                title={l.to}
                              >
                                {l.to}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={emailBadgeVariant(l.status)} size="sm" className="max-w-full">
                              {humanize(l.status)}
                            </Badge>
                            {l.error ? (
                              <p className="mt-1 max-w-[140px] truncate text-xs text-stone lg:max-w-full" title={l.error}>
                                {l.error}
                              </p>
                            ) : null}
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            <span
                              className="block max-w-[140px] truncate sm:max-w-[220px] lg:max-w-full"
                              title={l.subject ?? l.message ?? undefined}
                            >
                              {l.subject ?? l.message ?? "—"}
                            </span>
                          </TableCell>
                          <TableCell
                            className="num text-stone whitespace-nowrap text-right text-sm"
                            title={formatDateTime(l.createdAt)}
                          >
                            {timeAgo(l.createdAt)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
                </div>
              </FramePanel>
            </Frame>
          </section>
        </div>

        {/* Aside — Active recruitment + Recent activity (Task 47: moved here
            from the main column as the replacement for the retired Overview
            aside). self-start + sticky keeps the shorter stack pinned while
            the tables scroll beside it. */}
        <aside className="space-y-6 self-start lg:sticky lg:top-6">
          {/* Active recruitment */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-card-heading text-ink">Active recruitment</h2>
              <button type="button" className={sectionGhostBtn} onClick={() => navigate("recruitment")}>
                View all
              </button>
            </div>
            <Frame spacing="xs">
              <FramePanel className="p-0!">
                {activeJobs.length === 0 ? (
                  <div className="p-6 sm:p-8">
                    <EmptyState
                      icon={Briefcase}
                      title="No active job postings right now"
                      description="Publish a posting in recruitment to start receiving applications."
                      action={
                        <button type="button" className={ctaBtn} onClick={() => navigate("recruitment")}>
                          Open recruitment
                        </button>
                      }
                    />
                  </div>
                ) : (
                  // Same container anatomy as the page's two tables above:
                  // Frame › FramePanel p-0, hairline row rules on the panel.
                  // Rows are the shared AsideRow primitive (ui/shell) — the ONE
                  // clickable hairline list row (44px target, fog hover,
                  // tap-44 halo, gap-y-2 stack; both aside lists previously
                  // re-typed the anatomy by hand, drifting gap-y).
                  activeJobs.map((j) => {
                    const dl = deadlineState(j.deadlineDate);
                    const urgent = !dl.overdue && dl.closingSoon;
                    return (
                      <AsideRow key={j.id} onClick={() => navigate("job", { id: String(j.id) })}>
                        {/* Task 47 — the row now lives ONLY in the narrow aside
                            (⅓ column), so the two-line stack is permanent: the
                            title owns line one, the trailing deadline + count
                            group owns line two. The old sm:basis-0 one-line
                            return squeezed the title to a 4-char stub at
                            desktop widths. */}
                        <div className="min-w-0 flex-1 basis-full">
                          <p className="truncate text-sm font-medium text-ink">{j.title}</p>
                          <p className="mt-0.5 truncate text-xs text-stone">
                            {[j.positionType, j.position?.division].filter(Boolean).join(" · ") || "-"}
                          </p>
                        </div>
                        <div className="flex w-full min-w-0 items-center justify-between gap-3">
                          <span
                            className={`num inline-flex shrink-0 items-center gap-1.5 text-xs ${
                              dl.overdue ? "text-[var(--bad)]" : urgent ? "text-bad" : "text-stone"
                            }`}
                          >
                            {urgent ? <Clock className="h-3.5 w-3.5" aria-hidden /> : null}
                            {dl.overdue ? "Closed" : `Deadline ${formatDate(j.deadlineDate)}`}
                          </span>
                          <StatusPill
                            variant="neutral"
                            status={`${j.applicationCount} application${j.applicationCount === 1 ? "" : "s"}`}
                            className="num"
                          />
                        </div>
                      </AsideRow>
                    );
                  })
                )}
              </FramePanel>
            </Frame>
          </section>

          {/* Recent activity */}
          <section className="space-y-3">
            <h2 className="font-display text-card-heading text-ink">Recent activity</h2>
            <Frame spacing="xs">
              <FramePanel className="p-0!">
                {stats.recent.length === 0 ? (
                  <div className="p-6 sm:p-8">
                    <EmptyState
                      icon={Inbox}
                      title="No applications yet"
                      description="Recent applications will appear here as candidates apply."
                      compact
                    />
                  </div>
                ) : (
                  stats.recent.map((r) => {
                    const position = r.positionTitle || r.jobTitle;
                    return (
                      <AsideRow
                        key={r.id}
                        onClick={() => navigate("candidate", { id: String(r.applicant.id) })}
                      >
                        <span aria-hidden="true" className="contents">
                          <Monogram size={28} className="rounded-full">{nameInitials(fullName(r.applicant))}</Monogram>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{fullName(r.applicant)}</p>
                          {/* Position and date render as separate nodes so the
                              date wears tabular numerals (num) — the old single
                              joined string flattened it into one text run. */}
                          <p className="mt-0.5 truncate text-xs text-stone">
                            {position}
                            {position && " · "}
                            <span className="num">{formatDate(r.dateApplied)}</span>
                          </p>
                        </div>
                        <StatusPill status={r.status} />
                      </AsideRow>
                    );
                  })
                )}
              </FramePanel>
            </Frame>
          </section>
        </aside>
      </div>
    </div>
  );
}
