# STATE-MACHINES.md — The Atlas of Every State Machine in RMIS

> Generated from `src/lib/state-machines.ts` (state-machines pass 2026-11-23;
> client-machines pass 2026-11-24; implicit-remnant pass 2026-11-24b;
> security-layer pass 2026-11-25; completeness-audit pass 2026-11-25c;
> post-freeze gap-audit pass 2026-11-26a; honest-completeness pass
> 2026-11-27a; confirm-gate pass 2026-11-28a; post-deploy alignment pass
> 2026-11-30a).
> The registry module is the machine-readable source; this file is its prose
> twin; **`GET /api/meta/state-machines`** serves the live JSON. If the three
> disagree, the LAW MODULES win — and the registry must be corrected to match.

RMIS runs **61 state machines**. Some were always explicit (the application
pipeline has had a transition table since 2026-10-22); most were *implicit* —
status literals smeared across 60+ route files, derived booleans recomputed in
every component, UI ladders re-drawn per screen. This atlas makes each one a
decision instead of an accident. Machines **15–23** are the first client-side
half (hooks, components, localStorage); machines **24–33** are the remnant
sweep (the lockout ladder, theme, draft continuity, the crash-recovery
breaker, the two auth-view machines, the wizard guard, the two remaining
upload orchestrations, and the hash-param sub-states); machines **34–36** are
the 2026-11-25 security pass's own layer (incident lifecycle, source
blocklist, IP intel cache); machines **37–45** are the completeness audit's
finds (the server guards and derived gates plus the client machines that
move them); machines **46–53** are the post-freeze gap audit's finds — the
machines that went implicit AFTER the registry froze (the maintenance gate
headline) plus the client coordination stores its sweep surfaced; machines
**54–55** are the honest-completeness pass's finds — the blocked-source latch
and its scramble cascade, which the 2026-11-26 security-notice pass built
after the registry last swept, plus the batch-decision reason parity fix and
the dead-vocabulary removal that pass surfaced. Machines **57–61** are the
2026-11-30a post-deploy alignment pass's finds — the machines that went
implicit after the 2026-11-28a freeze (the board-loader deepening and the
2026-11-29/30 surface wave) — and the pass restored machine #12's lost law
module. The same contract applies to
every entry and registering them changes no behavior.

Three audiences, one law:

| Audience | Reads | Gets |
|---|---|---|
| **UX** | the shared label/variant maps | the same words, colors, and gates on every surface |
| **DX** | this file + the registry | "what states exist, what may move where, who may move it" without grepping 60 routes |
| **AX** | `GET /api/meta/state-machines` | the whole law as JSON, no session needed |

**The editing rule:** every descriptor names its `lawModules` — the files that
actually implement the machine. Change behavior THERE. The registry, this
atlas, and the endpoint are the map, not the territory; a map that lies is
worse than none.

---

## 1. Application pipeline — `Application.status`

The hiring decision machine. Four canonical stages; **Rejected is terminal**
(MOM 2026-10-13 — re-application is the sanctioned path, never resurrection).

```
Applied ──► Under Review ──► Shortlisted ──► Rejected  (terminal)
   │  ▲          │  ▲             │  ▲
   │  └──────────┘  │             │  (flip / return-to-review)
   └────────────────┘
```

- **Entry** (`POST /api/jobs/apply`, all gates in order): posting PUBLISHED + not deleted → deadline not passed → no active duplicate (re-checked in-transaction) → profile-complete flag **and** live server re-validation → documentary requirements → MQR. Writes `Applied`, freezes credential snapshots, audits `APPLICATION_SUBMITTED`, SMS fire-and-forget.
- **Decisions** (`PATCH /api/evaluator/applications/[id]`, STAFF · `review.decide`): transition table enforced by `decideStatusTransition()`; optimistic concurrency (`updateMany where status = from` → 409 on race); same-stage re-decide is an idempotent no-op (no audit, no notifications); **silent revert to Applied** fires nothing; rejection family gets the regret letter and deliberately **no SMS**; shortlisted gets the MOM-approved invitation email; audit descriptions keep the `… → <Target>` shape — admin stage-entry trends parse it.
- **Cancel** (`DELETE /api/applications/[id]`, owner): only from stage `Applied`, **and only when the stored spelling is known** — fail-closed since 2026-11-23 (a garbage status can no longer masquerade as Applied and become cancellable). Audits `APPLICATION_CANCELLED` (previously the only unaudited destructive mutation).
- **Spellings:** ~20 legacy forms normalize at read (`stageForStatus`); decisions **persist the canonical stage spelling** since 2026-11-23 — the database stops accumulating mixed forms.
- **Words by audience:** staff chips say **Rejected**; applicant surfaces say **Not Shortlisted**. Deliberate softening — both map to the one stage.
- **Law:** `src/lib/status.ts`, `src/lib/status-ui.ts`.

## 2. Job posting publication — `JobPosting.status`

Two states, user-directed. `PENDING` = "Save as later" (invisible to the public
board); `PUBLISHED` = live (schema default). The recruitment table's dropdown
flips `PENDING ⇄ PUBLISHED` (STAFF · `jobs.manage`) — the only legal moves;
anything else 409s with `{from, to}`; a corrupted stored value forbids every
move (fail-closed). **Publication flips audit `JOB_POSTING_UPDATED` since
2026-11-23** (editorial edits stay unaudited by design). Linked applications
survive unpublishing.

Derived truth (the only definitions that matter): *on the public board* =
`PUBLISHED && publishedAt != null && !deadlinePassed`; *accepts applications* =
same predicates, enforced again inside the apply route.

**`publishDate` is editorial only — no gate reads it.** Law: `src/lib/validation.ts` (`JOB_STATUS_TRANSITIONS`), `src/lib/job-wire.ts`.

## 3. Posting deadline ladder — derived from `deadlineDate`

Date-only semantics (`deadline < startOfToday()` = closed — a deadline later
today is still open):

| Ladder | When | Tone |
|---|---|---|
| Open until filled | no deadline | neutral |
| Open | > 30 days | ok |
| N days left | 8–30 days | neutral |
| Closing in N days | 1–7 days | warn |
| Closing today | 0 days | warn |
| **Closed** (staff) / **Deadline passed** (applicant) | past | danger |

Corrected 2026-11-25c against `deadlineState` (client.ts): the old registry
said "Open > 7 days" — the law says **> 30**, with the 8–30-day band speaking
the neutral "N days left" rung. Staff `jobStatusView` ALSO folds **unpublished
postings into Closed** (bad) — one badge for "not open to applicants", two
causes (draft, deadline passed); applicants never see drafts (the board hides
them).

Two deliberate presentations of one predicate — staff say "Closed", applicant
surfaces say "Deadline passed". The board hides overdue postings; the detail
page keeps rendering them with a locked CTA so old links explain themselves;
withdrawal stays deadline-blind (an applicant may always leave). Law: `src/lib/job-meta.ts`, `src/lib/client.ts` (`deadlineState`).

## 4. Document extraction lifecycle — `Document.status`

```
UPLOADED ──► PROCESSING ──► EXTRACTED            (≥ 3 fields + qualityScore)
                 │  └──────► PARTIALLY_EXTRACTED (< 3 fields)
                 └──────────► FAILED              (parser error / blank template)
```

Extraction targets own `UPLOADED` docs in extractable categories; explicit
`documentIds` bypass the status filter — that is the documented **recovery
hatch** for a `PROCESSING` row orphaned by a mid-pipeline crash (no sweeper
exists). The extraction also derives a never-persisted **quality letter
grade** from the stored `qualityScore`: ≥85 A · ≥70 B · ≥55 C · ≥40 D · else
F (2026-11-30a enumeration). Profile clear resets sidecars (files stay on disk). A failed or
partial file still satisfies the presence-based documentary gate — the chip
tells the truth even when the gate passes; resolve before HR sees it. Law:
`src/lib/document-status.ts`, `src/lib/pds-pipeline.ts`.

## 5. PDS profile completion gate — `Applicant.isProfileComplete`

Seven server-validated requirements (personal incl. ≥1 named character
reference; ≥1 content-bearing row in education / work / training / eligibility /
awards; ≥1 document). The client twin (`lib/profile-completion.ts`) and server
engine (`lib/profile-completeness.ts`) must stay mirror-equal — trainings count
`hourDecimal` on **both** sides since 2026-11-23 (the client mirror missed it,
showing a red stepper circle on a profile the server accepted).

Mark gate: every section green → "Mark Profile as Complete" → `isProfileComplete=true`
+ `submittedDate` (first completion only) → audits `PROFILE_COMPLETED`. Un-mark
or full clear reverses it (audits `PROFILE_CLEARED`). The apply route re-runs
the **server** engine even when the flag is true — the flag is a shortcut,
never the authority. `Applicant.qualified` is a **dead column** (zero readers,
zero writers) — kept for production-db safety; do not build on it.

## 6. Contact request triage — `ContactRequest.status`

Public door: rate-limited 3/15 min. Staff flip `OPEN ⇄ RESOLVED`; the patch
stamps `handledById` (+ `resolvedAt` on resolve) **only on a real transition**
since 2026-11-23 — a same-status PATCH is a no-op that can no longer silently
reassign ownership or un-resolve time. Audits `CONTACT_REQUEST_UPDATED`.

## 7. User account machine — `User.role · blocked · confirmed`

Three orthogonal dimensions read in a fixed order at sign-in:
**credentials → blocked → confirmed → intranet tier**.

- *blocked* — soft disable; session resolves null; login 403 **before** the
  verify gate (a blocked+unverified user gets the truthful message, never a
  verify loop). Audits `LOGIN_FAILED` "account is disabled" since 2026-11-23
  (was the only silent refusal).
- *confirmed* — APPLICANT-only gate; self-registration starts `false`; the
  consumed OTP flips it. No admin path sets it manually — the runbook's
  audit-marked bulk activation (`ACCOUNT_ACTIVATED_OTP_OUTAGE`) is the
  sanctioned outage fix.
- *role* — ADMIN / EVALUATOR / APPLICANT hardcoded tiers + dynamic `Role.key`
  rows whose capabilities JSON is re-resolved **per request** (fail-closed 403
  when the Role row vanished). Audits `USER_ROLE_CHANGED`.
- *the remote door* — the 2026-11-25 waiver: a dynamic role whose stored
  checklist carries `access.remote` may sign from a public network (read from
  the live Role row at every chokepoint, fail-closed; system tiers never
  carry it). Audited `LOGIN_SUCCESS` with the "remote access from a public
  network" description — this is what lets the administrator monitor from
  home without a VPN.
- *division* — a fourth, non-lifecycle dimension for dynamic roles (machine
  #39): a set `User.division` scopes the officer's views to one division;
  null = oversight. System tiers ignore it.
- *disable paths* — two verbs with distinct routes: the isActive PATCH toggle
  audits `USER_UPDATED`; the DELETE soft-disable audits `USER_DISABLED`.

Law: `src/lib/auth.ts`, `src/lib/role-policy.ts`, `src/lib/capabilities.ts`.

## 8. Email OTP — `EmailOtp`

One active code per (email, purpose): **issuing invalidates all prior
unconsumed rows**. 10-minute TTL; 5 wrong attempts → locked; only
`sha256(code:pepper)` is stored. Verify outcomes: `ok` (consumed, flips all
APPLICANT rows with that email to confirmed) / `invalid` (attempts+1) /
`expired` / `locked` — with an anti-oracle: invalid and expired share one
message. Resend is rate-limited 3/10 min and enumeration-safe (constant
response) — and the verify door has its own IP limiter (10 attempts / 10 min
per ip+identifier → 429) that runs BEFORE the row lock. Purpose
`"PASSWORD_RESET"` is declared-but-unused (reserved). Law:
`src/lib/otp.ts`.

## 9. Password reset — JWT link

Request → emailed 30-minute JWT bound to `sha256(current bcrypt hash)` →
complete. **Single-use by construction:** any password change kills every
outstanding link. Enumeration-safe everywhere (unknown accounts and 429s
return the same constant 200). One shared 400 for wrong-purpose / expired /
tampered / already-used — no oracle. Audits `PASSWORD_RESET_REQUESTED` /
`PASSWORD_RESET_COMPLETED`. Signed-in change-password does not rotate the
session cookie (guards re-resolve the live row anyway).

## 10. Session — JWT + keep-alive adoption

HS256 JWT, 24 h, no sliding renewal (re-login is the renewal). The client
provider adopts **server truth** on boot, focus, visibility, and every 60 s —
*including null* — so expired cookies, blocked accounts, and off-intranet staff
sessions can never leave a zombie shell; only a **thrown** fetch keeps the
current user (offline tolerance). Staff intranet chokepoints: login,
`/api/session`, `requireRole` (+ inside the role-policy staff/admin gates).
Law: `src/lib/jwt.ts`, `src/lib/auth.ts`, `src/components/session-provider.tsx`.

## 11. Delivery ledger — `EmailLog.status` · `SmsLog.status`

Append-only, write-once at creation: `sent | failed | mock | skipped`.
`sendEmail`/`sendSms` **never throw** (Tier-1 hard contract — the sender files
are FROZEN, see AGENTS.md); every attempt lands in the ledger; callers fire
post-success. `sent|mock` count as delivered; ledger rows double as
**idempotency keys** for bulk regrets/invitations (a prior sent/mock blocks a
resend). `"queued"/"pending"` have no writer — kept only as corruption
insurance in the display maps. `EMAIL_PROVIDER` is read once at import —
switching providers needs a restart. The bulk fan-outs' per-request outcome
buckets (`sent | skipped | failed | alreadySent | notShortlisted | notFound`
— plus shortlisted/final on the regret batch) are **request ephemera**, not a
machine: they classify this batch against this ledger and the stage law, then
die with the response (recorded 2026-11-30a). Law: `src/lib/notify.ts`
(frozen), `src/lib/notice-fanout.ts`.

## 12. AI provider — `AiProviderConfig.mode`

Single row. `built-in` (managed service, endpoint fields null) ⇄ `custom`
(baseUrl + model + key — honored only when all three present; anything else
coerces to built-in; DB errors fail soft). Test Connection runs a minimal
completion with a 25 s guard (`POST /api/admin/ai-provider/test`). AI-summary
staleness: fingerprint `[app.status, app.updatedAt, per-doc …]` — deliberately
eager, so a re-run is always an explicit human action, never a silent re-bill.
Law: `src/lib/ai-summary.ts`.

## 13. Audit trail — `AuditLog.action`

Fire-and-forget append sink (never breaks the operation). The canonical
vocabulary is `AUDIT_ACTIONS` in `src/lib/audit.ts` — and since 2026-11-25c
the registry's served states are the **exact mirror** of that list (the
copy had drifted nine actions behind: `APPLICATION_STATUS_BULK_ADVANCED` and
the three `ANNOUNCEMENT_*` verbs were emitted but unlisted; both files now
carry a lockstep rule in both directions).
Badge grammar lives in `src/components/ui/log-badges.ts`. **Contract:** the
stage-entry trends parse `… → <Target>` from `APPLICATION_STATUS_CHANGED`
descriptions — keep that shape.

## 14. Hash-router view machine — `location.hash`

Single dispatch: `aliases(hash) → per-role registry → role fallback` (an
unknown hash never 404s). Guards are render-time table lookups: signed-in
users bounce off auth views to their role home; dynamic roles bounce to the
first capability-authorized view; boot shows `LoadingShell`. Key facts:

- Canonical deep link to a posting: **`#/job-opportunities?job=<id>`** (numeric
  param renders the full posting page). `#/job-detail` exists in **no**
  registry or alias — references to it in old comments were corrected
  2026-11-23; do not resurrect it.
- Legacy aliases: `vacant-positions`/`jobs` → `job-opportunities`,
  `sign-in` → `signin`, `evaluator-queue` → `review-queue`,
  `admin-dashboard` → `operations`, `admin-jobs` → `recruitment`,
  `admin-applicants` → `candidates`, `applicant-details` → `candidate`,
  `my-applications` → `home`, `admin-audit-log`/`admin-users`/`admin-positions` → `settings`.
- `?params` are the truth: Settings `?tab=` and Candidates `?status=` both
  re-sync on param change (the Candidates deep-link was mount-only until
  2026-11-23).
- The PDS completion *navigation* gate is retired (Task 63); the surviving
  chokepoint is the apply flow (client pre-gate + server re-validation).
- 2026-11-30a correction: the served vocabularies had drifted behind
  `page.tsx` — `ai-screening` (evaluator + admin) and `announcements` (all
  three signed-in tiers) were registered in code after the 2026-11-28a
  freeze but absent here; the map matches the territory again.

Law: `src/lib/router.ts`, `src/app/page.tsx`.

## 15. Apply flow — `apply-dialogs.tsx`

The conversion machine. **Pre-dialog gates** (`useApplyFlow().requestApply`):
sign-in → applicant tier → profile-complete → documentary pre-gate (toast +
redirect, best-effort — a failed pre-gate fetch still opens the dialog). Then
the dialog steps:

```
confirm ──► mqr-fail (terminal — nothing was submitted)
   │
   └──────► done (terminal — submitted)
```

- **confirm** — job recap + the live documentary checklist. A checklist gap
  swaps Submit for an **Upload Documents** CTA (dialog closes → profile).
- **mqr-fail** — `verify-mqr` said no, or the apply route 400'd with
  `details.mqrResults` (race safety: the pre-check passed, the authority did
  not). The four dimensions render met/unmet; **Update Profile** exits.
- **done** — apply 201; snapshots frozen, audit + SMS + notices fire-and-
  forget; the home rail's poll picks the application up.

`busy` spans the whole attempt and always resets in `finally`. Every client
gate re-runs inside `POST /api/jobs/apply` — the client checks are
convenience, never authority. Law: `src/components/apply/apply-dialogs.tsx`.

**Fixed this pass (2026-11-24):** a failed documents fetch used to render the
checklist as *nothing* — the confirm step looked complete and the applicant
learned of the gap only from the server bounce. The checklist now renders an
honest "unavailable — verified again on the server when you submit" note.
Gates and flow unchanged.

## 16. Signup verification — `signup-view.tsx`

The client half of machine #8. `form` (register 200 → unverified account,
first code emailed) → `otp` (6-digit card, 60 s resend cooldown ticker,
success lock) → **auto-sign-in via the existing session machinery**. Signing
in an unverified account re-enters this machine at `otp`: the structured `403
EMAIL_NOT_VERIFIED` opens the sign-in view's inline OTP panel (same
endpoints, same cooldown law). Step state is view-owned — a mid-OTP reload
returns to `form` by design; the emailed code still works from the sign-in
panel. Law: `src/components/views/signup-view.tsx`, `src/lib/otp.ts`.

## 17. Onboarding tour — `onboarding-tour.tsx`

The reusable spotlight engine: `welcome → active → done`, dismissal persisted
per `persist` scope (`local` = never again, `session` = this session). A
module-level `activeTours` set is the **single-live-tour mutex** — a second
tour defers exactly once, then proceeds when the first ends. The one-tick
`checked` gate renders nothing before the dismissal read (SSR-safe, no
flash). The applicant **walkthrough** and the staff tour are instances of
this one machine; only steps differ. The 2026-11-30a pass registered the
**replay edge**: the `rmis:walkthrough:start` CustomEvent (rail-journey-info's
button dispatches it) re-enters `active` at step 1, deliberately bypassing
both the dismissal flag and the welcome dialog — the one sanctioned edge that
ignores `done` (no listener on staff sessions → silent no-op). Law:
`src/components/onboarding-tour.tsx`.

## 18. AI summary run — `ai-summary-card.tsx`

`idle → loading → ready | error`; **Re-run** (from ready) is the only path
that re-bills the provider — always an explicit human action (doctrine).
Errors render in-dialog with Try Again; the payload's *stale* flag
(fingerprint mismatch, machine #12's derived state) is displayed, never
auto-refreshed. Law: `src/components/views/ai-summary-card.tsx`,
`src/lib/ai-summary.ts`.

## 19. Personal-info autosave — `personal-info-section.tsx`

The ONLY live-autosave session in the profile builder: `idle → dirty →
saving → saved | error`. The derived **unsaved** predicate (`editing &&
(dirty | saving | error)`) drives the view-level unsaved-changes guard. Save
failure keeps the edit on screen; retry re-enters `saving`. Law:
`src/components/views/profile/personal-info-section.tsx`.

## 20. Section edit session — `use-section-edit-session.ts`

The row sections' machine (Education, Work Experience, Training, Eligibility,
Awards) — ONE shared hook; it was copy-pasted six times and could drift
(machine pass 2026-11-19). `preview ⇄ editing`, with the add/edit dialog and
delete-confirm as nested session state. Mutations persist **immediately per
entry** — no draft state, so the unsaved-changes guard deliberately does not
apply. Done Editing announces via toast; Cancel is silent (nothing to roll
back). Recovery rides the same shared module (`section-mutations.ts`,
catalog 2026-11-25c): a failed save arms an error toast whose **Retry**
replays the exact same payload; a successful delete arms a **6-second Undo**
toast that re-POSTs the field-stripped snapshot (delete + recreate is the
sanctioned inverse) — all five sections inherit both ladders by
construction. Law: `src/components/views/profile/use-section-edit-session.ts`,
`section-mutations.ts`.

## 21. Connection watch — `connection-watch.tsx`

Browser-side outage sentinel probing `/api/health`:

```
ok ──(2 fails)──► offline ──(ok)──► recovered ──(countdown 3→0)── reload
 ▲                  │  (fail)         │  (fail)                ▲ Cancel
 └──────────────────┴─────────────────┘────────────────────────┘
```

Two failures declare **offline** (pill + 5 s cadence); the first success
after a real outage starts the **recovered** countdown whose owner is the
COUNTDOWN, not the probe (a probe may not flip state mid-countdown — that
was the uncancellable-reload bug, fixed). A failure during the countdown
cancels the reload. Deliberately passive while ok — it renders nothing.
Foreground return resets the failure budget and probes immediately.
**2026-11-30 hardening:** every probe carries an 8 s deadline — a HUNG probe
now counts as a failure instead of freezing the machine on an unresponsive
server (same ladder, honest input). Law: the in-file state table.

## 22. PDS intake runner — `pds-upload-card.tsx`

Client-orchestrated three-step import: `idle → uploading → extracting →
applying → done | error`. The wire contract and the runner are law in
`src/lib/pds-pipeline.ts` (`runPdsPipeline`, phases typed as
`PdsPipelinePhase` — the card adds only the resting `idle`); the card holds
UI wiring: byte progress for step 1, the phase glue label for steps 2-3, the
**one-extraction lock** (`isPdsExtractionLocked` — an EXTRACTED-family PDS
document blocks re-import until profile clear resets the sidecars) and the
Try Again recovery strip. Document-row outcomes record under machine #4.

## 23. Saved-jobs bookmark store — `use-saved-jobs.ts`

Client-only, per-job `saved ⇄ not` in one localStorage key
(`rmis-frontpage-saved-jobs`) shared by the public explorer and the applicant
home pane. Sync is dual-channel: the `storage` event reaches every OTHER tab;
the custom `rmis-saved-jobs` event reaches the second mounted view in the
SAME document (the share was one-way stale until the 2026-10-22 audit).
Malformed payloads reset to `[]`; storage-unavailable environments degrade to
in-session state — never throws. No server twin, by design. Removal is not a
cliff: unsaving arms a **6-second Undo** toast — the same window, the same
words, on all three bookmark surfaces (public explorer, posting detail,
applicant home pane) — expiry is the commit point (catalog 2026-11-25c).

---

## 24. Login lockout ladder — in-process buckets (`rate-limit.ts`)

The brute-force brake on `POST /api/auth/login`, hiding in plain sight as an
in-memory `Map` since the spec §12.1 stopgap. Five failed sign-ins inside a
rolling 15-minute window lock the `(ip, identifier)` pair for a progressive
sentence — **1 → 3 → 5 → 10 → 15 → 30 minutes** — and the lock *level* is
remembered after the window lapses, so each successive exhaustion climbs the
ladder. Only a successful sign-in clears the bucket entirely.

```
clean ──► accumulating ──(5 fails)──► locked(level n) ──(expiry)──► accumulating
   ▲           │  window lapse (level 0 only) resets the count   │
   └───────────┴───────────── success (clearLoginFailures) ◄──────┘
```

- **429 carries the structured signal** — `details.code: "RATE_LIMITED"` with
  `retryAfterSeconds` (the exact remaining seconds, 2026-11-25 QA) beside the
  human message; the sign-in view disables its submit behind a LIVE countdown
  until the gate lifts — a locked user can no longer spam the button.
- The unverified-email 403 deliberately does **not** feed the ladder (the
  password was correct) — a locked-out-of-OTP user can still read the resend
  affordance without climbing toward a lockout.
- **Process-local stopgap** — the Map resets on restart; a DB-backed ladder
  would be a behavior change, not silently adopted.
- The bucket key uses **`getClientIp`'s spoof-resistant attribution** —
  CF-Connecting-IP → True-Client-IP → the LAST X-Forwarded-For entry →
  X-Real-IP (2026-11-25 security pass). The earlier "first XFF entry" caveat
  is history: first-entry rotation DID evade the ladder behind a proxy, and
  the fix landed in the law module (`lib/api.ts`), not silently.
  Law: `src/lib/rate-limit.ts`.

## 25. Appearance theme — `rmis.theme`

One localStorage key drives the `.dark` class on `<html>` (the target of the
"Bevel Night" token override) plus the native color-scheme; a pre-paint
inline script (`theme-script.ts`) reads the SAME key before first paint so a
saved dark choice never flashes light on reload. `light ⇄ dark` from two
surfaces (Account Settings › Appearance, the mobile quick toggle) with
dual-channel sync — `rmis:theme` for the second mounted `useTheme()` in the
same document, `storage` for every other tab (the #23 contract). Storage
unavailable degrades to a session-only theme. Law: `src/lib/theme.ts`.

## 26. Job-form draft continuity — `rmis-jobform-draft:*`

Task 26's promise to HR authors: closing the posting dialog or reloading the
page never wipes their input. Every field change lands in localStorage
300 ms after the last keystroke under a per-form key
(`…draft:new` / `…draft:job-<id>` — drafts never leak across forms); the
draft is restored on open — **draft wins over the saved record** (the
scratchpad IS newer) — and cleared ONLY by a successful save. A failed save
keeps the draft guarding the input; an unreadable draft falls through to the
record (corruption insurance). No unsaved-changes guard consults it: the
dialog's Cancel is silent by design — the draft is the rollback.
Law: `recruitment.tsx` (JobFormDialog).

## 27. Error auto-recovery breaker — route + shell

The crash-recovery machine for both error boundaries. An error may attempt
recovery on its own — `reset()` for a route error, a full reload for a shell
crash — but a DETERMINISTIC error must never bounce forever, so the attempts
are budgeted: **at most 2 inside a sliding window** (sessionStorage, per
tab), then the manual buttons are the only path.

```
armed ──(budget ok)──► auto-recovering ──► armed | manual-only
  └──────(window already holds max)──────► manual-only
```

- The two windows are **deliberate, named decisions**: route 30 s (a
  re-render is cheap; retry briskly), shell 60 s (a reload is the expensive,
  disruptive move; pace it). They were copy-pasted constants drifting under a
  "same guard" comment until this pass unified them into ONE law module —
  `src/lib/use-auto-recovery.ts` — with the storage keys unchanged, so
  budgets already on disk keep working.
- Honest-pending parity: the shell boundary now ALSO renders
  "Reloading automatically…" while its attempt is in flight (the route
  boundary already did) — the crash screen no longer sits silent for 2 s.
- Storage unavailable → the breaker stays on the manual path (never throws,
  never auto-recovers). Law: `src/lib/use-auto-recovery.ts`, `error.tsx`,
  `global-error.tsx`.

## 28. Reset-password view — `?token=`

The client half of machine #9 (the JWT lifecycle is the server law; this is
the view that drives it). States: **missing-token** (empty param →
destructive alert + back to sign-in; the submit path is unreachable) →
**form** (password twice, official reward-early timing) → **busy** → **done**
(success alert, 1.2 s timer to sign-in). A dead/expired/used token surfaces
as the server's one shared enumeration-safe message with the form still up.
No client token pre-validation, deliberately: the ONLY truth about a reset
JWT is using it. Law: `reset-password-view.tsx`.

## 29. Sign-in view — `signin-view.tsx`

The front door of machines #7/#8/#10. Identifier + password submit; the
structured `403 EMAIL_NOT_VERIFIED` opens the **inline OTP panel** — the
twin of #16's otp step (same endpoints, same cooldown law; the password was
correct, so the lockout ladder #24 is untouched). Every failure renders the
server message in the form-level error line (429 lockouts included — the
structured `RATE_LIMITED` signal arms a live countdown that disables submit,
#24) and re-mints the single-use captcha token. Success →
toast → session refresh → role home. The forgot-password dialog is a
sub-session here (the server law is #9, the sibling view machine is #28).
**Twin rule recorded:** the inline OTP implementations in signin/signup
views are parallel code that must stay mirror-equal (like #5's
client/server twins); unifying them into one hook is a sanctioned refactor,
not a drift fix. Law: `signin-view.tsx`.

## 30. Profile wizard navigation guard — `profile-view.tsx`

The wizard navigation that #19/#20/#5 live inside — the interposer the
registry previously left unowned. Section switches (1–7) and the portal exit
route through two gates:

- **Unsaved-changes confirm** — #19's derived unsaved predicate feeds a
  confirm dialog; `pendingNav` remembers the requested destination (a
  section number or "home") until the applicant chooses; the flag resets as
  the section unmounts. Sub-part switches INSIDE section 01 never hit the
  guard (the draft lives in the mounted section).
- **Character-reference forward gate** (MOM 2026-10-13) — Education is
  unreachable until the **SAVED** profile has a named reference (never the
  draft: an in-progress edit must not unlock navigation the server would
  refuse at apply time). The gate lifts the moment a save lands.

Law: `profile-view.tsx` (`requestSection` / `requestPortalExit` /
`confirmLeave` + the dialog).

## 31. Avatar upload — `profile-photo-card.tsx`

The account-photo machine (Account Settings › Profile photo). Pick → the
upload starts IMMEDIATELY (instant-apply, no Save step); the preview swaps
at once; success clears the pick and refreshes profile + session truth so
every people surface reconciles; failure **keeps the pick as the preview**
(honest about what was chosen) with the reason in the alert. The derived
**freshUrl override** is dropped only after the refresh lands — a failed
refresh can never enable deleting a stale docId. The replace/delete ride
document category PROFILE_PICTURE (row lifecycle = machine #4); this machine
owns the pick ⇄ saved ⇄ busy session around it. One of THREE upload
orchestrations (with #22 and #32) — deliberately separate runners, noted for
a future shared runner. The profile hero (`profile-hero.tsx`) is a **second
live instance** of this exact contract (plainer boolean busy) — a change to
one twin is a change to the contract; check the other (catalog 2026-11-25c).

## 32. Documentary attachment upload — `documents-section.tsx`

The generic uploader behind the six requirement slots: a multi-file pick
runs SEQUENTIALLY (SQLite-safe, one POST at a time) with true byte progress
pinned to the originating slot (the drawer pins open mid-transfer); every
failure lands in a **persistent failed-strip** (toasts are ephemeral — the
strip is the durable voice) where Try Again replays the SAME file into its
slot and Dismiss drops it deliberately. Per-file client pre-validation
(extension allowlist + 10 MB) mirrors the server. "Nothing was lost, try
again below" is the honesty contract. Law: `documents-section.tsx`
(`attachFiles` + the strip).

## 33. Hash-param sub-states — `?tab=`, `?status=`, `?job=`, `?id=`

The URL-params-are-the-truth rule beyond the view dispatch itself, one
descriptor for the class: Settings `?tab=` (role-scoped vocabulary, invalid
param → role default), Job workspace `?tab=` (overview | pipeline |
candidates), Candidates `?status=` (all | complete | incomplete — reactive
since the state-registry pass), #14's canonical `?job=<id>` posting
deep link listed so the precedent stops being folklore, and — registered
2026-11-30a — the **dossier `?id=` family**: `#/candidate?id=`,
`#/evaluator-review?id=`, `#/ai-screening?id=` (the screening workspace's
`selectedId` is seeded at mount, RE-ASSERTED on every hash change so deep
links stay live without a remount, and the selected row's page follows).
Writers span five surfaces (review-workspace, ai-screening, command-center,
job-workspace, candidate-detail); an invalid id falls to the view's honest
empty state + navigate home, never a broken screen. Views re-derive
their sub-state from the hash on every param change (not a mount-time seed);
in-view writes go through `navigate(view, params)` so the URL stays
canonical; deep links from the notifications panel, command center and
analytics all speak it. Component-local filter chips without a URL twin
remain ephemera per the scoping rule. Law: `settings.tsx`,
`job-workspace.tsx`, `candidates.tsx`, `candidate-detail.tsx`,
`review-workspace.tsx`, `ai-screening.tsx`, `router.ts`.

## 34. Security incident lifecycle — `SecurityIncident.status`

The correlation engine's ledger. A **stateless detection pass**
(`lib/detection.ts` — 8 behavioral rules over the auth surface's audit
events, 24h window, 5000-event scan cap) merges its findings into persisted
incidents **by fingerprint** (`ruleId:sourceIp:identifier`) on every incidents
GET: one row per behavioral pattern, not one per event. Persistence is where
the state lives; the pass itself never holds any.

```
(none) ──(pass finds pattern)──► OPEN ──(max-merge every pass; severity only escalates)──► OPEN
                                  │  acknowledge (ADMIN)                 │
                                  ▼                                      ▼
                             ACKNOWLEDGED ──(dismiss)──► DISMISSED (fingerprint SILENCED)
                                                              │  reopen = row DELETED →
                                                              ▼  the pattern may fire again
                                                          (none)
```

- **OPEN** refreshes forever — counts, evidence (50 freshest event ids),
  targets (12) and windows are max-merged by every pass; a downgrade can
  never erase an observed escalation.
- **ACKNOWLEDGED is awareness, not silencing** — the row keeps refreshing and
  rendering with a *Handled* badge; it says "seen and being dealt with".
- **DISMISSED is a decision, not an archive** — `persistIncidents` skips
  dismissed fingerprints entirely, so the pass cannot re-surface the row
  while it lives. The row persists *only to keep the fingerprint silenced*,
  is hidden from the active list, and is reversible via the Dismissed
  section's **Re-enable** (which deletes the row — the sanctioned undo).
- `note` appends an investigation note (author + text) without touching
  status; every action appends to the responses trail AND writes
  `SECURITY_INCIDENT_UPDATED` to the audit trail — the investigating admins
  are on the immutable log too.
- `DISTRIBUTED_LOGIN` is the one source-less rule (fingerprinted per
  identifier, sourceIp null) — its Review-source button is absent by design.
- Successes inside the window surface as the destructive **"the source got
  in"** advisory (`successCount > 0`). Law: `detection.ts`,
  `audit-logs/incidents/route.ts`, `audit-panel.tsx`.

## 35. Source blocklist — `BlockedIp.ip`

The Phase-4 cut-off switch. The block is enforced in `handleApi` **before any
handler runs** — a blocked source never reaches application code — and the
block itself lives on the immutable trail (`SECURITY_SOURCE_BLOCKED/UNBLOCKED`;
refused requests write `SOURCE_BLOCKED`, throttled to once per IP per 5
minutes so an attacker cannot balloon the log with the evidence of their own
blocking).

```
unblocked ──(blockSource; intranet/loopback REFUSED; own-session IP needs confirmSelfBlock)──► blocked ──(re-block = upsert refresh)──► blocked
    ▲                                                              │ expiresAt passes (optional)            │
    │ unblockSource (incidents or Settings) / lazy drop on read    ▼                                       │
    └──────────────────────────────────────────────────────────── expired ────────────────────────────────┘
```

- **Intranet/loopback sources are refused** — operator safety, not attacker
  mercy: an admin who blocks `::1` or the office range would cut off the
  whole staff door.
- **The self-block gate (2026-11-25)** — a source matching the requester's
  OWN resolved session IP (`viewerIp`, returned by the incidents/blocklist
  GETs) is refused without `confirmSelfBlock`; both UIs warn first (the
  incident's warning panel + "Block your own session's IP?" confirm, the
  Settings dialog's inline advisory + "Block anyway"), and the server refuses
  an unconfirmed write — the warning is mandatory, never decorative.
- **Fail-open on a DB blip** — a blip must never lock the system door.
- **Permanent lockout is deliberately absent** — blocks are reviewable and
  reversible by default; an attacker can weaponize permanent blocks to DoS
  legitimate users behind the same NAT.
- **Two doors, one list** — the incident's Block/Unblock actions and the
  Settings › Blocked Sources panel (list, manual block with optional expiry,
  unblock rescue) both write through the same `blockSource`/`unblockSource`
  helpers, so the trail and the cache invalidation cannot drift.
- The 30-second in-process verdict cache keeps the EVERY-request hot path at
  one DB query per IP per 30s max; `unblockSource` and `blockSource`
  invalidate it per-IP. Law: `ip-blocklist.ts`, `api.ts` (the gate),
  `incidents/route.ts` + `blocklist/route.ts` (the admin doors),
  `blocked-sources-panel.tsx` (the management UI).

## 36. IP intel cache — `IpIntel`

Where every audit-row and incident IP becomes a place and a network verdict
(country/city, ISP/ASN, datacenter/proxy flags). Two sources with a hard
boundary rule: **local classification** for intranet/loopback/CGNAT ranges
(staff logins never leave the network boundary to be labeled) and **cached
public lookups** — ip-api.com (http primary) then ipwho.is (https fallback),
4s `AbortController` timeout each.

```
unknown ──(first public lookup ok)──► resolved ──(age < 30d: cache hit, no call)──► resolved
    │                                     │  age ≥ 30d: ONE re-resolve                  │
    │ both upstreams fail/timeout         │                                             │
    ▼                                     ▼                                             │
unavailable ──(age ≥ 30min: retry)──► resolved/stale ◄──────────────────────────────────┘
```

- **Tombstones keep a dead upstream quiet** — failures write an
  `unavailable` row retried at most every 30 minutes, never on every page
  load.
- **No helper ever throws** — callers render "unknown" and the API stays
  healthy (fire-and-forget friendly); concurrent lookups dedup through an
  inflight map; batch enrichment walks 4 workers.
- Geography is **network registration, not a person's location** — the
  dossier UIs say so; an IP is never a person. Law: `ip-intel.ts`.

---

## 37. Generic rate-limit windows — `rate-limit.ts` (`generic` Map)

The count-only sibling of #24 (no escalation, no remembered level): a rolling
window of timestamps per key; the Nth hit is refused with a 429 +
`retryAfterMinutes` computed from the oldest surviving timestamp, and
refusals never extend the sentence (no timestamp appended). Eviction happens
on read — no sweeper. The eight named doors: `register:<ip>` 5/1h ·
`otp-verify:<ip>:<id>` 10/10min · `otp-resend:<ip>:<id>` 3/10min ·
`pwreset:<ip>` 5/15min · `pwreset-finish:<ip>` 10/15min · `contact:<ip>`
3/15min · `direct-email:<user>` 20/10min · `contact-reply:<user>` 20/10min.
Process-local by the same documented stopgap as #24. Law:
`src/lib/rate-limit.ts` (`consumeRateLimit`).

## 38. MQR verdict ladder — derived, never persisted

The qualification law under every evaluation and the apply gate.
Per-dimension checks (education, eligibility, work experience, training)
resolve `MET | NOT_MET | NOT_REQUIRED | REVIEW`; the report folds non-exempt
checks into one verdict — `ALL_MET` (Qualified, ok) · `PARTIAL` (Partial,
warn) · `NONE_MET` (Not Shortlisted, bad) · `NEEDS_REVIEW` (Verify, neutral)
· `NO_REQUIREMENTS` (No reqs, neutral) — and `verifyMqr` projects that onto
the binary Meets / Does-not-meet wire verdicts the apply route enforces.
**REVIEW deliberately passes the gate** (an applicant is never blocked on an
unparseable requirement) and stays flagged for manual verification. No
verdict column exists; recomputation from the credential snapshot is the
only storage. Law: `src/lib/requirements.ts`, `src/lib/mqr.ts`,
`src/lib/verdict.ts`.

## 39. Division scope gate — `User.division` (dynamic roles)

One pure resolver (`divisionScopeFor`): a dynamic role with a set division
sees ONLY that division's postings and the applications/applicants behind
them (PMD | FAD | ATD | TDD | TSD | AMMRDD | PERDD); null division =
oversight of all (the ED's default). System tiers are NEVER scoped — the
column is inert data on ADMIN/EVALUATOR. Lists narrow, out-of-scope single
records 404 (existence never leaks), file bytes refuse; the public door
bypasses (public data is public). A scope, not a lifecycle — #7 owns the
account, this owns what the session may see. Law: `src/lib/division-scope.ts`.

## 40. Health probe — `GET /api/health`

`healthy` (200: SELECT 1 ok + email provider deliverable) · `degraded`
(503: DB ok, email misconfigured — middleware without its relay URL, or mock
in production) · `unhealthy` (503: SELECT 1 threw). Recomputed per probe,
no hysteresis. The audit 2026-10-22 lesson lives here: a misconfigured relay
used to downgrade SILENTLY to mock; the runbook curl now catches it before
staff rely on the email path. Client blind spot by design: connection-watch
(#21) counts ANY HTTP response as reachable — the two machines measure
different truths (network vs application). Law:
`src/app/api/health/route.ts`.

## 41. Turnstile captcha gate — door classification + token lifecycle

SERVER: the employee door (staff hosts, intranet sources, localhost) is
exempt; the public applicant door must present a token verified against
Cloudflare siteverify — fail-CLOSED on network errors, 403 distinct from the
401 credentials path. CLIENT: the widget mints a single-use token (~300 s
expiry); every failed attempt re-mints (recorded in #29). The secret never
leaves the server; the site key is served only when the door demands it.
Law: `src/lib/turnstile.ts`, `src/components/turnstile.tsx`.

## 42. Audit live-feed socket machine — `use-audit-live.ts`

The audit-hub mini service broadcasts `audit:new` the instant a row lands;
the hook debounces frames into ONE loader call (400 ms — a brute-force storm
coalesces into a single refetch) and refires once on reconnect (missed
frames arrive as one catch-up). `live` is the connection truth the Live chip
renders — disconnected → live on socket connect, live → disconnected on
drop (infinite 1 s → 10 s backoff reconnection; the surface never silently
pretends to be live). The new-row flash ladder (frame → loader → flash the
top row → 2.6 s clear) pulls the eye to what arrived. Frames carry
ids/actions only — real rows come from the session-gated API. Law:
`src/lib/use-audit-live.ts`, `mini-services/audit-hub`, `audit-panel.tsx`.

## 43. Silent-poll cadence machine — `use-silent-poll.ts`

The ONE poller every data board runs (11 hand-rolled intervals used to
drift). `running` — ticks call `load(true)` unless `paused` (hidden tab —
panels pause with the browser, nothing piles up) or `suspended`
(`enabled=false` — e.g. the review queue pauses while its detail modal is
open, #44). The cadence table is LAW: 15 s review queue + applicant home;
30 s every other staff/public board; 60 s session heartbeat; 60 s
announcement-dot poll + announcements feed surfaces (joined 2026-11-30a);
adaptive 20s/5s connection-watch. Foreground return refetches immediately
with a 5 s dedupe. Keep-last-good on failure is the loader's contract —
since 2026-11-28 that discipline lives in the useBoardData law module
(machine #57). The three JSON-diff-skip loaders (public-landing,
applicant-jobs-board, job-posting-detail) ride this cadence with a payload
fingerprint gate on silent commits — a deliberate named exception, not a
violation. Law: `src/lib/use-silent-poll.ts`, `src/lib/use-board-data.ts`.

## 44. Review-queue batch decision rail — `review-queue.tsx`

The bulk half of #1's decision law. Selection (TanStack map, list mode only)
→ destination tap arms `bulkTarget` → the confirm dialog renders the
PER-ROW PLAN computed against `STAGE_TRANSITIONS` (decided rows are
irreversible and skip; rows already in the stage stay put) → `bulkBusy`
locks the dialog → PATCH bulk-status → selection clears and the board
refreshes. Targets with zero legal moves are disabled; close is blocked
while busy; the server re-runs the same transition law per row (authority
stays server-side). Since 2026-11-27a the armed dialog carries the same
optional remarks field as the single DecisionDialog — the reason persists
on every row the law actually moves, so a batch rejection is never
reason-less beside reason-carrying single ones (the audit description
keeps the same `(reason: …)` contract shape). Sibling: the bulk-regret
confirm (Rejected-cohort letters) shares the armed-confirm grammar. Law:
`review-queue.tsx`, `bulk-status/route.ts`, `status.ts`.

## 45. Vacancy inline-cell optimistic write — `recruitment.tsx`

The staff Jobs table's editable cell: keystrokes paint optimistically
(digits-only, clamped to the 1..99/nullable domain), a 500 ms debounce fires
the PATCH, and the response re-asserts truth ONLY if no newer keystroke
raced it (per-row `vacancySeq` guard — a raced response is discarded).
Failure snaps the cell back to the server snapshot with an error toast;
clearing a COS/CONTRACT vacancy bounces client-side before any request
(mirrors the server invariant). Last-write-wins-by-typing — the same
contract as #19/#26, in cell form. Law: `recruitment.tsx` (`onVacancyEdit`).

## 46. Maintenance gate — `MaintenanceState(id=1)`

The system-wide door machine. A single-row DB latch (`enabled`, `message`,
`updatedBy`, `updatedAt` — the row is NOT seeded; absent reads all-open)
read through a 5s in-process cache and enforced inside the `handleApi`
chokepoint: exempt paths (health, session, the takeover's own status read,
the auth door, and — since this pass — the meta state-machine read) pass;
`isEmployeeDoor` passes (staff hosts → public hosts → loopback → source-IP,
deliberately bypassing `INTRANET_ENFORCEMENT`); an ADMIN role claim passes;
everyone else gets the structured 503 `MAINTENANCE` envelope. The login
door refuses non-ADMIN public credentials AFTER bcrypt (audit stays
truthful, the lockout ladder untouched). Client-side, a React-free store
mirrors the flag: the Router renders the takeover for non-ADMIN sessions on
the public door, a 503 whose code is `MAINTENANCE` pokes a re-read, and
while closed a 30s poll returns locked-out tabs to the app automatically
when the admin reopens. Fail-open doctrine throughout: a DB blip serves
last-known then open — an outage never bricks the door permanently. The
employee door keeps operating so the operator can always reach the switch.
Law: `lib/maintenance.ts` (server), `lib/maintenance-client.ts` +
`lib/use-maintenance.ts` (client), `lib/net-classify.ts`, `lib/api.ts`,
`api/admin/maintenance`, `api/system/maintenance`, `api/auth/login`,
`app/page.tsx`, `maintenance-screen.tsx`, `maintenance-panel.tsx`.

## 47. Dismissal layer stack — `hooks/dismissal-registry.ts`

The Escape coordinator. Every overlay primitive (dialog, drawer,
center-morph modal, mobile sheets, popovers — plus Radix DismissableLayer
via the null-rendering participant) joins ONE stack on open: mount order is
stacking order, and Escape/outside-click closes only the TOPMOST layer.
Release happens on the `active` STATE flip (not DOM unmount) so exit
animations stay covered. A non-participant fallback (id 0) is treated as
always-topmost — deliberately permissive, but it silently reintroduces the
double-close bug it exists to kill, so new primitives MUST join. Its
gesture sub-machine, the consume-activation swallower (`use-dismiss.ts`),
eats exactly ONE outside click after a consume-dismissal (bounded; released
by the next gesture or keydown). Distinct from #17 (tour lifecycle): the
only shared word is "dismiss". Law: `hooks/dismissal-registry.ts`,
`hooks/use-dismiss.ts`, the motion overlay hosts.

## 48. Body scroll lock — `lib/overlay-scroll-lock.ts`

One reference-counted lock for every overlay host — center-morph modal
(Task 60's fix), drawer, audit zen board, posting-detail mobile sheet. The
old per-host snapshot-restore deadlocks when overlay KINDS stack (same-commit
closes restore out of order → wedged `overflow: hidden` with nothing open,
or an unlock under an overlay that still is); since this pass the
snapshot pattern is extinct project-wide and closing order is irrelevant —
the lock lifts exactly once, when the LAST host releases. Deliberate
trade-off: exotic pre-set inline overflow values are not restored (every
host only uses `""`/`"hidden"`). Law: `lib/overlay-scroll-lock.ts` + the
four hosts.

## 49. Toast channel — `lib/toast.ts` + `animated-toast-stack.tsx`

Every view emits through the module facade; the host (mounted once in the
root layout) owns the list, timers and caps inside the official BEUI hook
(limit 5 queued · maxVisible 4 · 4200ms default auto-dismiss; `warning`
maps to `error` — BEUI has no warning). Per-toast: visible → (loading flips
to success/error via `update`, which re-bases the timer) → dismissed
(auto, dismiss, clear — terminal). The boot-drop fix (2026-11-26): commands
fired before the host effect ran used to be SILENTLY DROPPED; they now
buffer in a bounded 25-command FIFO and replay on host registration
(`show()` returns `""` pre-host; a held `""` id makes later updates
no-ops). `update()` on an expired id stays a no-op — a late loading→success
flip must not resurrect a dead toast. Law: `lib/toast.ts`,
`animated-toast-stack.tsx`, `animated-toast-host.tsx`.

## 50. Pull-to-refresh — `pull-to-refresh.tsx` + `app-shell.tsx`

The app's ONE manual sync gesture: a resisted drag at scrollTop 0 arms
idle → pulling → ready (threshold) → release: refreshing (guarded against
double-refresh) → settle — release below threshold returns to idle without
refreshing. A completed pull bumps `contentEpoch`, which REMOUNTS the
active view so every mount fetch replays — the remount is the side-effect
that earns this ladder a descriptor (it DESTROYS view-local state by
design). Two sources of refreshing truth (internal state vs the external
prop) merge into one; the file comments carry two past bug lessons (portal
pointer capture, click-death from early capture). Law:
`motion/pull-to-refresh.tsx`, `shell/app-shell.tsx`.

## 51. Dynamic role registry lifecycle — `Role` (dynamic rows)

Machine #7 covers the USER-side dimensions; this is the Role ROW's own
lifecycle. created (empty capabilities, key auto-derived SCREAMING_SNAKE
and never edited) → configured (name/description/capabilities; `isSystem`
rows refuse PATCH and DELETE with explicit 400s) → in-use the moment any
User carries the key (a live count, not a stored flag) → undeletable
(DELETE refuses 409 until members are reassigned) → deleted (terminal,
audited). Server enforcement is live per request; the session's capability
copy lags to the next bootstrap (fail-closed server, stale-allowed client
until refresh). The delete-vs-assign race is non-transactional by design
(an orphaned user fails CLOSED to 403, recoverable by admin reassignment).
Law: `api/admin/roles(/[id])`, `lib/capabilities.ts`.

## 52. AI summary process cache — `lib/ai-summary.ts` + `AiSummaryCache`

Machine #18's cache half: an in-process Map (cap 40) keyed by the dossier
fingerprint (status/updatedAt + per-document identity), plus the persisted
row whose stored fingerprint mismatch reads as stale. Any dossier or
document change mints a NEW fingerprint, so invalidation is
key-addressed — no sweeps. Hit on the current fingerprint serves
`cached:true` with no provider call and no write; `refresh=true` skips
reads and rebuilds (180s race guard on both provider paths). FIFO-not-LRU
eviction costs hit-rate only; no TTL (bounded by the cap, process
lifetime); the Map-hit path skips the DB upsert (a row-less fill is
memory-only until restart — self-heals); multi-instance Maps diverge until
each fingerprint changes (row is last-upsert-wins). Law: `lib/ai-summary.ts`,
`api/evaluator/applications/[id]/summary`.

## 53. Offline backup rotation — `backups/<stamp>/` (ops-side)

The FIRST ops-side machine in the atlas — it runs outside the app process
(nightly `npm run backup`) and has NO audit family (stdout only). Each run:
copy db (+wal/shm) + upload tree into a stamped generation → prune oldest
VALID generations beyond `BACKUP_KEEP` (14). A generation is VALID when it
contains the db file — since the 2026-11-26 fix, failed generations do not
count toward retention, so a stretch of broken runs can no longer silently
evict the last GOOD backups. No lockfile (overlapping same-second runs
merge — recorded); consistency is deliberately weaker than
`make-deploy-tar.sh`'s SQLite `VACUUM INTO` (recorded, not migrated). Law:
`scripts/backup.mjs`.

## 54. Blocked-source client latch — `blocked-source-client.ts`

The browser half of #35. When any request returns the verbatim 403 refusal
envelope ("Access denied for this source."), the ONE fetch seam
(`apiFetch`/`apiUpload` in `lib/client.ts`) latches a module-level store —
open → latched, one-way for the tab's lifetime, idempotent. Every affected
surface (the sign-in door's left brand panel, the public landing, the job
boards, posting detail) reads it through `useSyncExternalStore` (split into
`lib/use-blocked-source.ts` because the store sits on a SERVER import path —
a React import there would break the RSC build) and renders the Security
Enforcement Notice (#55) instead of bare refusal copy. SSR/hydration always
renders open (a cached false constant — the anti-flash server snapshot).
There is deliberately NO in-tab release path: the gate precedes every
handler, so a blocked browser cannot poll for recovery — the honest release
is a browser reload after the administrator lifts the block (contrast #46,
whose gate exempts its own status read and therefore self-recovers by
poll). Law: `lib/blocked-source-client.ts`, `lib/use-blocked-source.ts`,
`lib/client.ts`, `lib/ip-blocklist.ts` (#35).

## 55. Security-notice scramble cascade — `security-enforcement-notice.tsx`

The presentation machine that rides on #54. The notice's 11 lines
materialize like a security terminal typing out: a cascade hook reveals one
line every 130ms (hidden → scrambling), each revealed line renders through
the vendored `@beui` TextScramble (a rAF scramble→resolve glyph engine),
and a per-line settle timer (`min(760, max(420, len·32)) + 140` ms — just
AFTER the engine's own duration) flips scrambling → settled, unmounting the
overlay so the spacer's rich markup (the bold RA 10175 citation, the bold
leads) takes over seamlessly. The invisible spacer is the LAYOUT TRUTH: it
reserves each line's exact final space while `text` and `rich` must render
identical characters — nothing reflows mid-animation, and screen readers
hear nothing until settle (`aria-hidden` flips only then). Reduced motion
collapses the whole ladder: everything revealed and settled instantly, no
glyph noise. The same vendored engine drives the maintenance takeover's
heading — but THAT twin remounts every 5s (`key={cycle}`) as a deliberate
perpetual boil, where the notice settles once. Law:
`security-enforcement-notice.tsx`, `motion/text-scramble.tsx` (user-supplied
verbatim — do not modify).

## 56. The mutation confirm gate — important-CRUD dialog (UI)

The app-wide law (2026-11-28, user directive) that a consequential
admin/evaluator write **never fires on the click that intends it**. The
intent click ARMS a request; the shared `ConfirmDialog` (`ui/confirm-dialog.tsx`)
SPEAKS THE PLAN — a question-form title, the consequence sentence, a labeled
facts ledger (who / what / where), an optional destructive-tint warning — and
only the confirm click COMMITS, reporting through the same toasts every other
mutation speaks. Two tones: **bad** (destructive / irreversible / security —
red ghost CTA) and **ok** (consequential but affirmatively wanted — ok ghost
CTA). Gates: the Audit Log's Block shortcut + Detections block-source (self
sources keep the #35 lockout warning inside the same dialog; Unblock stays
one-click — the rescue-path law), the publication dropdown flip (both
directions), Create & publish + Save-changes-to-a-LIVE-posting, create/edit
account (role-swap and password-reset warnings), create/save role
(capability set), contact-request reply, announcement publish/update, and
the AI provider apply. Deliberately NOT gated: reversible low-stakes
toggles, plain form submits whose submit IS the deliberate act (drafts,
pending-draft edits, profile sections), and the pre-existing inline
AlertDialogs — same grammar, older recipe. The evaluator side already
confirmed everything important before this pass. Law: `ui/confirm-dialog.tsx`,
`ui/buttons.ts`. Registered 2026-11-28a.

## 57. Board-loader discipline — `use-board-data.ts` (data · error · syncing)

The board-loader seam. Every data board used to hand-roll the same
discipline around its fetcher — the trio, the loud-vs-silent failure split,
the mount fetch, the shared poll — and ~19 loaders re-typed it with drift
(analytics cleared its error only on LOUD entries, so a silent success after
a loud failure kept an ErrorCard up over fresh rows). One hook owns the
UNIFORM discipline now; a pure fetcher is the only caller-specific part.
`cold → ready | loud-error` on the mount fetch (re-armed when the fetcher
identity changes); **success is total** — data replaced AND error cleared
(clear-on-success is the law); **silent failure keeps data and error
untouched**; **loud failure sets error, keeps data**. Poll/focus rides #43
(`pollMs` delegates; omitting it skips the interval but keeps refetch-on-
focus). Adopted: announcements-panel, analytics, the 2026-11-30 announcements
portal view. Deliberate hand-rolled exceptions named in the header
(JSON-diff skip ×3, vacancy snapshot, loud-wipe, badge delay, toast-on-error
boards); the applicant-home rail is a sanctioned future adoption. Law:
`src/lib/use-board-data.ts`.

## 58. Attacker-source risk ladder — intel route (derived, never persisted)

The intel surface's per-source threat tier, recomputed fresh on every
`GET /api/admin/audit-logs/intel` — no column stores it (the never-persisted
class of #3 and #38): `low → medium → high → critical`, where **medium** =
failed ≥ 3 OR unverified ≥ 3 OR any payload-flagged event; **high** =
failed ≥ 6 OR any staff-door probe OR datacenter OR proxy; **critical** =
volume×infrastructure compounding (failed ≥ 6 with datacenter/proxy,
staff-door with datacenter/proxy, payload ≥ 3). Derived companions:
`bruteForce` (failed ≥ 6 — same threshold as #34's BRUTE_FORCE rule and #24's
first rung) and the rank `weight` (failed×3 + unverified×2 + staffDoor×5 +
payload×4 + events) so the worst source is always the first row. Deliberately
NOT #34's persisted severity: an incident's severity only escalates
(max-merge); this ladder is a fresh read every time and de-escalates as a
source goes quiet. Two truths, two lifecycles. Law: the threshold chain in
`audit-logs/intel/route.ts`.

## 59. Session boot gate — `session-provider.tsx` (`loading`)

The machine that decides how long the app may show a skeleton before real
content. #10 owns WHO is signed in (adoption, same provider); this owns the
GATE. `boot-loading → settled` with FOUR exits: boot 200 (adopt user), boot
throw (network flap → anonymous shell), the **12 s boot deadline** (a stalled
`/api/session` can no longer pin the loader — the 2026-11-30 "stuck on the
loader" hardening), and the **rescue path**: any successful keepAlive
(focus/visibility/60 s, 15 s deadline) clears `loading` too, so a gate pinned
past its deadline still ends at the first healthy response. Fail-open to
signed-out, never a pinned skeleton. A single-flight ref keeps two session
calls from racing. The deadlines are tolerances, not SLAs — recorded so the
next hardening argues with data. Law: `session-provider.tsx`.

## 60. PDS date-mode latch — `pds-extract.ts` (`pdsDayFirst`)

The parser's date-disambiguation mode: the 2026 PDS edition prints
dd/mm/yyyy, 2017 printed mm/dd/yyyy, and ambiguous strings (03/04/2017)
resolve differently per edition. One process-wide two-state latch flips per
`parsePdsWorkbook()` from the detected form revision and is consulted by
`normDate`; unambiguous strings (a component > 12) self-detect and never
trust the latch — correctness does not rest on revision detection alone.
The in-file safety contract VERIFIED this pass: the parser is fully
SYNCHRONOUS from latch-set through every `normDate` call, so the extract
route's bounded pool of 4 concurrent parses cannot interleave mid-parse —
a 2017-form and a 2026-form racing in one process each complete with their
own mode. Moving the latch inside the parser is sanctioned future DX work,
not a fix. Law: `src/lib/pds-extract.ts`.

## 61. Announcement-dot presence poll — `mobile-tab-bar.tsx` (`hasNotices`)

The portal dock's nudge light: the mobile tab bar's Announcement tab carries
a red dot while the public announcements feed has at least one row. `unlit ⇄
lit` re-asserted on every successful check — the dot follows the feed both
ways; a failed check keeps the last good state (a cosmetic surface never
toasts; its only dishonesty would be a stale lit dot, never a missing one on
an outage). The 60 s cadence rides #43's law via `useSilentPoll` since this
pass — previously the LAST hand-rolled `setInterval` outside the hook,
polling even on hidden tabs. Deliberately NOT exclusion #10's territory:
that is the staff notifications rail over the dead Notification schema; this
polls the live feed and latches a visible affordance. Law:
`mobile-tab-bar.tsx` + `use-silent-poll.ts`.

---

## Deliberate divergences (do not "fix" without reading why)

1. **Rejected vs Not Shortlisted** — staff hardness, applicant softness; one stage, two words.
2. **"Closed" vs "Deadline passed"** — staff ladder vs applicant pill; one predicate.
3. **WITHDRAWN** groups under Rejected (display) but is not a rejection (re-apply law excludes it) — withdrawn users are freed, not labeled.
4. **FAILED documents satisfy the documentary gate** — presence-based by design; the chip carries the nuance.
5. **Silent revert** (`→ Applied`) fires no notification, SMS, or email — returning an application to the pile is quiet.
6. **Kanban stage-header colors** are declared locally in `ui/kanban.tsx` rather than imported from `STAGE_VIZ` (a light-mode ink exception) — known, intentional.
7. **Client view toggles are NOT machines** — tabs, table filters, kanban|list, face_to_face|online, modal-kind selectors, combobox placement, date-picker day|month|year are component-local ephemera: none outlive the component, none gate a flow, none speak to another surface. The registry's scoping rule (2026-11-24) excludes them on purpose — registering them would bury the machines that matter under noise.
8. **The nav-rail preference (`rmis.rail-expanded`) is not a machine** — it persists across reloads, which makes it registry-*eligible* by rule (a), but it is a single-surface UI preference with a trivial two-state vocabulary and no flow gates or cross-surface speech; recorded as an exclusion (2026-11-24b) so the omission is a decision.
9. **One-shot submit ladders are below the bar** — change-password, the contact inquiry and the notice composer run the same idle|busy|success ladder shape as #18, but each is ephemeral, single-surface, and persists nothing; recorded as an exclusion (2026-11-24b).
10. **The notifications rail has no unread machine** — the Notification table is a WRITE-ONLY fan-out sink (the read column was removed deliberately); the rail renders honest loading/error/empty board states over a 30 s poll and keeps no state that outlives it. Recorded (2026-11-24b) so nobody "helpfully" rebuilds read-state on the dead schema.
11. **The two error-boundary windows differ on purpose** — route 30 s vs shell 60 s (machine #27): a re-render is cheap, a full reload is the disruptive move. They were drifted copy-paste constants until the shared law module named them; do not "harmonize" them.
12. **Three upload orchestrations, deliberately not unified** — #22 PDS intake (three-step pipeline), #31 avatar (instant-apply replace), #32 attachments (sequential run + failed strip) share one POST endpoint but own different progress semantics and failure contracts; a future shared upload runner is the sanctioned refactor.
13. **The threat classifier is a function, not a machine** — `lib/threat-intel.ts` grades each event (severity + payload signals); it has no states, no transitions, no storage. It feeds the audit trail's derived severity and #34's evidence. Recorded (2026-11-25) so nobody registers it as a machine.
14. **Request telemetry attribution is a context, not a machine** — `lib/telemetry.ts` propagates a per-request bundle (requestId, source/edge IP, forwarded chain, session) through AsyncLocalStorage; no stored states, only a propagation contract. Recorded (2026-11-25).
15. **The audit surface's view states are ephemera** — zen mode, the trace modal's lens selection, and the ledger's search/severity/action filters are component-local; the "Review its events" jump (which clears the scoped filters so a source's FULL history shows) is a navigation guard, not a machine — its 1.8 s dossier flash ring is the receipt of that navigation, not a separate state machine. Per the scoping rule (divergence #7). Recorded (2026-11-25).
16. **The announcements surface has no lifecycle machine** — publish → edit (`publishedAt` deliberately NOT bumped) → retire is a hard DELETE: no unpublish state, no visibility window (GET returns every row unconditionally). CRUD with audit verbs (`ANNOUNCEMENT_*`, now mirrored into the served vocabulary), and the authoring lattice (compose/edit/retire confirms) is component-local. Below the registry bar. Recorded (2026-11-25c).
17. **The job dialog's busy is a multi-outcome submit selector** — one dialog, three submit actions (Create & publish / Save as later / edit save); `busyMode` records WHICH is in flight so only that button loads and the others disable. It is divergence #9's one-shot submit ladder shape with an outcome dimension — recorded as an exclusion extension, not a machine (2026-11-25c).
18. **Component-local navigation ladders are below the bar** — the posting detail's mobile sheet exit (closing → exit animation → onBack, with the dismissal-stack honored), the mobile tab-bar's expanded panel (capture-phase origin latches disambiguate toggle-tap from outside/Escape close), and the boards' selection auto-heal (a poll/filter that removes the selected job snaps selection to the first visible row so the pane never lags the register). Recorded (2026-11-25c).
19. **kanban|list is not purely cosmetic** — `effectiveMode = canDecide ? mode : "list"` hides the drag-PATCH surface from view-only roles, and the list mode is the only one that grows the batch checkbox column (machine #44). The toggle stays an exclusion, but the capability guard is recorded here so it isn't lost (2026-11-25c).
20. **The sign-in remember-me store is a preference, not a machine** — `localStorage "rmis.signin.remember"` persists the IDENTIFIER only (never the password), written after a real sign-in, prefilled at next mount, corrupt payload → start clean. It persists across reloads (registry-eligible by rule (a)) but is a single-surface, two-vocabulary preference with no flow gates and no cross-surface speech — divergence #8's twin, recorded 2026-11-30a so the omission stays a decision.
21. **The screening dossier tab + flash-jump ladder is ephemera** — `ai-screening.tsx`'s `dossierTab` (overview | experience | education | eligibility | awards-docs) plus the 1800 ms self-clearing flash and the two-phase training jump (Overview tab → delayed scrollIntoView → flash) are component-local view state; the right rail's checklist chips DRIVE the center panel, but nothing outlives the component and no flow is gated — divergence #15's twin (the flash ring is the receipt of the navigation). Eligibility owning its own tab (2026-11-30 QA) changed the vocabulary, not the class. Recorded 2026-11-30a.

## What this pass added (2026-11-30a — the post-deploy alignment pass)

The directive: **"find all of the implicit state machines; make the best
decision that will elevate all three — UX, DX, AX — without breaking
anything."** A three-agent full-codebase sweep (every server route, every
staff view, every applicant/public surface, every lib module) measured the
2026-11-28a registry against the code it describes. Every hit was verified
by hand against the registry and the recorded divergences before acting.
Five machines had gone implicit after the freeze (exactly the class the
2026-11-26a pass was created for), one law module had been LOST, and the
atlas had drifted in four places. Everything below is data-first; the only
behavioral changes are the restoration of a documented route and one
poll-law conformance. Zero happy paths changed.

- **Five machines registered (57–61)**: the board-loader discipline
  (`useBoardData` — the data·error·syncing trio with its clear-on-success
  law, created 2026-11-28 hours after the registry build and unnamed by
  #43), the attacker-source risk ladder (intel route's derived
  low/medium/high/critical + bruteForce + weight, never persisted), the
  session boot gate (the `loading` machine with its 12 s deadline and
  keep-alive rescue — the 2026-11-30 "stuck loader" hardening), the PDS
  date-mode latch (the process-wide mm/dd ⇄ dd/mm parse mode, whose
  synchronous-safety contract was verified against the concurrent
  extraction pool), and the announcement-dot presence poll (the 2026-11-30
  mobile dock's red dot). `GET /api/meta/state-machines` now serves 61.
- **Machine #12's lost law module RESTORED** — `POST /api/admin/ai-provider/test`
  (the Settings → Test Connection endpoint) had been dropped in a refactor
  while role-policy, capabilities, the client panel, and this registry all
  kept pointing at it: the button 404'd. The route is back, wired to the
  already-implemented `testAiProvider()` behind the already-declared
  `admin/ai-provider/test` ADMIN gate. The one real functional break the
  sweep found; restoring it re-aligns four surfaces with the law.
- **One law CONFORMANCE fix** — the mobile dock's announcement-dot poll was
  the last hand-rolled `setInterval` outside #43's one-poller law; it now
  rides `useSilentPoll` at the same 60 s rung (hidden-tab pause + foreground
  catch-up; visible behavior identical, a backgrounded portal stops
  burning a fetch a minute).
- **Four atlas drifts corrected**: #14's served view vocabularies now include
  `ai-screening` (evaluator + admin) and `announcements` (all three signed-in
  tiers) — registered in `page.tsx` after the freeze but absent from the map;
  #33 gained the `?id=` dossier deep-link family (three instances, five
  cross-surface writers, all spoken since before the freeze); #4's derived
  quality letter grade (A–F thresholds) is enumerated instead of folklore;
  #43's lawModules now name `use-board-data.ts` and the JSON-diff exception,
  and its cadence table carries the 60 s announcements rungs.
- **Two edges registered on existing machines**: #17's replay re-entry
  (`rmis:walkthrough:start` bypasses `done` — the one sanctioned edge that
  ignores the dismissal) and #21's 8 s probe deadline (a hung probe now
  counts as a failure).
- **Exclusions recorded as decisions** (divergences #20–#21): the sign-in
  remember-me store and the screening dossier flash-jump ladder; the
  bulk-notice outcome buckets were recorded as request ephemera on #11's
  notes instead of a divergence entry.
- **The "Machine #57" comment drift is gone** — seven comments across
  recruitment, ai-provider-panel, announcements-admin-panel, team and
  contact-requests called the confirm gate "#57"; it is and was #56. The
  next grep-based audit won't be misled.

## What this pass added (2026-11-28a — the confirm-gate pass)

The user directive: **"add a confirmation modal on the admin and evaluator
role on every important CRUD operation, like blocking from the Audit Log
dropdown."** The sweep found the evaluator side already fully confirmed
(bulk decisions, regret letters, the evaluation dialog, screening,
invitations) while the admin side had four unconfirmed consequential writes
and two one-click security blocks. What changed:

- **One shared gate, machine #56 registered** (`ui/confirm-dialog.tsx`):
  a declarative plan dialog (question title, consequence sentence, facts
  ledger, optional destructive warning, two-tone CTA law) replaces per-surface
  hand-rolls for all NEW gates. Registry version bumped to `2026-11-28a`;
  `GET /api/meta/state-machines` now serves 56.
- **Blocking now confirms everywhere** — the Audit Log row menu's Block
  shortcut and the Detections panel's block-source arm the gate for EVERY
  source; the self-block lockout warning and `confirmSelfBlock` ride inside
  the same dialog (the two old self-only AlertDialogs are gone). Unblock
  stays one-click — the rescue-path law.
- **Publication flips confirm** — the jobs table's dropdown arms the gate in
  both directions (publish = goes live; pending = leaves the board,
  applications kept), and Create & publish + Save-changes-to-a-LIVE-posting
  confirm too (draft saves stay direct).
- **Account + role writes confirm** — create account (plan: who, role,
  scope, temp password), edit account (role-swap delta shown; password reset
  gets the loud warning), create/save role (capability count + effect
  timing).
- **Message writes confirm** — contact-request reply (emails immediately),
  announcement publish/update, AI provider apply (system-wide, no grace
  period; Test connection recommended first).
- Zero server gates changed — every guard, capability check and audit verb
  is exactly as it was; the gate is a client-side conscious-act law only.

## What this pass added (2026-11-27a — the honest-completeness pass)

A full-codebase implicit-state-machine re-audit (domain enums, async UI
ladders, auth/security gates, forms, transient UI, client stores) measured
the registry against the code it describes. The 53 registered machines all
verified against their law modules; the sweep found exactly two machines
that had gone implicit after the freeze and two behavioral inconsistencies
the registry's own cross-check surfaced. One UX behavior changed; zero
happy paths broke:

- **Two more machines registered** (54–55): the blocked-source client latch
  (the browser half of #35 — the one-way open→latched store whose release
  is deliberately a browser reload) and the security-notice scramble
  cascade (the typed-out enforcement notice: hidden → scrambling → settled
  per line, with the spacer-as-layout-truth contract and the reduced-motion
  collapse). Both shipped with the 2026-11-26 security-notice pass — built
  after the registry last swept, the exact gap class the 2026-11-26a pass
  was created to close. `GET /api/meta/state-machines` serves 55.
- **Batch decisions now carry the decision reason** (the pass's one
  behavior change — parity with the single PATCH): `bulk-status` accepts an
  optional reason (trimmed, max 500), persists it on every row the law
  actually moves, and keeps the audit description's `(reason: …)` contract
  shape; an absent reason clears, exactly like the single decision. The
  batch confirm dialog renders the same "Remarks (optional)" field the
  DecisionDialog has always offered, with a destination-appropriate
  placeholder. Before this pass a batch rejection landed reason-less —
  backtracking the applicant revealed no "why" even though the user's
  directive was that the reason must survive backtracking. Machines #1 and
  #44 updated; #1's `writtenBy` now also names the bulk route (it was
  silently missing).
- **The dead contact-only spellings left the application vocabulary** —
  `STATUS_MAP`'s OPEN/CLOSED entries (status.ts) had zero consumers (the
  contact-requests surface renders its own Open/Resolved labels, and
  RESOLVED — the real second ContactRequest state — was never in the map),
  but their presence admitted a garbage `"OPEN"` Application.status past
  the fail-closed guard `isKnownApplicationStatus` as a cancellable Applied.
  The application vocabulary now says exactly what an Application can
  store.
- **Machines #35 ↔ #54 ↔ #55 cross-reference each other** — the server
  gate, the client latch, and the presentation now name their halves, so
  the Phase 4 contract is traceable end-to-end from any one of the three.
- Registry version bumped to `2026-11-27a`.

## What this pass added (2026-11-26a — the post-freeze gap audit)

Two parallel sweeps (client surfaces + server/domain) hunted for machines
that went implicit AFTER the registry froze — the maintenance gate built
2026-11-25/26 headline — and for coordination stores the earlier passes
never swept. Code changes were surgical and behavior-preserving on every
happy path:

- **Eight more machines registered** (46–53): the maintenance gate (DB
  latch + 5s cache + handleApi seam + login door rule + client flag store
  and its recovery poll), the dismissal layer stack (the Escape
  coordinator), the body scroll lock (ONE counter for all four hosts), the
  toast channel, the pull-to-refresh gesture + view remount epoch, the
  dynamic role registry lifecycle, the AI summary process cache, and the
  ops-side backup rotation.
  `GET /api/meta/state-machines` serves 53.
- **The audit-vocabulary LOCKSTEP RULE held for the first time since the
  gate shipped**: `MAINTENANCE_ENABLED` / `MAINTENANCE_DISABLED` /
  `MAINTENANCE_NOTICE` / `LOGIN_BLOCKED_MAINTENANCE` joined
  `AUDIT_ACTIONS` and the mirrored `AUDIT_ACTION_KEYS` (they were written
  but unlisted). `LOGIN_BLOCKED_MAINTENANCE` deliberately stays OUT of
  `AUTH_THREAT_ACTIONS` (an availability event, not a credential attack —
  recorded in both files).
- **The Task-60 scroll-lock lesson became a law module**
  (`lib/overlay-scroll-lock.ts`): the snapshot-restore pattern still live
  in drawer / audit zen / posting-detail sheet was migrated onto the shared
  counter — the stacked-overlay wedge is no longer representable anywhere.
- **Two provable stuck states closed**: the client maintenance store no
  longer marks itself healthy on a failed first read (a 15s retry cadence
  until healthy) and its background reads are visibility-gated with an
  immediate re-read on becoming visible; toasts fired before the host
  effect now buffer (bounded 25-command FIFO) instead of vanishing.
- **The toggle route's audit classification reads a FRESH baseline**
  (`readMaintenanceStateFresh`) — a cached `before` mislabeled flips as
  NOTICE inside the 5s cache window — and a true no-op toggle writes NO
  audit row (real-transitions-only doctrine, matching contact-request).
- **The law stays readable during the outage**:
  `/api/meta/state-machines` joined the gate's exempt paths.
- **Two ops scripts repaired**: `reset-production.mjs` referenced the
  RETIRED `placeOfAssignment` delegate (the documented full-reset recovery
  path THREW — re-pointed at the current schema);
  `backup.mjs`'s retention counts only VALID generations (failed runs can
  no longer evict good backups).
- **One note recorded** in #14 (the boot-mount latch is router-views'
  pre-view state, not its own machine).
- Registry version bumped to `2026-11-26a`.

## What this pass added (2026-11-25c — the completeness audit)

Three parallel audits (client surfaces, server/lib, and a descriptor-vs-law
cross-check) re-verified the whole registry. Everything below changed as
DATA — zero behavior change:

- **Nine more machines registered** (37–45): the generic rate-limit windows
  (the count-only sibling of #24, with its eight named doors), the MQR
  verdict ladder (the qualification law under the apply gate), the division
  scope gate, the health probe ladder, the Turnstile captcha gate (server
  door classification + client token lifecycle), the audit live-feed socket
  machine, the silent-poll cadence machine, the review-queue batch decision
  rail, and the vacancy inline-cell optimistic write.
  `GET /api/meta/state-machines` serves 45.
- **Two drifted machines corrected**: #3 (the ladder was missing the
  8–30-day "N days left" rung and understated the Open threshold — the law
  says > 30; unpublished postings fold into Closed, now recorded) and #24
  (the first-XFF caveat was stale — the 2026-11-25 security pass moved
  `getClientIp` to CF-Connecting-IP → True-Client-IP → LAST XFF → X-Real-IP;
  plus the RATE_LIMITED / `retryAfterSeconds` live-countdown contract).
- **The served audit vocabulary now mirrors `AUDIT_ACTIONS` exactly** — the
  registry's key list had drifted nine actions behind the canonical one
  (`APPLICATION_STATUS_BULK_ADVANCED` and the three `ANNOUNCEMENT_*` verbs
  were emitted but unlisted). A LOCKSTEP RULE now lives in both files.
- **Imprecisions fixed**: #7's USER_DISABLED vs USER_UPDATED distinction +
  the remote-door and division notes; #8's verify-side IP limiter; #34's
  STAFF → ADMIN tier (role-policy maps `admin/audit-logs` ADMIN); #31's
  second live instance (the profile-hero twin); #20's recovery ladders
  (Retry-in-place + 6 s Undo); #23's 6 s bookmark Undo window; #17's derived
  routing flag.
- **Four exclusions recorded** (divergences #16–#19): the announcements CRUD
  surface, the job dialog's multi-outcome busy selector, component-local
  navigation ladders, and the kanban capability guard (which also explains
  why #44's checkbox column is list-mode only).
- Registry version bumped to `2026-11-25c`.

## What this pass added (2026-11-25 — the security layer's machines)

- **Three more machines found and registered** (34–36): the security incident
  lifecycle (the correlation engine's OPEN/ACKNOWLEDGED/DISMISSED ledger with
  its silence-and-re-enable law), the source blocklist (the Phase-4 cut-off
  switch with its intranet-refusal, fail-open and never-permanent guarantees),
  and the IP intel cache (the 30-day/tombstone freshness triage with its
  local-only intranet classification). The 2026-11-25 security pass had grown
  an entire defensive layer AFTER the remnant sweep — every one of its
  machines was implicit until now. `GET /api/meta/state-machines` serves 36.
- **The audit trail descriptor now names the security actions** —
  `SOURCE_BLOCKED`, `SECURITY_SOURCE_BLOCKED/UNBLOCKED`,
  `SECURITY_INCIDENT_UPDATED`, `SECURITY_EVIDENCE_EXPORTED` — and
  cross-references machines #34–#36 (the vocabulary itself was already
  complete in `AUDIT_ACTIONS`; the descriptor just stopped being silent about
  it).
- **The exclusions are recorded decisions** (divergences #13–#15): the threat
  classifier (a function, not a machine), request telemetry attribution (a
  context, not a machine), and the audit surface's view states (zen mode,
  trace lenses, ledger filters — ephemera per the scoping rule).
- Registry version bumped to `2026-11-25`.

## What this pass added (2026-11-24b — the implicit-remnant sweep)

- **Ten more machines found and registered** (24–33): the login lockout ladder
  (the one genuine unregistered SERVER machine — an in-memory progressive
  lockout hiding as an implementation detail), appearance theme, job-form
  draft continuity, error auto-recovery breaker, reset-password view,
  sign-in view, profile-wizard navigation guard, avatar upload,
  documentary-attachment upload, and the hash-param sub-states class.
  `GET /api/meta/state-machines` now serves 33.
- **The drifted copy-paste de-duplicated**: both error boundaries rode the
  same breaker as two hand-rolled effects whose constants had drifted under
  a "same guard" comment. One shared law module — `src/lib/use-auto-recovery.ts`
  — now owns the machine; the 30 s / 60 s windows became explicit named
  decisions (divergence #11), storage keys unchanged so existing budgets
  keep working. Zero gate changes.
- **One honest-pending UX fix**: the shell crash screen (global-error) now
  renders "Reloading automatically…" while its budgeted attempt is in
  flight — parity with the route boundary's existing indicator; no more
  silent 2 s dead air.
- **The exclusions are now recorded decisions** (divergences #8–#10): the
  nav-rail preference, one-shot submit ladders, and the notifications rail
  are documented as deliberately-not-machines, mirroring the registry header.
- **Twin rules recorded**: signin/signup inline-OTP implementations (machine
  #29) join #5's client/server completion twins as mirror-equal-by-record;
  the three upload orchestrations (#22/#31/#32) are noted as deliberately
  separate runners with the shared-runner refactor sanctioned, not silent.
- Registry version bumped to `2026-11-24b`.

## What this pass added (2026-11-24)

- **The client half of the atlas**: machines 15–23 registered (apply flow,
  signup verification, onboarding tour, AI summary run, personal-info
  autosave, section edit session, connection watch, PDS intake runner,
  saved-jobs store). Index-only — zero behavior change; `GET
  /api/meta/state-machines` now serves 23.
- **The scoping rule** recorded in the registry header: ephemeral view
  toggles are deliberately not cataloged (divergence #7).
- **Apply-flow UX fix**: the documentary checklist's third state (documents
  fetch failed) now renders an honest unavailable note instead of silently
  disappearing — the confirm step can no longer *look* complete while its
  checklist is unknown. Gates unchanged; the server still decides.
- Registry version bumped to `2026-11-24`.

## What was fixed by the previous pass (2026-11-23)

- Missing `POST /api/admin/ai-provider/test` route — Settings' Test Connection button 404'd; now wired to the already-implemented `testAiProvider()`.
- Client/server completion-twin asymmetry on training `hourDecimal`.
- Canonical status spelling persisted on evaluator decisions (mixed forms stop accumulating; legacy-spelling decisions now route their proper email template).
- Fail-closed cancel guard for unknown stored statuses + `APPLICATION_CANCELLED` audit row.
- Publication flips audit `JOB_POSTING_UPDATED`; blocked-account sign-ins audit `LOGIN_FAILED`.
- Contact-request same-status PATCH is a true no-op.
- Admin stats "active jobs" / "deadlines this week" require `PUBLISHED` (drafts no longer inflate the KPI).
- Candidates `?status=` deep-link is reactive; audit badge variants for all written-but-unlisted actions; walkthrough no longer promises a "gold star" the journey explicitly never renders; stale `#/job-detail` comments corrected.
- The registry, this atlas, and `GET /api/meta/state-machines` shipped.
