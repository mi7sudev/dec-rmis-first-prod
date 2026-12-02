// ============================================================================
// RMIS — /api/admin/maintenance (ADMIN; dynamic roles carrying the
// system.maintain capability via ROUTE_CAPABILITIES). The Settings →
// Maintenance panel's two verbs:
//   · GET  — the full singleton state (enabled, message, updatedBy, at).
//   · POST — { enabled?, message? }: either field may arrive alone; applied
//     additively by setMaintenanceState. Every change is audited
//     (MAINTENANCE_ENABLED / MAINTENANCE_DISABLED / MAINTENANCE_NOTICE) —
//     the audit trail shows exactly when the doors closed and reopened.
// The toggle route is reachable DURING maintenance for admins (the gate
// exempts ADMIN sessions), so the operator who closed the doors can always
// reopen them.
// ============================================================================

import { handleApi, ok, auditClientContext, ApiError } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { maintenanceToggleSchema } from "@/lib/validation";
import { auditLog, userLabelOf } from "@/lib/audit";
import { getMaintenanceState, readMaintenanceStateFresh, setMaintenanceState } from "@/lib/maintenance";

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "admin/maintenance", "GET");
  return ok(await getMaintenanceState());
});

export const POST = handleApi(async (req: Request) => {
  const user = await requireRouteAccess(req, "admin/maintenance", "POST");
  const body = (await req.json().catch(() => null)) as unknown;
  const parsed = maintenanceToggleSchema.parse(body);
  if (parsed.enabled === undefined && parsed.message === undefined) {
    throw new ApiError("Nothing to update — send enabled or message.", 400);
  }

  const label = userLabelOf(user);
  // The FRESH pre-write baseline (2026-11-26 gap audit): the cached read
  // mislabeled flips as NOTICE whenever a toggle landed inside the 5s cache
  // window. The write path re-reads fresh internally; classification must
  // meet the same bar.
  const before = await readMaintenanceStateFresh();
  const state = await setMaintenanceState({
    ...(parsed.enabled !== undefined ? { enabled: parsed.enabled } : {}),
    ...(parsed.message !== undefined ? { message: parsed.message ?? null } : {}),
    updatedBy: label,
  });

  // The audit action reflects WHAT changed, not just the resulting state —
  // and a true no-op (nothing the request carried actually differed) writes
  // NO row at all, the same real-transitions-only doctrine as the contact
  // request triage (a same-status PATCH there is a no-op too).
  const flipped =
    parsed.enabled !== undefined && parsed.enabled !== before.enabled
      ? parsed.enabled
        ? "MAINTENANCE_ENABLED"
        : "MAINTENANCE_DISABLED"
      : null;
  const messageChanged =
    parsed.message !== undefined && (parsed.message ?? null) !== before.message;
  const action = flipped ?? (messageChanged ? "MAINTENANCE_NOTICE" : null);
  if (!action) {
    return ok(state);
  }
  auditLog({
    userId: user.id,
    userLabel: label,
    userRole: user.role,
    action,
    entityType: "system",
    entityId: null,
    description:
      action === "MAINTENANCE_ENABLED"
        ? "Maintenance mode enabled — the portal is closed to everyone except administrators"
        : action === "MAINTENANCE_DISABLED"
          ? "Maintenance mode disabled — the portal is open again"
          : "Maintenance notice updated",
    ...auditClientContext(req),
  });

  return ok(state);
});
