// ============================================================================
// RMIS — GET /api/admin/stats (ADMIN, spec §6.6)
// Dashboard counts + status distribution (status.ts normalization in memory)
// + 8 most recent applications + Needs-Attention tiles.
// Task 39 — adds `trends`: 30-day honest series for the analytics page's BEUI
// sparkline cards. ALL series are real: intake is bucketed from
// Application.dateApplied (complete history), stage entries from the
// APPLICATION_STATUS_CHANGED audit trail (the transition record RMIS keeps),
// and the admin security series from LOGIN_SUCCESS / LOGIN_FAILED audit rows.
// Task 47 (analytics rework) — adds the applicant-account funnel heads:
// `applicantsApplied` (the DISTINCT applicants behind all applications) plus
// cumulative accounts / first-application series so the two new analytics
// stat cards sit on real history, like the rest of the row.
// The route stays reachable for EVALUATOR (the analytics view calls it for
// both roles — role-policy on the route governs access, as before).
// ============================================================================

import { db } from "@/lib/db";
import { handleApi, ok } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import {
  divisionScopeFor,
  scopedApplicationsFilter,
  scopedApplicantFilter,
  scopedJobFilter,
} from "@/lib/division-scope";
import { getStatusMeta, stageForStatus, isRejectedStatus } from "@/lib/status";

export const dynamic = "force-dynamic";

// Derived from the stage vocabulary (audit 2026-10-22 — was a hand-maintained
// status Set that silently drifted from stageForStatus).
function isPendingReviewStatus(raw: string): boolean {
  return raw === "" || stageForStatus(raw) === "Applied" || stageForStatus(raw) === "Under Review";
}

// ── Task 39 — 30-day trend series for the analytics sparklines ─────────────
// One entry per day, oldest → newest, always length 30 (zero-filled days).
const TREND_DAYS = 30;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** 0 = today, TREND_DAYS-1 = oldest day inside the window. */
function dayIndex(d: Date, todayStart: Date): number {
  return Math.round((todayStart.getTime() - startOfDay(d).getTime()) / 86_400_000);
}

function zeroSeries(): number[] {
  return new Array<number>(TREND_DAYS).fill(0);
}

/** Bucket dated rows into the 30-day window (out-of-window rows dropped). */
function bucketByDay(dates: Date[], todayStart: Date): number[] {
  const series = zeroSeries();
  for (const d of dates) {
    const idx = dayIndex(d, todayStart);
    if (idx >= 0 && idx < TREND_DAYS) series[TREND_DAYS - 1 - idx] += 1;
  }
  return series;
}

/** Running sum across the window — a cumulative line reads best at spark size
 *  and makes the delta badge mean "growth inside the window". */
function cumulative(daily: number[]): number[] {
  let sum = 0;
  return daily.map((v) => (sum += v));
}

/** "Application 12 status changed: Applied → Under Review (reason: …)" →
 *  "Under Review". The arrow target is the ONLY machine-readable record of
 *  where a transition landed (status itself holds just the current value). */
function statusChangeTarget(description: string | null): string | null {
  if (!description) return null;
  const m = /→\s*([^(]+?)(?:\s*\(|$)/.exec(description);
  return m ? m[1].trim() : null;
}

export const GET = handleApi(async (req: Request) => {
  const user = await requireRouteAccess(req, "admin/stats", "GET");
  // Division-scoped officers (2026-11-25): every recruitment KPI (jobs,
  // applications, applicants, trends) narrows to the account's division.
  // The account-SECURITY tiles (blocked users, failed logins) stay global —
  // they carry no applicant/job data, and the officer capability set
  // (jobs.view/queue.view/dossier.view/candidates.view) does not include
  // analytics.view, so this scoping is defense-in-depth for future roles.
  const scope = divisionScopeFor(user);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekEnd = new Date(startOfToday.getTime() + 7 * 24 * 3600 * 1000);
  const dayAgo = new Date(now.getTime() - 24 * 3600 * 1000);
  // Task 39 — sparkline window: the last 30 days INCLUDING today.
  const windowStart = new Date(startOfToday);
  windowStart.setDate(windowStart.getDate() - (TREND_DAYS - 1));

  const [
    totalUsers,
    admins,
    applicants,
    evaluators,
    activeJobs,
    statusRows,
    recent,
    failedLogins24h,
    deadlinesThisWeek,
    blockedUsers,
    incompleteProfiles,
    // Task 47 — one full application scan (small table) feeds the intake
    // window, the total count AND the distinct/first-applied series.
    allApplications,
    // Applicant account creation dates — the accounts trend series.
    applicantAccountRows,
    statusChangeLogs,
    loginLogs,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { role: "ADMIN" } }),
    db.user.count({ where: { role: "APPLICANT" } }),
    db.user.count({ where: { role: { notIn: ["ADMIN", "APPLICANT"] } } }),
    // NOTE: `publishedAt` is non-nullable in this normalized schema (defaults to
    // now()), so the spec's "publishedAt not null" predicate is vacuous here.
    // State-registry pass 2026-11-23 — "active jobs" requires status = PUBLISHED
    // (aligned with the public board and the apply gate): a PENDING
    // Save-as-later draft no longer inflates the KPI.
    db.jobPosting.count({
      where: {
        status: "PUBLISHED",
        OR: [{ deadlineDate: null }, { deadlineDate: { gte: startOfToday } }],
        ...(scope ? scopedJobFilter(scope) : {}),
      },
    }),
    db.application.findMany({
      select: { status: true },
      ...(scope ? { where: scopedApplicationsFilter(scope) } : {}),
    }),
    db.application.findMany({
      orderBy: { dateApplied: "desc" },
      take: 8,
      ...(scope ? { where: scopedApplicationsFilter(scope) } : {}),
      include: {
        applicant: { select: { id: true, firstName: true, lastName: true } },
        job: {
          select: {
            id: true,
            title: true,
            position: { select: { id: true, positionTitle: true } },
          },
        },
      },
    }),
    db.auditLog.count({ where: { action: "LOGIN_FAILED", timestamp: { gte: dayAgo } } }),
    // State-registry pass 2026-11-23 — same PUBLISHED alignment for the
    // deadlines-this-week series (a draft with a date is not an upcoming
    // deadline; the board never showed it).
    db.jobPosting.count({
      where: {
        status: "PUBLISHED",
        deadlineDate: { gte: startOfToday, lte: weekEnd },
        ...(scope ? scopedJobFilter(scope) : {}),
      },
    }),
    db.user.count({ where: { blocked: true } }),
    db.applicant.count({
      where: {
        isProfileComplete: false,
        ...(scope ? scopedApplicantFilter(scope) : {}),
      },
    }),
    // Task 39/47 trend sources — every application (applicantId + dateApplied
    // covers intake, the total and the first-applied series), applicant
    // account creation dates, the stage-entry audit trail, and the security
    // series.
    db.application.findMany({
      select: { applicantId: true, dateApplied: true },
      ...(scope ? { where: scopedApplicationsFilter(scope) } : {}),
    }),
    db.user.findMany({
      where: {
        role: "APPLICANT",
        // Accounts trend for scoped officers: only accounts behind
        // applicants who applied to the division's postings.
        ...(scope ? { applicant: scopedApplicantFilter(scope) } : {}),
      },
      select: { createdAt: true },
    }),
    db.auditLog.findMany({
      where: {
        action: "APPLICATION_STATUS_CHANGED",
        timestamp: { gte: windowStart },
      },
      select: { timestamp: true, description: true },
    }),
    db.auditLog.findMany({
      where: {
        action: { in: ["LOGIN_SUCCESS", "LOGIN_FAILED"] },
        timestamp: { gte: windowStart },
      },
      select: { timestamp: true, action: true },
    }),
  ]);

  const totalApplications = allApplications.length;
  // Task 39 intake window — applications dated inside the 30-day window.
  const windowApplications = allApplications.filter((a) => a.dateApplied >= windowStart);

  // ── Status distribution (in-memory normalization of mixed spellings) ──────
  const byStatusMap = new Map<string, number>();
  let pendingReview = 0;
  let shortlisted = 0;
  let rejected = 0;
  for (const row of statusRows) {
    const raw = row.status ?? "";
    const label = getStatusMeta(raw === "" ? null : raw).label;
    byStatusMap.set(label, (byStatusMap.get(label) ?? 0) + 1);
    if (isPendingReviewStatus(raw)) pendingReview += 1;
    if (stageForStatus(raw === "" ? null : raw) === "Shortlisted") shortlisted += 1;
    if (isRejectedStatus(raw)) rejected += 1;
  }
  const byStatus = Array.from(byStatusMap.entries())
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));

  // ── Task 39 trend series (all real, all 30-day windows, oldest → newest) ──
  const intakeDaily = bucketByDay(
    windowApplications.map((a) => a.dateApplied),
    startOfToday
  );
  // Applications on file at the END of each day: everything before the window
  // plus the running intake — the honest line behind "Total applications".
  const applicationsCumulative = cumulative(intakeDaily);
  if (applicationsCumulative.length > 0) {
    const before = Math.max(0, totalApplications - windowApplications.length);
    for (let i = 0; i < applicationsCumulative.length; i++) {
      applicationsCumulative[i] += before;
    }
  }

  // Task 47 — applicant-account funnel heads. `applicantsApplied` counts the
  // DISTINCT applicants behind every application; the two new cumulative
  // series follow the same pre-window base + running growth recipe as
  // applicationsCumulative, so the delta badges all mean "growth inside the
  // window" (an account created or a first application landed).
  const applicantsApplied = new Set(allApplications.map((a) => a.applicantId)).size;

  // First application per applicant — the day an applicant "applied".
  const firstAppliedByApplicant = new Map<number, Date>();
  for (const a of allApplications) {
    const prev = firstAppliedByApplicant.get(a.applicantId);
    if (!prev || a.dateApplied < prev) firstAppliedByApplicant.set(a.applicantId, a.dateApplied);
  }
  const firstAppliedDates = Array.from(firstAppliedByApplicant.values());
  const appliedBase = firstAppliedDates.filter((d) => d < windowStart).length;
  const applicantsAppliedCumulative = cumulative(
    bucketByDay(
      firstAppliedDates.filter((d) => d >= windowStart),
      startOfToday
    )
  ).map((v) => v + appliedBase);

  const accountDates = applicantAccountRows.map((u) => u.createdAt);
  const accountsBase = accountDates.filter((d) => d < windowStart).length;
  const accountsCumulative = cumulative(
    bucketByDay(
      accountDates.filter((d) => d >= windowStart),
      startOfToday
    )
  ).map((v) => v + accountsBase);

  // Stage entries — audit rows whose description ends "… → <Status>". A move
  // into "Under Review" is an in-view entry; Shortlisted and the rejected
  // spellings bucket their own cards. Moves back to "Applied" are reverts and
  // deliberately feed nothing (the stage cards count ENTRIES, not churn).
  const inViewEntries = zeroSeries();
  const shortlistedEntries = zeroSeries();
  const rejectedEntries = zeroSeries();
  for (const log of statusChangeLogs) {
    const idx = dayIndex(log.timestamp, startOfToday);
    if (idx < 0 || idx >= TREND_DAYS) continue;
    const target = statusChangeTarget(log.description);
    if (!target) continue;
    const slot = TREND_DAYS - 1 - idx;
    if (stageForStatus(target) === "Under Review") inViewEntries[slot] += 1;
    else if (stageForStatus(target) === "Shortlisted") shortlistedEntries[slot] += 1;
    else if (isRejectedStatus(target)) rejectedEntries[slot] += 1;
  }

  // Admin security strip — daily successful vs failed sign-ins.
  const loginsDaily = bucketByDay(
    loginLogs.filter((l) => l.action === "LOGIN_SUCCESS").map((l) => l.timestamp),
    startOfToday
  );
  const failedLoginsDaily = bucketByDay(
    loginLogs.filter((l) => l.action === "LOGIN_FAILED").map((l) => l.timestamp),
    startOfToday
  );

  return ok({
    totalUsers,
    admins,
    applicants,
    evaluators,
    activeJobs,
    totalApplications,
    applicantsApplied,
    pendingReview,
    shortlisted,
    rejected,
    byStatus,
    recent: recent.map((a) => ({
      id: a.id,
      status: getStatusMeta(a.status).label,
      dateApplied: a.dateApplied,
      applicant: {
        id: a.applicant.id,
        firstName: a.applicant.firstName,
        lastName: a.applicant.lastName,
      },
      jobId: a.job.id,
      jobTitle: a.job.title,
      positionTitle: a.job.position?.positionTitle ?? null,
    })),
    needsAttention: {
      failedLogins24h,
      deadlinesThisWeek,
      blockedUsers,
      incompleteProfiles,
    },
    trends: {
      applicationsCumulative,
      accountsCumulative,
      applicantsAppliedCumulative,
      inViewEntries,
      shortlistedEntries,
      rejectedEntries,
      loginsDaily,
      failedLoginsDaily,
    },
  });
});
