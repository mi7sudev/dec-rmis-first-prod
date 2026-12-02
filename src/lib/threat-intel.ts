// ============================================================================
// RMIS — threat classification for the audit surface (2026-11-25 security
// pass). Every stored audit event is graded ONCE, server-side, from two
// independent angles:
//   1. The ACTION — what class of behavior is this? (auth probing, the staff
//      door being tried from the public internet, credential self-service…)
//   2. The DESCRIPTION — the payload vocabulary. Attack tooling leaves
//      fingerprints in the strings it submits: SQLi probes (' OR 1=1--),
//      command substitution $(id), path traversal ../, XXE DOCTYPEs, CRLF
//      injections and the classic security-research filename battery
//      (zipslip / xxe / billion-laughs / environ probes). When one of those
//      appears in an otherwise routine event ("Uploaded PDS document
//      'zipslip.xlsx'"), the EVENT is upgraded — a routine-looking action
//      carrying a payload is exactly how testing attacks blend into noise.
//
// ONE consumer contract: `classifyAuditEvent` returns { severity, signals }
// that both the list API (row chip) and the intel API (aggregates) share, so
// the table and the threat summary can never disagree about an event.
// ============================================================================

export type ThreatSeverity = "critical" | "high" | "medium" | "low" | "none";

export type ThreatSignal = {
  id: string;
  label: string;
};

const SEVERITY_ORDER: Record<ThreatSeverity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

/** Action vocabulary that IS the attack surface (the audit "auth door" family). */
export const AUTH_THREAT_ACTIONS = [
  "LOGIN_FAILED",
  "LOGIN_UNVERIFIED",
  "LOGIN_BLOCKED_EXTERNAL",
  "STAFF_ACCESS_BLOCKED_EXTERNAL",
  "PASSWORD_CHANGE_FAILED",
] as const;

/** Actions the intel endpoint always pulls as payload-carrying candidates —
 *  uploads/deletions are routine HR traffic EXCEPT when the payload scan
 *  flags the description, so the classifier (not the SQL) makes the call. */
export const PAYLOAD_PROBE_ACTIONS = [
  "DOCUMENT_UPLOADED",
  "DOCUMENT_DELETED",
  "CONTACT_REQUEST_SUBMITTED",
  "APPLICATION_SUBMITTED",
  "PROFILE_UPDATED",
] as const;

/** Staff-only door probed from a public network — the highest-signal event the
 *  system emits (the applicant side is public by design, the staff side is not). */
const CRITICAL_ACTIONS = new Set(["LOGIN_BLOCKED_EXTERNAL", "STAFF_ACCESS_BLOCKED_EXTERNAL"]);

/** Credential probing (wrong passwords) + credential-fix failures. */
const HIGH_ACTIONS = new Set(["LOGIN_FAILED"]);
const MEDIUM_ACTIONS = new Set(["LOGIN_UNVERIFIED", "PASSWORD_CHANGE_FAILED"]);
const LOW_ACTIONS = new Set(["PASSWORD_RESET_REQUESTED", "DOCUMENT_DELETED"]);

/** Severity carried by the action alone (payload signals can only raise it). */
const ACTION_SEVERITY: Record<string, ThreatSeverity> = {
  STAFF_ACCESS_BLOCKED_EXTERNAL: "critical",
  LOGIN_BLOCKED_EXTERNAL: "critical",
  LOGIN_FAILED: "high",
  LOGIN_UNVERIFIED: "medium",
  PASSWORD_CHANGE_FAILED: "medium",
  PASSWORD_RESET_REQUESTED: "low",
  DOCUMENT_DELETED: "low",
  DOCUMENT_UPLOADED: "none",
};

/**
 * Payload fingerprints scanned against the stored description. Order matters:
 * the FIRST matching class wins (an event carries one payload signal — more
 * granular detail lives in the description itself, which the surface shows).
 * Deliberately conservative: each pattern fires only on unmistakable attack
 * vocabulary, never on legitimate HR/academic text ("May 2026 intake", "SQL
 * training course" must NOT flag).
 */
const PAYLOAD_PATTERNS: { id: string; label: string; severity: ThreatSeverity; re: RegExp }[] = [
  {
    id: "sqli",
    label: "SQL injection pattern",
    severity: "critical",
    // quote + OR logic, UNION SELECT, stacked queries, time-delay functions
    re: /('\s*(OR|AND)\s+\d+\s*=\s*\d|"\s*(OR|AND)\s+\d+\s*=\s*\d|\bUNION\b[\s\S]{0,40}\bSELECT\b|\bSLEEP\s*\(\d|\bBENCHMARK\s*\(|;\s*DROP\s+TABLE|'\s*OR\s*'\s*=\s*')/i,
  },
  {
    id: "cmdi",
    label: "Command injection pattern",
    severity: "critical",
    // $(...) substitution, backticks, sleep/delays via separators, wget/nc
    re: /(\$\([^)]+\)|`[^`]+`|\|\s*sleep\s|\|\|\s*sleep\s|;\s*sleep\s|&&\s*sleep\s|\bwget\s+http|\bnc\s+-e\b)/i,
  },
  {
    id: "traversal",
    label: "Path traversal pattern",
    severity: "high",
    // ../ dot-dot-slash, zip-slip vocabulary, drive/absolute probing
    re: /(\.\.[\/\\]|zip\s*slip|zipslip|[cC]:\\|\/etc\/(passwd|shadow|hosts))/,
  },
  {
    id: "xxe",
    label: "XXE payload pattern",
    severity: "high",
    // DOCTYPE/ENTITY prologs, the xxe filename battery
    re: (/<\!DOCTYPE|<\!ENTITY|SYSTEM\s+["']file|xxe[_\-.\s]/i),
  },
  {
    id: "script",
    label: "Script injection pattern",
    severity: "high",
    // <script>, event handlers, javascript:, CRLF header injection
    re: (/<script\b|javascript:|\bon(error|load|click)\s*=|%0d%0a|crlf|injected\s*:/i),
  },
  {
    id: "recon",
    label: "Recon payload signature",
    severity: "medium",
    // the pentest filename battery visible in the live attack log — system
    // file probes, billion-laughs, oversized/malformed/parsing-abuse names
    re: (/\b(e[_\-]?passwd|e[_\-]?nviron\w*|e[_\-]?env\b|e[_\-]?host|probe\.\w+|deepnest|billion|huge_ss|malformed|truncated|pdf_bignames|pdf_js|extlink)\b/i),
  },
];

/** Max description length scanned (payload probes are short; bound the work). */
const SCAN_LIMIT = 300;

export type ThreatClassification = {
  severity: ThreatSeverity;
  signals: ThreatSignal[];
};

const NO_THREAT: ThreatClassification = { severity: "none", signals: [] };

/** The single classifier shared by the list API and the intel aggregates. */
export function classifyAuditEvent(row: {
  action: string;
  description: string | null;
}): ThreatClassification {
  const actionSeverity: ThreatSeverity = ACTION_SEVERITY[row.action] ?? "none";
  const signals: ThreatSignal[] = [];

  let severity = actionSeverity;

  const description = row.description?.slice(0, SCAN_LIMIT) ?? "";
  if (description) {
    for (const pattern of PAYLOAD_PATTERNS) {
      if (pattern.re.test(description)) {
        signals.push({ id: pattern.id, label: pattern.label });
        if (SEVERITY_ORDER[pattern.severity] > SEVERITY_ORDER[severity]) {
          severity = pattern.severity;
        }
      }
    }
  }

  if (severity === "none" && signals.length === 0) return NO_THREAT;
  return { severity, signals };
}

/** True when the event belongs to the auth-attack surface (intel aggregate). */
export function isAuthThreatAction(action: string): boolean {
  return (AUTH_THREAT_ACTIONS as readonly string[]).includes(action);
}

/**
 * Extract the identifier an attacker submitted, from the canonical LOGIN_*
 * description written by the auth routes:
 *   Failed sign-in attempt for "admin" / for "' OR 1=1--"
 * Returns null for descriptions that don't follow the pattern.
 */
export function attemptedIdentifier(description: string | null): string | null {
  if (!description) return null;
  const match = /for "([\s\S]{1,120})"/.exec(description);
  return match ? match[1] : null;
}

/** Severity → short label (shared with the UI chips). */
export function severityLabel(severity: ThreatSeverity): string {
  switch (severity) {
    case "critical": return "Critical";
    case "high": return "High";
    case "medium": return "Medium";
    case "low": return "Low";
    default: return "";
  }
}
