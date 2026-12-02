"use client";

// ============================================================================
// RMIS — Mobile navigation tab bar (2026-11-30 reference-image replica pass).
// A CLASSIC four-tab bottom dock replacing the BEUI Expandable Tabs block:
// the user's reference mock shows a floating white rounded bar with an
// icon-over-label tab per destination, the ACTIVE tab inked brand blue with a
// solid blue underline flush to the bar's bottom edge, and a red unread dot
// on the notice bell.
//
// MOBILE NAV RESHUFFLE (user directive 2026-11-30 — "currently it is Home,
// Jobs, Announcement, More: remove the Profile on the More and put it next
// to the Home in the bottom navs, and remove the notification, put it
// inside the More"): the APPLICANT dock swaps one tab for another —
//   · Profile is PROMOTED out of the More sheet into the bar, directly
//     beside Home (the sheet's row is retired — the tab IS the destination);
//   · the bell tab ("the notification" — the Announcement tab with the red
//     unread dot) leaves the bar and becomes the FIRST row inside the More
//     sheet, red dot and all, so the nudge light and the feed stay wired.
// The applicant bar reads Home · Profile · Jobs · More. STAFF DOCKS ARE
// UNTOUCHED (Home · Jobs · Announcement · More): staff have no Profile view
// (a Profile tab would dead-end on the router's silent fallback) and their
// rail carries no announcements row, so their tab is the only door to the
// feed. Everything is role-aware off the same session source as before.
//
// FOUR TABS, in this exact order (applicant):
//
//   1. Home         → the role's home view (applicant portal home; staff
//                     dashboard/queue; dynamic role's first unlocked view)
//   2. Profile      → the PDS profile builder (applicant only — staff keep
//                     the previous four-tab set)
//   3. Jobs         → applicant: the Job Opportunities board; staff: the
//                     Recruitment admin (job detail views ink Jobs via
//                     PARENT_VIEW)
//   4. More         → the overflow sheet: every rail section that did not
//                     make the bar — for applicants now LED BY THE
//                     ANNOUNCEMENT ROW (red unread dot) — plus the
//                     Account settings / Application Process / dark-light
//                     toggle, the identity card and Sign out.
//
// A view that lives in More inks the More tab (and the applicant's
// announcements view inks More now that the bell lives there), so the bar
// always answers "where am I?" (same law as the old Expandable Tabs dock).
// More is a panel, not a route: tapping it toggles the sheet; navigating
// anywhere closes it; outside taps and Escape close it too.
//
// REPLICA GEOMETRY (the reference image is the law):
//   • The dock is a full-width (max-w-md) white rounded slab — rounded-[26px]
//     corners, hairline border, soft diffuse shadow — floating above the
//     page (the footer still scrolls under it; the established mobile
//     verdict: covering the footer is acceptable, a reserved dock reads as a
//     dead white strip).
//   • Each tab: a 24px icon over a 13px medium label, 4px apart, centered in
//     an equal fourth of the bar (flex-1), 64px tall bar (h-16).
//   • Active tab: icon + label in the reference's vivid azure (#2062E9, the
//     dashboard-mock accent the app already wears on the announcements
//     crest; dark mode lifts to the dark-surface text-role blue #63B4EA) and
//     the icon FILLS solid — the mock's filled active house. The underline
//     is a 48×4px rounded blue bar FLUSH to the bar's bottom edge, centered
//     under the active tab; framer-motion's shared layoutId glides it
//     between tabs on every switch.
//   • Inactive tabs: near-black navy ink (#17244B — the same ink the mobile
//     top bar's wordmark wears) with outline glyphs; hover/focus tints blue.
//   • The red unread dot rides the BELL wherever it lives: on the staff
//     dock it stays pinned to the Announcement tab; on the applicant dock
//     it pins to the Announcement row inside the More sheet — same 8px
//     solid #EF4444 disc with a ring, same feed latch (state-machines.ts
//     #announcement-dot).
// Desktop (lg+) never renders any of this, and the desktop NavRail is
// untouched.
// ============================================================================

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  Briefcase,
  ChevronRight,
  House,
  LogOut,
  Moon,
  SlidersHorizontal,
  Sun,
  UserCog,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { PARENT_VIEW, displayNameOf, initialsOf, navGroupsFor, performSignOut } from "@/components/shell/nav-rail";
import { RailJourneyInfoRow } from "@/components/shell/rail-journey-info";
import { useSession } from "@/components/session-provider";
import { useSilentPoll } from "@/lib/use-silent-poll";
import { AvatarImage } from "@/components/ui/avatar-image";
import { useTheme } from "@/lib/theme";
import { navigate, homeViewFor, type AnnouncementWire } from "@/lib/router";
import { apiFetch } from "@/lib/client";
import { cn } from "@/lib/utils";

/** Active-tab azure (the reference image's ink; the app's dashboard-mock
 *  accent) + the dark-surface text-role blue from globals. Inactive ink is
 *  the mobile top bar's navy. Kept as literals so the Tailwind scanner sees
 *  every class. */
const ACTIVE_INK = "text-[#2062E9] dark:text-[#63B4EA]";
const INACTIVE_INK =
  "text-[#17244B] hover:text-[#2062E9] dark:text-[#DCE7F8] dark:hover:text-[#63B4EA]";
const UNDERLINE = "bg-[#2062E9] dark:bg-[#63B4EA]";

/** Menu row — the official preview's Row pattern (icon · label · chevron),
 *  carried over unchanged from the Expandable Tabs panels. `dot` pins the
 *  red unread disc to the glyph's top-right (the Announcement row's nudge
 *  light since the bell left the applicant dock — same disc the tab wore). */
function MenuRow({
  icon: Icon,
  label,
  onClick,
  danger = false,
  chevron = true,
  dot = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  danger?: boolean;
  chevron?: boolean;
  dot?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted",
        danger ? "text-[var(--bad)]" : "text-foreground"
      )}
    >
      <span className="relative shrink-0">
        <Icon
          className={cn("h-4 w-4", danger ? "text-[var(--bad)]" : "text-muted-foreground")}
          aria-hidden="true"
        />
        {dot && (
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -top-1 size-2.5 rounded-full bg-[#EF4444] ring-2 ring-card"
          />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {!danger && chevron && (
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
    </button>
  );
}

type TabDef = {
  id: "home" | "profile" | "jobs" | "announcements" | "more";
  label: string;
  icon: LucideIcon;
  /** The active icon FILLS solid — the reference's filled active house. */
  fillWhenActive: boolean;
};

/** The APPLICANT dock (2026-11-30 reshuffle — Profile promoted beside Home,
 *  the bell moved into the More sheet). Four tabs, the classic layout. */
const APPLICANT_TABS: TabDef[] = [
  { id: "home", label: "Home", icon: House, fillWhenActive: true },
  { id: "profile", label: "Profile", icon: UserRound, fillWhenActive: true },
  { id: "jobs", label: "Jobs", icon: Briefcase, fillWhenActive: true },
  { id: "more", label: "More", icon: SlidersHorizontal, fillWhenActive: false },
];

/** The STAFF dock — the pre-reshuffle four tabs, VERBATIM: staff have no
 *  Profile view and no announcements row on their rail, so their bar keeps
 *  the bell tab as the feed's only door. */
const STAFF_TABS: TabDef[] = [
  { id: "home", label: "Home", icon: House, fillWhenActive: true },
  { id: "jobs", label: "Jobs", icon: Briefcase, fillWhenActive: true },
  { id: "announcements", label: "Announcement", icon: Bell, fillWhenActive: true },
  { id: "more", label: "More", icon: SlidersHorizontal, fillWhenActive: false },
];

export function MobileTabBar({ view }: { view: string }) {
  const { user } = useSession();
  // Appearance theme — the More panel's one-tap Dark/Light row (Task 35).
  const { theme, toggle } = useTheme();
  // The More sheet: the only panel left in the classic dock (the three nav
  // tabs navigate directly).
  const [moreOpen, setMoreOpen] = useState(false);

  // Outside taps and Escape close the sheet (capture phase, before anything
  // inside the sheet can react — the same contract the ExpandableTabs shell
  // ran).
  const shellRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!shellRef.current?.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  // Red unread dot on the Announcement bell — lit while the portal notice
  // feed carries at least one announcement (the reference mock's red dot,
  // wired to the real feed). A failure keeps the last good state — the dot
  // is a nudge, not a status light.
  //
  // 2026-11-30a registry pass: the hand-rolled setInterval joined the ONE
  // poller (useSilentPoll, machine #43) — same 60 s cadence-law rung, but
  // the tick now pauses with a hidden tab and a foreground return refetches
  // immediately, so a backgrounded portal stops burning a fetch a minute.
  // The mount fetch stays here (the hook's contract: initial fetches belong
  // to the caller); a late response after unmount is a harmless no-op
  // (React 18), matching every other board loader.
  const [hasNotices, setHasNotices] = useState(false);
  const checkNotices = useCallback(async () => {
    try {
      const rows = await apiFetch<AnnouncementWire[]>("/api/announcements");
      setHasNotices(rows.length > 0);
    } catch {
      /* keep the last good state — the dot is a nudge, not a status light */
    }
  }, []);
  useEffect(() => {
    void checkNotices();
  }, [checkNotices]);
  useSilentPoll({ intervalMs: 60_000, load: checkNotices });

  // ── Tab targets per role ─────────────────────────────────────────────────
  // Home is the role's landing view (homeViewFor: portal home / dashboard /
  // queue / first unlocked view). Jobs splits by door: the applicant boards
  // the public Job Opportunities explorer; staff run their Recruitment
  // admin. Both staff system tiers carry recruitment on the rail; a dynamic
  // role without jobs.view simply bounces home (the router's existing
  // capability gate — graceful, unchanged).
  const role = user?.role;
  const homeTarget = user ? homeViewFor(user) : "home";
  const jobsTarget = role === "APPLICANT" ? "job-opportunities" : "recruitment";

  // Staff rail (for the More sheet's overflow rows). Applicants assemble
  // their own fixed set below.
  const staffRailItems =
    role && role !== "APPLICANT"
      ? navGroupsFor({ role, capabilities: user?.capabilities ?? [] }).flatMap((g) => g.items)
      : [];
  const staffOverflow = staffRailItems.filter(
    (i) => i.view !== homeTarget && i.view !== jobsTarget
  );

  // ── "Where am I?" inking ────────────────────────────────────────────────
  // Detail views rest on their parent (desktop-rail parity). A view that
  // lives in More inks More, so the bar always answers where you are — for
  // applicants that now INCLUDES announcements (the bell's new home), while
  // profile inks its own promoted tab.
  const activeKey = PARENT_VIEW[view] ?? view;
  const activeTabId: TabDef["id"] = (() => {
    if (activeKey === homeTarget) return "home";
    if (role === "APPLICANT") {
      if (activeKey === "profile") return "profile";
      if (activeKey === jobsTarget) return "jobs";
      return "more";
    }
    if (activeKey === jobsTarget) return "jobs";
    if (activeKey === "announcements") return "announcements";
    return "more";
  })();

  // Navigation from OUTSIDE the bar (brand tap, job cards) closes the sheet.
  useEffect(() => {
    setMoreOpen(false);
  }, [view]);

  const handleTabPress = useCallback(
    (id: TabDef["id"]) => {
      if (id === "more") {
        setMoreOpen((cur) => !cur);
        return;
      }
      setMoreOpen(false);
      if (id === "home") navigate(homeTarget);
      if (id === "profile") navigate("profile");
      if (id === "jobs") navigate(jobsTarget);
      if (id === "announcements") navigate("announcements");
    },
    [homeTarget, jobsTarget]
  );

  if (!user) return null;

  // ── More sheet content ───────────────────────────────────────────────────
  // APPLICANT (2026-11-30 reshuffle): the bell leads the sheet — Profile
  // left it for the bar, and the Announcement row took the top slot with the
  // red unread dot riding along (same #announcement-dot latch).
  const rolePill = (
    <span className="dlg-pill shrink-0 bg-fog px-2.5 py-0.5 text-[11px] font-medium text-graphite">
      {user.roleName ?? user.role}
    </span>
  );

  const applicantRows: ReactNode = (
    <>
      <MenuRow
        icon={Bell}
        label="Announcement"
        dot={hasNotices}
        onClick={() => navigate("announcements")}
      />
      <MenuRow
        icon={UserCog}
        label="Account settings"
        onClick={() => navigate("account-settings")}
      />
      {/* The application journey modal — the affordance that lived in the old
          Jobs section panel, preserved in the sheet. */}
      <RailJourneyInfoRow />
      <MenuRow
        icon={theme === "dark" ? Sun : Moon}
        label={theme === "dark" ? "Light mode" : "Dark mode"}
        chevron={false}
        onClick={toggle}
      />
    </>
  );

  const moreSheet = (
    <motion.div
      key="more-sheet"
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.98 }}
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
      className="pointer-events-auto w-full max-w-md overflow-hidden rounded-3xl border border-hairline bg-card shadow-e3"
    >
      <div className="flex flex-col gap-0.5 p-2">
        {role === "APPLICANT" ? (
          applicantRows
        ) : (
          staffOverflow.map((item) => (
            <MenuRow
              key={item.view}
              icon={item.icon}
              label={item.label}
              onClick={() => navigate(item.view)}
            />
          ))
        )}
      </div>
      <div className="mx-2 h-px bg-hairline" aria-hidden="true" />
      <div className="p-2">
        <div className="flex items-center gap-3 px-3 py-2.5">
          <span className="relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-primary text-xs font-medium text-primary-foreground">
            {initialsOf(user)}
            {user.avatarUrl && <AvatarImage src={user.avatarUrl} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-foreground">
              {displayNameOf(user)}
            </span>
            <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
          </span>
          <span className="shrink-0">{rolePill}</span>
        </div>
        <MenuRow icon={LogOut} label="Sign out" danger onClick={performSignOut} />
      </div>
    </motion.div>
  );

  return (
    <>
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-center gap-2.5 px-2 pb-[calc(env(safe-area-inset-bottom)+12px)] lg:hidden"
        data-shell="mobile-tab-bar"
      >
        <AnimatePresence>{moreOpen && moreSheet}</AnimatePresence>

        {/* THE DOCK — the reference image's white rounded slab. Four tabs in
            every role; the applicant set swaps Profile for the bell (see
            APPLICANT_TABS / STAFF_TABS above). */}
        <div className="pointer-events-auto w-full max-w-md" ref={shellRef}>
          <nav
            aria-label="Primary"
            className="relative flex h-16 w-full items-stretch rounded-[26px] border border-black/[0.05] bg-background px-0.5 shadow-[0_14px_38px_-10px_rgba(28,48,91,0.25),0_2px_8px_rgba(28,48,91,0.06)] dark:border-white/10 dark:shadow-[0_14px_38px_-10px_rgba(0,0,0,0.55)]"
          >
            {(role === "APPLICANT" ? APPLICANT_TABS : STAFF_TABS).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTabId === tab.id || (tab.id === "more" && moreOpen);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabPress(tab.id)}
                  aria-current={activeTabId === tab.id && tab.id !== "more" ? "page" : undefined}
                  aria-expanded={tab.id === "more" ? moreOpen : undefined}
                  className={cn(
                    "focus-ring group relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[22px] outline-none transition-colors duration-150",
                    isActive ? ACTIVE_INK : INACTIVE_INK
                  )}
                >
                  <span className="relative">
                    <Icon
                      className="h-6 w-6"
                      strokeWidth={isActive ? 2 : 1.8}
                      fill={isActive && tab.fillWhenActive ? "currentColor" : "none"}
                      aria-hidden="true"
                    />
                    {/* The staff dock's bell wears the red dot on the tab;
                        the applicant dock's bell wears it inside the More
                        sheet (MenuRow dot) — same latch, per-dock placement. */}
                    {tab.id === "announcements" && hasNotices && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-1.5 -top-0.5 size-2.5 rounded-full bg-[#EF4444] ring-2 ring-background"
                      />
                    )}
                  </span>
                  <span className="max-w-full truncate text-xs font-medium leading-none">
                    {tab.label}
                  </span>
                  {/* The active underline — flush to the dock's bottom edge,
                      centered under the tab; the shared layoutId glides it
                      between tabs on every switch. */}
                  {isActive && (
                    <motion.span
                      layoutId="rmis-mobile-tab-underline"
                      className="absolute inset-x-0 bottom-0 flex justify-center"
                      transition={{ type: "spring", stiffness: 520, damping: 42 }}
                      aria-hidden="true"
                    >
                      <span className={cn("h-1 w-12 rounded-full", UNDERLINE)} />
                    </motion.span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>
      {/* The old Expandable Tabs machinery (hidden sizers, label measuring,
          command-menu triggers) retired with the dock swap — the classic bar
          needs none of it. */}
    </>
  );
}

export default MobileTabBar;
