// ============================================================================
// RMIS — Evaluator AI Summary (2026-11-21; persistence 2026-11-23 user
// direction). POST returns the stored analysis of ONE application when one
// exists — even days later, with zero provider cost — and only generates when
// nothing is stored yet. `refresh: true` is the explicit Re-run action: it
// regenerates, overwrites the stored result and returns it as fresh.
// The stored row carries the dossier+documents fingerprint captured at
// generation time; when the records have changed since, the response flags
// `stale: true` (the UI shows a re-run hint) instead of silently re-billing.
// Honesty contract lives in lib/ai-summary; STAFF-only; no workflow writes.
// ============================================================================

import { db } from "@/lib/db";
import { ok, ApiError, handleApi, parseId } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { readDossier } from "@/lib/review-dossier";
import { buildAiSummary, type AiSummaryPayload, type SummaryDocRow } from "@/lib/ai-summary";

export const POST = handleApi(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireRouteAccess(req, "evaluator/applications/[id]/summary", "POST");
  const id = parseId((await ctx.params).id);

  const app = await db.application.findUnique({
    where: { id },
    select: { id: true, applicantId: true, status: true, updatedAt: true },
  });
  if (!app) throw new ApiError("Application not found", 404);

  const body = (await req.json().catch(() => ({}))) as { refresh?: unknown };
  const refresh = body.refresh === true;

  const docs = await db.document.findMany({
    where: { applicantId: app.applicantId, category: { not: "PROFILE_PICTURE" } },
    orderBy: { createdAt: "desc" },
  });

  // Cache fingerprint: any dossier or document change invalidates the entry.
  const fingerprint = [
    app.status,
    app.updatedAt.toISOString(),
    ...docs.map((d) => `${d.id}:${d.status}:${d.size}:${d.extractedAt?.getTime() ?? 0}:${d.qualityScore ?? ""}`),
  ].join("|");

  // 1) A stored analysis exists → serve it (no provider cost, no re-run).
  //    `refresh` is the evaluator's explicit Re-run action and skips this.
  if (!refresh) {
    const stored = await db.aiSummaryCache.findUnique({ where: { applicationId: id } });
    if (stored) {
      let scope: AiSummaryPayload["scope"];
      try {
        scope = JSON.parse(stored.scopeJson) as AiSummaryPayload["scope"];
      } catch {
        scope = {
          documentsTotal: docs.length,
          documentsWithStructuredData: 0,
          documentsReadFromDisk: 0,
          documentsUnreadable: 0,
          textChars: 0,
          notes: [],
        };
      }
      return ok({
        summary: stored.summary,
        generatedAt: stored.updatedAt.toISOString(),
        cached: true,
        scope,
        model: stored.model,
        stale: stored.fingerprint !== fingerprint,
      } satisfies AiSummaryPayload);
    }
  }

  // 2) Nothing stored (or an explicit re-run) → generate, then persist.
  const dossier = await readDossier(id);
  const payload = await buildAiSummary({
    dossier,
    docs: docs as SummaryDocRow[],
    fingerprint,
    refresh,
  });

  await db.aiSummaryCache.upsert({
    where: { applicationId: id },
    update: {
      summary: payload.summary,
      scopeJson: JSON.stringify(payload.scope),
      fingerprint,
      model: payload.model ?? null,
    },
    create: {
      applicationId: id,
      summary: payload.summary,
      scopeJson: JSON.stringify(payload.scope),
      fingerprint,
      model: payload.model ?? null,
    },
  });

  return ok(payload);
});
