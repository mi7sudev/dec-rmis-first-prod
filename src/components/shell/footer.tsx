// ============================================================================
// RMIS — Shell footer, ported from rmis-main-ui's Footer (src/components/
// footer.tsx). Rendered as the last child of the min-h-screen flex column
// shells — `mt-auto` keeps it pinned to the bottom on short pages and pushed
// down naturally on long ones. DO NOT remove mt-auto / relative /
// overflow-hidden (the positioning contract).
//
// Task 36-38 (per user): the MOBILE footprint was tightened stepwise (smaller
// paddings, 12.5px note, compact chip) — history preserved in git.
// Mobile nav (user QA 2026-11-18): NO clearance padding — the floating
// ExpandableTabs bar simply OVERLAYS the strip below lg.
// Old-behavior restoration (user directive 2026-11-28): document-flow child
// of the shells (pinned shell-row retired) — unchanged contract.
// MOBILE IMAGE REPLICA PASS (user directive 2026-11-29): below sm the footer
// is a compact floating white card (shield-LOCK chip + RA 10173 notice) with
// the "© 2026 RMIS" line BELOW the card on the canvas — COMPACT-HEIGHT LAW:
// p-3 card, 36px chip, 12.5px/1.45 notice, 10px stack gap.
//
// DESKTOP REFERENCE REPLICA (user directive 2026-11-30 — "UPDATE THE DESKTOP
// FOOTER TO HAVE THIS EXACT SAME LOOK WHILE MAINTAINING ITS CURRENT
// BEHAVIOR", operator's mock): lg+ becomes ONE full-container-width white
// rounded card floating on the workspace canvas —
//   [shield-CHECK chip] [RA 10173 notice · 2 lines] │ [RECRUITMENT
//    MANAGEMENT INFORMATION SYSTEM / © 2026 RMIS — right-aligned block]
// with a pale-blue vertical hairline divider between the notice and the
// right block, everything INSIDE the card (measured off the mock: radius
// 12px, ~56px tall, chip tile #E3EFFE with the filled #2E62E9 shield +
// white check, notice ink #3D4C78, divider #A9CFFC, eyebrow #6B77A0,
// © line #4E5C86; notice wraps after "recruitment and" — max-w 616px, the
// measured break point at 12px). The mock shows no top hairline and no GovPH
// seal at lg+, so both retire there and the strip paints the flat
// `bg-workspace` institutional blue (keeps the WavesBackdrop from tinting
// the card's surroundings; the mock's right-edge darkening is that token's
// gradient family). BEHAVIOR UNCHANGED: mt-auto / relative / overflow-hidden
// contract, `wide` container switch (2000px workspace vs 1200px public),
// dynamic © year, document-flow placement.
//
// The three breakpoint anatomies are ISOLATED subtrees so each renders
// byte-identically to its directive: max-sm = the 2026-11-29 mobile image
// replica (© line OUTSIDE the card); sm–lg = the previous compact strip
// (hairline + seal watermark + inline eyebrow — tablets keep it); lg+ = the
// new card replica (whole composition inside the card).
// ============================================================================

import Image from "next/image";
import { Check, Lock, Shield, ShieldCheck } from "lucide-react";

export function Footer({ wide = false }: { wide?: boolean }) {
  return (
    // overflow-hidden + relative: the positioning contract (see header).
    // Background per band: mobile transparent (replica card floats on the
    // canvas), sm–lg the classic white strip over the hairline, lg+ the flat
    // institutional canvas the mock's card floats on.
    <footer className="relative mt-auto overflow-hidden border-t border-hairline bg-background max-sm:border-t-0 max-sm:bg-transparent lg:border-t-0 lg:bg-workspace">
      {/* GovPH seal — bottom-left watermark behind the contents. The mock's
          card replaces it at lg+ (hidden there); sm–lg keep it (h-14). */}
      <div className="pointer-events-none absolute bottom-0 left-0 z-0 opacity-10 max-sm:hidden lg:hidden">
        <Image
          src="/govph-seal-mono-footer.jpg"
          alt=""
          width={320}
          height={320}
          loading="eager"
          className="h-14 w-14 object-contain"
          aria-hidden
        />
      </div>

      {/* ── MOBILE (<sm) — the 2026-11-29 image replica, rendering
          byte-identical to the previous build (card wraps ONLY the privacy
          row; the © line sits below the card on the canvas). ── */}
      <div className="flex flex-col items-start gap-2.5 px-4 pb-3.5 pt-2.5 sm:hidden">
        <div className="rounded-2xl bg-white p-3 shadow-[0_10px_28px_rgba(28,48,91,0.10)] dark:bg-card">
          {/* F2 (UI review 2026-10-20): legal text — 12.5px on --stone-family
              ink measured 5.50:1; the replica ink #3A4A6B on white is 7.4:1. */}
          <div className="flex items-center gap-3 text-[12.5px] leading-[1.45] text-[#3A4A6B] dark:text-[#C9D6EA]">
            {/* The mock's pale-blue circle with the blue shield-LOCK crest. */}
            <span
              aria-hidden
              className="relative grid size-9 shrink-0 place-items-center rounded-full bg-[#E7EEFB]"
            >
              <Shield className="size-5 fill-[#2E62E9] text-[#2E62E9]" />
              <Lock className="absolute size-2 translate-y-[0.5px] text-white" />
            </span>
            <p>
              Protected under the Data Privacy Act of 2012 (RA 10173). Personal
              information is used solely for recruitment and is accessible only
              to authorized DOST-MIRDC personnel.
            </p>
          </div>
        </div>
        {/* The image's exact copy — below the card, on the canvas. */}
        <p className="font-medium text-[12.5px] text-[#8493AD] dark:text-[#9DB0CC]">
          © {new Date().getFullYear()} RMIS
        </p>
      </div>

      {/* ── TABLET (sm–lg) — the previous compact strip, byte-identical:
          hairline + seal watermark + notice-left / eyebrow-©-right. ── */}
      <div
        className={`relative z-10 mx-auto hidden w-full ${wide ? "max-w-[2000px]" : "max-w-[1200px]"} px-6 py-2 sm:block lg:hidden`}
      >
        <div className="flex flex-row items-center justify-between gap-6">
          <div className="flex max-w-2xl items-start gap-3 text-xs leading-relaxed text-stone">
            {/* Icon chip — Cloud tile + ShieldCheck (unchanged). */}
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-cloud text-metric-blue">
              <ShieldCheck className="size-4" />
            </span>
            <p>
              Protected under the Data Privacy Act of 2012 (RA 10173). Personal
              information is used solely for recruitment and is accessible only
              to authorized DOST-MIRDC personnel.
            </p>
          </div>
          <p className="shrink-0 text-[11px] font-medium uppercase tracking-[0.06em] text-stone">
            Recruitment Management Information System · ©{" "}
            {new Date().getFullYear()} RMIS
          </p>
        </div>
      </div>

      {/* ── DESKTOP (lg+) — the 2026-11-30 reference replica: one
          full-container-width white rounded card holding the notice, the
          pale-blue divider and the right-aligned two-line system block. ── */}
      <div
        className={`relative z-10 mx-auto hidden w-full ${wide ? "max-w-[2000px]" : "max-w-[1200px]"} px-4 pb-4 sm:px-6 lg:block lg:px-8`}
      >
        <div className="flex items-center justify-between gap-6 rounded-[12px] bg-white px-3 py-2 dark:bg-card dark:ring-1 dark:ring-white/10">
          {/* Left — shield-CHECK chip + the RA 10173 notice (the mock's
              dark-navy ink; two lines, wrapping after "recruitment and"). */}
          <div className="flex min-w-0 items-center gap-4">
            <span
              aria-hidden
              className="relative grid size-10 shrink-0 place-items-center rounded-full bg-[#E3EFFE]"
            >
              <Shield className="size-6 fill-[#2E62E9] text-[#2E62E9]" />
              <Check
                className="absolute size-3.5 translate-y-[1px] text-white"
                strokeWidth={3}
              />
            </span>
            {/* max-w 616px: the mock's exact two-line wrap — line 1 ends
                after "recruitment and" (611px at 12px; "…and is" = 622px). */}
            <p className="max-w-[616px] text-xs leading-[17px] text-[#3D4C78] dark:text-[#C9D6EA]">
              Protected under the Data Privacy Act of 2012 (RA 10173).
              Personal information is used solely for recruitment and is
              accessible only to authorized DOST-MIRDC personnel.
            </p>
          </div>
          {/* Right — pale-blue hairline divider + the two-line block
              (tracked uppercase eyebrow over the © line), right-aligned
              exactly as the mock. */}
          <div className="flex shrink-0 items-center gap-9">
            <span
              aria-hidden
              className="h-9 w-px bg-[#A9CFFC] dark:bg-white/15"
            />
            <div className="pr-3 text-right">
              <p className="text-[10px] font-medium uppercase leading-4 tracking-[0.06em] text-[#6B77A0] dark:text-[#93A3C6]">
                Recruitment Management Information System
              </p>
              <p className="text-xs font-semibold leading-4 text-[#4E5C86] dark:text-[#AAB9D8]">
                © {new Date().getFullYear()} RMIS
              </p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
