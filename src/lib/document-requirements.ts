// ============================================================================
// RMIS — Documentary requirements (user request 2026-11): the system-wide
// checklist of supporting documents an applicant MUST have on file before an
// application can proceed — enforced at the apply gate (server route + client
// flow) regardless of whether the applicant meets the position's minimum
// qualification requirements (MQR). Keys map onto the Document.category
// vocabulary (lib/validation DOCUMENT_CATEGORIES) so the checklist is met by
// categorizing uploads, not by filename guessing. No schema change: category
// is a plain string column; APPLICATION_LETTER joins the category const.
//
// Single source of truth for:
//   · the Supporting Documents section checklist (profile builder)
//   · the apply dialog's pre-submit checklist
//   · the useApplyFlow pre-gate (route to the profile builder when missing)
//   · the POST /api/jobs/apply server gate (the backstop)
// ============================================================================

export type DocumentaryRequirement = {
  /** Document.category value that satisfies this requirement. */
  key: string;
  /** Readable checklist label (also surfaces in the apply-gate error copy). */
  label: string;
  /** One-line guidance on what to upload. */
  hint: string;
};

export const DOCUMENTARY_REQUIREMENTS: readonly DocumentaryRequirement[] = [
  {
    key: "PDS",
    label: "Personal Data Sheet (PDS)",
    hint: "CSC Form 212, revised 2025 (.xlsx or PDF)",
  },
  {
    key: "APPLICATION_LETTER",
    label: "Application Letter",
    hint: "Addressed to the MIRDC Director (PDF or Word)",
  },
  {
    key: "EDUCATION",
    label: "Transcript of Records / Diploma",
    hint: "Official TOR and/or diploma from your degree",
  },
  {
    key: "ELIGIBILITY",
    label: "Certificate of Eligibility / Board Rating",
    hint: "Civil Service eligibility or PRC board rating",
  },
  {
    key: "WORK_EXPERIENCE",
    label: "Certificate of Employment / Service Record",
    hint: "From your current or previous employer(s)",
  },
  {
    key: "PERFORMANCE_EVALUATION",
    label: "Latest Performance Rating",
    hint: "Most recent performance evaluation from your employer",
  },
] as const;

/** Requirements with NO document of their category on file. */
export function missingDocumentaryRequirements(
  docs: ReadonlyArray<{ category: string }>,
): DocumentaryRequirement[] {
  const onFile = new Set(docs.map((d) => d.category));
  return DOCUMENTARY_REQUIREMENTS.filter((r) => !onFile.has(r.key));
}

/** Human list for toasts / server error copy: "X, Y and Z". */
export function documentaryMissingLabels(missing: readonly DocumentaryRequirement[]): string {
  const labels = missing.map((m) => m.label);
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}
