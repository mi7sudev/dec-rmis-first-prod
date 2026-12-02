// ============================================================================
// RMIS — GET / POST /api/admin/audit-logs/incidents (ADMIN, Phase 3/4,
// 2026-11-25).
//
// GET  — runs one detection pass (stateless, from stored events), merges the
//        findings into the SecurityIncident ledger (persistIncidents), and
//        returns the ledger: OPEN/ACKNOWLEDGED incidents in priority order,
//        plus counts and the active blocklist (the UI's Blocked chips).
//
// POST — the response surface. One endpoint, whitelisted actions:
//          acknowledge | dismiss | reopen | note
//          block-source | unblock-source
//        Every action appends to the incident's responses trail {at, author,
//        action, detail} AND writes an audit event — the administrators who
//        investigate are on the immutable trail too. Blocking goes through
//        lib/ip-blocklist (operator safety: intranet/loopback refused) with
//        ONE more operator-safety gate: a source that matches the REQUESTER's
//        own current session IP is refused unless the client explicitly
//        confirms (confirmSelfBlock) — the UI's warning dialog sets it. The
//        response surface is never a way to quietly cut off your own access.
//
// GET also returns viewerIp — the requester's resolved source IP — so the
// incident rows can mark "this attacker is you" before the click happens.
// ============================================================================

import { z } from "zod";
import { db } from "@/lib/db";
import { handleApi, ok, ApiError, getClientIp } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { auditLog, userLabelOf } from "@/lib/audit";
import { runDetectionPass, persistIncidents, RULE_LABELS, RULE_MEANINGS, type DetectionRuleId } from "@/lib/detection";
import { listBlockedSources, blockSource, unblockSource } from "@/lib/ip-blocklist";
import { enrichIps, type IpIntelView } from "@/lib/ip-intel";

export const dynamic = "force-dynamic";

type IncidentView = {
  id: string;
  fingerprint: string;
  ruleId: string;
  ruleLabel: string;
  ruleMeaning: string;
  severity: string;
  status: string;
  sourceIp: string | null;
  identifier: string | null;
  eventCount: number;
  successCount: number;
  targets: string[];
  evidenceCount: number;
  userAgentSample: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  geo: IpIntelView | null;
  notes: { at: string; author: string; text: string }[];
  responses: { at: string; author: string; action: string; detail: string }[];
  blocked: boolean;
};

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "admin/audit-logs", "GET");

  // One stateless pass + ledger merge. Detection failure must not take the
  // surface down — degrade to the persisted ledger as-is.
  try {
    await persistIncidents(await runDetectionPass(24));
  } catch (e) {
    console.error("[DETECTION]", e);
  }

  const [rows, blocked] = await Promise.all([
    db.securityIncident.findMany({ orderBy: [{ status: "asc" }, { lastSeenAt: "desc" }] }),
    listBlockedSources().catch(() => []),
  ]);
  const blockedSet = new Set(blocked.map((b) => b.ip));

  const geoByIp = await enrichIps(rows.map((r) => r.sourceIp).filter((v): v is string => !!v));
  const rank: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
  const incidents: IncidentView[] = rows
    .sort((a, b) => (rank[b.severity] ?? 0) - (rank[a.severity] ?? 0) || b.lastSeenAt.getTime() - a.lastSeenAt.getTime())
    .map((r) => ({
      id: r.id,
      fingerprint: r.fingerprint,
      ruleId: r.ruleId,
      ruleLabel: RULE_LABELS[r.ruleId as DetectionRuleId] ?? r.ruleId,
      ruleMeaning: RULE_MEANINGS[r.ruleId as DetectionRuleId] ?? "Behavioral pattern detected on the authentication surface.",
      severity: r.severity,
      status: r.status,
      sourceIp: r.sourceIp,
      identifier: r.identifier,
      eventCount: r.eventCount,
      successCount: r.successCount,
      targets: JSON.parse(r.targets ?? "[]"),
      evidenceCount: JSON.parse(r.evidence ?? "[]").length,
      userAgentSample: r.userAgentSample,
      firstSeenAt: r.firstSeenAt.toISOString(),
      lastSeenAt: r.lastSeenAt.toISOString(),
      geo: r.sourceIp ? geoByIp[r.sourceIp] ?? null : null,
      notes: JSON.parse(r.notes ?? "[]"),
      responses: JSON.parse(r.responses ?? "[]"),
      blocked: r.sourceIp ? blockedSet.has(r.sourceIp) : false,
    }));

  return ok({
    incidents,
    counts: {
      open: incidents.filter((i) => i.status === "OPEN").length,
      acknowledged: incidents.filter((i) => i.status === "ACKNOWLEDGED").length,
      dismissed: incidents.filter((i) => i.status === "DISMISSED").length,
    },
    blockedSources: blocked,
    // The requester's own resolved source IP — the UI marks incidents whose
    // source matches it ("this attacker is you") and the block confirm
    // dialog cites it. Same attribution order as every audit row.
    viewerIp: getClientIp(req),
    detectedAt: new Date().toISOString(),
  });
});

const actionSchema = z.object({
  id: z.string().min(1),
  action: z.enum(["acknowledge", "dismiss", "reopen", "note", "block-source", "unblock-source"]),
  text: z.string().max(500).optional(),
  // block-source only — the UI's self-block warning dialog sets it; a bare
  // block of the requester's own IP without this flag is a 400 (the warning
  // is mandatory, not decorative).
  confirmSelfBlock: z.boolean().optional(),
});

export const POST = handleApi(async (req: Request) => {
  const admin = await requireRouteAccess(req, "admin/audit-logs", "POST");
  const author = userLabelOf({ username: admin.username, email: admin.email });
  const body = (await req.json().catch(() => null)) as unknown;
  const { id, action, text, confirmSelfBlock } = actionSchema.parse(body);

  const incidentRow = await db.securityIncident.findUnique({ where: { id } });
  if (!incidentRow) throw new ApiError("Incident not found", 404);

  const now = new Date();
  const responses = JSON.parse(incidentRow.responses ?? "[]") as { at: string; author: string; action: string; detail: string }[];
  const notes = JSON.parse(incidentRow.notes ?? "[]") as { at: string; author: string; text: string }[];
  let status = incidentRow.status;

  switch (action) {
    case "acknowledge": {
      status = "ACKNOWLEDGED";
      responses.push({ at: now.toISOString(), author, action: "acknowledge", detail: text ?? "Acknowledged" });
      break;
    }
    case "dismiss": {
      status = "DISMISSED";
      responses.push({ at: now.toISOString(), author, action: "dismiss", detail: text ?? "Dismissed — silenced until re-enabled" });
      break;
    }
    case "reopen": {
      // Re-enable: the row is deleted so the fingerprint can fire again.
      await db.securityIncident.delete({ where: { id } }).catch(() => undefined);
      auditLog({
        userLabel: author,
        userRole: admin.role,
        action: "SECURITY_INCIDENT_UPDATED",
        entityType: "incident",
        entityId: incidentRow.fingerprint,
        description: `Re-enabled detection for ${incidentRow.fingerprint}`,
      });
      return ok({ reopened: true });
    }
    case "note": {
      if (!text?.trim()) throw new ApiError("Note text is required", 400);
      notes.push({ at: now.toISOString(), author, text: text.trim() });
      responses.push({ at: now.toISOString(), author, action: "note", detail: text.trim() });
      break;
    }
    case "block-source": {
      if (!incidentRow.sourceIp) throw new ApiError("This incident has no source IP", 400);
      // Operator safety — the self-block gate: the source matching the
      // requester's OWN session IP needs the explicit confirm flag (the UI
      // warning dialog sets it). Without the flag this is a 400, so a stale
      // client (or a scripted call) can never quietly cut off its own access.
      if (incidentRow.sourceIp === getClientIp(req) && !confirmSelfBlock) {
        throw new ApiError(
          "This source matches your own current session's IP — blocking it would cut off your own access. Confirm to block anyway.",
          400
        );
      }
      const targetList = JSON.parse(incidentRow.targets ?? "[]") as string[];
      const result = await blockSource(incidentRow.sourceIp, {
        reason: `${incidentRow.ruleId} — ${targetList.slice(0, 3).join(", ") || "auth attack"}`,
        createdBy: author,
      });
      if (!result.ok) throw new ApiError(result.reason ?? "Could not block this source", 400);
      responses.push({
        at: now.toISOString(), author, action: "block-source",
        detail: `Blocked ${incidentRow.sourceIp}${incidentRow.sourceIp === getClientIp(req) ? " (self source — confirmed)" : ""}`,
      });
      break;
    }
    case "unblock-source": {
      if (!incidentRow.sourceIp) throw new ApiError("This incident has no source IP", 400);
      await unblockSource(incidentRow.sourceIp, author);
      responses.push({ at: now.toISOString(), author, action: "unblock-source", detail: `Unblocked ${incidentRow.sourceIp}` });
      break;
    }
  }

  const updated = await db.securityIncident.update({
    where: { id },
    data: { status, notes: JSON.stringify(notes), responses: JSON.stringify(responses) },
  });

  auditLog({
    userLabel: author,
    userRole: admin.role,
    action: "SECURITY_INCIDENT_UPDATED",
    entityType: "incident",
    entityId: incidentRow.fingerprint,
    description: `Incident ${incidentRow.ruleId} — ${action}${text ? `: ${text}` : ""}`,
  });

  return ok({ id: updated.id, status: updated.status, notes, responses });
});
