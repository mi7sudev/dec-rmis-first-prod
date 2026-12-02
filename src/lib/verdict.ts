// ============================================================================
// RMIS — MQR report verdict vocabulary (machine pass 2026-11-19).
// ONE table for the five verdicts the requirements engine emits
// (lib/requirements.ts L49): stored enum → chip label → meaning caption →
// status variant. Every surface that speaks verdicts derives from here —
// VerdictPill (ui/shell), the dossier panel caption (review-workspace) —
// so a chip label, its color and its caption can never disagree again.
//
// NOTE: variantForVerdict (status-ui) still exists for legacy free-string
// verdicts; the five canonical keys now carry their variant inline, which
// retires the fragile decode chain verdict → English chip → substring
// match → variant (renaming a chip used to be able to change its color).
//
// Deliberate render preservation: NEEDS_REVIEW keeps the neutral variant the
// old substring matcher assigned it ("Verify" matched neither qualified nor
// partial). A future pass may want warn for it — that is a one-line change
// HERE, which is exactly the point of the table.
// ============================================================================

import type { StatusVariant } from "@/lib/status-ui";

export const REPORT_VERDICTS = [
  "ALL_MET",
  "PARTIAL",
  "NONE_MET",
  "NEEDS_REVIEW",
  "NO_REQUIREMENTS",
] as const;

export type ReportVerdict = (typeof REPORT_VERDICTS)[number];

export type VerdictMeta = {
  /** Compact chip label (AnimatedBadge / StatusPill). */
  chip: string;
  /** Meaning caption under the dossier panel title. */
  meaning: string;
  /** Functional status variant (status-ui grammar). */
  variant: StatusVariant;
};

export const VERDICT_META: Record<ReportVerdict, VerdictMeta> = {
  ALL_MET: {
    chip: "Qualified",
    meaning: "Meets the minimum requirements",
    variant: "ok",
  },
  PARTIAL: {
    chip: "Partial",
    meaning: "Partially meets the minimum requirements",
    variant: "warn",
  },
  NONE_MET: {
    chip: "Not Shortlisted",
    meaning: "Does not meet the minimum requirements",
    variant: "bad",
  },
  NEEDS_REVIEW: {
    chip: "Verify",
    meaning: "Needs manual verification",
    variant: "neutral",
  },
  NO_REQUIREMENTS: {
    chip: "No reqs",
    meaning: "No published requirements",
    variant: "neutral",
  },
};

/** Meta for a KNOWN verdict key; null for anything else (the wire may carry
 *  a legacy spelling — callers decide the fallback, same as before). */
export function verdictMetaOf(verdict: string | null | undefined): VerdictMeta | null {
  if (!verdict) return null;
  return (VERDICT_META as Record<string, VerdictMeta>)[verdict] ?? null;
}
