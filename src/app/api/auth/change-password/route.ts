// ============================================================================
// RMIS — POST /api/auth/change-password (Task 35, Account Settings).
// Any signed-in role. Body { currentPassword, newPassword } — the CURRENT
// password is re-verified against the stored bcrypt hash (login-grade
// check), the new one must differ, then the hash is rotated and a
// PASSWORD_CHANGED audit row is written. The session cookie is untouched:
// the JWT carries only stable claims (id/email/name/role), so the user
// stays signed in on every device including this one.
// ============================================================================

import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { ApiError, auditClientContext, getClientIp, handleApi, ok } from "@/lib/api";
import { changePasswordSchema, passwordIdentityViolation } from "@/lib/validation";
import { auditLog, userLabelOf } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/role-policy";

export const POST = handleApi(async (req: Request) => {
  const session = await requireRouteAccess(req, "auth/change-password", "POST");

  const body = (await req.json().catch(() => null)) as unknown;
  const { currentPassword, newPassword } = changePasswordSchema.parse(body);

  const user = await db.user.findUnique({ where: { id: session.id } });
  if (!user) throw new ApiError("Unauthorized", 401);

  // Login-grade re-verification of the CURRENT password (fail closed).
  const valid = await bcrypt.compare(currentPassword, user.password);
  if (!valid) {
    auditLog({
      userId: user.id,
      userLabel: userLabelOf(user),
      userRole: user.role,
      action: "PASSWORD_CHANGE_FAILED",
      entityType: "user",
      entityId: user.id,
      description: "Password change attempt failed: current password did not match",
      ...auditClientContext(req),
    });
    throw new ApiError("Current password is incorrect.", 400);
  }

  if (currentPassword === newPassword) {
    throw new ApiError(
      "New password must be different from your current password.",
      400
    );
  }

  // Guessability law — the new password must not be, contain, or sit inside
  // the account's username or email (employee-id-as-both is the case that
  // motivated the rule). Rejections audit like the wrong-current-password
  // branch above: a session hammering this check is worth a trail row.
  const identityHit = passwordIdentityViolation(newPassword, {
    username: user.username,
    email: user.email,
  });
  if (identityHit) {
    auditLog({
      userId: user.id,
      userLabel: userLabelOf(user),
      userRole: user.role,
      action: "PASSWORD_CHANGE_FAILED",
      entityType: "user",
      entityId: user.id,
      description: "Password change rejected: new password is based on the username or email",
      ...auditClientContext(req),
    });
    throw new ApiError(identityHit, 400);
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await db.user.update({ where: { id: user.id }, data: { password: passwordHash } });

  auditLog({
    userId: user.id,
    userLabel: userLabelOf(user),
    userRole: user.role,
    action: "PASSWORD_CHANGED",
    entityType: "user",
    entityId: user.id,
    description: "Password changed from Account Settings",
    ...auditClientContext(req),
  });

  return ok({ ok: true });
});
