// ============================================================================
// RMIS — GET /api/session (public bootstrap, spec §3.2)
// { user: null } for: no session; staff session resolved from a non-intranet
// network (fail closed + audited); deleted/blocked users (guard fails closed).
// Otherwise the full session user incl. the applicant apply-gate flag
// (isProfileComplete — also feeds the Home profile ring).
// Task 62 — the payload now carries the DYNAMIC ROLE contract: roleName (the
// display name from the Role registry) and capabilities (the checklist the
// client gates its nav/views against). System tiers resolve their display
// checklist from SYSTEM_ROLE_CAPABILITIES; dynamic roles from their live
// Role row — an unknown/missing role fails closed to an empty capability set.
// ============================================================================

import { db } from "@/lib/db";
import { auditClientContext, getClientIp, handleApi, ok } from "@/lib/api";
import { getSessionFromReq, isStaffRole, isIntranetRequest, roleMaySignRemote } from "@/lib/auth";
import { isSystemRoleKey, parseCapabilities, SYSTEM_ROLE_CAPABILITIES, type SystemRoleKey } from "@/lib/capabilities";
import { auditLog, userLabelOf } from "@/lib/audit";
import { avatarUrlFromPath } from "@/lib/avatar";

export const dynamic = "force-dynamic";

export const GET = handleApi(async (req: Request) => {
  const user = await getSessionFromReq(req);
  if (!user) return ok({ user: null });

  // Chokepoint 2 of 3 — staff session from a public network resolves to null.
  // Task 62: dynamic officer roles are staff tier too — only APPLICANT rides
  // the public door. The remote door (2026-11-25): a dynamic role whose
  // checklist carries access.remote keeps its session from a public network
  // (the same flag the login chokepoint honored).
  if (
    isStaffRole(user.role) &&
    !isIntranetRequest(req) &&
    !(await roleMaySignRemote(user.role))
  ) {
    auditLog({
      userId: user.id,
      userLabel: userLabelOf(user),
      userRole: user.role,
      action: "STAFF_ACCESS_BLOCKED_EXTERNAL",
      entityType: "user",
      entityId: user.id,
      description: "Staff session blocked from a non-intranet network",
      ...auditClientContext(req),
    });
    return ok({ user: null });
  }

  const row = await db.user.findUnique({
    where: { id: user.id },
    select: {
      middleName: true,
      blocked: true,
      // Division-scoped officers (2026-11-25) — the client renders the scope
      // banner + the Team dialog's division picker from this field.
      division: true,
      applicant: { select: { id: true, isProfileComplete: true, avatarPath: true } },
    },
  });

  // Task 63 — the session still carries isProfileComplete (the apply gate in
  // apply-dialogs and the Home profile ring read it), but the former
  // requirementsMet computation (validateProfileCompletion per session
  // fetch) retired with the Task 15 navigation gate — one less DB probe on
  // every session load.
  let applicant: { id: number; isProfileComplete: boolean; avatarUrl: string | null } | null = null;
  if (row?.applicant) {
    applicant = {
      id: row.applicant.id,
      isProfileComplete: row.applicant.isProfileComplete,
      avatarUrl: avatarUrlFromPath(row.applicant.avatarPath),
    };
  }

  // Task 62 — resolve the role registry entry (display name + capability
  // checklist). One indexed unique lookup per session fetch; a missing row for
  // a dynamic key fails closed to no capabilities (the API gates 403 it
  // anyway), while the three system tiers keep their hardcoded checklists even
  // if the registry seed were ever absent.
  const roleRow = await db.role.findUnique({ where: { key: user.role } });
  const capabilities = roleRow
    ? roleRow.isSystem
      ? SYSTEM_ROLE_CAPABILITIES[user.role as SystemRoleKey] ?? []
      : parseCapabilities(roleRow.capabilities)
    : isSystemRoleKey(user.role)
      ? SYSTEM_ROLE_CAPABILITIES[user.role as SystemRoleKey] ?? []
      : [];

  return ok({
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      roleName: roleRow?.name ?? user.role,
      capabilities,
      // Division scope of a dynamic officer role (lib/division-scope.ts) —
      // null = all divisions. Inert for the system tiers.
      division: row?.division ?? null,
      firstName: user.firstName,
      lastName: user.lastName,
      middleName: row?.middleName ?? null,
      isActive: !row?.blocked,
      applicant,
      // Top-level convenience mirror of applicant.avatarUrl (null for staff —
      // profile photos are an applicant feature) so the shell avatars
      // (nav rail, mobile bar) read one field without nesting guards.
      avatarUrl: applicant?.avatarUrl ?? null,
    },
  });
});
