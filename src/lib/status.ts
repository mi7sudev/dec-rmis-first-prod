// ============================================================================
// RMIS — THE application-status vocabulary module (spec §4, single source of
// truth). Normalizes mixed stored spellings; defines pipeline stages, settable
// and queryable whitelists.
// ============================================================================

export type Tone = "neutral" | "primary" | "success" | "warning" | "danger" | "info";

export const PIPELINE_STAGES = ["Applied", "Under Review", "Shortlisted", "Rejected"] as const;
export type StageKey = (typeof PIPELINE_STAGES)[number];

/** Every status this system has ever stored (both stored spellings). */
const STATUS_MAP: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  APPLIED: { label: "Applied", tone: "info" },
  PENDING: { label: "Pending", tone: "warning" },
  UNDER_REVIEW: { label: "Under Review", tone: "primary" },
  FOR_EVALUATION: { label: "Under Review", tone: "primary" },
  SCREENING: { label: "Under Review", tone: "primary" },
  EVALUATION: { label: "Under Review", tone: "primary" },
  FINAL_REVIEW: { label: "Under Review", tone: "primary" },
  EVALUATED: { label: "Under Review", tone: "primary" },
  INTERVIEW: { label: "Interview", tone: "primary" },
  SHORTLISTED: { label: "Shortlisted", tone: "success" },
  SELECTED: { label: "Selected", tone: "success" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  DECLINED: { label: "Declined", tone: "danger" },
  WITHDRAWN: { label: "Withdrawn", tone: "neutral" },
  NEEDS_CORRECTION: { label: "Needs Correction", tone: "warning" },
  // 2026-11-27a honest-vocabulary pass: the contact-only entries (OPEN /
  // CLOSED) were REMOVED. ContactRequest.status renders its own labels
  // (contact-requests.tsx) and never routes through this map — while their
  // presence here admitted a garbage "OPEN" Application.status past the
  // fail-closed guard (isKnownApplicationStatus) as a cancellable Applied.
  // This map now says exactly what an Application can store.
  Applied: { label: "Applied", tone: "info" },
  "Under Review": { label: "Under Review", tone: "primary" },
  Shortlisted: { label: "Shortlisted", tone: "success" },
  Rejected: { label: "Rejected", tone: "danger" },
};

export function getStatusMeta(status: string | null | undefined): { label: string; tone: Tone } {
  if (!status) return { label: "Pending", tone: "warning" };
  const hit = STATUS_MAP[status] || STATUS_MAP[status.toUpperCase().replace(/\s+/g, "_")];
  if (hit) return hit;
  return { label: status, tone: "neutral" };
}

/** Canonical pipeline grouping of ANY stored status spelling (spec §4.2). */
export function stageForStatus(status: string | null | undefined): StageKey {
  if (!status) return "Applied";
  const key = status.toUpperCase().replace(/\s+/g, "_");
  if (["APPLIED", "PENDING", "DRAFT", ""].includes(key) || status === "Applied") return "Applied";
  if (["UNDER_REVIEW", "FOR_EVALUATION", "SCREENING", "EVALUATION", "FINAL_REVIEW", "EVALUATED"].includes(key))
    return "Under Review";
  if (["SHORTLISTED", "INTERVIEW", "SELECTED", "APPROVED"].includes(key)) return "Shortlisted";
  if (["REJECTED", "DECLINED", "WITHDRAWN"].includes(key)) return "Rejected";
  return "Applied";
}

export function isRejectedStatus(status: string | null | undefined): boolean {
  const key = (status || "").toUpperCase().replace(/\s+/g, "_");
  return ["REJECTED", "DECLINED"].includes(key);
}

/** Canonical status spelling for comparisons ("Under Review" → "UNDER_REVIEW")
 *  — one shared normalizer (was hand-rolled in the queue and detail routes). */
export function normStatus(s: string): string {
  return (s || "").toUpperCase().replace(/\s+/g, "_");
}

// ── PATCH transition law (system audit 2026-10-22) ──────────────────────────
// Decisions are IRREVERSIBLE (a rejected/withdrawn application can never be
// resurrected — re-application is the sanctioned path, MOM 2026-10-13), and a
// write that does not actually change the canonical stage is an IDEMPOTENT
// no-op (no audit, no notifications — re-deciding the same status used to
// re-send emails). Callers combine this with a conditional update
// (updateMany where status = from) for optimistic concurrency.

// ── The decision machine as DATA (spec §4.4 / audit 2026-10-22) ─────────────
// The ONE inspectable transition table for the application pipeline. Both the
// server law (decideStatusTransition) and every UI gate (review workspace's
// decision rail, kanban drag targets) must stay a SUBSET of this table — an
// agent (or reviewer) can read the whole machine from these four rows.
//   Applied      → entry stage; the applicant may cancel (DELETE) while here.
//   Under Review → evaluation in progress.
//   Shortlisted  → decision made; revisable (flip / return-to-review).
//   Rejected     → TERMINAL — irreversible by design (MOM 2026-10-13):
//                  re-application is the sanctioned path, so no PATCH may
//                  move a rejected application anywhere.
// The legacy spellings (FOR_EVALUATION, DECLINED, …) never appear here —
// stageForStatus() normalizes them into these four rows first.
export const STAGE_TRANSITIONS: Record<StageKey, readonly StageKey[]> = {
  "Applied": ["Under Review", "Shortlisted", "Rejected"],
  "Under Review": ["Applied", "Shortlisted", "Rejected"],
  "Shortlisted": ["Applied", "Rejected"],
  "Rejected": [],
};

/** Batch-decision destinations — the stages reachable from the ENTRY stage
 *  under the transition law (Applied's outgoing edges). The evaluator queue's
 *  selection bar and the bulk-status route's zod enum both derive from THIS
 *  (review fix 2026-11-28: both used to hand-restate the same three literals
 *  as a data clump that could silently drift from the law table).
 *  The cast encodes the invariant: Applied's outgoing edges are exactly the
 *  non-entry stages, by construction of the table above. */
export const DECISION_TARGET_STAGES = STAGE_TRANSITIONS["Applied"] as readonly Exclude<
  StageKey,
  (typeof PIPELINE_STAGES)[0]
>[];

export type TransitionDecision =
  | { kind: "ok" }
  | { kind: "no-op" }
  | { kind: "forbidden"; error: string };

export function decideStatusTransition(from: string, to: string): TransitionDecision {
  const fromStage = stageForStatus(from);
  const toStage = stageForStatus(to);
  // Spelling variants of the same stage ("APPLIED" vs "Applied") and re-
  // deciding the same canonical stage are IDEMPOTENT no-ops (no update, no
  // audit, no notifications — re-deciding used to re-send emails).
  if (fromStage === toStage) return { kind: "no-op" };
  if (!STAGE_TRANSITIONS[fromStage].includes(toStage)) {
    return {
      kind: "forbidden",
      error:
        "This application already has a final decision. Decisions are irreversible — the applicant may re-apply while the posting is open.",
    };
  }
  return { kind: "ok" };
}

/** API-writable statuses (zod-validated) — both spellings. */
export const SETTABLE_STATUSES = [
  "Applied",
  "APPLIED",
  "Under Review",
  "UNDER_REVIEW",
  "Shortlisted",
  "SHORTLISTED",
  "Rejected",
  "REJECTED",
];

/** Queue-filterable statuses (both spellings); absent/invalid = ALL. */
export const QUERYABLE_STATUSES = [
  ...SETTABLE_STATUSES,
  "PENDING",
  "FOR_EVALUATION",
  "SCREENING",
  "EVALUATION",
  "EVALUATED",
  "FINAL_REVIEW",
  "INTERVIEW",
  "SELECTED",
  "APPROVED",
  "DECLINED",
  "NEEDS_CORRECTION",
];

/** Applicant-facing journey labels (spec §7.3) — ONE map so every surface
 *  (journey stepper, mini pipelines, history drawer) spells the stages alike. */
export const APPLICANT_STAGE_LABELS: Record<StageKey, string> = {
  "Applied": "Submitted",
  "Under Review": "In Review",
  "Shortlisted": "Shortlisted",
  "Rejected": "Not Shortlisted",
};

/** Applicant-facing journey label for a stored status (any spelling). */
export function currentStageLabel(status: string | null | undefined): string {
  return APPLICANT_STAGE_LABELS[stageForStatus(status)];
}

// ── MOM 2026-10-13 — re-application support ──────────────────────────────────
// A previously rejected (or withdrawn) applicant may apply AGAIN to the same
// job listing (repost/republication). An application is "active" — and thus
// blocks a duplicate — only while it still sits in a live pipeline stage.

/** Terminal statuses that free the applicant to re-apply to the same posting. */
const TERMINAL_APPLICATION_STATUSES = new Set(["REJECTED", "DECLINED", "WITHDRAWN"]);

export function isTerminalApplicationStatus(status: string | null | undefined): boolean {
  return TERMINAL_APPLICATION_STATUSES.has((status || "").toUpperCase().replace(/\s+/g, "_"));
}

/** True while the application still occupies the pipeline (blocks duplicates). */
export function isActiveApplicationStatus(status: string | null | undefined): boolean {
  return !isTerminalApplicationStatus(status);
}

// ── State-registry support (state-machines pass 2026-11-23) ─────────────────
// Fail-CLOSED knowledge test for stored statuses. Every spelling this system
// has ever persisted is known; anything else (a typo hand-edited into the db,
// a future status written by an older build) is NOT silently reinterpreted as
// "Applied" by guards — display keeps the lenient stageForStatus fallback, but
// state-changing guards must refuse what they do not recognize.
const KNOWN_STATUS_KEYS: ReadonlySet<string> = new Set(Object.keys(STATUS_MAP));

export function isKnownApplicationStatus(status: string | null | undefined): boolean {
  if (!status) return false;
  return KNOWN_STATUS_KEYS.has(status) || KNOWN_STATUS_KEYS.has(normStatus(status));
}
