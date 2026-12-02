// ============================================================================
// RMIS — GET /api/admin/audit-logs/intel (ADMIN, 2026-11-25 security pass)
//
// The audit surface's ATTACKER-TRACING aggregate — the security console the
// admin sees before diving into rows. Reconstructed from real audit events
// over a sliding window (default 7 days, ?window= hours):
//
//   totals        authFailures (LOGIN_FAILED), staffDoorProbes (the
//                 LOGIN/STAFF _BLOCKED_EXTERNAL pair), unverifiedProbes,
//                 payloadEvents (payload-flagged rows of any action),
//                 threatEvents (the union above), attackerIps (distinct
//                 public sources on the threat surface)
//   topSources    per-IP dossier rows sorted by threat weight: attempts,
//                 failed sign-ins, blocked staff-door probes, DISTINCT
//                 usernames the source tried (the guessing list — parsed
//                 from the canonical `for "..."` descriptions), first/last
//                 seen, user-agent samples, geo + network intel (country,
//                 city, ISP/ASN, datacenter/proxy flags) and a per-source
//                 risk grade: brute-force clusters (>= 6 failures) and
//                 datacenter origins grade higher than residential ones.
//
// Everything derives from stored rows — nothing synthesized. Geo lookups go
// through the IpIntel cache (lib/ip-intel); only the surfaced sources are
// enriched so the endpoint stays fast even mid-attack.
// ============================================================================

import { z } from "zod";
import { db } from "@/lib/db";
import { handleApi, ok } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import {
  classifyAuditEvent,
  attemptedIdentifier,
  PAYLOAD_PROBE_ACTIONS,
  AUTH_THREAT_ACTIONS,
} from "@/lib/threat-intel";
import { enrichIps, isPrivateIp, type IpIntelView } from "@/lib/ip-intel";
import { listBlockedSources, type BlockedSource } from "@/lib/ip-blocklist";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  window: z.coerce.number().int().min(1).max(24 * 90).default(168), // hours; 7 days
  sourceLimit: z.coerce.number().int().min(1).max(12).default(6),
});

type SourceDossier = {
  ip: string;
  events: number;
  failedSignIns: number;
  unverifiedProbes: number;
  staffDoorProbes: number;
  payloadEvents: number;
  bruteForce: boolean;
  risk: "critical" | "high" | "medium" | "low";
  targets: string[];
  userAgents: string[];
  firstSeen: string;
  lastSeen: string;
  lastEventAction: string;
  geo: IpIntelView | null;
};

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "admin/audit-logs", "GET");

  const sp = new URL(req.url).searchParams;
  const { window: windowHours, sourceLimit } = querySchema.parse({
    window: sp.get("window") ?? undefined,
    sourceLimit: sp.get("sourceLimit") ?? undefined,
  });
  const since = new Date(Date.now() - windowHours * 3_600_000);

  // One pass over the window's threat surface: the auth family by action,
  // plus the payload-probe actions (routine traffic EXCEPT when the payload
  // scan flags the description — the classifier, not the SQL, makes the call).
  const candidates = await db.auditLog.findMany({
    where: {
      timestamp: { gte: since },
      OR: [
        { action: { in: [...AUTH_THREAT_ACTIONS, "PASSWORD_RESET_REQUESTED"] } },
        { action: { in: [...PAYLOAD_PROBE_ACTIONS] } },
      ],
    },
    orderBy: { timestamp: "desc" },
    take: 2000,
    select: {
      id: true, timestamp: true, action: true, description: true,
      ipAddress: true, userAgent: true,
    },
  });

  let authFailures = 0;
  let unverifiedProbes = 0;
  let staffDoorProbes = 0;
  let payloadEvents = 0;
  let latestThreatAt: Date | null = null;

  const byIp = new Map<
    string,
    {
      events: number; failed: number; unverified: number; staffDoor: number;
      payload: number; targets: Set<string>; uas: Map<string, number>;
      firstSeen: Date; lastSeen: Date; lastEventAction: string;
    }
  >();

  for (const row of candidates) {
    const threat = classifyAuditEvent({ action: row.action, description: row.description });
    const authFamily = (AUTH_THREAT_ACTIONS as readonly string[]).includes(row.action);
    const isThreat = threat.severity !== "none" && threat.severity !== "low";
    if (!authFamily && !isThreat) continue;

    if (row.action === "LOGIN_FAILED") authFailures += 1;
    else if (row.action === "LOGIN_UNVERIFIED") unverifiedProbes += 1;
    else if (row.action === "LOGIN_BLOCKED_EXTERNAL" || row.action === "STAFF_ACCESS_BLOCKED_EXTERNAL") {
      staffDoorProbes += 1;
    }

    const payloadFlagged = threat.signals.length > 0;
    if (payloadFlagged) payloadEvents += 1;
    if (isThreat && (!latestThreatAt || row.timestamp > latestThreatAt)) {
      latestThreatAt = row.timestamp;
    }

    const ip = row.ipAddress;
    if (!ip || ip === "unknown") continue;
    let bucket = byIp.get(ip);
    if (!bucket) {
      bucket = {
        events: 0, failed: 0, unverified: 0, staffDoor: 0, payload: 0,
        targets: new Set(), uas: new Map(),
        firstSeen: row.timestamp, lastSeen: row.timestamp, lastEventAction: row.action,
      };
      byIp.set(ip, bucket);
    }
    bucket.events += 1;
    if (row.action === "LOGIN_FAILED") bucket.failed += 1;
    if (row.action === "LOGIN_UNVERIFIED") bucket.unverified += 1;
    if (row.action === "LOGIN_BLOCKED_EXTERNAL" || row.action === "STAFF_ACCESS_BLOCKED_EXTERNAL") {
      bucket.staffDoor += 1;
    }
    if (payloadFlagged) bucket.payload += 1;
    const target = attemptedIdentifier(row.description);
    if (target) bucket.targets.add(target);
    if (row.userAgent) bucket.uas.set(row.userAgent, (bucket.uas.get(row.userAgent) ?? 0) + 1);
    if (row.timestamp < bucket.firstSeen) bucket.firstSeen = row.timestamp;
    if (row.timestamp > bucket.lastSeen) {
      bucket.lastSeen = row.timestamp;
      bucket.lastEventAction = row.action;
    }
  }

  // Rank sources: threat weight first, then raw activity.
  const weight = (b: { failed: number; unverified: number; staffDoor: number; payload: number; events: number }) =>
    b.failed * 3 + b.unverified * 2 + b.staffDoor * 5 + b.payload * 4 + b.events;
  const ranked = [...byIp.entries()]
    .sort((a, b) => weight(b[1]) - weight(a[1]))
    .slice(0, sourceLimit);

  // Geo enrichment for the surfaced sources only (bounded).
  const geoByIp = await enrichIps(ranked.map(([ip]) => ip));

  const topSources: SourceDossier[] = ranked.map(([ip, b]) => {
    const geo = geoByIp[ip] ?? null;
    const datacenter = geo?.isHosting ?? false;
    const proxy = geo?.isProxy ?? false;
    let risk: SourceDossier["risk"] = "low";
    if (b.failed >= 3 || b.unverified >= 3 || b.payload >= 1) risk = "medium";
    if (b.failed >= 6 || b.staffDoor > 0 || datacenter || proxy) risk = "high";
    if ((b.failed >= 6 && (datacenter || proxy)) || (b.staffDoor > 0 && (datacenter || proxy)) || b.payload >= 3) {
      risk = "critical";
    }
    return {
      ip,
      events: b.events,
      failedSignIns: b.failed,
      unverifiedProbes: b.unverified,
      staffDoorProbes: b.staffDoor,
      payloadEvents: b.payload,
      bruteForce: b.failed >= 6,
      risk,
      targets: [...b.targets].slice(0, 8),
      userAgents: [...b.uas.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([ua]) => ua),
      firstSeen: b.firstSeen.toISOString(),
      lastSeen: b.lastSeen.toISOString(),
      lastEventAction: b.lastEventAction,
      geo,
    };
  });

  const publicSources = [...byIp.keys()].filter((ip) => !isPrivateIp(ip)).length;
  // Phase 4 — the active blocklist rides the intel payload (the dossier
  // renders a Blocked chip and the incident actions toggle it).
  const blockedSources: BlockedSource[] = await listBlockedSources().catch(() => []);

  return ok({
    windowHours,
    since: since.toISOString(),
    generatedAt: new Date().toISOString(),
    totals: {
      authFailures,
      unverifiedProbes,
      staffDoorProbes,
      payloadEvents,
      threatEvents: authFailures + unverifiedProbes + staffDoorProbes + payloadEvents,
      attackerIps: publicSources,
    },
    latestThreatAt: latestThreatAt ? latestThreatAt.toISOString() : null,
    topSources,
    blockedIps: blockedSources.map((b) => b.ip),
  });
});
