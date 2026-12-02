"use client";

// ============================================================================
// RMIS — the maintenance takeover (2026-11-25; enterprise-minimal register).
// Rendered by the Router gate in app/page.tsx for every session that is not
// ADMIN while the flag is on AND the tab is on the PUBLIC applicant door (the
// employee door — the intranet console — keeps operating, which is where
// administrators and evaluators sign in; the takeover itself therefore
// carries NO staff affordance). Design: the OLD RMIS gradient blue canvas
// (user directive 2026-11-26 — bg-workspace wash + .workspace-canvas gradient
// and the WavesBackdrop SVG sweeping the lower edge), one centered column,
// the official emblem lockup, a static readable heading and the admin's
// optional custom notice — no glitch layers, no decorative motion (the
// former scramble heading and chromatic ghosts were redundant animation; the
// quiet hairline progress strip below stays as the single calm signal).
// TWO-EMBLEM LOCKUP (user directive 2026-12-01): the takeover's single
// MIRDC mark is replaced by the header's complete two-logo composition
// (DOST quatrefoil + MIRDC gear-crest seal — /MIRDC-header-logo.png, the
// exact artwork the header lockup renders at every breakpoint).
// Reduced-motion and motion users read the identical static screen. The
// footer is the standard site footer (shell/footer.tsx).
// Locked-out users recover automatically: the flag store
// (lib/maintenance-client.ts) polls the public status endpoint every 30s and
// the Router gate releases them the moment the admin reopens.
// ============================================================================

import { motion } from "framer-motion";
import { Footer } from "@/components/shell/footer";
import { WavesBackdrop } from "@/components/shell/waves-backdrop";

const HEADING_TEXT = "Under maintenance";

export default function MaintenanceScreen({ message }: { message?: string | null }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-workspace workspace-canvas">
      <WavesBackdrop />
      <main className="relative flex flex-1 items-center justify-center px-6 py-16">
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="w-full max-w-2xl text-center"
        >
          {/* Official two-emblem lockup (2026-12-01 directive) — the header's
              COMPLETE two-logo composition (DOST quatrefoil + MIRDC
              gear-crest seal) instead of the single MIRDC mark. Same artwork
              file the header lockup renders; sized a touch smaller than the
              old lone mark so the wider two-emblem plate keeps the column's
              quiet register. */}
          <img
            src="/MIRDC-header-logo.png"
            alt="DOST-MIRDC emblems"
            className="mx-auto h-12 w-auto opacity-90 sm:h-14"
            draggable={false}
          />

          <p className="eyebrow mt-10">System notice</p>

          {/* Static readable heading — the enterprise voice (600 weight,
              neutral ink, tight tracking). No scramble, no ghost layers. */}
          <h1 className="section-heading mt-4 font-display text-4xl leading-tight sm:text-5xl">
            {HEADING_TEXT}
          </h1>

          {message ? (
            <p className="mx-auto mt-5 max-w-sm text-sm leading-relaxed text-stone">
              {message}
            </p>
          ) : null}

          {/* The single slow hairline — progress without a spinner cliché. */}
          <div className="mx-auto mt-10 h-px w-44 overflow-hidden rounded-full bg-ink/10">
            <motion.div
              className="h-full w-1/3 rounded-full bg-ink/40"
              initial={{ x: "-120%" }}
              animate={{ x: "340%" }}
              transition={{ duration: 2.2, ease: "easeInOut", repeat: Infinity, repeatDelay: 0.4 }}
            />
          </div>
        </motion.div>
      </main>

      {/* The standard site footer — the takeover is a public surface like any
          other (GovPH seal watermark, DPA notice, RMIS eyebrow). mt-auto in
          the footer keeps it pinned on short viewports. */}
      <Footer />
    </div>
  );
}
