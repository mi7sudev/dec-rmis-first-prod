// ============================================================================
// RMIS — Workspace waves backdrop, ported from the MIRDC event system
// (DesktopDashboard.tsx `WavesBackdrop`): soft institutional light-blue
// curves sweeping the lower edge of the workspace behind the panels.
// This is SVG CODE, not an image — two paths on a fixed viewBox.
//
// Full-bleed sweep (user direction 2026-11-21): the ported original anchored
// the artwork to the right 72% of the column with xMaxYMax slice, so the
// curves never reached the left edge and the slice crop terminated them at
// a hard vertical cut on every proportionally-tall viewport (desktop and
// mobile both). The backdrop now covers the whole column (inset-0) and the
// SVG stretches (preserveAspectRatio="none"): the paths span the full
// viewBox width (x 0→1100) so the waves ALWAYS run edge-to-edge — left and
// right — at any aspect ratio, with no crop line anywhere. The band stays
// bottom-anchored by construction (both paths live in the lower half of the
// viewBox and dive past its bottom edge), and the soft curves tolerate the
// stretch (flatter on wide monitors, steeper on phones) without artifacts.
//
// Layering contract (must hold — see app-shell.tsx): the backdrop is the
// FIRST child of the relative workspace column at z-0; every visible
// sibling above it (WorkspaceHeader, main, Footer) is positioned and later
// in tree order, so panels paint over the waves exactly like the reference.
// Dark mode: hidden — the pale blues belong to the light #eef4fb workspace
// only (the dark workspace #12151c would clash).
// ============================================================================

export function WavesBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 dark:hidden"
    >
      <svg
        viewBox="0 0 1100 766"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        <path
          d="M1100 470 C 900 560 760 470 560 560 C 400 632 220 600 0 780 L 1100 780 Z"
          fill="#dce9f8"
          opacity="0.55"
        />
        <path
          d="M1100 580 C 940 660 800 580 620 660 C 470 726 300 710 80 840 L 1100 840 Z"
          fill="#cfe2f6"
          opacity="0.5"
        />
      </svg>
    </div>
  );
}

export default WavesBackdrop;
