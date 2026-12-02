"use client";

// ============================================================================
// RMIS — THE confirmation gate. One declarative recipe for every
// consequential ADMIN / EVALUATOR write (2026-11-28, user request: "add a
// confirmation modal on the admin and evaluator role on every important
// CRUD operation, like blocking from the Audit Log dropdown").
//
// THE LAW (state machine #57 — mutation-confirm-gate): a consequential
// mutation NEVER fires on the click that intends it. The intent click ARMS
// the gate (captures a request); the dialog SPEAKS THE PLAN (what will
// happen, to whom, with which side effects); only the confirm click COMMITS.
// Cancel, Esc and overlay dismissal return to idle with the write untouched.
//
// Anatomy per call site:
//   · title     — the question form of the plan ("Publish this posting?").
//   · description — the consequence sentence(s): what changes the instant
//     the confirm is pressed, and what it takes to undo.
//   · facts     — the labeled ledger of the plan (source / role / audience /
//     reason…) so a skim reads the who-what-where without prose.
//   · warning   — the one line that must survive a skim, rendered in the
//     destructive tint (self-block lockouts, password resets, role swaps).
//   · tone      — "bad" = destructive / irreversible / security (red ghost
//     CTA); "ok" = consequential but affirmatively wanted (publish flips,
//     account creation, reply sends). Both wear the ONE 44px control
//     geometry from buttons.ts — no call site re-types button classes.
//
// Deliberately NOT gated through here (decisions, not oversights):
//   · one-click Unblock — the rescue path (machine #35's law: getting OUT
//     of a block must stay frictionless; getting IN is what confirms).
//   · plain form dialogs whose submit IS the deliberate act (job drafts
//     saved as pending, profile sections, contact inquiry composer).
//   · the pre-existing inline AlertDialogs (delete posting, bulk decisions,
//     regret letters, disable/hard-delete user, role delete, maintenance,
//     sign-out) — they predate this component and already speak the same
//     grammar; consolidation is future DX work, not a behavior change.
// ============================================================================

import { useState, type ReactNode } from "react";
import { toast } from "@/lib/toast";
import { errorMessage } from "@/lib/client";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { alertBadAction, alertOkAction, cancelBtn } from "@/components/ui/buttons";
import { cn } from "@/lib/utils";

/** One labeled fact of the plan — the dialog's skimmable ledger row. */
export type ConfirmFact = { label: string; value: ReactNode };

export type ConfirmRequest = {
  /** The question form of the plan. */
  title: string;
  /** The consequence sentence(s) — what happens the instant this commits. */
  description: ReactNode;
  /** The plan's key facts as a labeled ledger (who / what / where). */
  facts?: ConfirmFact[];
  /** The skim-surviving line, rendered in the destructive tint. */
  warning?: ReactNode;
  /** The confirm button's label — the verb of the plan ("Block source"). */
  confirmLabel: string;
  cancelLabel?: string;
  /** bad = destructive/security (red CTA) · ok = affirmative-consequential. */
  tone?: "bad" | "ok";
};

/** The shared confirmation gate (machine #57). Mount it ONCE per surface
 *  with `request` = the armed plan (or null when idle); `onConfirm` runs
 *  AFTER the dialog closes, so the write fires on a deliberate second
 *  click and reports through toasts like every other mutation here. */
export function ConfirmDialog({
  request,
  onConfirm,
  onClose,
}: {
  request: ConfirmRequest | null;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  // Commit latch — double-click protection + honest failure copy if the
  // write rejects after the gate already closed (the surface's own toast
  // stays the primary error voice; this only covers a throw before one).
  const [committing, setCommitting] = useState(false);
  const open = request !== null;
  const tone = request?.tone ?? "bad";

  const commit = () => {
    if (committing) return;
    setCommitting(true);
    onClose();
    try {
      const result = onConfirm();
      if (result instanceof Promise) {
        result.finally(() => setCommitting(false));
      } else {
        setCommitting(false);
      }
    } catch (e) {
      setCommitting(false);
      toast.error(errorMessage(e, "The action failed"));
    }
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <AlertDialogContent className="dlg-card-plain">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-2xl text-ink">
            {request?.title}
          </AlertDialogTitle>
          <AlertDialogDescription asChild className="block text-sm leading-relaxed text-stone">
            <div>{request?.description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {request?.facts && request.facts.length > 0 ? (
          <dl className="overflow-hidden rounded-xl border border-border bg-white">
            {request.facts.map((f, i) => (
              <div
                key={f.label}
                className={cn("flex gap-3 px-3.5 py-2", i > 0 && "border-t border-border/70")}
              >
                <dt className="w-24 shrink-0 pt-0.5 text-[11px] font-medium uppercase tracking-wider text-ash">
                  {f.label}
                </dt>
                <dd className="min-w-0 flex-1 break-words text-sm leading-snug text-ink">{f.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {request?.warning ? (
          <p className="rounded-lg border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs leading-relaxed text-destructive">
            {request.warning}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel className={cancelBtn}>{request?.cancelLabel ?? "Cancel"}</AlertDialogCancel>
          <AlertDialogAction
            onClick={commit}
            disabled={committing}
            className={tone === "ok" ? alertOkAction : alertBadAction}
          >
            {request?.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
