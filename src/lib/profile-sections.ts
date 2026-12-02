// ============================================================================
// RMIS — Profile-section content law (review fix 2026-11-28).
// The SINGLE source for the 7-section completeness field lists and the
// content predicates both completeness engines speak:
//   · lib/profile-completeness.ts — the SERVER apply gate (DB rows, PUT
//     profile / /profile/complete / /jobs/apply enforcement)
//   · lib/profile-completion.ts   — the CLIENT stepper math (wire rows,
//     Profile page steppers + Home completion ring)
// Before this module, each engine hand-restated the same per-section field
// lists and near-identical hasText/hasValue predicates — a Duplicated Code
// clump that had already drifted once (hourDecimal was missing from the
// client training list until the 2026-11-23 state-registry pass caught it).
// A field added to a section's content test now lands here, once.
//
// NOTE: the two engines keep their own I/O (server queries Prisma, client
// reads the wire) — only the MATH is shared. Row shapes differ (Prisma Date
// vs wire string dates), so the value predicate accepts `unknown` and the
// row access goes through the field bag, which is exactly the contract.
// ============================================================================

/** Per-section content fields — a row counts only when at least ONE of
 *  these carries actual content (blank rows never satisfy the gate,
 *  audit 2026-10-22). Keep in lockstep with the profile builder's sections. */
export const PROFILE_SECTION_FIELDS = {
  education: [
    "schoolName", "course", "degree", "specifyOthers",
    "yearFrom", "yearTo", "yearGraduated", "unitsEarned", "awards",
  ],
  work: ["positionTitle", "employerName", "dateFrom", "dateTo"],
  training: ["title", "typeOfTraining", "specifyTraining", "numberHours", "hourDecimal", "dateFrom", "dateTo"],
  eligibility: ["title", "rating", "examDate", "examPlace", "licenseNumber"],
  awards: ["recognitionType", "scope", "details", "category", "provider", "dateGranted"],
} as const;

/** Non-empty text (the education/eligibility/awards test — identity-grade
 *  fields must be human-entered strings, never bare numbers). */
export function hasProfileText(v: unknown): boolean {
  return typeof v === "string" && v.trim() !== "";
}

/** Any real value: non-empty text, a finite number, a checked boolean, or a
 *  real date (the work/training test — Prisma hands Dates, the wire hands
 *  strings; both are "content" to the stepper and the gate). */
export function hasProfileValue(v: unknown): boolean {
  return (
    hasProfileText(v) ||
    (typeof v === "number" && !Number.isNaN(v)) ||
    v === true ||
    (v instanceof Date && !Number.isNaN(v.getTime()))
  );
}

/** True when at least one of `fields` carries content on `row` — the one
 *  blank-row guard both engines run per section. */
export function someFieldHas(
  row: object,
  fields: readonly string[],
  test: (v: unknown) => boolean,
): boolean {
  return fields.some((f) => test((row as Record<string, unknown>)[f]));
}
