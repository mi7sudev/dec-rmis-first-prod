// ============================================================================
// RMIS — GET /api/admin/audit-logs/export (ADMIN, Phase 5: evidence
// preservation, 2026-11-25).
//
// The evidence export the enterprise checklist asks for: the SAME filter
// contract as the list endpoint (?search ?action ?severity ?startDate
// ?endDate, capped at 10,000 rows, newest first) delivered as an attachment
// — JSON (the full stored record incl. the telemetry bundle) or CSV (one
// flat evidence line per event).
//
// The export itself is on the immutable trail: every download writes
// SECURITY_EVIDENCE_EXPORTED with the filter summary and the row count —
// "who pulled the evidence, and what exactly they pulled".
// ============================================================================

import { z } from "zod";
import { db } from "@/lib/db";
import { handleApi } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { auditLog, userLabelOf } from "@/lib/audit";
import { classifyAuditEvent, severityLabel } from "@/lib/threat-intel";
import { buildAuditLedgerWhere } from "@/lib/audit-filters";

export const dynamic = "force-dynamic";

const EXPORT_CAP = 10_000;

const querySchema = z.object({
  format: z.enum(["json", "csv"]).default("json"),
  search: z.string().optional(),
  action: z.string().optional(),
  severity: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replaceAll("\"", "\"\"")}"` : s;
}

export const GET = handleApi(async (req: Request) => {
  const admin = await requireRouteAccess(req, "admin/audit-logs", "GET");
  const sp = new URL(req.url).searchParams;
  const { format, search, action, severity, startDate, endDate } = querySchema.parse({
    format: sp.get("format") ?? undefined,
    search: sp.get("search") ?? undefined,
    action: sp.get("action") ?? undefined,
    severity: sp.get("severity") ?? undefined,
    startDate: sp.get("startDate") ?? undefined,
    endDate: sp.get("endDate") ?? undefined,
  });

  // ONE ledger grammar (lib/audit-filters) — byte-for-byte the SAME filter
  // contract the list endpoint serves, as this route's own header promises.
  // (The retired inline clone still carried the pre-2026-11-25 where.OR
  // overwrite bug: a search silently vanished whenever the severity filter
  // was active. The additive-AND grammar below fixes that here too.)
  const where = buildAuditLedgerWhere({ search, action, severity, startDate, endDate });

  const rows = await db.auditLog.findMany({
    where,
    orderBy: { timestamp: "desc" },
    take: EXPORT_CAP,
  });

  const filterSummary = [
    search ? `search="${search}"` : null,
    action ? `action=${action}` : null,
    severity ? `severity=${severity}` : null,
    startDate ? `from=${startDate}` : null,
    endDate ? `to=${endDate}` : null,
  ].filter(Boolean).join(" ") || "no filter (full ledger window)";

  auditLog({
    userLabel: userLabelOf({ username: admin.username, email: admin.email }),
    userRole: admin.role,
    action: "SECURITY_EVIDENCE_EXPORTED",
    entityType: "audit",
    description: `Evidence export — ${rows.length} events (${format}), ${filterSummary}`,
  });

  const stamp = new Date().toISOString().replaceAll(":", "").replace(/\..+/, "");

  if (format === "csv") {
    const header = [
      "id", "occurred_at_utc", "actor", "role", "action", "entity",
      "detail", "source_ip", "edge_ip", "forwarded_chain", "user_agent",
      "request_id", "session_id", "attempted_identifier", "threat_severity", "threat_signals",
    ];
    const lines = [header.join(",")];
    for (const r of rows) {
      const threat = classifyAuditEvent({ action: r.action, description: r.description });
      lines.push([
        r.id,
        r.timestamp.toISOString(),
        r.userLabel ?? "System",
        r.userRole ?? "SYSTEM",
        r.action,
        r.entityType && r.entityId ? `${r.entityType}#${r.entityId}` : (r.entityType ?? ""),
        r.description ?? "",
        r.ipAddress ?? "",
        r.edgeIp ?? "",
        r.forwardedChain ?? "",
        r.userAgent ?? "",
        r.requestId ?? "",
        r.sessionId ?? "",
        r.attemptedIdentifier ?? "",
        severityLabel(threat.severity),
        threat.signals.map((s) => s.label).join(" | "),
      ].map(csvCell).join(","));
    }
    return new Response(lines.join("\n"), {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="rmis-audit-evidence-${stamp}.csv"`,
      },
    });
  }

  const payload = {
    exportedAt: new Date().toISOString(),
    exportedBy: userLabelOf({ username: admin.username, email: admin.email }),
    filters: filterSummary,
    rowCount: rows.length,
    cap: EXPORT_CAP,
    events: rows.map((r) => ({
      id: r.id,
      occurredAt: r.timestamp.toISOString(),
      actor: r.userLabel ?? "System",
      role: r.userRole ?? "SYSTEM",
      action: r.action,
      entity: r.entityType && r.entityId ? `${r.entityType}#${r.entityId}` : r.entityType,
      detail: r.description,
      attribution: {
        sourceIp: r.ipAddress,
        edgeIp: r.edgeIp,
        forwardedChain: r.forwardedChain,
        userAgent: r.userAgent,
        requestId: r.requestId,
        sessionId: r.sessionId,
        attemptedIdentifier: r.attemptedIdentifier,
      },
      threat: classifyAuditEvent({ action: r.action, description: r.description }),
    })),
  };
  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="rmis-audit-evidence-${stamp}.json"`,
    },
  });
});
