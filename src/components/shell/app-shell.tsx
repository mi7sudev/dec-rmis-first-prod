"use client";

// ============================================================================
// RMIS — Application shells (spec §13): AppShell for signed-in users
// (NavRail + mobile top bar + WorkspaceHeader + main + Footer) and
// PublicShell for the anonymous surfaces (SiteHeader + main + Footer).
// Sticky-footer rule: root is min-h-screen flex flex-col; main is flex-1;
// footer sits at mt-auto.
// Enterprise-minimal pass: the decorative WavesBackdrop SVG is RETIRED —
// every shell rides the flat neutral canvas with hairline chrome. The mobile
// top bar is a solid surface with a hairline bottom border (frost retired).
// Accessibility: a skip-to-content landmark link is the first focusable
// element of both shells; main carries aria-label + the deterministic
// data-view contract so users and automated agents can enumerate the SPA's
// state (data-shell="workspace" | "public", data-view=<view key>).
// Mobile (Task 21): the WorkspaceHeader row (page title + search) renders
// lg+ only; on <lg the top brand bar carries the admin notification bell
// (search itself lives in the bottom ExpandableTabs bar).
// Mobile refresh (Task 34): below lg the workspace main column becomes the
// OFFICIAL BEUI PullToRefresh container (src/components/motion/pull-to-refresh,
// vendored byte-sacred) — the column is height-bounded (100dvh) and the
// container scrolls internally, which is the scroll model the block requires
// (its pull only engages at its own scrollTop 0). Releasing past the
// threshold re-fetches the session AND remounts the active view (fresh data
// fetch on mount), exactly the native pull-to-refresh contract. lg+ keeps
// the classic document-flow layout untouched.
// Fit-to-viewport shell (user QA 2026-11-26): lg+ shared the mobile scroll
// model — shell height-bounded (100dvh), workspace main the scroller — so
// fit-to-screen workspaces could fill the viewport exactly.
// Old-footer behavior RESTORED (user directive 2026-11-28 — "get the old
// footer behavior on that repo and applied it to our footer", the
// mi7sudev/revised-version reference): on lg+ every NON-fit view returns to
// the reference shell's classic document flow — root is min-h-screen, main
// is flex-1 (NOT a scroller), and the footer is the LAST CHILD of the
// content column in natural flow (mt-auto pins it to the screen bottom on
// short pages; long pages push it down naturally and the page scrolls to
// it). The always-pinned shell-row footer is retired. Window scroll returns
// with it, so the router's window.scrollTo top-on-navigate contract works
// again on lg+. Only the FIT-TO-SCREEN views keep the height-bounded shell
// (100dvh + main scroller) they need to fill the viewport exactly — and
// those same views render WITHOUT the footer (Screening: the full-bleed
// three-panel instrument runs to the very bottom edge). Below lg nothing
// changes: the footer still travels inside the pull scroller and the
// floating tab bar overlays it (established user verdict).
// Wide-screen pass (user QA 2026-11-26): the workspace container cap moves
// 1600px → 2000px (with the breadcrumb row + wide footer matching), so
// desktop and wide-desktop screens use the space instead of donating it to
// the margins; below the cap the container is simply fluid (px gutters
// scale per breakpoint).
// Task 34-b — conflict fixes: below lg the Footer travels INSIDE the
// scroller (contentClassName flex column; the keyed view wrapper flex-grows
// so the footer still pins to the bottom on short pages) — it scrolls with
// the page like on desktop instead of sitting pinned under the pull area.
// Mobile nav overlay (user QA 2026-11-18, revised): there is NO clearance
// anywhere — the footer is the last scroller child and its content sits at
// the page's very bottom; the floating ExpandableTabs bar overlays it (user
// verdict: covering the footer is acceptable, a reserved dock read as a
// dead white strip).
// ============================================================================

import { useCallback, useState } from "react";
import { useSession } from "@/components/session-provider";
import { seesOpsBell } from "@/lib/capabilities";
import { RMIS_MOBILE_NAME_LINES } from "@/components/auth-enterprise";
import { MobileTabBar } from "@/components/shell/mobile-tab-bar";
import { NavRail } from "@/components/shell/nav-rail";
import { NotificationCenter } from "@/components/shell/notifications-panel";
import { WorkspaceHeader } from "@/components/shell/workspace-header";
import { Footer } from "@/components/shell/footer";
import { SiteHeader } from "@/components/shell/site-header";
import { PullToRefresh } from "@/components/motion/pull-to-refresh";
import { WavesBackdrop } from "@/components/shell/waves-backdrop";
import { useIsBelowLg } from "@/hooks/use-below-lg";
import { cn } from "@/lib/utils";
import { navigate, homeViewFor } from "@/lib/router";
import type { ViewParams } from "@/lib/router";

/** The shared skip-to-content landmark link — first focusable element in
    both shells; jumps past the rail/header chrome to <main>. */
function SkipToContent() {
  return (
    <a
      href="#rmis-main-content"
      className="focus-ring sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-md focus:border focus:border-border focus:bg-background focus:px-4 focus:text-sm focus:font-medium focus:text-ink"
    >
      Skip to content
    </a>
  );
}

/** Views that FILL the viewport exactly (fit-to-screen workspaces): the
    shell stays height-bounded (100dvh) and main is the scroller so the
    view owns internal scrolling and ends exactly at the bottom edge. Every
    other view rides the classic document flow (min-h-screen root, window
    scroll, footer in natural flow). */
const FIT_VIEWS = new Set(["ai-screening"]);

/** Views that render WITHOUT the shell footer (user QA 2026-11-26: the
    Screening workspace is a full-bleed three-panel instrument — its panels
    run to the very bottom edge, so the footer strip is removed there ONLY). */
const FOOTER_LESS_VIEWS = new Set(["ai-screening"]);

export function AppShell({
  view,
  params,
  children,
}: {
  view: string;
  params: ViewParams;
  children: React.ReactNode;
}) {
  const { user, refresh } = useSession();
  // Official BEUI PullToRefresh runs below lg only (the shell's own mobile
  // boundary — the same breakpoint the top brand bar / bottom tab bar use).
  const belowLg = useIsBelowLg();
  // Bumped after each completed pull so the active view REMOUNTS and re-runs
  // its mount-time data fetches — the native pull-to-refresh contract.
  const [contentEpoch, setContentEpoch] = useState(0);
  const handlePullRefresh = useCallback(async () => {
    await Promise.all([
      refresh(),
      // minimum perceptible hold so the indicator animation reads (the demo
      // block holds its own feed for 900 ms for the same reason)
      new Promise((resolve) => setTimeout(resolve, 600)),
    ]);
    setContentEpoch((epoch) => epoch + 1);
  }, [refresh]);

  // Height-bounded shell where the scroll model demands it: below lg (the
  // PullToRefresh container must be the workspace scroller) and on lg+ for
  // fit-to-screen views (they fill the viewport exactly). Every other lg+
  // view gets the reference shell's classic min-h-screen document flow.
  const bounded = belowLg || FIT_VIEWS.has(view);

  return (
    // Document flow (lg+, non-fit views): min-h-screen flex column, the
    // footer in natural flow after main — mt-auto pins it on short pages,
    // long pages push it down (the restored old-footer contract). Bounded
    // (mobile + fit views): 100dvh with no body scroll, the inner column
    // owns scrolling.
    <div
      data-shell="workspace"
      className={cn(
        "flex flex-col bg-background",
        bounded ? "h-[100dvh] overflow-hidden" : "min-h-screen"
      )}
    >
      <SkipToContent />
      <div className="flex min-h-0 flex-1 items-stretch">
        {/* Desktop left rail (lg+) */}
        <NavRail view={view} />

        {/* Content column — the OLD RMIS institutional canvas is back (user
            directive 2026-11-26): the gradient blue wash (bg-workspace +
            .workspace-canvas) with the ported WavesBackdrop SVG sweeping the
            lower edge. Relative so the waves anchor inside it at z-0 while
            every visible sibling below is positioned and paints over the
            waves (layering contract in waves-backdrop.tsx). */}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-workspace workspace-canvas">
          {/* Waves backdrop — decorative, aria-hidden, pointer-transparent,
              light mode only. First child = first in paint order.
              Mobile canvas law (user directive 2026-11-30 — the job
              opportunities board matches the frontpage's phone view): the
              lower-edge waves retire from phones exactly like the public
              landing — sm+ keeps the sweep, below sm the pages that opt in
              float their own arcs over the plain gradient. The static
              wrapper preserves the backdrop's positioning context (the
              relative content column). */}
          <div className="hidden sm:block">
            <WavesBackdrop />
          </div>
          {/* Mobile top bar — THE PUBLIC FLOATING HEADER, ONE LAW EVERYWHERE
              (user directive 2026-11-30 — "on mobile view the header that we
              have on the frontpage and login page can you apply that to the
              rest of the pages of applicant side on mobile view"): the
              signed-in shell's phone bar now wears the EXACT site-header
              treatment — white surface, rounded bottom corners + soft drop
              shadow, no hairline below sm, the same 76px phone height, the
              same h-9 emblem plate and the same 12.5px semibold two-line
              name (site-header.tsx nav is the reference; keep the two in
              lockstep). sm→lg keeps the classic flat strip (h-16, hairline)
              — the public bar's own sm+ look. Navigation itself lives in the
              bottom ExpandableTabs bar (MobileTabBar); this row keeps the
              brand-as-home affordance. */}
          <div
            data-header="workspace-mobile"
            className="sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-hairline bg-background px-4 text-inst-ink sm:px-6 lg:hidden max-sm:h-[76px] max-sm:rounded-b-[26px] max-sm:border-b-0 max-sm:px-5 max-sm:shadow-[0_14px_34px_rgba(28,48,91,0.10)]"
          >
            <button
              onClick={() => {
                if (user) navigate(homeViewFor(user));
              }}
              className="flex min-h-[44px] items-center gap-2 sm:gap-3"
              aria-label="Go to my workspace"
            >
              {/* Task 13 — the OFFICIAL two-logo header lockup (DOST
                  quatrefoil + MIRDC gear-crest seal, one transparent strip —
                  same art the public header floats on its capsule), replacing
                  the single unified mark so mobile carries the complete
                  agency composition. The complete system title is the brand
                  text (QA: the "RMIS" wordmark line above it was redundant —
                  the title carries the acronym). */}
              {/* Mobile unification: the plate sized EXACTLY like the public
                  header's (h-9 on phones, h-10 from sm). */}
              <img
                src="/MIRDC-header-logo.png"
                alt="DOST-MIRDC emblems"
                className="h-9 w-auto shrink-0 sm:h-10"
              />
              {/* Same official two-line mobile lockup as the public header
                  (RMIS_MOBILE_NAME_LINES) — now also the public bar's exact
                  type treatment (12.5px semibold, its mobile ink). */}
              <span className="min-w-0 text-left text-[12.5px] font-semibold leading-[1.25] tracking-[0.01em] text-[#17244B] dark:text-[#E6ECF6]">
                {RMIS_MOBILE_NAME_LINES[0]}
                <br />
                {RMIS_MOBILE_NAME_LINES[1]}
              </span>
            </button>
            {/* Ops bell lives here below lg (Task 21): the workspace header
                row that used to host it is desktop-only now. Who sees it:
                seesOpsBell — the ADMIN tier by legacy behavior, plus dynamic
                roles that can read the stats feed (2026-11-25 remote-monitor
                pass: the monitoring role keeps the bell while remote). */}
            <div className="ml-auto flex items-center [&_button]:text-inst-ink">
              {seesOpsBell(user) && <NotificationCenter />}
            </div>
          </div>

          {belowLg ? (
            /* Mobile — the OFFICIAL BEUI PullToRefresh container IS the
                workspace scroller: main bounds the column remainder, the
                block scrolls internally and its pull engages at scrollTop 0
                (its own contract). Refresh = session re-fetch + view remount
                (fresh mount-time data fetch), then the indicator settles.
                The keyed view wrapper flex-grows inside the block's content
                column so the Footer (rendered right after it, inside the
                scroller) sits pinned at the bottom on short pages and is
                pushed down naturally on long ones — footer and content move
                as ONE page under the pull (Task 34-b). */
            <main
              id="rmis-main-content"
              data-view={view}
              aria-label="Workspace content"
              className="relative mx-auto flex min-h-0 w-full max-w-[2000px] flex-1 flex-col"
            >
              <PullToRefresh
                ariaLabel="Workspace content"
                className="flex-1"
                contentClassName="flex flex-col"
                onRefresh={handlePullRefresh}
              >
                {/* Keyed by view AND the refresh epoch so each navigation
                    replays the mount transition and each completed pull
                    replays it again over fresh data. */}
                <div
                  key={`${view}:${contentEpoch}`}
                  className="flex-1 animate-in fade-in duration-200 px-4 py-6 sm:px-6 sm:py-8"
                >
                  {children}
                </div>
                {/* Mobile footer — INSIDE the scroller (the floating
                    ExpandableTabs bar overlays it — established user
                    verdict): the page's very last element (mt-auto pins it
                    on short pages), riding the pull translation with the
                    content. Hidden on the Screening view. */}
                {view !== "ai-screening" && <Footer wide />}
              </PullToRefresh>
            </main>
          ) : FIT_VIEWS.has(view) ? (
            /* Desktop fit-to-screen view (Screening): the height-bounded
                shell stays — main IS the workspace scroller, the compact
                WorkspaceHeader breadcrumb row and the keyed view wrapper
                travel INSIDE it, and the view declares min-h-full + an
                internal flex-1 panel grid so the three panes end EXACTLY at
                the shell's bottom edge with no page scrollbar and no dead
                space under the fold. No footer (full-bleed instrument). */
            <main
              id="rmis-main-content"
              data-view={view}
              aria-label="Workspace content"
              className="relative mx-auto flex min-h-0 w-full max-w-[2000px] flex-1 flex-col overflow-y-auto scroll-thin px-4 pb-3 pt-3 sm:px-6 sm:pb-4 sm:pt-4 lg:px-8"
            >
              {/* Compact breadcrumb row — INSIDE the scroller so long pages
                  scroll it away exactly like the old document flow. */}
              <WorkspaceHeader view={view} params={params} />

              {/* Keyed by view AND the refresh epoch so each navigation
                  replays the subtle mount transition (tw-animate-css) — one
                  place for every workspace view. flex column + min-h-0 so
                  the fit-to-screen child stretches to the bottom edge. */}
              <div
                key={`${view}:${contentEpoch}`}
                className="flex min-h-0 flex-1 flex-col animate-in fade-in duration-200"
              >
                {children}
              </div>
            </main>
          ) : (
            /* Desktop classic document flow (the restored old-footer shell):
                main is flex-1 and NOT a scroller — the page grows naturally,
                the window scrolls, and the footer below is the content
                column's last child (mt-auto pins it to the screen bottom on
                short pages; long pages push it down naturally). The compact
                WorkspaceHeader breadcrumb row travels inside main's padded
                container and scrolls away with the page, like every other
                content. */
            <main
              id="rmis-main-content"
              data-view={view}
              aria-label="Workspace content"
              className="relative mx-auto w-full max-w-[2000px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
            >
              {/* Compact breadcrumb row — inside main's padded container
                  (main owns the gutters); scrolls away with the page. */}
              <WorkspaceHeader view={view} params={params} />

              {/* Keyed by view AND the refresh epoch so each navigation
                  replays the subtle mount transition (tw-animate-css) — one
                  place for every workspace view. Natural growth: the wrapper
                  is plain (no flex clamping) so long views push the footer
                  down like the reference shell. */}
              <div key={`${view}:${contentEpoch}`} className="animate-in fade-in duration-200">
                {children}
              </div>
            </main>
          )}

          {/* Footer — the OLD reference-shell behavior on lg+: a normal
              document-flow child of the content column rendered after main
              (mt-auto pins it to the screen bottom on short pages, long
              pages push it down naturally and the window scrolls to it).
              Hidden on the footer-less fit views (Screening). Below lg the
              footer travels inside the pull scroller instead, where the
              floating bottom nav simply overlays its bottom strip. */}
          {!belowLg && !FOOTER_LESS_VIEWS.has(view) && <Footer wide />}
        </div>
      </div>

      {/* Mobile navigation — official BEUI Expandable Tabs block (drawer
          removed): floating bottom bar whose panels navigate per section. */}
      <MobileTabBar view={view} />
    </div>
  );
}

export function PublicShell({ children }: { children: React.ReactNode }) {
  // User directive 2026-11-26 — the OLD RMIS gradient blue canvas returns to
  // the public surfaces too: the bg-workspace wash + .workspace-canvas
  // gradient with the WavesBackdrop SVG sweeping the full width behind the
  // positioned siblings (sticky header, relative main, relative footer —
  // the same layering contract as AppShell's content column). Dark mode:
  // the waves hide themselves (dark:hidden) and the canvas follows the night
  // --workspace token.
  return (
    <div data-shell="public" className="relative flex min-h-screen flex-col bg-workspace workspace-canvas">
      <WavesBackdrop />
      <SkipToContent />
      <SiteHeader />
      {/* relative so the page content paints over the waves (layering
          contract in waves-backdrop.tsx). flex-col so full-bleed children
          (auth split-screen) can flex-1 to the viewport between the sticky
          header and the sticky footer. */}
      <main id="rmis-main-content" className="relative flex w-full flex-1 flex-col">
        {children}
      </main>
      {/* wide = the 2000px footer grid, matching the workspace shell's
          wide-screen container (QA 2026-11-26). mt-auto (inside Footer)
          pins it to the bottom on short pages — the same old-footer
          contract as the workspace shell. */}
      <Footer wide />
    </div>
  );
}

export default AppShell;
