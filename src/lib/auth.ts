// ============================================================================
// RMIS — Route guards + two-tier network access (spec §2, §12)
// Role derivation: User.role column (ADMIN | EVALUATOR | APPLICANT).
// Staff intranet tier: classification per spec §2.2 (private/loopback/CGNAT/
// link-local/IPv6-ULA = intranet; last XFF entry is authoritative). Enforcement
// is controlled by INTRANET_ENFORCEMENT ("on"|"off") — implemented at the three
// chokepoints (login, session, requireRole) exactly as the spec defines.
// ============================================================================

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { SESSION_COOKIE, verifySession, type SessionClaims } from "@/lib/jwt";
import { isSystemRoleKey, parseCapabilities, REMOTE_ACCESS_CAPABILITY } from "@/lib/capabilities";
import {
  getClientIp,
  requestHost,
  isStaffHost,
  isPublicHost,
  isLoopbackHost,
  isPrivateIp,
  isIntranetSourceIp,
  isIntranetRequest,
  isTrustedGate,
  isEmployeeDoor,
} from "@/lib/net-classify";

// The network classification (client IP, host resolution, the two-door
// allowlists, intranet/trust verdicts) lives in lib/net-classify — the leaf
// module both auth.ts and lib/maintenance.ts sit on top of (maintenance's
// gate runs inside handleApi, so its import edge must stay acyclic). The
// re-export below keeps the historical import surface (turnstile, the auth
// routes and role-policy import these names from "@/lib/auth").
export {
  getClientIp,
  requestHost,
  isStaffHost,
  isPublicHost,
  isLoopbackHost,
  isPrivateIp,
  isIntranetSourceIp,
  isIntranetRequest,
  isTrustedGate,
  isEmployeeDoor,
};

export type AuthedUser = {
  claims: SessionClaims;
  id: string;
  username: string;
  email: string;
  // Role.key — a system tier (ADMIN | EVALUATOR | APPLICANT) or a dynamic
  // Role.key (Task 62). Tier-specific behavior is decided by isSystemRoleKey
  // checks; anything non-APPLICANT rides the staff intranet tier.
  role: string;
  firstName: string | null;
  lastName: string | null;
  applicantId: number | null;
  // Division-scoped officers (2026-11-25): User.division, resolved with the
  // same session lookup. null for the system tiers in practice — scoping is
  // decided by lib/division-scope.ts, which only honors it on dynamic roles.
  division: string | null;
};

/** The staff tier: ADMIN, EVALUATOR, and every dynamic officer role. Only
 *  APPLICANT is the public-portal tier (spec §2.2 chokepoint law). */
export function isStaffRole(role: string): boolean {
  return role !== "APPLICANT";
}

// Intranet classification uses the SAME spoof-resistant IP contract as
// audit/rate-limiting (lib/net-classify getClientIp — LAST XFF entry). The
// whole classifier — isPrivateIp, isIntranetRequest, the two-door host
// helpers (requestHost/isStaffHost/isPublicHost/isLoopbackHost),
// isTrustedGate and the maintenance door verdict isEmployeeDoor — lives in
// lib/net-classify (the leaf api.ts, auth.ts and lib/maintenance.ts all sit
// on) and is re-exported from this module for its historical import surface.

export const STAFF_INTRANET_MESSAGE =
  "Staff accounts can only be used from the MIRDC intranet. Please connect to the office network or VPN and try again.";

// ── The remote door (2026-11-25 user direction) ─────────────────────────────
// "The admin IP is not fixed to 21.0.0.1 — it depends on the desktop or device
// the admin is using." Trust here rides the ACCOUNT'S ROLE, never a fixed
// address: a DYNAMIC role whose stored checklist carries access.remote may
// sign in and hold a staff session from a public network, so the owner can
// monitor the system from anywhere. The system tiers (ADMIN / EVALUATOR) keep
// the §2.2 intranet law untouched — the exception is a per-role, admin-
// tickable datum, read from the Role row at every chokepoint (fail closed on
// any read error).
export async function roleMaySignRemote(role: string): Promise<boolean> {
  if (isSystemRoleKey(role)) return false; // built-in tiers: intranet law stands
  try {
    const row = await db.role.findUnique({ where: { key: role }, select: { capabilities: true } });
    if (!row) return false; // unknown/missing registry row → no exception
    return parseCapabilities(row.capabilities).includes(REMOTE_ACCESS_CAPABILITY);
  } catch {
    return false; // fail closed — a DB blip must never open the public door
  }
}

/** Read + verify the session cookie and re-check the user row (fail closed). */
export async function getSessionFromReq(req: Request): Promise<AuthedUser | null> {
  const jar = await import("next/headers").then((m) => m.cookies());
  const token: string | undefined = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const claims = await verifySession(token);
  if (!claims) return null;
  const user = await db.user.findUnique({
    where: { id: claims.id },
    include: { applicant: { select: { id: true, isProfileComplete: true } } },
  });
  if (!user || user.blocked) return null;
  const applicantId = user.applicant?.id ?? null;
  return {
    claims,
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    applicantId,
    division: user.division ?? null,
  };
}

async function requireAuth(req: Request): Promise<AuthedUser> {
  const user = await getSessionFromReq(req);
  if (!user) throw new ApiError("Unauthorized", 401);
  return user;
}

async function requireRole(req: Request, roles: string[]): Promise<AuthedUser> {
  const user = await requireAuth(req);
  if (isStaffRole(user.role) && !isIntranetRequest(req) && !(await roleMaySignRemote(user.role))) {
    throw new ApiError(STAFF_INTRANET_MESSAGE, 403);
  }
  if (!roles.includes(user.role)) throw new ApiError("Forbidden: insufficient role", 403);
  return user;
}

export function requireApplicantFromReq(req: Request) {
  return requireRole(req, ["APPLICANT"]);
}

/** EVALUATOR or ADMIN. */
export function requireEvaluatorFromReq(req: Request) {
  return requireRole(req, ["EVALUATOR", "ADMIN"]);
}

export function requireAdminFromReq(req: Request) {
  return requireRole(req, ["ADMIN"]);
}

export { requireAuth };

/** Resolve the applicant profile row for the signed-in applicant. */
export async function requireApplicantRow(req: Request) {
  const user = await requireApplicantFromReq(req);
  const applicant = await db.applicant.findUnique({ where: { userId: user.id } });
  if (!applicant) throw new ApiError("Applicant profile not found", 404);
  return { user, applicant };
}
