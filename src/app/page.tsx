"use client";

// ============================================================================
// RMIS — the single-route hash-routed SPA (spec §13 navigation model).
// SessionProvider → router → AppShell(view-specific chrome) → View.
// ============================================================================

import { useEffect, useSyncExternalStore } from "react";
import nextDynamic from "next/dynamic";
import { SessionProvider, useSession } from "@/components/session-provider";
import ConnectionWatch from "@/components/connection-watch";
import { useHashRoute, navigate, ROLE_HOME, homeViewFor, type Role, type ViewParams } from "@/lib/router";
import { isSystemRoleKey, viewsForCapabilities } from "@/lib/capabilities";
import { useMaintenanceFlag } from "@/lib/use-maintenance";
import MaintenanceScreen from "@/components/views/maintenance-screen";
import { AppShell, PublicShell } from "@/components/shell/app-shell";

// ── PERFORMANCE PASS (2026-12-01, user direction) ────────────────────────────
// Every view used to be a STATIC import in this module, so the single route
// shipped ONE client bundle containing all ~23k lines of view code plus the
// heavy deps only some views need (recharts via analytics, shiki via
// audit-panel, mdxeditor via recruitment, the data-grid cluster via the staff
// boards, and the whole jobs board embedded in the landing). Now EVERY view
// is a lazy chunk: the main bundle carries only the session/router/shell
// core, and each view streams in on its first render behind a skeleton.
// Static (not split): the shells (AppShell + header/rail/tab bar — they paint
// every view), MaintenanceScreen (82 lines; the takeover must paint with zero
// extra round-trips) and the boot LoadingShell below.
// After first paint, Page() WARM-loads the five highest-traffic chunks (the
// landing, the sign-in door and the three role homes) during browser idle, so
// a cold refresh of any role's home — and the anonymous entry doors — never
// pay the chunk round-trip; every other view still loads strictly on demand.

/** Skeleton shown while a view chunk streams in — same .skel anatomy as the
 *  boot LoadingShell so the transition reads as one continuous boot. */
function ViewFallback() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center" aria-busy="true">
      <div className="skel h-9 w-44 rounded-full" />
    </div>
  );
}

/** Lazy view chunk with the shared skeleton. The loaders for the five
 *  warm-up surfaces are named functions so Page()'s idle warm-up can prefetch
 *  the exact same chunk next/dynamic resolves (same module promise — no
 *  double fetch). */
function view(loader: () => Promise<{ default: React.ComponentType }>) {
  return nextDynamic(loader, { loading: () => <ViewFallback /> });
}

const loadPublicLanding = () => import("@/components/views/public-landing");
const loadSignInView = () => import("@/components/views/signin-view");
const loadApplicantHome = () => import("@/components/views/applicant-home");
const loadReviewQueue = () => import("@/components/views/review-queue");
const loadCommandCenter = () => import("@/components/views/command-center");

const PublicLanding = view(loadPublicLanding);
const SignInView = view(loadSignInView);
const SignUpView = view(() => import("@/components/views/signup-view"));
const ResetPasswordView = view(() => import("@/components/views/reset-password-view"));
const ContactView = view(() => import("@/components/views/contact-view"));
const ApplicantJobsBoard = view(() => import("@/components/views/jobs/applicant-jobs-board"));
const JobPostingDetail = view(() => import("@/components/views/jobs/job-posting-detail"));
const ApplicantHome = view(loadApplicantHome);
const ApplicantWalkthrough = view(() => import("@/components/views/applicant/walkthrough"));
const ProfileView = view(() => import("@/components/views/profile-view"));
const ReviewQueue = view(loadReviewQueue);
const ReviewWorkspace = view(() => import("@/components/views/review-workspace"));
const AiScreening = view(() => import("@/components/views/ai-screening"));
const Recruitment = view(() => import("@/components/views/recruitment"));
const JobWorkspace = view(() => import("@/components/views/job-workspace"));
const Candidates = view(() => import("@/components/views/candidates"));
const CandidateDetail = view(() => import("@/components/views/candidate-detail"));
const CommandCenter = view(loadCommandCenter);
const Analytics = view(() => import("@/components/views/analytics"));
const Settings = view(() => import("@/components/views/settings"));
const ContactRequestsView = view(() => import("@/components/views/contact-requests"));
const AccountSettings = view(() => import("@/components/views/account-settings"));
const AnnouncementsView = view(() => import("@/components/views/announcements-view"));
const TeamAccess = view(() => import("@/components/views/team"));

let mounted = false;
const mountListeners = new Set<() => void>();
if (typeof window !== "undefined") {
  queueMicrotask(() => {
    mounted = true;
    mountListeners.forEach((l) => l());
  });
}

function useMounted() {
  return useSyncExternalStore(
    (cb) => {
      mountListeners.add(cb);
      return () => mountListeners.delete(cb);
    },
    () => mounted,
    () => false
  );
}

function LoadingShell() {
  return (
    <div className="min-h-screen flex flex-col bg-fog" aria-busy="true" aria-label="Loading">
      <div className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-16">
        {/* .skel shimmer blocks (not bg-fog-on-cloud, which was near-invisible
            against the .dlg-card surface) — same anatomy as the views' own
            skeletons so the boot state predicts the loaded layout. */}
        <div className="dlg-card p-8 space-y-6">
          <div className="skel h-10 w-2/3" />
          <div className="skel h-4 w-1/2" />
          <div className="skel h-32 w-full" />
        </div>
      </div>
    </div>
  );
}

// ── THE VIEW MACHINE (explicit registry, user QA 2026-11-18) ────────────────
// Every route the SPA can render, declared as DATA instead of the former
// nested if/else chains inside Router. This is the navigation state machine
// an agent (or reviewer) can enumerate: keys are hash views (after
// VIEW_ALIASES in lib/router.ts normalizes the legacy slugs), values render
// the view. Guards that stay enforced elsewhere:
//   • an unknown / typo'd hash falls through to the role's home view (or
//     PublicLanding when anonymous) — the silent-fallback behavior is kept;
//   • signed-in users on auth views are bounced by the redirect effect in
//     Router below;
//   • the ?job=<id> numeric sub-state of job-opportunities (board ↔ detail)
//     is rendered by jobsBoardOrDetail() in BOTH shells.
type ViewRenderer = (params: ViewParams) => React.ReactNode;

/** #/job-opportunities?job=<id> renders the COMPLETE posting (JobPostingDetail
 *  — the home quick-view's "Read full description" destination; Quick apply
 *  routes anonymous users to sign-in from there); the bare view renders the
 *  Job Opportunities explorer board. QA 2026-10 / Task 18: the staff Jobs
 *  board and the "Vacant Positions" slug are retired — legacy hashes alias
 *  onto job-opportunities in the router. */
function jobsBoardOrDetail(params: ViewParams): React.ReactNode {
  return /^\d+$/.test(params.job ?? "") ? <JobPostingDetail /> : <ApplicantJobsBoard />;
}

const inPublicShell = (node: React.ReactNode) => <PublicShell>{node}</PublicShell>;

/** Anonymous surface — every entry renders inside PublicShell so it carries
 *  the same sticky header (brand + Positions + orange Sign-in CTA) and
 *  footer as every other public page. The sign-in door (2026-11-26, user
 *  direction) joins the chrome too: the blue-gradient welcome-back canvas
 *  fills the shell's main BETWEEN the sticky public header and the site
 *  footer, so the system header/footer are visible on the sign-in page as
 *  well (the page's own private lockup header was retired — the public
 *  header already carries the official two-emblem lockup). Unknown views →
 *  PublicLanding. */
const PUBLIC_VIEWS: Record<string, ViewRenderer> = {
  signin: () => inPublicShell(<SignInView />),
  signup: () => inPublicShell(<SignUpView />),
  "reset-password": () => inPublicShell(<ResetPasswordView />),
  contact: () => inPublicShell(<ContactView />),
  // 2026-11-23 — PublicShell's main carries no page container (auth's
  // split-screen flexes full-bleed), and the board view owns none of its own
  // (inside AppShell the workspace content column pads it). Standalone, it
  // painted edge-to-edge — flush CAREERS heading, clipped card corners — so
  // the public route wraps the board/detail in the SAME 1600px page grid the
  // landing's embedded board uses. The applicant shell rendering is untouched.
  "job-opportunities": (params) =>
    inPublicShell(
      <div className="mx-auto w-full max-w-[1600px] flex-1 px-4 pb-10 pt-6 sm:px-6 lg:px-8">
        {jobsBoardOrDetail(params)}
      </div>
    ),
};

/** Signed-in surface per role — Router wraps every entry in AppShell. The
 *  fallback rows MUST stay in step with ROLE_HOME (lib/router.ts): each one
 *  renders the very view that role's home hash resolves to. */
const ROLE_VIEWS: Record<Role, Record<string, ViewRenderer>> = {
  APPLICANT: {
    profile: () => <ProfileView />,
    "account-settings": () => <AccountSettings />,
    "job-opportunities": (params) => jobsBoardOrDetail(params),
    // Portal notice board (2026-11-30) — the mobile tab bar's Announcement
    // tab destination (Home · Jobs · Announcement · More); the desktop rail
    // keeps its home-page AnnouncementsPanel.
    announcements: () => <AnnouncementsView />,
  },
  EVALUATOR: {
    "evaluator-review": () => <ReviewWorkspace />,
    "review-queue": () => <ReviewQueue />,
    // AI Screening (2026-11-26 user direction) — the three-panel screening
    // workspace; same data + decision law as the Applications page.
    "ai-screening": () => <AiScreening />,
    "contact-requests": () => <ContactRequestsView />,
    candidates: () => <Candidates />,
    candidate: () => <CandidateDetail />,
    recruitment: () => <Recruitment />,
    job: () => <JobWorkspace />,
    analytics: () => <Analytics />,
    settings: () => <Settings />,
    "account-settings": () => <AccountSettings />,
    announcements: () => <AnnouncementsView />,
  },
  ADMIN: {
    operations: () => <CommandCenter />,
    recruitment: () => <Recruitment />,
    job: () => <JobWorkspace />,
    candidates: () => <Candidates />,
    candidate: () => <CandidateDetail />,
    "review-queue": () => <ReviewQueue />,
    "ai-screening": () => <AiScreening />,
    "evaluator-review": () => <ReviewWorkspace />,
    "contact-requests": () => <ContactRequestsView />,
    analytics: () => <Analytics />,
    // Task 62 — the identity hub (accounts + dynamic roles).
    team: () => <TeamAccess />,
    settings: () => <Settings />,
    "account-settings": () => <AccountSettings />,
    announcements: () => <AnnouncementsView />,
  },
};

const ROLE_FALLBACK_VIEW: Record<Role, React.ReactNode> = {
  APPLICANT: <ApplicantHome />, // ROLE_HOME.APPLICANT = "home"
  EVALUATOR: <ReviewQueue />, // ROLE_HOME.EVALUATOR = "review-queue"
  ADMIN: <CommandCenter />, // ROLE_HOME.ADMIN = "operations"
};

// Task 62 — DYNAMIC roles (admin-created roles with a capability checklist)
// render from a merged staff registry: every staff view the system ships,
// gated VIEW-BY-VIEW against the session's capability checklist (a view not
// unlocked by any capability is not rendered — the redirect below lands on
// the role's first unlocked view instead). System tiers keep their exact
// registries; unknown hashes fall through to the same silent-fallback.
const DYNAMIC_VIEWS: Record<string, ViewRenderer> = {
  ...ROLE_VIEWS.EVALUATOR,
  ...ROLE_VIEWS.ADMIN,
  team: () => <TeamAccess />,
};

function Router() {
  // `refresh` was only needed by the retired Staff access door on the
  // maintenance takeover (2026-11-26): the takeover signs nobody in anymore —
  // staff use the employee door, so the session bootstraps through the
  // provider's own adopt loop.
  const { user, loading } = useSession();
  const route = useHashRoute();
  const mountedFlag = useMounted();
  const maintenance = useMaintenanceFlag();
  const { view } = route;

  // Redirect signed-in users away from auth views.
  useEffect(() => {
    if (!loading && user && (view === "signin" || view === "signup")) {
      navigate(ROLE_HOME[user.role]);
    }
  }, [loading, user, view]);

  // Task 62 — dynamic roles bounce off views their capability checklist does
  // not unlock (typed hashes, stale bookmarks, hand-edited URLs): land on the
  // role's first unlocked view. Account Settings is every role's own surface
  // and never bounces.
  useEffect(() => {
    if (loading || !user || isSystemRoleKey(user.role)) return;
    const allowed = viewsForCapabilities(user.capabilities ?? []);
    if (!allowed.includes(view) && view !== "account-settings") {
      navigate(homeViewFor(user));
    }
  }, [loading, user, view]);

  // Task 63 (user direction) — the Task 15 PDS completion gate (Home/Jobs
  // bouncing back to the profile builder until "Mark Profile as Complete")
  // is RETIRED: navigation is free again. The protection that still matters
  // lives at the real choke point — the apply flow (apply-dialogs client
  // check + POST /api/jobs/apply server gate) refuses applications from
  // incomplete profiles, so an incomplete applicant can browse everywhere
  // but cannot apply.

  if (!mountedFlag || loading) return <LoadingShell />;

  // ── Maintenance takeover (2026-11-25; door model 2026-11-26) ─────────────
  // While the admin's gate is closed, every surface on the PUBLIC applicant
  // door (recruitment.bakalmirdc.site — the frontpage, the sign-in door,
  // every staff view) collapses to the maintenance screen for anyone who is
  // not an ADMIN. Users are stuck here (the takeover has no navigation); the
  // server enforces the same rule behind every API (lib/maintenance.ts) and
  // at the login door (auth/login step 6.5), so this render gate is the
  // presentation of the law, not the law itself. Locked-out tabs self-recover:
  // the flag store polls the public status endpoint and flips this branch off
  // the moment the admin reopens.
  //
  // The EMPLOYEE door (10.10.120.102:3000 — the status read classifies it via
  // isEmployeeDoor) is exempt: administrators and evaluators keep working from
  // the intranet and can always sign in there to reach the switch that reopens
  // the public doors — there is deliberately no staff affordance on the
  // takeover itself (its footer is the standard site footer).
  if (maintenance.enabled && !maintenance.employeeDoor && user?.role !== "ADMIN") {
    return <MaintenanceScreen message={maintenance.message} />;
  }

  // ── Anonymous ────────────────────────────────────────────────────────────
  if (!user) {
    const renderPublic = PUBLIC_VIEWS[view];
    return renderPublic ? renderPublic(route.params) : <PublicLanding />;
  }

  // ── Role-based views (spec §13 — registry lookup; the former if/else
  // chains lived here, including the Task 10 lesson that a second bare `if`
  // with a trailing `else` can clobber earlier assignments — a data table
  // makes that class of bug impossible). Task 63: the completion gate is
  // retired — free navigation; the profile view renders on its own route.
  // Task 62: dynamic roles read the merged DYNAMIC_VIEWS registry with the
  // capability gate applied above; system tiers keep their exact registries.
  const role = user.role;
  const registry: Record<string, ViewRenderer> = isSystemRoleKey(role)
    ? ROLE_VIEWS[role as Role]
    : DYNAMIC_VIEWS;
  // Explicit `| undefined` — the declared Record type hides it, but a hash
  // outside the registry (empty "#/", typo, stale bookmark) really does miss;
  // the fallback below is the silent-fallback contract, not dead code.
  // The lookup really can miss (empty hash, typos, stale bookmarks) — the
  // declared Record type hides it, so the assertion keeps the fallback below
  // type-honest (and the shellView ternary free of TS2774).
  const renderRoleView = registry[view] as ViewRenderer | undefined;
  const content: React.ReactNode = renderRoleView
    ? renderRoleView(route.params)
    : isSystemRoleKey(role)
      ? ROLE_FALLBACK_VIEW[role as Role]
      : (DYNAMIC_VIEWS[homeViewFor(user)]?.(route.params) ?? <AccountSettings />);

  // Shell labels follow the CONTENT (2026-11-25): the silent-fallback above
  // renders the role's home view when the hash is empty or unknown, but the
  // shell used to receive the raw hash view — an evaluator landing on "/"
  // got the Applications content under a "My Application" breadcrumb with
  // nothing inked on the rail. The shell now gets the view that actually
  // rendered: breadcrumb, rail ink and content always agree.
  const shellView = renderRoleView
    ? view
    : isSystemRoleKey(role)
      ? ROLE_HOME[role as Role]
      : homeViewFor(user);

  return (
    <>
      <AppShell view={shellView} params={route.params}>
        {content}
      </AppShell>
      {/* Task 41 — the applicant walkthrough mounts OUTSIDE the shell so it
          survives the hash-view swaps its own route steps trigger (profile →
          job board → home). Applicant-only; the replay affordance in the
          Application Process modal restarts it via its start event. */}
      {role === "APPLICANT" && <ApplicantWalkthrough />}
    </>
  );
}

export default function Page() {
  // Idle warm-up (2026-12-01 performance pass): after first paint, prefetch
  // the five highest-traffic chunks so the common cold paths (anonymous
  // landing, sign-in door, any role's home refresh) resolve their chunk
  // before the user can navigate — strictly later than first paint, capped at
  // 3.5 s so the browser is never starved of idle time to do it.
  useEffect(() => {
    const warm = () => {
      void loadPublicLanding();
      void loadSignInView();
      void loadApplicantHome();
      void loadReviewQueue();
      void loadCommandCenter();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const handle = w.requestIdleCallback(warm, { timeout: 3500 });
      return () => w.cancelIdleCallback?.(handle);
    }
    const t = window.setTimeout(warm, 1200);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <SessionProvider>
      {/* QA 2026-11 — backend/tunnel watch mounted ABOVE the router so every
          view (public + signed-in) self-heals a dead preview session. */}
      <ConnectionWatch />
      <Router />
    </SessionProvider>
  );
}
