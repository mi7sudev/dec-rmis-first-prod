// ============================================================================
// RMIS — the empty-board scene, ORIGINAL-IMAGE PASS (2026-11-30).
// USER DIRECTIVE — "THIS IS THE ORIGINAL IMAGE FOR THE FRONTPAGE": the
// operator-supplied artwork (upload/frontpagebg.png → public/frontpagebg.png,
// 1672×941) IS the law — the hand-drawn vector recreation retires wholesale
// and the scene card renders the ORIGINAL illustration pixel-for-pixel: the
// seated woman (hand at chin) on the white blocks with plant + magnifier,
// the speech bubble (briefcase + X badge + sparks), the browser-window mock
// (three dots · briefcase + prohibition badge · "No open positions right
// now" · "Please check back for future openings." · two skeleton bars), and
// the standing man scratching his head under the floating question mark —
// exactly as supplied, with none of the drift a redraw can introduce.
//
// One <img> inside the same rounded white card means the whole cast scales
// TOGETHER at every viewport by construction (the wrapper grows 384 → 560 →
// 680px from sm/lg up; the card's own rounded corners clip the artwork). The
// sr-only copy keeps the message screen-reader readable. Dark mode keeps the
// near-white panel + ring (the artwork is a light-canvas illustration).
// Pure presentation — no hooks, no data.
// ============================================================================

import { cn } from "@/lib/utils";

export function EmptyBoardScene({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[24px] bg-white shadow-[0_22px_50px_rgba(30,54,102,0.12)] dark:bg-[#F7FAFF] dark:shadow-none dark:ring-1 dark:ring-white/10",
        className,
      )}
    >
      {/* The operator's original artwork — the white canvas is baked into the
          image, so it fills the card edge-to-edge (w-full, natural 16:9). */}
      <img
        src="/frontpagebg.png"
        alt=""
        aria-hidden="true"
        draggable={false}
        className="block h-auto w-full select-none"
      />
      <span className="sr-only">
        No open positions right now. Please check back for future openings.
      </span>
    </div>
  );
}

export default EmptyBoardScene;
