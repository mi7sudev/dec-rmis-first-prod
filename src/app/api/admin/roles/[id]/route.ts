// ============================================================================
// RMIS — /api/admin/roles/[id] (Task 62 — dynamic-role lifecycle)
// GET:    one role (userCount included) — the editors' refresh read.
// PATCH:  name / description / capabilities on DYNAMIC roles only. The three
//         built-in system roles are platform-fixed — their tier behavior lives
//         in code, so an editable checklist would silently mean nothing; they
//         refuse edits with an explicit message instead. Audit ROLE_UPDATED.
// DELETE: dynamic roles only, and only while unused — accounts on the role are
//         a hard stop (reassign them first) so no user can be orphaned into a
//         fail-closed unknown key. Audit ROLE_DELETED.
// ============================================================================

import { db } from "@/lib/db";
import { ApiError, auditClientContext, getClientIp, handleApi, ok } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { roleUpdateSchema } from "@/lib/validation";
import { parseCapabilities, serializeCapabilities } from "@/lib/capabilities";
import { auditLog, userLabelOf } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function loadRole(id: string) {
  const role = await db.role.findUnique({ where: { id } });
  if (!role) throw new ApiError("Role not found", 404);
  return role;
}

export const GET = handleApi(async (req: Request, ctx: Ctx) => {
  await requireRouteAccess(req, "admin/roles/[id]", "GET");
  const { id } = await ctx.params;
  const role = await loadRole(id);
  const userCount = await db.user.count({ where: { role: role.key } });
  return ok({
    id: role.id,
    key: role.key,
    name: role.name,
    description: role.description,
    capabilities: parseCapabilities(role.capabilities),
    isSystem: role.isSystem,
    userCount,
    createdAt: role.createdAt,
    updatedAt: role.updatedAt,
  });
});

export const PATCH = handleApi(async (req: Request, ctx: Ctx) => {
  const actor = await requireRouteAccess(req, "admin/roles/[id]", "PATCH");
  const { id } = await ctx.params;
  const role = await loadRole(id);
  if (role.isSystem) {
    throw new ApiError(
      "Built-in roles are fixed platform tiers — create a dynamic role instead.",
      400
    );
  }

  const body = (await req.json().catch(() => null)) as unknown;
  const parsed = roleUpdateSchema.parse(body);

  const data: { name?: string; description?: string | null; capabilities?: string } = {};
  if (parsed.name !== undefined && parsed.name !== role.name) {
    if (await db.role.findUnique({ where: { name: parsed.name }, select: { id: true } })) {
      throw new ApiError("A role with this name already exists", 409);
    }
    data.name = parsed.name;
  }
  if (parsed.description !== undefined) data.description = parsed.description;
  if (parsed.capabilities !== undefined) data.capabilities = serializeCapabilities(parsed.capabilities);

  const updated = await db.role.update({ where: { id }, data });

  const before = parseCapabilities(role.capabilities).length;
  const after = parseCapabilities(updated.capabilities).length;
  auditLog({
    userId: actor.id,
    userLabel: userLabelOf(actor),
    userRole: actor.role,
    action: "ROLE_UPDATED",
    entityType: "role",
    entityId: id,
    description:
      parsed.capabilities !== undefined
        ? `Role "${updated.name}" (${updated.key}) capabilities updated: ${before} → ${after}`
        : `Role "${updated.name}" (${updated.key}) details updated`,
    ...auditClientContext(req),
  });

  return ok({
    id: updated.id,
    key: updated.key,
    name: updated.name,
    description: updated.description,
    capabilities: parseCapabilities(updated.capabilities),
    isSystem: updated.isSystem,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  });
});

export const DELETE = handleApi(async (req: Request, ctx: Ctx) => {
  const actor = await requireRouteAccess(req, "admin/roles/[id]", "DELETE");
  const { id } = await ctx.params;
  const role = await loadRole(id);
  if (role.isSystem) {
    throw new ApiError("Built-in roles cannot be deleted.", 400);
  }
  const inUse = await db.user.count({ where: { role: role.key } });
  if (inUse > 0) {
    throw new ApiError(
      `${inUse} account${inUse === 1 ? "" : "s"} still carry the "${role.name}" role — reassign them before deleting it.`,
      409
    );
  }

  await db.role.delete({ where: { id } });
  auditLog({
    userId: actor.id,
    userLabel: userLabelOf(actor),
    userRole: actor.role,
    action: "ROLE_DELETED",
    entityType: "role",
    entityId: id,
    description: `Deleted role "${role.name}" (${role.key})`,
    ...auditClientContext(req),
  });
  return ok({ success: true, deleted: true });
});
