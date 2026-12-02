"use client";

// ============================================================================
// RMIS — Settings → Maintenance (2026-11-25, user direction: "a display on
// the frontpage … under maintenance … activated by the admin"; door model
// 2026-11-26). The ADMIN surface of the maintenance gate (lib/maintenance.ts
// is the law; this panel is the switch):
//   · status card — Operational / Under maintenance, since + by whom;
//   · the Switch — closes/opens the public applicant door behind an
//     AlertDialog confirm (the close copy states exactly who stays in);
//   · the custom notice — the optional line the takeover renders under the
//     scrambled heading (280 chars, saved independently of the switch).
// Every change audits (MAINTENANCE_ENABLED / _DISABLED / _NOTICE) and pokes
// the client flag store, so the operator's own tab reflects the state
// immediately. The employee door (the intranet) keeps operating while the
// gate is closed, so the operator can always reach this panel and reopen.
// ============================================================================

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Globe,
  KeyRound,
  Loader2,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SettingsShell } from "@/components/views/settings-shell";
import { apiFetch, errorMessage, formatDateTime } from "@/lib/client";
import { refreshMaintenanceFlag } from "@/lib/maintenance-client";
import { toast } from "@/lib/toast";

type MaintenanceWire = {
  enabled: boolean;
  message: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
};

const NOTICE_MAX = 280;

function StatusDot({ on }: { on: boolean }) {
  return (
    <span className="relative flex h-2.5 w-2.5 shrink-0">
      {on ? (
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500/50 motion-reduce:animate-none" />
      ) : null}
      <span
        className={`relative inline-flex h-2.5 w-2.5 rounded-full ${on ? "bg-amber-500" : "bg-emerald-500"}`}
        aria-hidden
      />
    </span>
  );
}

function InfoRow({ icon: Icon, title, body }: { icon: typeof Globe; title: string; body: string }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-divider/70 bg-fog text-stone">
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-stone">{body}</p>
      </div>
    </div>
  );
}

export function MaintenancePanel({ nav }: { nav: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<MaintenanceWire | null>(null);
  const [notice, setNotice] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [savingNotice, setSavingNotice] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiFetch<MaintenanceWire>("/api/admin/maintenance");
      setState(res);
      setNotice(res.message ?? "");
    } catch (e) {
      toast.error(errorMessage(e, "Failed to load the maintenance state"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = async (body: { enabled?: boolean; message?: string | null }, successText: string) => {
    const res = await apiFetch<MaintenanceWire>("/api/admin/maintenance", {
      method: "POST",
      body,
    });
    setState(res);
    await refreshMaintenanceFlag();
    toast.success(successText);
    return res;
  };

  const toggle = async () => {
    if (!state) return;
    setToggling(true);
    try {
      const next = !state.enabled;
      await apply({ enabled: next }, next ? "Maintenance mode enabled" : "Maintenance mode disabled");
    } catch (e) {
      toast.error(errorMessage(e, "Could not update maintenance mode"));
    } finally {
      setToggling(false);
      setConfirmOpen(false);
    }
  };

  const saveNotice = async () => {
    setSavingNotice(true);
    try {
      const trimmed = notice.trim();
      await apply({ message: trimmed.length > 0 ? trimmed : null }, "Maintenance notice saved");
    } catch (e) {
      toast.error(errorMessage(e, "Could not save the notice"));
    } finally {
      setSavingNotice(false);
    }
  };

  const enabled = state?.enabled ?? false;
  const since = state?.updatedAt ? formatDateTime(state.updatedAt) : null;
  const dirtyNotice = state ? notice.trim() !== (state.message ?? "") : false;

  return (
    <SettingsShell nav={nav}>
      <div className="space-y-6">
        {/* Status + switch */}
        <section className="dlg-card p-6" aria-busy={loading}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-stone">
                System status
              </p>
              <p className="mt-2 flex items-center gap-2.5 text-lg font-medium text-ink">
                <StatusDot on={enabled} />
                {loading ? "Checking…" : enabled ? "Under maintenance" : "Operational"}
              </p>
              <p className="mt-1.5 text-xs text-stone">
                {since
                  ? `Last change ${since}${state?.updatedBy ? ` · by ${state.updatedBy}` : ""}`
                  : "The gate has never been moved."}
              </p>
            </div>
            <Switch
              checked={enabled}
              disabled={loading || toggling}
              onCheckedChange={() => setConfirmOpen(true)}
              aria-label="Toggle maintenance mode"
            />
          </div>

          <div className="mt-5 border-t border-divider/70 pt-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-medium text-ink">
                  <Wrench className="h-4 w-4 shrink-0 text-stone" aria-hidden />
                  Maintenance mode
                </p>
                <p className="mt-1 max-w-lg text-xs leading-relaxed text-stone">
                  Closes the public applicant door — the frontpage, the job
                  board and the sign-in route collapse to the maintenance
                  screen and every API refuses non-admin callers. Staff keep
                  working from the MIRDC intranet door; reopen from here when
                  ready.
                </p>
              </div>
              {toggling ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-stone" aria-hidden /> : null}
            </div>
          </div>
        </section>

        {/* What the gate does — the honest contract, on the surface */}
        <section className="dlg-card-plain space-y-4 p-6">
          <InfoRow
            icon={Globe}
            title="The public door lands on the maintenance screen"
            body="recruitment.bakalmirdc.site — the frontpage, the job board and every sign-in route collapse to the takeover: no navigation, no way in."
          />
          <InfoRow
            icon={ShieldCheck}
            title="Every API refuses non-administrators"
            body="Requests through the public door get a structured 503 while the gate is closed. The takeover is the presentation; this is the lock."
          />
          <InfoRow
            icon={KeyRound}
            title="The staff door stays open"
            body="The intranet (10.10.120.102:3000) keeps working — administrators and evaluators sign in and operate normally while the public site is down."
          />
        </section>

        {/* Custom notice */}
        <section className="dlg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <Label htmlFor="maintenance-notice" className="text-sm font-medium text-ink">
                Custom notice
              </Label>
              <p className="mt-1 text-xs text-stone">
                Optional line shown on the maintenance screen under the heading.
              </p>
            </div>
            <span className="text-xs tabular-nums text-stone">
              {notice.length}/{NOTICE_MAX}
            </span>
          </div>
          <Textarea
            id="maintenance-notice"
            value={notice}
            maxLength={NOTICE_MAX}
            onChange={(e) => setNotice(e.target.value)}
            disabled={loading || savingNotice}
            rows={3}
            className="mt-3 resize-none"
            placeholder="e.g. Back online today at 6:00 PM."
          />
          <div className="mt-3 flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void saveNotice()}
              disabled={loading || savingNotice || !dirtyNotice}
            >
              {savingNotice ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Saving
                </>
              ) : (
                "Save notice"
              )}
            </Button>
          </div>
        </section>

        {/* Confirm dialog — one for each direction */}
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {enabled ? "Reopen the system?" : "Enable maintenance mode?"}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {enabled
                  ? "The maintenance screen comes down and the public door reopens — every visitor, applicant and staff member regains access immediately."
                  : "The public portal closes at once: visitors and applicants drop to the maintenance screen and every non-admin request through the public door is refused. Staff keep working from the MIRDC intranet; signed-in public sessions drop to the takeover within seconds."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={toggling}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  void toggle();
                }}
                disabled={toggling}
                className={enabled ? "" : "bg-destructive text-white hover:bg-destructive/90"}
              >
                {toggling ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Applying
                  </>
                ) : enabled ? (
                  "Reopen system"
                ) : (
                  "Enable maintenance"
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </SettingsShell>
  );
}
