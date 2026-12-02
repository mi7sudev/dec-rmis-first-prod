// ============================================================================
// RMIS — THE STATE MACHINE REGISTRY (state-machines passes 2026-11-23 → 2026-11-30a).
//
// ONE typed, machine-readable index of every state machine this system runs —
// the implicit ones (scattered literals, derived booleans, UI ladders) and the
// ones already codified in a law module. This file is the INDEX; the law
// modules it points at remain the IMPLEMENTATION (status.ts, otp.ts,
// job-meta.ts, …). Nothing here is authoritative behavior — importing this
// module must never change what a route or a screen does.
//
// WHY IT EXISTS — one decision, three audiences:
//   · UX  — every surface spells states from the same maps, so a status can
//           never read "Closed" to staff and "Deadline passed" to applicants
//           by ACCIDENT (the audience wording duality that is deliberate is
//           recorded as data, not folklore).
//   · DX  — "what states exist, what may move where, who may move it, what
//           fires as a side effect" is answerable by opening ONE file instead
//           of grepping 60 routes. Transition edits still happen in the law
//           modules; the registry keeps the map honest by pointing at them.
//   · AX  — agents (and curious developers) read the same law three ways:
//           this module, STATE-MACHINES.md (prose atlas), and
//           GET /api/meta/state-machines (live JSON). All three are generated
//           FROM these descriptors, so docs and code cannot drift apart.
//
// CONTRACT for every descriptor:
//   · states — the complete stored vocabulary (initial + terminal flagged).
//   · transitions — the guarded law as data (mirrors the law module's table).
//   · derived — computed states (no column) with their exact predicate.
//   · lawModule / writtenBy — where the behavior lives / who mutates it.
//   · notes — deliberate divergences, dead vocabularies, and caveats. A note
//     here is a decision, not an accident; remove the note only by removing
//     the behavior.
//
// CLIENT MACHINES (passes 2026-11-24 + 2026-11-24b): descriptors whose
//   `entity` starts with "UI —" are FRONTEND-ONLY machines (hook/component
//   state, localStorage, sessionStorage, hash params, in-process server maps
//   with a UI-side gate). Same contract, same three audiences — their law
//   lives in the named component/hook, and the descriptor changes none of it.
//
// DELIBERATELY NOT CATALOGED (the scoping rule — do not "fix" this):
//   component-local EPHEMERAL view toggles are view state, not machines:
//   tabs (description|requirements), table filters (ALL|OPEN|RESOLVED,
//   all|complete|incomplete), kanban|list, face_to_face|online, modal-kind
//   selectors, combobox placement, date-picker day|month|year. None of them
//   outlive the component, none gate a flow, none speak to another surface.
//   Registering them would bury the machines that matter under noise.
//   RECORDED EXCLUSIONS (2026-11-24b — decisions, not oversights):
//     · rmis.rail-expanded (nav rail collapsed/expanded) — persists across
//       reloads but is a single-surface UI preference with a trivial
//       two-state vocabulary; deliberately left out of the atlas.
//     · one-shot submit ladders (change-password, contact inquiry, notice
//       composer) — same shape as #18 but ephemeral + single-surface;
//       below the bar.
//     · the notifications rail — honest loading/error board states only;
//       the Notification table is a WRITE-ONLY fan-out sink (the read
//       column was removed deliberately) — no unread machine exists.
//     · the 2026-11-25 audit-surface VIEW states (zen mode, trace lens
//       selection, ledger search/severity/action filters and their
//       review-source reset) — component-local ephemera per the scoping
//       rule; the review-source jump is a navigation guard, not a machine.
//     · the threat classifier (lib/threat-intel.ts) — a pure FUNCTION that
//       grades each event (severity + signals), not a lifecycle; it feeds
//       the audit trail's derived severity and machine #34's evidence.
//     · request telemetry attribution (lib/telemetry.ts) — a per-request
//       CONTEXT (requestId, source/edge IP, forwarded chain), not a state
//       machine; it has no stored states, only a propagation contract.
//     · 2026-11-25c completeness-audit exclusions: the announcements CRUD
//       surface (publish → edit → retire as a hard DELETE — no lifecycle
//       column, no unpublish state, audit verbs only), the job dialog's
//       multi-outcome busy selector (busyMode: publish | later | edit — the
//       one-shot submit ladder shape with an outcome dimension), component-
//       local navigation ladders (posting-detail's mobile sheet exit, the
//       mobile tab-bar's expanded panel, the boards' selection auto-heal),
//       and the kanban|list toggle's capability guard (effectiveMode =
//       canDecide ? mode : "list" — the toggle stays ephemera; the guard is
//       recorded as atlas divergence #19).
//     · 2026-11-30a alignment-pass exclusions: the sign-in remember-me store
//       (localStorage "rmis.signin.remember" — persists the IDENTIFIER only,
//       written after a real sign-in, prefilled at next mount; single-surface
//       two-vocabulary preference, divergence #8's twin), the screening
//       dossier tab + flash-jump ladder (ai-screening.tsx's dossierTab +
//       1800 ms flash + the two-phase training jump — divergence #15's twin,
//       same reasoning: the flash ring is the receipt of the navigation),
//       and the bulk-notice per-request outcome buckets (recorded on #11's
//       notes instead — request ephemera, not a machine).
// ============================================================================

import { PIPELINE_STAGES, STAGE_TRANSITIONS, type StageKey } from "@/lib/status";

export type StateDescriptor = {
  key: string;
  label: string;
  description: string;
  initial?: boolean;
  terminal?: boolean;
};

export type TransitionDescriptor = {
  from: string;
  to: string;
  /** Guard / side effects summary — who may trigger it and what fires. */
  guard?: string;
};

export type DerivedStateDescriptor = {
  key: string;
  label: string;
  /** The exact predicate, in code terms. */
  predicate: string;
};

export type StateMachineDescriptor = {
  id: string;
  title: string;
  /** Schema model + field (or "UI" for frontend-only machines). */
  entity: string;
  overview: string;
  states: readonly StateDescriptor[];
  transitions?: readonly TransitionDescriptor[];
  derived?: readonly DerivedStateDescriptor[];
  /** Where the behavior is implemented (law modules). */
  lawModules: readonly string[];
  /** Routes / libs that write the state. */
  writtenBy: readonly string[];
  /** Deliberate divergences, dead vocabulary, caveats. */
  notes: readonly string[];
};

// ── 1. Application pipeline (the hiring decision machine) ───────────────────

const applicationStates: readonly StateDescriptor[] = [
  { key: "Applied", label: "Applied", description: "Entry stage — submitted, awaiting evaluation. The applicant may cancel (delete) the application while it sits here.", initial: true },
  { key: "Under Review", label: "Under Review", description: "Evaluation in progress. Applicant-facing label: \"In Review\" (live pulse)." },
  { key: "Shortlisted", label: "Shortlisted", description: "Decision made; revisable (flip to Rejected or return to Under Review). Interview/skills-exam invitations are stage-gated to here." },
  { key: "Rejected", label: "Rejected", description: "TERMINAL — irreversible by design (MOM 2026-10-13). Re-application while the posting is open is the sanctioned path. Applicant-facing label softens to \"Not Shortlisted\".", terminal: true },
];

const applicationTransitions: readonly TransitionDescriptor[] = Object.entries(
  STAGE_TRANSITIONS as Record<StageKey, readonly StageKey[]>
).flatMap(([from, tos]) =>
  tos.map((to) => ({
    from,
    to,
    guard:
      to === "Applied"
        ? "STAFF · review.decide. SILENT REVERT — no notification, no SMS, no email; decision reason is cleared."
        : to === "Shortlisted"
          ? "STAFF · review.decide. In-app notice + SMS + shortlisted email."
          : to === "Under Review"
            ? "STAFF · review.decide. In-app notice + SMS + under-review email."
            : "STAFF · review.decide. In-app notice + regret letter (no SMS by doctrine). Optimistic concurrency (updateMany where status = from).",
  }))
);

export const APPLICATION_PIPELINE: StateMachineDescriptor = {
  id: "application-pipeline",
  title: "Application pipeline",
  entity: "Application.status",
  overview:
    "The hiring decision machine. Four canonical stages; every legacy spelling ever stored normalizes into them at read time (stageForStatus) and — since this registry shipped — decisions persist in the canonical spelling. Rejected is terminal; re-application is the sanctioned path.",
  states: applicationStates,
  transitions: applicationTransitions,
  derived: [
    { key: "active", label: "Active (blocks duplicates)", predicate: "!isTerminalApplicationStatus(status) — REJECTED/DECLINED/WITHDRAWN free the (applicant, posting) pair for re-apply." },
    { key: "cancellable", label: "Cancellable by applicant", predicate: "stage = Applied AND status is a KNOWN spelling (fail-closed since this registry shipped)." },
    { key: "pendingReview", label: "Pending review (stats bucket)", predicate: "raw empty OR stage ∈ {Applied, Under Review}." },
  ],
  lawModules: ["src/lib/status.ts", "src/lib/status-ui.ts", "src/lib/verdict.ts"],
  writtenBy: [
    "POST /api/jobs/apply (entry, all gates)",
    "PATCH /api/evaluator/applications/[id] (decisions)",
    "POST /api/evaluator/applications/bulk-status (batch decisions — the per-row law re-runs N times; machine #44)",
    "DELETE /api/applications/[id] (applicant cancel)",
  ],
  notes: [
    "SETTABLE_STATUSES accepts both spellings of each stage; the evaluator PATCH now persists the CANONICAL spelling (stage key) so the database stops accumulating mixed forms. Read paths already normalized (stageForStatus), so legacy rows render correctly.",
    "WITHDRAWN buckets under stage Rejected for grouping (stageForStatus) but is NOT a rejection for the re-apply law (isRejectedStatus excludes it). Deliberate: withdrawn applicants are freed to re-apply without carrying a rejection label.",
    "Display fallback for unknown stored statuses stays fail-open (neutral badge / Applied stage) so nothing disappears from the board; state-CHANGING guards are fail-closed (isKnownApplicationStatus).",
    "Applicant.cancel writes an APPLICATION_CANCELLED audit row since this registry shipped (previously the only unaudited destructive mutation).",
    "Decision-reason parity (2026-11-27a): the batch route persists the same optional reason the single PATCH does — reason rides every moved row and the audit description keeps the '(reason: …)' contract shape. The status vocabulary map no longer admits the contact-only OPEN/CLOSED spellings (dead entries removed — a garbage 'OPEN' status can no longer pass the fail-closed known-status guard as a cancellable Applied).",
  ],
};

// ── 2. Job posting publication ──────────────────────────────────────────────

export const POSTING_PUBLICATION: StateMachineDescriptor = {
  id: "posting-publication",
  title: "Job posting publication",
  entity: "JobPosting.status",
  overview:
    "User-directed two-state publication machine. \"Save as later\" creates PENDING (hidden from the public board); a staff member flips it PUBLISHED from the recruitment table. The flip is the gate the public board and the apply route both read.",
  states: [
    { key: "PENDING", label: "Pending", description: "Draft — invisible to the public board; staff-only visibility." },
    { key: "PUBLISHED", label: "Published", description: "Live on the board (when the deadline ladder agrees). Default for new postings.", initial: true },
  ],
  transitions: [
    { from: "PENDING", to: "PUBLISHED", guard: "STAFF · jobs.manage. Publication flip — audited JOB_POSTING_UPDATED since this registry shipped." },
    { from: "PUBLISHED", to: "PENDING", guard: "STAFF · jobs.manage. Unpublish; linked applications are kept. Audited (same as above)." },
  ],
  derived: [
    { key: "publiclyVisible", label: "On the public board", predicate: "status = PUBLISHED AND publishedAt != null AND jobIsActive(deadlineDate) — staff sessions see PENDING rows too." },
    { key: "applyable", label: "Accepts applications", predicate: "same as publiclyVisible — apply route 404s otherwise, then 400s when jobDeadlinePassed(deadlineDate)." },
  ],
  lawModules: ["src/lib/validation.ts (JOB_STATUS_TRANSITIONS)", "src/lib/job-wire.ts (isActive)"],
  writtenBy: ["POST /api/jobs (create as PUBLISHED or PENDING)", "PATCH /api/jobs/[id] (the flip)"],
  notes: [
    "publishDate is EDITORIAL ONLY — no gate reads it. A PUBLISHED posting with a future publishDate is live immediately.",
    "Fail-closed on corruption: a stored value outside {PENDING, PUBLISHED} forbids every move (JOB_STATUS_TRANSITIONS[x] ?? []).",
    "Admin stats \"active jobs\" and \"deadlines this week\" now require status = PUBLISHED (aligned with the board and apply gate — a Save-as-later draft no longer inflates the KPI).",
    "The client flip CONFIRMS first (machine #56, 2026-11-28): the recruitment table's publication dropdown arms the shared confirm gate for BOTH directions before the optimistic PATCH (publish = the posting goes live for applicants; pending = it leaves the board, applications kept). Create & publish and Save-changes-to-a-LIVE-posting ride the same gate. The server gates (jobs.manage + JOB_STATUS_TRANSITIONS) are unchanged.",
  ],
};

// ── 3. Posting deadline ladder (derived, audience-split) ────────────────────

export const POSTING_DEADLINE_LADDER: StateMachineDescriptor = {
  id: "posting-deadline-ladder",
  title: "Posting deadline ladder",
  entity: "JobPosting.deadlineDate (derived; no column)",
  overview:
    "Temporal badge ladder computed from the deadline, DATE-ONLY (deadline past midnight = closed). Two deliberate presentations of the same truth: staff chips say \"Closed\"; applicant surfaces say \"Deadline passed\". The words differ BY AUDIENCE, the predicate never does.",
  states: [
    { key: "open-until-filled", label: "Open until filled", description: "No deadline set — open indefinitely." },
    { key: "open", label: "Open", description: "More than 30 days to the deadline." },
    { key: "days-left", label: "N days left", description: "8–30 days left — the neutral \"still comfortably open\" rung (deadlineState, client.ts)." },
    { key: "closing-soon", label: "Closing in N days", description: "1–7 days left — warning tone." },
    { key: "closing-today", label: "Closing today", description: "0 days left — warning tone." },
    { key: "closed", label: "Closed (staff) / Deadline passed (applicant)", description: "Deadline date has passed. Red/destructive on every surface; CTA locked.", terminal: true },
  ],
  derived: [
    { key: "predicate", label: "jobDeadlinePassed", predicate: "deadline != null AND deadline < startOfToday() — date-only; a deadline later today is still open." },
    { key: "unpublished-fold", label: "Unpublished folds into Closed", predicate: "jobStatusView: isActive === false renders Closed (bad) regardless of deadline — one badge for \"not open to applicants\", two causes (draft, deadline passed). Applicants never see drafts (the board hides them)." },
  ],
  lawModules: ["src/lib/job-meta.ts (jobStatusView)", "src/lib/client.ts (deadlineState)"],
  writtenBy: ["(computed — no writer)"],
  notes: [
    "Applicant surfaces hide overdue postings from the board entirely; the detail page keeps rendering them with a locked CTA so old links explain themselves.",
    "Applicants may still WITHDRAW after the deadline (own-application delete path is deadline-blind by design).",
    "Ladder corrected 2026-11-25c against deadlineState (client.ts): Open means > 30 days; 8–30 days render the neutral \"N days left\" rung; the old \"Open > 7 days\" reading was the registry's drift, never the law's.",
  ],
};

// ── 4. Document lifecycle ───────────────────────────────────────────────────

export const DOCUMENT_LIFECYCLE: StateMachineDescriptor = {
  id: "document-lifecycle",
  title: "Document extraction lifecycle",
  entity: "Document.status (+ qualityScore, extractedJson)",
  overview:
    "Upload → extraction pipeline for the 8 extractable categories. Extraction thresholds: parser error or 0 fields → FAILED; fewer than 3 fields → PARTIALLY_EXTRACTED; else EXTRACTED with a 0-100 qualityScore.",
  states: [
    { key: "UPLOADED", label: "Uploaded", description: "Stored on disk, not yet parsed. Extraction targets own UPLOADED docs in extractable categories.", initial: true },
    { key: "PROCESSING", label: "Processing", description: "Pipeline in flight (pulsing chip).", },
    { key: "EXTRACTED", label: "Extracted", description: "Parsed cleanly; extractedJson + qualityScore persisted. Enters the one-extraction lock (PDS re-import requires clear first).", terminal: true },
    { key: "PARTIALLY_EXTRACTED", label: "Partially extracted", description: "Parsed with < 3 fields recovered — usable, flagged.", terminal: true },
    { key: "FAILED", label: "Failed", description: "Parser error or blank template. Recovery strip offers Try Again.", terminal: true },
  ],
  transitions: [
    { from: "UPLOADED", to: "PROCESSING", guard: "APPLICANT_PROFILE · bulk updateMany over targets (explicit documentIds bypass the status filter — the documented recovery hatch)." },
    { from: "PROCESSING", to: "EXTRACTED | PARTIALLY_EXTRACTED | FAILED", guard: "system, within the extract request; persists extractedJson/extractionError/extractedAt/qualityScore." },
    { from: "*", to: "UPLOADED", guard: "APPLICANT_PROFILE · profile clear resets sidecars (files kept on disk)." },
  ],
  derived: [
    { key: "quality-grade", label: "Quality letter grade (A–F)", predicate: "derived at extraction from the persisted qualityScore, never stored: ≥85 A · ≥70 B · ≥55 C · ≥40 D · else F (lib/pds-validate.ts). A presentation sub-ladder of this machine's EXTRACTED family — the 2026-11-30a pass enumerated it so the thresholds stop being folklore." },
  ],
  lawModules: ["src/lib/document-status.ts", "src/lib/pds-pipeline.ts", "src/lib/pds-validate.ts (the grade thresholds)", "src/lib/document-requirements.ts"],
  writtenBy: ["POST /api/applicant/documents", "POST /api/applicant/documents/extract", "POST /api/applicant/profile/clear"],
  notes: [
    "A FAILED/PARTIALLY_EXTRACTED file still satisfies the documentary apply gate (presence-based by design) — the chip tells the truth even when the gate passes; the applicant resolves the discrepancy before HR ever sees it.",
    "No sweeper exists for a PROCESSING row orphaned by a mid-pipeline crash; re-run extraction with explicit documentIds (the bypass above) is the recovery path.",
  ],
};

// ── 5. Profile completion gate (the apply gate) ─────────────────────────────

export const PROFILE_COMPLETION_GATE: StateMachineDescriptor = {
  id: "profile-completion-gate",
  title: "PDS profile completion gate",
  entity: "Applicant.isProfileComplete (+ submittedDate)",
  overview:
    "The apply gate. Seven server-validated requirements (personal incl. named reference, ≥1 content-bearing row in education / work / training / eligibility / awards, ≥1 document) must ALL be met before Mark Profile as Complete is offered; the flag AND a live re-validation gate the apply route.",
  states: [
    { key: "in-progress", label: "In Progress", description: "isProfileComplete = false. Stepper shows per-section rings." },
    { key: "markable", label: "Markable", description: "All 7 sections done client-side AND the server twin agrees — the Mark Profile as Complete CTA surfaces.", },
    { key: "complete", label: "Profile Complete", description: "isProfileComplete = true; submittedDate stamped on first completion. Green \"Profile Up to Date\" pill.", terminal: true },
  ],
  transitions: [
    { from: "in-progress", to: "markable", guard: "client computeProfileCompletion ≡ server validateProfileCompletion (twins; one mirror contract)." },
    { from: "markable", to: "complete", guard: "APPLICANT_PROFILE · PUT {isProfileComplete:true}; audits PROFILE_COMPLETED." },
    { from: "complete", to: "in-progress", guard: "APPLICANT_PROFILE · explicit isProfileComplete:false PUT, or profile clear (wipes the 5 content sections + docs; audits PROFILE_CLEARED). submittedDate nulled." },
  ],
  lawModules: ["src/lib/profile-completeness.ts (server)", "src/lib/profile-completion.ts (client twin)"],
  writtenBy: ["PUT /api/applicant/profile", "POST /api/applicant/profile/complete", "POST /api/applicant/profile/clear"],
  notes: [
    "The apply route re-runs the SERVER engine even when the flag is true — the client flag is a shortcut, never the authority.",
    "Trainings count hourDecimal on BOTH twins since this registry shipped (the client mirror missed it, blocking Mark Complete on profiles the server accepted).",
    "Applicant.qualified is a DEAD COLUMN (no reader, no writer anywhere in src/) — retained in schema for production-db safety; do not build on it.",
  ],
};

// ── 6. Contact request triage ───────────────────────────────────────────────

export const CONTACT_REQUEST_MACHINE: StateMachineDescriptor = {
  id: "contact-request",
  title: "Contact request triage",
  entity: "ContactRequest.status",
  overview:
    "Public inquiry → staff triage. Rate-limited 3 per 15 min per IP at the public door; staff flip OPEN ⇄ RESOLVED; handledById + resolvedAt stamp on real transitions only (since this registry shipped, a same-status PATCH is a no-op that no longer rewrites the handler or clears resolvedAt).",
  states: [
    { key: "OPEN", label: "Open", description: "Awaiting staff action.", initial: true },
    { key: "RESOLVED", label: "Resolved", description: "handledById + resolvedAt stamped; reply thread (if any) rides EmailLog." },
  ],
  transitions: [
    { from: "OPEN", to: "RESOLVED", guard: "STAFF · stamps handledById + resolvedAt; audits CONTACT_REQUEST_UPDATED." },
    { from: "RESOLVED", to: "OPEN", guard: "STAFF · reopen stamps the re-opener and clears resolvedAt; audits." },
  ],
  lawModules: ["src/app/api/admin/contact-requests/route.ts", "src/app/api/admin/contact-requests/reply/route.ts (the reply door + CONTACT_REQUEST_REPLIED audit)"],
  writtenBy: ["POST /api/contact (public)", "PATCH /api/admin/contact-requests (staff)"],
  notes: ["Replies are direct staff emails logged with relatedType 'application'-style ledger rows; CONTACT_REQUEST_REPLIED audits them."],
};

// ── 7. User account machine ─────────────────────────────────────────────────

export const USER_ACCOUNT_MACHINE: StateMachineDescriptor = {
  id: "user-account",
  title: "User account machine",
  entity: "User.role · blocked · confirmed · division (scope — see #39)",
  overview:
    "Three orthogonal dimensions compose every account state: role tier (ADMIN / EVALUATOR / APPLICANT / dynamic Role.key), liveness (blocked), and verification (confirmed — APPLICANT-only gate). Sign-in reads them in a fixed order: credentials → blocked → confirmed → intranet tier (waived only by the remote door: a dynamic role whose checklist carries access.remote).",
  states: [
    { key: "active", label: "Active", description: "blocked = false. Composes with confirmed and role." },
    { key: "blocked", label: "Blocked", description: "blocked = true (soft-disabled). Session resolves null; login 403 \"Account is blocked\" BEFORE the verify gate (a blocked+unverified user gets the truthful message, never a verify loop). Audited LOGIN_FAILED since this registry shipped.", terminal: true },
    { key: "unverified", label: "Unverified applicant", description: "APPLICANT + confirmed = false (self-registration). Login 403 EMAIL_NOT_VERIFIED — the structured signal opens the inline OTP panel." },
  ],
  transitions: [
    { from: "unverified", to: "active", guard: "PUBLIC · POST /api/auth/verify-otp consumes the SIGNUP OTP; flips ALL APPLICANT rows with that email to confirmed." },
    { from: "active", to: "blocked", guard: "ADMIN · users.manage — two disable paths with distinct verbs: the isActive PATCH toggle audits USER_UPDATED; the DELETE soft-disable audits USER_DISABLED." },
    { from: "blocked", to: "active", guard: "ADMIN · re-enable; audits USER_UPDATED." },
    { from: "active", to: "active(role=…)", guard: "ADMIN · role PATCH; audits USER_ROLE_CHANGED. Dynamic roles re-resolve capabilities per request (fail-closed 403 when the Role row vanished)." },
  ],
  lawModules: ["src/lib/auth.ts", "src/lib/role-policy.ts", "src/lib/capabilities.ts"],
  writtenBy: ["POST /api/auth/register", "POST /api/admin/users", "PATCH/DELETE /api/admin/users/[id]", "POST /api/auth/verify-otp"],
  notes: [
    "No admin path sets User.confirmed manually — the OTP flow is the only verifier. The documented OTP-outage runbook (deploy/) is the sanctioned bulk-activation data fix, audit-marked ACCOUNT_ACTIVATED_OTP_OUTAGE.",
    "Staff tier = anything ≠ APPLICANT (incl. dynamic roles); intranet chokepoints: login, /api/session, requireRole (+ inside role-policy staff/admin gates). The 2026-11-25 REMOTE DOOR waives the tier for ONE datum: a dynamic role whose stored checklist carries access.remote (lib/auth roleMaySignRemote, read from the live Role row at every chokepoint, fail-closed). System tiers never carry it; a public-network sign-in through the door is audited LOGIN_SUCCESS with the 'remote access from a public network' description.",
    "User.division (2026-11-25) is a fourth, non-lifecycle dimension for dynamic roles — a scope, not a state: machine #39 owns it.",
    "Dynamic Role rows have their own tiny lifecycle: system rows are immutable (edit → 400), a dynamic row is creatable/editable, and deletion is gated on zero members — recorded here rather than as its own machine (below the bar).",
  ],
};

// ── 8. OTP machine ──────────────────────────────────────────────────────────

export const OTP_MACHINE: StateMachineDescriptor = {
  id: "otp",
  title: "Email OTP verification",
  entity: "EmailOtp",
  overview:
    "One active code per (email, purpose): issuing invalidates all prior unconsumed rows. 10-minute TTL, 5 wrong attempts → locked. Only the sha256(code:pepper) hash is stored — the plaintext exists solely in the outgoing email.",
  states: [
    { key: "issued", label: "Issued", description: "Active row; prior unconsumed rows deleted. 10-minute TTL.", initial: true },
    { key: "consumed", label: "Consumed", description: "Verified — consumedAt stamped; the APPLICANT flips confirmed.", terminal: true },
    { key: "expired", label: "Expired", description: "TTL lapsed (or no row) → verify returns \"expired\".", terminal: true },
    { key: "locked", label: "Locked", description: "≥ 5 failed attempts → verify returns \"locked\"; a new code must be requested.", terminal: true },
  ],
  transitions: [
    { from: "issued", to: "consumed", guard: "PUBLIC · hash match → consumedAt = now. Anti-oracle: invalid and expired share ONE message; locked gets its own." },
    { from: "issued", to: "invalid(+1)", guard: "hash mismatch → attempts + 1, stays issued until 5." },
    { from: "issued", to: "issued(new)", guard: "POST /api/auth/resend-otp — rate-limited 3/10min; enumeration-safe constant response; re-issue deletes priors." },
  ],
  derived: [
    { key: "verify-ip-limiter", label: "Verify-side IP limiter", predicate: "consumeRateLimit('otp-verify:<ip>:<id>', 10 / 10 min) runs BEFORE the row lock — code-guessing at the verify door is 429'd by IP+identifier, not just by the row's 5 attempts (2026-11-25c catalog)." },
  ],
  lawModules: ["src/lib/otp.ts"],
  writtenBy: ["POST /api/auth/register (SIGNUP)", "POST /api/auth/resend-otp", "POST /api/auth/verify-otp"],
  notes: [
    "OtpPurpose \"PASSWORD_RESET\" is declared-but-unused — the reset flow rides a JWT link instead (next machine). Kept for future OTP channels.",
    "OTP issue/verify transitions are not audited (deliberate — the EmailLog rows ARE the trail, relatedType otp_signup).",
  ],
};

// ── 9. Password reset machine ───────────────────────────────────────────────

export const PASSWORD_RESET_MACHINE: StateMachineDescriptor = {
  id: "password-reset",
  title: "Password reset (forgot → link → complete)",
  entity: "JWT (30 min) bound to the password hash",
  overview:
    "Request → emailed link → complete. The token carries purpose:\"password-reset\" plus pwh = sha256(current bcrypt hash), making it SINGLE-USE BY CONSTRUCTION: any successful reset (or any other password change) invalidates every outstanding link. Enumeration-safe: unknown accounts and 429s return the same constant 200 envelope.",
  states: [
    { key: "requested", label: "Link sent", description: "JWT emailed (fire-and-forget, never throws); audits PASSWORD_RESET_REQUESTED.", initial: true },
    { key: "completed", label: "Password updated", description: "Token verified (purpose + pwh + 30 min) → bcrypt replace; audits PASSWORD_RESET_COMPLETED.", terminal: true },
    { key: "dead", label: "Invalid / expired / used", description: "One shared 400 message — no oracle between wrong-purpose, expiry, tamper, and already-used.", terminal: true },
  ],
  lawModules: ["src/app/api/auth/forgot-password/route.ts", "src/app/api/auth/reset-password/route.ts"],
  writtenBy: ["POST /api/auth/forgot-password", "POST /api/auth/reset-password"],
  notes: ["Signed-in change-password does NOT rotate the session cookie (JWT claims are stable; guards re-resolve the live User row anyway)."],
};

// ── 10. Session machine ─────────────────────────────────────────────────────

export const SESSION_MACHINE: StateMachineDescriptor = {
  id: "session",
  title: "Session (JWT + keep-alive adoption)",
  entity: "next-auth.session-token (HS256, 24 h) + client provider",
  overview:
    "Anonymous ⇄ signed-in, per-role. The client adopts SERVER truth every 60 s and on focus/visibility — including null — so expired cookies, blocked accounts, and off-intranet staff sessions can never leave a zombie shell. Only a THROWN fetch keeps the current user (offline tolerance).",
  states: [
    { key: "anonymous", label: "Signed out", description: "user = null. Public views only." },
    { key: "authenticated", label: "Signed in", description: "user + roleName + capabilities + applicant gate flag. Role branches the view machine (see router-views)." },
  ],
  transitions: [
    { from: "anonymous", to: "authenticated", guard: "POST /api/auth/login — the ordered credential machine (see user-account)." },
    { from: "authenticated", to: "anonymous", guard: "POST /api/auth/logout (audits LOGOUT) OR keep-alive adopting server null. No sliding renewal — 24 h hard expiry, re-login is the renewal." },
  ],
  lawModules: ["src/lib/jwt.ts", "src/lib/auth.ts", "src/components/session-provider.tsx"],
  writtenBy: ["POST /api/auth/login", "POST /api/auth/logout", "GET /api/session (keep-alive)"],
  notes: ["Change-password does not rotate the cookie by design; every guard re-resolves the live User row, so role/blocked changes apply on the next request."],
};

// ── 11. Delivery ledger ─────────────────────────────────────────────────────

export const DELIVERY_LEDGER: StateMachineDescriptor = {
  id: "delivery-ledger",
  title: "Email / SMS delivery ledger",
  entity: "EmailLog.status · SmsLog.status",
  overview:
    "Append-only, write-once at creation. sendEmail/sendSms NEVER throw (Tier-1 hard contract) — every attempt lands here, and callers fire post-success. \"sent|mock\" counts as delivered; the ledger rows double as idempotency keys for bulk regrets/invitations.",
  states: [
    { key: "sent", label: "Sent", description: "Provider accepted the payload." },
    { key: "failed", label: "Failed", description: "Provider error (honest — never throws upstream). In the sandbox the office middleware is unreachable: rows land here by design." },
    { key: "mock", label: "Mock", description: "Dev provider wrote the row without sending. Counts as delivered for idempotency." },
    { key: "skipped", label: "Skipped", description: "No valid recipient (missing email / invalid PH mobile) — nothing was attempted.", },
  ],
  lawModules: ["src/lib/notify.ts (Tier-1 FROZEN)", "src/lib/notice-fanout.ts (deliveryOutcome)"],
  writtenBy: ["lib/notify.ts (all senders)", "lib/notice-fanout.ts (batch receipts)"],
  notes: [
    "Never modify src/lib/notify.ts, deploy/mirdc_middleware/* — production-verified and frozen (AGENTS.md). New sends go THROUGH sendEmail/sendSms, never around.",
    "\"queued\"/\"pending\" appear in no writer — display maps keep a neutral fallback for them only as corruption insurance.",
    "EMAIL_PROVIDER is read once at import — switching providers requires a process restart.",
    "The bulk fan-outs' per-request outcome buckets (sent | skipped | failed | alreadySent | notShortlisted | notFound — plus shortlisted/final on the regret batch) are REQUEST EPHEMERA, not a machine: they classify THIS batch against machine #11's ledger + #1's stages and die with the response (recorded 2026-11-30a as a divergence note; the classification function deliveryOutcome is already named in lawModules).",
  ],
};

// ── 12. AI provider mode ────────────────────────────────────────────────────

export const AI_PROVIDER_MACHINE: StateMachineDescriptor = {
  id: "ai-provider",
  title: "AI provider configuration",
  entity: "AiProviderConfig.mode (single row, id=1)",
  overview:
    "built-in (platform-managed service) ⇄ custom (any OpenAI-compatible endpoint: baseUrl + model + apiKey). Custom is honored only when ALL THREE are present; anything ≠ custom coerces to built-in; DB errors fail soft to built-in. One row; the GET never returns the key.",
  states: [
    { key: "built-in", label: "Built-in", description: "Platform's managed AI service. Endpoint fields stored null.", initial: true },
    { key: "custom", label: "Custom", description: "Admin-supplied OpenAI-compatible endpoint. Test Connection runs a minimal completion (25 s guard)." },
  ],
  transitions: [
    { from: "built-in", to: "custom", guard: "ADMIN · PUT with complete baseUrl/model(/stored-or-typed key); audits AI_PROVIDER_UPDATED." },
    { from: "custom", to: "built-in", guard: "ADMIN · PUT mode=built-in nulls the endpoint (key included); audits." },
  ],
  derived: [
    { key: "stale", label: "AI summary stale", predicate: "stored fingerprint ≠ recomputed [app.status, app.updatedAt, per-doc id:status:size:extractedAt:qualityScore] — a re-run is always an explicit human action, never a silent re-bill." },
  ],
  lawModules: ["src/lib/ai-summary.ts", "src/app/api/admin/ai-provider/route.ts", "src/app/api/admin/ai-provider/test/route.ts"],
  writtenBy: ["PUT /api/admin/ai-provider", "POST /api/admin/ai-provider/test (connection test)"],
  notes: ["The fingerprint includes app.status/updatedAt, so any decision flags the stored summary stale even when the dossier is unchanged — deliberate: the evaluator, not the cache, owns re-runs."],
};

// ── Assembly ────────────────────────────────────────────────────────────────

/** Audit actions referenced by the descriptors (kept in one place so the
 *  registry compiles without importing server-only modules).
 *  LOCKSTEP RULE (2026-11-25c): this list must mirror lib/audit.ts
 *  AUDIT_ACTIONS exactly — it is what GET /api/meta/state-machines serves as
 *  the audit trail's states. Adding an action to audit.ts means adding it
 *  here too (audit.ts carries the same rule in reverse). The 2026-11-25c
 *  audit fixed this list drifting nine actions behind the canonical one. */
const AUDIT_ACTION_KEYS: readonly string[] = [
  "LOGIN_SUCCESS", "LOGIN_FAILED", "LOGIN_UNVERIFIED", "LOGIN_BLOCKED_EXTERNAL", "STAFF_ACCESS_BLOCKED_EXTERNAL",
  "PASSWORD_CHANGED", "PASSWORD_CHANGE_FAILED", "PASSWORD_RESET_REQUESTED", "PASSWORD_RESET_COMPLETED",
  "LOGOUT", "USER_CREATED", "USER_UPDATED", "USER_DISABLED", "USER_DELETED", "USER_ROLE_CHANGED",
  "APPLICATION_SUBMITTED", "APPLICATION_STATUS_CHANGED", "APPLICATION_STATUS_BULK_ADVANCED", "APPLICATION_CANCELLED", "ASSESSMENT_SUBMITTED",
  "JOB_POSTING_CREATED", "JOB_POSTING_UPDATED", "JOB_POSTING_DELETED",
  "POSITION_CREATED", "POSITION_UPDATED",
  "REFERENCE_OPTION_ADDED",
  "DOCUMENT_UPLOADED", "DOCUMENT_DELETED",
  "PROFILE_UPDATED", "PROFILE_COMPLETED", "PROFILE_CLEARED",
  "DIRECT_EMAIL_SENT", "NOTICE_SENT", "NOTICES_BULK_SENT", "REGRET_LETTERS_BULK_SENT",
  "CONTACT_REQUEST_SUBMITTED", "CONTACT_REQUEST_UPDATED", "CONTACT_REQUEST_REPLIED",
  "ROLE_CREATED", "ROLE_UPDATED", "ROLE_DELETED",
  "AI_PROVIDER_UPDATED",
  "ANNOUNCEMENT_CREATED", "ANNOUNCEMENT_UPDATED", "ANNOUNCEMENT_DELETED",
  "SOURCE_BLOCKED", "SECURITY_SOURCE_BLOCKED", "SECURITY_SOURCE_UNBLOCKED",
  "SECURITY_INCIDENT_UPDATED", "SECURITY_EVIDENCE_EXPORTED",
  "MAINTENANCE_ENABLED", "MAINTENANCE_DISABLED", "MAINTENANCE_NOTICE", "LOGIN_BLOCKED_MAINTENANCE",
  "ACCOUNT_ACTIVATED_OTP_OUTAGE",
];

// ── 13. Audit trail ─────────────────────────────────────────────────────────

export const AUDIT_TRAIL_MACHINE: StateMachineDescriptor = {
  id: "audit-trail",
  title: "Audit trail vocabulary",
  entity: "AuditLog.action",
  overview:
    "Fire-and-forget append sink (never breaks the operation). The canonical action set lives in lib/audit.ts AUDIT_ACTIONS; the stage-entry trends contract parses \"… → <Target>\" out of APPLICATION_STATUS_CHANGED descriptions — keep that shape when writing descriptions.",
  states: Array.from(new Set([
    ...AUDIT_ACTION_KEYS,
  ])).map((key) => ({ key, label: key.replaceAll("_", " "), description: "Canonical audit action." })),
  lawModules: ["src/lib/audit.ts", "src/components/ui/log-badges.ts (badge grammar)"],
  writtenBy: ["every mutating route (fire-and-forget)"],
  notes: [
    "Every destructive mutation audits since this registry shipped: application cancel (APPLICATION_CANCELLED), publication flips (JOB_POSTING_UPDATED), and blocked-account sign-ins (LOGIN_FAILED with a distinct description).",
    "Actions written before this registry shipped but missing from AUDIT_ACTIONS are now listed: PASSWORD_RESET_COMPLETED, CONTACT_REQUEST_SUBMITTED, ROLE_CREATED/UPDATED/DELETED, AI_PROVIDER_UPDATED, ACCOUNT_ACTIVATED_OTP_OUTAGE (runbook data fix).",
    "The 2026-11-25 security surface audits its own operators too: SOURCE_BLOCKED (throttled gate refusals), SECURITY_SOURCE_BLOCKED/UNBLOCKED, SECURITY_INCIDENT_UPDATED, SECURITY_EVIDENCE_EXPORTED — the administrators who investigate, respond and export are ON the immutable trail. The security layer's own machines are #34/#35/#36.",
    "2026-11-25c: the served states are now the EXACT mirror of lib/audit.ts AUDIT_ACTIONS (the key list had drifted nine actions behind — APPLICATION_STATUS_BULK_ADVANCED and the three ANNOUNCEMENT_* verbs were emitted but unlisted). Keep the two lists in lockstep (the LOCKSTEP RULE comment above).",
  ],
};

// ── 14. Router view machine (frontend) ──────────────────────────────────────

export const ROUTER_VIEW_MACHINE: StateMachineDescriptor = {
  id: "router-views",
  title: "Hash-router view machine",
  entity: "UI — location.hash (#/view?params)",
  overview:
    "Single-dispatch hash router: view = aliases(hash) → per-role registry (ROLE_VIEWS) → role fallback for anything unknown. Guards are render-time table lookups: signed-in users bounce off auth views to their role home; dynamic roles bounce to the first capability-authorized view; unknown hashes land on the role's fallback view (never a 404).",
  states: [
    { key: "public", label: "Public views", description: "signin · signup · reset-password · contact · job-opportunities (PublicShell)." },
    { key: "applicant", label: "Applicant views", description: "home(fallback) · profile · account-settings · job-opportunities · announcements (the 2026-11-30 portal notice board — the mobile dock's Announcement tab destination)." },
    { key: "evaluator", label: "Evaluator views", description: "review-queue(fallback) · evaluator-review · ai-screening (the three-panel screening workspace, 2026-11-26) · candidates · candidate · recruitment · job · analytics · settings · contact-requests · account-settings · announcements." },
    { key: "admin", label: "Admin views", description: "operations(fallback) · recruitment · job · candidates · candidate · review-queue · ai-screening · evaluator-review · contact-requests · analytics · team · settings · account-settings · announcements." },
    { key: "dynamic", label: "Dynamic-role views", description: "EVALUATOR ∪ ADMIN ∪ team, filtered per capability; home = first capability view else account-settings." },
  ],
  derived: [
    { key: "aliases", label: "Legacy aliases", predicate: "vacant-positions/jobs→job-opportunities · sign-in→signin · evaluator-queue→review-queue · admin-dashboard→operations · admin-jobs→recruitment · admin-applicants→candidates · applicant-details→candidate · my-applications→home · admin-audit-log/admin-users/admin-positions→settings." },
    { key: "job detail", label: "Posting detail", predicate: "#/job-opportunities?job=<id> (numeric) renders the full posting page; the board deep-link-preselects otherwise." },
  ],
  lawModules: ["src/lib/router.ts", "src/app/page.tsx (THE VIEW MACHINE)"],
  writtenBy: ["navigate() calls across src/components"],
  notes: [
    "#/job-detail appears in old comments but exists in NO registry or alias — the real route is job-opportunities?job=<id> (stale comments corrected with this registry).",
    "The PDS completion NAVIGATION gate is retired (Task 63): the surviving chokepoint is the apply flow (client pre-gate + server re-validation).",
    "Candidates ?status deep-link now re-syncs on param change (notifications panel can land on an already-open Candidates view).",
    "The BOOT-MOUNT LATCH is this machine's pre-view state (2026-11-26 audit): page.tsx's module-scoped useMounted flips false→true once per page lifetime via queueMicrotask; SSR and the first client commit render LoadingShell, and the latch can never return to false. One-shot, recorded here so nobody re-registers it as its own machine.",
    "2026-11-30a correction: the served vocabularies had drifted behind page.tsx — ai-screening (evaluator+admin) and announcements (all three signed-in tiers) registered in the code since the 2026-11-28a freeze but absent here. The map now matches the territory again.",
  ],
};

// ── 15. Apply flow (frontend) ───────────────────────────────────────────────

export const APPLY_FLOW_MACHINE: StateMachineDescriptor = {
  id: "apply-flow",
  title: "Apply flow (confirm → MQR verdict → done)",
  entity: "UI — src/components/apply/apply-dialogs.tsx",
  overview:
    "The applicant's conversion machine. useApplyFlow().requestApply gates BEFORE the dialog (signed-in applicant + profile-complete + documentary pre-gate); the confirm step shows the job recap and the live documentary checklist; Submit runs verify-mqr then apply. Every client gate re-runs inside the apply route — the client checks are convenience, never authority.",
  states: [
    { key: "confirm", label: "Confirm", description: "Job recap + documentary checklist. A checklist gap swaps Submit for an Upload Documents CTA (dialog closes → profile builder).", initial: true },
    { key: "mqr-fail", label: "MQR failure", description: "An unmet minimum qualification. NOTHING was submitted; the four dimensions render met/unmet with an Update Profile CTA.", terminal: true },
    { key: "done", label: "Submitted", description: "Apply succeeded — toast, session refresh, the home rail's poll picks the new application up. View My Applications / Review Profile exit.", terminal: true },
  ],
  transitions: [
    { from: "confirm", to: "mqr-fail", guard: "POST /api/jobs/verify-mqr allMet=false — or POST /api/jobs/apply 400 carrying details.mqrResults (race safety: the pre-check passed, the authoritative gate did not)." },
    { from: "confirm", to: "done", guard: "POST /api/jobs/apply 201 — snapshots frozen, APPLICATION_SUBMITTED audited, SMS + notices fire-and-forget." },
    { from: "confirm", to: "(exit → profile)", guard: "Server profile/documentary gate rejection (race safety): toast + navigate('profile'); the dialog closes without rendering a step for this path." },
  ],
  derived: [
    { key: "busy", label: "Submitting", predicate: "busy=true spans the whole verify→apply attempt and always resets in finally — no stuck button." },
    { key: "docsIncomplete", label: "Checklist gap", predicate: "missingDocumentaryRequirements(docs).length > 0 — client-side convenience; the server gate is the authority." },
  ],
  lawModules: ["src/components/apply/apply-dialogs.tsx", "src/lib/mqr.ts", "src/lib/document-requirements.ts"],
  writtenBy: ["useApplyFlow().requestApply (pre-dialog gates)", "ApplyDialogs submitApplication"],
  notes: [
    "This pass (2026-11-24): a failed documents fetch used to render the checklist as NOTHING — the confirm step looked complete and the applicant learned of the gap only from the server bounce. The checklist now renders an honest 'unavailable — the server will verify' note; gates and flow are unchanged.",
    "The pre-dialog documentary gate is best-effort by design: a failed fetch there still opens the dialog rather than blocking apply (the confirm step + server gate decide).",
  ],
};

// ── 16. Signup verification (frontend half of the OTP machine) ──────────────

export const SIGNUP_VERIFICATION_MACHINE: StateMachineDescriptor = {
  id: "signup-verification",
  title: "Signup verification (form → OTP → session)",
  entity: "UI — src/components/views/signup-view.tsx",
  overview:
    "The client half of the Email OTP machine. Registration succeeds only to the extent of creating the unverified account; the view flips to the OTP card, and verification auto-signs-in (the existing session machinery, not a bespoke copy).",
  states: [
    { key: "form", label: "Registration form", description: "Captcha + account + identity fields. Submit = POST /api/auth/register → account created (confirmed=false), first code emailed.", initial: true },
    { key: "otp", label: "OTP verification", description: "6-digit code card with 60 s resend cooldown (ticker) and success lock — the resend button disables itself once verified.", terminal: true },
  ],
  transitions: [
    { from: "form", to: "otp", guard: "register 200 → step flips with the email pre-filled; the OTP machine (see #8) owns everything from here." },
    { from: "otp", to: "(authenticated)", guard: "verify-otp 200 → the existing auto-login signs the fresh APPLICANT in; the session machine takes over." },
  ],
  derived: [
    { key: "resendIn", label: "Resend cooldown", predicate: "60 s ticker; Resend posts /api/auth/resend-otp (enumeration-safe constant response server-side)." },
  ],
  lawModules: ["src/components/views/signup-view.tsx", "src/lib/otp.ts"],
  writtenBy: ["POST /api/auth/register", "POST /api/auth/resend-otp", "POST /api/auth/verify-otp"],
  notes: [
    "Signing in an UNVERIFIED account re-enters this machine at otp: the structured 403 EMAIL_NOT_VERIFIED opens the sign-in view's inline OTP panel (same endpoints, same cooldown law).",
    "Step state is view-owned (useState) — a mid-OTP reload returns to form by design; the emailed code still works from the sign-in panel.",
  ],
};

// ── 17. Onboarding tour (frontend) ──────────────────────────────────────────

export const ONBOARDING_TOUR_MACHINE: StateMachineDescriptor = {
  id: "onboarding-tour",
  title: "Onboarding tour (welcome → active → done)",
  entity: "UI — src/components/onboarding-tour.tsx (localStorage / sessionStorage)",
  overview:
    "The reusable spotlight-tour engine. Dismissal persists per `persist` scope so a tour never nags twice; a module-level activeTours set is the SINGLE-LIVE-TOUR MUTEX — a second tour defers exactly once, then proceeds when the first ends.",
  states: [
    { key: "welcome", label: "Welcome dialog", description: "Describes the tour before the spotlight starts; outside click / X = skip.", initial: true },
    { key: "active", label: "Active tour", description: "Spotlight + step cards; route steps drive navigate() and survive the hash-view swap (the component outlives the views it tours)." },
    { key: "done", label: "Dismissed", description: "Flag persisted (local = never again, session = this session); re-arm clears it.", terminal: true },
  ],
  transitions: [
    { from: "welcome", to: "active", guard: "Start / Continue tap." },
    { from: "welcome", to: "done", guard: "Skip — finish() persists the dismissal (an X / outside click IS a skip)." },
    { from: "active", to: "done", guard: "finish() on last step or quick-dismiss; the flag lands in the `persist` store." },
    { from: "done", to: "active", guard: "REPLAY RE-ENTRY (registered 2026-11-30a): the 'rmis:walkthrough:start' CustomEvent (rail-journey-info's Reapply walkthrough button dispatches it) jumps the tour to step 1 with the spotlight active, deliberately BYPASSING both the dismissal flag and the welcome dialog — the one sanctioned edge that ignores `done`. No listener on staff sessions → silent no-op." },
  ],
  derived: [
    { key: "checked", label: "One-tick gate", predicate: "nothing renders until the dismissal read has run — SSR-safe, no flash." },
    { key: "deferred", label: "Deferred behind a live tour", predicate: "another tour holds the activeTours mutex; this one waits one tick, then re-checks." },
    { key: "routing", label: "Mid-step navigation", predicate: "a route step's navigate() is in flight — the tour survives the hash-view swap because the component outlives the views it tours (2026-11-25c catalog)." },
  ],
  lawModules: ["src/components/onboarding-tour.tsx", "src/components/views/applicant/walkthrough.tsx (the 7-step applicant instance)"],
  writtenBy: ["finish()/skip writes", "dismissal flag reads at mount"],
  notes: [
    "The walkthrough (applicant) and the staff tour are INSTANCES of this one machine — the engine, mutex and persistence are shared; only steps differ.",
    "The mutex is module-level state, not storage — two live tours are impossible within a document, which is what the defer-once dance protects.",
    "The replay channel is same-document custom-event speech, the same class #23 ('rmis-saved-jobs') and #25 ('rmis:theme') run — registered on the tour machine rather than its own descriptor because the event has exactly one producer and one consumer (2026-11-30a).",
  ],
};

// ── 18. AI summary run (frontend) ───────────────────────────────────────────

export const AI_SUMMARY_RUN_MACHINE: StateMachineDescriptor = {
  id: "ai-summary-run",
  title: "AI summary run (idle → loading → ready | error)",
  entity: "UI — src/components/views/ai-summary-card.tsx",
  overview:
    "The evaluator-facing half of the persisted AI summary. The card itself is stateless on the server — POST summary returns the STORED result (instant, never re-bills) unless refresh:true, which is always an explicit human Re-run.",
  states: [
    { key: "idle", label: "Idle", description: "Card shows the Generate action; nothing fetched yet.", initial: true },
    { key: "loading", label: "Loading", description: "POST in flight; the dialog is open and the action is locked." },
    { key: "ready", label: "Ready", description: "Payload rendered (parseSummary); the payload's stale flag (fingerprint mismatch) is displayed, never auto-refreshed." },
    { key: "error", label: "Error", description: "Message rendered in-dialog with Try Again — the dialog stays open, no toast-only dead end." },
  ],
  transitions: [
    { from: "idle", to: "loading", guard: "Generate tap — POST /api/evaluator/applications/[id]/summary ({})." },
    { from: "ready", to: "loading", guard: "Re-run tap — POST with {refresh:true}; the ONLY path that re-bills the provider, per doctrine." },
    { from: "error", to: "loading", guard: "Try Again — same POST, error cleared on entry." },
    { from: "loading", to: "ready | error", guard: "200 payload (cached or fresh) | thrown/!ok with message." },
  ],
  lawModules: ["src/components/views/ai-summary-card.tsx", "src/lib/ai-summary.ts"],
  writtenBy: ["POST /api/evaluator/applications/[id]/summary"],
  notes: [
    "Pairs with AI_PROVIDER_MACHINE's derived `stale` — the fingerprint law lives server-side (ai-summary.ts); this machine only ever DISPLAYS it.",
  ],
};

// ── 19. Personal-info autosave (frontend) ───────────────────────────────────

export const PERSONAL_INFO_AUTOSAVE_MACHINE: StateMachineDescriptor = {
  id: "personal-info-autosave",
  title: "Personal Information autosave (idle → dirty → saving → saved | error)",
  entity: "UI — src/components/views/profile/personal-info-section.tsx",
  overview:
    "The ONLY live-autosave session in the profile builder (the row sections use the section-edit machine instead — no draft state there). Field edits dirty the session, a debounced PUT persists, and the view-level unsaved-changes guard keys off the derived unsaved predicate.",
  states: [
    { key: "idle", label: "Idle / pristine", description: "Nothing to persist.", initial: true },
    { key: "dirty", label: "Dirty", description: "Edits not yet in flight — the debounced save is pending." },
    { key: "saving", label: "Saving", description: "PUT /api/applicant/profile in flight." },
    { key: "saved", label: "Saved", description: "Persisted — the quiet confirmation state (Profile Updated audit fires server-side)." },
    { key: "error", label: "Save failed", description: "The edit is kept on screen; retry re-enters saving. Counts as unsaved.", },
  ],
  transitions: [
    { from: "idle", to: "dirty", guard: "Field change while the edit session is open." },
    { from: "dirty", to: "saving", guard: "Debounce fires." },
    { from: "saving", to: "saved", guard: "200." },
    { from: "saving", to: "error", guard: "Non-200 / throw — message surfaced; the value stays dirty-in-place." },
    { from: "saved | error", to: "idle | dirty", guard: "Next keystroke (dirty) or session close/reset (idle)." },
  ],
  derived: [
    { key: "unsaved", label: "Unsaved-changes guard", predicate: "editing && (dirty | saving | error) — navigating away from the VIEW prompts; the section-edit sessions are exempt (no draft state)." },
  ],
  lawModules: ["src/components/views/profile/personal-info-section.tsx"],
  writtenBy: ["PUT /api/applicant/profile"],
  notes: [
    "Deliberate split: autosave lives ONLY here because Personal Information is one live form; the five row sections persist per-entry (see #20).",
  ],
};

// ── 20. Section edit session (frontend) ─────────────────────────────────────

export const SECTION_EDIT_SESSION_MACHINE: StateMachineDescriptor = {
  id: "section-edit-session",
  title: "Profile row-section edit session (preview → editing)",
  entity: "UI — src/components/views/profile/use-section-edit-session.ts",
  overview:
    "The edit-session machine of the five row sections (Education, Work Experience, Training, Eligibility, Awards) — ONE shared hook; it was copy-pasted six times and could drift (machine pass 2026-11-19). Mutations persist immediately per entry, so there is NO draft state and the unsaved-changes guard does NOT apply here.",
  states: [
    { key: "preview", label: "Read-only preview", description: "Task 41 gate — sections boot read-only; per-section completion rings visible.", initial: true },
    { key: "editing", label: "Editing session", description: "Add/Edit FormDialog (editing row null = add) + delete-confirm per row; each dialog is a nested state of the session." },
  ],
  transitions: [
    { from: "preview", to: "editing", guard: "Edit Profile." },
    { from: "editing", to: "preview", guard: "Done Editing → announceSectionSaved(noun) toast · Cancel → silent (nothing to roll back — entries already saved themselves)." },
  ],
  lawModules: ["src/components/views/profile/use-section-edit-session.ts", "src/components/views/profile/section-mutations.ts (the shared mutation + recovery ladders)"],
  writtenBy: ["section mutations (POST/PUT/DELETE /api/applicant/…)", "POST /api/applicant/profile/clear (wipes the sections)"],
  notes: [
    "The dialog session (open/editing/deleteId) is intentionally INSIDE this machine — openAdd/openRow/reset-on-close are the same law everywhere by construction.",
    "Recovery rides the shared mutations module (2026-11-25c catalog): a FAILED save arms an error toast whose Retry replays the exact same payload via a late-bound ref; a SUCCESSFUL delete arms a 6-second Undo toast that re-POSTs the field-stripped snapshot (delete + recreate is the sanctioned inverse). All five row sections inherit both ladders by construction — keep the window and the words identical if a section ever forks.",
  ],
};

// ── 21. Connection watch (frontend) ─────────────────────────────────────────

export const CONNECTION_WATCH_MACHINE: StateMachineDescriptor = {
  id: "connection-watch",
  title: "Connection watch (ok → offline → recovered)",
  entity: "UI — src/components/connection-watch.tsx (probes /api/health)",
  overview:
    "Browser-side outage sentinel (user QA 2026-11: 'the preview died'). Two failed probes declare offline (pill + 5 s cadence); the first success starts the recovered countdown (3 → 0 → one guarded reload); Cancel or a fresh failure routes back calmly. Deliberately passive while ok.",
  states: [
    { key: "ok", label: "Connected", description: "20 s probe cadence; renders NOTHING (no banners for a working session).", initial: true },
    { key: "offline", label: "Connection lost", description: "Pill 'Connection lost — watching for the server…'; cadence tightens to 5 s." },
    { key: "recovered", label: "Back online", description: "Pill 'Back online — reloading in Ns' with Cancel; the countdown OWNS the transition to ok (a probe may not flip it mid-countdown — the uncancellable-reload bug, fixed)." },
  ],
  transitions: [
    { from: "ok", to: "offline", guard: "≥ 2 consecutive probe failures (foreground return resets the budget)." },
    { from: "offline", to: "recovered", guard: "Probe ok after a real outage — countdown starts." },
    { from: "recovered", to: "offline", guard: "Probe fail during countdown — reload CANCELLED (reloading into a dead server lands on a browser error page)." },
    { from: "recovered", to: "ok", guard: "Cancel tap — no reload, calm cadence resumes · or countdown reaches 0 → one reload." },
  ],
  lawModules: ["src/components/connection-watch.tsx (the in-file state table is the law)"],
  writtenBy: ["GET /api/health probes"],
  notes: [
    "The ref is the machine's live state; `transition` keeps ref and render in lockstep — the ref is never written during render.",
    "2026-11-30 hardening: every probe carries an 8 s deadline (AbortSignal.timeout) — a HUNG probe now counts as a failure instead of freezing the machine on an unresponsive server. Same ladder, honest input.",
  ],
};

// ── 22. PDS intake runner (frontend) ────────────────────────────────────────

export const PDS_INTAKE_RUNNER_MACHINE: StateMachineDescriptor = {
  id: "pds-intake-runner",
  title: "PDS intake runner (idle → uploading → extracting → applying)",
  entity: "UI — src/components/views/profile/pds-upload-card.tsx",
  overview:
    "The client-orchestrated three-step PDS import (upload → extract → auto-apply). The wire contract and runner live in lib/pds-pipeline.ts — the card holds UI wiring only: byte progress for step 1, the phase glue label for steps 2-3, the one-extraction lock, and the Try Again recovery strip.",
  states: [
    { key: "idle", label: "Idle", description: "Dropzone armed; the one-extraction lock may disable it (see below).", initial: true },
    { key: "uploading", label: "Uploading", description: "Multipart POST /api/applicant/documents with real byte progress." },
    { key: "extracting", label: "Extracting", description: "POST /api/applicant/documents/extract — bounded pool of 4 server-side." },
    { key: "applying", label: "Applying", description: "POST /api/applicant/profile/auto-apply — merged extraction into the profile; apply counts returned." },
    { key: "done", label: "Imported", description: "Quality report rendered; the row settles (uploading|processing|error|done row-state ladder drives the per-row caption).", terminal: true },
    { key: "error", label: "Failed", description: "Step threw — Try Again re-arms from idle; lastError keeps the message for the recovery strip.", terminal: true },
  ],
  transitions: [
    { from: "idle", to: "uploading → extracting → applying → done", guard: "runPdsPipeline(steps, onPhase) — the THREE-step runner is the law; a failure at any step lands in error." },
    { from: "error | done", to: "idle", guard: "Try Again / dismiss — a replaced attempt restarts the run; the DOCUMENT row lifecycle (#4) records the outcomes." },
  ],
  derived: [
    { key: "busy", label: "Run in flight", predicate: "phase !== 'idle' — dropzone disabled, slot held." },
    { key: "extractionLocked", label: "One-extraction lock", predicate: "isPdsExtractionLocked(docs) — an EXTRACTED-family PDS document blocks re-import until profile clear resets the sidecars." },
  ],
  lawModules: ["src/lib/pds-pipeline.ts (THE contract module)", "src/components/views/profile/pds-upload-card.tsx"],
  writtenBy: ["POST /api/applicant/documents", "POST /api/applicant/documents/extract", "POST /api/applicant/profile/auto-apply"],
  notes: [
    "The phase vocabulary is the contract type PdsPipelinePhase ('uploading' | 'extracting' | 'applying') — the card's own Phase adds only the resting 'idle'.",
  ],
};

// ── 23. Saved-jobs bookmark store (frontend) ────────────────────────────────

export const SAVED_JOBS_MACHINE: StateMachineDescriptor = {
  id: "saved-jobs",
  title: "Saved-jobs bookmark store (per-job saved ⇄ not)",
  entity: "UI — localStorage 'rmis-frontpage-saved-jobs' (src/lib/use-saved-jobs.ts)",
  overview:
    "Client-only bookmark store shared by the public job explorer and the applicant home pane — one localStorage key, so a job saved in either view shows saved in the other. Sync is dual-channel: the `storage` event for every OTHER tab, and the custom 'rmis-saved-jobs' event for the second mounted view in the SAME document.",
  states: [
    { key: "saved", label: "Saved", description: "Posting id present in the array." },
    { key: "not-saved", label: "Not saved", description: "Absent. Empty array is the initial state (malformed payloads reset to [] — corruption insurance).", initial: true },
    { key: "undo-armed", label: "Undo armed (6 s)", description: "A toggle-OFF arms a 6-second Undo toast (2026-11-25c catalog); expiry is the commit point. The same window, the same words, on all three bookmark surfaces (public explorer, posting detail, applicant home pane)." },
  ],
  transitions: [
    { from: "not-saved", to: "saved", guard: "toggle(id) — persists + dispatches both sync events." },
    { from: "saved", to: "undo-armed", guard: "toggle(id) again — the id leaves the store and the Undo toast opens." },
    { from: "undo-armed", to: "saved", guard: "Undo tap — re-toggle from the toast (the store write is the truth, not the toast)." },
    { from: "undo-armed", to: "not-saved", guard: "6 s expiry — the removal commits." },
  ],
  lawModules: ["src/lib/use-saved-jobs.ts"],
  writtenBy: ["(client only — no server twin, no API)"],
  notes: [
    "Storage-unavailable environments degrade to in-session state (the toggle still works within the document) — deliberate, never throws.",
  ],
};

// ── 24. Login lockout ladder (in-process) ───────────────────────────────────

export const LOGIN_LOCKOUT_LADDER_MACHINE: StateMachineDescriptor = {
  id: "login-lockout-ladder",
  title: "Login lockout ladder (progressive lockout)",
  entity: "UI — in-process bucket Map in src/lib/rate-limit.ts, key `ip:identifier`",
  overview:
    "The brute-force brake on POST /api/auth/login. Five failed sign-ins inside a rolling 15-minute window lock the (ip, identifier) pair for a progressively longer sentence — 1 → 3 → 5 → 10 → 15 → 30 minutes — and the lock LEVEL is remembered after the window lapses, so each successive exhaustion climbs the ladder. A successful sign-in clears the bucket entirely.",
  states: [
    { key: "clean", label: "Clean", description: "No bucket, or cleared by a successful sign-in (clearLoginFailures).", initial: true },
    { key: "accumulating", label: "Accumulating", description: "1–4 failures inside the rolling 15-min window; every failure calls recordLoginFailure. Sign-in still allowed." },
    { key: "locked", label: "Locked (level n)", description: "5 failures reached — checkLoginAllowed returns 429 with retryAfterMinutes for the ladder sentence. The lock level persists after the window lapses (escalation remembered until a success clears it)." },
  ],
  transitions: [
    { from: "clean", to: "accumulating", guard: "First failed credential check (401) — recordLoginFailure." },
    { from: "accumulating", to: "locked", guard: "5th failure inside the window — lock for LOCKOUT_LADDER_MIN[level] minutes, level+1, window resets." },
    { from: "locked", to: "locked", guard: "Retry while locked — 429 again with the remaining minutes; failures during a lock do NOT advance the ladder (the gate refuses before credential checks)." },
    { from: "locked", to: "accumulating", guard: "Lock expires — the window restarts with the escalation level remembered (never resets to level 0)." },
    { from: "accumulating | locked", to: "clean", guard: "Successful sign-in — clearLoginFailures deletes the bucket. ONLY a success clears escalation." },
    { from: "accumulating", to: "accumulating", guard: "Window lapse without a lock (level 0) — the failure count resets to 0 (a quiet attacker restarts from scratch; a locked one does not)." },
  ],
  derived: [
    { key: "retryAfterMinutes", label: "Minutes remaining", predicate: "ceil((lockedUntil - now) / 60000), floored at 1 — carried in the 429 message the sign-in form renders verbatim ('Try again in N minute(s)')." },
    { key: "retryAfterSeconds", label: "Seconds remaining (structured)", predicate: "the same clock in seconds — the 429 carries details { code: 'RATE_LIMITED', retryAfterSeconds } and the sign-in view disables its submit behind a LIVE countdown until the gate lifts (2026-11-25 QA: the error-state button was still clickable, so a locked user could spam it)." },
  ],
  lawModules: ["src/lib/rate-limit.ts (THE law — Bucket map + ladder constants)"],
  writtenBy: ["POST /api/auth/login (failure path → recordLoginFailure; success → clearLoginFailures)"],
  notes: [
    "Process-local by design (documented stopgap): the Map resets on restart, so the ladder does not survive a redeploy. The persisted upgrade (DB-backed buckets) would be a behavior change — not silently adopted.",
    "The unverified-email 403 (EMAIL_NOT_VERIFIED) deliberately does NOT feed the ladder — the password was correct, so a locked-out-of-OTP user can still read the resend affordance without climbing toward a lockout.",
    "The bucket key uses getClientIp's spoof-resistant attribution — CF-Connecting-IP → True-Client-IP → the LAST X-Forwarded-For entry → X-Real-IP (2026-11-25 security pass). The earlier first-XFF caveat is history: first-entry rotation DID evade the ladder behind a proxy, and the fix landed in the law module (lib/api.ts), not silently.",
    "The 429 embeds retryAfterMinutes in the message AND retryAfterSeconds in the details.code RATE_LIMITED signal — the countdown is data, not a hardcoded string; the form arms a live countdown that disables submit (see derived).",
  ],
};

// ── 25. Appearance theme (frontend) ─────────────────────────────────────────

export const APPEARANCE_THEME_MACHINE: StateMachineDescriptor = {
  id: "appearance-theme",
  title: "Appearance theme (light ⇄ dark)",
  entity: "UI — localStorage 'rmis.theme' (src/lib/theme.ts, src/lib/theme-script.ts)",
  overview:
    "The whole-application appearance machine. One localStorage key drives the `.dark` class on <html> (the target of globals.css' token override block) plus the native color-scheme; a pre-paint inline script reads the SAME key before first paint so a saved dark choice never flashes light on reload.",
  states: [
    { key: "light", label: "Light", description: "Default (SSR reads 'light' before hydration; no stored value or an unreadable one falls back here).", initial: true },
    { key: "dark", label: "Dark", description: "The 'Bevel Night' token override — only the semantic CSS variables flip; every consumer follows." },
  ],
  transitions: [
    { from: "light", to: "dark", guard: "setTheme/toggle (Account Settings row, mobile quick toggle) — apply class + colorScheme, persist, broadcast." },
    { from: "dark", to: "light", guard: "setTheme/toggle again — same path." },
  ],
  lawModules: ["src/lib/theme.ts (read/apply/persist/broadcast + useTheme)", "src/lib/theme-script.ts (pre-paint anti-flash script + THE storage key)"],
  writtenBy: ["(client only — Account Settings › Appearance, mobile tab-bar quick toggle)"],
  notes: [
    "Dual-channel sync, same contract as the saved-jobs store (#23): the custom 'rmis:theme' event reaches the second mounted useTheme() instance in the SAME document; the `storage` event reaches every OTHER tab.",
    "Storage-unavailable environments degrade to a session-only theme (apply works, persist silently skips) — never throws.",
  ],
};

// ── 26. Job-form draft continuity (frontend) ────────────────────────────────

export const JOB_FORM_DRAFT_MACHINE: StateMachineDescriptor = {
  id: "job-form-draft",
  title: "Job-form draft continuity (19-field scratchpad)",
  entity: "UI — localStorage 'rmis-jobform-draft:new' | 'rmis-jobform-draft:job-<id>' (recruitment.tsx JobFormDialog)",
  overview:
    "Task 26's promise to HR authors: closing the posting dialog or reloading the page never wipes their input. Every field change lands in localStorage 300 ms after the last keystroke under a per-form key; the draft is restored on open (draft wins over the saved record — the scratchpad IS newer) and cleared ONLY by a successful save.",
  states: [
    { key: "no-draft", label: "No draft", description: "Open prefill falls through to the saved record (edit) or the defaults (new; publish date = today).", initial: true },
    { key: "draft", label: "Draft accumulating", description: "Debounced 300 ms write while the dialog is open — every keystroke updates the pending write." },
    { key: "draft-restored", label: "Draft restored", description: "A later open reads the raw JSON and prefills all 19 fields from it (draft wins over record). An UNREADABLE draft falls through to the record — corruption insurance." },
  ],
  transitions: [
    { from: "no-draft", to: "draft", guard: "Any field change while the dialog is open — 300 ms debounce, then localStorage.setItem." },
    { from: "draft", to: "draft-restored", guard: "Dialog reopened (or page reloaded) — prefill() reads the draft back over the record." },
    { from: "draft | draft-restored", to: "no-draft", guard: "SUCCESSFUL save only — removeItem (the draft is fulfilled; the next open prefills from the saved record)." },
    { from: "draft | draft-restored", to: "draft", guard: "Failed save — the draft KEEPS guarding the input; the error toast explains, nothing is lost." },
  ],
  lawModules: ["src/components/views/recruitment.tsx (JobFormDialog: draftKey + prefill + debounced effect + clear-on-save)"],
  writtenBy: ["POST /api/jobs (create & publish / save as later)", "PATCH /api/jobs/[id] (edit)"],
  notes: [
    "Two key namespaces: 'new' for the create dialog, 'job-<id>' per posting edit — a draft never leaks across forms.",
    "Storage-unavailable environments degrade: the form works, just without drafts (never throws).",
    "Deliberate divergence: the draft wins over the SAVED record on reopen. For an edit dialog that means unfulfilled scratchpad edits resurface — that is the feature (Task 26), not a bug.",
    "Sibling of the personal-info autosave (#19) with a different contract: no unsaved-changes guard consults the draft — the dialog's own Cancel is silent by design (the draft is the rollback).",
  ],
};

// ── 27. Error auto-recovery breaker (frontend) ──────────────────────────────

export const ERROR_AUTO_RECOVERY_MACHINE: StateMachineDescriptor = {
  id: "error-auto-recovery",
  title: "Error auto-recovery breaker (route + shell)",
  entity: "UI — sessionStorage 'rmis.error-autoreset' (error.tsx) + 'rmis.global-error-reload' (global-error.tsx)",
  overview:
    "The crash-recovery machine for both error boundaries. An error may attempt recovery on its own — reset() for a route error, a full reload for a shell crash — but a DETERMINISTIC error must never bounce forever, so the attempts are budgeted: at most 2 inside a sliding window, then the boundary's manual buttons are the only path.",
  states: [
    { key: "armed", label: "Armed", description: "Budget available — the boundary schedules its auto attempt (route: 1.5 s; shell: 2 s) and renders the honest 'Retrying automatically…' line.", initial: true },
    { key: "auto-recovering", label: "Auto-recovering", description: "The scheduled attempt is in flight (the timer owns the move; unmounting cancels it)." },
    { key: "manual-only", label: "Manual-only", description: "Budget exhausted inside the window — no more auto attempts; Try again / Reload / Go home are the only path, exactly as before the breaker existed." },
  ],
  transitions: [
    { from: "armed", to: "auto-recovering", guard: "Error thrown — budget available → stamp the window, schedule the attempt." },
    { from: "auto-recovering", to: "armed | manual-only", guard: "The attempt ran: the app recovered (armed, fresh crash re-arms) or crashed again (budget shrinks)." },
    { from: "armed", to: "manual-only", guard: "Window already holds max attempts — the effect returns without scheduling." },
  ],
  lawModules: ["src/lib/use-auto-recovery.ts (THE shared law — pass 2026-11-24b)", "src/app/error.tsx", "src/app/global-error.tsx"],
  writtenBy: ["(client only — Next.js error boundary mount)"],
  notes: [
    "The two windows are deliberate, named decisions — route 30 s (a re-render is cheap; retry briskly), shell 60 s (a reload is the expensive, disruptive move; pace it). They were copy-pasted constants drifting under a 'same guard' comment until this law module unified them; the keys are unchanged, so budgets already on disk keep working.",
    "Storage-unavailable → the breaker silently stays on the manual path (never throws, never auto-recovers).",
    "The shell boundary now ALSO renders the 'Reloading automatically…' line while its attempt is pending (pass 2026-11-24b) — parity with the route boundary's existing indicator; the crash screen no longer sits silent for 2 s.",
  ],
};

// ── 28. Reset-password view (frontend) ──────────────────────────────────────

export const RESET_PASSWORD_VIEW_MACHINE: StateMachineDescriptor = {
  id: "reset-password-view",
  title: "Reset-password view (missing-token gate → form → done)",
  entity: "UI — src/components/views/reset-password-view.tsx (?token= from the emailed link)",
  overview:
    "The client half of machine #9 (the JWT lifecycle is the server law; this is the view that drives it). The token arrives in the hash; the view gates on its PRESENCE, collects the new password twice, and hands the user back to sign-in. The token is verified BY USING it — a dead/expired/used token surfaces as the server's message and the form stays up.",
  states: [
    { key: "form", label: "Form", description: "Token present — password + confirm with official reward-early field timing.", initial: true },
    { key: "missing-token", label: "Missing token", description: "Empty token param — destructive alert ('This reset link is missing its token') + Back to sign-in; the submit path is unreachable." },
    { key: "busy", label: "Submitting", description: "POST /api/auth/reset-password in flight (StatefulButton loading)." },
    { key: "done", label: "Done", description: "Success alert + toast; a 1.2 s timer navigates to sign-in. Server 400 (wrong-purpose/expired/tampered/used — the ONE shared message, no oracle) keeps the form up with the reason in a toast." },
  ],
  transitions: [
    { from: "form", to: "busy", guard: "Submit with both fields valid (client mirror of the server's 6-char rule)." },
    { from: "busy", to: "done", guard: "201 — the token is consumed server-side (single-use by construction: the stored hash changed)." },
    { from: "busy", to: "form", guard: "400/429 — the form stays; the server's enumeration-safe message renders in the toast." },
    { from: "form", to: "missing-token", guard: "Render-time gate: token param empty (a deep link without the JWT)." },
  ],
  lawModules: ["src/components/views/reset-password-view.tsx"],
  writtenBy: ["POST /api/auth/reset-password (the server law is machine #9)"],
  notes: [
    "No client token pre-validation — deliberately: the ONLY truth about a reset JWT is using it (machine #9's single-use construction), so the view never guesses.",
    "The done-state timer is the exit guard: a slow reader still sees 'Password updated' before the redirect lands.",
  ],
};

// ── 29. Sign-in view (frontend) ─────────────────────────────────────────────

export const SIGN_IN_VIEW_MACHINE: StateMachineDescriptor = {
  id: "sign-in-view",
  title: "Sign-in view (form → verify-gate → role home)",
  entity: "UI — src/components/views/signin-view.tsx",
  overview:
    "The front door of machines #7/#8/#10. Identifier + password submit; the structured 403 EMAIL_NOT_VERIFIED opens the inline OTP panel (the TWIN of #16's otp step — same endpoints, same cooldown law); every failure re-mints the single-use captcha token; success toasts, refreshes the session, and routes to the role home.",
  states: [
    { key: "form", label: "Sign-in form", description: "Identifier (email or username) + password with official reward-early timing; the captcha widget mounts only when GET /api/auth/captcha says this is the public applicant door.", initial: true },
    { key: "submitting", label: "Signing in", description: "POST /api/auth/login in flight (StatefulButton 'Signing in…' cascade)." },
    { key: "verify-gate", label: "Verify email (inline OTP)", description: "Entered ONLY from the structured signal (details.code === EMAIL_NOT_VERIFIED, message-fallback for older builds) — the 6-digit card + resend affordance ride the SAME endpoints and cooldown law as #16; the password was correct so the lockout ladder is untouched (#24)." },
    { key: "done", label: "Signed in", description: "Toast 'Welcome to RMIS' → session refresh → ROLE_HOME route. Terminal for the attempt." },
  ],
  transitions: [
    { from: "form", to: "submitting", guard: "Submit with both fields valid." },
    { from: "submitting", to: "done", guard: "200 — session cookie set (#10); navigate(ROLE_HOME[role])." },
    { from: "submitting", to: "form", guard: "Any failure — the server message renders in the form-level error line (429 lockouts included: the structured RATE_LIMITED signal arms a live countdown that disables submit — #24's derived law); the captcha token re-mints (single-use)." },
    { from: "submitting", to: "verify-gate", guard: "403 EMAIL_NOT_VERIFIED — the inline OTP panel opens with the identifier remembered." },
    { from: "verify-gate", to: "form", guard: "Verify ok → auto sign-in attempt (6 s captcha wait, then the 'verified — sign in again' fallback message)." },
  ],
  lawModules: ["src/components/views/signin-view.tsx"],
  writtenBy: ["POST /api/auth/login", "POST /api/auth/verify-otp", "POST /api/auth/resend-otp"],
  notes: [
    "The inline OTP panel is the twin implementation of #16's otp step (parallel code, same endpoints + cooldown law) — keep them mirror-equal, the same recorded rule as #5's client/server completion twins. Unifying them into one hook is a sanctioned refactor, not a drift fix.",
    "Forgot-password lives here as a sub-session (dialog ladder, enumeration-safe success) — the server law is #9, the view machine is #28's sibling.",
    "Every client gate is convenience; the login route re-runs the whole ladder server-side (#24 gate → captcha → credentials → blocked → confirmed → intranet, in that fixed order).",
  ],
};

// ── 30. Profile wizard navigation guard (frontend) ──────────────────────────

export const PROFILE_WIZARD_NAV_MACHINE: StateMachineDescriptor = {
  id: "profile-wizard-nav",
  title: "Profile wizard navigation guard (7 sections + unsaved confirm)",
  entity: "UI — src/components/views/profile-view.tsx",
  overview:
    "The wizard navigation that #19/#20/#5 live inside. Section switches (1–7) and the portal exit route through two gates: the unsaved-changes confirm (any live edit session reports dirty) and the MOM character-reference forward gate (Education is unreachable until the SAVED profile has a named reference). A pending navigation is remembered while the dialog waits.",
  states: [
    { key: "navigating", label: "Section N + PI sub-part", description: "The wizard's resting state: active section 1–7; section 01 additionally holds the identity|address|legal|references sub-part. Sub-part switches inside 01 NEVER hit the guard (the draft lives in the mounted section).", initial: true },
    { key: "guard-pending", label: "Guard dialog open", description: "hasUnsaved && a navigation was requested — pendingNav remembers the destination (a section number or 'home') until the applicant chooses; leaving the dialog open forever is legal." },
    { key: "blocked-forward", label: "Forward-gated (references)", description: "Toast: at least one named Character Reference is required before Education (MOM 2026-10-13). Derived from the SAVED profile, never the draft — the gate lifts the moment a save lands." },
  ],
  transitions: [
    { from: "navigating", to: "blocked-forward", guard: "requestSection(n>1) while the saved profile lacks a named reference — toast + stay." },
    { from: "navigating", to: "guard-pending", guard: "requestSection/requestPortalExit while hasUnsaved — the dialog opens, destination parked." },
    { from: "guard-pending", to: "navigating", guard: "Confirm leave — pendingNav executed (changeSection or navigate('home')), the unsaved flag reset as the section unmounts." },
    { from: "guard-pending", to: "navigating", guard: "Stay editing — the dialog closes, pendingNav discarded, the draft untouched." },
    { from: "navigating", to: "navigating", guard: "Unguarded moves: backward switches, sub-part swaps, any navigation while nothing is dirty." },
  ],
  lawModules: ["src/components/views/profile-view.tsx (requestSection / requestPortalExit / confirmLeave + the dialog)"],
  writtenBy: ["(client only — no server twin; the gates consult #19's derived unsaved predicate and the saved profile)"],
  notes: [
    "This machine is the interposer the registry previously left unowned: #19 owns the autosave ladder whose unsaved predicate FEEDS the guard, #20 owns the row-section sessions, #5 owns completion — but the wizard's own navigation law (pendingNav memory, flag reset on unmount, forward gate) lives here and only here.",
    "The character-reference gate reads the SAVED record on purpose: an in-progress draft must not unlock navigation the server would refuse at apply time.",
    "The portal exit ('Return to Portal') is a navigate('home') — the hash-router view machine (#14) takes over after the guard releases.",
  ],
};

// ── 31. Avatar upload (frontend) ────────────────────────────────────────────

export const AVATAR_UPLOAD_MACHINE: StateMachineDescriptor = {
  id: "avatar-upload",
  title: "Avatar upload (instant-apply replace/delete)",
  entity: "UI — src/components/views/profile/profile-photo-card.tsx",
  overview:
    "The account-photo machine (Account Settings › Profile photo). Pick → the upload starts IMMEDIATELY (the old instant-apply contract — no Save step); the preview swaps to the picked file at once; success clears the pick and refreshes profile + session truth so every people surface reconciles; failure keeps the pick as the preview (honest about what was chosen) with the reason in the alert.",
  states: [
    { key: "saved", label: "Saved photo on file", description: "avatarUrl from the profile (or none — the empty state is the icon). X deletes the server document when avatarDocId exists.", initial: true },
    { key: "uploading", label: "Uploading", description: "busy='upload' — the card is disabled, the photo stays visible under the spinner (the swap never reads as a flash of empty)." },
    { key: "removing", label: "Removing", description: "busy='remove' — DELETE the avatar document; avatarPath clears in the same transaction (#4's replace semantics)." },
    { key: "picked-failed", label: "Pick kept (failed)", description: "Upload failed — the picked file STAYS as the preview and the API/hook error renders in the alert; X discards the pick and falls back to the saved photo." },
  ],
  transitions: [
    { from: "saved", to: "uploading", guard: "Pick/drop a valid file (size/type pre-validated by the upload hook) — uploadFile starts." },
    { from: "uploading", to: "saved", guard: "201 — freshUrl instant-feedback override engages, pick cleared, onUpdated() (profile refetch + session refresh) lands, then the override drops once the NEW avatarDocId is confirmed." },
    { from: "uploading", to: "picked-failed", guard: "Upload error — the pick stays, the alert explains." },
    { from: "picked-failed", to: "saved", guard: "X (discard) — removeFile; or re-pick a different file → uploading." },
    { from: "saved", to: "removing", guard: "X with no pick and avatarDocId present." },
    { from: "removing", to: "saved", guard: "Deleted — freshUrl cleared, onUpdated() lands." },
  ],
  derived: [
    { key: "freshUrl", label: "Instant-feedback override", predicate: "set only by a completed upload, dropped ONLY after the refresh lands — a failed refresh can never enable deleting a stale docId (the preview keeps showing what was actually saved)." },
  ],
  lawModules: ["src/components/views/profile/profile-photo-card.tsx"],
  writtenBy: ["POST /api/applicant/documents (category=PROFILE_PICTURE — replace semantics)", "DELETE /api/applicant/documents/[id] (avatarPath sync)"],
  notes: [
    "The replace/delete ride document category PROFILE_PICTURE — the row lifecycle belongs to machine #4; this machine owns the PICK ⇄ SAVED ⇄ busy session around it.",
    "busy is a single ladder value ('upload' | 'remove' | null) — the pick and the saved photo can never coexist in a busy state; X's meaning (discard vs delete) follows from which one is on screen. The profile hero (profile-hero.tsx) is a SECOND live instance of this exact contract (its header comment says so) with a plainer boolean busy — a change to one twin is a change to the contract; check the other (2026-11-25c catalog).",
    "One of THREE upload orchestrations (with #22 PDS intake and #32 attachments) — deliberately separate runners (different progress semantics and failure contracts), noted for a future shared runner, not silently unified.",
  ],
};

// ── 32. Documentary attachment upload (frontend) ────────────────────────────

export const DOCUMENT_ATTACH_UPLOAD_MACHINE: StateMachineDescriptor = {
  id: "document-attach-upload",
  title: "Documentary attachment upload (sequential run + failed strip)",
  entity: "UI — src/components/views/profile/documents-section.tsx (Profile §07)",
  overview:
    "The generic documentary uploader behind the six requirement slots: a multi-file pick runs SEQUENTIALLY (SQLite-safe, one POST at a time) with true byte progress pinned to the originating slot; every failure lands in a persistent failed-strip (toasts are ephemeral — the strip is the durable voice) where Try Again replays the SAME file into its slot.",
  states: [
    { key: "idle", label: "Idle", description: "No run in flight; the failed strip may still hold parked files.", initial: true },
    { key: "uploading", label: "Uploading (file i/N, pct)", description: "uploading = { category, name, pct } — the slot's drawer pins open for the transfer regardless of the accordion state; per-file client pre-validation (extension allowlist + 10 MB) mirrors the server." },
    { key: "failed-strip", label: "Failed strip populated", description: "FailedItem[] — parked file + slot category + the reason; persists until resolved or dismissed; Try Again removes the item and replays attachFiles for that file." },
  ],
  transitions: [
    { from: "idle", to: "uploading", guard: "Files picked into a slot — the sequential run starts (one POST at a time)." },
    { from: "uploading", to: "idle", guard: "Run complete — success toasts + onChanged() refresh; failures moved into the strip." },
    { from: "failed-strip", to: "uploading", guard: "Try Again on one item — replay that file into its slot's category." },
    { from: "failed-strip", to: "idle", guard: "Dismiss (per item) — the parked entry is dropped deliberately (nothing is uploaded)." },
  ],
  derived: [
    { key: "slotBusy", label: "Slot transfer pinned", predicate: "uploading?.category === slot — forces that accordion drawer open mid-transfer." },
  ],
  lawModules: ["src/components/views/profile/documents-section.tsx (attachFiles + the failed strip are the law)"],
  writtenBy: ["POST /api/applicant/documents (per file; rows settle under machine #4)"],
  notes: [
    "Distinct from #22 (PDS intake runner owns the extraction/auto-apply pipeline) and #31 (avatar owns instant-apply replace): same POST endpoint, three different client contracts — the runners are deliberately separate; a future shared upload runner is the sanctioned refactor.",
    "The failed strip is the honesty contract: a multi-file pick never silently swallows failures — 'nothing was lost, try again below'.",
    "Deletion has its own tiny ladder (deleteTargets → confirm dialog → deleting gate) — component-local, below the registry bar; noted here because it mutates machine #4 rows.",
  ],
};

// ── 33. Hash-param sub-states (frontend) ────────────────────────────────────

export const HASH_PARAM_SUBSTATES_MACHINE: StateMachineDescriptor = {
  id: "hash-param-substates",
  title: "Hash-param sub-states (?tab=, ?status=, ?job=, ?id=)",
  entity: "UI — location.hash query params consumed by views (generalizes #14's job-detail precedent)",
  overview:
    "The URL-params-are-the-truth rule beyond the view dispatch itself: the registered views derive their working sub-state from hash params and RE-SYNC on every param change (deep links from the notifications panel, command center, analytics and the dossier surfaces all speak it). Invalid or unknown params fall back to the view's role-appropriate default — never a broken screen.",
  states: [
    { key: "settings-tab", label: "Settings ?tab=", description: "Role-scoped vocabulary (admin default 'audit', evaluator default 'email'); a param outside the role's tabs falls back to the default; navigation writes back via navigate('settings', { tab })." },
    { key: "job-workspace-tab", label: "Job workspace ?tab=", description: "overview | pipeline | candidates (default overview) on #/job?id=<id>&tab=; an unknown tab falls back to overview." },
    { key: "candidates-status", label: "Candidates ?status=", description: "all | complete | incomplete (default all); the filter re-syncs reactively since the state-registry pass — the deep link was mount-only before." },
    { key: "job-detail", label: "Job ?job=<id>", description: "#14's canonical deep link to a posting — listed here so the registry's one precedent stops being folklore." },
    { key: "dossier-id", label: "Dossier ?id=<applicationId>", description: "THE STAFF DOSSIER DEEP LINK (registered 2026-11-30a — the family grew to three instances after the 2026-11-28a freeze): #/candidate?id= (candidate detail; invalid → empty state + navigate back to candidates), #/evaluator-review?id= (the review workspace; invalid → 'No application selected' + navigate to review-queue), #/ai-screening?id= (the screening workspace's selectedId — seeded at mount, RE-ASSERTED on every hash change so deep links stay live without a remount, and the selected row's page follows). Writers span five surfaces: review-workspace, ai-screening, command-center, job-workspace, candidate-detail — the params-are-truth contract, dossier edition." },
  ],
  transitions: [
    { from: "*", to: "*", guard: "Param change → the view re-derives its sub-state from the hash (params are the truth, not a mount-time seed); in-view writes go through navigate(view, params) so the URL stays canonical." },
  ],
  lawModules: ["src/components/views/settings.tsx", "src/components/views/job-workspace.tsx", "src/components/views/candidates.tsx (the reactive ?status= effect)", "src/components/views/candidate-detail.tsx", "src/components/views/review-workspace.tsx", "src/components/views/ai-screening.tsx (the ?id= selection effect)", "src/lib/router.ts (navigate + param parsing)"],
  writtenBy: ["notifications-panel.tsx deep links", "command-center.tsx deep links", "analytics.tsx deep links", "review-workspace.tsx / ai-screening.tsx / candidate-detail.tsx / job-workspace.tsx (the ?id= writers)", "in-view tab/filter writes"],
  notes: [
    "One descriptor for the CLASS, deliberately: the views share one contract ('params are the truth on every render'), each with a small closed vocabulary and a default fallback. Registering near-identical machines per view would bury the atlas in noise.",
    "Scoping boundary: this covers PARAM-DRIVEN state that survives reload and is spoken by cross-surface deep links — component-local filter chips without a URL twin remain ephemera per the header's scoping rule.",
    "Aliases and the view dispatch itself belong to #14 — this machine starts where that one's registry entry ends.",
    "2026-11-30a: the three ?id= instances were swept in by the post-deploy alignment pass — they had gone implicit after the 2026-11-28a freeze (the screening workspace's 2026-11-30 build added the third) despite five cross-surface writers already speaking them.",
  ],
};

// ── 34. Security incident lifecycle (2026-11-25 security pass) ─────────────

export const SECURITY_INCIDENT_MACHINE: StateMachineDescriptor = {
  id: "security-incident",
  title: "Security incident lifecycle (detections ledger)",
  entity: "SecurityIncident.status — fingerprint-keyed ledger (ruleId:sourceIp:identifier)",
  overview:
    "The correlation engine's ledger. A STATELESS detection pass (lib/detection.ts — 8 behavioral rules over the auth surface's audit events, 24h window, 5000-event scan cap) merges its findings into persisted incidents BY FINGERPRINT: one row per behavioral pattern, not one per event. Admin decisions live on the row: notes, responses trail, and the three statuses. The pass is recomputed on every incidents GET — persistence is where the state lives.",
  states: [
    { key: "OPEN", label: "Open", description: "A detected behavioral pattern not yet handled. Every subsequent detection pass refreshes counts, evidence, targets and windows (max-merge); severity can only escalate.", initial: true },
    { key: "ACKNOWLEDGED", label: "Acknowledged (Handled)", description: "An operator has seen this and is dealing with it — recorded with author + timestamp. The row KEEPS refreshing from future passes and keeps rendering (with a Handled badge); it is awareness, not silencing." },
    { key: "DISMISSED", label: "Dismissed (silenced)", description: "The pattern is judged expected/benign. persistIncidents SKIPS dismissed fingerprints, so the pass cannot re-surface this row while it lives. The row persists only to keep the fingerprint silenced; it is hidden from the active list but reviewable (and reversible) in the Dismissed section." },
  ],
  transitions: [
    { from: "(none)", to: "OPEN", guard: "A detection pass finds a pattern whose fingerprint has no row — create. Concurrent passes race the create; the loser's upsert is swallowed (catch)." },
    { from: "OPEN | ACKNOWLEDGED", to: "OPEN | ACKNOWLEDGED (refresh)", guard: "Every GET /api/admin/audit-logs/incidents re-runs the pass and max-merges: counts/severity only escalate, evidence merges to the 50 freshest event ids, firstSeenAt widens backwards, lastSeenAt forwards. DISMISSED rows are skipped entirely." },
    { from: "OPEN", to: "ACKNOWLEDGED", guard: "POST action 'acknowledge' (ADMIN · admin/audit-logs — role-policy maps this route ADMIN). Appends to the responses trail and writes SECURITY_INCIDENT_UPDATED to the audit trail." },
    { from: "OPEN | ACKNOWLEDGED", to: "DISMISSED", guard: "POST action 'dismiss' (ADMIN · admin/audit-logs). Silences the fingerprint — an admin decision that outlives detection passes. Audited." },
    { from: "DISMISSED", to: "(row deleted)", guard: "POST action 'reopen' ('Re-enable' in the Dismissed section). DELETES the ledger row so the fingerprint can fire again on the next pass — the sanctioned undo for a wrong dismissal. Audited." },
    { from: "*", to: "* (trail)", guard: "note — appends an investigation note (author + text) and a responses entry; never changes status. All actions whitelisted by zod; nothing else passes." },
  ],
  derived: [
    { key: "severity", label: "Escalated severity", predicate: "max(detected severity, stored severity) by rank low<medium<high<critical — a downgrade can never erase an observed escalation." },
    { key: "successCount", label: "They-got-in signal", predicate: "count of LOGIN_SUCCESS events inside the incident window — >0 renders the destructive 'the source got in' advisory." },
    { key: "blocked", label: "Source blocklist verdict", predicate: "sourceIp ∈ active BlockedIp rows (machine #35) — renders the Blocked badge and swaps Block source ⇄ Unblock source." },
  ],
  lawModules: ["src/lib/detection.ts (runDetectionPass + persistIncidents — THE law)", "src/app/api/admin/audit-logs/incidents/route.ts (the response surface)", "src/components/views/audit-panel.tsx (IncidentRow gates + Dismissed section)"],
  writtenBy: ["GET /api/admin/audit-logs/incidents (pass + merge)", "POST /api/admin/audit-logs/incidents (acknowledge | dismiss | reopen | note | block-source | unblock-source)"],
  notes: [
    "Fingerprints: BRUTE_FORCE:ip:ident · CREDENTIAL_STUFFING:ip · PASSWORD_SPRAYING:ip · DISTRIBUTED_LOGIN:ident (NO sourceIp — the one source-less rule; its Review-source button is absent by design) · BOT_TRAFFIC:ip · RESET_ABUSE:ip · SUSPICIOUS_SUCCESS:ip:successEventId · STAFF_DOOR_PROBE:ip:day.",
    "Source-scoped rules exclude intranet sources (staff networks have their own noise); identifier-scoped rules (distributed login) accept loopback rows.",
    "Evidence caps are honesty budgets, not loss: 50 freshest evidence event ids, 12 targets, 5000-event scan per pass — the full series stays queryable in the ledger itself.",
    "Thresholds are deliberately conservative — the engine identifies BEHAVIORAL patterns, never labels every failed login (lib reviewer directive).",
  ],
};

// ── 35. Source blocklist (2026-11-25 security pass) ────────────────────────

export const SOURCE_BLOCKLIST_MACHINE: StateMachineDescriptor = {
  id: "source-blocklist",
  title: "Source blocklist (Phase 4 automated response)",
  entity: "BlockedIp.ip + a 30s in-process verdict cache",
  overview:
    "The cut-off switch an administrator (or a future automated rule) can apply to an attacking source. The block is enforced in handleApi BEFORE any handler runs — a blocked source never reaches application code — and the block itself lives on the immutable trail: blocking/unblocking writes SECURITY_SOURCE_* audit events, refused requests write SOURCE_BLOCKED (throttled so a flooding attacker cannot balloon the log with the evidence of their own blocking).",
  states: [
    { key: "unblocked", label: "Unblocked", description: "No BlockedIp row (or expired row already lazily dropped). Requests flow. The ABSENT state is the normal state — the list is the exception.", initial: true },
    { key: "blocked", label: "Blocked", description: "Row present, unexpired. Every API request from the IP returns a bare 403 (JSON error body) before requireRouteAccess burns a lookup; the refusal audits SOURCE_BLOCKED at most once per IP per 5 minutes." },
    { key: "expired", label: "Expired", description: "Row present with expiresAt in the past — treated as unblocked and lazily DELETED at the next read (no sweeper process; expiry is enforced by reads)." },
  ],
  transitions: [
    { from: "unblocked", to: "blocked", guard: "blockSource — incident action 'block-source' (or Settings › Blocked Sources, or a future automated rule). GUARDS: intranet/loopback sources are REFUSED (an operator who blocks ::1 or the office range would cut off the staff door); a source matching the REQUESTER's own session IP is refused without confirmSelfBlock — the UI's warning dialog sets it, so cutting off your own access is always a conscious, confirmed act. Writes SECURITY_SOURCE_BLOCKED." },
    { from: "blocked", to: "blocked", guard: "Re-block (upsert) refreshes reason/createdBy/expiresAt — the reason carries ruleId + top targets; invalidates the 30s cache for that IP." },
    { from: "blocked", to: "expired", guard: "expiresAt passes (optional field — blocks default to reviewable-forever, never permanent-by-default)." },
    { from: "expired", to: "unblocked", guard: "Lazy drop on the next isIpBlocked/list read." },
    { from: "blocked | expired", to: "unblocked", guard: "unblockSource ('Unblock source' on the incident, or Settings › Blocked Sources) — deletes the row, writes SECURITY_SOURCE_UNBLOCKED, invalidates the cache." },
  ],
  derived: [
    { key: "cacheVerdict", label: "30s cache verdict", predicate: "Map<ip, {blocked, checkedAt}> — one DB query per IP per 30s max on the EVERY-request hot path." },
    { key: "refusalThrottle", label: "Refusal log throttle", predicate: "at most one SOURCE_BLOCKED audit event per IP per 5 minutes." },
  ],
  lawModules: ["src/lib/ip-blocklist.ts (THE law)", "src/lib/api.ts (the enforcement chokepoint — handleApi Phase 4 gate)", "src/app/api/admin/audit-logs/incidents/route.ts (the incident actions)", "src/app/api/admin/blocklist/route.ts (Settings › Blocked Sources management)", "src/components/views/blocked-sources-panel.tsx (the management UI)"],
  writtenBy: ["POST /api/admin/audit-logs/incidents (block-source | unblock-source)", "POST/DELETE /api/admin/blocklist (manual block | unblock)", "lazy expiry on read"],
  notes: [
    "Fail-OPEN on a DB blip: a blip must never lock the system door (isIpBlocked catches and returns not-blocked).",
    "Permanent lockout is deliberately ABSENT — blocks are reviewable and default-unexpired-but-reversible; an attacker can weaponize permanent blocks to DoS legitimate users behind the same NAT (lib reviewer directive).",
    "The gate covers API routes (handleApi); page shells may still render but every data route 403s — an attacker gets an empty app with no data.",
    "The refused request still writes its audit trail (throttled) — the block itself is evidence on the same immutable log.",
    "The SELF-BLOCK gate (2026-11-25): both doors into the blocklist (incidents + Settings › Blocked Sources) refuse a target matching the requester's own resolved session IP unless confirmSelfBlock rides the write — the warning dialog sets it. The incidents GET also returns viewerIp so the UI marks 'this attacker is you' before the click.",
    "The CLIENT half of this gate is machine #54 (the blocked-source latch): lib/client.ts matches the verbatim refusal envelope and latches, and every affected surface renders the Security Enforcement Notice (#55's cascade) instead of bare refusal copy.",
    "The BLOCK shortcut now CONFIRMS for every source (machine #56, 2026-11-28): the Audit Log row menu and the Detections panel arm the shared confirm gate before blockSource — self sources keep the lockout warning and confirmSelfBlock inside the same dialog. Unblock stays one-click: the rescue-path law.",
  ],
};

// ── 36. IP intel cache (2026-11-25 security pass) ──────────────────────────

export const IP_INTEL_CACHE_MACHINE: StateMachineDescriptor = {
  id: "ip-intel-cache",
  title: "IP intel resolution cache",
  entity: "IpIntel row per ip (lib/ip-intel.ts)",
  overview:
    "Where every audit-row and incident IP becomes a PLACE and a NETWORK VERDICT (country/city, ISP/ASN, datacenter/proxy flags). Two sources: LOCAL classification for intranet/loopback/link-local/CGNAT ranges (staff logins never leave the network boundary to be labeled) and CACHED public lookups (ip-api.com http primary → ipwho.is https fallback, 4s timeout each).",
  states: [
    { key: "unknown", label: "Unknown", description: "No cache row. Callers render 'unknown' — the API never waits on a first lookup to answer.", initial: true },
    { key: "resolved", label: "Resolved", description: "Cached geo/ISP/flags row, age < 30 days — served from the table, no upstream call. Private/intranet IPs resolve here by LOCAL classification only (never externally queried)." },
    { key: "unavailable", label: "Unavailable (tombstone)", description: "Both upstreams failed or timed out — an 'unavailable' tombstone row is written so a dead upstream is retried at most every 30 minutes instead of on every page load." },
  ],
  transitions: [
    { from: "unknown", to: "resolved", guard: "First public lookup succeeds (primary → fallback). Concurrent lookups for the same IP dedup through an inflight map; batch enrichment walks 4 workers." },
    { from: "resolved", to: "resolved", guard: "age < SUCCESS_TTL (30 days) — cache hit, no upstream call." },
    { from: "resolved", to: "resolved (re-resolve)", guard: "age ≥ 30 days — ONE re-resolve, row refreshed (freshness, not thrash)." },
    { from: "unknown | stale", to: "unavailable", guard: "Both upstreams fail/timeout (4s AbortController each) — tombstone written, no helper ever throws." },
    { from: "unavailable", to: "resolved", guard: "tombstone age ≥ TOMBSTONE_TTL (30 min) — retry permitted; inside the window the tombstone is served so a dead upstream stays quiet." },
  ],
  derived: [
    { key: "isPrivate", label: "Intranet verdict", predicate: "RFC1918/loopback/CGNAT/link-local/IPv6-ULA ranges — classified LOCALLY, zero external calls; staff attribution never crosses the boundary." },
  ],
  lawModules: ["src/lib/ip-intel.ts (THE law)", "src/app/api/admin/audit-logs/route.ts + intel/route.ts + incidents/route.ts (consumers via enrichIps)"],
  writtenBy: ["enrichIps/enrichIp on the audit surfaces"],
  notes: [
    "Fire-and-forget friendly: every fetch has an AbortController timeout; NO helper ever throws — callers render 'unknown' and the API stays healthy.",
    "Geography is NETWORK registration, not a person's location — the dossier UIs say so; an IP is never a person (detection directive).",
    "Cache-freshness triage lives in ONE reader (resolveIp): fresh success (30d), tombstone (30min), else lookup. The TTLs are the only tuning knobs.",
  ],
};

// ── 37. Generic rate-limit windows (2026-11-25c completeness audit) ────────

export const RATE_LIMIT_WINDOWS_MACHINE: StateMachineDescriptor = {
  id: "rate-limit-windows",
  title: "Generic sliding-window rate limiter",
  entity: "UI — in-process timestamp arrays in src/lib/rate-limit.ts (the `generic` Map), one key per door",
  overview:
    "The count-only sibling of #24 (which escalates; this one does not). consumeRateLimit keeps a rolling window of timestamps per key; the Nth hit inside the window is refused with a 429 + retryAfterMinutes computed from the OLDEST surviving timestamp. Eviction happens on read — no sweeper process. Process-local stopgap, same as #24.",
  states: [
    { key: "allowed", label: "Allowed", description: "Fewer than `limit` hits inside the window — the request proceeds and its timestamp joins the array.", initial: true },
    { key: "throttled", label: "Throttled", description: "Limit reached — 429 with retryAfterMinutes; the refused request appends NO timestamp (refusals never extend the sentence)." },
  ],
  transitions: [
    { from: "allowed", to: "allowed", guard: "Each allowed hit appends a timestamp; expired ones are filtered on every read." },
    { from: "allowed", to: "throttled", guard: "The window already holds `limit` timestamps — ApiError 429." },
    { from: "throttled", to: "allowed", guard: "The oldest timestamp ages past windowMs — the next read frees a slot." },
  ],
  derived: [
    { key: "doors", label: "The 8 named doors", predicate: "register:<ip> 5/1h · otp-verify:<ip>:<id> 10/10min · otp-resend:<ip>:<id> 3/10min · pwreset:<ip> 5/15min · pwreset-finish:<ip> 10/15min · contact:<ip> 3/15min · direct-email:<user> 20/10min · contact-reply:<user> 20/10min." },
  ],
  lawModules: ["src/lib/rate-limit.ts (consumeRateLimit — THE law)"],
  writtenBy: ["POST /api/auth/register", "POST /api/auth/verify-otp", "POST /api/auth/resend-otp", "POST /api/auth/forgot-password", "POST /api/auth/reset-password", "POST /api/contact", "POST /api/evaluator/applications/[id]/email", "POST /api/admin/contact-requests/reply"],
  notes: [
    "Distinct from #24: no escalation ladder, no remembered level — a pure per-key count. The login lockout is the ONLY limiter that remembers.",
    "Process-local by the same documented stopgap as #24 (resets on restart) — a DB-backed window would be a behavior change, not silently adopted.",
  ],
};

// ── 38. MQR / requirements-report verdict ladder ────────────────────────────

export const MQR_VERDICT_MACHINE: StateMachineDescriptor = {
  id: "mqr-verdict",
  title: "MQR requirements-report verdict ladder (derived, never persisted)",
  entity: "derived per request — RequirementsReport.verdict (lib/requirements.ts) → binary MQR projection (lib/mqr.ts)",
  overview:
    "The qualification ladder under every evaluation and the apply gate itself. Per-dimension checks (education, eligibility, work experience, training) each resolve MET | NOT_MET | NOT_REQUIRED | REVIEW; the report folds the non-exempt checks into one of five verdicts; verifyMqr projects that onto the binary Meets / Does-not-meet wire verdicts the apply route enforces. There is NO verdict column — recomputation from the credential snapshot is the only storage.",
  states: [
    { key: "ALL_MET", label: "Qualified", description: "Every non-exempt check MET — Meets. Variant ok.", initial: true },
    { key: "PARTIAL", label: "Partial", description: "Some met, some not (or REVIEW mixed with NOT_MET) — Meets (the binary gate passes) with the ledger flagging gaps. Variant warn." },
    { key: "NONE_MET", label: "Not Shortlisted", description: "No non-exempt check met and none ambiguous — Does not meet; the apply route 400s with details.mqrResults. Variant bad.", terminal: true },
    { key: "NEEDS_REVIEW", label: "Verify", description: "REVIEW present without NOT_MET — Meets (REVIEW always passes the gate: an applicant is never blocked on an unparseable requirement) and stays flagged for manual verification. Variant neutral." },
    { key: "NO_REQUIREMENTS", label: "No reqs", description: "Every dimension NOT_REQUIRED (the posting publishes no standards) — nothing to fail. Variant neutral." },
  ],
  derived: [
    { key: "check-vocabulary", label: "Per-check states", predicate: "MET | NOT_MET | NOT_REQUIRED | REVIEW — REVIEW is the deliberate 'unparseable standard' escape hatch, never a fail." },
    { key: "binary", label: "MQR wire projection", predicate: "NONE_MET → Does not meet; every other verdict → Meets (mqr.ts maps the report; MQR_MEETS/MQR_FAILS are the wire strings)." },
  ],
  lawModules: ["src/lib/requirements.ts (buildRequirementsReport — THE derivation)", "src/lib/mqr.ts (verifyMqr binary projection)", "src/lib/verdict.ts (chip/variant/caption table)"],
  writtenBy: ["(computed — no writer; consumed by POST /api/jobs/apply + verify-mqr, the evaluator queue and the review dossier)"],
  notes: [
    "NEEDS_REVIEW keeps the neutral variant deliberately (verdict.ts header — the old substring matcher assigned it; a warn flip is a one-line change THERE, which is the point of the table).",
    "Machine #1 lists verdict.ts among its law modules for the wiring, but THIS ladder is the verdict vocabulary — the pipeline stages and these verdicts are different machines (2026-11-25c split).",
  ],
};

// ── 39. Division scope gate ─────────────────────────────────────────────────

export const DIVISION_SCOPE_MACHINE: StateMachineDescriptor = {
  id: "division-scope",
  title: "Division scope gate (officer view scoping)",
  entity: "User.division (dynamic roles only) → divisionScopeFor(user): string | null",
  overview:
    "The 2026-11-25 officer-scoping law: a DYNAMIC role with User.division set sees ONLY its division's postings and the applications/applicants behind them; a null division means oversight of ALL divisions (the Executive Director's default). System tiers are NEVER scoped — the column is inert data on ADMIN/EVALUATOR. One pure resolver, one shared filter vocabulary, applied right after requireRouteAccess.",
  states: [
    { key: "oversight", label: "Oversight (null)", description: "Scope null — every division. System tiers always; dynamic roles with an unset division.", initial: true },
    { key: "scoped", label: "Scoped to <code>", description: "PMD | FAD | ATD | TDD | TSD | AMMRDD | PERDD — lists narrow to the division's postings; an out-of-scope SINGLE record 404s (existence never leaks); document bytes refuse." },
  ],
  transitions: [
    { from: "oversight", to: "scoped", guard: "ADMIN · PATCH /api/admin/users/[id] sets division (validated DIVISION_CODES)." },
    { from: "scoped", to: "oversight", guard: "ADMIN · the same PATCH clears division." },
  ],
  derived: [
    { key: "public-bypass", label: "Public door bypass", predicate: "public=1 requests skip the scope — public data is public; the scope narrows STAFF surfaces only." },
  ],
  lawModules: ["src/lib/division-scope.ts (THE law — resolver + shared Prisma filters)"],
  writtenBy: ["PATCH /api/admin/users/[id] (assign/clear division)"],
  notes: [
    "Enforcement surfaces: evaluator queue/dossier (404 camouflage), bulk-status, the jobs list filter, admin stats narrowing, and files/* byte refusal — all read the ONE resolver so they cannot disagree.",
    "A scope, not a lifecycle: machine #7 owns role/blocked/confirmed; this owns WHAT the session may see. Recorded separately (2026-11-25c) so neither descriptor overreaches.",
  ],
};

// ── 40. Health probe ladder ─────────────────────────────────────────────────

export const HEALTH_PROBE_MACHINE: StateMachineDescriptor = {
  id: "health-probe",
  title: "Health probe ladder (GET /api/health)",
  entity: "derived per probe — 200/503 + status field (no storage)",
  overview:
    "The deployment runbook's contract. One public GET resolves three verdicts from a database SELECT 1 plus the email-provider configuration check. The audit 2026-10-22 lesson lives here: a misconfigured email relay used to downgrade SILENTLY to the mock provider (OTP mail vanishing with no error anywhere) — the probe now surfaces it before staff rely on the relay.",
  states: [
    { key: "healthy", label: "Healthy (200)", description: "SELECT 1 ok AND the email check ok — checks: { app, database, email } all green.", initial: true },
    { key: "degraded", label: "Degraded (503)", description: "DB ok, email misconfigured: the middleware provider without EMAIL_MIDDLEWARE_URL, or the mock provider in production. Sends would silently drop — the runbook curl must catch it." },
    { key: "unhealthy", label: "Unhealthy (503)", description: "SELECT 1 threw — the database is unreachable; the email verdict is reported alongside for triage." },
  ],
  transitions: [
    { from: "healthy | degraded | unhealthy", to: "healthy | degraded | unhealthy", guard: "Every probe recomputes from live conditions — no persistence, no hysteresis." },
  ],
  derived: [
    { key: "client-blind-spot", label: "connection-watch blind spot", predicate: "ANY HTTP response counts as 'reachable' client-side (machine #21) — a 503 degraded/unhealthy body still satisfies the outage sentinel by design; the two machines measure different truths (network vs application)." },
  ],
  lawModules: ["src/app/api/health/route.ts (THE law)"],
  writtenBy: ["GET /api/health (public — the deployment runbook's health curl)"],
  notes: [
    "Public and keyless by design: it leaks only ok/misconfigured/degraded verdicts, never internals.",
  ],
};

// ── 41. Turnstile captcha gate ──────────────────────────────────────────────

export const CAPTCHA_GATE_MACHINE: StateMachineDescriptor = {
  id: "captcha-gate",
  title: "Turnstile captcha gate (door classification + token lifecycle)",
  entity: "per-request gate classification + the client widget's single-use token",
  overview:
    "Two machines sharing one contract. SERVER: the door classifier — the employee door (staff hosts, intranet source IPs, direct localhost) is EXEMPT; the public applicant door must present a token verified against Cloudflare siteverify, failing CLOSED on network errors. CLIENT: the widget mints one token per attempt; tokens are single-use and expire ~300 s, so every failed sign-in/registration re-mints.",
  states: [
    { key: "exempt", label: "Exempt (trusted gate)", description: "isTrustedGate true, or Turnstile unconfigured — no widget mounts, enforceCaptcha returns immediately.", initial: true },
    { key: "required", label: "Required (public door)", description: "GET /api/auth/captcha serves the site key (only when the door demands it); the widget renders; submit carries the token." },
    { key: "verified", label: "Token verified", description: "siteverify success — the chokepoint proceeds (login/register).", terminal: true },
    { key: "refused", label: "Refused (403)", description: "Missing/expired/reused token or siteverify failure — a 403 with the fixed captcha message, DISTINCT from the 401 credentials path so clients can tell them apart.", terminal: true },
  ],
  transitions: [
    { from: "required", to: "verified", guard: "enforceCaptcha → siteverify success (remoteip bound to the resolved client IP)." },
    { from: "required", to: "refused", guard: "empty/oversized/unverifiable token — fail-CLOSED (network errors refuse; the challenge script ships from Cloudflare, so reachability is a fair expectation)." },
    { from: "refused | verified", to: "required", guard: "Next attempt — the client widget resets and mints a FRESH token (single-use); the old one can never replay." },
  ],
  lawModules: ["src/lib/turnstile.ts (THE server law)", "src/components/turnstile.tsx (widget lifecycle + the module-level scriptPromise retry)"],
  writtenBy: ["POST /api/auth/login", "POST /api/auth/register (the two auth chokepoints)", "GET /api/auth/captcha (door classification)"],
  notes: [
    "The secret never leaves the server; the client sees only the site key, and only when the door actually demands it.",
    "The sign-in view's re-mint-on-every-failure is recorded in #29; this machine owns the widget/token law itself (2026-11-25c split).",
  ],
};

// ── 42. Audit live-feed socket machine ──────────────────────────────────

export const AUDIT_LIVE_FEED_MACHINE: StateMachineDescriptor = {
  id: "audit-live-feed",
  title: "Audit live-feed socket machine (hub → consoles)",
  entity: "UI — useAuditLive (socket + debounce) + the consoles' new-row flash ladder",
  overview:
    "The realtime half of the audit surface. The audit-hub mini service (socket.io :3003 behind the Caddy gateway) broadcasts `audit:new` the instant lib/audit lands a row; the hook turns each frame into a DEBOUNCED loader call (400 ms — a brute-force storm coalesces into ONE refetch) and refires once on reconnect, so a dropped socket's missed frames arrive as a single catch-up. The `live` bit is the connection truth the Live chip renders — a gray 'Reconnecting' chip beats a green lie.",
  states: [
    { key: "disconnected", label: "Disconnected (gray chip)", description: "No socket yet, mid-reconnect, or enabled=false — the console keeps its last rows and the chip says Reconnecting.", initial: true },
    { key: "live", label: "Live (green chip)", description: "socket 'connect' — frames flow; each schedules the debounced loader." },
  ],
  transitions: [
    { from: "disconnected", to: "live", guard: "socket 'connect' — plus ONE catch-up refetch for everything missed while dark." },
    { from: "live", to: "disconnected", guard: "socket 'disconnect' — reconnection is infinite (1 s → 10 s backoff); the surface never silently pretends to be live." },
  ],
  derived: [
    { key: "coalesce", label: "Burst coalescing", predicate: "timer-guarded 400 ms debounce — N frames inside the window = ONE loader call." },
    { key: "flashRowId", label: "New-row flash ladder", predicate: "a hub frame arms pendingFlashRef → the loader lands → the new top row flashes → a 2.6 s timer clears — the eye is pulled to WHAT arrived, not just that something did." },
  ],
  lawModules: ["src/lib/use-audit-live.ts (socket + debounce law)", "mini-services/audit-hub (the broadcaster)", "src/components/views/audit-panel.tsx (flash ladder + Live chip)"],
  writtenBy: ["every audit-writing route (via lib/audit → hub emit, fire-and-forget)"],
  notes: [
    "Frames carry ids/actions only — the real rows are refetched through the session-gated API, so the hub's wide-open CORS leaks nothing.",
    "Transport: io('/?XTransformPort=3003') behind the gateway, or NEXT_PUBLIC_AUDIT_HUB_PORT for standalone deployments.",
  ],
};

// ── 43. Silent-poll cadence machine ─────────────────────────────────────

export const SILENT_POLL_MACHINE: StateMachineDescriptor = {
  id: "silent-poll",
  title: "Silent-poll cadence machine (the ONE poller)",
  entity: "UI — useSilentPoll (src/lib/use-silent-poll.ts), shared by every data board",
  overview:
    "Every data poller used to hand-roll its own setInterval (11 separate effects had drifted across 15s/20s/30s cadences with four focus-refresh dialects and one double-fire bug); this hook is the ONE machine they all run now. The cadence table is LAW, not per-caller taste.",
  states: [
    { key: "running", label: "Running", description: "Interval armed; each tick calls load(true) unless the tab is hidden.", initial: true },
    { key: "paused", label: "Paused (hidden tab)", description: "A tick landing on a HIDDEN tab is skipped — panels pause with the browser, nothing piles up." },
    { key: "suspended", label: "Suspended", description: "enabled=false suspends the interval without unmounting — e.g. the review queue pauses polling while its detail modal is open (selectedId !== null) and resumes on close." },
  ],
  transitions: [
    { from: "running", to: "paused", guard: "document.hidden at tick time — skip, stay armed." },
    { from: "paused", to: "running", guard: "Next tick with the tab visible." },
    { from: "running | paused", to: "suspended", guard: "The caller passes enabled=false." },
    { from: "suspended", to: "running", guard: "enabled=true again." },
  ],
  derived: [
    { key: "cadence-law", label: "The cadence table", predicate: "15 s evaluator review queue + applicant home · 30 s every other staff/public data board · 60 s session heartbeat (bespoke hook) · 60 s announcement-dot presence poll (mobile dock, joined the law 2026-11-30a) · 60 s announcements feed surfaces (via useBoardData) · adaptive 20s/5s connection-watch (bespoke hook) — new pollers must fit this table." },
    { key: "focus-refetch", label: "Foreground catch-up", predicate: "returning to the foreground refetches immediately, foreground-return only, 5 s dedupe so a focus event right after a poll never double-hits the API." },
  ],
  lawModules: ["src/lib/use-silent-poll.ts (THE law)", "src/lib/use-focus-refresh.ts", "src/lib/use-board-data.ts (the loader discipline the pollers ride — machine #57)"],
  writtenBy: ["(client only — every polling surface mounts the one hook)"],
  notes: [
    "Keep-last-good on failure is the LOADER's contract (spec §13): a silent failure never wipes visible rows; a loud failure renders an ErrorCard. Since 2026-11-28 that discipline lives in the useBoardData law module (#57) — this descriptor's older keep-last-good note was its prose.",
    "2026-11-30a: the mobile dock's announcement-dot poll (the last hand-rolled setInterval outside this law) joined the table — same 60 s rung, now hidden-tab-paused with foreground catch-up.",
    "The three JSON-diff-skip loaders (public-landing, applicant-jobs-board, job-posting-detail) ride this cadence but add a payload-fingerprint gate: a silent tick whose response serializes identical to the last commit is SKIPPED (render keeps the old rows object identity) — a deliberate exception named in use-board-data.ts's header, not a violation.",
  ],
};

// ── 44. Review-queue batch decision rail ────────────────────────────────

export const BATCH_DECISION_MACHINE: StateMachineDescriptor = {
  id: "batch-decision",
  title: "Review-queue batch decision rail (selection → plan → armed confirm)",
  entity: "UI — review-queue.tsx rowSelection + bulkTarget + bulkReason + bulkBusy (the kanban board is untouched)",
  overview:
    "The bulk half of machine #1's decision law. Checkbox selection surfaces a batch toolbar; choosing a destination stage arms a confirm dialog that shows the PER-ROW PLAN computed against STAGE_TRANSITIONS — rows already decided are irreversible and skip; rows already in the stage stay put; only the legal moves PATCH. One misclick path moves many applicants, so the confirm is mandatory and close is blocked while in flight. Since 2026-11-27a the armed dialog also carries the same optional remarks field as the single decision dialog — the reason persists on every row the law actually moves (batch decisions used to land reason-less beside reason-carrying single ones).",
  states: [
    { key: "idle", label: "No selection", description: "Toolbar hidden; the silent poll is enabled (it also pauses while a detail modal is open — #43).", initial: true },
    { key: "selected", label: "Rows selected", description: "TanStack rowSelection map keyed by application id; the batch actions render with per-target legal-move counts." },
    { key: "armed", label: "Confirm open (bulkTarget)", description: "bulkTarget holds the destination stage; the dialog renders \"N of M will move — the rest skip\" with the exact per-row legality, plus the optional remarks field (bulkReason — recorded as the decision reason on every moved row)." },
    { key: "busy", label: "Bulk PATCH in flight", description: "bulkBusy — buttons lock and the dialog cannot be dismissed mid-flight." },
  ],
  transitions: [
    { from: "idle", to: "selected", guard: "Checkbox selection (list mode only — the kanban board never grows a checkbox column)." },
    { from: "selected", to: "armed", guard: "Tap a destination — targets whose legal plan is zero are disabled (computed per-row against STAGE_TRANSITIONS)." },
    { from: "armed", to: "busy", guard: "Confirm — PATCH /api/evaluator/applications/bulk-status with the optional reason (the server re-runs the same transition law per row and persists the reason on every row it actually moves)." },
    { from: "busy", to: "idle", guard: "Settled — selection AND remarks clear, the board refreshes; every moved applicant is notified per #1's guard text." },
    { from: "armed | selected", to: "idle", guard: "Cancel / clear — refused while busy; the remarks field resets with the dialog." },
  ],
  lawModules: ["src/components/views/review-queue.tsx (moveSelection + the confirm dialog)", "src/app/api/evaluator/applications/bulk-status/route.ts", "src/lib/status.ts (STAGE_TRANSITIONS)"],
  writtenBy: ["PATCH /api/evaluator/applications/bulk-status"],
  notes: [
    "Sibling ladder: the bulk-regret confirm (regretOpen/regretBusy) sends the Rejected-cohort regret letters through the same armed-confirm shape — the two rails share the dialog grammar, not the endpoint.",
    "The server remains the authority: bulk-status re-validates each row against the transition law and skips no-ops/forbidden rows (machine #1's law, applied N times).",
    "Reason semantics mirror the single PATCH exactly (2026-11-27a parity): an explicit reason persists per moved row and the audit description keeps the '(reason: …)' contract shape; an absent one clears — a legal move never carries a stale reason (Rejected is terminal, so nothing decision-bearing survives into the target stage). The field grammar is the DecisionDialog's: max 500, trimmed, placeholder speaks the destination stage.",
  ],
};

// ── 45. Vacancy inline-cell optimistic write ───────────────────────────

export const VACANCY_CELL_MACHINE: StateMachineDescriptor = {
  id: "vacancy-cell-write",
  title: "Vacancy inline-cell optimistic write (type → debounce → PATCH → reconcile)",
  entity: "UI — recruitment.tsx onVacancyEdit (vacancySeq / vacancyTimers / vacancyServer refs)",
  overview:
    "The staff Jobs table's editable cell: keystrokes paint the row OPTIMISTICALLY, a 500 ms debounce fires the PATCH, and the server's response re-asserts truth only if no newer keystroke raced it (per-row sequence guard). Failure reverts to the last server snapshot with an error toast — the table never lies about a value it failed to save.",
  states: [
    { key: "settled", label: "Settled (server truth)", description: "The cell shows the last value the server confirmed (the vacancyServer snapshot).", initial: true },
    { key: "optimistic", label: "Optimistic draft", description: "Digits-only intermediate painted immediately (clamped to the API's 1..99/nullable domain); the debounce timer is armed." },
    { key: "in-flight", label: "PATCH in flight", description: "The debounced request is out; newer keystrokes keep repainting and re-arming (seq++)." },
    { key: "reverted", label: "Reverted", description: "PATCH failed — the cell snaps back to the server snapshot + error toast; nothing half-saved lingers." },
  ],
  transitions: [
    { from: "settled | in-flight", to: "optimistic", guard: "Keystroke — repaint + re-arm the 500 ms debounce (a prior timer is cancelled)." },
    { from: "optimistic", to: "in-flight", guard: "Debounce fires — PATCH /api/jobs/[id] { numberOfVacancy }." },
    { from: "in-flight", to: "settled", guard: "200 AND the seq is unchanged (no newer keystroke raced) — take server truth + success toast. A raced response is DISCARDED silently." },
    { from: "in-flight", to: "reverted", guard: "Error — seq cleared, snapshot restored." },
    { from: "reverted", to: "optimistic", guard: "The next keystroke — retry is typing, not a modal." },
  ],
  derived: [
    { key: "cos-null-bounce", label: "COS/CONTRACT null-vacancy bounce", predicate: "clearing the cell on a COS/CONTRACT posting is refused CLIENT-side (mirrors the server's POST invariant + the JobFormDialog rule) — the cell snaps back with a warning toast before any request." },
  ],
  lawModules: ["src/components/views/recruitment.tsx (onVacancyEdit — THE law)"],
  writtenBy: ["PATCH /api/jobs/[id] (numberOfVacancy)"],
  notes: [
    "The sequence guard is the concurrency law: a slow response from an older edit can never overwrite a newer keystroke — the same last-write-wins-by-typing contract as the autosave (#19) and draft (#26) machines, in cell form (2026-11-25c catalog).",
  ],
};

// ── 46. Maintenance gate (the system-wide door machine) ─────────────────

export const MAINTENANCE_GATE_MACHINE: StateMachineDescriptor = {
  id: "maintenance-gate",
  title: "Maintenance gate (system-wide door machine)",
  entity: "MaintenanceState(id=1) · lib/maintenance.ts 5s cache · client flag store",
  overview:
    "The one switch that closes the PUBLIC applicant door while the EMPLOYEE door (intranet hosts, loopback, private source IPs) keeps operating — administrators and evaluators always reach the console that reopens. Server truth is a single-row DB latch read through a 5s cache and enforced inside the handleApi chokepoint; client truth is a React-free flag store that flips the Router to the takeover and self-recovers while the doors are closed.",
  states: [
    { key: "open", label: "Open (normal operations)", description: "enabled=false. The row is NOT seeded — reads of the absent row return all-open; the first toggle materializes it (upsert).", initial: true },
    { key: "closed", label: "Closed (maintenance)", description: "enabled=true. The public door collapses to the takeover; the API gate 503s non-ADMIN public-door callers; the login door refuses non-ADMIN credentials AFTER bcrypt (audit stays truthful, lockout ladder untouched)." },
  ],
  transitions: [
    { from: "open", to: "closed", guard: "POST /api/admin/maintenance {enabled:true} — ADMIN tier or a dynamic role carrying system.maintain (requireRouteAccess). Audits MAINTENANCE_ENABLED; cache invalidated in-process (other instances converge within the 5s TTL)." },
    { from: "closed", to: "open", guard: "Same route, {enabled:false} — the ONLY recovery path, deliberately reachable DURING the closure (the gate exempts ADMIN sessions). Audits MAINTENANCE_DISABLED." },
    { from: "open | closed", to: "open | closed", guard: "{message} alone updates the takeover notice — audits MAINTENANCE_NOTICE. A true no-op (nothing carried actually differed vs the FRESH baseline) writes NO row since the 2026-11-26 pass." },
  ],
  derived: [
    { key: "gate-verdict", label: "The handleApi seam", predicate: "exempt path (health, session, system/maintenance, auth login/logout/captcha, meta/state-machines) → pass · enabled=false → pass · isEmployeeDoor(req) → pass · role claim = ADMIN → pass · else 503 {code:\"MAINTENANCE\"}. Whole gate fail-open on its own errors (availability-first)." },
    { key: "takeover-render", label: "Client takeover gate", predicate: "app/page.tsx renders MaintenanceScreen iff store.enabled && !store.employeeDoor && session role ≠ ADMIN (dynamic officers are taken over on the public door, working on the employee door — consistent with the API gate)." },
    { key: "login-door-rule", label: "Login door rule", predicate: "login route step 6.5 — after bcrypt: non-ADMIN credential + public door + closed → 503 MAINTENANCE, audited LOGIN_BLOCKED_MAINTENANCE; recordLoginFailure deliberately skipped (lockout ladder untouched)." },
  ],
  lawModules: [
    "src/lib/maintenance.ts (THE server law: state, cache, gate)",
    "src/lib/net-classify.ts (isEmployeeDoor precedence)",
    "src/lib/api.ts (handleApi wiring)",
    "src/app/api/admin/maintenance/route.ts (the toggle)",
    "src/app/api/system/maintenance/route.ts (public status read)",
    "src/app/api/auth/login/route.ts (the door rule)",
    "src/lib/maintenance-client.ts + src/lib/use-maintenance.ts (client store)",
    "src/lib/client.ts (the 503 MAINTENANCE poke seam)",
    "src/app/page.tsx (takeover gate) · src/components/views/maintenance-screen.tsx · src/components/views/maintenance-panel.tsx",
  ],
  writtenBy: ["POST /api/admin/maintenance (the only write path)"],
  notes: [
    "Door verdict precedence (isEmployeeDoor): staff hosts → public hosts → loopback → source-IP classification; it deliberately BYPASSES the INTRANET_ENFORCEMENT switch (a sandbox with enforcement off must still classify public egress as the public door, or the takeover could never be demonstrated). Fail closed: unknown host → public door.",
    "The ADMIN bypass trusts the VERIFIED JWT claim, not a live User re-read (the gate sits inside handleApi and cannot import auth.ts — the import edge must stay acyclic). Bounded: every protected handler then re-checks via requireAuth/requireRouteAccess, which DO re-read the row. A blocked/demoted admin's unexpired cookie passes the 503 seam until expiry — recorded, not fixed.",
    "Fail-open doctrine: a DB blip while CLOSED serves last-known state, then open — an outage must never brick the door permanently. Mirrors ip-blocklist's fail-open.",
    "The four MAINTENANCE_* audit actions joined AUDIT_ACTIONS/AUDIT_ACTION_KEYS in the 2026-11-26 lockstep fix (they were written but unlisted since the gate shipped). LOGIN_BLOCKED_MAINTENANCE is deliberately NOT in AUTH_THREAT_ACTIONS: a public sign-in refused during a closure is an availability event every applicant triggers, not a credential attack.",
    "Client store hardening (2026-11-26): failed reads retry on a 15s cadence until healthy (a 5xx first read used to mark the store healthy forever); background reads (the 30s recovery poll + retries) are visibility-gated, and becoming visible re-reads immediately when unhealthy or closed.",
    "The SSR server snapshot renders OPEN (anti-takeover-flash). The inverse cost — a public-door tab shows the app until the first read lands during a closure — is the accepted trade-off: the door is unknowable pre-read, so ANY default flashes one side.",
    "/api/meta/state-machines is gate-exempt since the 2026-11-26 pass — the law must stay readable during the very outage it describes.",
    "The row survives cleanup-system wipes (deliberate: a sandbox keeps its closure state). Concurrent toggles are last-write-wins on the singleton (non-transactional read-merge-upsert — recorded). employeeDoor is a PER-READ verdict, re-read only while enabled: a tab straddling doors holds its last verdict until the next read.",
  ],
};

// ── 47. Dismissal layer stack (the Escape coordinator) ─────────────────

export const DISMISSAL_LAYER_STACK_MACHINE: StateMachineDescriptor = {
  id: "dismissal-layer-stack",
  title: "Dismissal layer stack (the Escape coordinator)",
  entity: "UI — hooks/dismissal-registry.ts (mount-order seq + openScopes Map)",
  overview:
    "Every overlay primitive — dialog, drawer, center-morph modal, mobile sheets, popovers, plus Radix DismissableLayer via the null-rendering participant — joins ONE stack on open. Escape and outside-click close only the TOPMOST layer; this is the fix for the double-close bug where one Escape dismissed two stacked overlays (~10 window keydown listeners used to race each other).",
  states: [
    { key: "released", label: "Not in the stack", description: "The overlay is closed (or never joined — the legacy fallback, see notes).", initial: true },
    { key: "active", label: "Joined (active scope)", description: "++seq, openScopes.set(seq) — mount order IS stacking order; the scope holds the dismissal predicates for its layer." },
  ],
  transitions: [
    { from: "released", to: "active", guard: "The overlay opens — useDismissalScope (or the Radix participant) joins the stack." },
    { from: "active", to: "released", guard: "active flips FALSE (effect cleanup) — the scope releases on the STATE flip, not on DOM unmount, so exit animations stay covered while the scope is already gone." },
  ],
  derived: [
    { key: "isTopmost", label: "Topmost layer", predicate: "the largest open seq is the caller's own — the ONLY layer allowed to answer Escape/outside-click." },
    { key: "legacy-fallback", label: "Non-participant escape hatch", predicate: "id 0 (never joined) → treated as always-topmost — deliberately permissive so an un-migrated primitive still closes, at the cost of the double-close bug it exists to kill." },
  ],
  lawModules: [
    "src/lib/hooks/dismissal-registry.ts (THE law)",
    "src/lib/hooks/use-dismiss.ts (the consume-activation gesture sub-machine)",
    "src/components/motion/* overlay hosts · Radix DismissableLayer participant",
  ],
  writtenBy: ["(client only — every overlay host mounts the scope)"],
  notes: [
    "The legacy fallback makes drift INVISIBLE: any overlay that forgets to join silently reverts to the double-close bug. New primitives MUST join; a lint/audit pass (2026-11-26) verified the motion hosts and the Radix participant do.",
    "The consume-activation swallower (use-dismiss.ts): a pointerdown outside while behavior=\"consume\" arms a window-capture listener that swallows exactly ONE later click (then releases; also released by the next gesture or any keydown) — the bounce that would otherwise re-open a just-dismissed popover. Bounded: worst case eats one click, documented in-file.",
    "Distinct from machine #17 (onboarding tour): the tour is a lifecycle with persisted dismissal; THIS is the open-time stacking coordinator. The only shared word is 'dismiss'.",
  ],
};

// ── 48. Body scroll lock (one counter, every overlay host) ─────────────

export const OVERLAY_SCROLL_LOCK_MACHINE: StateMachineDescriptor = {
  id: "overlay-scroll-lock",
  title: "Body scroll lock (one counter, every overlay host)",
  entity: "UI — lib/overlay-scroll-lock.ts (module lockCount)",
  overview:
    "Task 60's deadlock lesson codified as THE law module (2026-11-26). The old per-host snapshot-restore ('remember body overflow, put it back on cleanup') breaks when overlay KINDS stack: every layer snapshots the 'hidden' set beneath it, and same-commit closes restore out of order — wedging overflow=hidden with nothing open, or unlocking under an overlay that still is. All four hosts now acquire/release ONE shared counter.",
  states: [
    { key: "unlocked", label: "Body scrollable", description: "lockCount = 0.", initial: true },
    { key: "locked", label: "Body locked (overflow hidden)", description: "lockCount > 0 — at least one overlay host holds the lock." },
  ],
  transitions: [
    { from: "unlocked | locked", to: "locked", guard: "Any host opens — lockBodyScroll() acquires (count++ + overflow hidden)." },
    { from: "locked", to: "unlocked", guard: "The LAST host releases — unlockBodyScroll() lands the lift exactly once; closing order between stacked hosts is irrelevant (the whole point)." },
  ],
  lawModules: [
    "src/lib/overlay-scroll-lock.ts (THE law)",
    "src/components/motion/center-morph-modal.tsx (Task 60 host)",
    "src/components/motion/drawer.tsx",
    "src/components/views/audit-panel.tsx (zen board)",
    "src/components/views/jobs/job-posting-detail.tsx (mobile sheet)",
  ],
  writtenBy: ["(client only — the four overlay hosts)"],
  notes: [
    "The snapshot-restore pattern is EXTINCT project-wide since the 2026-11-26 pass (the three non-Task-60 hosts were migrated onto the counter).",
    "Deliberate trade-off: an exotic inline overflow value someone set before the first lock is NOT restored — every host in this codebase only ever uses \"\" and \"hidden\", so nothing relies on it (recorded in the law module header).",
    "center-morph-modal's trigger-focus restore on close is host-local behavior, not part of the lock contract.",
  ],
};

// ── 49. Toast channel (command surface → mounted host engine) ─────────

export const TOAST_CHANNEL_MACHINE: StateMachineDescriptor = {
  id: "toast-channel",
  title: "Toast channel (module command surface → mounted host engine)",
  entity: "UI — lib/toast.ts host slot + motion/animated-toast-stack.tsx engine",
  overview:
    "Every view emits toasts through the module facade (toast.success/error/info/warning/loading/neutral); the host, mounted once in the root layout, owns the list, the auto-dismiss timers and the visibility caps inside the official BEUI hook. One cross-cutting channel all surfaces speak through — the descriptor exists so its timing contract is a decision, not folklore.",
  states: [
    { key: "queued", label: "Queued (pre-host window)", description: "A command fired before the host effect ran. Buffered since the 2026-11-26 boot-drop fix (previously silently DROPPED — toast.* from first-commit effects vanished).", initial: false },
    { key: "visible", label: "Visible", description: "status ∈ {neutral, info, loading, success, error} — warning maps to error (BEUI vocabulary has no warning).", initial: true },
    { key: "dismissed", label: "Gone", description: "Auto-dismiss timer fired, dismiss()/clear() called, or the engine unmounted. Terminal.", terminal: true },
  ],
  transitions: [
    { from: "queued", to: "visible", guard: "registerToastHost(api) on host mount — the bounded FIFO replays in order." },
    { from: "visible (loading)", to: "visible (success | error)", guard: "update(id, patch) — a duration patch re-bases createdAt and restarts the timer." },
    { from: "visible", to: "dismissed", guard: "Auto-dismiss at duration (default 4200ms; 0 = sticky), toast.dismiss(id), or toast.clear()." },
  ],
  derived: [
    { key: "caps", label: "The cap law", predicate: "limit 5 queued · maxVisible 4 · per-toast timer Map keyed by signature. New surfaces must fit these caps, not re-roll them." },
  ],
  lawModules: [
    "src/lib/toast.ts (command law + pre-host buffer)",
    "src/components/motion/animated-toast-stack.tsx (THE engine)",
    "src/components/toast/animated-toast-host.tsx (the mount point)",
  ],
  writtenBy: ["(client only — toast.* across every view)"],
  notes: [
    "Boot-drop fix (2026-11-26): the pre-host buffer holds at most 25 commands (the OLDEST queued show is dropped when full — the newest command is the one the user just caused). show() returns \"\" before the host mounts; a held \"\" id makes later update/dismiss calls no-ops — documented, callers pass through emit() anyway.",
    "update() on an unknown/expired id is a silent no-op (the toast may have auto-dismissed mid-flight) — deliberate: a late loading→success flip must not resurrect a dead toast.",
  ],
};

// ── 50. Pull-to-refresh gesture + the view remount epoch ───────────────

export const PULL_TO_REFRESH_MACHINE: StateMachineDescriptor = {
  id: "pull-to-refresh",
  title: "Pull-to-refresh gesture + the view remount epoch",
  entity: "UI — motion/pull-to-refresh.tsx (gesture ladder) + shell/app-shell.tsx (contentEpoch)",
  overview:
    "The app's ONE manual sync gesture: a resisted drag at scrollTop 0 arms the indicator, and completing it bumps contentEpoch — which REMOUNTS the active view so every mount fetch replays. The gesture ladder and the epoch it drives are one machine; the remount side-effect is why it earns a descriptor.",
  states: [
    { key: "idle", label: "Idle", description: "No gesture; the indicator is hidden.", initial: true },
    { key: "pulling", label: "Pulling (resisted)", description: "Pointer/touch armed at scrollTop 0; the indicator tracks the resisted distance." },
    { key: "ready", label: "Ready (threshold crossed)", description: "Resisted distance ≥ threshold — release now refreshes." },
    { key: "refreshing", label: "Refreshing", description: "runRefresh in flight (guarded against disabled/double-refresh); a completed pull holds the indicator 600ms, then contentEpoch+1 remounts the active view." },
  ],
  transitions: [
    { from: "idle", to: "pulling", guard: "Pointer/touch drag armed at scrollTop 0 (capture-phase origin latches — two documented past bugs live in the file comments: portal pointer capture, click-death from early capture)." },
    { from: "pulling", to: "ready", guard: "Resisted distance ≥ threshold." },
    { from: "ready", to: "idle", guard: "Released BELOW threshold — settle(0), no refresh." },
    { from: "ready", to: "refreshing", guard: "Released at/above threshold — refresh() + the 600ms hold + epoch+1." },
    { from: "refreshing", to: "idle", guard: "Settle — the view remount has already replayed its fetches." },
  ],
  lawModules: [
    "src/components/motion/pull-to-refresh.tsx (THE gesture law)",
    "src/components/shell/app-shell.tsx (the epoch consumer — keys the view wrapper)",
  ],
  writtenBy: ["(client only — mobile/touch surfaces)"],
  notes: [
    "Two sources of refreshing truth (internal state vs the external refreshing prop) merge into isRefreshing by design — external owners (e.g. a data board reload) drive the same ladder via effect.",
    "The epoch remount DESTROYS view-local state on purpose (the documented transition guard): a manual sync is an explicit full-replay, not a soft patch-up.",
  ],
};

// ── 51. Dynamic role registry lifecycle (the Role row) ────────────────

export const ROLE_REGISTRY_LIFECYCLE_MACHINE: StateMachineDescriptor = {
  id: "role-registry-lifecycle",
  title: "Dynamic role registry lifecycle (the Role row, not User.role)",
  entity: "Role (dynamic rows) — the ADMIN/EVALUATOR/APPLICANT tiers are frozen isSystem",
  overview:
    "Machine #7 covers the USER-side dimensions (role tier, blocked, confirmed); THIS is the Role row's own lifecycle. A dynamic role is created (empty capabilities), configured (name/description/capabilities), becomes in-use the moment any User carries its key — and is undeletable from then on. The immutable key is derived SCREAMING_SNAKE at creation and NEVER edited afterwards, so User.role rows stay stable.",
  states: [
    { key: "created", label: "Created (empty capabilities)", description: "POST — key auto-derived + collision-suffixed; capabilities default to an empty list (members pass nothing, fail-closed).", initial: true },
    { key: "configured", label: "Configured", description: "Name/description/capabilities edited (PATCH). Capabilities serialize through the catalog: filtered, deduped, dead keys dropped." },
    { key: "in-use", label: "In use (undeletable)", description: "≥1 User.role carries the key — DELETE refuses with 409 (\"N accounts still carry … reassign them first\")." },
    { key: "deleted", label: "Deleted", description: "Terminal — audited ROLE_DELETED. A deleted role's key can be re-derived and reused later (traceable via the audit).", terminal: true },
  ],
  transitions: [
    { from: "created | configured | in-use", to: "configured", guard: "PATCH — isSystem=false guard (built-ins are fixed, 400), 409 on name collision; audit ROLE_UPDATED with before→after capability count. Server enforcement is LIVE (role-policy re-reads the row per request)." },
    { from: "created | configured", to: "in-use", guard: "Any User assigned the key (a live count, not a stored flag)." },
    { from: "created | configured", to: "deleted", guard: "DELETE while zero members — audit ROLE_DELETED." },
    { from: "in-use", to: "deleted", guard: "REFUSED (409) until every member is reassigned." },
  ],
  derived: [
    { key: "undeletable", label: "Undeletable while in use", predicate: "db.user.count({ role: key }) > 0." },
  ],
  lawModules: [
    "src/app/api/admin/roles/route.ts (POST)",
    "src/app/api/admin/roles/[id]/route.ts (PATCH/DELETE — the 'dynamic-role lifecycle' header)",
    "src/lib/capabilities.ts (serialization + catalog)",
  ],
  writtenBy: ["POST/PATCH/DELETE /api/admin/roles(/[id])"],
  notes: [
    "The delete-vs-assign race is NOT transactional (count then delete): a concurrent assignment between the two orphans the user on an unknown key, which fails CLOSED to 403 — recoverable only by admin reassignment. Recorded, deliberately not transactionalized for a rarely-contended admin write.",
    "A capabilities edit locks out its own editors on the SERVER immediately (fail-closed), while a still-open client keeps its affordances until the next session bootstrap — the session's capability copy is a snapshot, the DB is the law.",
    "A dynamic role with an EMPTY capabilities list passes nothing by design (fail-closed); nothing warns the admin — recorded as a known UX sharp edge.",
  ],
};

// ── 52. AI summary process cache (fingerprint Map + persisted row) ────

export const AI_SUMMARY_PROCESS_CACHE_MACHINE: StateMachineDescriptor = {
  id: "ai-summary-process-cache",
  title: "AI summary process cache (fingerprint Map + persisted row)",
  entity: "lib/ai-summary.ts in-process Map (cap 40) · AiSummaryCache row",
  overview:
    "Machine #18 is the client card's run ladder; THIS is the cache half that serves it. Entries are keyed by the dossier fingerprint (application status/updatedAt + per-document identity/status/size/extractedAt/qualityScore) — ANY dossier or document change mints a new fingerprint, so invalidation is key-addressed, never swept. Two layers: the process Map (memory) and the persisted AiSummaryCache row (durable, with a stored fingerprint whose mismatch reads as stale).",
  states: [
    { key: "absent", label: "Absent", description: "No Map entry for the fingerprint / no DB row.", initial: true },
    { key: "present", label: "Present (memory)", description: "A built payload {summary, generatedAt, cached, scope, model} keyed by fingerprint." },
    { key: "evicted", label: "Evicted", description: "Pushed out at cap 40 (FIFO by INSERTION order — re-setting an existing key does not refresh its position)." },
  ],
  transitions: [
    { from: "absent", to: "present", guard: "Build: provider call (custom endpoint or built-in ZAI, 180s Promise.race guard on both paths) → Map set + AiSummaryCache row upsert." },
    { from: "present", to: "present", guard: "Hit on the CURRENT fingerprint → served cached:true, no provider call, NO write (the Map-hit path skips the DB upsert — see notes)." },
    { from: "present", to: "absent (unreachable)", guard: "Any dossier/document change mints a NEW fingerprint — the old entry is never read again (key-addressed invalidation; no sweep)." },
    { from: "present", to: "evicted", guard: "FIFO eviction when a build pushes the Map past cap 40." },
    { from: "absent", to: "absent", guard: "refresh=true skips cache reads entirely and rebuilds (overwrite both layers)." },
  ],
  derived: [
    { key: "stale-row", label: "Persisted row staleness", predicate: "stored.fingerprint ≠ current fingerprint → the row reads stale:true (the DB layer's only derived state)." },
  ],
  lawModules: [
    "src/lib/ai-summary.ts (the Map + build law)",
    "src/app/api/evaluator/applications/[id]/summary/route.ts (the serving contract)",
  ],
  writtenBy: ["POST /api/evaluator/applications/[id]/summary"],
  notes: [
    "FIFO-not-LRU eviction costs hit-rate only (correctness is key-addressed). No TTL — entries live for process lifetime, bounded by cap 40.",
    "The Map-hit path returns BEFORE the DB upsert: a row-less fill is memory-only until restart — self-heals (the next no-row request rebuilds and persists).",
    "Multi-instance divergence: each instance holds its own Map; a refresh on instance A is invisible to instance B until B's fingerprint changes (the row is last-upsert-wins). Recorded, acceptable for an evaluator-facing summary.",
  ],
};

// ── 53. Offline backup rotation (ops-side, cron) ───────────────────────

export const BACKUP_ROTATION_MACHINE: StateMachineDescriptor = {
  id: "backup-rotation",
  title: "Offline backup rotation (ops-side, cron)",
  entity: "backups/<ISO-stamp>/ generations on disk (scripts/backup.mjs)",
  overview:
    "The FIRST ops-side machine in the atlas — it runs outside the app process (nightly `npm run backup` per DEPLOYMENT.md) and has NO audit family (stdout only). Each run copies the SQLite db (+ wal/shm sidecars) and the upload tree into a stamped generation, then prunes beyond BACKUP_KEEP (default 14, min 1).",
  states: [
    { key: "none", label: "No generation", description: "backups/ absent or empty — mkdirSync creates it on the first run.", initial: true },
    { key: "copying", label: "Copying", description: "The stamped dest exists; db sidecars + upload tree are being copied." },
    { key: "complete", label: "Complete generation", description: "db snapshot + uploads on disk. VALID = contains the db file (the retention count only trusts valid generations)." },
    { key: "pruned", label: "Pruned", description: "Oldest VALID generations beyond keep are rmSync'd. Terminal per generation.", terminal: true },
  ],
  transitions: [
    { from: "none | complete", to: "copying", guard: "Cron/manual invocation — new stamped dest (lexicographic stamp order = chronological)." },
    { from: "copying", to: "complete", guard: "db + sidecars + uploads copied." },
    { from: "copying", to: "copying (exit 1)", guard: "Zero db sidecars copied — the run FAILED but still leaves its dir (a partial upload snapshot may be inside); exit code 1 signals the runbook." },
    { from: "complete", to: "pruned", guard: "Prune loop — VALID generations beyond keep are deleted (2026-11-26 fix: failed generations no longer count, so a stretch of broken runs can no longer evict the last GOOD backups)." },
  ],
  lawModules: ["scripts/backup.mjs (the whole machine)"],
  writtenBy: ["npm run backup (the DEPLOYMENT.md cron)"],
  notes: [
    "No lockfile: overlapping cron runs share a same-second stamp dir (cpSync merges) and one run's prune can race another's copy — recorded, acceptable for a nightly cadence.",
    "Consistency is deliberately weaker than make-deploy-tar.sh's SQLite VACUUM INTO (transactionally consistent, self-verifying): backup.mjs cp's db+wal+shm together and relies on SQLite recovery for a mid-write WAL window. Recorded, not migrated — the tar runbook is the stronger snapshot when downtime allows.",
    "Hand-made non-stamp directories without a db file are ignored by the retention count (invalid runs are logged, not deleted — a partial upload snapshot may still be worth keeping).",
  ],
};

// ── 54. Blocked-source client latch (the browser half of #35) ──────────

export const BLOCKED_SOURCE_LATCH_MACHINE: StateMachineDescriptor = {
  id: "blocked-source-latch",
  title: "Blocked-source client latch (the browser half of the blocklist gate, #35)",
  entity: "UI — lib/blocked-source-client.ts (module latch) + lib/use-blocked-source.ts (React binding) + the lib/client.ts seam",
  overview:
    "When the server's blocklist gate (#35) refuses a request with the verbatim 403 envelope ('Access denied for this source.'), the ONE fetch seam (apiFetch/apiUpload in lib/client.ts) latches a module-level store — one-way for the tab's lifetime. Every blocked surface (the sign-in door's brand panel, the public landing, the job boards, posting detail) reads it through useSyncExternalStore and renders the Security Enforcement Notice (#55) instead of the bare refusal copy. Deliberately React-free: the store sits on the import path of SERVER route handlers (lib/client.ts → job-meta → api/jobs), so the hook lives in its own module — the same split as maintenance-client / use-maintenance.",
  states: [
    { key: "open", label: "Open (unblocked)", description: "No refusal has been seen. SSR/hydration ALWAYS renders this state (a stable cached module constant — the anti-flash server snapshot).", initial: true },
    { key: "latched", label: "Latched (blocked)", description: "The verbatim refusal envelope arrived — markSourceBlocked() flipped the latch idempotently and every subscribed surface swapped to the Security Enforcement Notice.", terminal: true },
  ],
  transitions: [
    { from: "open", to: "latched", guard: "apiFetch/apiUpload sees 403 + the exact BLOCKED_SOURCE_MESSAGE string (matched, never re-typed at call sites — a wording change is a one-line edit here). Views that hold the message string in state use isBlockedSourceError() as the same verdict." },
    { from: "latched", to: "latched", guard: "No release path IN THE TAB, by design: the gate runs BEFORE every handler, so a blocked source cannot read ANY recovery probe. The honest release is a browser reload after the administrator lifts the block (mirrors the server's 30s blocklist cache settling)." },
  ],
  derived: [
    { key: "ssr-false", label: "SSR always open (anti-flash)", predicate: "getBlockedSourceServerSnapshot() is a stable false constant — the notice never flashes before the first refused request (and the cached literal keeps React's getServerSnapshot loop-guard happy)." },
    { key: "surfaces", label: "The swap set", predicate: "signin-view (BlockedAuthPanel left brand panel / mobile BlockedSourceNotice), public-landing, applicant-jobs-board, job-posting-detail." },
  ],
  lawModules: [
    "src/lib/blocked-source-client.ts (THE latch)",
    "src/lib/use-blocked-source.ts (the React binding)",
    "src/lib/client.ts (the apiFetch/apiUpload 403 seam — the only writer)",
    "src/components/views/security-enforcement-notice.tsx (the presentation — machine #55)",
    "src/lib/ip-blocklist.ts (the server gate that speaks the envelope — machine #35)",
  ],
  writtenBy: ["(client only — the apiFetch/apiUpload 403 seam)"],
  notes: [
    "One-way by construction: a latch with an in-tab release path would imply a blocked browser can poll for recovery — it cannot (the gate precedes every handler). Reload-after-unban is the documented lifecycle. Contrast the maintenance takeover (#46), which self-recovers by poll because ITS gate deliberately exempts the takeover's own status read; the blocklist gate exempts nothing.",
    "The seam is STRING-matched on purpose: the envelope shape (403 + exact copy) is the Phase 4 contract between ip-blocklist.ts and every client; isBlockedSourceError() gives string-in-state views the same verdict without re-typing the copy.",
    "Registered 2026-11-27a — the latch shipped with the 2026-11-26 security-notice pass but went implicit after the registry froze (the exact gap class the 2026-11-26a pass was created to close).",
  ],
};

// ── 55. Security-notice scramble cascade (the blocked-state presentation) ─

export const SECURITY_NOTICE_CASCADE_MACHINE: StateMachineDescriptor = {
  id: "security-notice-cascade",
  title: "Security-notice scramble cascade (the typed-out enforcement notice)",
  entity: "UI — views/security-enforcement-notice.tsx (useScrambleCascade + ScrambledLine) + motion/text-scramble.tsx (the vendored glyph engine)",
  overview:
    "The presentation machine that rides on the latch (#54): the Security Enforcement Notice's 11 lines materialize like a security terminal typing out. A cascade hook reveals one line every 130ms; each revealed line renders through the vendored @beui TextScramble (a rAF loop that scrambles then resolves glyphs), while an invisible spacer holds the line's EXACT final layout — rich markup included — so nothing reflows mid-animation. Per line, a settle timer swaps the spacer's rich markup in the moment the scramble finishes.",
  states: [
    { key: "hidden", label: "Hidden (cascade not arrived)", description: "The revealed counter has not reached the line's index — the line renders nothing yet.", initial: true },
    { key: "scrambling", label: "Scrambling", description: "The line is revealed: the invisible spacer reserves its final space (aria-hidden stays true so SRs hear nothing mid-boil) and the absolute TextScramble overlay boils glyphs toward the final text." },
    { key: "settled", label: "Settled", description: "Terminal per line — the overlay unmounts, the spacer's rich markup (the bold RA 10175 citation, the bold leads) takes over, and screen readers read the final text.", terminal: true },
  ],
  transitions: [
    { from: "hidden", to: "scrambling", guard: "Cascade tick — useScrambleCascade advances revealed 0→11 one line per 130ms (a setTimeout chain, one live timer at a time)." },
    { from: "scrambling", to: "settled", guard: "Settle timer — min(760, max(420, len·32)) + 140 ms after ready, landing just AFTER the vendored scramble's own duration so the markup swap lands on fully-resolved glyphs." },
    { from: "hidden", to: "settled", guard: "Reduced motion — the cascade reveals everything at once and every line settles immediately; TextScramble renders final text with no glyph noise (its own reduced-motion collapse)." },
  ],
  derived: [
    { key: "layout-truth", label: "The spacer is the layout truth", predicate: "text and rich MUST render the identical visible characters — the spacer reserves the exact final space (invisible until settled); the scramble is an absolute overlay, so nothing reflows mid-animation." },
    { key: "maintenance-twin", label: "The maintenance twin", predicate: "maintenance-screen remounts its own scramble heading every 5s via key={cycle} — the same vendored engine, a deliberately PERPETUAL boil instead of a settle (the notice settles once; the takeover boils forever)." },
  ],
  lawModules: [
    "src/components/views/security-enforcement-notice.tsx (THE cascade law)",
    "src/components/motion/text-scramble.tsx (the vendored glyph engine — user-supplied verbatim, do not modify)",
  ],
  writtenBy: ["(client only — the blocked-state surfaces from #54)"],
  notes: [
    "Reduced motion collapses the whole ladder to the settled state (accessibility law, not an afterthought): prefers-reduced-motion users see the notice instantly, fully formed, and screen readers are never read glyph noise.",
    "The engine is the SAME vendored primitive the maintenance takeover scrambles its heading with — two presentations, one glyph engine; only this notice cascades lines (the maintenance twin stays a single-line perpetual boil on a 5s remount cycle).",
    "Registered 2026-11-27a alongside #54 — shipped 2026-11-26, went implicit after the freeze.",
  ],
};

// ── 56. The mutation confirm gate (2026-11-28a) ─────────────────────────────

export const MUTATION_CONFIRM_GATE: StateMachineDescriptor = {
  id: "mutation-confirm-gate",
  title: "The mutation confirm gate (important-CRUD dialog)",
  entity: "UI — src/components/ui/confirm-dialog.tsx + the armed-request state on every gated surface",
  overview:
    "The app-wide law that a CONSEQUENTIAL admin/evaluator write never fires on the click that intends it (2026-11-28 user request: a confirmation modal on every important CRUD operation, blocking from the Audit Log dropdown included). The intent click ARMS a request; the shared ConfirmDialog SPEAKS THE PLAN (a question-form title, the consequence sentence, a labeled facts ledger, an optional destructive-tint warning); only the confirm click COMMITS, and the write reports through the same toasts every other mutation speaks. Two tones: bad (destructive/irreversible/security — red ghost CTA) and ok (consequential but affirmatively wanted — ok ghost CTA).",
  states: [
    { key: "idle", label: "Idle", description: "No armed request; the gate renders nothing (request = null).", initial: true },
    { key: "armed", label: "Armed", description: "A request payload is captured (job + target status, account form summary, incident source…) and the plan dialog is open. Cancel, Esc and overlay dismissal all return to idle with the write untouched." },
    { key: "executing", label: "Executing", description: "Confirm clicked — the dialog closes FIRST (Radix Action), then the write runs fire-and-forget with the surface's own busy state and toasts, exactly like every ungated mutation." },
  ],
  transitions: [
    { from: "idle", to: "armed", guard: "Intent click on a gated affordance — the surface's handler validates FIRST where a form exists (the gate never opens for an invalid plan)." },
    { from: "armed", to: "executing", guard: "The plan dialog's confirm — onConfirm() runs AFTER onClose(), so a stale request can never re-fire." },
    { from: "armed", to: "idle", guard: "Cancel / Esc / overlay dismissal — the write never happens. This edge is the point of the machine." },
    { from: "executing", to: "idle", guard: "The write settles (success or failure toast) — the gate has no memory; a repeat intent re-arms a FRESH request." },
  ],
  derived: [
    { key: "tone-law", label: "The two-tone law", predicate: "bad = destructive / irreversible / security-consequential (block source, unpublish a live posting) · ok = consequential but affirmatively wanted (publish, create account, send reply, apply AI config)." },
    { key: "plan-ledger", label: "The plan must be skimmable", predicate: "facts: ConfirmFact[] — the labeled who/what/where rows (source IP, role, audience, deadline…) so a skim reads the plan without prose; warning: renders in the destructive tint when one consequence must survive a skim (self-block lockout, password reset)." },
  ],
  lawModules: [
    "src/components/ui/confirm-dialog.tsx (THE gate — one recipe, zero call-site button classes)",
    "src/components/ui/buttons.ts (alertBadAction / alertOkAction / cancelBtn — the CTA geometry)",
  ],
  writtenBy: [
    "audit-panel.tsx — the ledger Block shortcut + the Detections block-source (machine #35's self-block law rides inside the same dialog; Unblock stays one-click)",
    "recruitment.tsx — the publication dropdown flip (both directions) + Create & publish + Save changes to a LIVE posting",
    "team.tsx — create account, edit account (role-swap / password-reset warnings), create/save role (capability set)",
    "contact-requests.tsx — send reply (emails immediately)",
    "announcements-admin-panel.tsx — publish / update notice",
    "ai-provider-panel.tsx — apply AI provider configuration",
  ],
  notes: [
    "Evaluator coverage note: every important EVALUATOR write already confirmed BEFORE this gate existed (bulk decisions, regret letters, the evaluation dialog, screening decisions, invitations) — this pass closes the ADMIN side and gives future surfaces one recipe instead of 21 hand-rolled AlertDialogs.",
    "Deliberately NOT gated: one-click Unblock (machine #35's rescue-path law), reversible low-stakes toggles (enable account, incident acknowledge/dismiss), plain form submits whose submit IS the deliberate act (Save as later drafts, pending-draft edits, profile sections, contact inquiry), and the pre-existing inline AlertDialogs (delete posting, disable/hard-delete user, role delete, maintenance toggle, sign-out, bulk decisions, regrets) — same grammar, older recipe; consolidation is sanctioned future DX work, not drift.",
    "The dialog closes BEFORE the write runs (the house fire-and-forget contract) — a hung write must never hold a modal hostage; toasts carry the outcome.",
  ],
};

// ── 57–61. The 2026-11-30a post-deploy alignment pass ────────────────────────
// Five machines that went implicit after the 2026-11-28a freeze (the
// useBoardData deepening and the 2026-11-29/30 surface wave), found by a
// three-agent full-codebase sweep (server routes, staff views,
// applicant/public surfaces) with every hit verified against the registry
// and the recorded divergences. Index-only — the law modules keep the
// behavior; one law CONFORMANCE change rode along (the mobile dock's
// hand-rolled poll joined #43's one-poller law) and one broken law module
// was restored (POST /api/admin/ai-provider/test — machine #12's route had
// been lost while four surfaces still pointed at it).

export const BOARD_LOADER_MACHINE: StateMachineDescriptor = {
  id: "board-loader",
  title: "Board-loader discipline (data · error · syncing)",
  entity: "UI — useBoardData (src/lib/use-board-data.ts, created 2026-11-28), the ONE board-data hook",
  overview:
    "The board-loader seam. Every data board used to hand-roll the same discipline around its fetcher — the data/error/syncing trio, the loud-vs-silent failure split, the mount fetch, the shared silent poll — and ~19 loaders re-typed it with drift (analytics cleared its error only on LOUD entries, so a silent success after a loud failure kept an ErrorCard up over fresh rows). This hook owns the UNIFORM discipline behind a small interface: a pure fetcher is the only caller-specific part.",
  states: [
    { key: "cold", label: "Cold", description: "data = null, error = null — before the mount fetch lands (boards render their skeleton).", initial: true },
    { key: "ready", label: "Ready", description: "data holds the last good payload; syncing false.", },
    { key: "syncing", label: "Syncing", description: "A load is in flight (mount, poll tick, or focus refetch) — data stays untouched until the response." },
    { key: "loud-error", label: "Loud error", description: "error set + last good data kept (the board decides wipe semantics — contact-requests' deliberate loud-wipe stays hand-rolled). Renders the ErrorCard; a Retry re-enters a loud load." },
  ],
  transitions: [
    { from: "cold", to: "ready | loud-error", guard: "MOUNT fetch (loud) — and it re-runs whenever the fetcher identity changes (filter-dependent fetchers re-arm, same loader-ref law as #43)." },
    { from: "ready | loud-error", to: "syncing → ready", guard: "SUCCESS is total: data replaced AND error cleared. Clear-on-success is the law — fresh data must never stay hidden behind a stale error card (the analytics fix the hook shipped)." },
    { from: "ready", to: "syncing → ready (keep-last-good)", guard: "SILENT failure (poll tick or focus refetch, via #43): data AND error untouched — a silent failure never wipes visible rows." },
    { from: "ready", to: "loud-error", guard: "LOUD failure (mount / explicit load): error = errorMessage(e, failureMessage), data untouched." },
  ],
  derived: [
    { key: "poll-integration", label: "Cadence ride-along", predicate: "pollMs delegates to useSilentPoll (machine #43) — omitting it skips the interval but KEEPS the refetch-on-focus (part of the §13 board discipline, not an option)." },
  ],
  lawModules: ["src/lib/use-board-data.ts (THE law)"],
  writtenBy: ["(client only — boards mount the hook; the fetcher is injected)"],
  notes: [
    "Adopted (2026-11-28): applicant/announcements-panel, analytics; the 2026-11-30 announcements portal view rides it at the 60 s rung. The header names the deliberate hand-rolled exceptions: public-landing + job-posting-detail (JSON-diff skip — a payload fingerprint gates silent commits, now recorded on #43), recruitment (vacancy snapshot side-effect), contact-requests (loud-wipe law), review-queue (badge delay), and the toast-on-error boards (presentation lives with them). The applicant-home rail still hand-rolls the trio — a sanctioned future adoption, not drift.",
    "Registered by the 2026-11-30a pass: the module post-dated the registry's 2026-11-28 build by hours and #43's lawModules did not name it — the map stopped lying the same day.",
  ],
};

export const SOURCE_RISK_LADDER_MACHINE: StateMachineDescriptor = {
  id: "source-risk-ladder",
  title: "Attacker-source risk ladder (derived, never persisted)",
  entity: "GET /api/admin/audit-logs/intel — per-source dossier fields risk · bruteForce · weight",
  overview:
    "The intel surface's per-source threat tier, recomputed fresh on every request from the same audit window the ledger serves — no column anywhere stores it (the same never-persisted class as #3's deadline ladder and #38's verdict ladder). It ranks sources so the Blocked Sources console's worst offenders surface first, and it arms #35's block shortcut with the operator's read of the evidence.",
  states: [
    { key: "low", label: "Low", description: "No threshold met — background noise.", initial: true },
    { key: "medium", label: "Medium", description: "failed ≥ 3 OR unverified ≥ 3 OR any payload-flagged event." },
    { key: "high", label: "High", description: "failed ≥ 6 OR any staff-door probe OR the geo intel says datacenter OR proxy." },
    { key: "critical", label: "Critical", description: "Volume×infrastructure compounding: (failed ≥ 6 AND [datacenter|proxy]) OR (staff-door probe AND [datacenter|proxy]) OR payload ≥ 3." },
  ],
  transitions: [
    { from: "*", to: "*", guard: "Derivation, not mutation: every GET re-runs the thresholds over the 24 h window (5000-event cap shared with #34) — a source's tier can move in either direction as events age; nothing is remembered between requests." },
  ],
  derived: [
    { key: "bruteForce", label: "Brute-force flag", predicate: "failed ≥ 6 — drives the row's brute-force badge (the same threshold as #34's BRUTE_FORCE rule and #24's first lockout rung)." },
    { key: "weight", label: "Rank weight", predicate: "failed×3 + unverified×2 + staffDoor×5 + payload×4 + events — the sort key so the worst source is always the first row." },
  ],
  lawModules: ["src/app/api/admin/audit-logs/intel/route.ts (the threshold chain + weight)"],
  writtenBy: ["GET /api/admin/audit-logs/intel (derived per request)"],
  notes: [
    "Registered by the 2026-11-30a sweep: the vocabulary is served live to the Blocked Sources console but appeared in no descriptor — the registry's only mention of intel/route.ts was as a consumer of #36's enrichment.",
    "Deliberately NOT the same machine as #34's persisted severity: an incident's severity only escalates (max-merge); this ladder is a fresh read every time and may de-escalate as a source goes quiet. Two truths, two lifecycles.",
  ],
};

export const SESSION_BOOT_GATE_MACHINE: StateMachineDescriptor = {
  id: "session-boot-gate",
  title: "Session boot gate (loading → settled, with deadline + rescue)",
  entity: "UI — components/session-provider.tsx `loading` (holds the LoadingShell skeleton)",
  overview:
    "The machine that decides how long the app may show a skeleton before first paint of real content. #10 owns WHO is signed in (the adoption machine on the same provider); this owns the GATE: `loading` starts true at boot and every exit is a settlement — the loader can never pin forever (the 2026-11-30 'stuck on the loader' hardening: a stalled /api/session after a dev-server restart used to hold the shell indefinitely).",
  states: [
    { key: "boot-loading", label: "Boot loading", description: "loading = true — LoadingShell renders, no view mounts yet.", initial: true },
    { key: "settled", label: "Settled", description: "loading = false — the session machine's truth (user or null) renders. Terminal for the gate; the adoption cadence (#10) keeps re-syncing underneath.", terminal: true },
  ],
  transitions: [
    { from: "boot-loading", to: "settled", guard: "Boot refresh 200 — user adopted (12 s deadline on the fetch)." },
    { from: "boot-loading", to: "settled", guard: "Boot fetch THROWS (network flap, or the 12 s deadline) — user = null, the anonymous shell renders. Fail-open to signed-out, never a pinned skeleton." },
    { from: "boot-loading", to: "settled", guard: "RESCUE PATH (2026-11-30): any SUCCESSFUL keepAlive (focus/visibility/60 s tick, 15 s deadline) also clears loading — if the boot refresh itself somehow never settled, the first healthy response ends the gate." },
  ],
  derived: [
    { key: "in-flight-guard", label: "Single-flight", predicate: "inFlight ref — keepAlive skips a tick while a session fetch is in flight and while the tab is hidden; two session calls can never race." },
  ],
  lawModules: ["src/components/session-provider.tsx (the gate + the two deadlines)"],
  writtenBy: ["GET /api/session (boot + keep-alive)"],
  notes: [
    "Registered by the 2026-11-30a pass: #10 documented the adoption contract and #14 the boot latch, but the gate itself — its owners, deadlines and rescue path — had no descriptor even as the 2026-11-30 hardening rewrote it.",
    "The deadlines are deliberate and different: boot 12 s (a stalled server must release the shell quickly), poll 15 s (a keep-alive may outlast a blip but must never hang the tab). Tolerances, not SLAs — recorded so the next hardening argues with data.",
  ],
};

export const PDS_DATE_MODE_LATCH_MACHINE: StateMachineDescriptor = {
  id: "pds-date-mode-latch",
  title: "PDS date-mode latch (mm/dd-first ⇄ dd/mm-first)",
  entity: "lib/pds-extract.ts module-level `pdsDayFirst` (in-process, two-state)",
  overview:
    "The parser's date-disambiguation mode. The 2026 PDS edition prints dates dd/mm/yyyy; the 2017 edition printed mm/dd/yyyy — ambiguous strings like 03/04/2017 resolve differently per edition. One process-wide latch flips per parse from the detected form revision and is consulted by normDate; unambiguous strings (day > 12) self-detect and never trust the latch.",
  states: [
    { key: "month-first", label: "mm/dd-first (2017 forms)", description: "pdsDayFirst = false — the module default; a detected revision < 2026 sets it.", initial: true },
    { key: "day-first", label: "dd/mm-first (2026 forms)", description: "pdsDayFirst = true — a detected revision ≥ 2026 sets it." },
  ],
  transitions: [
    { from: "month-first | day-first", to: "month-first | day-first", guard: "Each parsePdsWorkbook() call sets the latch from detectRevision() BEFORE any normDate use — one parse, one flip, then the workbook's ambiguous dates resolve through it." },
  ],
  derived: [
    { key: "self-detect", label: "Unambiguous override", predicate: "normDate ignores the latch whenever a component exceeds 12 (a>12 → day-first, b>12 → month-first) — the ladder's correctness does not rest on revision detection alone." },
  ],
  lawModules: ["src/lib/pds-extract.ts (the latch + normDate — lines documented in-file)"],
  writtenBy: ["POST /api/applicant/documents/extract (via parsePdsWorkbook, within #4's pipeline)"],
  notes: [
    "Registered by the 2026-11-30a sweep (the exact 'in-process state across requests' class, like #24's buckets). The in-file safety contract VERIFIED: parsePdsWorkbook is fully SYNCHRONOUS from the latch set through every normDate call, so JS single-threading makes concurrent extractions (the bounded pool of 4 in the extract route) unable to interleave mid-parse — a 2017-form and a 2026-form racing in the same process each complete with their own mode. The latch is only unsafe if a yield (await) ever appears between set and use; the in-file comment is the guard.",
    "Two-state process-global, deliberately NOT per-parse closure state: moving it inside the parser is sanctioned future DX work, not a fix — nothing is wrong today.",
  ],
};

export const ANNOUNCEMENT_DOT_MACHINE: StateMachineDescriptor = {
  id: "announcement-dot",
  title: "Announcement-dot presence poll (mobile dock + More sheet)",
  entity: "UI — shell/mobile-tab-bar.tsx `hasNotices` (the bell's red dot — staff: the Announcement tab; applicant: the More sheet's Announcement row since the 2026-11-30 dock reshuffle)",
  overview:
    "The portal dock's nudge light. The mobile tab bar keeps a boolean lit while the public announcements feed carries at least one row — the reference mock's red dot, wired to the real feed. A failure keeps the last good state: the dot is a nudge, not a status light, so its only dishonesty would be a stale lit dot after the feed empties, never a missing dot on an outage.",
  states: [
    { key: "unlit", label: "Unlit", description: "Feed empty (or nothing fetched yet) — no dot.", initial: true },
    { key: "lit", label: "Lit", description: "rows.length > 0 from the latest successful check — the red dot renders on the bell (staff dock: Announcement tab; applicant dock: the Announcement row inside the More sheet)." },
  ],
  transitions: [
    { from: "unlit | lit", to: "unlit | lit", guard: "Every successful check re-asserts rows.length > 0 — the dot follows the feed both ways (lit on publish, unlit when the last notice retires)." },
    { from: "*", to: "*", guard: "Failed check: keep-last-good (the catch is deliberately silent — a cosmetic surface never toasts).", },
  ],
  derived: [
    { key: "cadence", label: "The 60 s rung", predicate: "rides #43's cadence law via useSilentPoll since 2026-11-30a (previously a hand-rolled setInterval that polled even on hidden tabs); the mount fetch stays in the component per the hook's contract." },
  ],
  lawModules: ["src/components/shell/mobile-tab-bar.tsx (the latch + mount fetch)", "src/lib/use-silent-poll.ts (the cadence, #43)"],
  writtenBy: ["GET /api/announcements (public feed)"],
  notes: [
    "Registered by the 2026-11-30a pass — a 2026-11-30 surface never swept, and the LAST hand-rolled setInterval outside #43's law (its joining the hook was the pass's one code-conformance change: same visible behavior, hidden-tab pause, foreground catch-up).",
    "Deliberately NOT exclusion #10's territory: that exclusion is the staff notifications rail over the dead Notification schema; this polls the live announcements feed and latches a visible affordance.",
    "2026-11-30 dock reshuffle (user directive): the applicant bar swapped its bell tab for a Profile tab, so the lit dot moved WITH the bell — the applicant sees it on the More sheet's Announcement row, staff keep it on the tab. Placement-only change; the latch, cadence and keep-last-good law are untouched.",
  ],
};

// ── Assembly (final) ────────────────────────────────────────────────────────

export const STATE_MACHINES: readonly StateMachineDescriptor[] = [
  APPLICATION_PIPELINE,
  POSTING_PUBLICATION,
  POSTING_DEADLINE_LADDER,
  DOCUMENT_LIFECYCLE,
  PROFILE_COMPLETION_GATE,
  CONTACT_REQUEST_MACHINE,
  USER_ACCOUNT_MACHINE,
  OTP_MACHINE,
  PASSWORD_RESET_MACHINE,
  SESSION_MACHINE,
  DELIVERY_LEDGER,
  AI_PROVIDER_MACHINE,
  AUDIT_TRAIL_MACHINE,
  ROUTER_VIEW_MACHINE,
  APPLY_FLOW_MACHINE,
  SIGNUP_VERIFICATION_MACHINE,
  ONBOARDING_TOUR_MACHINE,
  AI_SUMMARY_RUN_MACHINE,
  PERSONAL_INFO_AUTOSAVE_MACHINE,
  SECTION_EDIT_SESSION_MACHINE,
  CONNECTION_WATCH_MACHINE,
  PDS_INTAKE_RUNNER_MACHINE,
  SAVED_JOBS_MACHINE,
  LOGIN_LOCKOUT_LADDER_MACHINE,
  APPEARANCE_THEME_MACHINE,
  JOB_FORM_DRAFT_MACHINE,
  ERROR_AUTO_RECOVERY_MACHINE,
  RESET_PASSWORD_VIEW_MACHINE,
  SIGN_IN_VIEW_MACHINE,
  PROFILE_WIZARD_NAV_MACHINE,
  AVATAR_UPLOAD_MACHINE,
  DOCUMENT_ATTACH_UPLOAD_MACHINE,
  HASH_PARAM_SUBSTATES_MACHINE,
  // 2026-11-25 security pass — the three machines the audit surface grew
  // AFTER the remnant sweep (index-only; the law modules keep the behavior).
  SECURITY_INCIDENT_MACHINE,
  SOURCE_BLOCKLIST_MACHINE,
  IP_INTEL_CACHE_MACHINE,
  // 2026-11-25c completeness audit — the finds of the three-audience sweep
  // (server guards, derived gates, and the client machines that move them).
  RATE_LIMIT_WINDOWS_MACHINE,
  MQR_VERDICT_MACHINE,
  DIVISION_SCOPE_MACHINE,
  HEALTH_PROBE_MACHINE,
  CAPTCHA_GATE_MACHINE,
  AUDIT_LIVE_FEED_MACHINE,
  SILENT_POLL_MACHINE,
  BATCH_DECISION_MACHINE,
  VACANCY_CELL_MACHINE,
  // 2026-11-26a gap audit — the machines that went implicit AFTER the
  // registry froze: the maintenance gate and its audit family headline the
  // pass; the client coordination stores (dismissal stack, scroll lock,
  // toast channel, pull-to-refresh epoch) and the Role row / AI cache /
  // backup rotation close the rest. The scroll-lock counter is the one
  // lesson codified into a NEW law module; everything else is data.
  MAINTENANCE_GATE_MACHINE,
  DISMISSAL_LAYER_STACK_MACHINE,
  OVERLAY_SCROLL_LOCK_MACHINE,
  TOAST_CHANNEL_MACHINE,
  PULL_TO_REFRESH_MACHINE,
  ROLE_REGISTRY_LIFECYCLE_MACHINE,
  AI_SUMMARY_PROCESS_CACHE_MACHINE,
  BACKUP_ROTATION_MACHINE,
  // 2026-11-27a honest-completeness pass — the last two machines that went
  // implicit after the freeze (the 2026-11-26 security-notice pass built the
  // blocked-source latch and its scramble cascade AFTER the registry last
  // swept): the browser half of the blocklist gate and the presentation that
  // rides on it. Index-only; the law modules keep the behavior. The pass also
  // restored batch-decision reason parity (#44 / #1) and removed the dead
  // contact-only spellings from the application vocabulary map (status.ts).
  BLOCKED_SOURCE_LATCH_MACHINE,
  SECURITY_NOTICE_CASCADE_MACHINE,
  // 2026-11-28a confirm-gate pass — the user directive that a consequential
  // admin/evaluator write confirms before it fires (blocking from the Audit
  // Log dropdown included). One shared dialog component now speaks the plan
  // for six surfaces; the registry indexes the gate so the LAW is data.
  MUTATION_CONFIRM_GATE,
  // 2026-11-30a post-deploy alignment pass — five machines that went implicit
  // after the 2026-11-28a freeze (the useBoardData deepening and the
  // 2026-11-29/30 surface wave), found by a three-agent full-codebase sweep.
  // Index-only; the law modules keep the behavior. The pass also corrected
  // #14's drifted view vocabularies (ai-screening, announcements), extended
  // #33 with the ?id= dossier deep-link family, #4 with the quality-grade
  // ladder, #17 with the walkthrough replay edge, #21 with the probe
  // deadline, and #43 with the loader hook + the JSON-diff exception — and
  // restored machine #12's lost law module (POST /api/admin/ai-provider/test).
  BOARD_LOADER_MACHINE,
  SOURCE_RISK_LADDER_MACHINE,
  SESSION_BOOT_GATE_MACHINE,
  PDS_DATE_MODE_LATCH_MACHINE,
  ANNOUNCEMENT_DOT_MACHINE,
];

export const STATE_MACHINES_VERSION = "2026-11-30a";

/** The payload /api/meta/state-machines serves — pure data, no secrets,
 *  no db reads. Consumers: agents, docs generation, and any human who
 *  prefers curl to archaeology. */
export function stateMachinesPayload() {
  return {
    version: STATE_MACHINES_VERSION,
    generatedAt: new Date().toISOString(),
    machineCount: STATE_MACHINES.length,
    machines: STATE_MACHINES,
  };
}
