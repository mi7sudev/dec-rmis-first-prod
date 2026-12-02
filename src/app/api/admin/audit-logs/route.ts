// ============================================================================
// RMIS — GET /api/admin/audit-logs (ADMIN, spec §6.6 / §11)
// Filters: ?search (description/userLabel/ipAddress contains), ?action,
// ?userId, ?entityType, ?severity ("threats" = attack-surface events, "auth" =
// the sign-in failure family), ?startDate/?endDate (timestamp >= / <=),
// ?page/?pageSize (default 25). Returns rows (each enriched with its threat
// classification { severity, signals } and its source-IP intel) + distinct
// actions + summary { totalEvents, onPage, topActions(6), byRole }.
//
// 2026-11-25 security pass — the row payload now carries everything the
// enterprise audit surface needs to pinpoint an attacker: per-row threat
// signals from lib/threat-intel (server-side, ONE classifier shared with the
// intel aggregates) and per-IP geo/network intel from lib/ip-intel (cached in
// the IpIntel table; public IPs resolve through ip-api/ipwho.is, private
// intranet IPs never leave the network boundary).
// ============================================================================

import { db } from "@/lib/db";
import { handleApi, ok } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { paginationSchema } from "@/lib/validation";
import { avatarUrlFromPath } from "@/lib/avatar";
import { classifyAuditEvent } from "@/lib/threat-intel";
import { enrichIps, type IpIntelView } from "@/lib/ip-intel";
import { buildAuditLedgerWhere } from "@/lib/audit-filters";

export const dynamic = "force-dynamic";

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "admin/audit-logs", "GET");

  const sp = new URL(req.url).searchParams;
  const paging = paginationSchema.parse({
    page: sp.get("page") ?? undefined,
    pageSize: sp.get("pageSize") ?? undefined,
  });
  const page = paging.page;
  const pageSize = sp.get("pageSize") ? paging.pageSize : 25;

  // ONE ledger grammar (lib/audit-filters): trimming, date parsing, and the
  // additive-AND composition (the 2026-11-25 where.OR-overwrite fix) all live
  // behind buildAuditLedgerWhere now — shared byte-for-byte with the export
  // endpoint's "SAME filter contract".
  const where = buildAuditLedgerWhere({
    search: sp.get("search"),
    action: sp.get("action"),
    userId: sp.get("userId"),
    entityType: sp.get("entityType"),
    severity: sp.get("severity"),
    startDate: sp.get("startDate"),
    endDate: sp.get("endDate"),
  });

  const skip = (page - 1) * pageSize;

  const [rows, total, actionGroups, totalEvents, roleGroups] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { timestamp: "desc" }, skip, take: pageSize }),
    db.auditLog.count({ where }),
    db.auditLog.groupBy({ by: ["action"], _count: { action: true }, where }),
    db.auditLog.count(),
    db.auditLog.groupBy({
      by: ["userRole"],
      _count: { userRole: true },
      where: { userRole: { in: ["APPLICANT", "EVALUATOR", "ADMIN"] } },
    }),
  ]);

  const actions = (
    await db.auditLog.findMany({
      distinct: ["action"],
      select: { action: true },
      orderBy: { action: "asc" },
    })
  ).map((r) => r.action);

  const topActions = actionGroups
    .map((g) => [g.action, g._count.action] as [string, number])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6);

  const byRole: Record<string, number> = { APPLICANT: 0, EVALUATOR: 0, ADMIN: 0 };
  for (const g of roleGroups) {
    if (g.userRole && g.userRole in byRole) byRole[g.userRole] = g._count.userRole;
  }

  // Task 18 — actor avatars for the audit table (reui c-table-9 template):
  // applicant actors carry a real profile photo (avatarPath → /api/files URL,
  // the ONE path resolver); staff/system actors have no photo source and the
  // client falls back to the template's initials AvatarFallback.
  const applicantUserIds = [
    ...new Set(
      rows
        .filter((r) => r.userRole === "APPLICANT" && r.userId)
        .map((r) => r.userId as string)
    ),
  ];
  const avatarByUserId = new Map<string, string>();
  if (applicantUserIds.length > 0) {
    const applicants = await db.applicant.findMany({
      where: { userId: { in: applicantUserIds } },
      select: { userId: true, avatarPath: true },
    });
    for (const a of applicants) {
      if (a.userId && a.avatarPath) {
        const url = avatarUrlFromPath(a.avatarPath);
        if (url) avatarByUserId.set(a.userId, url);
      }
    }
  }

  // 2026-11-25 security pass — enrich the page with threat classification
  // (ONE classifier, shared with the intel aggregates) and source-IP intel
  // (cache-first; only the page's distinct IPs, lookups tombstoned on
  // failure so a dead geo upstream never slows the surface).
  const ipIntel = await enrichIps(rows.map((r) => r.ipAddress));
  const intelByIp: Record<string, IpIntelView> = ipIntel;

  const data = rows.map((r) => ({
    ...r,
    avatarUrl: (r.userId && avatarByUserId.get(r.userId)) || null,
    threat: classifyAuditEvent({ action: r.action, description: r.description }),
    ipIntel: r.ipAddress ? intelByIp[r.ipAddress] ?? null : null,
  }));

  return ok({
    data,
    total,
    page,
    pageSize,
    hasMore: skip + rows.length < total,
    actions,
    summary: {
      totalEvents,
      onPage: rows.length,
      topActions,
      byRole,
    },
  });
});
