"use client";

// ============================================================================
// RMIS — Analytics (spec §7.13, `#/analytics`). ONE minimalist overview for
// BOTH staff roles (user directive 2026-12-01 — "too complicated and big —
// make it minimalist and user friendly while maintaining enterprise
// quality"):
//
//   1. ONE KPI funnel strip — a single card of six number-only cells
//      (applicant accounts → applicants applied → applications → in view →
//      shortlisted → rejected). The six sparkline cards are retired: the
//      numbers carry the funnel, the 30-day shape lives in the volume chart,
//      and the old Pipeline-conversion bar chart is retired with them (its
//      stage counts ARE the strip's in-view/shortlisted/rejected cells).
//   2. TWO charts — Applications per day (honest 30-day bucketing off the
//      queue rows) and the applicant-account mix ring (applied vs incomplete
//      vs complete-not-applied, summing to the center total).
//   3. ADMIN ONLY — System usage & security condensed to one dense tile grid
//      (accounts · staff tiers · active jobs · security counters) + the
//      Settings → Audit Log pointer. The two security sparklines are retired.
//
// Kept from the earlier passes: one PageHeader across all three states, the
// §13 board discipline via useBoardData (loud/silent + 30 s poll), the ui/
// chart kit mounts, and the honest volume bucketing. Evaluators see
// recruitment analytics only — usage/security is administrator territory.
// ============================================================================

import { useMemo } from "react";
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis,
} from "recharts";
import { Inbox, ChartPie as ChartPieIcon, ShieldCheck, TrendingUp } from "lucide-react";
import {
  Card,
} from "@/components/motion/card";
import {
  EmptyState, ErrorCard, PageHeader, RefreshButton, SectionCard, SkeletonRows, StatTile,
} from "@/components/ui/shell";
// The shadcn chart kit that ships with the reui c-chart-12 block (ChartContainer
// themes the series via --color-* vars; ChartTooltipContent is the shared
// tooltip card). ChartTooltip re-exports recharts' Tooltip under an alias —
// imported here as ChartTooltipPrimitive.
import {
  ChartContainer, ChartTooltip as ChartTooltipPrimitive, ChartTooltipContent, type ChartConfig,
} from "@/components/ui/chart";
import { fetchQueue, type QueueRow } from "@/lib/pipeline-board";
import { navigate } from "@/lib/router";
import { apiFetch, formatDate } from "@/lib/client";
import { useBoardData } from "@/lib/use-board-data";
import { useSession } from "@/components/session-provider";

type Stats = {
  byStatus: { status: string; count: number }[];
  totalApplications: number;
  /** DISTINCT applicants behind all applications. */
  applicantsApplied: number;
  pendingReview: number;
  shortlisted: number;
  rejected: number;
  // QA 2026-02: system/web usage + security counters (admin analytics).
  totalUsers?: number;
  admins?: number;
  evaluators?: number;
  applicants?: number;
  activeJobs?: number;
  needsAttention?: {
    failedLogins24h: number;
    deadlinesThisWeek: number;
    blockedUsers: number;
    incompleteProfiles: number;
  };
};

// QueueRow (the /api/evaluator/queue wire) lives in lib/pipeline-board.ts —
// the ONE client seam for every staff board (Task 81-b).

// ── Data-viz tokens (viz series + CSS vars) ─────────────────────────────────

const GRID = "var(--border)";
const TICK = { fontSize: 12, fill: "var(--stone)" };
const VIZ_1 = "var(--viz-1)"; // RMIS Electric Blue (lead series)
const VIZ_3 = "var(--viz-3)";
const VIZ_4 = "var(--viz-4)";

const INT = new Intl.NumberFormat("en");
const fmtInt = (value: number) => INT.format(Math.round(value));

// Applications-per-day area chart — series key "applications"; ChartContainer
// injects --color-applications as the stroke/fill token. The fill is the flat
// brand-500 wash (no decorative gradients — design-language §4).
const volumeConfig = {
  applications: { label: "Applications", color: VIZ_1 },
} satisfies ChartConfig;

// Account-mix donut — per-slice fills ride <Cell> off the data (the
// data-driven pattern of STAGE_VIZ on the old pipeline bars), so the config
// stays empty; the shared tooltip reads names + colors straight off the payload.
const statusConfig = {} satisfies ChartConfig;

/** The funnel strip's atom — eyebrow label over the tabular numeral. Numbers
 *  only (user 2026-12-01 minimalist pass): the trend story lives in the
 *  volume chart, not in six embedded sparklines. A missing counter renders a
 *  dash instead of a fake zero. */
function KpiCell({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="min-w-0">
      <p className="eyebrow truncate pt-0.5">{label}</p>
      <p className="num mt-2.5 text-[28px] font-medium leading-none tracking-[0.01em] text-ink">
        {value === undefined ? "-" : fmtInt(value)}
      </p>
    </div>
  );
}

export default function Analytics() {
  // QA 2026-02: evaluators see recruitment analytics only — the system usage
  // panel is administrator territory.
  const { user } = useSession();
  const isAdmin = user?.role === "ADMIN";
  // The §13 board discipline (loud/silent split + mount + 30 s poll) lives in
  // useBoardData; the two endpoints stay one all-or-nothing Promise.all. The
  // hook's clear-on-success law also lifts a stale ErrorCard once a silent
  // refetch succeeds.
  const { data, error, load } = useBoardData<{ stats: Stats; queue: QueueRow[] }>({
    fetch: async () => {
      const [stats, queue] = await Promise.all([
        apiFetch<Stats>("/api/admin/stats"),
        fetchQueue(),
      ]);
      return { stats, queue };
    },
    failureMessage: "Failed to load analytics",
    pollMs: 30_000,
  });
  const stats = data?.stats ?? null;
  const queue = data?.queue ?? null;

  const rows = useMemo(() => queue ?? [], [queue]);

  const volume = useMemo(() => {
    const buckets = new Map<string, number>();
    const today = new Date();
    for (let i = 29; i >= 0; i--) {
      const day = new Date(today);
      day.setDate(today.getDate() - i);
      buckets.set(day.toISOString().slice(0, 10), 0);
    }
    for (const r of rows) {
      const key = new Date(r.dateApplied);
      if (Number.isNaN(key.getTime())) continue;
      const k = key.toISOString().slice(0, 10);
      if (buckets.has(k)) buckets.set(k, (buckets.get(k) ?? 0) + 1);
    }
    return Array.from(buckets.entries()).map(([day, applications]) => ({
      day: formatDate(`${day}T00:00:00`).replace(/,.*/, ""),
      applications,
    }));
  }, [rows]);

  // Guard twin of the pipeline chart it replaced: an all-zero 30-day series
  // renders a collapsed axis, so the volume chart gates on the honest total.
  const volumeTotal = useMemo(() => volume.reduce((sum, d) => sum + d.applications, 0), [volume]);

  // Status distribution re-seated on the applicant-account mix. The three
  // live API counters partition the registered accounts: who has applied,
  // who hasn't finished their profile yet (Applicant isProfileComplete=
  // false), and the derived remainder who completed their profile but
  // haven't applied. Slices sum to the center total; zero-count slices are
  // dropped so the ring stays readable.
  const accounts = stats?.applicants ?? 0;
  const accountMix = useMemo(() => {
    const applied = stats?.applicantsApplied ?? 0;
    const notComplete = stats?.needsAttention?.incompleteProfiles ?? 0;
    const rest = Math.max(0, accounts - applied - notComplete);
    return [
      { name: "Applied", value: applied, color: VIZ_1 },
      { name: "Did not complete their profile yet", value: notComplete, color: VIZ_4 },
      { name: "Profile complete, not applied yet", value: rest, color: VIZ_3 },
    ].filter((s) => s.value > 0);
  }, [stats, accounts]);

  // Shared enterprise page header (PageHeader) — identical anatomy across all
  // three states (loaded / error / loading); Refresh uses the ONE shared
  // RefreshButton (it owns its own spin state).
  const header = (
    <PageHeader
      eyebrow="Insights"
      title="Analytics"
      description="Pipeline health, application volume, and account activity."
      actions={<RefreshButton onRefresh={() => load(true)} />}
    />
  );

  if (error) {
    return (
      <div className="space-y-6">
        {header}
        <ErrorCard
          title="Couldn't load analytics"
          description={error}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  if (!stats || queue === null) {
    return (
      <div className="space-y-6">
        {header}
        {/* Funnel-strip skeleton — the loaded geometry: one compact card of
            six label+numeral cells on the same grid step, then the two chart
            cards. SkeletonKpis is deliberately NOT used: it mounts the
            icon-chip KpiCard shell, while this page's loaded geometry is the
            bare strip — the raw grid mirrors it exactly so the swap-in is
            honest. */}
        <Card size="compact" className="gap-0 px-4 py-5" aria-hidden>
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 xl:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="space-y-2.5">
                <div className="skel h-3 w-16" />
                <div className="skel h-7 w-12" />
              </div>
            ))}
          </div>
        </Card>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <SkeletonRows rows={5} rowClassName="h-16 rounded-lg" />
          <SkeletonRows rows={5} rowClassName="h-16 rounded-lg" />
        </div>
        {isAdmin && <SkeletonRows rows={3} rowClassName="h-16 rounded-lg" />}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}

      {/* 1. KPI funnel strip (both roles) — ONE card, six number-only cells:
          registered accounts → applicants who applied → applications →
          pipeline stages. Read left-to-right it IS the funnel; the stage
          counts make the old pipeline-conversion bar chart redundant, and
          the trend story stays with the volume chart below. */}
      <Card size="compact" className="gap-0 px-4 py-5">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 xl:grid-cols-6">
          <KpiCell label="Applicant accounts" value={stats.applicants} />
          <KpiCell label="Applicants applied" value={stats.applicantsApplied} />
          <KpiCell label="Applications" value={stats.totalApplications} />
          <KpiCell label="In view" value={stats.pendingReview} />
          <KpiCell label="Shortlisted" value={stats.shortlisted} />
          <KpiCell label="Rejected" value={stats.rejected} />
        </div>
      </Card>

      {/* 2. The two charts — Applications per day (trend) beside the
            account-mix ring (mix), one row, stacked below lg. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard
          title="Applications per day"
          description="Last 30 days, from the applications page."
          icon={TrendingUp}
          chipTone="plum"
          className="h-full lg:flex lg:flex-col"
          bodyClassName="lg:flex lg:flex-1 lg:flex-col"
        >
          <div className="mt-2 lg:flex lg:flex-1 lg:flex-col lg:justify-center">
            {volumeTotal === 0 ? (
              <EmptyState icon={Inbox} tone="plum" title="No applications in the selected range" compact />
            ) : (
              // Same ui/chart mount as before: ChartContainer injects
              // --color-applications, the Area stroke reads it, and the
              // tooltip is the shared card.
              <ChartContainer config={volumeConfig} className="aspect-auto h-[200px] w-full">
                <AreaChart data={volume} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                  <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" tick={TICK} tickMargin={8} interval={6} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={TICK} axisLine={false} tickLine={false} />
                  <ChartTooltipPrimitive content={<ChartTooltipContent indicator="dot" />} />
                  <Area
                    type="monotone"
                    dataKey="applications"
                    stroke="var(--color-applications)"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4 }}
                    fill="var(--brand-500)"
                    fillOpacity={0.12}
                  />
                </AreaChart>
              </ChartContainer>
            )}
          </div>
        </SectionCard>

        <SectionCard
          title="Status distribution"
          description="Applicant accounts by application and profile status."
          icon={ChartPieIcon}
          chipTone="plum"
          className="h-full lg:flex lg:flex-col"
          bodyClassName="lg:flex lg:flex-1 lg:flex-col"
        >
          {accounts === 0 ? (
            <EmptyState icon={Inbox} tone="plum" title="No applicant accounts yet" compact />
          ) : (
            // minmax(0,1fr): the legend rows' nowrap labels must not floor
            // the 1fr track's auto minimum.
            <div className="mt-2 grid flex-1 grid-cols-1 items-center gap-6 sm:grid-cols-[180px_minmax(0,1fr)] lg:content-center">
              {/* Donut with centered total — the ring is the ACCOUNT mix,
                  the center the account count. */}
              <div className="relative mx-auto h-[180px] w-[180px]">
                <ChartContainer config={statusConfig} className="h-[180px] w-[180px]">
                  <PieChart>
                    <ChartTooltipPrimitive content={<ChartTooltipContent indicator="dot" />} />
                    <Pie
                      data={accountMix}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={56}
                      outerRadius={84}
                      paddingAngle={2}
                      cornerRadius={4}
                      strokeWidth={0}
                      startAngle={90}
                      endAngle={-270}
                    >
                      {accountMix.map((s) => (
                        <Cell key={s.name} fill={s.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ChartContainer>
                <div className="pointer-events-none absolute inset-0 grid place-items-center">
                  <div className="text-center">
                    <p className="num text-[26px] font-medium leading-none tracking-[0.01em] text-ink">
                      {accounts}
                    </p>
                    <p className="eyebrow mt-1">
                      Applicant accounts
                    </p>
                  </div>
                </div>
              </div>

              {/* Legend — total first, then the mix rows (dot + label +
                  count + share of all accounts) */}
              <ul className="space-y-2.5">
                <li className="flex items-center gap-2.5 border-b border-divider pb-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">
                    Total applicant accounts
                  </span>
                  <span className="num font-medium text-ink">{accounts}</span>
                </li>
                {accountMix.map((s) => (
                  <li key={s.name} className="flex items-center gap-2.5 text-sm">
                    <span
                      aria-hidden
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: s.color }}
                    />
                    <span className="min-w-0 flex-1 truncate text-stone">{s.name}</span>
                    <span className="num font-medium text-ink">{s.value}</span>
                    <span className="num w-12 text-right text-xs text-stone">
                      {accounts > 0 ? `${Math.round((s.value / accounts) * 100)}%` : "0%"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </SectionCard>
      </div>

      {/* 3. System usage & security (admin only, QA 2026-02) — condensed to
            ONE dense tile grid (user 2026-12-01 minimalist pass): accounts,
            staff tiers, active jobs and the security counters side by side.
            Role tiles deliberately omit "Applicants" — the funnel strip heads
            the page. */}
      {isAdmin && (
        <SectionCard
          title="System usage & security"
          description="Web usage and security signals for the RMIS deployment"
          icon={ShieldCheck}
          chipTone="emerald"
        >
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {(
              [
                ["Registered accounts", stats?.totalUsers],
                ["Administrators", stats?.admins],
                ["Evaluators", stats?.evaluators],
                ["Active jobs", stats?.activeJobs],
                ["Blocked accounts", stats?.needsAttention?.blockedUsers],
                ["Failed logins · 24h", stats?.needsAttention?.failedLogins24h],
                ["Incomplete profiles", stats?.needsAttention?.incompleteProfiles],
              ] as [string, number | undefined][]
            ).map(([label, value]) => (
              // Cloud dlg-card tiles (not white-on-white) so each metric
              // reads as a distinct inset inside the white card — the
              // shared StatTile at the dense inset step.
              <StatTile key={label} dense label={label} value={value ?? "-"} />
            ))}
          </div>
          <p className="mt-4 text-[13px] leading-relaxed text-stone">
            Recent system activity and the full security/audit log live in{" "}
            {/* text-metric-blue — the TEXT-role brand token (--primary is
                the bright graphics-role blue, the wrong step for body copy). */}
            <button
              type="button"
              onClick={() => navigate("settings", { tab: "audit" })}
              className="focus-ring inline-flex items-center rounded px-1 font-medium text-metric-blue transition-colors hover:bg-fog"
            >
              Settings → Audit Log
            </button>{" "}
            (administrators only).
          </p>
        </SectionCard>
      )}
    </div>
  );
}
