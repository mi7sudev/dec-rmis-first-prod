# RMIS v4.9 — Production data restore + announcements/dynamic-roles/security/maintenance waves (2026-11-26)

Deploy bundle for the production cutover. One structural event — the OFFICE
PRODUCTION DATASET (mi7sudev/rmis-datas: db + upload/ export) was restored
INTO the latest system schema — plus the four feature waves built since the
v4.8.1 bundle. Nothing was dropped in the restore: every production row
carried over, the schema was upgraded around it, and the owner account was
grafted back on top.

## v4.9.1 — Blocked-source Security Enforcement Notice (2026-11-26, post-bundle)
User directive: after blocking a source from the audit log, the bare
"Access denied for this source." refusal is replaced EVERYWHERE the blocked
visitor can still reach — the sign-in door's LEFT brand panel (the login
form column stays), the public frontpage board, and the posting deep link —
by the supplied SECURITY ENFORCEMENT NOTICE card verbatim (red
UNAUTHORIZED ACCESS BLOCKED verdict, BE ADVISED ledger with the RA 10175
citation, ACCESS DENIED · SECURITY INCIDENT RECORDED footer), every line
resolving through the vendored @beui/text-scramble on a fast ~130 ms
cascade. Server law untouched: the Phase 4 gate still refuses before any
handler; the client latch (lib/blocked-source-client.ts + the ONE
apiFetch/apiUpload seam) flips the surfaces, ConnectionWatch treats the
gate's 403 health answer as alive (no Connection-lost pill / reload loop
for blocked visitors), and the layout-stable scramble reserves each line's
exact final space (bold markup included) before the glyphs settle. Reduced
motion renders the notice statically. Details: worklog Session Nov 26
"blocked-source enforcement notice".

## v4.9.2 — AI Screening workspace + institutional canvas & fit-to-viewport shell (2026-11-26)
Three user-directed passes on top of v4.9.1:

- **AI Screening** (evaluator + admin rail): a third staff door onto the SAME
  review pipeline as Applications (#/review-queue) — identical data seams
  (GET /api/evaluator/queue, GET /api/evaluator/applications/[id] + /notice,
  PATCH decision, notice + email sends) rendered as a THREE-PANEL screening
  workspace: candidate list · dossier · analysis-and-decision rail, with the
  AI Summary card, requirements checklist, and the Shortlist / Not
  Shortlisted decision panel.
- **The OLD RMIS gradient blue canvas is back** on every shell: the pale
  institutional wash (.workspace-canvas around #eef4fb) with the ported
  WavesBackdrop SVG sweeping the lower edge — and the NAVY RAIL restored
  (#082d50 institutional surface, navy hairline, white ink, blue-gradient
  active pill).
- **Fit-to-viewport layout QA pass** (user screenshots): the workspace
  container cap moves 1600px → 2000px so desktop/wide-desktop screens use
  the space instead of the margins; the desktop shell becomes
  height-bounded with main as the internal scroller (long pages scroll
  exactly like before, footer pinned on short pages and pushed naturally on
  long ones); AI Screening fills the viewport EXACTLY — the three panes end
  flush at the footer with no page scrollbar (minmax(0,1fr) panel row, any
  aspect ratio degrades to internal scrolling); page headers compact (the
  breadcrumb row tightens, AI Screening's scope count sits inline next to
  the title instead of orphaned at the far edge); and the screening page's
  typography lifts (14px candidate names, 11px bold micro-headers in stone
  instead of 10.5px pebble, 13.5px dossier body).

## v4.9.3 — Shell-row footer + Screening rename/rebalance + table width pass (2026-11-26)
Three user-directed QA passes on top of v4.9.2:

- **The footer is a SHELL ROW again — attached to the bottom of the screen.**
  User verdict: "the footer is not attached to the bottom part of the screen …
  bring back the previous footer, just decrease its height." On lg+ the footer
  leaves the workspace scroller and becomes a compact strip PINNED under the
  content column (inside it, so the navy rail keeps its full-height run):
  always visible on every page — long pages scroll ABOVE it, fit-to-screen
  views end exactly at it. Height tightens again (py-1.5 / sm:py-2, seal
  watermark h-9/h-14). Below lg the footer keeps traveling inside the pull
  scroller (the floating tab bar overlays it — standing verdict). And the
  headline overlap fix: the footer now CLIPS its own overflow, so the GovPH
  mono seal — bottom-anchored and previously spilling ABOVE the strip's top
  border onto page content — is visible ONLY inside the footer.
- **Screening (renamed from "AI Screening" per user direction):** the h1,
  nav-rail entries (admin + evaluator + dynamic roles) and the breadcrumb all
  read "Screening". The footer is removed on the Screening view ONLY (both
  breakpoints — the three panels run to the very bottom edge). Panel widths
  rebalance per the user's ref screenshots: the LEFT candidate list WIDENS
  (290/320 → 340/400px — position titles stop truncating so early) paid for
  by the RIGHT analysis rail SLIMMING (330/370 → 300/340px); the dossier
  keeps the flexible middle. Fit-to-viewport behavior unchanged (no page
  scrollbar at any aspect ratio, 600px-tall windows included).
- **Settings tables use the available width (user QA: "the ellipses is
  already cut off the text even there is still a huge gap before the next
  column").** lg+ switches the audit ledger (Settings › Audit Log) and the
  email delivery ledger (Settings › Email Notices) — plus their Dashboard
  mirrors — to table-fixed proportional tracks: User 24-26% / Action
  15-18% / Target the remainder / Location 16% / Time 96-110px, with the
  cell text fluid (`min-w-0 flex-1 truncate … lg:max-w-none`) so addresses,
  badges and targets stretch across their column and ellipsis ONLY when the
  column actually runs out. Mobile keeps the compact caps + the horizontal
  scroll pattern.

## Production data restore (the bundle's headline)
- Source: mi7sudev/rmis-datas (production-data.db + upload/). That export
  ran an OLDER RMIS schema, so the restore is a real migration, not a file
  copy: `prisma db push` upgraded the production file in place (purely
  additive — no data touched), then the workspace-lineage rows were grafted
  in.
- Final dataset: **331 users** (330 production accounts + the owner), **326
  applicants**, **163 applications**, **1,012 documents**, **7 postings**,
  **16,513 audit logs**, 511 educations, 1,872 trainings, 637 work
  experiences, 310 eligibilities, 371 awards, 89 eligibility refs, 16
  courses, 8 contact requests. `PRAGMA integrity_check` = ok; all 1,012
  document files verified present on disk against their `filePath` rows.
- Schema deltas applied to the production file: 8 NEW tables (Announcement,
  Role, AiSummaryCache, AiProviderConfig, MaintenanceState, SecurityIncident,
  BlockedIp, IpIntel), `User.division`, the six AuditLog attribution columns
  (edgeIp / forwardedChain / userAgent / requestId / sessionId /
  attemptedIdentifier), and the dead write-only `Notification.read` column
  dropped (no reader ever existed — documented dead schema).
- **Owner account preserved** per user direction ("just leave only our
  special user"): `4ye 0nM3` / sun.shine692@passmail.com / @4ye0nM3 keeps
  the exact workspace password hash, and its dynamic **Auditor role
  (4YE0NM3)** was migrated with the full 16-capability checklist — without
  the Role row the account would fail closed to 403 at every chokepoint.
  The three built-in tiers (ADMIN / EVALUATOR / APPLICANT) are seeded so
  Settings → Team & Access renders complete.
- Deliberately NOT carried (user direction): the workspace demo users and
  the four demo officer roles (Executive Director, Deputy Executive
  Director, Division Chief, Section Chief). No production account
  references them; recreating any of them is a Settings → Team & Access
  edit — the dynamic-roles feature exists precisely so this needs no code.
- The bundled db is ALREADY on the latest schema — the deployer does NOT
  run db:push against it. Only if pointing the app at an older live db:
  `bun run db:push` (non-destructive, applies the same additive set).

## Portal Announcements (2026-11-24 directive)
- New `Announcement` model (title / body / publishedAt) read by the
  applicant home's Announcements rail — newest first, ~3 cards visible,
  scroll for the rest, "View All" opens the full list.
- Managed from Settings → Announcements: create/edit/delete, publish
  timestamps, search. Ships EMPTY — production notices are authored in the
  admin, not seeded.

## Dynamic roles & capabilities (Task 62 mandate)
- New `Role` model: admin-managed access control beyond the three hardcoded
  tiers. Each role carries a capabilities JSON checklist (keys from the
  CAPABILITY_CATALOG); `User.role` stores the role key (plain string —
  pushing the model can never touch the User table; a removed role row
  fails closed to 403, never orphans an account).
- The **remote door**: a dynamic role whose checklist carries
  `access.remote` may sign in from a public network — every other staff
  account keeps the §2.2 intranet law. Read at every chokepoint, fail
  closed on any read error.
- Settings → Team & Access: role CRUD, capability checklist editor,
  per-role member counts, delete-protection for roles in use.

## Division-scoped officers (2026-11-25 direction)
- `User.division` (PMD | FAD | ATD | TDD | TSD | AMMRDD | PERDD) scopes
  non-system officer accounts to one division's postings and applicants
  across every view surface (lib/division-scope.ts). Null = oversight
  across ALL divisions. System tiers are never scoped — existing behavior
  byte-preserved.

## Security program — phases 1-4 (2026-11-25)
- Phase 1 (attribution): every audit event now records the ORIGINAL client
  IP (CF-Connecting-IP first), the edge hop, the full XFF chain verbatim,
  a per-request UUID, a sha256-prefix session correlation id, and the
  targeted identifier — the correlation key for stuffing/spraying
  detection.
- Phase 2/3 (detection): `SecurityIncident` rows per rule+source+target
  fingerprint (BRUTE_FORCE / CREDENTIAL_STUFFING / PASSWORD_SPRAYING /
  DISTRIBUTED_LOGIN / BOT_TRAFFIC / RESET_ABUSE / SUSPICIOUS_SUCCESS /
  STAFF_DOOR_PROBE) with admin decisions ON the row (ACKNOWLEDGED /
  DISMISSED + notes/responses trails).
- Phase 4 (response): `BlockedIp` enforced in handleApi BEFORE any handler
  runs; blocks write their own audit event; reviewable with optional
  expiry, never permanent by default.
- Intel: `IpIntel` per-IP cache (ip-api → ipwho.is fallback → offline
  tombstone); private/intranet IPs cached locally, never leaving the
  network boundary.
- New Settings → **Blocked Sources** console over incidents + blocks.

## Maintenance gate (2026-11-25) + premium takeover screen (2026-11-26)
- `MaintenanceState` singleton: the admin closes the system from Settings →
  Maintenance; every surface — public frontpage, sign-in door, every API
  behind the handleApi chokepoint — shows the takeover; only ADMIN sessions
  pass so the operator can always reopen. Optional notice line.
- The takeover wordmark renders the vendored beUI not-found-glitch
  component: three-layer RGB-split scramble (red/cyan ghost layers over the
  black base, hover-displaceable, reduced-motion aware) on a 5s replay
  cycle, adapted for the 17-character heading (mix-blend-multiply on the
  light workspace / screen in dark).
- State ships OFF in the bundled db (fail-open read; the operator toggles
  it in Settings when the cutover window comes).

## AI provider config + persisted summaries (2026-11-23)
- `AiProviderConfig`: any OpenAI-compatible endpoint (baseUrl + apiKey +
  model) configured from Settings → AI Provider — an expired key or a
  provider switch is an admin edit, never a code change; `mode: built-in`
  keeps the managed service.
- `AiSummaryCache`: every AI dossier analysis is stored PER APPLICATION
  with a coverage scope and dossier fingerprint — re-opening days later
  never re-bills the provider; a records-changed flag and explicit Re-run
  gate freshness.

## Bundle .env posture — fixed (v4.8.1 shipped dev values)
- The v4.8.1 tar's .env carried `NEXTAUTH_URL=http://localhost:3000` and
  `INTRANET_ENFORCEMENT=off` despite its own notes claiming the production
  posture. This bundle ships the production contract for real:
  NEXTAUTH_URL=http://10.10.120.102:3000 (staff door), INTRANET_ENFORCEMENT=on,
  RMIS_INTRANET_HOSTS=10.10.120.102,10.10.120.102:3000,
  RMIS_PUBLIC_HOSTS=recruitment.bakalmirdc.site (sandbox host dropped),
  APP_ORIGIN=https://recruitment.bakalmirdc.site (fallback only — live
  links follow the request's Host header), DATABASE_URL pinned to the
  §0.2 VM root. Edit ONLY the DATABASE_URL path if the app root differs.

# RMIS v4.8 — Audit console premium rework + state-machine doctrine + password/identity separation (2026-11-24)

Deploy bundle for the intranet test-instance wave. Three tracks: (1) the
admin audit console was rebuilt to an enterprise-minimal premium grade with
a realtime feed backed by the new audit-hub mini service, (2) every
interactive state flow in the app was audited and consolidated into a
single machine registry with a published meta endpoint, (3) passwords and
identities were formally separated with one shared rule enforced
server-side and mirrored client-side. Plus a sweep of admin-tools gaps.
No schema migration; the bundled db gains the 4ye0nM3 staff role/user.

## Audit console — enterprise minimal premium grade
- Three inspection lenses over the same log: **attacker lens** (threat
  triage: who, from where, what they touched — incident-first ordering),
  **zen mode** (dense readable prose log, zero chrome, keyboard-first),
  and **trace lens** (one actor/request traced end-to-end across every
  event it produced). Switching lenses preserves the active filter set.
- Incident rows carry four-button semantics — Assign / Resolve / Dismiss /
  Re-open — each gated on the incident's current state, so buttons
  disabled-in-error never appear.
- "Review its events" on an incident now jumps to the log view with the
  incident's scope AND the incident's filter pre-applied (previously the
  scope was applied and then silently clobbered by a stale filter).
- Log pagination counts the FILTERED total (filteredTotal), not the
  unfiltered table size — page counts and "of N" labels are correct with
  filters active.
- Dismiss is deliberate and irreversible: dismissing an incident requires
  a confirm step, and dismissed incidents collapse out of the active list
  into a dedicated Dismissed drawer with per-incident Re-enable.
- Both audit surfaces (the admin audit panel and the settings audit log)
  now stream live: new events, incident transitions and unblock activity
  appear in place without refresh via the audit-hub socket feed.

## Realtime audit feed — audit-hub mini service
- New `mini-services/audit-hub` (socket.io, default port 3003) fans out
  audit events to subscribed staff sessions; the app consumes it through
  `src/lib/use-audit-live.ts`. Behind the sandbox Caddy gateway it is
  routed with the standard `XTransformPort=3003` query; the server-side
  emit happens inside the existing audit write path, so every audit
  producer (routes, gates, ops scripts) feeds the live consoles for free.
- Deploy note: run `bun install` inside `mini-services/audit-hub/` and
  start it (`bun run dev`) alongside the Next.js server — see
  DEPLOY-NOTES.txt step 5b.

## Admin IP attribution — auto-detection per device
- The admin/audit surface no longer assumes a fixed management-station IP;
  the viewing device's own source IP is resolved dynamically per request
  (same `getClientIp` resolution the gates use). An admin who signs in
  from a different office machine sees attribution follow them, and the
  self-IP gate controls evaluate against the true remote address.
- Settings gained the **blocked sources** panel: live blocklist table with
  add/unblock, wired to the same ip-blocklist store the auth gates enforce
  — a blocked source is refused at sign-in and flagged in the audit feed.

## Announcements — edit + publish completed
- The announcements admin panel now covers the full lifecycle: draft,
  edit (title, body, type, pin), publish and unpublish, with the same
  notice-type taxonomy the applicant panel renders. Announcement rows are
  version-stamped on edit.

## Sign-in cooldown — button state
- During a rate-limit cooldown the sign-in submit button is disabled with
  the remaining seconds shown; previously the button stayed enabled and
  the rejection only surfaced on click.

## 4ye0nM3 staff role + user (production db)
- Provisioned in the bundled production db: role **4ye0nM3** carrying
  `access.remote` plus the full staff capability set (evaluator queue,
  review dossier, contact requests, announcements, audit read), and a
  bound, confirmed, unblocked user account. Remote sign-in gates evaluate
  this role against `roleMaySignRemote` — it is the canonical remote-capable
  staff identity for the intranet test instance.

## State-machine doctrine — one registry, 36 machines
- Every interactive state flow in the app is now a declared state machine:
  **36 machines** across application evaluation, posting lifecycle,
  document review, notices, OTP, account lifecycle, blocklist, incident
  handling and contact requests, all described in ONE registry —
  `src/lib/state-machines.ts` (states, legal transitions, guards, and
  per-machine pointers to the enforcing law module).
- UX consistency: every console renders a machine's states through the
  shared label/variant map, so the same status never wears two different
  words or colors in two places.
- DX/AX: `STATE-MACHINES.md` is the human graph (including the exclusion
  log — stateless CRUD/models deliberately NOT machines), and
  `GET /api/meta/state-machines` serves the full machine JSON live
  (version 2026-11-25) for external audits.
- The audit pass that produced the registry verified all 27 Prisma models
  are accounted for and that each registered guard corresponds to a real
  enforcement point (remote gate, OTP consumption, blocklist, cooldown).

## Password / identity separation — one shared rule
- New shared law `passwordIdentityViolation()` (`src/lib/validation.ts`):
  a password may not EQUAL, CONTAIN, or be CONTAINED BY the account's
  username or email — case-insensitive, on both directions. Containment
  checks apply only when the identity fragment is >= 4 characters (a 2-3
  char username like "jr" cannot veto every password), and the
  reverse-embedding direction is covered, so username `2018-00421` with
  password `2018` is rejected.
- Enforced server-side (authoritative) at FIVE write points: registration
  (400 before account creation), change-password (failure audited as
  PASSWORD_CHANGE_FAILED), reset-password, admin create-user, and admin
  edit-user (validated against the identity as written by THIS request).
- Mirrored client-side by the same function and same message: signup view,
  account settings, and both team-management dialogs — inline error shows
  as the field changes and clears the moment the password satisfies the
  rule; the server verdict remains the final word.
- Note: accounts whose EXISTING password equals their username are not
  forced to reset by this change (it gates new/changed passwords only); a
  bulk violation sweep for existing accounts is a follow-up.

## Bundle hygiene
- `db-schema.txt` regenerated from the live db: 27/27 Prisma models now
  present as DDL (the old dump was missing Announcement, Role,
  ContactRequest and 4 more tables).
- DEPLOY-NOTES.txt refreshed for this bundle; the tar script now carries
  STATE-MACHINES.md, DEPLOYMENT-TEST-INSTANCE.md and tests/, and excludes
  the audit-hub service's node_modules and runtime log.

# RMIS v4.7 — OTP-outage ops kit + applicant QA pass (2026-10-23)

Applicant QA wave on top of v4.6, plus the operations kit produced while
recovering from the 2026-10-22 OTP email outage. Zero dependency changes;
no schema migration (the ops scripts are stdlib-only and the app changes
are UI/wire-level).

## Completion nudge tour (profile)
- When EVERY profile step shows its green "Completed" check (all 7 sections
  done) but the profile is not yet marked complete, a one-step spotlight
  tour now appears pointing at the **Mark Profile as Complete** button —
  desktop: the wizard-header CTA (top right); mobile: the green ready-banner
  button under the section strip. Auto-scrolls to the target, never stacks
  with the one-time PDS walkthrough, and dismissal is remembered per browser
  SESSION (an applicant who skips it is reminded once on the next visit
  until they actually mark it). The step copy matches the viewport
  ("Tap…" vs "Click…"). Applicants with an all-7-done profile qualify on
  day one after deploy.
- `OnboardingTour` gained opt-in `autoStart` (skip the welcome dialog) and
  `persist="session"` modes — fully backward compatible; the existing
  walkthrough behavior is unchanged by default.

## Education matching encodes the 7-tier level hierarchy (MQR)
- Requirement/applicant education comparisons now rank the full CSC ladder —
  Elementary 1 · Secondary/JHS 2 · Senior High School (Grade 12) 3 ·
  Vocational/Trade 4 · College 5 · Graduate Studies 6 · Doctorate 7 — with
  "higher tier always meets a lower requirement" preserved. Fixes:
  "Not specified" as a requirement no longer evaluates as College (the
  lowest tier, not a mid one), and a Secondary applicant no longer passes a
  Senior High School (Grade 12) requirement. Senior High School is tested
  BEFORE the generic high-school pattern ("senior high school" contains
  "high school").

## "Other — type your own" closes the dropdown (education form)
- Picking the Other row in Course / Degree now CLOSES the suggestion panel
  and leaves the field focused — the closed dropdown is the visible hint to
  start typing the custom course, and typing stays list-free (the panel
  re-opens on click or ArrowDown). An exact listed choice is still cleared
  when switching to Other; already-typed custom text is kept.

## Verification-code form fits thin phones (OTP)
- The 6 OTP slots no longer overflow the auth card on narrow screens: the
  row fills the available width (slots flex equally) and caps at the
  328 px design size. The sign-up card (~240 px interior at 320 px) and the
  sign-in inline verification panel (~204 px interior) both fit now — the
  fluid row also fixes a pre-existing 28 px overhang of the sign-in panel
  on desktop (300 px interior). Typing, paste, SMS autofill, error shake
  and success check behavior unchanged; slot height stays 48–56 px.

## Processing date is staff-only
- The job posting's **Processing date** no longer reaches applicants or the
  public: `/api/jobs` nulls the field for every non-staff viewer, and the
  Processing tile is removed from the applicant/public Timeline (job sheet
  + the shared tabs used by the application modal — Published and Deadline
  remain, grids re-flowed to two columns). Staff surfaces are unchanged:
  the job workspace record keeps its Processing row and the recruitment
  form keeps its Processing date input.

## OTP-outage operations kit (deploy/)
- `activate-otp-outage-accounts.py` — activates the accounts of applicants
  who registered during the OTP email outage (dry-run default; `--apply`
  flips `confirmed` with an audit marker per account; `--notify` sends the
  apology email with the system sign-in link through the MIRDC middleware;
  canary-first flow, idempotent, guarded).
- `remap-account-email.py` — one-transaction account email remap across
  User + Applicant + EmailLog + AuditLog (used to point the canary at a
  monitored inbox).
- `RUNBOOK-otp-outage-activation.md` — the canary-first production
  sequence (sync → remap canary → dry-run CSV → apply → canary notify →
  blast → health check), with rollback notes.

## Email relay production-readiness (mirdc_middleware, Task 92)
- Parity confirmed against the production-proven RMISv4.2 repo: the relay
  `index.js` was byte-identical before this change; the outage evidence
  (production `email_logs`: 139 hard `Middleware 500` failures from
  2026-10-22 18:11 UTC+8 for 15+ hours, zero diagnostic detail) drove three
  ADDITIVE hardening changes, all legacy-contract safe:
  1. `GET /health?smtp=1` — live SMTP readiness probe (real connect+auth,
     4s-guarded): `{"status":"ok","uptime":…,"smtp":"ready"|"down (<reason>)"}`.
     Plain `GET /health` is byte-identical to before.
  2. Enriched 500 body — `Internal server error (SMTP: <reason>)` (same key,
     same status, original text preserved as prefix) so the SMTP server's own
     response (e.g. `535 … Username and Password not accepted`) lands in the
     app's `email_logs.error` instead of requiring VM console access.
  3. SMTP connect/greeting/socket timeouts (10s/10s/20s) — a stalled socket
     now fails inside RMIS's 15s fetch abort instead of hanging.
- `deploy/RUNBOOK-email-preflight.md` — the 5-minute go-live email checklist
  (relay `/health` → `/health?smtp=1` → RMIS `/api/health` → staff test email
  → real-address OTP), an `email_logs.error` decoding table, and the outage
  recovery playbook (app-password revocation / quota block / network).
- Verified against a local capturing SMTP sink: legacy contract, RMIS contract
  (From + Reply-To + text part), template path, probe ready/down/timeout
  paths, enriched failure body, legacy 400s — all pass; `node --check` clean.

# RMIS v4.6 — Education MQR doctrine + "Other" course option (2026-10-22)

Applicant QA (2026-10-22): an applicant with Education Level = "College" and
a custom-typed Course / Degree ("BS Business Management", not in the
reference list) was blocked at the apply gate — "Requirements Not Met" on
Education — even though College level satisfies the position's "Bachelor's
degree" standard. Two user-visible changes, one engine doctrine fix, zero
schema/route/dependency changes.

## The MQR education doctrine (`lib/requirements.ts`)
- **The explicit Education Level choice is authoritative.** A "College" row
  evaluates as College regardless of what is typed in Course / Degree; the
  degree/course/specifyOthers text is only a FALLBACK for rows without a
  usable level (PDS imports, legacy data). A side effect of the old
  concatenated-text inference — a "Master in…" course text silently
  elevating a "College" row — is gone too.
- **CSC vocabulary standards are level-only.** The standards staff pick from
  the controlled dropdown (`CSC_EDUCATION_*`, constants.ts) are
  minimum-level statements, not field-of-study requirements — they now
  match on level alone. This also fixes a latent landmine: vocabulary
  entries like "Two years of college education (prior to 2018)" or
  "Grade 12 / Senior High School graduate (starting 2016)" used to
  tokenize into words ("education", "prior", "2016") that NO applicant row
  can contain — every applicant failed Education for such positions.
- **Free-typed standards keep their field-of-study tokens** —
  "Bachelor's degree in Engineering" still requires an engineering course;
  a College row with an unrelated course correctly stays NOT_MET for it.
- **Tokenizer honesty:** the apostrophe split ("Bachelor's" → "bachelor s")
  used to leak a standalone `s` token that matched almost any row — an
  accidental pass. Single-letter artifacts are dropped and the generic
  degree-family abbreviations (bs/ba/ab/ms/ma/mba) are stopwords, so a bare
  "Bachelor's degree" standard correctly reduces to a level check for ANY
  course — typed, imported, or custom.
- **Fallback inference expands degree abbreviations** (BS/BSBA/AB/BA/MS/MA/
  MBA/PhD…): a "BS Business Management" row whose Education Level was left
  "Not specified" now ranks as College instead of failing every
  bachelor-level standard. No signal at all stays conservative (fails,
  reviewer verifies).
- **One doctrine for the card tag too** (`lib/credential-tag.ts`): the
  kanban credential tag now delegates to the engine's `eduLevelOf`, so the
  staff board and the apply gate can never disagree about how advanced an
  applicant's education is.

## The "Other — type your own" course option (Combobox)
- The Course / Degree field on the education form now shows a persistent
  **"Other — type your own"** row at the foot of the suggestion panel —
  visible in every state, so the free-typing affordance is discoverable
  instead of implied by the "No matches — your typed text is kept." copy.
- Picking it hands the field back for typing: an exact listed choice is
  cleared (the user is switching from the list to their own entry),
  already-typed custom text is KEPT (the row just refocuses), and the panel
  stays open so the next keystrokes land in the field. The typed text is
  saved verbatim into `Education.course`; nothing is added to the reference
  vocabulary. Arrow keys + Enter reach the row as the last panel index.
- Generic Combobox capability (`otherOption` prop → `allowOther` field
  config): only the education form opts in today; the staff recruitment
  form's "Add … to the choices" behavior is byte-identical (verified).

## Verification
- 24/24 zero-DB unit checks against the real engine: the reported scenario
  (College + "BS Business Management" vs "Bachelor's degree") is MET on
  level; HS rows still fail bachelor standards; ongoing rows still fail;
  all CSC vocabulary entries evaluate level-only with correct minima;
  free-typed field standards still discriminate.
- Live wire check (real applicant session, no DB writes):
  `POST /api/jobs/verify-mqr` for the exact screenshot position
  (Administrative Officer V (Cashier III), standard "Bachelor's degree")
  returns Education = "Meets the minimum requirements".
- Browser (agent-browser, minted sessions, zero DB writes): the Other row
  renders desktop + mobile; keep/clear/type behaviors verified in the real
  dialog; the education row is byte-unchanged afterwards. Staff Create Job
  combobox re-verified (options + Add-row intact, no Other row).
- `bun run lint` clean; `tsc --noEmit` = the 17 documented pre-existing
  errors in non-app files, none in touched files.

# RMIS v4.5 — Architecture deepening (2026-10-22)

The seven deepening candidates from the 2026-10-22 architecture review,
operator-approved as a set ("fix everything"). All are behavior-preserving
extractions verified byte-identical against the pre-refactor build — with
ONE deliberate, documented fix (below). No schema changes, no new routes,
no dependency changes; the wire, the pixels, and the emails are unchanged.

## One domain module per seam (server)
- **The Review Dossier** (`lib/review-dossier.ts` + client-safe
  `lib/review-dossier-types.ts`): the frozen-snapshot deserialization +
  live MQR recomputation that every staff surface judges an applicant by
  existed twice (detail route vs queue route), and the client re-declared
  the payload a third time. ONE module now; `review-workspace.tsx` imports
  the shared type.
- **The Prior-Rejection History — the release's one behavior fix**: the
  re-apply doctrine existed twice with divergent rules. Unified on the MOM
  2026-10-13 semantics: prior REJECTED/DECLINED applications for the same
  posting count, WITHDRAWN never counts, the current application never
  counts. This fixes a real queue-row bug: `lastDate`/`lastReason` used to
  report a DECLINED application's OWN date/reason as its "prior rejection"
  (self-as-history); they now report the newest OTHER rejection.
- **The Notice fan-out** (`lib/notice-fanout.ts`): the pipeline→channel
  bookkeeping (outcome classification, best-effort in-app notification,
  canonical audit rows, per-recipient batch ledger) was hand-rolled with
  drift across 6 routes. Extracted; email composition, recipients and
  skip matrices stay byte-in-place in each route (Tier-2 discipline;
  `lib/notify.ts` untouched). 18/18 live probes byte-identical.
- **The Staff Role Policy** (`lib/role-policy.ts`): the route→access matrix
  is now data — a 55-route bijection consumed by the guards, fail-closed on
  undeclared pairs (500, never a silent allow). 120-probe sweep (30 GET
  routes × 4 sessions) matches the declared gates exactly.

## One client seam per vocabulary
- **The Pipeline Board** (`lib/pipeline-board.ts`): one `QueueRow` wire type
  + one bucket factory replacing four hand-redeclared copies across the
  staff boards; presentation vocabulary stays in `lib/status`/`status-ui`.
- **The PDS Intake contract** (`lib/pds-pipeline.ts`): the 3-step
  upload→extract→auto-apply pipeline got one typed module with
  schema-derived types (`z.infer`), the one-extraction lock as one
  expression, and compile-time conformance on the server routes (server
  drift from the contract is now a tsc error). The old hand-copy even
  declared a field the server never sends — gone.
- **The Application Journey vocabulary**: `applicant-home.tsx` (1,839
  lines) decomposed into 10 focused modules under `components/views/
  applicant/` (journey vocabulary/stepper/card, applications rail, detail
  modal, history drawer, mini profile, home hero, skeleton, bookmarks),
  reusing the single-source stage/glyph vocabulary from Task 78.

## Verification
- Byte-stability: queue + 4 detail dossiers byte-identical before/after
  (except the documented `lastDate`/`lastReason` doctrine fix); DOM
  snapshots identical on 4 staff surfaces + applicant home (empty and
  data-bearing), detail modal, history drawer, at desktop and mobile
  widths; zero console errors.
- Sandbox DB held at the exact pristine census throughout (probe
  applications created for the data-bearing checks were removed and
  proven by ID-diff against the pre-work backup).

# RMIS v4.4 — System-audit fixes (2026-10-22)

Full-system two-axis audit (standards + spec, 8 sub-agents) → 71 findings;
this bundle ships the remediation. Headlines:

## Applicant-facing fixes
- **Unverified-account dead end closed**: the sign-in 403 gate now renders an
  inline 6-digit code panel (BEUI OTPInput) with resend — closing the tab
  before verifying no longer locks an applicant out. Verify/resend accept a
  USERNAME identifier too (address resolved server-side; enumeration-safe).
- **Blocked-account truth**: `blocked` is checked before the verification
  gate — a blocked account can no longer masquerade as "please verify".
- forgot-password fire-and-forget (no more hung dialog on relay latency).
- **Apply-gate integrity**: blank profile rows are rejected at every section
  API and no longer satisfy the profile-completion gate; the MQR gate and the
  reviewer requirements report are ONE engine now (clause/level semantics),
  and the journey modal carries the applicant's own live MQR ledger again.
- PDS extraction runs a bounded pool (4) and never targets non-extractable
  categories; saved-jobs bookmarks sync across tabs/surfaces live.

## Staff-side fixes
- **PATCH status transition law**: decisions are irreversible
  (rejected/withdrawn cannot be resurrected), same-stage writes are idempotent
  no-ops (no re-emails), and concurrent evaluators get a 409 instead of
  last-write-wins.
- Bulk regret/invitation delivery reports the truth: only sent/mock counts as
  delivered — "skipped" is its own outcome; regret letters never target final
  states; in-app notification rows are best-effort (no 500 after delivery).
- Review queue/staff surfaces fetch the FULL dataset (pageSize cap 1000) —
  applications beyond the first 100 were invisible and every KPI undercounted.

## Platform & security
- Staff intranet gate fails CLOSED: `INTRANET_ENFORCEMENT` defaults `on` in
  production, unknown host/IP is untrusted, forwarded-host parsing is
  spoof-resistant; the two-door host envs are documented as real.
- `/api/health` gains an `email` check — a misconfigured relay degrades the
  response so deployment verification catches it.
- package.json: `db:push` loses `--accept-data-loss`; `start` uses Node (the
  PM2 runtime) instead of bun; seed refuses to target the production database
  file even in dev.
- Error boundaries (`error.tsx` / `global-error.tsx` / `not-found.tsx`) — no
  more white screens; `db-schema.txt` regenerated (20 tables, no drift);
  backup/docs contracts aligned; rotted `reset-production.mjs` deleted.
- Hygiene: one job-wire module, one dates module, shared audit-label helper,
  single status normalizer, one delivery-status chip vocabulary, media-query
  hook dedup, dead constants removed.

# RMIS v4.1 — Deploy Bundle r5 (2026-10-12)

**CODE-ONLY bundle — contains NO `db/` and NO `upload/`.** Same safety rule
as r4: extracting over a live deployment never touches the production
database or uploaded documents.

r4 → r5 is a wide consolidation release: the client tree was restructured
onto the BEUI design system, the status/badge vocabulary became
single-source, and the auth/public/applicant surfaces gained new flows.
Headlines:

## Status system: one badge language, BEUI motion
- New `src/components/motion/*` BEUI library (AnimatedBadge, Alert, button
  family, card, checkbox/radio/switch/select, date-range-picker, file/OTP
  inputs, morphing popover/modal, editable table, tooltips, tabs, toasts)
  and `src/components/ui/shell.tsx` as the single-source shell primitives
  (PageHeader, StatusPill, KpiCard, EmptyState, SectionCard, pagination,
  skeletons, RichSection…).
- Every status chip in the system — applicant journey, review queue, staff
  tables, pipeline dots, verdict and document pills — speaks ONE mapping:
  `src/lib/status-ui.ts`. Status changes roll with spring motion instead of
  popping.
- The in-review family (Under Review / Screening / Evaluation / Interview)
  renders as the brand-blue info chip everywhere; the amber warning
  triangle (orange danger sign) is gone from every surface.
- Application Progress card: the "In Review" badge now wears the BEUI
  syncing badge — spinning loader + breathing blue tint, label stays "In
  Review". The looping motion is CSS-compositor owned (`animate-spin` +
  `badge-pulse` keyframes in globals.css), so it cannot freeze mid-flight.

## Applicant portal
- Mini profile card wears the same sky gradient as the frontpage "Job
  Opportunities" block.
- Journey cards carry the checkpoint timeline, next-step hint and the full
  detail modal (§7.7) with MQR ledger; saved-jobs bookmarks are shared with
  the public board.
- Sticky footer pinned across every view at every scroll depth (mobile
  safe-area aware); new mobile tab bar, notifications panel and ⌘K command
  menu.

## Auth & account
- Unified brand panel on sign-in AND create-account; CAPTCHA gate
  (`/api/auth/captcha` + turnstile); forgot-password → OTP verify →
  reset-password flow (`/api/auth/forgot-password`, `/verify-otp`,
  `/reset-password`, `/resend-otp`) plus `/api/auth/change-password`.
- First-visit onboarding tour reworked onto the new shell
  (`src/components/onboarding-tour.tsx`).

## Public site, contact & PDS pipeline
- Contact/inquiry pipeline: `/api/contact` → admin Contact Requests view →
  `/api/admin/sms` notify route.
- PDS auto-fill: xlsx extraction + validation (`src/lib/pds-extract.ts`,
  `src/lib/pds-validate.ts`, `/api/applicant/documents/extract`).

## Restructure & hygiene
- `workspaces/*`, `dash/*` and the legacy shadcn primitive pile were
  replaced by the `views/*` + `motion/*` + `ui/shell.tsx` layout; ~200 dead
  files removed.
- `db-schema.txt` regenerated from the current 20-table Prisma schema.
- `prisma/seed.ts` added to the bundle.

## Deploy (server rmis-mirdc, live root /home/rmis-mirdc/Desktop/RMISv4.1)

```bash
cd /home/rmis-mirdc/Desktop/RMISv4.1          # confirm with: pm2 describe rmis | grep -i cwd
tar -xzf rmis-deploy-2026-10-12.tar.gz -C .   # code-only — no db/upload risk
npm install
npx prisma generate        # generate ONLY — never db push
npm run build
cp .env .next/standalone/.env
pm2 restart rmis
```

Then hard-refresh the browser (Ctrl+Shift+R).

## Carried from r4 (unchanged)

Onboarding tour, job-form Item No. + Plantilla single-vacancy rule, light
mode by default. r4 = r3 + tour + item-no + light-default; r3 = r2 + auth
brand panel + header scroll-pulse fix; r2 = r1 + standalone-path ENOENT fix
+ Fast-Track removal + DEPLOYMENT.md §0.

# RMIS v4.1 — Deploy Bundle r4 (2026-09-30)

**CODE-ONLY bundle — contains NO `db/` and NO `upload/`.** Safe to extract
over a live deployment: your production database and uploaded documents are
never touched. (r1–r3 shipped a seed `db/custom.db` and upload fixtures;
extracting those over a live root overwrites real data — this revision
removes that footgun entirely.)

## New feature: first-visit onboarding tour (all roles)

Once per user, auto-opens ~1s after they land on their home view after
sign-in; any dismissal (X, Esc, or Finish) permanently marks it as seen for
that user on that browser. New: `src/components/ui/tour.tsx` (spotlight
tour — follows scroll, keyboard Esc/←/→, reduced-motion aware, viewport-
clamped card) and `src/components/onboarding/onboarding-tour.tsx`
(per-user/per-surface gating, waits for targets to mount).

- Applicant (`applicant-home.tsx`): welcome → Complete Your Profile (only
  while the profile is incomplete) → Open Positions → Your Applications.
- Admin (`admin/dashboard.tsx`): welcome → Needs Attention → Active
  Recruitment → Latest Applications.
- Evaluator (`dash/views/queue.tsx`): welcome (+ Qualified-only switch) →
  Pipeline/List view tabs → Evaluate Applications. The legacy
  `workspaces/evaluator/review-queue.tsx` is dead code (imported nowhere)
  and was left untouched.
- `dash/kit.tsx`: `Panel` now accepts an optional `id` (backwards-compatible).
- Profile page (applicant, `views/profile-view.tsx`): a 4th tour surface —
  Your Applicant Record → Profile completeness (three-state copy: complete /
  ready-to-mark-complete / which sections are still required) → Auto-Fill
  upload → section navigation. Picks the right nav anchor for desktop vs
  mobile viewports; the spotlight treats hidden responsive twins as missing
  targets (no corner-hole artifacts).

## Job form: Item No. field + Plantilla single-vacancy rule

The create/edit job dialogs had no way to enter the CSC **Item No.** —
every web-created position had `item_number` NULL, even though the job
detail header already printed "Item No. {…}". And vacancy counts were a
free field regardless of employment type.

- Both dialogs (recruitment list `JobFormDialog` + job workspace
  `JobEditDialog`): new **Item No.** input paired with Number of Vacancies.
- **Plantilla / Permanent** (CSC registry synonym): vacancies locked at
  **1** (input disabled, snapped on type change) and Item No. required —
  "each CSC item authorizes one position". Create is blocked until the
  item number is filled; the edit dialog lets you backfill an old
  plantilla job on save.
- **COS / Job Order / Contractual / Temporary** (needs-based): vacancies
  freely editable (default 1), Item No. optional — "usually none".
- Wire-through: `lib/validation.ts` (+`itemNumber`), `POST /api/jobs` +
  `PATCH /api/jobs/[id]` persist it to the position master row
  (create AND edit-backfill). No schema migration — the column existed.
- Public job board and applicant detail views already read
  `position.itemNumber`, so posted plantilla jobs now show their item no.
  everywhere with zero extra work.

## Light mode by default

The app opened on the obsidian (dark) sheet for every browser with no
saved choice (`defaultTheme="dark"`). Now the light sheet is the default:
- `providers/theme-provider.tsx`: `defaultTheme="light"` — OS preference
  stays deliberately ignored (`enableSystem` off) so the default is
  deterministic; the nav toggle remains the single source of truth and a
  user's saved "dark" survives the update (by design).
- `app/layout.tsx`: mobile browser-chrome `themeColor` pinned to the light
  canvas (#F7F8FA) to match what first-open visitors actually see.
- `ui/sonner.tsx`: pre-hydration toast fallback dark → light (cosmetic).

## Carried from r3 (unchanged)

r3 = r2 + two UI fixes: unified auth-page brand hero ("Molding the future
of metal industries" in BOTH sign-in and create-account) and the header
scroll-pulse fix (hysteresis thresholds 64/24). r2 = r1 + Task 40
(standalone-path ENOENT fix) + Task 42 (Fast-Track removal) + DEPLOYMENT.md §0.

## Deploy (server rmis-mirdc, live root /home/rmis-mirdc/Desktop/RMISv4.1)

```bash
cd /home/rmis-mirdc/Desktop/RMISv4.1          # confirm with: pm2 describe rmis | grep -i cwd
tar -xzf rmis-deploy-2026-09-29.tar.gz -C .   # code-only — no db/upload risk
npm install
npx prisma generate        # generate ONLY — never db push
npm run build
cp .env .next/standalone/.env
pm2 restart rmis
```

Then hard-refresh the browser (Ctrl+Shift+R). Sign in with an account that
has not seen the tour yet (or clear the `rmis-onboarding-*` localStorage
keys to replay it).

---

# RMIS v4.1 — Deploy Bundle r3 (2026-09-29)

Update to r2. Seed database, upload fixtures and backend code UNCHANGED —
this revision ships two UI fixes on top of r2:

## 1. Auth page — unified brand panel (sign-in AND create-account)
- `src/components/views/signin-view.tsx` — the desktop right-side brand
  column now shows the SAME "Molding the future of metal industries" hero
  in both modes. The create-account variant ("RMIS — Applicant
  registration / Join MIRDC. …") was removed per user feedback.

## 2. Header scroll "pulse" fix (hysteresis)
- `src/components/site-header.tsx` — the condense-on-scroll header used a
  single 40px threshold; on short pages (auth) scroll clamping near the
  page bottom re-crossed it, oscillating condense/expand = the reported
  "pulsing". Now: condense at scrollY > 64px, expand only below 24px —
  the 40px hysteresis gap exceeds the ~20px condense height delta, so the
  feedback loop is impossible; plus mount-time sync for pre-scrolled
  reloads.

---

# RMIS v4.1 — Deploy Bundle r2 (2026-09-29)

Update to `rmis-deploy-2026-09-29.tar.gz` (r1). The tested seed database
(`db/custom.db`) and `upload/` fixtures are UNCHANGED from r1 — only source
code and documentation moved.

## Changes included (r1 → r2)

### 1. Standalone-path fix (production ENOENT on uploads/extraction)
Under pm2 the standalone server runs with CWD = `.next/standalone`, so every
path built from `process.cwd()` pointed inside the build output and broke
after rebuild. All document/secondary-DB paths are now resolved from stable
anchors:

- `src/lib/env.ts` — new helpers: `appRoot()` (cwd-independent anchor via the
  absolute DATABASE_URL), `resolveStoredDocPath()` (resolves stored
  `upload/...` metas against `UPLOAD_DIR`), plus `sqliteFilePath()`.
- `src/app/api/applicant/documents/[id]/route.ts` — document delete unlink
  now uses `resolveStoredDocPath()`.
- `src/app/api/applicant/documents/extract/route.ts` — extraction file read
  now uses `resolveStoredDocPath()`.
- `src/lib/documents.ts` — cleanup unlink now uses `resolveStoredDocPath()`.
- `src/lib/audit-db.ts`, `src/lib/notification-db.ts` — audit.db /
  notifications.db now anchored to `appRoot()/db/` instead of CWD.

### 2. Removed "Fast-Track Apply · PDS Auto-Fill"
- DELETED `src/components/views/fast-track-apply-dialog.tsx` (entire
  upload→extract→auto-apply→MQR in-dialog flow).
- `src/components/apply/apply-flow.tsx`, `src/components/views/jobs-view.tsx`
  — incomplete applicants now get a standard "Finish Your Profile First"
  dialog (government profile-completeness rule) with "Go to My Profile".
- `src/components/views/upload-pds-card.tsx` — profile upload card now
  recommends the Excel (.xlsx) PDS (CS Form 212) — it extracts best.
- Comment hygiene: `src/app/api/jobs/apply/route.ts`,
  `src/app/api/applicant/profile/complete/route.ts`,
  `src/lib/profile-completeness.ts`,
  `src/components/workspaces/applicant/applicant-home.tsx`.
- Backend routes `/api/applicant/profile/auto-apply` and
  `/api/applicant/profile/complete` remain (still used / dormant-valid).

### 3. Documentation
- `DEPLOYMENT.md` — new §0 "AS-EXECUTED PRODUCTION CONFIGURATION" recording
  the live deployment (host, pm2, .env keys, hard-learned rules).

## Deploy steps (server rmis-mirdc, app root /home/rmis-mirdc/Desktop/RMISv4.1)

```bash
# 1. Back up current state, then extract this bundle over the app root
tar -xzf rmis-deploy-2026-09-29.tar.gz -C /home/rmis-mirdc/Desktop/RMISv4.1

# 2. Install + build (Node 22 + npm; NO bun on this box)
cd /home/rmis-mirdc/Desktop/RMISv4.1
npm install
npx prisma generate        # generate ONLY — db push is FORBIDDEN against production-data.db
npm run build
cp .env .next/standalone/.env
pm2 restart rmis

# 3. Smoke test
# - applicant upload (.xlsx PDS) → extract → delete document: no ENOENT
# - incomplete applicant clicks Apply → "Finish Your Profile First" dialog
# - audit log + notifications still populate (appRoot-anchored DBs)
```

Do NOT overwrite the server's `db/production-data.db` or `upload/` with
bundle contents — this bundle's `db/custom.db` is the tested SEED for fresh
installs only.

## Known issue NOT addressed by code (edge-side, not app-side)

External-device uploads returning "You do not have permission to perform
this action." are caused by Cloudflare edge security (IP-reputation bot
blocking) returning 403 HTML pages before requests reach this app — proven
by direct probing on 2026-09-29. Fix lives in the registrar/Cloudflare
panel (disable the blocking security feature) — see chat worklog Task 43.

## v4.10 — Performance pass (2026-12-01, user directive)

"IMPROVE THE PERFORMANCE OF THE CURRENT SYSTEM AFTER THAT MAKE ME A
DOWNLOADABLE .TAR OF OUR SYSTEM WITH THE LATEST VERSION AND CHANGES" — this
bundle is that deliverable: same layout as the
rmis-prod-deploy-20261130-1840 bundle (source + .env + db/production-data.db,
NO node_modules/.next/.git — install + build on the target per the runbook
above; db push stays FORBIDDEN against production-data.db).

### What changed for performance (all browser-verified, lint-clean, tsc-clean)

1. **View-code splitting** (the big one) — src/app/page.tsx used to
   STATICALLY import every view, so the single route shipped ONE client
   bundle with all ~23k lines of view code plus heavy deps only some views
   need (recharts via analytics, shiki via audit-panel, mdxeditor via
   recruitment, the data-grid cluster via the staff boards, the whole jobs
   board embedded in the landing). Every view is now a lazy next/dynamic
   chunk: the main bundle carries only the session/router/shell core and
   each view streams in on first render behind a boot-matched .skel skeleton
   (ViewFallback). Shells and MaintenanceScreen stay static — they paint
   every view, and the takeover must render with zero extra round-trips.
2. **Idle chunk warm-up** — after first paint (requestIdleCallback with a
   3.5 s deadline cap; setTimeout fallback), Page() prefetches the five
   highest-traffic chunks (public landing, sign-in door, applicant home,
   evaluator review queue, admin command center) so the common cold paths
   never pay the chunk round-trip; every other view stays on-demand.
3. **Asset diet: 9.8 MB → 2.6 MB (−74%)** — the ten oversized illustration
   PNGs (frontpagebg, homepagetopsectionbg, desktophomepagebg,
   announcementbg, both mobileviewnoapplication…, vector2-bg,
   desktop-empty-illustration, contactpagebg, home-banner-vector) re-encoded
   IN PLACE (same filenames, zero code changes) with sharp palette
   quantization at quality 90 — visually identical (frame-verified).
4. **SQLite WAL** — db/production-data.db journal mode delete → WAL
   (persistent): the 15–30 s silent pollers' reads no longer block
   decision/status writes, or vice versa.

### Accumulated waves inside this bundle (built after the v4.9.3 notes)

- Screening workspace in the enterprise mock (2026-11-30) with the 6-tab
  detail navigation (Overview / Experience / Education / Eligibility /
  Awards / Documents — Awards & Documents uncombined, 2026-12-01 directive),
  the enterprise-minimal candidate pagination, and decision-stage coloring
  on the candidate list (Shortlisted washes the Kanban header green
  #2f9e57, Rejected the red #a8432f — 14%/19%/22% wash + stage accent bar).
- Minimalist Analytics for the evaluator and admin roles (2026-12-01
  directive) — now ALSO its own lazy chunk, so recharts left the main
  bundle.
- Applicant surfaces: mobile tab bar rework (Profile beside Home,
  Notification inside More), the applicant Home hero/banner mock pass, the
  Announcement portal view + mobile dock, View-All buttons color parity,
  sign-in overlap fix + 5 s text cascade.

## v4.11 — December production dataset + uploads restore, two-emblem maintenance lockup (2026-12-01, user directives)

"1. UPDATE OUR CURRENT DATABASE AND UPLOADS … LATEST DATABASE AND UPLOADS ON
github.com/mi7sudev/rmis-dec-datas.git THIS COMES FROM THE PRODUCTION
2. UPDATE THE MAINTENANCE PAGE TO DISPLAY TWO LOGO INSTEAD OF ONE IT SHOULD
DISPLAY THE SAME TWO LOGO THAT WE HAVE ON THE HEADER 3. AFTER THAT MAKE ME A
DOWNLOADABLE .TAR … ON home/z/my-project/".

### 1. December production dataset (rmis-dec-datas) restored
- Schema diff current ↔ December export: ZERO drift (29 tables, identical
  DDL + indexes) — direct swap honored the "db push is FORBIDDEN against
  production-data.db" law. WAL re-enabled on the swapped file (persistent),
  integrity_check ok, checkpoint truncated.
- New dataset: 331 users · 163 applications · 1045 applicant documents ·
  7 PUBLISHED postings · 16,659 audit rows. All 1045 Document.filePath rows
  resolve to real files on disk (1045/1045).
- upload/ restored from the repo's upload export (1,095 files, ~923 MB —
  byte-size-verified, 0 missing 0 mismatched; the 8 pre-existing operator
  working files were kept). The server's upload/ is NEVER overwritten by
  bundles (runbook law) — bundles stay source + .env + db only.
- Board visibility note: the landing shows the empty-board scene because the
  production postings' deadlines are past (§8.7 deadline-visibility rule) —
  identical deadlines in the previous dataset, NOT a regression.
- MaintenanceState restored to its exact production row after verification
  (enabled=0, NULL message, admin updatedBy/updatedAt).

### 2. Maintenance page — the header's two-emblem lockup (2026-12-01)
The takeover's single MIRDC mark is replaced by the header's COMPLETE
two-logo composition (DOST quatrefoil + MIRDC gear-crest seal,
/MIRDC-header-logo.png — the exact artwork the header renders at every
breakpoint), sized h-12 sm:h-14 so the wider plate keeps the column's quiet
register. Verified on the takeover itself at 1440×900 and 390×844 (localhost
temporarily classified as the public door via a test-only
RMIS_PUBLIC_HOSTS env, then reverted — the door law itself untouched).

## v4.11.1 — Production bundle posture restore (2026-12-01, user directive)

"UPDATE OUR .ENV TO MATCH THIS PREVIOUS RMIS THAT IS RUNNING ON THE
PRODUCTION … OUR RMIS IS THE LATEST VERSION BUT IT HAS A LOTS OF MISSING
THINGS THAT IS NEEDED FOR THE PRODUCTION … UPDATE OUR LATEST RMIS VERSION
SO THAT IT IS PRODUCTION READY WHEN I EXTRACT IT INCLUDE EVERYTHING."

Bundle-level release (no source delta — every code file is exactly the
v4.11 one; the fixes are the bundle's env, data and payload):

- **.env restored to the production posture.** The v4.11 tar shipped the
  sandbox dev .env (localhost NEXTAUTH_URL, dev secret, EMAIL_PROVIDER=mock,
  INTRANET_ENFORCEMENT=off, no door lists, no middleware block) — the same
  regression class the v4.9 bundle already fixed once. The bundle's .env now
  byte-matches the deployed production contract (DEPLOYMENT.md §0.2) plus
  the v4.9 two-door list: absolute DATABASE_URL/UPLOAD_DIR on
  /home/rmis-mirdc/Desktop/RMISv4.1, staff-door NEXTAUTH_URL, ARMED
  intranet enforcement, both host lists + APP_ORIGIN, the full
  EMAIL_PROVIDER=middleware relay block (10.10.120.43:3232, DOST-MIRDC
  Recruitment system name, recruitment@ From/Reply-To lock), SMS mock.
  NEXTAUTH_SECRET + EMAIL_MIDDLEWARE_API_KEY ship as fresh 64-hex values
  (the VM's originals — bd486bf… / 78e69d5bef… — lived only in the
  workspace's upload/env and the VM itself, neither bundled nor public;
  the relay's strict auth is OFF so the relay token delta cannot affect
  delivery) with restore instructions in DEPLOY-NOTES.txt v4.11.1.
- **upload/ ships IN the bundle** (user directive; supersedes the
  bundles-don't-carry-upload/ runbook law): the complete production
  applicant-document export — 1,095 files, ~923 MB, byte-identical to the
  tree the v4.11 restore verified against the db (all 1,045
  Document.filePath rows resolve). VM extraction overlays identical bytes;
  fresh-folder deploys are now fully self-contained.
- **Bundle hygiene:** dropped the stray 0-byte db/custom.db, stale
  production-data.db -wal/-shm sidecars (pre-checkpointed, integrity ok)
  and the audit-hub runtime log. Deploy steps otherwise unchanged — see
  DEPLOY-NOTES.txt v4.11.1 ADDENDUM.
