// ============================================================================
// RMIS — Admin AI provider configuration (2026-11-23 user direction).
// GET  → the active provider settings (API key NEVER returned — only whether
//        one is stored + its last 4 chars for recognition).
// PUT  → upsert the configuration: mode "built-in" (the platform's managed
//        service) or "custom" (any OpenAI-compatible endpoint: baseUrl +
//        apiKey + model). An expired key or a provider switch is a Settings
//        edit — never a code change. Blank apiKey on PUT keeps the stored one.
// Every write lands in the audit trail (AI_PROVIDER_UPDATED).
// ============================================================================

import { db } from "@/lib/db";
import { ok, ApiError, handleApi } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { getAiProviderSettings } from "@/lib/ai-summary";
import { auditLog, userLabelOf } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "admin/ai-provider", "GET");
  const settings = await getAiProviderSettings();
  let apiKeyHint: string | null = null;
  if (settings.apiKeySet) {
    const row = await db.aiProviderConfig.findUnique({ where: { id: 1 } });
    const key = row?.apiKey ?? "";
    apiKeyHint = key.length > 4 ? `••••${key.slice(-4)}` : "••••";
  }
  return ok({
    mode: settings.mode,
    baseUrl: settings.baseUrl,
    model: settings.model,
    apiKeySet: settings.apiKeySet,
    apiKeyHint,
    updatedAt: settings.updatedAt,
    updatedBy: settings.updatedBy,
  });
});

export const PUT = handleApi(async (req: Request) => {
  const actor = await requireRouteAccess(req, "admin/ai-provider", "PUT");
  const body = (await req.json().catch(() => ({}))) as {
    mode?: unknown;
    baseUrl?: unknown;
    apiKey?: unknown;
    model?: unknown;
  };

  const mode = body.mode === "custom" ? "custom" : "built-in";
  const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim() : "";
  const model = typeof body.model === "string" ? body.model.trim() : "";
  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";

  // Validation: a custom configuration must be complete before it can go
  // live; a built-in save clears the endpoint fields (mode switch back).
  if (mode === "custom") {
    if (!baseUrl) throw new ApiError("Base URL is required for a custom provider.", 400);
    if (!/^https?:\/\//i.test(baseUrl)) {
      throw new ApiError("Base URL must start with http:// or https:// (e.g. https://api.openai.com/v1).", 400);
    }
    if (!model) throw new ApiError("Model name is required for a custom provider (e.g. gpt-4o-mini).", 400);
    const existing = await db.aiProviderConfig.findUnique({ where: { id: 1 } });
    if (!apiKey && !existing?.apiKey) {
      throw new ApiError("API key is required for a custom provider.", 400);
    }
  }

  const updatedBy = userLabelOf(actor);
  await db.aiProviderConfig.upsert({
    where: { id: 1 },
    update: {
      mode,
      baseUrl: mode === "custom" ? baseUrl : null,
      model: mode === "custom" ? model : null,
      // Custom + typed key → store it; custom + blank → keep the stored one;
      // built-in → deactivate the endpoint entirely (key included).
      ...(mode === "custom" ? (apiKey ? { apiKey } : {}) : { apiKey: null }),
      updatedBy,
    },
    create: {
      id: 1,
      mode,
      baseUrl: mode === "custom" ? baseUrl : null,
      model: mode === "custom" ? model : null,
      apiKey: mode === "custom" ? apiKey || null : null,
      updatedBy,
    },
  });

  auditLog({
    userId: actor.id,
    userLabel: updatedBy,
    userRole: actor.role,
    action: "AI_PROVIDER_UPDATED",
    entityType: "AiProviderConfig",
    entityId: "1",
    description: `AI provider set to ${mode}${mode === "custom" ? ` (${baseUrl} · ${model})` : ""}`,
  });

  return ok({ saved: true, mode });
});
