// ============================================================================
// RMIS — /api/admin/roles (Task 62 — the dynamic-role registry)
// GET:  every role with its parsed capability checklist + live user counts.
//       System tiers first (locked), then dynamic roles alphabetically. The
//       account dialogs read this list for the role dropdown, so the GET gate
//       accepts users.manage OR roles.manage (ROUTE_CAPABILITIES); ADMIN
//       baseline passes the tier.
// POST: create a dynamic role. The machine key is auto-derived from the
//       display name (SCREAMING_SNAKE, collision-suffixed) and NEVER edited
//       afterwards — User.role rows stay stable across renames. Audit
//       ROLE_CREATED. 201 → the created role.
// ============================================================================

import { db } from "@/lib/db";
import { ApiError, auditClientContext, getClientIp, handleApi, ok } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { roleCreateSchema } from "@/lib/validation";
import {
  parseCapabilities,
  serializeCapabilities,
  SYSTEM_ROLE_CAPABILITIES,
  type SystemRoleKey,
} from "@/lib/capabilities";
import { auditLog, userLabelOf } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "admin/roles", "GET");

  const [roles, counts] = await Promise.all([
    db.role.findMany({ orderBy: [{ isSystem: "desc" }, { name: "asc" }] }),
    db.user.groupBy({ by: ["role"], _count: { _all: true } }),
  ]);
  const countMap = new Map(counts.map((c) => [c.role, c._count._all]));

  return ok({
    data: roles.map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      description: r.description,
      // System tiers show their hardcoded display checklist (their behavior is
      // platform-fixed); dynamic roles show the stored, catalog-filtered set.
      capabilities: r.isSystem
        ? SYSTEM_ROLE_CAPABILITIES[r.key as SystemRoleKey] ?? parseCapabilities(r.capabilities)
        : parseCapabilities(r.capabilities),
      isSystem: r.isSystem,
      userCount: countMap.get(r.key) ?? 0,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
  });
});

// "Deputy Executive Director" → DEPUTY_EXECUTIVE_DIRECTOR. Diacritics fold
// (NFKD strip), non-alphanumerics collapse to single underscores. An all-
// symbol name falls back to ROLE rather than producing an empty key.
function baseKeyOf(name: string): string {
  const folded = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_");
  return folded || "ROLE";
}

async function deriveRoleKey(name: string): Promise<string> {
  const base = baseKeyOf(name).slice(0, 72).replace(/_+$/g, "") || "ROLE";
  if (!(await db.role.findUnique({ where: { key: base }, select: { id: true } }))) return base;
  for (let i = 2; i < 100; i++) {
    const k = `${base}_${i}`;
    if (!(await db.role.findUnique({ where: { key: k }, select: { id: true } }))) return k;
  }
  throw new ApiError("Could not derive a unique role key for this name", 409);
}

export const POST = handleApi(async (req: Request) => {
  const actor = await requireRouteAccess(req, "admin/roles", "POST");
  const body = (await req.json().catch(() => null)) as unknown;
  const parsed = roleCreateSchema.parse(body);

  const name = parsed.name;
  if (await db.role.findUnique({ where: { name }, select: { id: true } })) {
    throw new ApiError("A role with this name already exists", 409);
  }

  const key = await deriveRoleKey(name);
  const created = await db.role.create({
    data: {
      key,
      name,
      description: parsed.description ?? null,
      capabilities: serializeCapabilities(parsed.capabilities),
      isSystem: false,
    },
  });

  auditLog({
    userId: actor.id,
    userLabel: userLabelOf(actor),
    userRole: actor.role,
    action: "ROLE_CREATED",
    entityType: "role",
    entityId: created.id,
    description: `Created role "${name}" (${key}) with ${parseCapabilities(created.capabilities).length} capabilities`,
    ...auditClientContext(req),
  });

  return ok(
    {
      id: created.id,
      key: created.key,
      name: created.name,
      description: created.description,
      capabilities: parseCapabilities(created.capabilities),
      isSystem: created.isSystem,
      userCount: 0,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    },
    201
  );
});
