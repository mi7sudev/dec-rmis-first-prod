// ============================================================================
// RMIS — Batch status decision (the Applications list's batch select, user
// direction 2026-11-25b). 1..200 application ids per batch, deduped, plus an
// EXPLICIT TARGET stage — "Under Review" | "Shortlisted" | "Rejected" — the
// user's correction of the first-cut "advance one phase" semantics: HR picks
// the destination from the selection bar's three choice buttons, and the
// server honors the transition law (decideStatusTransition) PER ROW, skipping
// every application the law does not allow (a decided row whose only legal
// moves exclude the target, a row already in the target stage, a rejected row
// — terminal by design, MOM 2026-10-13). Skip buckets: not found (or behind
// another division's posting — the scoped officer's 404 semantics, existence
// never leaks), skipped (no legal move to the target), conflict (the row
// changed between render and write — the optimistic updateMany-where-from
// guard the single PATCH carries), failed (unexpected).
// Every moved row fans out the §9.3 doctrine branch-for-branch as the single
// PATCH (audit → in-app → SMS skipped for the rejected family → routed
// email), so a batch of N is N honest decisions, not one lossy summary write.
// The audit description shape is CONTRACT — the stage-entry trends in
// admin/stats parse the "… → <Target>" form, so each moved row carries the
// exact single-decision description.
// 2026-11-27a (state-machines honest-completeness pass) — REASON PARITY: the
// batch carries the same optional reason the single PATCH persists
// (statusUpdateSchema.reason, lib/validation.ts) — an explicit reason lands
// on every row the law actually moves (and the audit description keeps the
// same "(reason: …)" contract shape); an absent one clears, exactly like the
// single decision. A batch rejection can no longer land reason-less beside
// reason-carrying single ones — the "why" survives backtracking regardless
// of how the decision was made.
// ============================================================================

import { z } from "zod";
import { db } from "@/lib/db";
import { ok, handleApi } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { divisionScopeFor } from "@/lib/division-scope";
import {
  decideStatusTransition,
  isRejectedStatus,
  getStatusMeta,
  DECISION_TARGET_STAGES,
} from "@/lib/status";
import { auditNotice, createInAppNotification } from "@/lib/notice-fanout";
import { applicantMiniSelect, type ApplicantMiniRow } from "@/lib/review-dossier";
import {
  sendEmail,
  sendSms,
  smsRecipient,
  smsStatusChanged,
  emailUnderReview,
  emailShortlisted,
  emailRegretLetter,
} from "@/lib/notify";

// The selection bar's three destination choices are the LAW-derived decision
// stages (DECISION_TARGET_STAGES — Applied's outgoing edges in the transition
// table), imported below and used directly in the zod enum: the route can
// never accept a destination the transition law does not list (review fix
// 2026-11-28 — was a hand-restated TARGET_STATUSES literal list).

const bodySchema = z.object({
  applicationIds: z
    .array(z.number().int())
    .min(1, "At least one application id is required")
    .max(200, "A maximum of 200 applications per batch"),
  target: z.enum(DECISION_TARGET_STAGES),
  // Parity with the single PATCH's statusUpdateSchema.reason (optStr(500)):
  // trimmed, max 500, optional/nullable. Absent = cleared (mirrors
  // `reason: input.reason ?? null` in [id]/route.ts) — a legal move never
  // carries a stale reason (Rejected is terminal, so nothing decision-bearing
  // survives into the target stage).
  reason: z.string().trim().max(500).optional().nullable(),
});

function applicantName(a: ApplicantMiniRow): string {
  return [a.firstName, a.lastName].filter(Boolean).join(" ") || "Applicant";
}

type BulkApplication = Awaited<ReturnType<typeof loadApplication>>;

export const POST = handleApi(async (req: Request) => {
  const user = await requireRouteAccess(req, "evaluator/applications/bulk-status", "POST");
  // Division-scoped officers (2026-11-25): an application behind another
  // division's posting reads exactly like a missing one — notFound, never a
  // 403, so out-of-scope ids can't be probed for existence.
  const scope = divisionScopeFor(user);

  const body = await req.json().catch(() => ({}));
  const parsed = bodySchema.parse(body);
  const ids = [...new Set(parsed.applicationIds)]; // dedupe
  const target = parsed.target;
  // The batch's decision reason — one value per batch, persisted per moved
  // row (2026-11-27a parity with the single PATCH; see the schema note).
  const reason = parsed.reason?.trim() || null;

  // The wire summary — bucket vocabulary mirrors the confirm dialog's plan
  // (moved / skipped / conflict / not found / failed), so the toast speaks
  // what actually happened, not what was hoped.
  const summary = {
    total: ids.length,
    moved: 0,
    skipped: 0,
    conflict: 0,
    notFound: 0,
    failed: 0,
  };

  for (const applicationId of ids) {
    let app: BulkApplication;
    try {
      app = await loadApplication(applicationId);
    } catch (e) {
      console.error(`bulk-status: application ${applicationId} failed to load`, e);
      summary.failed += 1;
      continue;
    }

    if (!app || (scope && app.job.position?.division !== scope)) {
      summary.notFound += 1;
      continue;
    }

    // The transition law decides per row: the same canonical stage is an
    // idempotent no-op and any move the STAGE_TRANSITIONS table does not list
    // (decided rows, rejected rows entering anything) is forbidden. Both land
    // in skipped — never a silent write.
    if (decideStatusTransition(app.status, target).kind !== "ok") {
      summary.skipped += 1;
      continue;
    }

    // Optimistic concurrency — the write lands only while the status is
    // still exactly what the queue rendered (two evaluators can no longer
    // last-write-win over each other, the single PATCH's same guard). The
    // target IS the canonical spelling, so the write cannot re-introduce a
    // legacy variant beside it.
    let updatedCount: number;
    try {
      const result = await db.application.updateMany({
        where: { id: applicationId, status: app.status },
        data: { status: target, reason, updatedAt: new Date() },
      });
      updatedCount = result.count;
    } catch (e) {
      console.error(`bulk-status: application ${applicationId} failed to update`, e);
      summary.failed += 1;
      continue;
    }
    if (updatedCount === 0) {
      summary.conflict += 1;
      continue;
    }
    summary.moved += 1;

    // ── Side effects — best-effort, never break the decision (spec §9.1) ────
    // Branch-for-branch the single PATCH's doctrine (spec §9.3): audit row
    // → in-app notification → SMS (skipped for the rejected family — regret
    // letters deliberately carry no SMS) → routed email. sendEmail / sendSms
    // never throw (Tier-1 hard contract); the surrounding catch keeps a local
    // ledger hiccup from failing a decision that already landed.
    try {
      const jobTitle = app.job.position?.positionTitle || app.job.title;
      const applicant = app.applicant;
      const label = getStatusMeta(target).label;

      // 1. Audit trail — the CONTRACT description shape ("… → <Target>"),
      //    with the reason clause exactly as the single PATCH writes it.
      auditNotice(user, req, {
        action: "APPLICATION_STATUS_CHANGED",
        entityId: applicationId,
        description: `Application ${applicationId} status changed: ${app.status} → ${target}${reason ? ` (reason: ${reason})` : ""}`,
      });

      // 2. In-app notification (the target never is the silent-revert
      //    "Applied" write, so every moved row notifies).
      await createInAppNotification(
        app.applicantId,
        "Application update",
        `Your application for ${jobTitle}: ${label}`
      );

      // 3. SMS — skipped for the rejected family (spec §9.3).
      if (!isRejectedStatus(target)) {
        await sendSms({
          to: smsRecipient(applicant),
          message: smsStatusChanged(label, jobTitle),
          relatedType: "application",
          relatedId: applicationId,
        });
      }

      // 4. Email routed by the stage entered (spec §9.3): rejections send
      //    the regret letter, shortlisting the shortlist notice, under-review
      //    the screening notice.
      const template = isRejectedStatus(target)
        ? emailRegretLetter(applicantName(applicant), jobTitle)
        : target === "Shortlisted"
          ? emailShortlisted(applicantName(applicant), jobTitle)
          : emailUnderReview(applicantName(applicant), jobTitle);
      await sendEmail({
        to: applicant.emailAddress ?? "",
        subject: template.subject,
        bodyText: template.bodyText,
        bodyHtml: template.bodyHtml,
        relatedType: "application",
        relatedId: applicationId,
      });
    } catch (e) {
      console.error(`bulk-status: application ${applicationId} side effects failed`, e);
    }
  }

  // The batch's own audit row — the REGRET_LETTERS_BULK_SENT precedent: the
  // per-row rows above feed the trends parser; this one answers "who ran the
  // batch, to where" without opening N ledger rows.
  auditNotice(user, req, {
    action: "APPLICATION_STATUS_BULK_ADVANCED",
    entityId: null,
    description: `Batch status change to ${target}, batch of ${summary.total}: ${summary.moved} moved, ${summary.skipped} skipped (no legal move), ${summary.conflict} conflicts, ${summary.notFound} not found, ${summary.failed} failed`,
  });

  return ok({ summary });
});

async function loadApplication(applicationId: number) {
  return db.application.findUnique({
    where: { id: applicationId },
    include: {
      job: { include: { position: true } },
      applicant: { select: applicantMiniSelect },
    },
  });
}
