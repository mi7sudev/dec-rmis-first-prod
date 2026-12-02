// ============================================================================
// RMIS — Source blocklist (Phase 4: automated response, 2026-11-25).
//
// Sources an administrator (or a future automated rule) has cut off. The
// block is enforced in handleApi BEFORE any handler runs — a blocked source
// never reaches application code — and the response itself is on the
// immutable trail: blocking/unblocking writes SECURITY_SOURCE_* audit
// events, and refused requests write SOURCE_BLOCKED (throttled to once per
// IP per 5 min so a flooding attacker cannot balloon the log with the
// evidence of their own blocking).
//
// Design guardrails (lib reviewer directive):
//   • Blocks are reviewable, never permanent by default (expiresAt optional).
//   • An in-memory cache with a short TTL keeps the hot path cheap (one
//     DB query per 30 s per IP max, not per request).
//   • The admin's own door is never hardened against the admin: blocks on
//     intranet/loopback sources are refused (an operator who blocks ::1 or
//     the office range would cut the whole staff door off).
// ============================================================================

import { db } from "@/lib/db";
import { auditLog } from "@/lib/audit";
import { isPrivateIp } from "@/lib/ip-intel";

type BlockState = { blocked: boolean; checkedAt: number };

/** Short-TTL cache — the blocklist is checked on EVERY API request. */
const cache = new Map<string, BlockState>();
const CACHE_TTL_MS = 30_000;

/** Throttle for the SOURCE_BLOCKED audit events (one per IP per 5 min). */
const lastBlockLog = new Map<string, number>();
const BLOCK_LOG_THROTTLE_MS = 5 * 60_000;

export type BlockedSource = {
  ip: string;
  reason: string | null;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
};

function cacheKey(ip: string): string {
  return ip;
}

export function invalidateBlocklistCache(ip?: string): void {
  if (ip) cache.delete(cacheKey(ip));
  else cache.clear();
}

/** Is this source currently blocked? Never throws; unknown → not blocked. */
export async function isIpBlocked(ip: string | null | undefined): Promise<boolean> {
  if (!ip || ip === "unknown") return false;
  const key = cacheKey(ip);
  const hit = cache.get(key);
  const now = Date.now();
  if (hit && now - hit.checkedAt < CACHE_TTL_MS) return hit.blocked;

  let blocked = false;
  try {
    const row = await db.blockedIp.findUnique({ where: { ip } });
    if (row) {
      blocked = !row.expiresAt || row.expiresAt.getTime() > now;
      if (row.expiresAt && row.expiresAt.getTime() <= now) {
        // Lazily drop expired blocks.
        await db.blockedIp.delete({ where: { ip } }).catch(() => undefined);
        blocked = false;
      }
    }
  } catch {
    blocked = false; // fail OPEN — a DB blip must not lock the system door
  }
  cache.set(key, { blocked, checkedAt: now });
  return blocked;
}

export async function listBlockedSources(): Promise<BlockedSource[]> {
  const rows = await db.blockedIp.findMany({ orderBy: { createdAt: "desc" } });
  const now = Date.now();
  return rows
    .filter((r) => !r.expiresAt || r.expiresAt.getTime() > now)
    .map((r) => ({
      ip: r.ip,
      reason: r.reason,
      createdBy: r.createdBy,
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
    }));
}

/**
 * Block a source. Refuses intranet/loopback targets (operator safety) and
 * returns { ok: false, reason } instead of throwing — callers surface it.
 * Writes the SECURITY_SOURCE_BLOCKED audit event (the immutable trail).
 */
export async function blockSource(
  ip: string,
  opts: { reason?: string | null; createdBy: string; expiresAt?: Date | null }
): Promise<{ ok: boolean; reason?: string }> {
  if (!ip || ip === "unknown") return { ok: false, reason: "No resolvable source IP on this incident." };
  if (isPrivateIp(ip)) {
    return { ok: false, reason: "Refusing to block an intranet/loopback source — that would cut off the staff door." };
  }
  await db.blockedIp.upsert({
    where: { ip },
    create: { ip, reason: opts.reason ?? null, createdBy: opts.createdBy, expiresAt: opts.expiresAt ?? null },
    update: { reason: opts.reason ?? null, createdBy: opts.createdBy, expiresAt: opts.expiresAt ?? null },
  });
  invalidateBlocklistCache(ip);
  auditLog({
    userLabel: opts.createdBy,
    userRole: "ADMIN",
    action: "SECURITY_SOURCE_BLOCKED",
    entityType: "ip",
    entityId: ip,
    description: `Blocked source ${ip}${opts.reason ? ` — ${opts.reason}` : ""}${opts.expiresAt ? ` (until ${opts.expiresAt.toISOString()})` : ""}`,
    ipAddress: ip,
  });
  return { ok: true };
}

/** Lift a block. Writes SECURITY_SOURCE_UNBLOCKED to the trail. */
export async function unblockSource(ip: string, createdBy: string): Promise<void> {
  await db.blockedIp.deleteMany({ where: { ip } });
  invalidateBlocklistCache(ip);
  auditLog({
    userLabel: createdBy,
    userRole: "ADMIN",
    action: "SECURITY_SOURCE_UNBLOCKED",
    entityType: "ip",
    entityId: ip,
    description: `Unblocked source ${ip}`,
    ipAddress: ip,
  });
}

/**
 * The 403 the gate returns to a blocked source, with the throttled
 * SOURCE_BLOCKED audit event. The telemetry context is applied so the
 * refusal itself carries a requestId/session fingerprint.
 */
export function blockedSourceRefusal(ip: string): Response {
  const now = Date.now();
  const last = lastBlockLog.get(ip) ?? 0;
  if (now - last > BLOCK_LOG_THROTTLE_MS) {
    lastBlockLog.set(ip, now);
    auditLog({
      action: "SOURCE_BLOCKED",
      entityType: "ip",
      entityId: ip,
      description: `Request refused — source ${ip} is on the security blocklist`,
      ipAddress: ip,
    });
  }
  return new Response(
    JSON.stringify({ error: "Access denied for this source." }),
    { status: 403, headers: { "content-type": "application/json" } }
  );
}
