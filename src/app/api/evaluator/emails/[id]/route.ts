// ============================================================================
// RMIS — GET /api/evaluator/emails/[id] — ONE stored email record (2026-11-26
// user direction: "make the notices clickable so I can see the history or
// record of the email that is sent to the applicant"). Serves the review
// workspace's + AI Screening's notice-record dialog: the full ledger row
// (subject, body text/HTML, provider, status, attachments, delivery error)
// plus the related application's decision context (status + the recorded
// reason) so a regret or status email can be read WITH the "why" behind it.
//
// Access: STAFF (the same workforce that reads the dossier). When the email
// is tied to an application, the division scope rides along — an out-of-
// scope application's email reads exactly like a missing row (404, the
// scoped-officer existence-never-leaks semantics). Emails that are NOT
// application-bound (contact-request replies, provider test sends) stay an
// ADMIN read — evaluators only ever need the applicant trail.
// ============================================================================

import { db } from "@/lib/db";
import { ok, ApiError, handleApi, parseId } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { divisionScopeFor } from "@/lib/division-scope";
import { safeJsonParse } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

type Attachment = { name?: string; bytes?: number };

export const GET = handleApi(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireRouteAccess(req, "evaluator/emails/[id]", "GET");
  const id = parseId((await ctx.params).id);

  const email = await db.emailLog.findUnique({ where: { id } });
  if (!email) throw new ApiError("Email record not found", 404);

  // Application-bound emails ride the division scope; anything else (test
  // sends, contact-request replies) is an ADMIN-only read.
  let application: {
    id: number;
    status: string;
    reason: string | null;
    applicantName: string | null;
    positionTitle: string | null;
  } | null = null;

  if (email.relatedType === "application" && email.relatedId != null) {
    const scope = divisionScopeFor(user);
    const app = await db.application.findUnique({
      where: { id: email.relatedId },
      select: {
        id: true,
        status: true,
        reason: true,
        snapshotProfile: true,
        job: { select: { title: true, position: { select: { positionTitle: true, division: true } } } },
        applicant: { select: { firstName: true, lastName: true } },
      },
    });
    // Out-of-scope (or vanished) application → 404, never a 403.
    if (!app || (scope && app.job.position?.division !== scope)) {
      throw new ApiError("Email record not found", 404);
    }
    // The applicant name prefers the frozen snapshot, matching the notice
    // senders' projection.
    const profile = safeJsonParse<{ firstName?: string | null; lastName?: string | null } | null>(
      app.snapshotProfile,
      null
    );
    const applicantName =
      [profile?.firstName || app.applicant.firstName, profile?.lastName || app.applicant.lastName]
        .filter(Boolean)
        .join(" ") || null;
    application = {
      id: app.id,
      status: app.status,
      reason: app.reason,
      applicantName,
      positionTitle: app.job.position?.positionTitle ?? app.job.title,
    };
  } else if (user.role !== "ADMIN") {
    // Existence never leaks: a non-admin probing a non-application email id
    // reads exactly the same 404 a missing id gives.
    throw new ApiError("Email record not found", 404);
  }

  return ok({
    id: email.id,
    to: email.to,
    subject: email.subject,
    bodyText: email.bodyText,
    bodyHtml: email.bodyHtml,
    provider: email.provider,
    status: email.status,
    providerRef: email.providerRef,
    error: email.error,
    attachments: safeJsonParse<Attachment[] | null>(email.attachments, null),
    createdAt: email.createdAt,
    relatedType: email.relatedType,
    relatedId: email.relatedId,
    application,
  });
});
