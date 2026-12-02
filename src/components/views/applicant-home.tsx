"use client";

// ============================================================================
// RMIS — Applicant home ("My Application"). COMPOSITION ROOT — the view is
// assembled from the applicant/ module folder (architecture candidate ⑥, the
// operator-approved decomposition of this former 1,839-line file):
//   · applicant/journey-vocabulary — THE stage vocabulary (status → label /
//     hue / glyph / step progress / behavior; re-uses lib/status +
//     lib/status-ui single sources)
//   · applicant/journey-stepper    — the walkthrough sample card's c-stepper-7
//   · applicant/application-item-card — the reui c-item-10 application card
//     (ONE shared card: the history drawer AND the mobile rail)
//   · applicant/application-detail-modal — the §7.7 modal (live MQR ledger)
//   · applicant/applications-rail  — the "Your Applications" rail (mobile
//     copy; 2026-11-24 the cards are the shared c-item-10 card)
//   · applicant/application-history-drawer — View All drawer + c-item-10
//     application cards (hero "View All Applications" on desktop; the
//     rail's View All on phones)
//   · applicant/home-skeleton      — loading skeleton (both breakpoints)
//   · applicant/home-hero          — desktop hero / phone banner
//   · applicant/announcements-panel — the Announcements rail + View All drawer
//   · jobs/applicant-jobs-board    — the Job Opportunities explorer board
// DESKTOP (lg+) — USER DIRECTIVE 2026-11-21: everything that used to sit
// below the vector hero is GONE (the two stat tiles "N Submitted /
// Applications · N Saved / Bookmarks", the Bookmarked Jobs list, and the
// "Your Applications · In Progress / View All" rail). The home now reads:
//   1. [vector hero | mini profile] row — restored to its compact NATURAL
//      height (the old viewport-bounded fold row and its lg:-mb-10 flush
//      hack retired with the lists that filled it),
//   2. the ENTIRE Job Opportunities board (views/jobs/applicant-jobs-board —
//      enterprise header, search/sort register, sticky posting pane)
//      mounted full-width directly below the vector, exactly the contents
//      of #/job-opportunities (own /api/jobs fetch + 30 s poll + bookmark
//      store; Apply/details still deep-link to the dedicated board page).
// USER DIRECTIVE 2026-11-23: the hero pill reads "View All Applications"
// and opens the RIGHT-SIDE application-history drawer (the same panel the
// mobile rail's View All opens) — its cards are the reui c-item-10 pattern
// (Application caption · job title · applied date + division · status
// badge · Open → §7.7 detail modal · ItemFooter = the c-stepper-3 "Appli-
// cation Step" dot stepper — application-step-stepper.tsx).
// USER DIRECTIVE 2026-11-24: the desktop top-right slot now carries the
// ANNOUNCEMENTS RAIL (views/applicant/announcements-panel) — a pixel
// replica of the user's high-res reference mock, revised same day: EVERY
// announcement is its OWN card and the full header (blue megaphone +
// "View All" → the shared drawer) mounts on the LEADING card only (the
// 2026-11-25 reference fix — cards 2+ are notice-only surfaces); the notice
// sits directly on the card surface (flush accent bar, no inner box). The
// rail is the scroll
// viewport of the ROW'S EXACT height — the row is sized by the HERO COLUMN
// (natural-height hero + the CAREERS PageHeader below it, exactly like the
// mock), so ~2 full cards show and the rest scroll. The hero is NO LONGER
// stretched: it renders at its natural compact height with the Careers
// header stacked beneath it. The mini profile, its completion ring, and
// the quiet profile/documents fetch that fed the ring + Contact metric are
// RETIRED with the card.
// MOBILE (<lg): the compact opportunity banner → Your Applications list —
// 2026-11-24 (user directive) the rail's cards are now the SAME reui
// c-item-10 card the desktop drawer carries (shared
// applicant/application-item-card), with the c-stepper-7 "Application Step"
// footer on each card. The walkthrough's applications step targets the rail
// hook the mobile copy still carries; on desktop the engine's Task-20
// visible-target rule hops over the (now hidden) copy.
// 2026-11-30 (DESKTOP dashboard-mock replica + correct-image directive —
// "UPDATE THE DESKTOP HOME PAGE TO MATCH THE EXACT SAME REPLICA OF THIS …
// IGNORE THE WRONG 'YOUR APPLICATION IN PROGRESS' AND THE WRONG BG IMAGE …
// THE CORRECT IMG … IS BOTH FOR DESKTOP AND MOBILE VIEW"): with ZERO open
// positions the desktop lower area and the phones' empty rail are retired
// for the operator's CORRECT WIDE BANNER (public/desktophomepagebg.png —
// "No open positions right now. Please check back for future openings."
// baked in; the mock's wrong header/art composition is gone). With open
// positions the full Job Opportunities board returns (the 2026-11-21
// directive stands). The hero row is the mock's exact replica
// (applicant/home-hero.tsx); the announcements empty card wears the mock's
// pale-blue inner notice (applicant/announcements-panel.tsx).
// Data: parallel /api/applications + /api/jobs — 15 s silent poll + refetch on
// focus (never flips skeletons or clobbers good data on transient failure).
// ============================================================================

import { useCallback, useEffect, useState } from "react";
import { ErrorCard, PageHeader } from "@/components/ui/shell";
import { apiFetch, errorMessage } from "@/lib/client";
import { type ApplicationWire, type JobWire } from "@/lib/router";
import { useSilentPoll } from "@/lib/use-silent-poll";
import { jobIsActive } from "@/lib/job-meta";
import { HomeSkeleton } from "@/components/views/applicant/home-skeleton";
import {
  OpportunityHero,
  MobileOpportunityBanner,
} from "@/components/views/applicant/home-hero";
import { AnnouncementsPanel } from "@/components/views/applicant/announcements-panel";
import { ApplicationsRail } from "@/components/views/applicant/applications-rail";
import { ApplicationsHistoryDrawer } from "@/components/views/applicant/application-history-drawer";
import { ApplicationDetailModal } from "@/components/views/applicant/application-detail-modal";
import ApplicantJobsBoard, {
  CareersPageHeader,
} from "@/components/views/jobs/applicant-jobs-board";

// ── Main view ───────────────────────────────────────────────────────────────

export default function ApplicantHome() {
  const [apps, setApps] = useState<ApplicationWire[] | null>(null);
  const [jobs, setJobs] = useState<JobWire[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<ApplicationWire | null>(null);
  // 2026-11-23 (user directive) — the desktop hero pill is "View All
  // Applications": it opens the right-side application-history drawer (the
  // same panel the mobile rail's View All opens; this is the desktop copy —
  // breakpoint-isolated from the rail's own instance, and only the visible
  // copy's trigger is reachable).
  const [historyOpen, setHistoryOpen] = useState(false);
  // 2026-11-26 (enterprise-minimal pass): the hero copies' text-cascade tick
  // (the 5 s ActionSwapText re-key interval) is RETIRED with the animation —
  // the hero CTAs are static .dlg-cta buttons now.

  const reload = useCallback(async (silent: boolean) => {
    try {
      const [appRes, jobRes] = await Promise.all([
        apiFetch<ApplicationWire[]>("/api/applications"),
        apiFetch<JobWire[]>("/api/jobs"),
      ]);
      setApps(appRes);
      setJobs(jobRes);
      setError(null);
    } catch (e) {
      if (!silent) setError(errorMessage(e, "Unable to load your workspace"));
      // Silent failures keep the last good data (§13 polling contract).
    }
  }, []);

  // Mount fetch + 15 s silent poll + refetch on focus — the ONE shared
  // polling hook (the old hand-rolled focus+visibility pair fired the loader
  // TWICE on every tab return; the hook's 5 s dedupe closes that gap).
  useEffect(() => {
    void reload(false);
  }, [reload]);
  useSilentPoll({ intervalMs: 15_000, load: reload });

  const loading = apps === null && jobs === null;

  // Right rail — every application on record, newest first. The rail has its
  // own overflow scroll, so no cap is needed.
  const sortedApps = (apps ?? []).sort((a, b) => Date.parse(b.dateApplied) - Date.parse(a.dateApplied));

  // Open postings (deadline not passed), newest published first — the live
  // count feeds the hero's "Job Openings" description.
  const openJobs = (jobs ?? [])
    .filter((j) => jobIsActive(j.deadlineDate))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  if (loading) return <HomeSkeleton />;

  if (error && apps === null) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Applicant Portal" title="My Application" />
        <ErrorCard
          title="Couldn't load your workspace"
          description={error}
          onRetry={() => void reload(false)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ===== DESKTOP top row (user directive 2026-11-24, exact-replica
           layout): [hero column | announcements rail]. The LEFT cell stacks
           the natural-height vector hero and the CAREERS PageHeader (the
           board's own header — the home-mounted board renders headerless)
           and SETS the row height, exactly like the reference mock; the
           right cell is relative and the rail absolutely fills it minus a
           48px bottom inset (user directive: the container must not crowd
           the Job Opportunities section below), making the rail the scroll
           viewport of that height (cards scroll for the rest). The hero
           carries the "Apply Now" eyebrow →
           "Job Openings" title → live open-positions description → the
           "View All Applications" pill with the compact vector (user
           directive 2026-11-23 — the pill opens the right-side
           application-history drawer). Phones never see this row
           (hidden lg:grid) — their compact banner below is unchanged.
           ============================= */}
      <div className="hidden lg:grid lg:grid-cols-[7.5fr_4.5fr] lg:gap-8">
        <div className="min-w-0">
          <OpportunityHero
            openJobsCount={openJobs.length}
            onViewAllApplications={() => setHistoryOpen(true)}
          />
          {/* The CAREERS heading belongs to the board (2026-11-24). User
              directive 2026-11-30 ("IT SHOULD BE DISPLAYED EVEN THERE IS NO
              OPEN POSITION"): it renders UNCONDITIONALLY on desktop — with
              open positions it heads the full board below; with zero it
              heads the operator's banner section exactly like the reference
              mock (upload/pasted_image_1796057744546.png: CAREERS eyebrow →
              "Job Opportunities" → description sitting directly above the
              empty-state card). */}
          <CareersPageHeader className="mt-7" />
        </div>
        <div className="min-w-0 lg:relative">
          <AnnouncementsPanel />
        </div>
      </div>
      {/* ===== MOBILE-ONLY opportunity banner — the phone twin of the desktop
           hero (the section itself lives in applicant/home-hero). Phones
           keep their existing flow here: compact banner → this list. The
           "Complete Your Profile" banner is RETIRED (QA 2026-10-21, user
           directive) — the mini profile's completion ring + metric are the
           one remaining nudge, and the onboarding tour's profile step was
           removed with it. ============= */}
      <MobileOpportunityBanner openJobsCount={openJobs.length} />

      {/* ===== MOBILE · Your Applications — the desktop copy of this rail is
           RETIRED (user directive 2026-11-21 — the Job Opportunities board
           replaced it below the vector), so phones keep their existing flow
           here: compact banner → this list (same journey cards, detail
           modal on click, Cancel Application while Submitted). This is now
           the ONLY copy carrying the walkthrough's [data-tour=
           "my-applications"] hook — on desktop the engine's Task-20
           visible-target rule hops over the hidden copy.
           2026-11-30 (applications-directive — "on mobile view the
           application is displayed in the home page; on desktop the job
           posting is on the homepage and the application is at the right
           side drawer"): the rail renders in EVERY mobile state — the
           "No open positions right now" desktophomepagebg swap-in is
           RETIRED (that banner was the desktop's empty-state message, wrong
           for the phones' applications section); when the rail is empty it
           wears the operator's "No applications yet" banner
           (applications-rail.tsx). ============= */}
      <div className="lg:hidden">
        <ApplicationsRail apps={sortedApps} onOpen={setDetail} tour="my-applications" />
      </div>

      {/* The mock's closing data-privacy card is fulfilled by the shell
            footer's own DPA strip (same "Protected under the Data Privacy Act
            of 2012 (RA 10173)" advisory on every applicant page) — a second
            card here would read as a duplicate (QA 2026-11-30). */}

      {/* ===== DESKTOP · Job Opportunities board (user directive
           2026-11-21) — the ENTIRE contents of #/job-opportunities mounted
           FULL-WIDTH directly below the vector hero: the enterprise
           PageHeader (eyebrow · title · open/closing pills · refresh), the
           search/sort register and the sticky posting pane. The board is
           self-sufficient (own /api/jobs?limit=200 fetch + 30 s silent poll
           + focus refetch, own bookmark store); Apply and the quick-view
           deep-link to the dedicated board page. Phones never see it
           (hidden lg:block) — their banner → applications flow is
           unchanged, and the board's own walkthrough hook is route-scoped
           so it cannot collide with the dedicated page's step.
           ============================= */}
      {/* ===== DESKTOP · lower area — 2026-11-30 (user directive, desktop
           replica): with ZERO open positions the mock's lower section is the
           OPERATOR'S CORRECT WIDE BANNER (public/desktophomepagebg.png,
           "No open positions right now. Please check back for future
           openings." baked in) in a white rounded-[24px] card, full width —
           replacing BOTH the mock's wrong "Your Applications · In Progress"
           header/empty-card AND the board's zero-postings scene (the same
           swap the phones carry). With open positions the ENTIRE Job
           Opportunities board returns (2026-11-21 directive stands).
           2026-11-30 DESKTOP-COMPACT pass (user directive): the full-width
           card read as ~430-470px tall on wide screens — too much vertical
           space for an empty state. The heading + description are BAKED INTO
           the artwork, so the whole composition is scaled down
           proportionally by capping the card at max-w-[1000px] (≈330px tall)
           and centering it (mx-auto) in the content area — illustration,
           heading and description shrink TOGETHER at the same ratio (no
           crop, no seam, rounded corners + shadow + colors untouched).
           2026-11-30 DESKTOP-COMPACT II (user directive — "still too tall,
           keep the width exactly, significantly reduce the height"): the
           artwork's fixed 3:1 ratio pins a full-width render at 333px, so
           the <img> now scales BY HEIGHT instead — h-[240px] w-auto,
           centered (mx-auto) inside the UNCHANGED 1000px card (≈28% shorter;
           heading ~20px / description ~13px, still readable). max-w-full +
           object-contain keep it distortion-free on narrower lg widths (the
           image letterboxes vertically instead of cropping its sides). The
           14px horizontal mask-image fade melts the artwork's baked-in
           corner washes into the white card (at this scale the illustration
           starts 26px from the left edge and the text ends 28px from the
           right — the fade touches neither). Card classes, radius, shadow
           and colors untouched; phones/tablets (<lg) never see this copy.
           2026-11-30 DESKTOP-COMPACT III (user directive — reference
           screenshot benchmark, "reduce the height, PRESERVE the full
           available width, scale the illustration, keep the text horizontally
           aligned with the illustration and vertically centered"): the
           reference recomposes the SAME artwork at ≈4:1 (1262×319 card —
           illustration 586×300 left-leaning 74px from the edge, text block
           starting at ~52% width, dead-vertical-center), which the fixed
           3:1 bake cannot hit at full width. So the banner is RECOMPOSED
           from its own parts — nothing redesigned, nothing replaced:
             · public/desktop-empty-illustration.png is the artwork's own
               illustration slice (x 0-1160 / y 58-652, 1160×594, aspect
               1.953) sized h-[94%] w-auto (→ ≈588×301 at the reference
               width — aspect preserved), left-anchored ml-[2.9%] with a
               64px right mask fade melting the arc wash into the card;
               max-w-[50%] + object-contain degrade gracefully below xl.
             · the heading + description become REAL HTML text in the
               artwork's own palette (navy #0A1240 / blue-gray #4A5B87,
               clamp-sized 28/18px at the reference viewport) — crisp at any
               scale, vertically centered by the flex row exactly like the
               reference; sr-only duplication retired with the baked text.
             · the card's right-side diagonal swirl is approximated with a
               two-stop radial-gradient wash layer (same #d8e9fd family the
               artwork/reference use), pointer-events-none, behind content.
           The card keeps its rounded-[24px] + shadow + forced-light dark
           surface, spans the FULL content width (max-w cap removed) at a
           fixed compact h-[320px] (reference: 319px), and phones/tablets
           (<lg) never see this copy — their baked-banner flow is unchanged.
           2026-11-30 DESKTOP-COMPACT IV (user directive — "you forgot the
           CAREERS header; it should display even with no open position; add
           it so the banner height decreases and there is still space for
           placing it"): the CAREERS PageHeader now renders UNCONDITIONALLY
           in the hero column (the openJobs gate is gone — see the hero
           column comment). The reference mock
           (upload/pasted_image_1796057744546.png) pins the composition:
           ≈114px header zone above the SAME banner card at its approved
           proportions (mock card 1261×318). To make room for the header the
           card's fixed h-[320px] becomes the mock's own width-proportional
           height — aspect-[1261/318] (318px at the mock's 1261px card
           width, 243px at the lg floor — flatter everywhere than the
           previous fixed render), still capped max-h-[320px] so wide
           screens never exceed the approved height and floored
           min-h-[240px]. The header→card gap tightens (lg:mt-1 →
           lg:-mt-2 ≈ the mock's 17px). Net: the mock's exact stacking
           (header zone ≈120px + 318px card) with the card never taller
           than before.
           ============================= */}
      {openJobs.length === 0 ? (
        <div className="hidden lg:block lg:-mt-2">
          <section
            aria-labelledby="no-open-positions-title"
            className="relative flex aspect-[1261/318] min-h-[240px] max-h-[320px] w-full items-center overflow-hidden rounded-[24px] bg-card shadow-[0_18px_44px_rgba(30,54,102,0.10)] dark:bg-[#F7FAFF] dark:shadow-none dark:ring-1 dark:ring-white/10"
          >
            {/* The reference card's right-side diagonal swirl, approximated
                with the artwork's own wash family (#d8e9fd) — behind the
                content, pointer-inert. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 [background:radial-gradient(46%_95%_at_80%_100%,#d9e9fd_0%,rgba(216,233,253,0.55)_44%,rgba(233,242,254,0.24)_64%,transparent_82%),radial-gradient(36%_30%_at_64%_-4%,rgba(226,238,254,0.55)_0%,rgba(236,244,254,0.22)_52%,transparent_74%)]"
            />
            {/* The artwork's own illustration (unchanged art), sliced at its
                natural bounds and sized by height — aspect preserved. */}
            <img
              src="/desktop-empty-illustration.png"
              alt=""
              aria-hidden="true"
              draggable={false}
              className="relative ml-[2.9%] block h-[94%] max-w-[50%] w-auto shrink-0 select-none object-contain [mask-image:linear-gradient(to_right,black_0%,black_calc(100%-64px),transparent_100%)]"
            />
            {/* Real HTML text in the baked text's palette — horizontally
                aligned with the illustration, vertically centered by the
                flex row (reference: text block center = card center). */}
            <div className="relative min-w-0 flex-1 pl-[1.8%] pr-6">
              <h2
                id="no-open-positions-title"
                className="text-[clamp(20px,1.85vw,28px)] font-bold leading-[1.12] tracking-[-0.01em] text-[#0A1240]"
              >
                No open positions right now.
              </h2>
              <p className="mt-[6px] text-[clamp(14px,1.2vw,18px)] leading-[1.4] text-[#4A5B87]">
                Please check back for future openings.
              </p>
            </div>
          </section>
        </div>
      ) : (
        <div className="hidden lg:block lg:-mt-3">
          <ApplicantJobsBoard hideHeader />
        </div>
      )}

      {/* ===== DESKTOP · application-history drawer instance — the hero's
           "View All Applications" pill (2026-11-23 user directive) opens
           this right-side panel of c-item-10 application cards; "Open"
           launches the §7.7 detail modal above it (z-[100] over z-50).
           Breakpoint-isolated from the mobile rail's own instance below.
           ============================= */}
      <ApplicationsHistoryDrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        apps={sortedApps}
        onOpen={setDetail}
      />

      {detail && (
        <ApplicationDetailModal
          application={detail}
          onClose={() => setDetail(null)}
          onCancelled={() => {
            setDetail(null);
            void reload(true);
          }}
        />
      )}

      {/* Task 41 — the home page's own tour is RETIRED: the applicant
          walkthrough (views/applicant/walkthrough, mounted globally in
          page.tsx) supersedes it — it routes through profile, the job board
          and this home screen, and carries the sample visuals. */}
    </div>
  );
}
