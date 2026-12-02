"use client";

// ============================================================================
// RMIS — Global error boundary (audit 2026-10-22): last-resort catch for
// errors thrown OUTSIDE the route tree (layout/provider failures). Owns its
// own <html> so it renders even when the root layout crashed. A reload is
// the only recovery when the shell itself is broken.
// The auto-reload budget is machine #27 — its law lives in
// src/lib/use-auto-recovery.ts (shared with error.tsx, which resets the
// route on the same contract with its own named window).
// ============================================================================

import { useAutoRecovery } from "@/lib/use-auto-recovery";

// Same breaker as route error.tsx, with the deliberate slower cadence: at
// most 2 auto reloads per 60 s window so a deterministic crash cannot turn
// into an infinite reload loop, and a full shell reload (the expensive,
// disruptive move) paces itself rather than firing at the route-level rate.
const AUTO_RELOAD_KEY = "rmis.global-error-reload";
const AUTO_RELOAD_WINDOW_MS = 60_000;
const AUTO_RELOAD_MAX = 2;
const AUTO_RELOAD_DELAY_MS = 2_000;

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { autoPending } = useAutoRecovery({
    error,
    storageKey: AUTO_RELOAD_KEY,
    windowMs: AUTO_RELOAD_WINDOW_MS,
    maxAttempts: AUTO_RELOAD_MAX,
    delayMs: AUTO_RELOAD_DELAY_MS,
    recover: () => window.location.reload(),
    onError: (e) => console.error("[RMIS] Global render error:", e),
  });

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          fontFamily: "system-ui, sans-serif",
          background: "#fafaf9",
          color: "#1f2025",
          padding: 24,
          textAlign: "center",
        }}
      >
        <h1 style={{ fontSize: 20, fontWeight: 500, margin: 0 }}>
          RMIS could not start
        </h1>
        <p style={{ fontSize: 14, color: "#6b6a76", maxWidth: 420, lineHeight: 1.6 }}>
          A critical error prevented the application shell from loading. Reload
          the page — if the problem persists, contact the system administrator
          {error.digest ? ` and quote reference ${error.digest}` : ""}.
        </p>
        {autoPending ? (
          <p style={{ fontSize: 12, color: "#6b6a76", margin: 0 }}>
            Reloading automatically…
          </p>
        ) : null}
        <button
          type="button"
          onClick={reset}
          style={{
            minHeight: 44,
            padding: "10px 24px",
            borderRadius: 999,
            border: "none",
            background: "#1f2025",
            color: "#fff",
            fontSize: 14,
            cursor: "pointer",
          }}
        >
          Reload
        </button>
      </body>
    </html>
  );
}
