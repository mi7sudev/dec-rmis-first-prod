"use client";

// Compact breadcrumb row (user QA 2026-11-26 — "decrease the main header"):
// the row renders INSIDE the workspace main's padded container, so it
// carries NO width cap / gutters of its own — main owns those.
// ============================================================================
// RMIS — Workspace header for the signed-in shell: breadcrumb
// (workspace › current view) + admin notification center.
// Desktop only (lg+): on mobile the row is removed (per request) — views
// carry their own headers there and the admin bell moved to the mobile top
// bar. The row stays MOUNTED below lg as a CSS-only hide.
// Breadcrumb engine swap (user directive 2026-11-28): the row now runs on
// the OFFICIAL beUI "Animated Breadcrumb" block (src/components/motion/
// breadcrumb.tsx — vendored byte-sacred from beui.dev/r/breadcrumb). Same
// workspace › current-view trail, now with soft path transitions: the
// current-view item keys by view, so every navigation slides/fades the old
// page chip out and the new one in (Framer Motion, reduced-motion aware);
// hover pill states on the ancestor link; "Workspace" navigates to the
// session's role home (hash href preserved for middle-click/new-tab).
// Search retirement (user direction 2026-11-24): the global header search
// trigger, its ⌘K CommandMenu palette and the mobile "Find" entries are
// REMOVED — every working surface carries its own scoped search now (the
// review queue, jobs, users, audit), which made a global palette redundant.
// The command-menu.tsx and ui/command.tsx codebases are deleted with it.
// ============================================================================

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/motion/breadcrumb";
import { House } from "lucide-react";
import { NotificationCenter } from "@/components/shell/notifications-panel";
import { navGroupsFor } from "@/components/shell/nav-rail";
import { useSession } from "@/components/session-provider";
import { humanize } from "@/lib/client";
import { homeViewFor, navigate, type ViewParams } from "@/lib/router";

// Labels for views that do NOT sit in the rail (detail views, the public
// board). Rail views take their label from the user's role NAV_CONFIG below,
// so the breadcrumb always agrees with the rail (QA 2026-02: ADMIN sees
// "Users" for candidates; the jobs views read "Jobs", never "Positions").
const VIEW_LABELS: Record<string, string> = {
  job: "Job Workspace",
  candidate: "Candidate Profile",
  "evaluator-review": "Review",
  "job-opportunities": "Job Opportunities",
  operations: "Dashboard",
  recruitment: "Jobs",
  candidates: "Candidates",
  "review-queue": "Applications",
  "ai-screening": "Screening",
  analytics: "Analytics",
  team: "Team & Access",
  settings: "Settings",
  home: "My Application",
  profile: "My Profile",
  "account-settings": "Account Settings",
};

export function WorkspaceHeader({
  view,
  params,
}: {
  view: string;
  params?: ViewParams;
}) {
  const { user } = useSession();

  // Role-aware label: the rail's nav entry wins for views that live in the
  // rail (ADMIN "candidates" → "Users", dynamic roles → their own labels);
  // everything else falls back to VIEW_LABELS, then humanize. Task 18 —
  // the retired "Vacant Positions" slug is gone: the board's breadcrumb
  // reads "Job Opportunities" for every role via VIEW_LABELS above.
  // Task 62 — navGroupsFor covers system tiers AND capability-assembled
  // dynamic roles.
  const railLabel = user
    ? navGroupsFor(user)
        .flatMap((g) => g.items)
        .find((i) => i.view === view)?.label
    : undefined;
  const label = railLabel ?? VIEW_LABELS[view] ?? humanize(view) ?? "Workspace";

  return (
    // Rendered only in the lg+ desktop main: mobile drops this title row;
    // the mobile top bar carries the brand + bell. relative: positions this
    // row above the shell's WavesBackdrop (z-0 positioned layer) — static
    // content would otherwise paint under it.
    <div className="relative flex w-full flex-wrap items-center justify-between gap-3 pb-1 pt-1 lg:flex-nowrap">
      {/* Animated Breadcrumb — mobile shows only the current label (ancestor
          chip + separator stay sm+). The current-view item keys by view so
          route changes replay the block's enter/exit path transition. */}
      <Breadcrumb className="min-w-0">
        <BreadcrumbList maxItems={4}>
          <BreadcrumbItem key="workspace" className="hidden sm:inline-flex">
            <BreadcrumbLink
              href="#/"
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                if (user) navigate(homeViewFor(user));
              }}
            >
              {/* Replica chrome (user directive 2026-11-30): the trail opens
                  with the small home glyph, exactly like the reference. */}
              <span className="inline-flex items-center gap-1.5">
                <House className="h-3.5 w-3.5" aria-hidden />
                Workspace
              </span>
            </BreadcrumbLink>
          </BreadcrumbItem>
          {/* Keyed by view AND params so each route change (including
              param-only refreshes like candidate → candidate) replays the
              soft path transition. */}
          <BreadcrumbItem key={`${view}:${JSON.stringify(params ?? {})}`}>
            <BreadcrumbSeparator className="hidden sm:block" />
            <BreadcrumbPage className="text-sm font-medium text-ink">{label}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {/* Right cluster — admin bell only (search trigger removed 2026-11-24;
          the circular profile avatar was removed earlier: the nav rail's
          bottom account card already carries the avatar + account menu). */}
      <div className="flex items-center gap-2">
        {user?.role === "ADMIN" && <NotificationCenter />}
      </div>
    </div>
  );
}

export default WorkspaceHeader;
