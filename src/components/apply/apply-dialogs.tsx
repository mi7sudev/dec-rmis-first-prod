"use client";

// ============================================================================
// RMIS — Apply flow (spec §7.6): gating, confirm step, and MQR failure
// presentation. The PDS quick-apply fast-track for incomplete profiles was
// retired — applicants are sent to finish their profile in the profile
// builder first, then apply through the normal confirm step.
// Used by the jobs view. Bevel pass: white 24px dialog surface, cloud/60
// tiles, .dlg-cta RMIS Electric Blue capsules, functional --bad tints for MQR
// failures.
// ============================================================================

import { useCallback, useEffect, useState } from "react";
import { toast } from "@/lib/toast";
import { Check, FileWarning, X } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertContent, AlertDescription, AlertIcon, AlertTitle } from "@/components/motion/alert";
import { apiFetch, errorMessage, humanize, deadlineState } from "@/lib/client";
import {
  DOCUMENTARY_REQUIREMENTS,
  missingDocumentaryRequirements,
  documentaryMissingLabels,
} from "@/lib/document-requirements";
import { navigate } from "@/lib/router";
import { useSession } from "@/components/session-provider";
import type { DocumentWire, JobWire, MqrResults } from "@/lib/router";
import type { SessionUser } from "@/lib/router";
import { MQR_MEETS } from "@/lib/mqr.shared";
import { jobPlace } from "@/lib/job-meta";

type JobLike = Pick<JobWire, "id" | "title" | "positionType" | "numberOfVacancy" | "deadlineDate"> &
  { position?: { itemNumber?: string | null; division?: string | null; positionTitle?: string } | null };

// ── Gate + opener (shared by jobs board) ────────────────────────────────────

export function useApplyFlow() {
  const { user, refresh } = useSession();
  const [activeJob, setActiveJob] = useState<JobLike | null>(null);

  const requestApply = useCallback(
    async (job: JobLike) => {
      if (!user) {
        toast.info("Please sign in to apply", {
          description: "Create an account or sign in to submit an application.",
          action: { label: "Sign in", onClick: () => navigate("signin") },
        });
        navigate("signin");
        return;
      }
      if (user.role !== "APPLICANT") {
        toast.error("Only applicant accounts can apply for positions.");
        return;
      }
      if (!user.applicant?.isProfileComplete) {
        // Quick apply (PDS fast-track) was retired — an incomplete profile
        // must be finished in the profile builder before applying.
        toast.info("Complete your profile to apply", {
          description: "Finish your applicant profile, then apply for this position.",
          action: { label: "Go to profile", onClick: () => navigate("profile") },
        });
        navigate("profile");
        return;
      }
      // Documentary-requirements pre-gate (user request 2026-11): the required
      // supporting documents must be on file BEFORE the confirm dialog opens —
      // an applicant who meets every qualification still cannot proceed with
      // incomplete documents. Mirrors the server gate (POST /api/jobs/apply);
      // a failed fetch here is non-fatal (the dialog checklist + server gate
      // still protect the submission).
      try {
        const docs = await apiFetch<DocumentWire[]>("/api/applicant/documents");
        const missing = missingDocumentaryRequirements(docs);
        if (missing.length > 0) {
          toast.info("Upload the required documents to apply", {
            description: `Still required: ${documentaryMissingLabels(missing)}.`,
            action: { label: "Go to documents", onClick: () => navigate("profile") },
          });
          navigate("profile");
          return;
        }
      } catch {
        /* non-fatal — the confirm-step checklist and the server gate apply */
      }
      setActiveJob(job);
    },
    [user]
  );

  return {
    requestApply,
    dialogs: activeJob && user ? (
      <ApplyDialogs
        job={activeJob}
        user={user}
        onClose={() => setActiveJob(null)}
        onApplied={async () => {
          await refresh();
        }}
      />
    ) : null,
  };
}

// ── MQR failure presentation (spec §7.6) ────────────────────────────────────

function MqrFailure({ mqr, onGoProfile }: { mqr: MqrResults; onGoProfile: () => void }) {
  const dims: [string, string][] = [
    ["Education", mqr.education],
    ["Work Experience", mqr.workExperience],
    ["Training", mqr.training],
    ["Eligibility", mqr.eligibility],
  ];
  return (
    <div className="space-y-4">
      <Alert variant="destructive">
        <AlertIcon>
          <X />
        </AlertIcon>
        <AlertContent>
          <AlertTitle>Requirements Not Met</AlertTitle>
          <AlertDescription>
            Your credentials do not satisfy every minimum qualification for this position. Nothing was submitted.
          </AlertDescription>
        </AlertContent>
      </Alert>
      <ul className="space-y-2">
        {dims.map(([label, verdict]) => (
          <li key={label} className="flex items-start gap-3 rounded-lg bg-cloud/60 p-3">
            <span className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${verdict === MQR_MEETS ? "bg-primary text-primary-foreground" : "bg-[var(--bad-bg)] text-[var(--bad)]"}`}>
              {verdict === MQR_MEETS ? <Check className="h-3 w-3" aria-hidden="true" /> : <X className="h-3 w-3" aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">{label}</p>
              <p className="text-xs text-body-gray break-words">{verdict}</p>
            </div>
          </li>
        ))}
      </ul>
      <button onClick={onGoProfile} className="dlg-cta px-6 py-2.5 text-sm w-full min-h-[44px]">
        Update Profile
      </button>
    </div>
  );
}

// ── Documentary requirements checklist (user request 2026-11) ──────────────

/** The confirm step's per-requirement checklist — green when a categorized
 *  document is on file, red when missing. `missing` blocks submission. */
function DocumentaryChecklist({
  docs,
}: {
  docs: { category: string }[] | null;
}) {
  const missing = docs ? missingDocumentaryRequirements(docs) : [];
  const missingKeys = new Set(missing.map((m) => m.key));
  if (docs === null) {
    // The checklist's third state (state-machines pass 2026-11-24): a failed
    // fetch used to render NOTHING, so the confirm step looked complete and
    // the applicant learned of the gap only from the server bounce. Render
    // the honest unavailable note — the server gate still decides on submit.
    return (
      <div className="mt-4 rounded-xl bg-cloud/60 p-4">
        <p className="text-sm font-medium text-ink">Documentary requirements</p>
        <p className="mt-0.5 text-xs text-stone">
          We couldn&apos;t load your document checklist right now. Your required documents are verified again on the
          server when you submit.
        </p>
      </div>
    );
  }
  return (
    <div className="mt-4 rounded-xl bg-cloud/60 p-4">
      <p className="text-sm font-medium text-ink">Documentary requirements</p>
      <p className="mt-0.5 text-xs text-stone">
        All items must be on file (My Profile › Supporting Documents) before your application can proceed.
      </p>
      <ul className="mt-3 space-y-1.5">
        {DOCUMENTARY_REQUIREMENTS.map((req) => {
          const unmet = missingKeys.has(req.key);
          return (
            <li key={req.key} className="flex items-start gap-2.5">
              <span
                className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                  unmet ? "bg-[var(--bad-bg)] text-[var(--bad)]" : "bg-primary text-primary-foreground"
                }`}
                aria-hidden="true"
              >
                {unmet ? <X className="h-3 w-3" /> : <Check className="h-3 w-3" />}
              </span>
              <div className="min-w-0">
                <p className={`text-sm ${unmet ? "font-medium text-[var(--bad)]" : "text-ink"}`}>
                  {req.label}
                  {unmet && " — missing"}
                </p>
                <p className="text-xs text-stone">{req.hint}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ── Main dialogs ────────────────────────────────────────────────────────────

export function ApplyDialogs({
  job,
  user,
  onClose,
  onApplied,
}: {
  job: JobLike;
  user: SessionUser;
  onClose: () => void;
  onApplied?: () => void | Promise<void>;
}) {
  const { refresh } = useSession();
  const [step, setStep] = useState<"confirm" | "mqr-fail" | "done">("confirm");
  const [mqr, setMqr] = useState<MqrResults | null>(null);
  const [busy, setBusy] = useState(false);
  // Documentary requirements (user request 2026-11): the confirm step lists
  // the checklist live and BLOCKS submission while anything is missing.
  const [docs, setDocs] = useState<{ category: string }[] | null>(null);
  useEffect(() => {
    let alive = true;
    apiFetch<DocumentWire[]>("/api/applicant/documents")
      .then((rows) => {
        if (alive) setDocs(rows);
      })
      .catch(() => {
        /* null keeps the checklist hidden; the server gate still enforces */
      });
    return () => {
      alive = false;
    };
  }, []);
  const missingDocs = docs ? missingDocumentaryRequirements(docs) : [];
  const docsIncomplete = missingDocs.length > 0;

  const jobTitle = job.position?.positionTitle || job.title;
  // Task 24 — the Place-of-assignment field is retired; the location line is
  // the shared jobPlace read (division full name → agency address).
  const place = jobPlace(job);

  // Normal apply: verify → submit (spec §7.6 Path A).
  const submitApplication = useCallback(async () => {
    setBusy(true);
    try {
      const check = await apiFetch<{ mqrResults: MqrResults; allMet: boolean }>("/api/jobs/verify-mqr", {
        method: "POST",
        body: { jobId: job.id },
      });
      if (!check.allMet) {
        setMqr(check.mqrResults);
        setStep("mqr-fail");
        return;
      }
      await apiFetch("/api/jobs/apply", { method: "POST", body: { jobId: job.id } });
      toast.success("Application submitted", { description: `You applied for ${jobTitle}. Track it from your home.` });
      setStep("done");
      await refresh();
      await onApplied?.();
    } catch (e) {
      const msg = errorMessage(e, "Something went wrong");
      if (/complete your profile/i.test(msg)) {
        // Server-side profile gate (race safety): route the applicant to the
        // profile builder — the fast-track dialog no longer exists.
        toast.error("Complete your profile to apply", { description: msg });
        navigate("profile");
        onClose();
      } else if (/required supporting documents/i.test(msg)) {
        // Server-side documentary gate (race safety): route the applicant to
        // the Supporting Documents section of the profile builder.
        toast.error("Upload the required documents first", { description: msg });
        navigate("profile");
        onClose();
      } else if (/Minimum Qualification Requirements/i.test(msg)) {
        const details = (e as unknown as { details?: { mqrResults?: MqrResults } }).details;
        if (details?.mqrResults) setMqr(details.mqrResults);
        setStep("mqr-fail");
      } else {
        toast.error(msg);
      }
    } finally {
      setBusy(false);
    }
  }, [job.id, jobTitle, refresh, onApplied, onClose]);

  const dl = deadlineState(job.deadlineDate);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg dlg-card-plain p-0 overflow-hidden max-h-[90dvh] overflow-y-auto scroll-thin" ariaLabel={jobTitle}>
        {/* Confirm step */}
        {step === "confirm" && (
          <div className="p-6">
            <DialogHeader className="text-left space-y-2">
              <div className="dlg-pill w-fit rounded-full bg-fog px-3 py-1 text-xs font-medium text-stone">Application</div>
              <DialogTitle className="font-display text-2xl text-ink">{jobTitle}</DialogTitle>
              <DialogDescription className="text-sm text-body-gray">
                {place} · {job.positionType ? humanize(job.positionType) : "-"}{job.numberOfVacancy != null ? ` · ${job.numberOfVacancy} vacanc${job.numberOfVacancy === 1 ? "y" : "ies"}` : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-cloud/60 p-3">
                <p className="text-xs text-stone">Item No.</p>
                <p className="text-ink">{job.position?.itemNumber || "-"}</p>
              </div>
              <div className="rounded-lg bg-cloud/60 p-3">
                <p className="text-xs text-stone">Deadline</p>
                <p className={`text-ink ${dl.overdue ? "text-[var(--bad)]" : ""}`}>{dl.label}</p>
              </div>
            </div>
            <p className="mt-4 text-sm text-body-gray">
              Your profile will be submitted for evaluation against the minimum qualification requirements. HR verifies all credentials at the next stage.
            </p>
            {/* Documentary requirements checklist (user request 2026-11):
                live status per required document; submission is blocked
                while anything is missing — even with every qualification met. */}
            <DocumentaryChecklist docs={docs} />
            {docsIncomplete && (
              <Alert variant="destructive" className="mt-4">
                <AlertIcon>
                  <FileWarning />
                </AlertIcon>
                <AlertContent>
                  <AlertTitle>Required documents incomplete</AlertTitle>
                  <AlertDescription>
                    Still required: {documentaryMissingLabels(missingDocs)}. Your application cannot be submitted yet.
                  </AlertDescription>
                </AlertContent>
              </Alert>
            )}
            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              {docsIncomplete ? (
                <button
                  onClick={() => { navigate("profile"); onClose(); }}
                  className="dlg-cta flex-1 px-6 py-2.5 text-sm min-h-[44px]"
                >
                  Upload Documents
                </button>
              ) : (
                <button onClick={submitApplication} disabled={busy} className="dlg-cta flex-1 px-6 py-2.5 text-sm min-h-[44px] disabled:opacity-50">
                  {busy ? "Submitting…" : "Submit Application"}
                </button>
              )}
              <button onClick={onClose} className="dlg-ghost flex-1 px-6 py-2.5 text-sm min-h-[44px]">Cancel</button>
            </div>
          </div>
        )}

        {/* MQR failure */}
        {step === "mqr-fail" && mqr && (
          <div className="p-6">
            <DialogHeader className="text-left space-y-1">
              <DialogTitle className="font-display text-2xl text-ink">Minimum Qualifications</DialogTitle>
              <DialogDescription className="text-sm text-body-gray">Automated evaluation for {jobTitle}</DialogDescription>
            </DialogHeader>
            <div className="mt-4">
              <MqrFailure mqr={mqr} onGoProfile={() => { navigate("profile"); onClose(); }} />
            </div>
          </div>
        )}

        {/* Done */}
        {step === "done" && (
          <div className="p-6 text-center">
            {/* Success disc — the Check glyph carries the state (no text ✓). */}
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Check className="h-7 w-7" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-2xl font-medium leading-[1.1] text-ink">Application submitted</h3>
            <p className="mt-2 text-sm text-body-gray">
              We received your application for {jobTitle}. You will receive an SMS confirmation shortly.
            </p>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button onClick={() => { navigate("home"); onClose(); }} className="dlg-cta flex-1 px-6 py-2.5 text-sm min-h-[44px]">
                View My Applications
              </button>
              <button onClick={() => { navigate("profile"); onClose(); }} className="dlg-ghost flex-1 px-6 py-2.5 text-sm min-h-[44px]">
                Review Profile
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
