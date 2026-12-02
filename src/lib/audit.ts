// ============================================================================
// RMIS — Audit logging (spec §11). Fire-and-forget; writes a [AUDIT] JSON
// console line (SIEM) + a row in audit_logs. No PII/passwords/tokens.
//
// 2026-11-25 Phase 1 (reliable telemetry) — auditLog() self-enriches from
// the request telemetry context (lib/telemetry.ts, built by handleApi):
// requestId, source/edge IP attribution, forwarded chain, user agent and
// session fingerprint attach automatically to EVERY event, and auth-family
// events get their attempted identifier extracted at write time (the
// correlation key for the detection engine). Explicit fields on the event
// always win over context — runbooks that audit outside a request pass
// what they know.
// ============================================================================

import { db } from "@/lib/db";
import { getRequestTelemetry } from "@/lib/telemetry";
import { AUTH_THREAT_ACTIONS, attemptedIdentifier } from "@/lib/threat-intel";
import { emitAuditEvent } from "@/lib/audit-hub";

export type AuditEvent = {
  userId?: string | null;
  userLabel?: string | null;
  userRole?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | number | null;
  description?: string | null;
  ipAddress?: string | null;
  /** 2026-11-25 security pass — attacker tooling fingerprint (see
   *  auditClientContext in lib/api). Best-effort: legacy writers omit it. */
  userAgent?: string | null;
  // ── Phase 1 telemetry — all optional; the request context fills them in.
  edgeIp?: string | null;
  forwardedChain?: string | null;
  requestId?: string | null;
  sessionId?: string | null;
  /** The account/username an auth event targeted. Auto-extracted for the
   *  auth family from the canonical description when omitted. */
  attemptedIdentifier?: string | null;
};

export const AUDIT_ACTIONS = [
  // LOCKSTEP RULE (2026-11-25c): this list is mirrored 1:1 into
  // src/lib/state-machines.ts AUDIT_ACTION_KEYS, whose copy is what
  // GET /api/meta/state-machines serves as the audit trail's states.
  // Adding an action here means adding it there too (that file carries the
  // same rule in reverse) — the 2026-11-25c audit fixed a nine-action drift.
  "LOGIN_SUCCESS", "LOGIN_FAILED", "LOGIN_UNVERIFIED", "LOGIN_BLOCKED_EXTERNAL", "STAFF_ACCESS_BLOCKED_EXTERNAL",
  "PASSWORD_CHANGED", "PASSWORD_CHANGE_FAILED", "PASSWORD_RESET_REQUESTED", "PASSWORD_RESET_COMPLETED",
  "LOGOUT", "USER_CREATED", "USER_UPDATED", "USER_DISABLED", "USER_DELETED", "USER_ROLE_CHANGED",
  "APPLICATION_SUBMITTED", "APPLICATION_STATUS_CHANGED", "APPLICATION_STATUS_BULK_ADVANCED",
  "APPLICATION_CANCELLED", "ASSESSMENT_SUBMITTED",
  "JOB_POSTING_CREATED", "JOB_POSTING_UPDATED", "JOB_POSTING_DELETED",
  "POSITION_CREATED", "POSITION_UPDATED",
  "REFERENCE_OPTION_ADDED",
  "DOCUMENT_UPLOADED", "DOCUMENT_DELETED",
  "PROFILE_UPDATED", "PROFILE_COMPLETED", "PROFILE_CLEARED",
  "DIRECT_EMAIL_SENT", "NOTICE_SENT", "NOTICES_BULK_SENT", "REGRET_LETTERS_BULK_SENT",
  "CONTACT_REQUEST_SUBMITTED", "CONTACT_REQUEST_UPDATED", "CONTACT_REQUEST_REPLIED",
  "ROLE_CREATED", "ROLE_UPDATED", "ROLE_DELETED",
  "AI_PROVIDER_UPDATED",
  // 2026-11-25 — the portal announcements surface's own verbs (the staff
  // management pass: publish / edit / retire on Settings › Announcements).
  "ANNOUNCEMENT_CREATED", "ANNOUNCEMENT_UPDATED", "ANNOUNCEMENT_DELETED",
  // 2026-11-25 Phase 4/5 — the security surface's own actions are audited
  // too: the administrators who investigate, respond and export are ON the
  // immutable trail (lib reviewer directive).
  "SOURCE_BLOCKED", // a blocked source was refused at the gate (throttled)
  "SECURITY_SOURCE_BLOCKED", "SECURITY_SOURCE_UNBLOCKED",
  "SECURITY_INCIDENT_UPDATED",
  "SECURITY_EVIDENCE_EXPORTED",
  // 2026-11-25/26 — the maintenance gate's own family (state-machine #46).
  // The lockstep fix of the 2026-11-26 gap audit: these four were written
  // since the gate shipped but absent from this canonical list.
  "MAINTENANCE_ENABLED", "MAINTENANCE_DISABLED", "MAINTENANCE_NOTICE",
  // Deliberately NOT in threat-intel's AUTH_THREAT_ACTIONS: a public-door
  // sign-in refused during a closure is an AVAILABILITY event (every
  // applicant hits it), not a credential attack — the login route skips
  // recordLoginFailure for the same reason. Grading it would flood the
  // incident surface with non-threats during every outage.
  "LOGIN_BLOCKED_MAINTENANCE",
  // Written only by the OTP-outage activation runbook (deploy/) — listed so
  // the canonical vocabulary covers every action the system can emit.
  "ACCOUNT_ACTIVATED_OTP_OUTAGE",
] as const;

/** Canonical audit actor label — ONE shape everywhere (was hand-built in 18
 *  routes as `${username} (${email})`; new code must use this helper). */
export function userLabelOf(user: { username: string; email: string }): string {
  return `${user.username} (${user.email})`;
}

export function auditLog(event: AuditEvent): void {
  void (async () => {
    try {
      // Phase 1 — the request context fills every attribution field the
      // caller didn't set. Fire-and-forget continuations inherit the
      // AsyncLocalStorage store, so detached writes keep their telemetry.
      const t = getRequestTelemetry();
      const isAuthEvent = (AUTH_THREAT_ACTIONS as readonly string[]).includes(event.action);
      const row = await db.auditLog.create({
        data: {
          userId: event.userId ?? null,
          userLabel: event.userLabel ?? null,
          userRole: event.userRole ?? "SYSTEM",
          action: event.action,
          entityType: event.entityType ?? null,
          entityId: event.entityId != null ? String(event.entityId) : null,
          description: event.description ?? null,
          ipAddress: event.ipAddress ?? t?.sourceIp ?? null,
          edgeIp: event.edgeIp ?? t?.edgeIp ?? null,
          forwardedChain: event.forwardedChain ?? t?.forwardedChain ?? null,
          userAgent: event.userAgent ?? t?.userAgent ?? null,
          requestId: event.requestId ?? t?.requestId ?? null,
          sessionId: event.sessionId ?? t?.sessionId ?? null,
          attemptedIdentifier:
            event.attemptedIdentifier ??
            (isAuthEvent ? attemptedIdentifier(event.description ?? null) : null),
        },
      });
      console.log(`[AUDIT] ${JSON.stringify({ ...event, timestamp: new Date().toISOString() })}`);
      // 2026-11-25 realtime pass — fan the fresh row out to the audit-hub so
      // the live consoles (dashboard mirror + the main Settings ledger)
      // refetch the instant an event lands. Best-effort, never awaited by
      // the caller, never breaks the write (see lib/audit-hub).
      emitAuditEvent({
        id: row.id,
        action: row.action,
        userLabel: row.userLabel,
        userRole: row.userRole,
        ipAddress: row.ipAddress,
        at: row.timestamp.toISOString(),
      });
    } catch {
      // never break the operation (spec §11)
    }
  })();
}
