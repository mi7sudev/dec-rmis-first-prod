// ============================================================================
// RMIS — MOM notice-type vocabulary (machine pass 2026-11-19).
// ONE table for the three notice types (spec §6.5 / §7.9): the stored union,
// the display labels and the email-subject prefixes that double as the
// notice-history persistence key (notice history is DERIVED from email_logs
// subjects — the prefixes are a storage contract, do not rewrite them
// without a migration). Previously the union was hand-typed in four places
// (validation zod, the evaluator notice route, the review-workspace wire
// type and its label map) and could drift silently.
// Client-safe: pure data, imported by both the API routes and the views.
// ============================================================================

export const NOTICE_TYPES = ["regret", "interview", "skills_exam"] as const;

export type NoticeType = (typeof NOTICE_TYPES)[number];

export const NOTICE_TYPE_LABELS: Record<NoticeType, string> = {
  regret: "Regret letter",
  interview: "Interview invitation",
  skills_exam: "Skills-exam notice",
};

/** The three MOM notice subjects → type. ORDER MATTERS where prefixes
 *  overlap; each entry is matched with startsWith against stored subjects.
 *  These prefixes are a STORAGE CONTRACT (idempotency + history keys) — do
 *  not rewrite them without a migration. */
export const NOTICE_SUBJECT_PREFIXES: readonly (readonly [string, NoticeType])[] = [
  ["Application Status Update –", "regret"],
  ["Application regret:", "regret"],
  // Pre-R-02 subjects used an em dash in the regret prefix.
  ["Application regret —", "regret"],
  ["Interview invitation", "interview"],
  ["Skills examination", "skills_exam"],
];

// ── The FULL email-history vocabulary (2026-11-26 user direction) ───────────
// The Notices card became the applicant's EMAIL HISTORY: every delivery tied
// to the application is listed (not just the three MOM notices) and each row
// opens the stored email record. The three MOM types keep their prefixes as
// the history persistence key; the routed status emails classify by their own
// subject prefixes and everything else falls to "direct" (the free-form
// composer carries any custom subject). ONE table here — the server
// classifier and the UI label maps read it, so the list and the record
// dialog cannot drift apart.

export const NOTICE_KINDS = [
  ...NOTICE_TYPES,
  "shortlisted",
  "under_review",
  "status_update",
  "application_received",
  "direct",
] as const;

export type NoticeKind = (typeof NOTICE_KINDS)[number];

export const NOTICE_KIND_LABELS: Record<NoticeKind, string> = {
  regret: "Regret letter",
  interview: "Interview invitation",
  skills_exam: "Skills-exam notice",
  shortlisted: "Shortlist notice",
  under_review: "Under-review notice",
  status_update: "Status update",
  application_received: "Application received",
  direct: "Direct email",
};

/** All stored-subject prefixes → kind. ORDER MATTERS where prefixes overlap
 *  (the MOM regret "Application Status Update –" prefix runs before the
 *  generic status-update prefix). */
const NOTICE_KIND_PREFIXES: readonly (readonly [string, NoticeKind])[] = [
  ...NOTICE_SUBJECT_PREFIXES,
  ["Application Update – Shortlisted", "shortlisted"],
  ["Your application is under review", "under_review"],
  ["Application status:", "status_update"],
  ["Application received:", "application_received"],
] as const;

/** Classify a stored email subject into its history kind. Every email gets a
 *  kind — unmatched subjects ARE the direct email. */
export function noticeKindFromSubject(subject: string): NoticeKind {
  const hit = NOTICE_KIND_PREFIXES.find(([prefix]) => subject.startsWith(prefix));
  return hit ? hit[1] : "direct";
}
