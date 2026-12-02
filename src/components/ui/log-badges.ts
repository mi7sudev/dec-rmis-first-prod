// ============================================================================
// RMIS — shared log-table badge + monogram helpers. ONE vocabulary for every
// log table that renders audit/email rows (Settings Audit Log + Email Notices
// panels, admin Dashboard compact mirrors): the reui c-table-9 template
// semantics — the Action/Status badge is colored by what the event did
// (success = created/completed, destructive = removed or denied, info-light =
// changed, secondary = routine session/notice traffic, outline = unknown).
// Extracted from settings.tsx when the admin dashboard grew its compact
// audit + email notice tables (Task 47) so the two surfaces cannot drift.
// ============================================================================

import { nameInitials } from "@/components/ui/shell";
import { deliveryStatusMeta } from "@/lib/status-ui";

export type AuditBadgeVariant = "success" | "info-light" | "destructive" | "secondary" | "outline";

export const AUDIT_BADGE_VARIANTS: Record<string, AuditBadgeVariant> = {
  LOGIN_SUCCESS: "success",
  PASSWORD_CHANGED: "success",
  USER_CREATED: "success",
  APPLICATION_SUBMITTED: "success",
  ASSESSMENT_SUBMITTED: "success",
  JOB_POSTING_CREATED: "success",
  POSITION_CREATED: "success",
  REFERENCE_OPTION_ADDED: "success",
  DOCUMENT_UPLOADED: "success",
  PROFILE_COMPLETED: "success",
  LOGIN_FAILED: "destructive",
  LOGIN_UNVERIFIED: "destructive",
  LOGIN_BLOCKED_EXTERNAL: "destructive",
  STAFF_ACCESS_BLOCKED_EXTERNAL: "destructive",
  PASSWORD_CHANGE_FAILED: "destructive",
  USER_DISABLED: "destructive",
  USER_DELETED: "destructive",
  JOB_POSTING_DELETED: "destructive",
  DOCUMENT_DELETED: "destructive",
  PROFILE_CLEARED: "destructive",
  USER_UPDATED: "info-light",
  USER_ROLE_CHANGED: "info-light",
  APPLICATION_STATUS_CHANGED: "info-light",
  APPLICATION_CANCELLED: "info-light",
  JOB_POSTING_UPDATED: "info-light",
  POSITION_UPDATED: "info-light",
  PROFILE_UPDATED: "info-light",
  CONTACT_REQUEST_UPDATED: "info-light",
  CONTACT_REQUEST_REPLIED: "info-light",
  ROLE_UPDATED: "info-light",
  AI_PROVIDER_UPDATED: "info-light",
  LOGOUT: "secondary",
  PASSWORD_RESET_REQUESTED: "secondary",
  CONTACT_REQUEST_SUBMITTED: "secondary",
  DIRECT_EMAIL_SENT: "secondary",
  NOTICE_SENT: "secondary",
  NOTICES_BULK_SENT: "secondary",
  REGRET_LETTERS_BULK_SENT: "secondary",
  // Written by routes/runbooks before this map listed them — they rendered
  // the generic outline chip. Variants follow the same grammar as above.
  PASSWORD_RESET_COMPLETED: "success",
  ROLE_CREATED: "success",
  ROLE_DELETED: "destructive",
  ACCOUNT_ACTIVATED_OTP_OUTAGE: "success",
  // 2026-11-25 Phase 4/5 — the security surface's own actions (investigate,
  // respond, export) ride the same grammar so the audit table reads them
  // like any other event.
  SOURCE_BLOCKED: "destructive",
  SECURITY_SOURCE_BLOCKED: "destructive",
  SECURITY_SOURCE_UNBLOCKED: "success",
  SECURITY_INCIDENT_UPDATED: "info-light",
  SECURITY_EVIDENCE_EXPORTED: "secondary",
};

export function auditBadgeVariant(action: string): AuditBadgeVariant {
  return AUDIT_BADGE_VARIANTS[action] ?? "outline";
}

/** Template AvatarFallback initials — the canonical audit label is
 * "username (email)", so the parenthetical is stripped first
 * ("jdoe (j@dost.gov.ph)" → "J", "Eric Casila (…)" → "EC"). */
export function auditInitials(label: string | null): string {
  return nameInitials((label ?? "System").replace(/\s*\([^)]*\)\s*$/, "").trim() || "System");
}

/** Delivery status → audit-style badge variant (the Action-badge grammar).
 *  Derives from the ONE delivery-status vocabulary (status-ui
 *  deliveryStatusMeta) instead of hand-repeating sent/failed/skipped/mock —
 *  a new stored status now renders consistently on every ledger surface.
 *  Grammar adapters: ok→success, bad→destructive, neutral→secondary,
 *  warn/info→outline (mock stays a quiet outline chip here). */
const DELIVERY_VARIANT_TO_AUDIT: Record<string, AuditBadgeVariant> = {
  ok: "success",
  bad: "destructive",
  neutral: "secondary",
  warn: "outline",
  info: "outline",
};

export function emailBadgeVariant(status: string): AuditBadgeVariant {
  // An empty status is not a real state — keep the unknown chip (a queued
  // neutral would read as routine traffic for a row that never landed).
  if (!status || !status.trim()) return "outline";
  return DELIVERY_VARIANT_TO_AUDIT[deliveryStatusMeta(status).variant] ?? "outline";
}

/** Recipient monogram initials ("john.doe@dost.gov.ph" → "JD"). */
export function emailInitials(address: string): string {
  const local = (address.split("@")[0] ?? "").trim();
  const parts = local.split(/[._\-+]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts.map((p) => p.charAt(0)).join("") : local.charAt(0);
  return (letters || "·").slice(0, 2).toUpperCase();
}
