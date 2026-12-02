// ============================================================================
// RMIS — The division-scope law (2026-11-25 user direction).
//
// "They are only for viewing of jobs and applicant profile and their
// application status … only the Division where they belong they will only
// see the posted jobs and applicants that applied to that jobs for their
// division."
//
// ONE rule, consumed by every view surface: a DYNAMIC (non-system) role
// whose User.division is set sees ONLY the data belonging to that division —
// postings whose linked Position carries the division code (PMD | FAD | ATD |
// TDD | TSD | AMMRDD | PERDD, lib/constants.ts) and the applications /
// applicants behind those postings. An UNSET division (null) means oversight
// across ALL divisions — the Executive Director's default; admins can still
// assign a division to any officer account.
//
// System tiers are NEVER scoped (ADMIN/EVALUATOR keep byte-identical
// behavior — "aside from what we currently have now"). The division column on
// a system-tier account is inert data.
//
// Enforcement model: routes resolve the scope with divisionScopeFor(user)
// right after requireRouteAccess and apply the shared Prisma filters below —
// an out-of-scope ROW disappears from lists and an out-of-scope SINGLE
// record 404s (existence never leaks). files/* additionally refuses document
// bytes for applicants the officer could not have opened.
// ============================================================================

import { isSystemRoleKey } from "@/lib/capabilities";
import type { AuthedUser } from "@/lib/auth";

/** The division code this session's views must be scoped to — or null for
 *  "every division" (system tiers always; dynamic roles with an unset
 *  division). Pure — the division rides the session lookup (AuthedUser). */
export function divisionScopeFor(user: Pick<AuthedUser, "role" | "division">): string | null {
  if (isSystemRoleKey(user.role)) return null;
  return user.division ?? null;
}

// ── Shared Prisma filters (Application → JobPosting → Position.division) ────
// One vocabulary so every scoped surface agrees on what "belongs to division
// D" means. Filters compose into `where` objects; the list variant requires
// at least one in-division application, the count variant narrows to them.

/** Applications of an applicant that belong to division D. */
export function scopedApplicationsFilter(scope: string) {
  return { job: { position: { division: scope } } };
}

/** Applicants who have applied to at least one posting of division D. */
export function scopedApplicantFilter(scope: string) {
  return { applications: { some: scopedApplicationsFilter(scope) } };
}

/** Job postings whose linked Position sits in division D (a posting without
 *  a Position has no division → out of scope for a scoped officer). Spread
 *  DIRECTLY into a JobPostingWhereInput — the object already carries the
 *  `position` key. */
export function scopedJobFilter(scope: string) {
  return { position: { division: scope } };
}
