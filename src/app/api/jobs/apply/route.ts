// ============================================================================
// RMIS — Apply (spec §6.2, §7.6, §8.3, §8.8). APPLICANT-only. Ordered gates:
//   a) applicant row 404 → b) job+published 404 → c) deadline passed 400 →
//   d) duplicate 409 (ACTIVE applications only — a previously rejected or
//      withdrawn application frees the applicant to re-apply to the same
//      posting, MOM 2026-10-13) → e) profile-completion gate 400 (wording
//      contract) → e2) documentary-requirements gate 400 (required supporting
//      documents must be on file — blocks apply even when MQR passes) →
//   f) server-side MQR gate 400 (fast-track cannot bypass) →
//   create Application("Applied") → freeze snapshots (§8.8) → audit → SMS.
// ============================================================================

import { db } from "@/lib/db";
import { ApiError, auditClientContext, getClientIp, handleApi, ok } from "@/lib/api";
import { requireApplicantProfileAccess } from "@/lib/role-policy";
import { validateProfileCompletion, completionErrorMessage } from "@/lib/profile-completeness";
import {
  missingDocumentaryRequirements,
  documentaryMissingLabels,
} from "@/lib/document-requirements";
import { verifyMqr, allMet, type MqrInput, type MqrResult } from "@/lib/mqr";
import { writeApplicationSnapshots } from "@/lib/snapshot";
import { isActiveApplicationStatus } from "@/lib/status";
import { jobDeadlinePassed } from "@/lib/job-meta";
import { auditLog, userLabelOf } from "@/lib/audit";
import { sendSms, smsApplicationReceived, smsRecipient } from "@/lib/notify";

export const POST = handleApi(async (req: Request) => {
  // a) applicant row must exist (404 otherwise)
  const { user, applicant } = await requireApplicantProfileAccess(req, "jobs/apply", "POST");

  const body = await req.json().catch(() => ({}));
  const jobId = Number((body as { jobId?: unknown }).jobId);
  if (!Number.isInteger(jobId) || jobId <= 0) throw new ApiError("jobId is required", 400);

  // b) job must exist and be published (404 otherwise)
  const job = await db.jobPosting.findUnique({
    where: { id: jobId },
    include: { position: true },
  });
  // b) job must exist and be PUBLISHED (404 otherwise). The publishedAt
  //    check alone was not enough: `publishedAt` defaults to now() even for
  //    a PENDING ("Save for later") posting, so a known id could apply
  //    server-side to a posting the listings filter hides. The status check
  //    makes the apply gate mirror the visibility machine (jobs route's
  //    PUBLISHED-only listing) — user QA 2026-11-18 machine pass.
  if (!job || job.status !== "PUBLISHED" || !job.publishedAt) {
    throw new ApiError("Job posting not found", 404);
  }

  // c) deadline gate (spec §8.7 — apply blocked independently of visibility;
  //    date-only semantics from lib/job-meta)
  if (jobDeadlinePassed(job.deadlineDate)) {
    throw new ApiError("The deadline for this position has passed.", 400);
  }

  // d) duplicate-application gate — MOM 2026-10-13: only an ACTIVE (still in
  //    the pipeline) application blocks a re-application. A previously
  //    REJECTED or withdrawn application frees the applicant to apply again
  //    to the same job listing (e.g. reposting / republication); evaluators
  //    see the prior-rejection history on the review surfaces.
  const priorApplications = await db.application.findMany({
    where: { applicantId: applicant.id, jobId },
    select: { id: true, status: true },
  });
  const activeApplication = priorApplications.find((a) => isActiveApplicationStatus(a.status));
  if (activeApplication) throw new ApiError("You have already applied for this position", 409);

  // e) profile-completion gate: flag AND live re-validation (spec §8.3)
  const completion = await validateProfileCompletion(applicant.id);
  if (!applicant.isProfileComplete || !completion.complete) {
    throw new ApiError(completionErrorMessage(completion), 400, {
      missing: completion.missingLabels,
      requirements: completion.requirements,
    });
  }

  // e2) documentary-requirements gate (user request 2026-11): every required
  //     supporting document must be on file (matched by Document.category —
  //     see lib/document-requirements) BEFORE an application can proceed,
  //     EVEN IF the applicant meets the position's minimum qualifications.
  //     The wording contract starts with "Please upload the required supporting
  //     documents" — the apply client routes it to the Supporting Documents
  //     section (distinct from the profile-completion routing above).
  const docRows = await db.document.findMany({
    where: { applicantId: applicant.id },
    select: { category: true },
  });
  const missingDocs = missingDocumentaryRequirements(docRows);
  if (missingDocs.length > 0) {
    throw new ApiError(
      `Please upload the required supporting documents before applying. Still required: ${documentaryMissingLabels(missingDocs)}.`,
      400,
      { missingDocuments: missingDocs }
    );
  }

  // f) server-side MQR gate (spec §8.1) — only when a position is linked
  let mqrResults: MqrResult | undefined;
  if (job.position) {
    // Load the live profile sections for the MQR engine (the applicant row
    // from requireApplicantProfileAccess is bare). MqrInput names the education list
    // `education`.
    const full = await db.applicant.findUnique({
      where: { id: applicant.id },
      include: { educations: true, workExperiences: true, trainings: true, eligibilities: true },
    });
    if (!full) throw new ApiError("Applicant profile not found", 404);
    const mqrInput: MqrInput = {
      education: full.educations,
      eligibilities: full.eligibilities,
      workExperiences: full.workExperiences,
      trainings: full.trainings,
    };
    mqrResults = verifyMqr(mqrInput, job.position);
    if (!allMet(mqrResults)) {
      throw new ApiError(
        "You do not meet the Minimum Qualification Requirements for this position. Please update your profile.",
        400,
        { mqrResults }
      );
    }
  }

  const title = job.position?.positionTitle || job.title;

  // Create the application, freeze the profile snapshots (spec §8.8). The
  // duplicate gate is re-checked INSIDE the write transaction: SQLite
  // serializes writes, so re-check + create is now atomic — two concurrent
  // submits can no longer both slip past the app-level 409 and double-apply
  // (the Application table has no DB-level unique pair by design: rejected/
  // withdrawn applications must free the applicant to re-apply).
  const app = await db.$transaction(async (tx) => {
    const stillActive = await tx.application.findFirst({
      where: { applicantId: applicant.id, jobId },
      select: { id: true, status: true },
    });
    if (stillActive && isActiveApplicationStatus(stillActive.status)) {
      throw new ApiError("You have already applied for this position", 409);
    }
    return tx.application.create({
      data: {
        applicantId: applicant.id,
        jobId,
        status: "Applied",
        dateApplied: new Date(),
      },
    });
  });
  await writeApplicationSnapshots(app.id, applicant.id);

  auditLog({
    userId: user.id,
    userLabel: userLabelOf(user),
    userRole: user.role,
    action: "APPLICATION_SUBMITTED",
    entityType: "application",
    entityId: app.id,
    description: `Application submitted for ${title}`,
    ...auditClientContext(req),
  });

  // "Application received" SMS — fire-and-forget (spec §9.3).
  try {
    await sendSms({
      // Task 72 — mobileNumber is the live profile contract; contactNumber legacy.
      to: smsRecipient(applicant),
      message: smsApplicationReceived(title),
      relatedType: "application",
      relatedId: app.id,
    });
  } catch {
    // never break the application on notification failure
  }

  const fresh = await db.application.findUnique({
    where: { id: app.id },
    include: { job: { include: { position: true } } },
  });

  return ok(
    {
      ...(fresh ?? app),
      // Wire the row's canonical status ("Applied") — the old hardcoded
      // "APPLIED" override made the response disagree with the persisted row.
      mqrResults,
      position: job.position ?? null,
    },
    201
  );
});
