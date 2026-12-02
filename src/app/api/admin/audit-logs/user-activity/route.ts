// ============================================================================
// RMIS — GET /api/admin/audit-logs/user-activity (ADMIN, 2026-11-28)
//        ?userId={id} | ?label={userLabel}&role={userRole}   ·   ?hours=1..72
//
// The Audit Log row-menu "Track user" feature: ONE user's recorded actions
// over the last 24 hours, reconstructed from the immutable AuditLog trail and
// translated into plain-English sentences so an administrator can READ the
// story instead of decoding action constants ("Failed a sign-in attempt for
// "admin@mirdc…" from 21.0.0.1 (Manila, PH)" — not LOGIN_FAILED, id 8451).
//
// Matching follows the trail's own identity rules:
//   • userId present  → every event the account wrote (the precise lens).
//   • otherwise       → userLabel (+ userRole when given) — the lens for
//     SYSTEM events, which carry no userId ("System" wrote them all).
//
// Summary numbers are computed over the WHOLE window (groupBy aggregates);
// the event list itself is capped at the newest 300 (truncated flag says so).
// Places ride the SAME IpIntel cache the ledger uses — no new lookups, private
// intranet IPs stay inside the network boundary. Read-only: tracking never
// writes an audit event (opening a lens is not an auditable act).
// ============================================================================

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApi, ok } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { avatarUrlFromPath } from "@/lib/avatar";
import { enrichIps, type IpIntelView } from "@/lib/ip-intel";
import { attemptedIdentifier } from "@/lib/threat-intel";
import { isErrorAction, humanizeAction, AUDIT_ERROR_ACTIONS } from "@/lib/audit-filters";

export const dynamic = "force-dynamic";

const querySchema = z
  .object({
    userId: z.string().trim().min(1).optional(),
    label: z.string().trim().min(1).optional(),
    role: z.string().trim().min(1).optional(),
    hours: z.coerce.number().int().min(1).max(72).default(24),
  })
  .refine((v) => !!v.userId || !!v.label, { message: "userId or label is required" });

/** Failure family + error grading + plain-English shaping live in
 *  lib/audit-filters — the ONE grammar shared with the trace endpoint (was
 *  byte-identical clones here). */

/**
 * Action constant → the plain-English VERB PHRASE the sentence is built
 * around. Written for a human skimming a security feed: each phrase already
 * says in words what happened (the reui trace rule — status is carried by
 * words first, color second), including failures.
 */
function phraseFor(action: string): string {
  if (/^LOGIN_BLOCKED_EXTERNAL$/.test(action)) return "Was refused at the door — their network is blocked";
  if (/^STAFF_ACCESS_BLOCKED_EXTERNAL$/.test(action)) return "Tried the staff door from a blocked network";
  if (/^LOGIN_UNVERIFIED$/.test(action)) return "Tried to sign in before verifying the account";
  if (/^LOGIN_FAILED$/.test(action)) return "Failed a sign-in attempt";
  if (/^LOGIN_SUCCESS$/.test(action)) return "Signed in successfully";
  if (/^LOGIN_/.test(action)) return "Went through the sign-in flow";
  if (/^LOGOUT$/.test(action)) return "Signed out";
  if (/^SESSION_/.test(action)) return "Refreshed their session";
  if (/^PASSWORD_CHANGE_FAILED$/.test(action)) return "Failed a password change";
  if (/^PASSWORD_CHANGE_SUCCESS$/.test(action)) return "Changed their password";
  if (/^PASSWORD_RESET_REQUESTED$/.test(action)) return "Requested a password reset";
  if (/^PASSWORD_RESET_COMPLETED$/.test(action)) return "Completed a password reset";
  if (/^PASSWORD_/.test(action)) return "Managed a password";
  if (/^(SIGNUP|REGISTER|ACCOUNT_CREAT)/.test(action)) return "Registered a new account";
  if (/^ACCOUNT_VERIFY/.test(action)) return "Verified their account";
  if (/^EMAIL_VERIFY/.test(action)) return "Handled an email verification";
  if (/^PROFILE_/.test(action)) return "Updated their profile";
  if (/^DOCUMENT_/.test(action)) return "Worked on application documents";
  if (/^(APPLICATION_SUBMITTED|APPLICATION_CREATED|JOB_APPLY)/.test(action)) return "Submitted a job application";
  if (/^APPLICATION_STATUS_CHANGED$/.test(action)) return "Moved an application to a new status";
  if (/^APPLICATION_/.test(action)) return "Worked on a job application";
  if (/^JOB_/.test(action)) return "Managed a job posting";
  if (/^USER_/.test(action)) return "Managed a user account";
  if (/^ROLE_/.test(action)) return "Managed a role";
  if (/^SECURITY_SOURCE_BLOCKED$/.test(action)) return "Blocked a network source";
  if (/^SECURITY_SOURCE_UNBLOCKED$/.test(action)) return "Lifted a block on a network source";
  if (/^SECURITY_INCIDENT_/.test(action)) return "Responded to a security detection";
  if (/^AUDIT_/.test(action)) return "Reviewed the audit trail";
  if (/^(NOTICE|EMAIL|SMS)_/.test(action)) return "Sent a notice";
  if (/^CONTACT_/.test(action)) return "Handled a contact request";
  if (/^(AI_|EVALUATION_|SCREENING_)/.test(action)) return "Worked on a screening evaluation";
  if (/^(SETTINGS|MAINTENANCE|SYSTEM)_/.test(action)) return "Changed a system setting";
  return humanizeAction(action);
}

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "admin/audit-logs", "GET");

  const sp = new URL(req.url).searchParams;
  const q = querySchema.parse({
    userId: sp.get("userId") ?? undefined,
    label: sp.get("label") ?? undefined,
    role: sp.get("role") ?? undefined,
    hours: sp.get("hours") ?? undefined,
  });

  const now = Date.now();
  const from = new Date(now - q.hours * 3_600_000);
  const to = new Date(now);

  const subject: Prisma.AuditLogWhereInput = q.userId
    ? { userId: q.userId }
    : { userLabel: q.label as string, ...(q.role ? { userRole: q.role } : {}) };
  const where: Prisma.AuditLogWhereInput = { ...subject, timestamp: { gte: from, lte: to } };

  // Full-window aggregates (the summary must not lie when the list is capped).
  const [rows, total, sourceGroups, entityGroups, firstRow, failures] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { timestamp: "desc" }, take: 300 }),
    db.auditLog.count({ where }),
    db.auditLog.groupBy({ by: ["ipAddress"], _count: { ipAddress: true }, where }),
    db.auditLog.groupBy({ by: ["entityType", "entityId"], where }),
    db.auditLog.findFirst({ where, orderBy: { timestamp: "asc" }, select: { timestamp: true } }),
    db.auditLog.count({ where: { ...where, action: { in: [...AUDIT_ERROR_ACTIONS] } } }),
  ]);

  // Places ride the shared IpIntel cache — ONE enrich call for the page's
  // distinct sources (cache-first; failures tombstoned by the lib).
  const distinctIps = sourceGroups.map((g) => g.ipAddress).filter((v): v is string => !!v);
  const intelByIp: Record<string, IpIntelView> = distinctIps.length > 0
    ? await enrichIps(distinctIps)
    : {};

  // Actor avatar (the ONE path resolver) — applicant actors carry a real photo.
  let avatarUrl: string | null = null;
  if (q.userId) {
    const applicant = await db.applicant.findFirst({
      where: { userId: q.userId },
      select: { avatarPath: true },
    });
    if (applicant?.avatarPath) avatarUrl = avatarUrlFromPath(applicant.avatarPath);
  }

  const events = rows.map((r) => {
    const intel = r.ipAddress ? intelByIp[r.ipAddress] ?? null : null;
    const place = intel && !intel.isPrivate && intel.source !== "unknown"
      ? [intel.city, intel.countryCode].filter(Boolean).join(", ") || intel.country
      : null;
    const phrase = phraseFor(r.action);
    // The failed attempt's target — the stored column first, the canonical
    // description parse as the fallback (pre-telemetry rows).
    const attempted = r.attemptedIdentifier ?? attemptedIdentifier(r.description ?? "");
    // Entity refs are kept only when they READ like refs a human can parse
    // ("Application #163") — a cuid entity id ("user #cmx03vxj…") is noise,
    // and the stored detail line already carries the specifics.
    const entityRef = r.entityType && r.entityId && /^\d+$/.test(r.entityId)
      ? `${r.entityType} #${r.entityId}`
      : null;
    let sentence = phrase;
    if (r.action === "LOGIN_FAILED" && attempted) sentence += ` for "${attempted}"`;
    if (entityRef) sentence += ` — ${entityRef}`;
    if (r.ipAddress && r.ipAddress !== "unknown") sentence += ` · ${r.ipAddress}${place ? ` (${place})` : ""}`;

    return {
      id: r.id,
      at: r.timestamp.toISOString(),
      action: r.action,
      sentence,
      detail: r.description,
      ip: r.ipAddress,
      place,
      entity: entityRef,
      error: isErrorAction(r.action),
      role: r.userRole,
    };
  });

  return ok({
    user: {
      userId: q.userId ?? null,
      // Self-contained subject — when the caller only passed userId, the
      // trail's own label/role fill the identity in (the modal header and
      // any later consumer read ONE response).
      label: q.label ?? rows[0]?.userLabel ?? null,
      role: q.role ?? rows[0]?.userRole ?? null,
      avatarUrl,
    },
    window: { hours: q.hours, from: from.toISOString(), to: to.toISOString() },
    summary: {
      events: total,
      failures,
      sources: distinctIps.slice(0, 8),
      sourcesCount: distinctIps.length,
      entities: entityGroups.filter((g) => g.entityType && g.entityId).length,
      firstSeen: firstRow?.timestamp.toISOString() ?? null,
      lastSeen: rows[0]?.timestamp.toISOString() ?? null,
    },
    truncated: total > rows.length,
    events,
  });
});
