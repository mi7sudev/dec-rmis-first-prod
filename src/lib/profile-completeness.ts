// ============================================================================
// RMIS — Profile completeness (spec §8.3 + MOM 2026-10-13 + MOM 2026-10-30).
// The government apply gate: all-or-nothing, and since MOM 2026-10-30 it
// mirrors the profile builder's 7-section stepper EXACTLY (the same math as
// lib/profile-completion's computeProfileCompletion): Personal Information,
// Education, Work Experience, Training, Eligibility, Awards, Documents.
// The old 3-requirement gate let isProfileComplete stamp true while
// Trainings / Eligibility / Awards / Documents were still red on the
// stepper — a profile could read "complete" without being filled 1-7
// (user QA 2026-11-19). Enforced at PUT profile, /profile/complete, and
// re-validated at /jobs/apply, so no path can mark or apply short of the
// full 7 sections. The error wording is a CLIENT CONTRACT: it must start
// with "Please complete your profile" — the jobs client routes messages
// matching /complete your profile/i to the profile builder.
// ============================================================================

import { db } from "@/lib/db";
import { safeJsonParse } from "@/lib/snapshot";
import {
  PROFILE_SECTION_FIELDS,
  hasProfileText,
  hasProfileValue,
  someFieldHas,
} from "@/lib/profile-sections";

export type CompletionRequirement = {
  id:
    | "personal"
    | "education"
    | "work"
    | "training"
    | "eligibility"
    | "awards"
    | "documents";
  label: string;
  met: boolean;
};
export type ProfileCompletion = { complete: boolean; requirements: CompletionRequirement[]; missingLabels: string[] };

export async function validateProfileCompletion(applicantId: number): Promise<ProfileCompletion> {
  const applicant = await db.applicant.findUnique({
    where: { id: applicantId },
    select: { firstName: true, lastName: true, emailAddress: true, mobileNumber: true, characterReference: true },
  });
  if (!applicant) throw new Error("Applicant not found");

  // Blank rows must never satisfy the gate (audit 2026-10-22): a row counts
  // only when it carries actual content, not merely because it exists.
  // Filtered in JS — the per-applicant tables are tiny and Prisma's
  // "any field non-empty" is awkward to express in one count query.
  const [eduRows, workRows, trainingRows, eligibilityRows, awardRows, docCount] = await Promise.all([
    db.education
      .findMany({
        where: { applicantId },
        select: {
          schoolName: true, course: true, degree: true, specifyOthers: true,
          yearFrom: true, yearTo: true, yearGraduated: true, unitsEarned: true, awards: true,
        },
      })
      .catch(() => [] as { [k: string]: string | null }[]),
    db.workExperience
      .findMany({
        where: { applicantId },
        select: { positionTitle: true, employerName: true, dateFrom: true, dateTo: true },
      })
      .catch(() => [] as { [k: string]: string | Date | null }[]),
    db.training
      .findMany({
        where: { applicantId },
        select: { title: true, typeOfTraining: true, specifyTraining: true, numberHours: true, hourDecimal: true, dateFrom: true, dateTo: true },
      })
      .catch(() => [] as { [k: string]: string | number | Date | null }[]),
    db.eligibility
      .findMany({
        where: { applicantId },
        select: { title: true, rating: true, examDate: true, examPlace: true, licenseNumber: true },
      })
      .catch(() => [] as { [k: string]: string | null }[]),
    db.award
      .findMany({
        where: { applicantId },
        select: { recognitionType: true, scope: true, details: true, category: true, provider: true, dateGranted: true },
      })
      .catch(() => [] as { [k: string]: string | null }[]),
    // Mirrors the client's documentsDone (docs.length > 0 over the full
    // /api/applicant/documents list — no category filter, same set).
    db.document.count({ where: { applicantId } }).catch(() => 0),
  ]);

  const educations = eduRows.filter((e) =>
    someFieldHas(e, PROFILE_SECTION_FIELDS.education, hasProfileText)
  ).length;
  const workExperiences = workRows.filter((w) =>
    someFieldHas(w, PROFILE_SECTION_FIELDS.work, hasProfileValue)
  ).length;
  const trainings = trainingRows.filter((t) =>
    someFieldHas(t, PROFILE_SECTION_FIELDS.training, hasProfileValue)
  ).length;
  const eligibilities = eligibilityRows.filter((e) =>
    someFieldHas(e, PROFILE_SECTION_FIELDS.eligibility, hasProfileText)
  ).length;
  const awards = awardRows.filter((a) =>
    someFieldHas(a, PROFILE_SECTION_FIELDS.awards, hasProfileText)
  ).length;

  // MOM 2026-10-13 — Email Address and Phone Number are ALWAYS required, and
  // the Character Reference section must be filled: at least one named
  // reference (the same rule the profile form's save gate enforces).
  const refs = safeJsonParse<{ name?: string | null }[]>(applicant.characterReference, []);
  const namedRefs = refs.filter((r) => String(r?.name ?? "").trim() !== "").length;

  const personalMet = Boolean(
    String(applicant.firstName ?? "").trim() &&
      String(applicant.lastName ?? "").trim() &&
      String(applicant.emailAddress ?? "").trim() &&
      String(applicant.mobileNumber ?? "").trim() &&
      namedRefs > 0
  );

  const requirements: CompletionRequirement[] = [
    {
      id: "personal",
      label: "Personal information (first name, last name, email, mobile number, character reference)",
      met: personalMet,
    },
    { id: "education", label: "At least one education entry", met: educations > 0 },
    { id: "work", label: "At least one work experience entry", met: workExperiences > 0 },
    { id: "training", label: "At least one training entry", met: trainings > 0 },
    { id: "eligibility", label: "At least one eligibility entry", met: eligibilities > 0 },
    { id: "awards", label: "At least one award or accomplishment entry", met: awards > 0 },
    { id: "documents", label: "At least one document uploaded", met: docCount > 0 },
  ];

  return {
    complete: requirements.every((r) => r.met),
    requirements,
    missingLabels: requirements.filter((r) => !r.met).map((r) => r.label),
  };
}

export function completionErrorMessage(completion: ProfileCompletion): string {
  return `Please complete your profile before applying. Still required: ${completion.missingLabels.join("; ")}.`;
}
