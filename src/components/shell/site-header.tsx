"use client";

// ============================================================================
// RMIS — Public header (enterprise-minimal command bar): a full-width sticky
// command strip pinned to the top of the viewport. Flat white surface over a
// single hairline bottom border (blur chrome retired); brand lockup LEFT,
// conversion cluster RIGHT. Brand text = Inst Ink, weight 600; secondary
// links = Inst Ink 2; the sign-in/dashboard conversion control is the solid
// accent CTA at the shared 8px control radius. All navigation behavior is
// preserved exactly. Static text everywhere — no label animations.
// AX contract: data-header="site" + data-conversion-cta on the primary
// control, aria-label="Primary" on the nav landmark.
//
// MOBILE REFERENCE PASS (user directive 2026-11-28 — the operator's mock):
// below sm the bar becomes the mock's floating header — white surface with
// rounded bottom corners + soft drop shadow (no hairline) and the vivid blue
// rounded-xl Sign-in CTA carrying the arrow glyph. sm+ keeps the exact
// previous chrome. Navigation behavior untouched. (The mock's abstract
// DOT-MARK lockup that shipped with this pass was retired the next day —
// see MOBILE LOGO UNIFICATION below.)
//
// CONTACT REPLICA PASS (user directive 2026-11-29 — the contact-page mobile
// mock): on the contact view the header melted INTO the page canvas below lg
// (no surface, non-sticky, canvas-colored strip, bare #1273CF CTA pill).
//
// HEADER UNIFICATION (user directive 2026-11-29 — "make the mobile view
// header the same as the rest of the pages on mobile view instead of only
// on frontpage and loggin page"): the contact special-case is RETIRED —
// every public page (frontpage, sign-in, contact) now wears the SAME
// floating white bar at every breakpoint: sticky, white surface, rounded
// bottom corners + soft shadow on phones, emblem plate + official name, and
// the standard blue Sign-in CTA with the arrow glyph. One header, one look.
//
// THIN-SCREEN OVERLAP FIX (user directive 2026-11-30 — screenshot
// upload/pasted_image_1796065406043.png: on phones with narrow viewports
// the nowrap two-line lockup ran UNDER the Sign-in pill). The brand button
// gains min-w-0 so the flex bar can actually shrink it, and each mobile
// name line truncates with an ellipsis instead of overflowing — the lockup
// is pixel-identical at every width where both lines fit, and degrades to
// "Recruitment Managemen… / Information System (R…" only where it cannot.
//
// MOBILE CTA CYCLER RESTORED (user directive 2026-11-30 — "the text cascade
// effect is missing on the Sign in button in mobile view, it should be
// cascading to Sign in/Contact"): the enterprise-minimal retirement of the
// Sign in ⇄ Contact letter-roll is REVERSED, now on the beui.dev
// TextCascade engine (components/motion/text-cascade.tsx + motion/
// action-swap.tsx — letter-by-letter slot roll, reduced-motion safe).
// Behavior (mobile only, <sm — sm+ keeps the static Sign in pill plus its
// own Contact link, so nothing duplicates there):
//   · every 5 s (the app's documented re-key cadence) the label cascades
//     Sign in → Contact → Sign in, letters dropping and rolling in left to
//     right;
//   · the button is HONEST: it navigates to the label on display — Sign in
//     opens the sign-in door, Contact opens the contact page (this also
//     gives phones header reachability to Contact, which the sm+ Contact
//     link does not cover);
//   · prefers-reduced-motion keeps the timer off and the label static
//     "Sign in" (the cascade component itself also snap-swaps instead of
//     rolling), and Contact stays reachable through the page's own
//     affordances — the same trade the original retirement noted.
//
// HEADER CTA GRADIENT (user directive 2026-12-01 — "update its current color
// to match the gradient login button on the login page; desktop AND mobile"):
// the Sign-in pill retires its flat --brand-600 fill and the phone-only
// #2E62E9 override in favor of the sign-in view's exact Login gradient
// (linear-gradient(97deg, #31b0ea → #1591dc → #0d70ab) with the same
// brightness hover/press — see signin-view.tsx's submit button). One
// gradient at every breakpoint, dark mode included — the header now wears
// the same face as the door it opens. The Dashboard pill keeps its brand
// fill (it is not the Sign-in control); shape, size and cascade behavior
// are untouched.
// ============================================================================

import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { useSession } from "@/components/session-provider";
import { TextCascade } from "@/components/motion/text-cascade";
import { RMIS_MOBILE_NAME_LINES, RMIS_FULL_NAME } from "@/components/auth-enterprise";
import { navigate, ROLE_HOME, useHashRoute } from "@/lib/router";
import { useCompactViewport } from "@/lib/use-compact-viewport";

/** The mobile CTA's two states — the label on display IS the destination. */
type MobileCta = "signin" | "contact";

const CTA_CYCLE_MS = 5_000; // the app's documented 5 s re-key cadence

export function SiteHeader() {
  const { user } = useSession();
  const { view } = useHashRoute();
  const onSignInView = view === "signin";

  // MOBILE TITLE FORMAT lives in RMIS_MOBILE_NAME_LINES (auth-enterprise) —
  // the official two-line lockup shared by every header bar (user QA:
  // the sign-in view used to print the title on ONE line because its own
  // pill was hidden and nothing squeezed the text into a wrap). sm+ keeps
  // the desktop single-line title untouched.
  //
  // MOBILE CTA CYCLER — mobile-only (useCompactViewport matches the max-sm
  // boundary the bar's own classes use) and reduced-motion safe (the timer
  // simply never starts; the label stays "Sign in"). SSR renders the static
  // desktop label first and the cycler engages on the client's first paint,
  // starting from the same "Sign in" state — no visible jump on hydration.
  const compact = useCompactViewport();
  const reduce = useReducedMotion();
  const cascadeOn = compact && !reduce;
  const [mobileCta, setMobileCta] = useState<MobileCta>("signin");

  useEffect(() => {
    if (!cascadeOn) return;
    const id = window.setInterval(() => {
      setMobileCta((m) => (m === "signin" ? "contact" : "signin"));
    }, CTA_CYCLE_MS);
    return () => window.clearInterval(id);
  }, [cascadeOn]);

  const ctaLabel = mobileCta === "signin" ? "Sign in" : "Contact";
  return (
    <header data-header="site" className="sticky top-0 z-40">
      <nav
        className="flex h-16 w-full items-center justify-between gap-3 border-b border-hairline bg-background px-4 sm:gap-4 sm:px-6 lg:px-8 max-sm:h-[76px] max-sm:rounded-b-[26px] max-sm:border-b-0 max-sm:px-5 max-sm:shadow-[0_14px_34px_rgba(28,48,91,0.10)]"
        aria-label="Primary"
      >
        {/* Brand — the complete system title IS the brand text. min-w-0 lets
            it wrap when the bar is narrow instead of overflowing the edge.
            MOBILE LOGO UNIFICATION (2026-11-29): the official two-emblem
            plate — the DESKTOP logo — renders at every breakpoint now; the
            name beside it wraps to the official two-line lockup on phones
            and shows the desktop single line from sm up. */}
        <button
          onClick={() => navigate("home")}
          // min-w-0 — THIN-SCREEN OVERLAP FIX (2026-11-30): without it the
          // button's nowrap name lines pinned the bar's min-content width
          // and the two-line lockup overflowed UNDER the Sign-in pill on
          // narrow phones. With it, the flex bar shrinks the brand cell and
          // the name lines below ellipsize instead of overlapping.
          className="flex min-h-[44px] min-w-0 items-center gap-2 sm:gap-3"
          aria-label="RMIS — Recruitment Management Information System home"
          data-testid="site-brand"
        >
          {/* Official header lockup — the COMPLETE two-logo composition from
              the official artwork (DOST quatrefoil + MIRDC gear-crest seal,
              exactly as the agency supplies it) at every breakpoint. */}
          <img
            src="/MIRDC-header-logo.png"
            alt="DOST-MIRDC emblems"
            className="h-9 w-auto shrink-0 sm:h-10"
          />
          {/* The mock's thin vertical divider between the emblems and the
              name (phones — the replica's exact anatomy). */}
          <span
            aria-hidden
            className="h-8 w-px shrink-0 bg-[#D9E3F2] max-sm:block sm:hidden"
          />
          {/* Official two-line mobile name — the mock's exact lockup. Each
              line is a nowrap block so the narrow bar can NEVER re-wrap it
              into four cramped lines (the <br> pair is the only break);
              12px keeps both lines inside the bar at 320px phones. THIN-
              SCREEN OVERLAP FIX (2026-11-30): `truncate` ellipsizes a line
              that no longer fits instead of painting it under the CTA.
              sm+ swaps in the desktop single line. */}
          <span className="min-w-0 text-left text-[12px] font-semibold leading-[1.3] tracking-[0.01em] text-[#17244B] sm:hidden dark:text-[#E6ECF6]">
            <span className="block truncate">{RMIS_MOBILE_NAME_LINES[0]}</span>
            <span className="block truncate">{RMIS_MOBILE_NAME_LINES[1]}</span>
          </span>
          <span
            className="hidden min-w-0 text-left text-[15px] font-semibold leading-tight tracking-[0.02em] text-inst-ink sm:inline sm:text-balance"
          >
            {RMIS_FULL_NAME}
          </span>
        </button>

        {/* Right cluster — the Contact secondary link and the single strong
            conversion control. */}
        <div className="flex items-center gap-4">
          {view !== "contact" && (
            <button
              onClick={() => navigate("contact")}
              className="hidden min-h-[44px] items-center whitespace-nowrap px-3 text-sm font-medium text-inst-ink-2 transition-colors hover:text-inst-ink sm:inline-flex sm:px-4"
              data-testid="site-nav-contact"
            >
              Contact
            </button>
          )}

          {user ? (
            <button
              onClick={() => navigate(ROLE_HOME[user.role])}
              className="inline-flex h-10 min-h-[44px] items-center whitespace-nowrap rounded-md bg-[var(--brand-600)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--brand-700)] dark:bg-[var(--brand-500)] dark:text-[var(--primary-foreground)] dark:hover:bg-[var(--primary-hover)]"
              data-conversion-cta="dashboard"
              data-testid="site-dashboard-cta"
            >
              Dashboard
            </button>
          ) : (
            !onSignInView && (
              <button
                onClick={() => navigate(mobileCta)}
                className="inline-flex h-10 min-h-[44px] items-center whitespace-nowrap rounded-md bg-[linear-gradient(97deg,#31b0ea_0%,#1591dc_52%,#0d70ab_100%)] bg-no-repeat px-4 text-sm font-medium text-white transition hover:brightness-110 active:brightness-95 max-sm:h-11 max-sm:rounded-xl max-sm:px-4"
                // The honest-CTA contract: the accessible name follows the
                // label on display, so readers always hear the real action.
                aria-label={mobileCta === "signin" ? "Sign in to RMIS" : "Go to the contact page"}
                data-conversion-cta={mobileCta}
                data-testid="site-signin-cta"
              >
                {/* MOBILE CTA CASCADE (2026-11-30 user directive): on phones
                    the label cascades Sign in ⇄ Contact every 5 s on the
                    TextCascade letter roll; sm+ keeps the static "Sign in"
                    (its own Contact link sits beside this button). Static
                    render covers SSR, desktop, reduced motion and the sign-
                    in view — one branch, no layout surprises. */}
                {cascadeOn ? (
                  <TextCascade text={ctaLabel} />
                ) : (
                  "Sign in"
                )}
                <ArrowRight aria-hidden className="ml-2 size-4 shrink-0 sm:hidden" />
              </button>
            )
          )}
        </div>
      </nav>
    </header>
  );
}

export default SiteHeader;
