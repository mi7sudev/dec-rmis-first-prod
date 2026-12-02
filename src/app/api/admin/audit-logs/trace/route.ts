// ============================================================================
// RMIS — GET /api/admin/audit-logs/trace?id={auditLogId}&window={minutes}
// (ADMIN, spec §6.6 / §11 — Task: audit log trace modal)
//
// Audit records are INSTANTS, not durations — so the trace is reconstructed
// from real events only:
//   • Root span  = the clicked audit event itself.
//   • "Entity timeline" group = every other event recorded against the same
//     entityType+entityId (the record's full history), oldest first.
//   • "Actor activity" group = the same actor's other events within a ±window
//     (default 30 min) of the clicked event, nearest 40 kept, oldest first.
//   • "Source activity" group (2026-11-25 security pass) = every event from
//     the SAME source IP within the ±window — the attacker-backtracking lens:
//     one click on a LOGIN_FAILED reveals everything else that network tried
//     (other usernames probed, payload uploads, password-reset abuse).
// Each leaf's `ms` is the REAL elapsed gap to the next event in its group
// (last = 0); group/root `ms` spans are the real window those events cover.
// Errors (LOGIN_FAILED, *_BLOCKED_*, …) render as error spans; the "hot" span
// — error leaves preferred over the template's slowest-self rule — gets the
// warning badge with its share of the window.
// Everything (timestamps, actors, IPs, entity refs) comes straight from the
// stored AuditLog rows — nothing is synthesized.
// ============================================================================

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApi, ok } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { getIpIntel, isPrivateIp, type IpIntelView } from "@/lib/ip-intel";
import { attemptedIdentifier } from "@/lib/threat-intel";
import { isErrorAction, humanizeAction } from "@/lib/audit-filters";

export const dynamic = "force-dynamic";

/** Leaf glyphs — the c-trace-10 template's four span kinds. */
type SpanIcon = "server" | "database" | "http" | "code";

type TraceSpan = {
  id: string;
  name: string;
  icon: SpanIcon;
  ms: number;
  /** ISO timestamp of the underlying audit event. */
  at: string;
  error?: boolean;
  /** True on the span built from the log the admin clicked. */
  anchor?: boolean;
  attributes?: Record<string, string>;
  children?: TraceSpan[];
};

/** Actions that mean something WENT WRONG + the plain-English shaping live in
 *  lib/audit-filters — the ONE grammar shared with the user-activity lens
 *  (was a byte-identical clone here). */

/** Template glyph mapping — action semantics → span kind. */
function iconForAction(action: string): SpanIcon {
  if (/^(LOGIN|LOGOUT|PASSWORD|SESSION)/.test(action) || /_BLOCKED/.test(action) || /^USER_/.test(action)) {
    return "server";
  }
  if (/^(PROFILE|DOCUMENT|POSITION|REFERENCE|ELIGIBILITY)/.test(action)) {
    return "database";
  }
  if (/SENT$|^(SMS|EMAIL|NOTICE)/.test(action)) {
    return "http";
  }
  return "code";
}

/** Real stored fields → OTel-style attribute pairs (order-stable). Phase 1
 *  telemetry: the full attribution bundle rides the attributes when stored. */
function attributesFor(r: {
  id: number;
  timestamp: Date;
  userLabel: string | null;
  userRole: string | null;
  ipAddress: string | null;
  edgeIp?: string | null;
  forwardedChain?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  sessionId?: string | null;
  attemptedIdentifier?: string | null;
  entityType: string | null;
  entityId: string | null;
  description: string | null;
}): Record<string, string> {
  const attrs: Record<string, string> = {
    "audit.id": String(r.id),
    "audit.actor": r.userLabel ?? "System",
    "audit.role": r.userRole ?? "SYSTEM",
    "audit.time": r.timestamp.toISOString(),
  };
  if (r.ipAddress) attrs["audit.ip"] = r.ipAddress;
  if (r.edgeIp) attrs["audit.edge_ip"] = r.edgeIp;
  if (r.userAgent) attrs["audit.agent"] = r.userAgent;
  if (r.attemptedIdentifier) attrs["audit.attempted"] = r.attemptedIdentifier;
  if (r.requestId) attrs["audit.request"] = r.requestId;
  if (r.sessionId) attrs["audit.session"] = r.sessionId;
  if (r.forwardedChain) attrs["audit.forwarded_chain"] = r.forwardedChain;
  if (r.entityType && r.entityId) attrs["audit.entity"] = `${r.entityType}#${r.entityId}`;
  else if (r.entityType) attrs["audit.entity_type"] = r.entityType;
  if (r.description) attrs["audit.detail"] = r.description;
  return attrs;
}

function spanFor(
  r: Prisma.AuditLogGetPayload<object>,
  opts: { id: string; anchor?: boolean; ms: number }
): TraceSpan {
  const error = isErrorAction(r.action);
  return {
    id: opts.id,
    name: humanizeAction(r.action),
    icon: iconForAction(r.action),
    ms: opts.ms,
    at: r.timestamp.toISOString(),
    ...(error ? { error: true } : {}),
    ...(opts.anchor ? { anchor: true } : {}),
    attributes: attributesFor(r),
  };
}

/** Inter-event gaps (real elapsed to the NEXT event in the list; last = 0). */
function withGaps(
  rows: Prisma.AuditLogGetPayload<object>[],
  idPrefix: string,
  anchorId: number
): TraceSpan[] {
  return rows.map((r, i) => {
    const next = rows[i + 1];
    const ms = next
      ? Math.max(0, next.timestamp.getTime() - r.timestamp.getTime())
      : 0;
    return spanFor(r, {
      id: `${idPrefix}-${r.id}`,
      anchor: r.id === anchorId || undefined,
      ms,
    });
  });
}

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "admin/audit-logs", "GET");

  const sp = new URL(req.url).searchParams;
  const parsed = z
    .object({
      id: z.coerce.number().int().positive(),
      window: z.coerce.number().int().min(5).max(1440).default(30),
    })
    .parse({ id: sp.get("id") ?? undefined, window: sp.get("window") ?? undefined });
  const windowMs = parsed.window * 60_000;

  const anchor = await db.auditLog.findUnique({ where: { id: parsed.id } });
  if (!anchor) return ok({ root: null, reason: "not_found" });

  // Lens 1 — the entity's full history (every event on the same record).
  let entityRows: Prisma.AuditLogGetPayload<object>[] = [];
  if (anchor.entityType && anchor.entityId) {
    const rows = await db.auditLog.findMany({
      where: {
        entityType: anchor.entityType,
        entityId: anchor.entityId,
        id: { not: anchor.id },
      },
      orderBy: { timestamp: "desc" },
      take: 40,
    });
    entityRows = rows.reverse(); // oldest first
  }

  // Lens 2 — what the actor did around the click (±window, nearest 40).
  const actorWhere: Prisma.AuditLogWhereInput = anchor.userId
    ? { userId: anchor.userId }
    : { userRole: anchor.userRole ?? "SYSTEM", userId: null };
  const actorAll = await db.auditLog.findMany({
    where: {
      ...actorWhere,
      id: { not: anchor.id },
      timestamp: {
        gte: new Date(anchor.timestamp.getTime() - windowMs),
        lte: new Date(anchor.timestamp.getTime() + windowMs),
      },
    },
    orderBy: { timestamp: "desc" },
    take: 60,
  });
  const actorRows = actorAll
    .sort(
      (a, b) =>
        Math.abs(a.timestamp.getTime() - anchor.timestamp.getTime()) -
        Math.abs(b.timestamp.getTime() - anchor.timestamp.getTime())
    )
    .slice(0, 40)
    .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime()); // oldest first

  // Lens 3 — everything the SOURCE IP did around the click (±window,
  // nearest 40). This is the attacker-backtracking lens: an event that
  // looks routine on its own (one failed sign-in) opens into the full
  // session of the network it came from.
  let sourceRows: Prisma.AuditLogGetPayload<object>[] = [];
  if (anchor.ipAddress && anchor.ipAddress !== "unknown") {
    const rows = await db.auditLog.findMany({
      where: {
        ipAddress: anchor.ipAddress,
        id: { not: anchor.id },
        timestamp: {
          gte: new Date(anchor.timestamp.getTime() - windowMs),
          lte: new Date(anchor.timestamp.getTime() + windowMs),
        },
      },
      orderBy: { timestamp: "desc" },
      take: 60,
    });
    sourceRows = rows
      .sort(
        (a, b) =>
          Math.abs(a.timestamp.getTime() - anchor.timestamp.getTime()) -
          Math.abs(b.timestamp.getTime() - anchor.timestamp.getTime())
      )
      .slice(0, 40)
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime()); // oldest first
  }

  const entitySpans = withGaps(entityRows, "entity", anchor.id);
  const actorSpans = withGaps(actorRows, "actor", anchor.id);
  const sourceSpans = withGaps(sourceRows, "source", anchor.id);

  const children: TraceSpan[] = [];
  if (anchor.entityType && anchor.entityId && entitySpans.length > 0) {
    children.push({
      id: "group-entity",
      name: `Entity timeline — ${anchor.entityType} #${anchor.entityId}`,
      icon: "database",
      ms: 0,
      at: entitySpans[0].at,
      children: entitySpans,
    });
  }
  if (actorSpans.length > 0) {
    children.push({
      id: "group-actor",
      name: `Actor activity — ${anchor.userLabel ?? "System"} (±${parsed.window} min)`,
      icon: "server",
      ms: 0,
      at: actorSpans[0].at,
      children: actorSpans,
    });
  }
  if (sourceSpans.length > 0) {
    children.push({
      id: "group-source",
      name: `Source activity — ${anchor.ipAddress ?? "unknown"}${anchor.ipAddress && isPrivateIp(anchor.ipAddress) ? " (intranet)" : ""} (±${parsed.window} min)`,
      icon: "http",
      ms: 0,
      at: sourceSpans[0].at,
      children: sourceSpans,
    });
  }

  // Real window covered by the trace (anchor + every lens).
  const allTimes = [
    anchor.timestamp.getTime(),
    ...entityRows.map((r) => r.timestamp.getTime()),
    ...actorRows.map((r) => r.timestamp.getTime()),
    ...sourceRows.map((r) => r.timestamp.getTime()),
  ];
  const rootMs =
    allTimes.length > 1 ? Math.max(...allTimes) - Math.min(...allTimes) : 0;
  // Group spans cover their own windows (child gaps telescope to it).
  for (const child of children) {
    const list = child.children ?? [];
    child.ms =
      list.length > 1
        ? new Date(list[list.length - 1].at).getTime() -
          new Date(list[0].at).getTime()
        : 0;
  }

  const root: TraceSpan = {
    id: "root",
    name: humanizeAction(anchor.action),
    icon: iconForAction(anchor.action),
    ms: rootMs,
    at: anchor.timestamp.toISOString(),
    ...(isErrorAction(anchor.action) ? { error: true } : {}),
    anchor: true,
    attributes: attributesFor(anchor),
    ...(children.length > 0 ? { children } : {}),
  };

  // "Hot" span — over the group leaves, failure spans preferred, then the
  // template's slowest-self rule. Isolated roots get no badge.
  let hotId: string | null = null;
  if (children.length > 0) {
    const leaves = children.flatMap((g) => g.children ?? []);
    const errorLeaves = leaves.filter((s) => s.error);
    const pool = errorLeaves.length > 0 ? errorLeaves : leaves;
    hotId = pool.reduce((best, s) => (s.ms > best.ms ? s : best), pool[0]).id;
  }

  // Source dossier — the IP behind the clicked event, enriched. The all-time
  // counts are what an incident responder needs first: how LONG has this
  // source been hitting the system, and how many distinct identifiers did it
  // try (the breadth of a credential-guessing run).
  let source: {
    ip: string;
    intel: IpIntelView;
    allTime: { events: number; failures: number; distinctTargets: number; firstSeen: string | null; lastSeen: string | null };
    window: { events: number };
    targets: string[];
  } | null = null;
  if (anchor.ipAddress && anchor.ipAddress !== "unknown") {
    const [intel, allTimeRows, windowRows] = await Promise.all([
      getIpIntel(anchor.ipAddress),
      db.auditLog.findMany({
        where: { ipAddress: anchor.ipAddress },
        orderBy: { timestamp: "asc" },
        select: { id: true, timestamp: true, action: true, description: true },
      }),
      db.auditLog.count({
        where: {
          ipAddress: anchor.ipAddress,
          timestamp: {
            gte: new Date(anchor.timestamp.getTime() - windowMs),
            lte: new Date(anchor.timestamp.getTime() + windowMs),
          },
        },
      }),
    ]);
    const failures = allTimeRows.filter((r) => isErrorAction(r.action)).length;
    const targets = new Set<string>();
    for (const r of allTimeRows) {
      if (isErrorAction(r.action)) {
        const target = attemptedIdentifier(r.description);
        if (target) targets.add(target);
      }
    }
    source = {
      ip: anchor.ipAddress,
      intel,
      allTime: {
        events: allTimeRows.length,
        failures,
        distinctTargets: targets.size,
        firstSeen: allTimeRows.length > 0 ? allTimeRows[0].timestamp.toISOString() : null,
        lastSeen: allTimeRows.length > 0 ? allTimeRows[allTimeRows.length - 1].timestamp.toISOString() : null,
      },
      window: { events: windowRows + 1 /* + the anchor itself */ },
      targets: [...targets].slice(0, 8),
    };
  }

  return ok({
    root,
    hotId,
    rootMs,
    windowMinutes: parsed.window,
    counts: { entity: entitySpans.length, actor: actorSpans.length, source: sourceSpans.length },
    entityLabel:
      anchor.entityType && anchor.entityId
        ? `${anchor.entityType}#${anchor.entityId}`
        : null,
    actorLabel: anchor.userLabel ?? "System",
    source,
  });
});
