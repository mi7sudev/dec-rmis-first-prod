// ============================================================================
// RMIS — Client-safe shared types (spec wire shapes) + hash router (§13).
// The app is a single-page application with one route (/) and a hash-based
// router of the form #/view?param=value&...
// ============================================================================

"use client";

import { useSyncExternalStore, useCallback } from "react";
import type { DocumentStatus } from "@/lib/document-status";
import { viewsForCapabilities } from "@/lib/capabilities";
import { divisionFullName } from "@/lib/constants";

// ── Wire types ──────────────────────────────────────────────────────────────

export type Role = "ADMIN" | "EVALUATOR" | "APPLICANT";
// Task 62 — a session's role is a system tier OR any admin-created dynamic
// Role.key (SCREAMING_SNAKE from the Role registry). The `string & {}` arm
// keeps the literal autocomplete while widening the wire type.
export type RoleKey = Role | (string & {});

export type SessionUser = {
  id: string;
  email: string;
  username: string;
  role: RoleKey;
  /** Display name of the role from the registry ("Deputy Executive Director")
   *  — every pill/label shows this; falls back to the raw key. */
  roleName?: string;
  /** The role's capability checklist (Task 62) — drives the SPA's nav + view
   *  gating for dynamic roles. System tiers carry their display set. */
  capabilities?: string[];
  /** Division-scoped officers (2026-11-25): the division CODE the account
   *  belongs to (lib/constants.ts DIVISIONS) — every list surface the officer
   *  can reach is scoped to it server-side; null = all divisions. Inert for
   *  the system tiers; drives the scope banner + the Team division picker. */
  division?: string | null;
  firstName: string | null;
  lastName: string | null;
  middleName?: string | null;
  isActive?: boolean;
  /** Resolved /api/files URL of the applicant's profile photo — null for
   *  staff and for applicants who haven't uploaded one (shell avatars fall
   *  back to the initials monogram). */
  avatarUrl?: string | null;
  applicant: {
    id: number;
    /** Apply-gate flag (apply-dialogs client check + Home profile ring).
        Task 63 — the requirementsMet field and the navigation gate that read
        it are retired; applications are refused at the apply flow itself. */
    isProfileComplete: boolean;
    avatarUrl?: string | null;
  } | null;
};

export type PositionWire = {
  id: number;
  itemNumber: string | null;
  positionTitle: string;
  positionType: string | null;
  division: string | null;
  section: string | null;
  salaryGrade: string | null;
  salaryStep: string | null;
  salaryAmount: number | null;
  cscEducation: string | null;
  cscEligibility: string | null;
  cscEligibilityGroup: string | null;
  cscWorkExperience: string | null;
  cscTraining: string | null;
  license: string | null;
  preferredQualification: string | null;
  keyCompetency: string | null;
};

export type JobWire = {
  id: number;
  title: string;
  positionType: string | null;
  // Plantilla postings are 1:1 with a Plantilla Item Number, so the vacancy
  // count is optional (null → render "-"); COS postings carry a real count.
  numberOfVacancy: number | null;
  // Publication state — PENDING postings are hidden from the public job
  // board until a staff member publishes them (Save-as-later flow).
  status: "PENDING" | "PUBLISHED";
  briefDescription: string | null;
  briefDescriptionHtml: string | null;
  compensationPackage: string | null;
  compensationHtml: string | null;
  otherQualifications: string | null;
  otherQualificationsHtml: string | null;
  publishDate: string | null;
  deadlineDate: string | null;
  processingDate: string | null;
  publishedAt: string;
  isActive: boolean;
  position: PositionWire | null;
  author: { id: string; firstName: string | null; lastName: string | null } | null;
  applications: { id: number; status: string }[];
  applicationCount: number;
};

export type MqrResults = {
  education: string;
  eligibility: string;
  workExperience: string;
  training: string;
};

export type ApplicationWire = {
  id: number;
  status: string;
  reason?: string | null;
  dateApplied: string;
  applicantId: number;
  jobId: number;
  job?: JobWire & { title: string };
  applicant?: ApplicantMini;
  match?: { verdict: string; metCount: number; requiredCount: number };
  assessments?: unknown[];
};

export type ApplicantMini = {
  id: number;
  firstName: string | null;
  lastName: string | null;
  emailAddress: string | null;
  contactNumber: string | null;
  gender: string | null;
  isProfileComplete: boolean;
};

/** Portal announcement (2026-11-24 user directive) — one row of the agency
 *  notice feed served by GET /api/announcements, newest first. */
export type AnnouncementWire = {
  id: number;
  title: string;
  body: string;
  publishedAt: string;
};

export type DocumentWire = {
  id: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  size: number;
  filePath: string;
  category: string;
  status: DocumentStatus;
  extractionError: string | null;
  extractedAt: string | null;
  qualityScore: number | null;
  createdAt: string;
};

export type Paginated<T> = {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

// ── Hash router (spec §13 navigation) ───────────────────────────────────────

export type ViewParams = Record<string, string>;
export type Route = { view: string; params: ViewParams };

export const VIEW_ALIASES: Record<string, string> = {
  // Task 18 — the "Vacant Positions" page is RETIRED (user direction): the
  // Job Opportunities explorer is the canonical board at #/job-opportunities
  // (deep links carry ?job=<id> on the same route — the home quick-view's
  // "Read full description" destination). The legacy slugs below alias onto
  // it so old bookmarks and links keep landing on the board.
  "vacant-positions": "job-opportunities",
  "jobs": "job-opportunities",
  // QA 2026-02 lists the sign-in slug as #/sign-in — accept both spellings.
  "sign-in": "signin",
  "evaluator-queue": "review-queue",
  "admin-dashboard": "operations",
  "admin-jobs": "recruitment",
  "admin-applicants": "candidates",
  "admin-audit-log": "settings",
  "admin-users": "settings",
  "admin-positions": "settings",
  "applicant-details": "candidate",
  "my-applications": "home",
};

export const ROLE_HOME: Record<Role, string> = {
  APPLICANT: "home",
  EVALUATOR: "review-queue",
  ADMIN: "operations",
};

// 2026-11-25 officers pass — the division code ⇄ label resolution for the
// scope banner and the Team division picker (client-safe; DIVISIONS lives in
// constants.ts which is shared with the job form).
export function divisionLabel(code: string | null | undefined): string {
  if (!code) return "All divisions";
  return divisionFullName(code);
}

/** The landing view for a session — the role's home for the system tiers, and
 *  the first capability-unlocked view (canonical order) for dynamic roles;
 *  Account Settings is the always-safe last resort. (Task 62.) */
export function homeViewFor(user: Pick<SessionUser, "role" | "capabilities">): string {
  if (user.role === "APPLICANT") return ROLE_HOME.APPLICANT;
  if (user.role === "EVALUATOR") return ROLE_HOME.EVALUATOR;
  if (user.role === "ADMIN") return ROLE_HOME.ADMIN;
  const views = viewsForCapabilities(user.capabilities ?? []);
  return views[0] ?? "account-settings";
}

function parseHash(hash: string): Route {
  let h = hash.replace(/^#\/?/, "");
  const [pathPart, queryPart] = h.split("?");
  const view = pathPart || "home";
  const params: ViewParams = {};
  if (queryPart) {
    for (const pair of queryPart.split("&")) {
      const [k, v] = pair.split("=");
      if (k) params[decodeURIComponent(k)] = decodeURIComponent(v || "");
    }
  }
  const aliased = VIEW_ALIASES[view] || view;
  return { view: aliased, params };
}

let currentRoute: Route = { view: "home", params: {} };
const listeners = new Set<() => void>();

function emit(route: Route) {
  currentRoute = route;
  listeners.forEach((l) => l());
}

if (typeof window !== "undefined") {
  currentRoute = parseHash(window.location.hash);
  window.addEventListener("hashchange", () => {
    const next = parseHash(window.location.hash);
    if (next.view !== currentRoute.view || JSON.stringify(next.params) !== JSON.stringify(currentRoute.params)) {
      emit(next);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
}

export function navigate(view: string, params?: ViewParams) {
  const aliased = VIEW_ALIASES[view] || view;
  const qs = params && Object.keys(params).length
    ? "?" + Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v ?? "")}`).join("&")
    : "";
  const target = `#/${aliased}${qs}`;
  if (window.location.hash === target) {
    emit(parseHash(target)); // same-route refresh (e.g. param change)
    return;
  }
  window.location.hash = target;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Cached server snapshot (must be stable — a fresh object per call causes an
// infinite getServerSnapshot loop in React).
const SERVER_SNAPSHOT: Route = { view: "home", params: {} };

export function useHashRoute(): Route {
  const subscribe = useCallback((cb: () => void) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }, []);
  return useSyncExternalStore(
    subscribe,
    () => currentRoute,
    () => SERVER_SNAPSHOT
  );
}
