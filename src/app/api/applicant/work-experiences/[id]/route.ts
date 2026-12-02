// ============================================================================
// RMIS — Work experience delete (spec §6.3). Ownership enforced: the row's
// applicantId must match the caller's, otherwise 404.
// ============================================================================

import { ok, handleApi, ownedRowOr404, parseId } from "@/lib/api";
import { requireApplicantProfileAccess } from "@/lib/role-policy";
import { db } from "@/lib/db";

export const DELETE = handleApi(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { applicant } = await requireApplicantProfileAccess(req, "applicant/work-experiences/[id]", "DELETE");
  const { id } = await params;

  const row = await ownedRowOr404(() => db.workExperience.findUnique({ where: { id: parseId(id) } }), applicant.id);

  await db.workExperience.delete({ where: { id: row.id } });
  return ok({ id: row.id, deleted: true });
});
