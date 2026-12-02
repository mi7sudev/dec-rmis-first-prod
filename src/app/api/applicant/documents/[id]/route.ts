// ============================================================================
// RMIS — Document delete (spec §6.4). Removes the binary + the sidecar row.
// Ownership enforced: the document's applicantId must match the caller's,
// otherwise 404. Audit DOCUMENT_DELETED. → { id, deleted: true }.
// ============================================================================

import { auditClientContext, getClientIp, handleApi, ok, ownedRowOr404 } from "@/lib/api";
import { requireApplicantProfileAccess } from "@/lib/role-policy";
import { db } from "@/lib/db";
import { auditLog, userLabelOf } from "@/lib/audit";
import { removeStoredFile } from "@/lib/upload-root";
// Task 73 — binary removal goes through lib/upload-root so it clears the file
// at the persistent root AND any legacy copy (e.g. .next/standalone/upload).

export const DELETE = handleApi(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { user, applicant } = await requireApplicantProfileAccess(req, "applicant/documents/[id]", "DELETE");
  const { id } = await params;

  const doc = await ownedRowOr404(() => db.document.findUnique({ where: { id } }), applicant.id);

  removeStoredFile(doc.filePath);
  await db.document.delete({ where: { id: doc.id } });

  // Profile photo — the denormalized Applicant.avatarPath must never point at
  // a deleted row: clear it when its row goes (conditional so a stale path
  // from an older picture isn't wiped by an unrelated document delete).
  if (doc.category === "PROFILE_PICTURE") {
    await db.applicant.updateMany({
      where: { id: applicant.id, avatarPath: doc.filePath },
      data: { avatarPath: null },
    });
  }

  auditLog({
    userId: user.id,
    userLabel: userLabelOf(user),
    userRole: user.role,
    action: "DOCUMENT_DELETED",
    entityType: "document",
    entityId: doc.id,
    description: `Deleted ${doc.category} document "${doc.originalName}"`,
    ...auditClientContext(req),
  });

  return ok({ id: doc.id, deleted: true });
});
