// ============================================================================
// RMIS — Application cancellation (spec §6.2, §7.7). APPLICANT-only, own
// applications; cancellable only while the status is in the Applied stage.
// Deleting re-opens the position for a fresh application.
// State-registry pass 2026-11-23: the guard is FAIL-CLOSED on unknown stored
// statuses (a typo'd status can no longer masquerade as "Applied" and become
// cancellable), and the mutation writes an APPLICATION_CANCELLED audit row —
// it was the only destructive mutation with no trail.
// ============================================================================

import { db } from "@/lib/db";
import { ApiError, auditClientContext, getClientIp, handleApi, ok } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { stageForStatus, isKnownApplicationStatus } from "@/lib/status";
import { auditLog, userLabelOf } from "@/lib/audit";

export const DELETE = handleApi(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireRouteAccess(req, "applications/[id]", "DELETE");
  const raw = (await ctx.params).id;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError("Invalid id", 400);

  const app = await db.application.findUnique({ where: { id } });
  if (!app) throw new ApiError("Application not found", 404);

  // Ownership check — applicants may only cancel their own applications.
  if (app.applicantId !== user.applicantId) {
    throw new ApiError("Forbidden", 403);
  }

  // Cancellable only while "Applied" (spec §4.3, §7.7) — and only when the
  // stored status is a KNOWN spelling (fail-closed: display keeps the lenient
  // fallback, state-changing guards do not guess).
  if (!isKnownApplicationStatus(app.status) || stageForStatus(app.status) !== "Applied") {
    throw new ApiError(
      "This application is already being processed. Please contact HR if you wish to withdraw.",
      400
    );
  }

  await db.application.delete({ where: { id } });

  auditLog({
    userId: user.id,
    userLabel: userLabelOf(user),
    userRole: user.role,
    action: "APPLICATION_CANCELLED",
    entityType: "application",
    entityId: id,
    description: `Application ${id} cancelled by the applicant (${app.jobId ? `posting #${app.jobId}` : "unknown posting"})`,
    ...auditClientContext(req),
  });

  return ok({ id, cancelled: true });
});
