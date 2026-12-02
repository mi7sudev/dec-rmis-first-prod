// ============================================================================
// RMIS — Profile-photo (avatar) path → URL resolution.
//
// Applicant.avatarPath stores the current PROFILE_PICTURE Document's
// filePath ("upload/<applicantId>/<uuid>.<ext>" — Document.filePath form).
// Every avatar consumer (session, queue, registry, dossier) funnels through
// this ONE resolver so the wire shape is a ready-to-render URL and no view
// re-derives the /api/files mapping by hand. The files route strips the
// optional leading "upload" segment, so both forms serve; the URL keeps the
// segment for a stable, greppable shape.
// ============================================================================

/** "upload/5/abc.png" → "/api/files/upload/5/abc.png"; null-safe. */
export function avatarUrlFromPath(avatarPath: string | null | undefined): string | null {
  const p = (avatarPath || "").trim();
  if (!p) return null;
  return `/api/files/${p.replace(/^\/+/, "")}`;
}
