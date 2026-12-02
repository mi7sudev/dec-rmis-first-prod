"use client";

// ============================================================================
// RMIS — Applicant home loading skeleton. Extracted verbatim from
// applicant-home.tsx (architecture candidate ⑥).
// ============================================================================

// Mirrors the layout at both breakpoints: phones see the compact banner +
// applications list; lg+ sees [natural-height hero + CAREERS heading |
// announcements card stack] — the reference mock's exact-replica row — then
// the headerless jobs board.

export function HomeSkeleton() {
  return (
    <div className="space-y-6">
      <div className="skel h-52 rounded-3xl lg:hidden" />
      <div className="hidden lg:grid lg:grid-cols-[7.5fr_4.5fr] lg:gap-8">
        <div className="min-w-0 space-y-7">
          <div className="skel h-[258px] rounded-3xl" />
          <div className="space-y-2.5">
            <div className="skel h-3 w-16" />
            <div className="skel h-7 w-64" />
            <div className="skel h-4 w-80" />
          </div>
        </div>
        <div className="min-w-0">
          {/* 2026-11-24 — the right cell is the Announcements rail now; the
              skeleton mirrors its per-announcement card stack (two full
              compact cards at the row's height). */}
          <div className="flex flex-col gap-2 overflow-hidden">
            <div className="skel h-[194px] rounded-2xl" />
            <div className="skel h-[194px] rounded-2xl" />
            <div className="skel h-14 rounded-2xl" />
          </div>
        </div>
      </div>
      <div className="space-y-4 lg:hidden">
        <div className="skel h-6 w-40" />
        {[0, 1].map((i) => (
          <div key={i} className="skel h-56" />
        ))}
      </div>
    </div>
  );
}
