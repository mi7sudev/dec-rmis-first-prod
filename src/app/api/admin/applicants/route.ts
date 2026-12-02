// ============================================================================
// RMIS — GET /api/admin/applicants (EVALUATOR/ADMIN, spec §6.6)
// Paginated master registry of ALL applicants (even without accounts).
// ?search (firstName/lastName/emailAddress/employeeNumber/mobileNumber
// contains), ?status=complete|incomplete, ?hasAccount=yes|no — totals reflect
// every filter. Rows: basics, isProfileComplete, hasAccount, embedded user
// (safe, incl. createdAt — the account's creation date/time, 2026-11-25 user
// direction: the registry's Candidate cell shows it), applicationCount.
// Ordered updatedAt desc.
// 2026-11-25 officers pass: division-scoped roles see only the applicants
// who applied to their division's postings, and applicationCount counts only
// those in-division applications (lib/division-scope.ts).
// ============================================================================

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApi, ok } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { divisionScopeFor, scopedApplicantFilter, scopedApplicationsFilter } from "@/lib/division-scope";
import { paginationSchema } from "@/lib/validation";
import { avatarUrlFromPath } from "@/lib/avatar";

export const dynamic = "force-dynamic";

export const GET = handleApi(async (req: Request) => {
  const user = await requireRouteAccess(req, "admin/applicants", "GET");
  // Division-scoped officers (2026-11-25) — null for the system tiers.
  const scope = divisionScopeFor(user);

  const sp = new URL(req.url).searchParams;
  const { page, pageSize } = paginationSchema.parse({
    page: sp.get("page") ?? undefined,
    pageSize: sp.get("pageSize") ?? undefined,
  });

  const search = sp.get("search")?.trim() || "";
  const status = sp.get("status")?.trim() || "";
  const hasAccount = sp.get("hasAccount")?.trim() || "";

  const where: Prisma.ApplicantWhereInput = {};
  if (search) {
    where.OR = [
      { firstName: { contains: search } },
      { lastName: { contains: search } },
      { emailAddress: { contains: search } },
      { employeeNumber: { contains: search } },
      { mobileNumber: { contains: search } },
    ];
  }
  if (status === "complete") where.isProfileComplete = true;
  else if (status === "incomplete") where.isProfileComplete = false;
  if (hasAccount === "yes") where.userId = { not: null };
  else if (hasAccount === "no") where.userId = null;
  // Division scope composes with the search/status filters (AND semantics).
  if (scope) Object.assign(where, scopedApplicantFilter(scope));

  const skip = (page - 1) * pageSize;
  const [rows, total] = await Promise.all([
    db.applicant.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip,
      take: pageSize,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        emailAddress: true,
        mobileNumber: true,
        gender: true,
        isProfileComplete: true,
        avatarPath: true,
        userId: true,
        user: {
          select: { id: true, email: true, username: true, role: true, blocked: true, createdAt: true },
        },
        // Scoped officers count only their division's applications (the
        // registry's applicationCount must not leak other-division activity);
        // unscoped sessions see every application (where omitted → no filter).
        // Datasets are small — ids per page are cheap.
        applications: {
          select: { id: true },
          ...(scope ? { where: scopedApplicationsFilter(scope) } : {}),
        },
      },
    }),
    db.applicant.count({ where }),
  ]);

  return ok({
    data: rows.map((a) => ({
      id: a.id,
      firstName: a.firstName,
      lastName: a.lastName,
      emailAddress: a.emailAddress,
      mobileNumber: a.mobileNumber,
      gender: a.gender,
      isProfileComplete: a.isProfileComplete,
      avatarUrl: avatarUrlFromPath(a.avatarPath),
      hasAccount: !!a.userId,
      user: a.user,
      // The account's creation timestamp (null when the applicant has no
      // login yet) — the Candidate cell's "Account created" line.
      createdAt: a.user?.createdAt ?? null,
      applicationCount: a.applications.length,
    })),
    total,
    page,
    pageSize,
    hasMore: skip + rows.length < total,
  });
});
