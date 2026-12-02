// ============================================================================
// RMIS — Maintenance mode (2026-11-25, user direction; door model 2026-11-26).
// The system-wide gate the admin closes from Settings → Maintenance:
//   · the PUBLIC applicant door (recruitment.bakalmirdc.site) collapses to the
//     maintenance takeover (client: lib/maintenance-client.ts + the Router
//     gate in app/page.tsx);
//   · the EMPLOYEE door — 10.10.120.102:3000, the office intranet, loopback —
//     KEEPS OPERATING (2026-11-26 user direction: "the admin and evaluator are
//     on the intranet … so the admin can still login"): staff sign in and work
//     normally, and the operator can always reach the switch that reopens;
//   · every API behind the handleApi chokepoint 503s for PUBLIC-door callers
//     (isEmployeeDoor → false) unless an ADMIN session rides them — the
//     takeover is cosmetic, this seam is the lock;
//   · POST /api/auth/login rejects every non-ADMIN credential from the public
//     door AFTER bcrypt verification (so the audit trail stays truthful and
//     the lockout ladder is untouched) — staff credentials from the employee
//     door pass.
//
// Fail-open doctrine: maintenance mode is an AVAILABILITY feature — a
// transient DB blip while reading the flag must never brick the whole
// system. Reads resolve from a 5s in-memory cache, fall back to the last
// known state, and only then to "off". Turning the flag ON/OFF always goes
// through setMaintenanceState, which invalidates the cache in-process.
// ============================================================================

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { SESSION_COOKIE, verifySession } from "@/lib/jwt";
import { isEmployeeDoor } from "@/lib/net-classify";

export type MaintenanceStateWire = {
  enabled: boolean;
  message: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
};

/** The takeover screen + login rejection share ONE sentence (QA: the two
    surfaces must never disagree about why the system is closed). */
export const MAINTENANCE_LOCKED_MESSAGE =
  "The system is under scheduled maintenance and is temporarily unavailable. Please check back soon.";

/**
 * Paths that stay reachable for EVERYONE while the gate is closed — the
 * takeover's own status read (which also classifies the caller's door for the
 * client gate), the session bootstrap (so an open tab keeps its identity and
 * recovers the moment the gate reopens), the health probe the preview
 * supervisor relies on, the auth door (login + its captcha config +
 * logout — the DOOR RULE inside the login route decides who passes), and
 * the state-machine registry's public meta read (2026-11-26 gap audit: the
 * "law is readable without a session" contract must not 503 during the very
 * outage it describes — pure static data, no secrets, like /api/health).
 */
const MAINTENANCE_EXEMPT_PATHS = new Set([
  "/api/health",
  "/api/session",
  "/api/system/maintenance",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/captcha",
  "/api/meta/state-machines",
]);

type CacheEntry = { at: number; state: MaintenanceStateWire };

let cache: CacheEntry | null = null;
const CACHE_TTL_MS = 5_000;

async function readState(): Promise<MaintenanceStateWire> {
  const row = await db.maintenanceState.findUnique({ where: { id: 1 } });
  if (!row) return { enabled: false, message: null, updatedBy: null, updatedAt: null };
  return {
    enabled: row.enabled,
    message: row.message,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

/** The cached state — 5s TTL, then falls back to the last known state on a
    read error (fail-open doctrine above). Never throws. */
export async function getMaintenanceState(): Promise<MaintenanceStateWire> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) return cache.state;
  try {
    const state = await readState();
    cache = { at: now, state };
    return state;
  } catch (e) {
    console.warn("[maintenance] state read failed — serving last known state:", e instanceof Error ? e.message : e);
    if (cache) return cache.state;
    return { enabled: false, message: null, updatedBy: null, updatedAt: null };
  }
}

export async function isMaintenanceOn(): Promise<boolean> {
  return (await getMaintenanceState()).enabled;
}

/** The UNCACHED state — for callers that need the real pre-write baseline
 *  (the toggle route's audit classification reads this; a cached `before`
 *  mislabeled flips as NOTICE within the 5s cache window). Throws on a DB
 *  error (unlike getMaintenanceState's fail-open read): the toggle route is
 *  behind the ADMIN gate and its error handling is handleApi's. */
export async function readMaintenanceStateFresh(): Promise<MaintenanceStateWire> {
  return readState();
}

/** Writer — the Settings toggle. Upserts the singleton, invalidates the
    cache in-process (other instances converge within the 5s TTL). */
export async function setMaintenanceState(input: {
  enabled?: boolean;
  message?: string | null;
  updatedBy: string;
}): Promise<MaintenanceStateWire> {
  const current = await readState();
  const enabled = input.enabled ?? current.enabled;
  const message = input.message !== undefined ? input.message : current.message;
  const row = await db.maintenanceState.upsert({
    where: { id: 1 },
    create: { id: 1, enabled, message, updatedBy: input.updatedBy, updatedAt: new Date() },
    update: { enabled, message, updatedBy: input.updatedBy, updatedAt: new Date() },
  });
  const state: MaintenanceStateWire = {
    enabled: row.enabled,
    message: row.message,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
  cache = { at: Date.now(), state };
  return state;
}

/** The session role for the chokepoint gate — a light cookie parse + JWT
    verify (lib/jwt, deliberately NOT lib/auth: auth.ts sits on top of
    api.ts and this gate runs INSIDE handleApi, so the import edge must
    stay acyclic). Anonymous → null. */
async function roleFromRequest(req: Request): Promise<string | null> {
  const cookie = req.headers.get("cookie");
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== SESSION_COOKIE) continue;
    const token = rest.join("=");
    if (!token) return null;
    const claims = await verifySession(token);
    return claims?.role ?? null;
  }
  return null;
}

/**
 * THE maintenance seam — called from handleApi for every request. Returns a
 * 503 response when the gate is closed for this caller, or null to let the
 * request through. Door model (2026-11-26): the EMPLOYEE door always passes
 * (staff keep working from the intranet and the operator must always be able
 * to reach the switch); on the PUBLIC door, ADMIN sessions pass and everyone
 * else gets the structured MAINTENANCE envelope the SPA reads.
 */
export async function maintenanceGateResponse(req: Request | undefined): Promise<Response | null> {
  try {
    if (!req || !(req instanceof Request)) return null;
    const pathname = new URL(req.url).pathname.replace(/\/+$/, "") || "/";
    if (MAINTENANCE_EXEMPT_PATHS.has(pathname)) return null;
    const state = await getMaintenanceState();
    if (!state.enabled) return null;
    // The employee door keeps operating during maintenance (2026-11-26) —
    // staff sign-in, staff tools and the operator's own console are not
    // part of the outage.
    if (isEmployeeDoor(req)) return null;
    const role = await roleFromRequest(req);
    if (role === "ADMIN") return null;
    return NextResponse.json(
      { error: MAINTENANCE_LOCKED_MESSAGE, details: { code: "MAINTENANCE" } },
      { status: 503 }
    );
  } catch (e) {
    // The gate must never take the system down with it — fail open.
    console.warn("[maintenance] gate check failed — allowing request:", e instanceof Error ? e.message : e);
    return null;
  }
}
