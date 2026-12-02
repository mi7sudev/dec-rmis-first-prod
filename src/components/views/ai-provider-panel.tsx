"use client";

// ============================================================================
// RMIS — Settings → AI Provider (2026-11-23, user direction: "the Admin can
// customize the API for the AI on system … openAI compatible … so when the AI
// or API of the AI expired it can be changed without needing a code change").
// ADMIN-only tab. Two modes:
//   · built-in  — the platform's managed AI service (zero configuration);
//   · custom    — ANY OpenAI-compatible endpoint (baseUrl + apiKey + model):
//     OpenAI, Azure OpenAI, OpenRouter, LM Studio/Ollama gateways, …
// A connection test (minimal completion) verifies credentials BEFORE saving;
// the API key is write-only — the server never echoes it back, only a ••••
// last-4 hint. Everything runs through /api/admin/ai-provider(+ /test).
// ============================================================================

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  BrainCircuit,
  CircleAlert,
  CircleCheck,
  Cpu,
  Globe,
  KeyRound,
  Zap,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Input } from "@/components/motion/input";
import { StatefulButton } from "@/components/motion/button";
import { SettingsShell } from "@/components/views/settings-shell";
import { BEUI_FIELD_FILL } from "@/components/views/profile/beui-form";
import { apiFetch, errorMessage, formatDateTime } from "@/lib/client";
import { ghostBtn } from "@/components/ui/buttons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

type AiProviderWire = {
  mode: "built-in" | "custom";
  baseUrl: string | null;
  model: string | null;
  apiKeySet: boolean;
  apiKeyHint: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
};

type TestResult =
  | { ok: true; model: string; latencyMs: number; reply: string }
  | { ok: false; message: string };

export function AiProviderPanel({ nav }: { nav: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"built-in" | "custom">("built-in");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [meta, setMeta] = useState<AiProviderWire | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiFetch<AiProviderWire>("/api/admin/ai-provider");
      setMeta(res);
      setMode(res.mode);
      setBaseUrl(res.baseUrl ?? "");
      setModel(res.model ?? "");
      setApiKey(""); // write-only field — never render the stored key
    } catch (e) {
      toast.error(errorMessage(e, "Failed to load the AI provider configuration"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Machine #56 (confirm gate, 2026-11-28) — the provider config steers every
  // AI feature system-wide; the gate speaks the plan (mode + endpoint + model)
  // before the PUT fires. Test Connection stays direct (read-only probe).
  const [confirmSave, setConfirmSave] = useState(false);

  const save = () => {
    // Same readiness gate the Test action carries — a custom endpoint cannot
    // be saved blind (empty baseUrl/model would 404 every AI call).
    if (mode === "custom" && !customReady) {
      toast.error("Enter the API base URL and the model before saving.");
      return;
    }
    setConfirmSave(true);
  };

  const runSave = async () => {
    setSaving(true);
    try {
      await apiFetch("/api/admin/ai-provider", {
        method: "PUT",
        body: { mode, baseUrl, model, apiKey: apiKey || undefined },
      });
      toast.success("AI provider configuration saved");
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Could not save the configuration"));
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const res = await apiFetch<{ model: string; latencyMs: number; reply: string }>(
        "/api/admin/ai-provider/test",
        {
          method: "POST",
          body: { baseUrl: baseUrl || undefined, apiKey: apiKey || undefined, model: model || undefined },
        },
      );
      setTest({ ok: true, ...res });
    } catch (e) {
      setTest({ ok: false, message: errorMessage(e, "The connection test failed.") });
    } finally {
      setTesting(false);
    }
  };

  const customReady = baseUrl.trim().length > 0 && model.trim().length > 0;
  const updatedLine = meta?.updatedAt
    ? `Last updated ${formatDateTime(meta.updatedAt)}${meta.updatedBy ? ` by ${meta.updatedBy}` : ""}`
    : "Never configured — the built-in service is active";

  const modeCard = (value: "built-in" | "custom", title: string, desc: string) => (
    <button
      key={value}
      type="button"
      role="radio"
      aria-checked={mode === value}
      onClick={() => setMode(value)}
      // The reference radio-card recipe (the notice composer's setup-mode
      // tiles): selected = brand border + tint wash; unselected dims to
      // stone and hovers to the cloud tint — never a hover border recolor.
      className={cn(
        "focus-ring rounded-xl border p-4 text-left transition-colors",
        mode === value
          ? "border-metric-blue bg-metric-blue/10"
          : "border-border bg-white text-stone hover:bg-cloud/60",
      )}
    >
      <span className="flex items-center gap-2">
        <span
          aria-hidden
          className={cn(
            "h-3.5 w-3.5 shrink-0 rounded-full border-2",
            mode === value ? "border-metric-blue bg-metric-blue" : "border-stone bg-white",
          )}
        />
        <span className={cn("text-[13.5px] font-semibold", mode === value ? "text-ink" : "text-stone")}>
          {title}
        </span>
      </span>
      <span className="mt-1.5 block text-xs leading-5 text-stone">{desc}</span>
    </button>
  );

  return (
    <SettingsShell
      nav={nav}
      rail={
        // The shared rail-card anatomy: .eyebrow label + stone/ink voices —
        // same recipe the Audit/Email rails speak.
        <div className="dlg-card-plain p-4" aria-label="Active AI configuration">
          <p className="eyebrow flex items-center gap-1.5">
            <BrainCircuit className="h-3 w-3" aria-hidden />
            Active configuration
          </p>
          <div className="mt-2.5 space-y-2 text-xs">
            <p className="flex items-center justify-between gap-3">
              <span className="text-pebble">Mode</span>
              <span className="font-medium text-ink">
                {loading ? "…" : mode === "custom" ? "Custom endpoint" : "Built-in"}
              </span>
            </p>
            {mode === "custom" && (
              <>
                <p className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-pebble">Endpoint</span>
                  <span className="num truncate font-medium text-ink">{baseUrl || "—"}</span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-pebble">Model</span>
                  <span className="num truncate font-medium text-ink">{model || "—"}</span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-pebble">API key</span>
                  <span className="font-medium text-ink">
                    {meta?.apiKeySet ? `Stored ${meta.apiKeyHint ?? ""}` : "Not set"}
                  </span>
                </p>
              </>
            )}
            <p className="pt-1 text-xs leading-5 text-pebble">{updatedLine}</p>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Provider mode — the single source of truth for what the AI Summary
            calls: the managed service, or the admin's OpenAI-compatible API. */}
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Provider mode">
          {modeCard(
            "built-in",
            "Built-in service",
            "Uses the platform's managed AI service. No keys or endpoints to maintain — the default.",
          )}
          {modeCard(
            "custom",
            "Custom OpenAI-compatible",
            "Point the system at any OpenAI-compatible API. Swap providers or rotate an expired key here — no code change needed.",
          )}
        </div>

        {/* Endpoint credentials — visible for the custom mode; write-only key. */}
        <div
          className={cn(
            "dlg-card space-y-5 p-5 transition-opacity",
            mode === "built-in" && "pointer-events-none opacity-50",
          )}
          aria-hidden={mode === "built-in"}
        >
          <div>
            <Input
              label="API base URL"
              leftIcon={<Globe className="h-4 w-4" aria-hidden />}
              value={baseUrl}
              onChange={(next) => setBaseUrl(next)}
              placeholder="https://api.openai.com/v1"
              disabled={mode === "built-in"}
              // White field pins — the tinted dlg-card must not swallow the
              // capsules (the beui field-fill contract).
              classNames={{ field: BEUI_FIELD_FILL }}
            />
            <p className="mt-1.5 px-1 text-[11px] leading-4 text-pebble">
              The endpoint must accept POST <span className="font-medium">{baseUrl.trim() || "…/chat/completions"}</span> with an
              OpenAI-compatible request and response.
            </p>
          </div>
          <Input
            label={meta?.apiKeySet ? "API key — stored, leave blank to keep" : "API key"}
            type="password"
            leftIcon={<KeyRound className="h-4 w-4" aria-hidden />}
            value={apiKey}
            onChange={(next) => setApiKey(next)}
            placeholder={meta?.apiKeyHint ?? "sk-…"}
            autoComplete="new-password"
            disabled={mode === "built-in"}
            classNames={{ field: BEUI_FIELD_FILL }}
          />
          <Input
            label="Model"
            leftIcon={<Cpu className="h-4 w-4" aria-hidden />}
            value={model}
            onChange={(next) => setModel(next)}
            placeholder="gpt-4o-mini"
            disabled={mode === "built-in"}
            classNames={{ field: BEUI_FIELD_FILL }}
          />
        </div>

        {/* Connection test — the exact reui alert patterns (success/destructive). */}
        {test?.ok && (
          <Alert variant="success" className="rounded-2xl">
            <CircleCheck />
            <AlertTitle>Connection successful</AlertTitle>
            <AlertDescription>
              {test.model} replied in {test.latencyMs} ms.
            </AlertDescription>
          </Alert>
        )}
        {test && !test.ok && (
          <Alert variant="destructive" className="rounded-2xl">
            <CircleAlert />
            <AlertTitle>Connection failed</AlertTitle>
            <AlertDescription>{test.message}</AlertDescription>
          </Alert>
        )}

        {/* Actions — test before save; the key stays write-only either way. */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={ghostBtn}
            disabled={loading || testing || saving || mode === "built-in" || !customReady}
            onClick={() => void runTest()}
          >
            <Zap className="h-4 w-4 text-stone" aria-hidden />
            {testing ? "Testing…" : "Test connection"}
          </button>
          <StatefulButton
            type="button"
            size="md"
            state={saving ? "loading" : "idle"}
            loadingText="Saving"
            className="min-h-[44px] px-5 py-2.5"
            onClick={() => void save()}
          >
            Save configuration
          </StatefulButton>
          <p className="ml-auto text-[11px] text-pebble">{loading ? "Loading…" : updatedLine}</p>
        </div>

        {/* The confirm gate (machine #57) — the switch applies system-wide
            the moment it confirms; the plan names what every AI call will
            use from then on. */}
        <ConfirmDialog
          request={confirmSave ? {
            title: "Apply this AI provider configuration?",
            tone: "ok",
            description: (
              <>
                Every AI feature (summaries, screening triage) switches to this configuration immediately — there is
                no grace period. Run <span className="font-medium text-ink">Test connection</span> first if anything
                is unverified.
              </>
            ),
            facts: [
              { label: "Mode", value: mode === "built-in" ? "Built-in service" : "Custom endpoint" },
              { label: "Endpoint", value: mode === "built-in" ? "Managed by the platform" : baseUrl.trim() || "—" },
              { label: "Model", value: mode === "built-in" ? "Managed by the platform" : model.trim() || "—" },
              ...(apiKey ? ([{ label: "API key", value: "Replaced with the new key" }] as const) : []),
            ],
            confirmLabel: "Apply configuration",
          } : null}
          onClose={() => setConfirmSave(false)}
          onConfirm={() => void runSave()}
        />
      </div>
    </SettingsShell>
  );
}
