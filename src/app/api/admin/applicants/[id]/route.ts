// ============================================================================
// RMIS — GET /api/admin/applicants/[id] (EVALUATOR/ADMIN, spec §6.6)
// FULL LIVE profile (contrast: evaluator review reads frozen snapshots):
// every applicant field, all 5 profile sections ordered by `ord`, parsed
// characterReferences, documents (all fields), and application history with
// job title + position title. 404 when missing.
// 2026-11-25 officers pass: a division-scoped role may open an applicant only
// when they applied to one of the division's postings — otherwise 404 — and
// the returned application history is filtered to in-division postings
// (lib/division-scope.ts).
// ============================================================================

import { db } from "@/lib/db";
import { handleApi, ok, ApiError } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { divisionScopeFor, scopedApplicationsFilter } from "@/lib/division-scope";
import { safeJsonParse } from "@/lib/snapshot";
import { avatarUrlFromPath } from "@/lib/avatar";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handleApi(async (req: Request, ctx: Ctx) => {
  const user = await requireRouteAccess(req, "admin/applicants/[id]", "GET");
  // Division-scoped officers (2026-11-25): the applicant must have applied to
  // one of the division's postings to exist here — and their visible
  // application history narrows to the same postings. System tiers see all.
  const scope = divisionScopeFor(user);
  const { id: rawId } = await ctx.params;
  const id = parseInt(rawId, 10);
  if (Number.isNaN(id)) throw new ApiError("Invalid id", 400);

  const applicant = await db.applicant.findUnique({
    where: { id },
    include: {
      educations: { orderBy: { ord: "asc" } },
      workExperiences: { orderBy: { ord: "asc" } },
      trainings: { orderBy: { ord: "asc" } },
      eligibilities: { orderBy: { ord: "asc" } },
      awards: { orderBy: { ord: "asc" } },
      documents: true,
      user: {
        select: { id: true, email: true, username: true, role: true, blocked: true },
      },
      applications: {
        orderBy: { dateApplied: "desc" },
        // Scoped officers read only their division's application rows.
        ...(scope ? { where: scopedApplicationsFilter(scope) } : {}),
        include: {
          job: {
            select: {
              id: true,
              title: true,
              position: { select: { id: true, positionTitle: true } },
            },
          },
        },
      },
    },
  });
  if (!applicant) throw new ApiError("Applicant not found", 404);
  if (scope && applicant.applications.length === 0) {
    // No in-division application → the officer could not have discovered
    // this applicant — respond exactly as if the row did not exist.
    throw new ApiError("Applicant not found", 404);
  }

  const { characterReference, ...rest } = applicant;

  return ok({
    ...rest,
    avatarUrl: avatarUrlFromPath(applicant.avatarPath),
    characterReferences: safeJsonParse<unknown[]>(characterReference, []),
    applications: applicant.applications.map((a) => ({
      id: a.id,
      status: a.status,
      // The recorded decision reason (2026-11-26 user direction) — the
      // backtrack view reads WHY an application was rejected without opening
      // the review workspace.
      reason: a.reason,
      dateApplied: a.dateApplied,
      jobId: a.jobId,
      positionTitle: a.job.position?.positionTitle ?? null,
      jobTitle: a.job.title,
    })),
  });
});
