"use client";

// ============================================================================
// RMIS — Desktop left navigation rail (spec §13 view registry, §7.10 nav
// config). INSTITUTIONAL NAVY RAIL (MERMS event-system chrome): deep navy
// surface (#082d50) with a navy-border hairline, white/62% ink, blue
// gradient active pill, official brand mark floating straight on the navy
// (QA 2026-11: the old white plate chip is gone — both emblem PNGs ship
// with transparent backgrounds). LABELED w-64 by
// default; the collapse toggle sits in the brand row next to the system title
// (persisted in localStorage "rmis.rail-expanded"). When
// collapsed to the w-16 icon-only rail there is NO expand button — clicking
// anywhere on the rail (brand plate or empty chrome) expands it instead.
// Bottom: applicants get the "How hiring works" info circle, then the user
// dropdown with sign out.
// 2026-11-25 (user): the review queue page is RENAMED "Applications" — every
// rail entry for the review-queue view carries the new name (the view id
// stays review-queue so deep links and PARENT_VIEW survive untouched).
// 2026-11-30 (user directive — "include the wave that we have on the bg
// into the sidebar, just like this example", upload/pasted_image_1796068906534.png):
// the rail wears the workspace's WAVES — the WavesBackdrop's two-curve
// sweep re-proportioned for the tall navy surface (white at low opacity so
// the curves read as lighter-navy bands, exactly like the reference). The
// SVG is a z-index -1 layer: the sticky rail is its own stacking context,
// so the wash paints above the aside's own navy background but BELOW every
// control, and pointer-events-none keeps the click-to-expand chrome live.
// ============================================================================

import { useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import {
  Briefcase,
  ChartColumn,
  Gauge,
  House,
  Inbox,
  LogOut,
  PanelLeftClose,
  ScanSearch,
  Settings2,
  Sparkles,
  UserRound,
  UserCog,
  UsersRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { RMIS_WORDMARK } from "@/components/auth-enterprise";
import { RailJourneyInfo } from "@/components/shell/rail-journey-info";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipProvider } from "@/components/motion/tooltip";
import { useSession } from "@/components/session-provider";
import { nameInitials } from "@/components/ui/shell";
import { AvatarImage } from "@/components/ui/avatar-image";
import { isSystemRoleKey } from "@/lib/capabilities";
import { navigate, ROLE_HOME, homeViewFor } from "@/lib/router";
import type { Role, SessionUser } from "@/lib/router";

// ── Navigation config (per role) ────────────────────────────────────────────

export type NavItem = { view: string; label: string; icon: LucideIcon };
export type NavGroup = { group: string; items: NavItem[] };

export const NAV_CONFIG: Record<Role, NavGroup[]> = {
  ADMIN: [
    {
      group: "Operations",
      items: [{ view: "operations", label: "Dashboard", icon: Gauge }],
    },
    {
      group: "Recruitment",
      items: [
        { view: "recruitment", label: "Jobs", icon: Briefcase },
        // QA 2026-02: renamed from "Candidates" — this screen lists ALL
        // registered system users, not just applied candidates.
        { view: "candidates", label: "Users", icon: UsersRound },
        { view: "review-queue", label: "Applications", icon: ScanSearch },
        // Screening (2026-11-26 user direction; renamed from "AI Screening"
        // per the same-day QA): the three-panel screening workspace —
        // candidate list · dossier · analysis rail. Same functionality as
        // the Applications page, different visual interface.
        { view: "ai-screening", label: "Screening", icon: Sparkles },
      ],
    },
    {
      group: "Insights",
      items: [{ view: "analytics", label: "Analytics", icon: ChartColumn }],
    },
    {
      group: "Administration",
      // Task 62 — Team & Access (accounts + the dynamic-role registry) is the
      // admin's identity hub; Settings keeps system configuration.
      items: [
        { view: "team", label: "Team & Access", icon: UserCog },
        { view: "settings", label: "Settings", icon: Settings2 },
      ],
    },
  ],
  EVALUATOR: [
    {
      group: "My Work",
      items: [
        { view: "review-queue", label: "Applications", icon: ScanSearch },
        // Screening (2026-11-26 rename): the evaluator's three-panel
        // screening workspace (list · dossier · decision rail).
        { view: "ai-screening", label: "Screening", icon: Sparkles },
        // Task 27 (user direction): Contact Requests hangs on the evaluator
        // sidebar — inquiries from the public Contact page open in a modal
        // with the reply composer and the Resolve/Re-open control inside.
        { view: "contact-requests", label: "Contact Requests", icon: Inbox },
      ],
    },
    {
      group: "Browse",
      items: [
        { view: "candidates", label: "Candidates", icon: UsersRound },
        { view: "recruitment", label: "Jobs", icon: Briefcase },
      ],
    },
    {
      group: "Insights",
      // QA 2026-02: evaluators see recruitment-related analytics only.
      items: [{ view: "analytics", label: "Analytics", icon: ChartColumn }],
    },
    // Task 26 (user direction) — Settings is off the evaluator rail: it is an
    // ADMIN surface (the Configuration group carried Email Notices + Contact
    // Requests). Evaluators reach everything they own from the groups above.
  ],
  APPLICANT: [
    { group: "Portal", items: [{ view: "home", label: "Home", icon: House }] },
    { group: "Account", items: [{ view: "profile", label: "Profile", icon: UserRound }] },
  ],
};

/** Detail views highlight their parent rail section. (Exported for the
 *  mobile Expandable Tabs bar, which inks the same parent tab.) */
export const PARENT_VIEW: Record<string, string> = {
  job: "recruitment",
  candidate: "candidates",
  "evaluator-review": "review-queue",
};

/** THE nav source for a session (Task 62) — system tiers read the fixed
 *  NAV_CONFIG; a dynamic role assembles its groups from its capability
 *  checklist, in the same group grammar as the evaluator rail (My Work /
 *  Browse / Insights / Administration). Rail, mobile bar and the view
 *  machine all consume this one function. */
export function navGroupsFor(user: Pick<SessionUser, "role" | "capabilities">): NavGroup[] {
  if (isSystemRoleKey(user.role)) return NAV_CONFIG[user.role as Role];
  const can = (k: string) => (user.capabilities ?? []).includes(k);
  const groups: NavGroup[] = [];
  // Admin-equivalent dynamic roles (audit.view — e.g. the owner's remote
  // 4YE0NM3 account) lead with the Operations/Dashboard group, mirroring the
  // system ADMIN rail; view-only officers never carry audit.view and are
  // untouched. Mirrors CAPABILITY_VIEWS["audit.view"] = ["operations"].
  if (can("audit.view"))
    groups.push({ group: "Operations", items: [{ view: "operations", label: "Dashboard", icon: Gauge }] });
  const myWork: NavItem[] = [];
  if (can("queue.view")) {
    myWork.push({ view: "review-queue", label: "Applications", icon: ScanSearch });
    // Screening rides the same queue.view door as the Applications page
    // (2026-11-26 user direction; renamed from "AI Screening"): same data
    // seam, different interface.
    myWork.push({ view: "ai-screening", label: "Screening", icon: Sparkles });
  }
  if (can("contact.manage"))
    myWork.push({ view: "contact-requests", label: "Contact Requests", icon: Inbox });
  if (myWork.length) groups.push({ group: "My Work", items: myWork });
  const browse: NavItem[] = [];
  if (can("candidates.view"))
    browse.push({ view: "candidates", label: "Candidates", icon: UsersRound });
  if (can("jobs.view")) browse.push({ view: "recruitment", label: "Jobs", icon: Briefcase });
  if (browse.length) groups.push({ group: "Browse", items: browse });
  if (can("analytics.view"))
    groups.push({ group: "Insights", items: [{ view: "analytics", label: "Analytics", icon: ChartColumn }] });
  const administration: NavItem[] = [];
  if (can("users.manage") || can("roles.manage"))
    administration.push({ view: "team", label: "Team & Access", icon: UserCog });
  if (can("settings.manage"))
    administration.push({ view: "settings", label: "Settings", icon: Settings2 });
  if (administration.length) groups.push({ group: "Administration", items: administration });
  return groups;
}

// ── Shared helpers ──────────────────────────────────────────────────────────

export async function performSignOut() {
  // Await the server logout BEFORE navigating/reloading (QA: "sometimes I
  // have to sign out twice"): the old fire-and-forget fired the reload while
  // the POST was still in flight, and the unload aborted the request — the
  // session cookie survived, so the reload booted the user back in. The
  // request also rides keepalive so it survives a fast unload regardless,
  // and a 4s guard keeps an unreachable server from trapping the user on a
  // signed-in screen (client state is dropped by the reload either way).
  try {
    await Promise.race([
      fetch("/api/auth/logout", { method: "POST", credentials: "include", keepalive: true }),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
  } catch {
    /* network failure — still sign out locally */
  }
  navigate("signin");
  window.location.reload();
}

export function initialsOf(user: SessionUser): string {
  // Delegates to the shared shell primitive on the composed display name;
  // keeps the username/email two-char fallback for accounts that have no
  // personal name on file.
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  if (name) return nameInitials(name);
  return (user.username?.slice(0, 2) || user.email?.slice(0, 2) || "?").toUpperCase();
}

export function displayNameOf(user: SessionUser): string {
  return (
    [user.firstName, user.lastName].filter(Boolean).join(" ") ||
    user.username ||
    user.email ||
    "Account"
  );
}

// ── NavRail ─────────────────────────────────────────────────────────────────

export function NavRail({ view }: { view: string }) {
  const { user } = useSession();
  // Enterprise default: labeled rail. localStorage "0" opts out.
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    try {
      setExpanded(window.localStorage.getItem("rmis.rail-expanded") !== "0");
    } catch {
      /* storage unavailable */
    }
  }, []);

  const toggleExpanded = () => {
    setExpanded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("rmis.rail-expanded", next ? "1" : "0");
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  };

  // Collapsed rail: clicking anywhere on the rail chrome expands it. Clicks
  // that land on a real control (nav icon buttons, account menu) keep their
  // own behavior — only "empty" chrome expands the rail. The brand plate
  // button handles its own collapsed-state expand below.
  const handleRailClick = (e: ReactMouseEvent<HTMLElement>) => {
    if (expanded) return;
    if ((e.target as HTMLElement).closest("button, a, [role='button']")) return;
    toggleExpanded();
  };

  if (!user) return null;
  const groups = navGroupsFor(user);
  const activeKey = PARENT_VIEW[view] ?? view;

  return (
    <TooltipProvider delay={0}>
      <aside
        onClick={handleRailClick}
        data-rail="nav"
        className={`sticky top-0 hidden h-dvh shrink-0 flex-col bg-navy border-r border-navy-border transition-[width] duration-200 lg:flex ${
          expanded ? "w-64" : "w-16 cursor-pointer"
        }`}
      >
        {/* THE RAIL WAVES (2026-11-30 user directive) — the workspace
            WavesBackdrop's two soft opposing curves, re-drawn on a tall
            256×900 viewBox (preserveAspectRatio="none" stretches them to any
            rail height, expanded w-64 or collapsed w-16) and re-inked as
            white washes at rail opacity so they read as lighter-navy bands
            sweeping the surface, exactly like the reference screenshot.
            z-index -1 + the sticky rail's own stacking context: the artwork
            paints above the aside's navy background and BELOW every control
            (brand row, nav items, journey disc, account menu); aria-hidden +
            pointer-events-none keep the keyboard/click-to-expand chrome
            untouched. */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
          style={{ zIndex: -1 }}
          viewBox="0 0 256 900"
          preserveAspectRatio="none"
        >
          <path
            d="M256 268 C 196 360 108 330 0 452 L 0 900 L 256 900 Z"
            fill="#FFFFFF"
            opacity="0.05"
          />
          <path
            d="M256 560 C 190 650 100 620 0 728 L 0 900 L 256 900 Z"
            fill="#FFFFFF"
            opacity="0.06"
          />
        </svg>
        {/* Keyboard path for the click-to-expand rail — there is intentionally
            no VISIBLE expand button when collapsed. */}
        {!expanded && (
          <button type="button" onClick={toggleExpanded} className="sr-only">
            Expand navigation
          </button>
        )}
        {/* Brand → role home when expanded; when collapsed the brand plate is
            the rail's most prominent affordance, so it expands the rail. */}
        <div className={`flex min-h-16 shrink-0 items-center gap-1 py-2 ${expanded ? "px-3" : "justify-center"}`}>
          <button
            onClick={() => (expanded ? navigate(homeViewFor(user)) : toggleExpanded())}
            className={`flex min-h-[44px] items-center gap-3 ${expanded ? "min-w-0 flex-1" : ""}`}
            aria-label={expanded ? "Go to my workspace" : "Expand navigation"}
          >
            {/* Expanded: the OFFICIAL two-logo header lockup (DOST
                quatrefoil + MIRDC gear-crest seal, one transparent strip)
                at the PUBLIC header's exact emblem size (h-10/sm) — the
                rail's old 28px strip rendered each emblem ~27px wide and
                the quarter-circle quatrefoil + gear crest collapsed into
                unreadable mush (user QA). Collapsed: the single unified
                mark at 24px — the smallest size where the quatrefoil's
                detail still reads as a badge instead of noise. Both states
                keep the brand row at min-h-16, so collapse/expand never
                shifts the layout. NO background plate (QA 2026-11): the
                transparent emblem strip sits directly on the navy rail. */}
            <span
              className={`flex shrink-0 items-center justify-center ${
                expanded ? "h-12 px-1.5" : "h-10"
              }`}
            >
              {expanded ? (
                <img
                  src="/MIRDC-header-logo.png"
                  alt="DOST-MIRDC emblems"
                  className="h-10 w-auto"
                />
              ) : (
                <BrandLogo logoSize={24} tone="light" />
              )}
            </span>
            {expanded && (
              /* Compact wordmark only (user QA 2026-11): the desktop rail
                 brand reads "RMIS" beside the two-emblem plate — the complete
                 system title lives in the headers and the footer, not here. */
              <span className="min-w-0 text-left text-[17px] font-bold leading-[1.2] tracking-[0.08em] text-white">
                {RMIS_WORDMARK}
              </span>
            )}
          </button>
          {/* Collapse toggle lives next to the brand title (moved from the
              bottom bar) so the expanded rail closes from where it opens. */}
          {expanded && (
            <button
              onClick={toggleExpanded}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/[0.62] transition-colors hover:bg-white/[0.06] hover:text-white"
              aria-label="Collapse navigation"
              title="Collapse navigation"
            >
              <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Sections */}
        <nav className="flex-1 space-y-6 overflow-y-auto scroll-thin px-2.5 py-4" aria-label="Workspace" data-rail-nav="groups">
          {groups.map((g) => (
            <div key={g.group}>
              {expanded ? (
                <p className="mb-2 px-3 text-[11px] font-medium uppercase tracking-wider text-white/40">{g.group}</p>
              ) : (
                <div className="mx-auto mb-2 h-px w-6 bg-white/15" aria-hidden="true" />
              )}
              <ul className="space-y-1">
                {g.items.map((item) => {
                  const active = item.view === activeKey;
                  const button = (
                    <button
                      onClick={() => navigate(item.view)}
                      aria-current={active ? "page" : undefined}
                      data-nav-item={item.view}
                      className={`group relative flex min-h-[44px] w-full items-center gap-3 rounded-[10px] text-[14px] font-medium transition-all duration-150 ${
                        expanded ? "px-3.5" : "justify-center px-0"
                      } ${
                        active
                          ? "bg-[linear-gradient(90deg,#1e73d8,#0f58a8)] text-white shadow-[0_8px_18px_-10px_rgba(30,115,216,0.9)]"
                          : "text-white/[0.62] hover:bg-white/[0.06] hover:text-white"
                      }`}
                    >
                      {/* Brand-blue active indicator — the GRAPHIC role keeps
                          the bright #1591dc (F1): an indicator is never read
                          as text, so it stays on brand-500. */}
                      <span
                        aria-hidden="true"
                        className={`absolute -left-2.5 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full transition-opacity duration-200 ${
                          active ? "opacity-100" : "opacity-0"
                        }`}
                        style={{ background: "var(--brand-500)" }}
                      />
                      <item.icon
                        className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                          active
                            ? "text-white"
                            : "text-white/[0.62] group-hover:text-white"
                        }`}
                        aria-hidden="true"
                      />
                      {expanded && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                  return (
                    <li key={item.view}>
                      {expanded ? (
                        button
                      ) : (
                        <Tooltip content={item.label} side="right" arrow asLabel>
                          {button}
                        </Tooltip>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom: user dropdown (the collapse toggle lives in the brand row).
            APPLICANT rail: the circular (!) hiring-journey affordance sits
            directly above the bottom divider — i.e. ABOVE the spacer line,
            with the active-user profile card still pinned under it. */}
        {user.role === "APPLICANT" && (
          <div className="shrink-0 px-2.5 pb-1.5">
            {/* Navy adaptation WITHOUT touching rail-journey-info: a faint
                white well behind the journey disc (expanded rail only) plus
                navy-safe hover overrides for its trigger button (its own
                light --rail-hover-bg hover would flash on the navy). */}
            <div
              className={`rounded-[10px] [&_button:hover]:bg-white/10 [&_button:hover]:text-white ${
                expanded ? "bg-white/5" : ""
              }`}
            >
              <RailJourneyInfo collapsed={!expanded} />
            </div>
          </div>
        )}
        <div className="shrink-0 border-t border-white/10 p-2.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-[10px] text-left text-white transition-colors hover:bg-white/[0.06] ${
                  expanded ? "px-2" : "justify-center px-0"
                }`}
                aria-label="Account menu"
                data-testid="rail-account-menu"
              >
                <span
                  className="relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full text-xs font-medium text-primary-foreground"
                  style={{ background: "var(--primary)" }}
                >
                  {initialsOf(user)}
                  {user.avatarUrl && <AvatarImage src={user.avatarUrl} />}
                </span>
                {expanded && (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-white">
                      {displayNameOf(user)}
                    </span>
                    <span className="block truncate text-xs text-white/[0.62]">
                      {user.roleName ?? user.role}
                    </span>
                  </span>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-64 rounded-2xl">
              <DropdownMenuLabel>
                <span className="block truncate text-sm font-medium text-ink">
                  {displayNameOf(user)}
                </span>
                <span className="block truncate text-xs text-stone">{user.email}</span>
                <span className="dlg-pill mt-1.5 inline-flex bg-fog px-2.5 py-0.5 text-[11px] font-medium text-graphite">
                  {user.roleName ?? user.role}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {/* Task 35 — the dedicated personal Account Settings page
                  (appearance theme, change password, help & support). The
                  mobile bar reaches it from its own Settings tab. */}
              <DropdownMenuItem
                onClick={() => navigate("account-settings")}
                className="cursor-pointer gap-2"
              >
                <UserCog className="h-4 w-4" aria-hidden="true" />
                Account settings
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={performSignOut}
                className="cursor-pointer gap-2 text-[var(--bad)] focus:text-[var(--bad)]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </TooltipProvider>
  );
}

export default NavRail;
