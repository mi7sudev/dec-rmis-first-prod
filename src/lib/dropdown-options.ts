// ============================================================================
// RMIS — Staff-extensible dropdown vocabulary (server-side).
// The Job form's type-or-pick fields (Position type, Division, Education,
// Eligibility) start from the CSC/agency registries in lib/constants.ts; this
// module stores every choice staff ADD through the dropdown's "Add" input so
// the vocabularies grow at runtime — no code change needed (scalability
// request 2026-10). Rows live in the DropdownOption table keyed by fieldKey;
// canonical dedup (casefold + collapsed whitespace) keeps near-duplicates
// ("permanent" vs "Permanent ") from mounting as two choices.
// Client-safe constants (FIELD keys + canonical()) live here so both the API
// route and views import the exact same vocabulary contract.
// ============================================================================

/** The form fields whose dropdowns are staff-extensible. */
export const DROPDOWN_FIELDS = [
  "positionType",
  "division",
  "cscEducation",
  "cscEligibility",
] as const;

export type DropdownField = (typeof DROPDOWN_FIELDS)[number];

export function isDropdownField(key: string): key is DropdownField {
  return (DROPDOWN_FIELDS as readonly string[]).includes(key);
}

/** Canonical comparison key: casefold + collapsed inner whitespace. */
export function canonicalOptionValue(value: string): string {
  return value.replace(/\s+/g, " ").trim().toUpperCase();
}

export type DropdownOptionWire = {
  value: string;
  label: string;
  hint?: string;
  added?: boolean;
};

/** One grouped vocabulary snapshot — what GET /api/options returns. */
export type DropdownVocabulary = Record<DropdownField, DropdownOptionWire[]>;

export const MAX_OPTION_VALUE = 120;
