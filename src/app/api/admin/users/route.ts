// ============================================================================
// RMIS — /api/admin/users (ADMIN, spec §6.6)
// GET: paginated user list; ?q (email/username/name substring), ?role filter,
//      newest first; SAFE select — password is never read.
// POST: userCreateSchema; 409 on duplicate email/username; bcrypt cost 10;
//      APPLICANT role also creates the linked applicant row.
//      Audit USER_CREATED. 201 → user without password.
// ============================================================================

import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ApiError, auditClientContext, getClientIp, handleApi, ok } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { userCreateSchema, paginationSchema, passwordIdentityViolation } from "@/lib/validation";
import { auditLog, userLabelOf } from "@/lib/audit";

export const dynamic = "force-dynamic";

const SAFE_SELECT = {
  id: true,
  username: true,
  email: true,
  firstName: true,
  middleName: true,
  lastName: true,
  role: true,
  // Division-scoped officers (2026-11-25) — surfaced in the accounts table.
  division: true,
  blocked: true,
  confirmed: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "admin/users", "GET");

  const sp = new URL(req.url).searchParams;
  const { page, pageSize } = paginationSchema.parse({
    page: sp.get("page") ?? undefined,
    pageSize: sp.get("pageSize") ?? undefined,
  });

  const q = sp.get("q")?.trim() || "";
  const role = sp.get("role")?.trim() || "";

  const where: Prisma.UserWhereInput = {};
  if (q) {
    where.OR = [
      { email: { contains: q } },
      { username: { contains: q } },
      { firstName: { contains: q } },
      { lastName: { contains: q } },
    ];
  }
  // Task 62 — the filter accepts any Role.key (system tier or dynamic); an
  // unknown key is rejected rather than silently returning an empty page.
  if (role) {
    if (!(await db.role.findUnique({ where: { key: role }, select: { id: true } }))) {
      throw new ApiError("Unknown role", 400);
    }
    where.role = role;
  }

  const skip = (page - 1) * pageSize;
  const [rows, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
      select: {
        ...SAFE_SELECT,
        applicant: { select: { id: true, isProfileComplete: true } },
      },
    }),
    db.user.count({ where }),
  ]);

  return ok({
    data: rows.map((u) => ({ ...u, isActive: !u.blocked })),
    total,
    page,
    pageSize,
    hasMore: skip + rows.length < total,
  });
});

export const POST = handleApi(async (req: Request) => {
  const admin = await requireRouteAccess(req, "admin/users", "POST");
  const body = (await req.json().catch(() => null)) as unknown;
  const parsed = userCreateSchema.parse(body);

  const email = parsed.email.toLowerCase();
  const username = parsed.username;

  const dupe = await db.user.findFirst({
    where: { OR: [{ email }, { username }] },
    select: { email: true, username: true },
  });
  if (dupe) {
    throw new ApiError(
      dupe.email === email
        ? "An account with this email already exists"
        : "This username is already taken",
      409
    );
  }

  const passwordHash = await bcrypt.hash(parsed.password, 10);

  // Guessability law — a temporary password must not BE or embed the
  // username/email it was minted for (the exact reuse that makes staff
  // accounts guessable by colleagues who know the employee id).
  const identityHit = passwordIdentityViolation(parsed.password, {
    username,
    email,
  });
  if (identityHit) throw new ApiError(identityHit, 400);

  // Task 62 — the role must be a live registry entry (system tier or dynamic).
  const roleRow = await db.role.findUnique({ where: { key: parsed.role }, select: { key: true, name: true } });
  if (!roleRow) throw new ApiError("Unknown role", 400);

  const created = await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        username,
        email,
        password: passwordHash,
        role: parsed.role,
        firstName: parsed.firstName ?? null,
        lastName: parsed.lastName ?? null,
        // Division-scoped officers (2026-11-25): "" normalizes to null (all
        // divisions); a real code rides as-is. Honored only on dynamic roles.
        division: parsed.division ? parsed.division : null,
        blocked: !parsed.isActive,
        confirmed: true,
      },
    });
    // Only the APPLICANT tier gets a linked profile row — staff/officer
    // accounts (system or dynamic) have none.
    if (parsed.role === "APPLICANT") {
      await tx.applicant.create({
        data: {
          userId: user.id,
          firstName: parsed.firstName ?? null,
          lastName: parsed.lastName ?? null,
          emailAddress: email,
          isProfileComplete: false,
        },
      });
    }
    return user;
  });

  auditLog({
    userId: admin.id,
    userLabel: userLabelOf(admin),
    userRole: admin.role,
    action: "USER_CREATED",
    entityType: "user",
    entityId: created.id,
    description: `Created ${roleRow.name} (${parsed.role}) account "${username}" (${email})${parsed.division ? ` — division ${parsed.division}` : ""}`,
    ...auditClientContext(req),
  });

  return ok(
    {
      id: created.id,
      username: created.username,
      email: created.email,
      firstName: created.firstName,
      middleName: created.middleName,
      lastName: created.lastName,
      role: created.role,
      division: created.division,
      blocked: created.blocked,
      confirmed: created.confirmed,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      isActive: !created.blocked,
    },
    201
  );
});
