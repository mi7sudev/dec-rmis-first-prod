"use client";

// ============================================================================
// RMIS — Auth welcome panel (shared by sign-in and sign-up, lg+ only).
//
// Tailoring pass (2026-11-26, user direction: "tailor it to our system which
// is the RMIS for job recruitment"): the illustrated column of the welcome-
// back cards now carries the SYSTEM'S OWN institutional voice instead of a
// bare artwork — the same anatomy the old AuthBrandPanel established, mapped
// onto the white card in ink tones:
//
//   · Letterhead — the gov.ph masthead rows over a hairline rule (Republic of
//     the Philippines → DOST → MIRDC), the system's letterhead convention.
//   · Illustration — the generated recruitment-themed artwork (an applicant
//     handing her resume to a hiring officer, strict brand-blue palette),
//     centered over the reference's soft sky circle.
//   · Motto — the agency's charter line as the panel's lead display copy.
//   · Fact ledger — the recruitment-anchors rows (charter + CSC merit rules),
//     restyled from the old brand panel's ledger for the light card.
//   · Foot — the office address, pinned to the panel bottom.
//
// Shared-panel pass (2026-11-28, user direction: the CONTACT page is an
// "exact same replica of the login page but with different vector or SVG on
// the left side with a little revision to align with the contact page"):
// the anatomy is parameterized — the illustration slot, the lead heading and
// the ledger rows are now props with the sign-in defaults. The contact page
// passes the support-agent artwork (contactpagebg.png — the operator's
// original, 2026-11-30), a contact
// lead line and the Visit/Call/Email channel ledger; every other row
// (letterhead, foot address, hairline rhythm, washes) stays byte-identical.
//
// Presentation only — no state, no handlers. Decorative artwork is
// aria-hidden; the sighted column is aria-hidden too (the form column holds
// the section's accessible name via its own heading/aria-label).
// ============================================================================

import type { ReactNode } from "react";

/** Institutional anchors — real citations, no marketing adjectives (the same
 *  ledger the photographic AuthBrandPanel carries). */
const LEDGER: ReadonlyArray<{ label: string; text: string }> = [
  { label: "Est. 1966", text: "Chartered under Republic Act No. 4724" },
  { label: "CSC", text: "Selection follows merit-based Civil Service Commission rules" },
];

/** The sign-in/sign-up defaults — the recruitment artwork over the reference's
 *  soft sky circle. */
function RecruitmentArt() {
  return (
    <>
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#eef6fe]" />
      <img
        src="/auth-recruitment-illustration.png"
        alt=""
        className="pointer-events-none relative z-10 max-h-[280px] w-auto max-w-full select-none object-contain"
      />
    </>
  );
}

function LetterheadRow({ children }: { children: string }) {
  return (
    <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5f6c85]">
      {children}
    </p>
  );
}

export function AuthWelcomePanel({
  art,
  heading = "Molding the future of metal industries.",
  ledger = LEDGER,
  foot = "MIRDC Complex, Gen. Santos Avenue, Bicutan, Taguig City",
}: {
  /** Illustration slot — replaces the default recruitment artwork + sky
   *  circle wholesale (the contact page passes its own support art). */
  art?: ReactNode;
  /** Lead display copy under the letterhead. */
  heading?: string;
  /** Hairline-ruled anchor rows (label + text). */
  ledger?: ReadonlyArray<{ label: string; text: string }>;
  /** The panel foot line. */
  foot?: string;
}) {
  return (
    <aside
      aria-hidden="true"
      className="relative hidden flex-col overflow-hidden border-r border-[#e4edf8] lg:flex"
    >
      {/* Card-side washes — clipped by the panel's own overflow, echoing the
          old card's soft sky geometry without the retired random tiles. */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 -bottom-32 h-72 w-96 rounded-[56px] bg-[#eef6fe]" />
        <div className="absolute -right-16 -top-20 h-56 w-56 rotate-12 rounded-[40px] bg-[#f2f8fe]" />
      </div>

      <div className="relative z-10 flex h-full flex-col px-10 pb-6 pt-6 xl:px-12">
        {/* Letterhead — gov.ph masthead convention behind a hairline rule. */}
        <div className="border-t border-[#d9e2ef] pt-3">
          <LetterheadRow>Republic of the Philippines</LetterheadRow>
          <div className="mt-1.5">
            <LetterheadRow>Department of Science and Technology</LetterheadRow>
          </div>
          <div className="mt-1.5">
            <LetterheadRow>
              Metals Industry Research and Development Center
            </LetterheadRow>
          </div>
        </div>

        {/* Illustration — the slot fills the flexible middle of the panel (a
            concrete cap keeps the artwork from inflating the card's height;
            it centers inside whatever room the card grants). */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center py-4">
          {art ?? <RecruitmentArt />}
        </div>

        {/* Lead display copy (balanced wrap; no forced break — a hard break
            would widow the last word on the narrower panel). */}
        <h2 className="font-display text-balance text-[22px] font-medium leading-[1.15] text-[#1e2f5e] xl:text-[24px]">
          {heading}
        </h2>

        {/* Fact ledger — hairline-ruled rows */}
        <dl className="mt-4">
          {ledger.map((row) => (
            <div
              key={row.label}
              className="flex items-baseline gap-4 border-t border-[#e4edf8] py-2 first:border-t-0 first:pt-0"
            >
              <dt className="w-20 shrink-0 text-[10px] font-medium uppercase tracking-[0.06em] text-[#5f6c85]">
                {row.label}
              </dt>
              <dd className="text-[12px] leading-snug text-[#667085]">{row.text}</dd>
            </div>
          ))}
        </dl>

        {/* Office address — the panel foot */}
        <p className="mt-2.5 text-[11px] leading-relaxed text-[#9fb0c9]">{foot}</p>
      </div>
    </aside>
  );
}
