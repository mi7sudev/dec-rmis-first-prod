import type { DocumentWire } from "@/lib/router";
import type { ApplicantProfile } from "@/components/views/profile/section-types";
// The section field lists + content predicates are the SHARED law
// (lib/profile-sections.ts — server twin lib/profile-completeness.ts speaks
// the same lists; they can never drift again).
import {
  PROFILE_SECTION_FIELDS,
  hasProfileText,
  hasProfileValue,
  someFieldHas,
} from "@/lib/profile-sections";

/**
 * §7.4 profile completeness — the SINGLE source for the 7-section math
 * (personal/education/work/training/eligibility/awards/documents). Consumed
 * by the Profile page (step steppers + Mark Complete gate) and the Home
 * mini-profile completion ring, so the two surfaces can never drift.
 */
export function computeProfileCompletion(
  profile: ApplicantProfile | null | undefined,
  docs: DocumentWire[]
) {
  // MOM 2026-10-13 — Email + Mobile Number always required, and at least one
  // Character Reference: the Personal Information section is only "done" with
  // all of them (the Education gate on the Profile page mirrors this).
  const namedRefs = (profile?.characterReferences ?? []).filter((r) =>
    typeof r?.name === "string" && r.name.trim() !== ""
  ).length;
  const personalDone =
    !!profile &&
    hasProfileText(profile.firstName) &&
    hasProfileText(profile.lastName) &&
    hasProfileText(profile.emailAddress) &&
    hasProfileText(profile.mobileNumber) &&
    namedRefs > 0;
  // Blank rows must never satisfy the gate (audit 2026-10-22, mirrored from
  // the server engine lib/profile-completeness.ts): a row counts only when
  // it carries actual content. The field lists below are the CLIENT-side
  // mirror of the server's per-section selects — keep them in sync. (The
  // section POST endpoints already refuse to create blank rows, so in
  // practice the raw count equals the filtered count; the filter is
  // defense-in-depth so a stray hollow row can never light a green check
  // that the server would then reject.)
  const educations = (profile?.educations ?? []).filter((e) =>
    someFieldHas(e, PROFILE_SECTION_FIELDS.education, hasProfileText)
  ).length;
  const workExperiences = (profile?.workExperiences ?? []).filter((w) =>
    someFieldHas(w, PROFILE_SECTION_FIELDS.work, hasProfileValue)
  ).length;
  const trainings = (profile?.trainings ?? []).filter((t) =>
    // hourDecimal is part of the SERVER twin's content test — both engines
    // now read the ONE shared list (lib/profile-sections.ts), so a training
    // row carrying only hourDecimal can never disagree across the surfaces.
    someFieldHas(t, PROFILE_SECTION_FIELDS.training, hasProfileValue)
  ).length;
  const eligibilities = (profile?.eligibilities ?? []).filter((e) =>
    someFieldHas(e, PROFILE_SECTION_FIELDS.eligibility, hasProfileText)
  ).length;
  const awards = (profile?.awards ?? []).filter((a) =>
    someFieldHas(a, PROFILE_SECTION_FIELDS.awards, hasProfileText)
  ).length;
  const documentsDone = docs.length > 0;
  const sectionDone = [
    personalDone,
    educations > 0,
    workExperiences > 0,
    trainings > 0,
    eligibilities > 0,
    awards > 0,
    documentsDone,
  ];
  const completedCount = sectionDone.filter(Boolean).length;
  const isComplete = profile?.isProfileComplete === true;
  // MOM 2026-10-30 (user) — the Mark gate must match the stepper exactly:
  // EVERY section's green check is required before "Mark Profile as
  // Complete" surfaces (mobile ready-banner + desktop header CTA). The old
  // gate (personal + education + work only) let the "All set — your profile
  // is ready" banner render right above red stepper circles whenever a PDS
  // import left Trainings / Eligibility / Awards empty. The completion
  // nudge already keys off the same every-section flag, so the tour and
  // the gate can never disagree.
  const allSectionsDone = sectionDone.every(Boolean);
  const canMarkComplete = allSectionsDone && !isComplete;
  const pct = Math.round((completedCount / 7) * 100);
  return { sectionDone, completedCount, isComplete, canMarkComplete, pct };
}
