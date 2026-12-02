// ============================================================================
// RMIS — vector empty-state illustrations (user directive 2026-11-30).
// "the empty result on the rest of the pages … add a vector image or svg like
// what we have on the front page when no open positions right now, like also
// on the login page where we have a vector svg on the left side."
//
// The plain EmptyState icon-chip stays for dense admin panels; the
// APPLICANT-FACING zero states wear these hand-drawn vector vignettes —
// drawn in the SAME illustration language as the front page's EmptyBoardScene
// (brand-blue #2E62E9 strokes · #3D6CE7 fills · #8FB3F1/#AECBF5/#C9DDF6
// accents · #17244B ink) and echoing the login page's soft sky circle
// backdrop (bg-[#eef6fe] motif). Real SVG — crisp at every size, no new
// binary assets, screen-reader silent (decorative).
//
// Dark mode: the light-canvas colors swap via fill/stroke utilities — the
// sky circle deepens to a panel tone, white sheets become card-toned, hair
// lines lighten — so each vignette reads on --fog wells and white cards.
// Pure presentation — no hooks, no data.
// ============================================================================

import { cn } from "@/lib/utils";

/** Shared spark kit — the floating accents the EmptyBoardScene glyphs use
 *  (plus-sparks · dots · a dash of motion), scattered around each vignette. */
function Sparks() {
  return (
    <>
      {/* plus spark · upper left */}
      <path d="M38 34v12M32 40h12" stroke="#8FB3F1" strokeWidth="3.5" strokeLinecap="round" />
      {/* dash of motion · upper right */}
      <path
        d="M148 26l10-3M152 34l8-1"
        stroke="#8FB3F1"
        strokeWidth="3"
        strokeLinecap="round"
        className="dark:stroke-[#5F7FBF]"
      />
      {/* soft dots */}
      <circle cx="164" cy="52" r="4" fill="#C9DDF6" className="dark:fill-[#33456B]" />
      <circle cx="30" cy="66" r="3" fill="#AECBF5" className="dark:fill-[#3A4E79]" />
    </>
  );
}

/** The soft sky circle — the login page artwork's backdrop motif, carried
 *  behind every vignette so the family reads as one system. */
function SkyCircle({ r = 60, cy = 72 }: { r?: number; cy?: number }) {
  return (
    <circle
      cx="100"
      cy={cy}
      r={r}
      className="fill-[#EAF2FD] dark:fill-[#1E2A3C]"
    />
  );
}

// ── ApplicationsArt ──────────────────────────────────────────────────────────
// "No applications yet" — the dashboard mock's folder scene (2026-11-30
// applicant-home mobile replica): a resume sheet (avatar chip + text lines)
// tucked into a bright-blue folder, the solid check-badge + sparks at the
// sheet's top-right corner, over the family sky circle and a soft ground
// shadow. Same illustration language as the front page's EmptyBoardScene
// (brand-blue family + #17244B ink); dark mode swaps the light-canvas fills.

export function ApplicationsArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 200 160"
      fill="none"
      role="presentation"
      className={cn("h-auto w-44 sm:w-52", className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="rmis-folder" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4F82EE" />
          <stop offset="1" stopColor="#2B57D6" />
        </linearGradient>
      </defs>

      <SkyCircle cy={82} r={64} />
      <Sparks />

      {/* soft ground shadow under the folder */}
      <ellipse cx="100" cy="140" rx="56" ry="8" className="fill-[#DFE9F5] dark:fill-[#16202F]" />

      {/* Resume sheet — avatar chip + lines; the lower half tucks into the
          folder (drawn after, so the folder front covers it). */}
      <g transform="rotate(-3 100 64)">
        <rect x="72" y="28" width="56" height="72" rx="7" className="fill-white dark:fill-[#232E3F]" />
        <rect
          x="72"
          y="28"
          width="56"
          height="72"
          rx="7"
          className="stroke-[#D8E4F6] dark:stroke-[#3A4A63]"
          strokeWidth="2"
        />
        {/* avatar chip — blue disc, white person glyph */}
        <circle cx="88" cy="45" r="9" className="fill-[#2E62E9]" />
        <circle cx="88" cy="42.5" r="3" className="fill-white" />
        <path d="M82.5 51a5.5 5.5 0 0 1 11 0Z" className="fill-white" />
        {/* lines right of the avatar */}
        <rect x="101" y="41" width="19" height="4" rx="2" className="fill-[#8FB3F1] dark:fill-[#5F7FBF]" />
        <rect x="101" y="48" width="14" height="4" rx="2" className="fill-[#D8E4F6] dark:fill-[#3A4A63]" />
        {/* lines below */}
        <rect x="82" y="61" width="38" height="4.5" rx="2.25" className="fill-[#C9DDF6] dark:fill-[#3A4A63]" />
        <rect x="82" y="70" width="30" height="4.5" rx="2.25" className="fill-[#D8E4F6] dark:fill-[#3A4A63]" />
      </g>

      {/* Folder — darker back panel with the classic left tab, then the
          brand-gradient front slab over the sheet's lower half. */}
      <path
        d="M48 84 h26 l6 8 h44 a8 8 0 0 1 8 8 v32 a10 10 0 0 1 -10 10 H58 a10 10 0 0 1 -10 -10 Z"
        className="fill-[#2456D8] dark:fill-[#1B3FA8]"
      />
      <rect x="44" y="90" width="112" height="52" rx="11" fill="url(#rmis-folder)" />
      <rect
        x="44"
        y="90"
        width="112"
        height="52"
        rx="11"
        className="stroke-[#2E62E9] dark:stroke-[#1B3FA8]"
        strokeWidth="1.5"
        fill="none"
      />

      {/* Verified check-badge — solid disc + white check at the sheet's
          top-right corner, with the two radiating sparks. */}
      <circle cx="136" cy="42" r="15" className="fill-[#2E62E9]" />
      <path
        d="M129.5 42.5l4.6 4.6 8.4-9"
        stroke="#FFFFFF"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M148 26l8-8"
        strokeWidth="3.5"
        strokeLinecap="round"
        className="stroke-[#2E62E9] dark:stroke-[#5F7FBF]"
      />
      <path
        d="M153 34l10-4"
        strokeWidth="3.5"
        strokeLinecap="round"
        className="stroke-[#5B87E8] dark:stroke-[#5F7FBF]"
      />
    </svg>
  );
}

// ── SearchArt ────────────────────────────────────────────────────────────────
// "No positions match your search" / "Position not found" — a ghosted list
// card under the big lens (empty glass, nothing magnified), the front page's
// floating "?" and the X badge carrying the nothing-found beat.

export function SearchArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 200 140"
      fill="none"
      role="presentation"
      className={cn("h-auto w-44 sm:w-52", className)}
      aria-hidden="true"
    >
      <SkyCircle cy={72} r={60} />

      {/* Ghost list card — three muted rows, the results that aren't there. */}
      <rect x="30" y="28" width="88" height="88" rx="10" className="fill-white dark:fill-[#232E3F]" />
      <rect
        x="30"
        y="28"
        width="88"
        height="88"
        rx="10"
        className="stroke-[#E2EAF8] dark:stroke-[#3A4A63]"
        strokeWidth="2"
      />
      {[46, 66, 86].map((y, i) => (
        <g key={y}>
          <rect x="42" y={y - 7} width="14" height="14" rx="4" className="fill-[#EAF1FB] dark:fill-[#2C394E]" />
          <rect
            x="62"
            y={y - 3}
            width={i === 2 ? 28 : 44}
            height="6"
            rx="3"
            className="fill-[#D8E4F6] dark:fill-[#3A4A63]"
          />
        </g>
      ))}

      {/* The lens — empty glass: magnifying nothing. */}
      <circle cx="136" cy="74" r="27" className="fill-white/90 dark:fill-[#232E3F]/90" />
      <circle cx="136" cy="74" r="27" className="stroke-[#2E62E9]" strokeWidth="6" />
      <circle cx="136" cy="74" r="19" className="fill-[#EAF2FD] opacity-70 dark:fill-[#1E2A3C]" />
      <path
        d="M156 94l15 15"
        className="stroke-[#2E62E9]"
        strokeWidth="9"
        strokeLinecap="round"
      />

      {/* X badge — the no-match mark (BriefcaseXGlyph's badge, soloed). */}
      <circle cx="166" cy="40" r="10" className="fill-white dark:fill-[#232E3F]" />
      <circle cx="166" cy="40" r="10" className="stroke-[#2E62E9]" strokeWidth="3.5" />
      <path
        d="M162.6 36.6l6.8 6.8M169.4 36.6l-6.8 6.8"
        className="stroke-[#2E62E9]"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* The front page's floating "?" — borrowed from EmptyBoardScene. */}
      <text
        x="24"
        y="34"
        className="fill-[#2E62E9] font-sans text-[26px] font-extrabold"
      >
        ?
      </text>

      {/* soft dots */}
      <circle cx="20" cy="98" r="3" fill="#AECBF5" className="dark:fill-[#3A4E79]" />
      <circle cx="176" cy="112" r="4" fill="#C9DDF6" className="dark:fill-[#33456B]" />
    </svg>
  );
}

// ── BriefcaseArt ─────────────────────────────────────────────────────────────
// "Select a position" — the briefcase sitting inside a dashed selection ring
// with a pointer cursor: pick one, the marquee is waiting.

export function BriefcaseArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 200 140"
      fill="none"
      role="presentation"
      className={cn("h-auto w-44 sm:w-52", className)}
      aria-hidden="true"
    >
      <SkyCircle cy={74} r={58} />
      <Sparks />

      {/* Dashed selection ring — the marquee around the choice. */}
      <rect
        x="48"
        y="42"
        width="104"
        height="86"
        rx="14"
        className="stroke-[#8FB3F1] dark:stroke-[#5F7FBF]"
        strokeWidth="2.5"
        strokeDasharray="7 7"
        strokeLinecap="round"
      />

      {/* Briefcase — handle, filled body, latch (EmptyBoardScene's suitcase). */}
      <path
        d="M84 62v-6a8 8 0 0 1 8-8h16a8 8 0 0 1 8 8v6"
        className="stroke-[#2E62E9]"
        strokeWidth="5.5"
        strokeLinecap="round"
        fill="none"
      />
      <rect x="58" y="62" width="84" height="52" rx="10" className="fill-[#3D6CE7] dark:fill-[#2E62E9]" />
      <path d="M58 82h84" className="stroke-[#2E62E9] dark:stroke-[#1B3FA8]" strokeWidth="3" />
      <rect x="92" y="76" width="16" height="12" rx="3" className="fill-[#AECBF5] dark:fill-[#8FB3F1]" />

      {/* Pointer cursor — landing on the marquee's corner. */}
      <g transform="translate(150 96) scale(1.5)">
        <path
          d="M0 0v17l4.6-3.7 2.6 5.7 3.1-1.4-2.6-5.6H14z"
          className="fill-white dark:fill-[#232E3F]"
        />
        <path
          d="M0 0v17l4.6-3.7 2.6 5.7 3.1-1.4-2.6-5.6H14z"
          className="stroke-[#17244B] dark:stroke-[#C9DDF6]"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
