// ============================================================================
// RMIS — Portal announcements feed (2026-11-24 user directive). The agency
// notice list behind the applicant home's Announcements rail: newest first,
// full rows (the panel clamps nothing — the "View All" drawer renders the
// complete text).
//
// 2026-11-25 — the management half (user: "there is a missing functionality
// for the evaluator and admin for the announcement, how can they edit and
// announce — you forgot to implement it"). The feed gains its three writer
// verbs, all STAFF-gated (EVALUATOR or ADMIN — the review-workforce tier the
// user named; the §2.2 staff intranet chokepoint applies inside the guard):
//
//   GET    — the feed, newest first (ANY_SESSION; applicants read it).
//   POST   — publish a notice { title, body } → ANNOUNCEMENT_CREATED.
//   PATCH  — edit a notice { id, title?, body? } → ANNOUNCEMENT_UPDATED.
//            publishedAt is NOT bumped: editing is not re-publishing.
//   DELETE — retire a notice { id } → ANNOUNCEMENT_DELETED.
//
// Every mutation lands on the immutable audit trail — the announcement
// surface is staff work like every other writer route.
// ============================================================================

import { db } from "@/lib/db";
import { ok, handleApi, ApiError } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { auditLog, userLabelOf } from "@/lib/audit";
import {
  announcementCreateSchema,
  announcementUpdateSchema,
  announcementDeleteSchema,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "announcements", "GET");

  const rows = await db.announcement.findMany({
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
  });

  return ok(rows);
});

export const POST = handleApi(async (req: Request) => {
  const user = await requireRouteAccess(req, "announcements", "POST");
  const payload = (await req.json().catch(() => null)) as unknown;
  const { title, body } = announcementCreateSchema.parse(payload);

  const row = await db.announcement.create({
    data: { title, body },
  });

  auditLog({
    userId: user.id,
    userLabel: userLabelOf(user),
    userRole: user.role,
    action: "ANNOUNCEMENT_CREATED",
    entityType: "announcement",
    entityId: row.id,
    description: `Published announcement "${title}"`,
  });

  return ok(row);
});

export const PATCH = handleApi(async (req: Request) => {
  const user = await requireRouteAccess(req, "announcements", "PATCH");
  const payload = (await req.json().catch(() => null)) as unknown;
  const { id, title, body } = announcementUpdateSchema.parse(payload);

  const existing = await db.announcement.findUnique({ where: { id } });
  if (!existing) throw new ApiError("Announcement not found", 404);

  const row = await db.announcement.update({
    where: { id },
    data: {
      ...(title !== undefined ? { title } : {}),
      ...(body !== undefined ? { body } : {}),
    },
  });

  auditLog({
    userId: user.id,
    userLabel: userLabelOf(user),
    userRole: user.role,
    action: "ANNOUNCEMENT_UPDATED",
    entityType: "announcement",
    entityId: id,
    description: `Edited announcement "${row.title}"`,
  });

  return ok(row);
});

export const DELETE = handleApi(async (req: Request) => {
  const user = await requireRouteAccess(req, "announcements", "DELETE");
  const payload = (await req.json().catch(() => null)) as unknown;
  const { id } = announcementDeleteSchema.parse(payload);

  const existing = await db.announcement.findUnique({ where: { id } });
  if (!existing) throw new ApiError("Announcement not found", 404);

  await db.announcement.delete({ where: { id } });

  auditLog({
    userId: user.id,
    userLabel: userLabelOf(user),
    userRole: user.role,
    action: "ANNOUNCEMENT_DELETED",
    entityType: "announcement",
    entityId: id,
    description: `Removed announcement "${existing.title}"`,
  });

  return ok({ deleted: true, id });
});
