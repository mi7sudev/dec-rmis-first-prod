// ============================================================================
// RMIS — The capability catalog + the dynamic-role enforcement map (Task 62).
//
// The "dynamic, scalable, future-proof" contract: an administrator can create
// any role and tick exactly what its members may do — no programmer, no code
// change. The division of labor that makes that honest:
//
//   • CAPABILITIES (this file, code) are the implemented verbs of the system —
//     each key exists because a real route/view enforces it. New verbs land
//     with the code that implements them; the checklist is DATA, so roles can
//     be invented, renamed and re-scoped forever without touching code.
//   • ROLES (the Role table, data) are named bundles of capabilities. The
//     three legacy tiers (ADMIN / EVALUATOR / APPLICANT) remain hardcoded
//     system roles with unchanged tier behavior — ADMIN bypasses every gate,
//     EVALUATOR rides the STAFF tier, APPLICANT the portal tier. Every other
//     role key is dynamic: its capabilities JSON decides what its members may
//     touch, enforced server-side in role-policy and client-side through the
//     session payload (nav, view registry).
//
// This module is pure data — client-safe (no server imports), so the SPA can
// drive nav/view gating from the same catalog the API enforces.
// ============================================================================

// ── The catalog — what an admin can tick ────────────────────────────────────

export type CapabilityDef = { key: string; label: string; description: string };
export type CapabilityGroupDef = { group: string; hint: string; items: CapabilityDef[] };

export const CAPABILITY_CATALOG: CapabilityGroupDef[] = [
  {
    group: "Directory & access",
    hint: "Who may manage accounts and roles.",
    items: [
      {
        key: "users.manage",
        label: "Manage user accounts",
        description: "Create accounts, change roles, reset passwords, disable access.",
      },
      {
        key: "roles.manage",
        label: "Manage roles & capabilities",
        description: "Create roles and edit the capability checklist each role carries.",
      },
      {
        key: "access.remote",
        label: "Sign in from any network",
        description:
          "Members may sign in from OUTSIDE the MIRDC intranet — the public internet — so the role works for remote monitoring. Leave unticked to keep the staff intranet-only law. Every remote sign-in lands on the audit trail.",
      },
    ],
  },
  {
    group: "Recruitment",
    hint: "Job postings and vacancies.",
    items: [
      {
        key: "jobs.view",
        label: "View job postings",
        description: "Open the recruitment table and read every posting, including drafts.",
      },
      {
        key: "jobs.manage",
        label: "Create & edit postings",
        description: "Create postings, edit their details, publish or close them.",
      },
      {
        key: "jobs.delete",
        label: "Delete postings",
        description: "Remove job postings from the system.",
      },
    ],
  },
  {
    group: "Review",
    hint: "The evaluation workforce.",
    items: [
      {
        key: "queue.view",
        label: "Open the applications page",
        description: "See every incoming application across the published postings.",
      },
      {
        key: "dossier.view",
        label: "Open candidate dossiers",
        description: "Read a candidate's full profile, credentials and documents.",
      },
      {
        key: "review.decide",
        label: "Decide application outcomes",
        description: "Advance, shortlist or reject applications and send the notices.",
      },
    ],
  },
  {
    group: "Candidates",
    hint: "The talent registry.",
    items: [
      {
        key: "candidates.view",
        label: "Browse the candidate registry",
        description: "See every candidate on file and their pipeline activity.",
      },
    ],
  },
  {
    group: "Insights",
    hint: "Dashboards and ledgers.",
    items: [
      {
        key: "analytics.view",
        label: "View analytics",
        description: "Recruitment dashboards and the live activity feed.",
      },
      {
        key: "email.view",
        label: "Read the email notices ledger",
        description: "See every notice the system has sent and its delivery state.",
      },
      {
        key: "audit.view",
        label: "Read the audit trail",
        description: "See who did what across the system, down to the trace.",
      },
    ],
  },
  {
    group: "Administration",
    hint: "System configuration and public inquiries.",
    items: [
      {
        key: "settings.manage",
        label: "Manage system settings",
        description: "Eligibility vocabulary and other system-wide configuration.",
      },
      {
        key: "contact.manage",
        label: "Handle contact requests",
        description: "Triage, reply to and resolve inquiries from the public Contact page.",
      },
      {
        key: "notices.manage",
        label: "Publish portal announcements",
        description: "Post, edit and retire the notices on the portal's Announcements rail.",
      },
      {
        key: "system.maintain",
        label: "Control maintenance mode",
        description: "Open and close the system-wide maintenance gate from Settings.",
      },
    ],
  },
];

export const ALL_CAPABILITIES: CapabilityDef[] = CAPABILITY_CATALOG.flatMap((g) => g.items);
export const CAPABILITY_LABELS: Record<string, string> = Object.fromEntries(
  ALL_CAPABILITIES.map((c) => [c.key, c.label])
);
const KNOWN_KEYS = new Set(ALL_CAPABILITIES.map((c) => c.key));

/** Client-side affordance gate (2026-11-25 officers pass): a view hides a
 *  mutating control exactly when the server would 403 its route. The session
 *  carries the resolved checklist (system tiers their display set — ADMIN
 *  every key, EVALUATOR its tier set — dynamic roles their Role row), so a
 *  simple membership check mirrors requireRouteAccess. */
export function canUse(caps: string[] | undefined | null, cap: string): boolean {
  return !!caps?.includes(cap);
}

// ── Capability ⇄ JSON helpers (Role.capabilities storage contract) ──────────

/** Parse the Role.capabilities JSON column. Unknown keys (a capability the
 *  catalog no longer ships) are dropped — dead data can never re-grant access
 *  through a future code change. Never throws. */
export function parseCapabilities(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const v: unknown = JSON.parse(json);
    if (!Array.isArray(v)) return [];
    return v.filter((k): k is string => typeof k === "string" && KNOWN_KEYS.has(k));
  } catch {
    return [];
  }
}

/** Serialize a checklist into the Role.capabilities column — deduped, catalog-
 *  valid, stable order (catalog order so the editor re-renders identically). */
export function serializeCapabilities(keys: string[] | string): string {
  const list = typeof keys === "string" ? parseCapabilities(keys) : Array.from(keys);
  const set = new Set(list.filter((k) => KNOWN_KEYS.has(k)));
  return JSON.stringify(ALL_CAPABILITIES.filter((c) => set.has(c.key)).map((c) => c.key));
}

// ── System tiers (hardcoded behavior — unchanged since v1) ──────────────────

export const SYSTEM_ROLE_KEYS = ["ADMIN", "EVALUATOR", "APPLICANT"] as const;
export type SystemRoleKey = (typeof SYSTEM_ROLE_KEYS)[number];

export function isSystemRoleKey(role: string): boolean {
  return (SYSTEM_ROLE_KEYS as readonly string[]).includes(role);
}

/** The three system roles' display checklists — what their tiers actually do.
 *  Enforcement ignores these (the tiers are hardcoded); they exist so the
 *  Roles editor can SHOW what each built-in tier carries. ADMIN = everything
 *  by definition, except the remote-door flag (see the checklist note). */
export const SYSTEM_ROLE_CAPABILITIES: Record<SystemRoleKey, string[]> = {
  // access.remote is deliberately NOT in the ADMIN display checklist: the
  // built-in tiers keep the §2.2 intranet law (enforcement ignores dynamic
  // flags on system roles), so showing the box would advertise a door that
  // stays shut for them. Remote access is a dynamic-role datum only.
  ADMIN: ALL_CAPABILITIES.filter((c) => c.key !== "access.remote").map((c) => c.key),
  EVALUATOR: [
    "jobs.view",
    "jobs.manage",
    "queue.view",
    "dossier.view",
    "review.decide",
    "candidates.view",
    "analytics.view",
    "email.view",
    "contact.manage",
    "notices.manage",
  ],
  APPLICANT: [],
};

// ── The route → capability enforcement map (server) ─────────────────────────
// Every route the policy matrix gates STAFF or ADMIN gets its dynamic-role
// requirement here. Shapes:
//   "cap.key"           — the requirement for EVERY gated method of the route
//   ["a", "b"]          — any-of: either capability satisfies the route
//   { GET: ..., POST: } — per-method requirements (a method without a rule
//                         fails closed for dynamic roles)
// A route/method pair MISSING from the map fails closed for dynamic roles
// (only system tiers may pass) — a capability gap must never look like consent.

/** The public-door flag (2026-11-25 user direction): a DYNAMIC role whose
 *  checklist carries this key may sign in and hold a staff session from
 *  outside the MIRDC intranet — the login, session and guard chokepoints
 *  check the Role row's stored checklist for it. The system tiers keep the
 *  §2.2 intranet law; the exception is a per-role, admin-tickable datum,
 *  audited at the login chokepoint (LOGIN_SUCCESS describes the remote door). */
export const REMOTE_ACCESS_CAPABILITY = "access.remote";

/** Who sees the ops notification bell (app-shell / notifications-panel): the
 *  ADMIN tier by legacy behavior, plus any dynamic role that can read the
 *  stats feed the bell polls (analytics.view gates GET /api/admin/stats). */
export function seesOpsBell(user: { role: string; capabilities?: string[] } | null | undefined): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  if (isSystemRoleKey(user.role)) return false;
  return (user.capabilities ?? []).includes("analytics.view");
}

export type CapabilityRule = string | string[];
export type CapabilityRequirement =
  | CapabilityRule
  | Partial<Record<"GET" | "POST" | "PATCH" | "PUT" | "DELETE", CapabilityRule>>;

export const ROUTE_CAPABILITIES: Record<string, CapabilityRequirement> = {
  // Review workforce
  "evaluator/queue": "queue.view",
  "evaluator/applications/[id]": { GET: "dossier.view", PATCH: "review.decide" },
  "evaluator/applications/[id]/email": { GET: "dossier.view", POST: "review.decide" },
  // The notice route: GET serves the application's sent-notice history (the
  // review rail's Notices card — a read); POST fans out a new notice (a
  // decision action). 2026-11-25 officers pass — view-only roles read the
  // history; sending stays review.decide.
  "evaluator/applications/[id]/notice": { GET: "dossier.view", POST: "review.decide" },
  // The email-record read (the notice rows' click-through): a dossier read —
  // the same bar as the notice history GET it opens from.
  "evaluator/emails/[id]": "dossier.view",
  // AI Summary (2026-11-25 — officers pass): the ONE POST both serves the
  // stored analysis and generates (bills the provider) when none exists, so
  // the whole route rides review.decide — view-only officers read outcomes
  // from the queue/dossier, not from provider-billed runs.
  "evaluator/applications/[id]/summary": "review.decide",
  "evaluator/applications/invitations": "review.decide",
  "evaluator/applications/regrets": "review.decide",
  // The batch advance is N decisions — the same review.decide bar as the
  // single PATCH (2026-11-25 officers pass: view-only roles never batch-move;
  // the checkboxes never render for them and this route 403s regardless).
  "evaluator/applications/bulk-status": "review.decide",
  // Recruitment
  jobs: { POST: "jobs.manage" },
  // PATCH/DELETE only — the route ships no GET handler (the board reads the
  // list route), and a requirement for a method the route never serves would
  // be dead data.
  "jobs/[id]": { PATCH: "jobs.manage", DELETE: "jobs.delete" },
  // Staff reference lookups (job form vocab + queue selects)
  options: { GET: "jobs.view", POST: "jobs.manage" },
  // Candidate registry & dossiers
  "admin/applicants": "candidates.view",
  "admin/applicants/[id]": "dossier.view",
  // Insights
  "admin/stats": "analytics.view",
  "admin/email": { GET: "email.view", POST: "settings.manage" },
  "admin/sms": { GET: "email.view", POST: "settings.manage" },
  "admin/audit-logs": "audit.view",
  // Administration
  // Settings › Blocked Sources — the management side of the source blocklist;
  // it is a Settings section, so it rides the settings-manage bar (2026-11-25
  // remote-monitor pass: previously undeclared → dynamic roles fail closed).
  "admin/blocklist": "settings.manage",
  "admin/eligibilities": "settings.manage",
  "admin/contact-requests": "contact.manage",
  "admin/contact-requests/reply": "contact.manage",
  "admin/users": "users.manage",
  "admin/users/[id]": "users.manage",
  // Portal announcements (2026-11-25 management pass): the writer verbs need
  // notices.manage; the GET rides ANY_SESSION in the policy matrix (no
  // dynamic-role rule needed for a read any signed-in role may make).
  announcements: { POST: "notices.manage", PATCH: "notices.manage", DELETE: "notices.manage" },
  // Roles: reading the role list rides with user management (the account
  // dialogs need it for the role dropdown); mutating needs roles.manage.
  "admin/roles": { GET: ["users.manage", "roles.manage"], POST: "roles.manage" },
  "admin/roles/[id]": {
    GET: ["users.manage", "roles.manage"],
    PATCH: "roles.manage",
    DELETE: "roles.manage",
  },
  // AI provider configuration — a Settings section (2026-11-25 remote-monitor
  // pass: previously undeclared → dynamic roles fail closed even with
  // settings.manage). The credential write and the test-send share the bar.
  "admin/ai-provider": "settings.manage",
  "admin/ai-provider/test": "settings.manage",
  // Maintenance mode (2026-11-25): the system-wide gate switch. A dynamic
  // role granted system.maintain may read and move it (mind: closing the
  // doors locks out every non-ADMIN session, including the officer's own).
  "admin/maintenance": "system.maintain",
};

/** Does a capability list satisfy a route requirement for the given method?
 *  Missing declaration, missing method rule, or missing capability → false
 *  (fail closed). */
export function satisfiesRequirement(
  req: CapabilityRequirement | undefined,
  caps: string[],
  method?: string
): boolean {
  if (!req) return false;
  const rule: CapabilityRule | undefined =
    typeof req === "string" || Array.isArray(req)
      ? req
      : method
        ? req[method as "GET" | "POST" | "PATCH" | "PUT" | "DELETE"]
        : undefined;
  if (!rule) return false;
  const needed = typeof rule === "string" ? [rule] : rule;
  return needed.some((k) => caps.includes(k));
}

// ── Client-side view gating (SPA) ───────────────────────────────────────────
// Which hash views each capability unlocks — the mirror of the route map for
// the nav rail / mobile tab bar / view machine. A view a role cannot reach is
// not rendered (the registry falls back to the role's first reachable view).

export const CAPABILITY_VIEWS: Record<string, string[]> = {
  // The Command Center (operations dashboard) rides audit.view — the live
  // system-activity + audit surface. Declared FIRST so a dynamic role that
  // carries audit.view (the admin-equivalent remote account, e.g. 4YE0NM3)
  // homes on the Dashboard exactly like a system ADMIN; roles without
  // audit.view (evaluators, view-only officers) never see it and keep the
  // previous canonical order below.
  "audit.view": ["operations"],
  "queue.view": ["review-queue", "ai-screening", "evaluator-review"],
  "candidates.view": ["candidates"],
  "dossier.view": ["candidate"],
  "jobs.view": ["recruitment", "job"],
  "analytics.view": ["analytics"],
  "contact.manage": ["contact-requests"],
  "settings.manage": ["settings"],
  "users.manage": ["team"],
  "roles.manage": ["team"],
};

/** Every view a capability set unlocks, in catalog declaration order (stable
 *  so ROLE_HOME / fallback resolution is deterministic). */
export function viewsForCapabilities(caps: string[]): string[] {
  const out: string[] = [];
  for (const [cap, views] of Object.entries(CAPABILITY_VIEWS)) {
    if (!caps.includes(cap)) continue;
    for (const v of views) if (!out.includes(v)) out.push(v);
  }
  return out;
}
