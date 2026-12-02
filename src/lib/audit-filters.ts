// ============================================================================
// RMIS — ONE audit-ledger filter grammar (2026-11-28 deepening pass).
//
// The WHERE grammar behind every audit lens — the list endpoint, the evidence
// export, and the plain-English/trace helpers — used to live as ~45-line
// verbatim clones in two route files, with the sign-in failure family
// re-inlined SIX times and the payload needle list re-inlined as a THIRD copy
// of threat-intel's regex vocabulary. Three copies of one law = three places
// to drift (the export clone still carried the where.OR overwrite bug the
// list endpoint fixed on 2026-11-25: a search silently vanished whenever the
// severity filter was active).
//
// This module is the single law. Callers pass the RAW query strings they
// received; trimming, date parsing (UTC midnight / end-of-day), clause
// composition (additive AND — the 2026-11-25 fix), and the threat vocabulary
// all happen here.
//
// Vocabulary ownership stays where it lives: the sign-in failure family is
// AUTH_THREAT_ACTIONS (lib/threat-intel) — the same array audit.ts uses to
// decide attemptedIdentifier capture — re-exported here as the SQL-facing
// AUDIT_ERROR_ACTIONS so ledger queries and the classifier can never
// disagree about what counts as a failure.
// ============================================================================

import type { Prisma } from "@prisma/client";
import { AUTH_THREAT_ACTIONS } from "@/lib/threat-intel";

/** The sign-in failure family, under its audit-ledger name (same five
 *  actions as AUTH_THREAT_ACTIONS — one vocabulary, two lenses). */
export const AUDIT_ERROR_ACTIONS = AUTH_THREAT_ACTIONS;

/** Payload vocabulary for the "threats" severity filter — Prisma contains
 *  (SQLite LIKE, ASCII case-insensitive) OR-list over the unmistakable
 *  attack strings. Mirrors lib/threat-intel's regexes at SQL granularity;
 *  this is now the ONLY SQL-granularity copy. */
const PAYLOAD_CONTAINS = [
  "zipslip", "xxe", "deepnest", "billion", "huge_ss", "malformed",
  "truncated", "pdf_bignames", "pdf_js", "extlink", "crlf", "injected:",
  "$(id)", "' or 1=1", "sleep(", "../", "<script", "javascript:", "/etc/passwd",
  "passwd", "environ",
] as const;

/** The filters both ledger endpoints accept. All fields optional; raw
 *  (untrimmed) strings are fine — the grammar trims. */
export type AuditLedgerFilters = {
  search?: string | null;
  action?: string | null;
  userId?: string | null;
  entityType?: string | null;
  severity?: string | null;
  startDate?: string | null;
  endDate?: string | null;
};

/** Accepts "YYYY-MM-DD" (UTC) or any parseable ISO datetime; null when invalid. */
export function parseAuditDate(value: string | null | undefined, endOfDay = false): Date | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The ONE ledger WHERE builder. Filters compose with AND — each additive
 *  filter contributes its own clause (search and severity never overwrite
 *  each other; the exact 2026-11-25 list-endpoint bug this module retires
 *  from the export path). */
export function buildAuditLedgerWhere(f: AuditLedgerFilters): Prisma.AuditLogWhereInput {
  const search = f.search?.trim() || "";
  const action = f.action?.trim() || "";
  const userId = f.userId?.trim() || "";
  const entityType = f.entityType?.trim() || "";
  const severity = f.severity?.trim() || "";
  const start = parseAuditDate(f.startDate);
  const end = parseAuditDate(f.endDate, true);

  const clauses: Prisma.AuditLogWhereInput[] = [];
  if (search) {
    clauses.push({
      OR: [
        { description: { contains: search } },
        { userLabel: { contains: search } },
        { ipAddress: { contains: search } },
      ],
    });
  }
  if (severity === "threats") {
    clauses.push({
      OR: [
        { action: { in: [...AUTH_THREAT_ACTIONS] } },
        ...PAYLOAD_CONTAINS.map((needle) => ({ description: { contains: needle } })),
      ],
    });
  } else if (severity === "auth") {
    clauses.push({ action: { in: [...AUTH_THREAT_ACTIONS] } });
  }

  return {
    ...(action ? { action } : {}),
    ...(userId ? { userId } : {}),
    ...(entityType ? { entityType } : {}),
    ...(clauses.length ? { AND: clauses } : {}),
    ...((start || end)
      ? {
          timestamp: {
            ...(start ? { gte: start } : {}),
            ...(end ? { lte: end } : {}),
          },
        }
      : {}),
  };
}

/** Actions that mean something WENT WRONG — the sign-in failure family plus
 *  the generic decision suffixes (admin deletions are deliberate acts, not
 *  faults). ONE law for the trace spans and the plain-English feed. */
export function isErrorAction(action: string): boolean {
  return (AUTH_THREAT_ACTIONS as readonly string[]).includes(action) || /(_DENIED|_REJECTED)$/.test(action);
}

/** "APPLICATION_STATUS_CHANGED" → "Application status changed". */
export function humanizeAction(action: string): string {
  const s = action.toLowerCase().replaceAll("_", " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
