// ============================================================================
// RMIS — Shared Zod validation (spec §12.3). Shared by API routes and forms.
// Dates accept YYYY-MM-DD or full ISO (production dates are TEXT).
// ============================================================================

import { z } from "zod";
import { SETTABLE_STATUSES } from "@/lib/status";
import { NOTICE_TYPES } from "@/lib/notice-types";
import { DIVISION_CODES } from "@/lib/constants";

/** Accepts "YYYY-MM-DD" or any parseable datetime string. */
export const dateString = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}/.test(v) || !Number.isNaN(Date.parse(v)), {
    message: "Invalid date",
  })
  .transform((v) => (v === "" ? undefined : v))
  .optional()
  .nullable();

const optStr = (max: number) => z.string().trim().max(max).optional().nullable();

// ── Auth ────────────────────────────────────────────────────────────────────
export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Email or username is required"),
  password: z.string().min(1, "Password is required"),
  // Turnstile token (public applicant door only; ignored on the staff gate).
  captchaToken: z.string().max(4096).optional().nullable(),
});

export const registerSchema = z.object({
  email: z.string().trim().email("Invalid email address"),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
  captchaToken: z.string().max(4096).optional().nullable(),
});

// Task 35 — Account Settings › Change password (any signed-in role; the
// CURRENT password is re-verified server-side, matching the login bcrypt).
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(6, "Password must be at least 6 characters").max(128),
});

// ── Password/identity separation (hardening) ────────────────────────────────
// The guessability law: a password must not BE or EMBED the account's
// username or email address — and must not be a chunk of them either.
// Employees reusing their employee id as both username and password is the
// exact compromise this closes; the rule is case-insensitive and shared by
// EVERY password-setting surface (register, change, reset, admin create /
// admin reset) so the words and the bar are identical everywhere. Server
// routes are the authority; forms run the same function as a convenience.
// NOTE: containment is gated by length (≥4 chars) so a 2–3 char username
// like "jr" cannot veto every password containing those letters.
export function passwordIdentityViolation(
  password: string,
  identity: { username?: string | null; email?: string | null }
): string | null {
  const pw = password.toLowerCase();
  if (!pw) return null;
  const ids: Array<{ value: string; label: string }> = [];
  const username = identity.username?.trim().toLowerCase();
  const email = identity.email?.trim().toLowerCase();
  if (username) ids.push({ value: username, label: "your username" });
  if (email) {
    ids.push({ value: email, label: "your email address" });
    const local = email.split("@")[0] || "";
    // Registration derives the username from this local part, so skip the
    // duplicate when they are the same string — the message stays truthful.
    if (local && local !== username) {
      ids.push({ value: local, label: "the first part of your email address" });
    }
  }
  for (const { value, label } of ids) {
    if (!value) continue;
    if (pw === value) return `Password must not be ${label}.`;
    if (value.length >= 4 && pw.includes(value)) return `Password must not contain ${label}.`;
  }
  // Reverse direction: the password is embedded IN the identifier (employee
  // id "2018-00421" as username, "2018" or "00421" as password).
  if (pw.length >= 4) {
    for (const { value, label } of ids) {
      if (value.length >= 4 && value.includes(pw)) return `Password must not be part of ${label}.`;
    }
  }
  return null;
}

// ── Profile sections (spec §12.3) ───────────────────────────────────────────
export const educationSchema = z.object({
  educationLevel: optStr(50),
  degree: optStr(120),
  course: optStr(200),
  specifyOthers: optStr(200),
  schoolName: optStr(200),
  ongoing: z.boolean().optional(),
  isHighestEducation: z.boolean().optional(),
  yearFrom: optStr(20),
  yearTo: optStr(20),
  highestLevel: optStr(50),
  unitsEarned: optStr(50),
  yearGraduated: optStr(20),
  awards: optStr(500),
  hrRemarks: optStr(500),
});

export const workExperienceSchema = z.object({
  positionTitle: optStr(200),
  employerName: optStr(200),
  employerAddress: optStr(500),
  isPresentWork: z.boolean().optional(),
  isGovtService: z.boolean().optional(),
  dateFrom: dateString,
  dateTo: dateString,
  statusOfEmployment: optStr(50),
  monthlySalary: z.number().min(0).max(10_000_000).optional().nullable(),
  supervisorName: optStr(120),
  supervisorPosition: optStr(120),
  office: optStr(200),
  reasonForLeaving: optStr(500),
  accomplishment: optStr(2000),
  actualDuties: optStr(2000),
  hrRemarks: optStr(500),
});

export const trainingSchema = z.object({
  title: optStr(200),
  typeOfTraining: optStr(50),
  specifyTraining: optStr(200),
  numberHours: z.number().int().min(0).max(10000).optional().nullable(),
  hourDecimal: z.number().min(0).max(10000).optional().nullable(),
  isPresentWork: z.boolean().optional(),
  isGovtService: z.boolean().optional(),
  dateFrom: dateString,
  dateTo: dateString,
  hrRemarks: optStr(500),
});

export const eligibilitySchema = z.object({
  title: optStr(200),
  eligibilityId: z.number().int().optional().nullable(),
  rating: optStr(20),
  examDate: optStr(40),
  examPlace: optStr(200),
  licenseNumber: optStr(80),
  licenseValidity: optStr(40),
  hrRemarks: optStr(500),
});

export const awardSchema = z.object({
  recognitionType: optStr(30),
  scope: optStr(30),
  details: optStr(500),
  category: optStr(100),
  provider: optStr(200),
  dateGranted: optStr(40),
  points: z.number().int().min(0).max(1000).optional().nullable(),
  hrRemarks: optStr(500),
});

// ── Personal profile PUT (whitelist; spec §6.3) ─────────────────────────────
export const personalProfileSchema = z.object({
  firstName: optStr(80),
  middleName: optStr(80),
  lastName: optStr(80),
  extensionName: optStr(20),
  nickname: optStr(80),
  employeeNumber: optStr(40),
  mobileNumber: optStr(20),
  contactNumber: optStr(30),
  contactNumberSec: optStr(30),
  telephoneNumber: optStr(30),
  emailAddress: optStr(200),
  birthDate: optStr(20),
  birthPlace: optStr(200),
  gender: optStr(20),
  civilStatus: optStr(20),
  citizenship: optStr(80),
  height: optStr(20),
  weight: optStr(20),
  bloodType: optStr(5),
  religion: optStr(80),
  ethnicity: optStr(80),
  isPwd: z.boolean().optional(),
  houseNumber: optStr(50),
  street: optStr(200),
  subdivision: optStr(200),
  barangay: optStr(100),
  city: optStr(100),
  province: optStr(100),
  country: optStr(100),
  zipCode: optStr(10),
  presentAddress: optStr(500),
  permanentHouseNumber: optStr(50),
  permanentStreet: optStr(200),
  permanentSubdivision: optStr(200),
  permanentBarangay: optStr(100),
  permanentCity: optStr(100),
  permanentProvince: optStr(100),
  permanentZipCode: optStr(10),
  pagibig: optStr(40),
  gsis: optStr(40),
  philhealth: optStr(40),
  tin: optStr(40),
  sss: optStr(40),
  govtIssuedId: optStr(80),
  govtIdIssuedNumber: optStr(80),
  govtIdIssuedPlace: optStr(200),
  govtIdDateIssued: optStr(40),
  govtIdValidUntil: optStr(40),
  isGovernment: z.boolean().optional(),
  pendingCases: optStr(500),
  adminCase: z.boolean().optional(),
  adminCaseDetails: optStr(500),
  crimeCharge: z.boolean().optional(),
  crimeDate: optStr(20),
  crimeCaseStatus: optStr(100),
  specifyReferral: optStr(200),
  remarks: optStr(500),
  characterReferences: z
    .array(
      z.object({
        name: optStr(120),
        title: optStr(120),
        company: optStr(200),
        companyAddress: optStr(300),
        email: optStr(120),
        contact: optStr(60),
      })
    )
    .max(5)
    .optional(),
  isProfileComplete: z.boolean().optional(),
});

// ── Jobs ────────────────────────────────────────────────────────────────────
export const jobCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  positionType: optStr(100),
  // QA 2026-02: Plantilla posts are 1:1 with an item number — vacancy count
  // is optional (null). COS / Job Order posts must carry a count (enforced in
  // the route). The Plantilla Item No., Salary Grade and Monthly Salary ride
  // the position write-through.
  numberOfVacancy: z.number().int().min(1).max(99).nullable().optional(),
  itemNumber: optStr(60),
  salaryGrade: optStr(20),
  // Task 10 — the posting's remaining front-page identity fact: Salary Step
  // (SG grade/step pair on the public board). It rides the same Position
  // write-through. (Task 24 — Place of Assignment was RETIRED: the agency
  // doesn't use one.)
  salaryStep: optStr(20),
  salaryAmount: z.number().min(0).max(1_000_000).optional().nullable(),
  briefDescription: optStr(5000),
  briefDescriptionHtml: optStr(20000),
  compensationPackage: optStr(4000),
  compensationHtml: optStr(20000),
  otherQualifications: optStr(4000),
  otherQualificationsHtml: optStr(20000),
  publishDate: dateString,
  deadlineDate: dateString,
  processingDate: dateString,
  division: optStr(100),
  section: optStr(100),
  education: optStr(1000),
  experience: optStr(500),
  training: optStr(500),
  eligibility: optStr(500),
  license: optStr(500),
  // Task 25 — Competency Requirements rich-editor HTML (field keyCompetency; a full page of text is
  // expected, so the cap is generous); sanitized server-side like the other
  // HTML companions.
  keyCompetency: optStr(60000),
  positionId: z.number().int().optional().nullable(),
  // Publication state — "Save as later" creates the posting as PENDING
  // (hidden from the public job board); Create & publish sends PUBLISHED.
  // Absent on create → the route defaults to PUBLISHED. The recruitment
  // table's status dropdown PATCHes this key to flip either way.
  status: z.enum(["PENDING", "PUBLISHED"]).optional(),
});

// ============================================================================
// Job-posting publication lifecycle — the TRANSITION LAW (machine pass
// 2026-11-19). The posting status machine has exactly two states and both
// moves are deliberate staff actions:
//   PENDING   → PUBLISHED   the draft goes onto the board (new applications
//                           unlock at the apply gate);
//   PUBLISHED → PENDING     the posting comes OFF the board without being
//                           deleted (existing applications and their data
//                           are untouched; the apply gate freezes new ones).
// The PATCH route refuses every other move with a 409, so the UI can never
// PATCH a posting into a state the listings filter and the apply gate
// disagree about. A future terminal state (e.g. CLOSED) must be added here
// FIRST — the route enforces this table, nothing else.
// ============================================================================
type JobPublicationStatus = "PENDING" | "PUBLISHED";

export const JOB_STATUS_TRANSITIONS: Record<
  JobPublicationStatus,
  readonly JobPublicationStatus[]
> = {
  PENDING: ["PUBLISHED"],
  PUBLISHED: ["PENDING"],
};

export const positionCreateSchema = z.object({
  itemNumber: optStr(40),
  positionTitle: z.string().trim().min(1).max(200),
  positionType: optStr(100),
  division: optStr(100),
  section: optStr(100),
  salaryGrade: optStr(20),
  salaryStep: optStr(20),
  salaryAmount: z.number().min(0).max(1_000_000).optional().nullable(),
  cscEducation: optStr(1000),
  cscEligibility: optStr(500),
  cscEligibilityGroup: optStr(200),
  cscWorkExperience: optStr(500),
  cscTraining: optStr(500),
  license: optStr(500),
  keyCompetency: optStr(60000),
  preferredQualification: optStr(1000),
});

// ── Status / users / misc ───────────────────────────────────────────────────
export const statusUpdateSchema = z.object({
  status: z.enum(SETTABLE_STATUSES as [string, ...string[]]),
  reason: optStr(500),
});

// Task 62 — role is a Role.key (a system tier or any dynamic role the admin
// has created). SCREAMING_SNAKE by construction (auto-derived at role
// creation); existence is validated against the Role table in the route —
// the schema only enforces the shape. 2026-11-25 fix (user QA: "i cant add
// user to where i want"): a digit-leading name ("4ye0nM3" → key "4YE0NM3")
// is a legal SCREAMING_SNAKE key — baseKeyOf derives it, but the old
// ^[A-Z]… shape rule 400'd every account assignment to such a role.
const roleKeySchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[A-Z0-9][A-Z0-9_]*$/, "Invalid role key");

export const userCreateSchema = z.object({
  email: z.string().trim().email(),
  username: z.string().trim().min(3).max(60),
  password: z.string().min(6).max(128),
  role: roleKeySchema,
  firstName: optStr(80),
  lastName: optStr(80),
  isActive: z.boolean().default(true),
  // Division-scoped officers (2026-11-25): the division CODE the account
  // belongs to — must be a live DIVISIONS entry when present; null/unset =
  // all divisions. Honored only for dynamic (non-system) roles downstream.
  division: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v === "" || DIVISION_CODES.includes(v), "Unknown division")
    .optional(),
});

export const userUpdateSchema = z.object({
  email: z.string().trim().email().optional(),
  username: z.string().trim().min(3).max(60).optional(),
  firstName: optStr(80),
  lastName: optStr(80),
  isActive: z.boolean().optional(),
  password: z.string().min(6).max(128).optional(),
  role: roleKeySchema.optional(),
  // Same contract as create; an explicit null clears the division.
  division: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v === "" || DIVISION_CODES.includes(v), "Unknown division")
    .nullable()
    .optional(),
});

// ── Dynamic roles (Task 62) ──────────────────────────────────────────────────
export const roleCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: optStr(300),
  capabilities: z.array(z.string().min(1).max(80)).max(128).default([]),
});

export const roleUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: optStr(300),
  capabilities: z.array(z.string().min(1).max(80)).max(128).optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  // 1000 (was 100): the queue computes everything in memory from small
  // datasets, and staff views fetching one capped page silently under-counted
  // applications 101+ and every KPI derived from them (audit 2026-10-22).
  pageSize: z.coerce.number().int().min(1).max(1000).default(50),
});

// MOM 2026-10-13 — "Notes" is now "Invitation Details": LONG TEXT with no
// practical character limit (the input and the SQLite TEXT column are both
// unlimited; the 20,000-char server ceiling is an abuse guard, ~5× the old
// bound), plus the new setup-mode fields (face-to-face venue vs. online
// meeting link).
export const noticeSchema = z.object({
  // The type union speaks the ONE notice-type table (lib/notice-types) —
  // previously hand-typed here and drift-prone.
  type: z.enum(NOTICE_TYPES),
  date: optStr(80),
  time: optStr(80),
  venue: optStr(200),
  contact: optStr(200),
  notes: optStr(20000),
  examType: optStr(120),
  mode: z.enum(["face_to_face", "online"]).optional(),
  meetingLink: optStr(500),
  // The office's real hiring emails run a ONE-DAY, MULTI-STAGE schedule
  // (e.g. 1. Face-to-face Interview 12:30 PM, 2. Psychological Assessment
  // 1:00 PM–3:00 PM). Stage 1 comes from the main date/time/venue fields;
  // `extraStages` carries stages 2..N. Two+ stages switch the invitation
  // email to the "next stages / one-day process" template.
  extraStages: z
    .array(
      z.object({
        title: z.string().trim().min(1, "Stage title is required.").max(160),
        time: optStr(80),
        venue: optStr(200),
      })
    )
    .max(5)
    .optional(),
});

/** MOM 2026-10-13 — bulk interview/exam invitations to shortlisted applicants
 *  of specific job listings. Same notice details, fanned out per application. */
export const bulkNoticeSchema = noticeSchema.extend({
  applicationIds: z.array(z.number().int()).min(1, "At least one application id is required").max(200, "A maximum of 200 applications per batch"),
});

export const directEmailSchema = z.object({
  subject: optStr(200),
  message: z.string().trim().min(1).max(5000),
});

export const autoApplySchema = z.object({
  extraction: z.object({
    personalInfo: z.record(z.string(), z.unknown()).optional(),
    educations: z.array(z.record(z.string(), z.unknown())).optional(),
    workExperiences: z.array(z.record(z.string(), z.unknown())).optional(),
    trainings: z.array(z.record(z.string(), z.unknown())).optional(),
    eligibilities: z.array(z.record(z.string(), z.unknown())).optional(),
    awards: z.array(z.record(z.string(), z.unknown())).optional(),
  }),
});

export const DOCUMENT_CATEGORIES = [
  "PDS", "RESUME", "APPLICATION_LETTER", "EDUCATION", "WORK_EXPERIENCE", "TRAINING",
  "ELIGIBILITY", "AWARD", "ACCOMPLISHMENT", "COE", "PERFORMANCE_EVALUATION", "SUPPORTING",
  "PROFILE_PICTURE",
] as const;

export const EXTRACTABLE_CATEGORIES = [
  "PDS", "RESUME", "EDUCATION", "WORK_EXPERIENCE", "TRAINING", "ELIGIBILITY",
  "AWARD", "ACCOMPLISHMENT",
] as const;

// ── Upload allowlist (spec §10) — ONE source ───────────────────────────────
// The server 415 gate (api/applicant/documents/route.ts) and the client
// accept-string (profile/documents-section.tsx) previously mirrored this list
// by hand. The client rejects bad files before a byte is sent; the server
// remains the backstop.
export const UPLOAD_EXTENSIONS = [
  "png", "jpg", "jpeg", "gif", "webp", "bmp",
  "xlsx", "xls", "xlsm", "pdf", "doc", "docx",
] as const;

/** ".png,.jpg,…" — the FilePicker accept value derived from the allowlist.
    MUST be comma-separated: UploadCN's parseAccept splits on "," only, so a
    dot-joined token rejects EVERY file client-side (verified 2026-10-21 —
    uploads never left the browser). */
export const UPLOAD_ACCEPT = UPLOAD_EXTENSIONS.map((ext) => `.${ext}`).join(",");

/** Trim-to-null for optional section fields — ONE definition for the five
 *  applicant section CRUD routes (was copy-pasted ×5 with drift risk). */
export const orNull = (s: string | null | undefined): string | null =>
  s && s.trim() !== "" ? s.trim() : null;

// ── Portal announcements (2026-11-25 — staff management pass) ───────────────
// The applicant home's notice feed was read-only until the user asked where
// the evaluator/admin "edit and announce" affordances live. POST = publish,
// PATCH = edit, DELETE = retire — all gated STAFF in the role matrix.
export const announcementCreateSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(120),
  body: z.string().trim().min(3, "Message must be at least 3 characters").max(2000),
});

export const announcementUpdateSchema = announcementCreateSchema.partial().extend({
  id: z.number().int().positive(),
});

export const announcementDeleteSchema = z.object({
  id: z.number().int().positive(),
});

// ── Maintenance mode (2026-11-25) ───────────────────────────────────────────
// Settings → Maintenance toggle: either field may arrive alone (the switch
// sends { enabled }; the notice editor sends { message }) — applied
// additively onto the singleton row by setMaintenanceState.
export const maintenanceToggleSchema = z.object({
  enabled: z.boolean().optional(),
  message: optStr(280),
});
