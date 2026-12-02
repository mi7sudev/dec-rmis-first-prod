"use client";

// ============================================================================
// RMIS — Shared enterprise auth furniture (sign-in, sign-up, reset password).
//
// The brand-name source of truth: the lockup constants every shell and auth
// header prints. Reusable pieces, one anatomy, so the family never drifts:
//
//   · RMIS_FULL_NAME — the complete system name, one source of truth shared
//     by the shells' brand lockups.
//
// RETIRED (QA 2026-10-21, user directive): AuthMobileLockup — the compact
// seal + system-name lockup that headed the form column below lg. With the
// sticky PublicShell header on screen it printed the brand twice, so every
// auth view dropped it (the lg+ AuthBrandPanel letterhead stays).
//
// RETIRED (2026-11-27, user directive): AuthSecureStrip — the
// government-portal trust strip that sat under every auth card
// ("Official government information system. Authorized use only — access is
// recorded and audited for security."). All three auth views dropped it;
// the authorized-use / audit posture remains enforced server-side and is
// communicated by the Security Enforcement Notice when a source is blocked.
//
// Presentation only — no state, no handlers.
// ============================================================================

/** The complete system name — one source of truth for every lockup.
    Official form carries the acronym in parentheses (user QA). */
export const RMIS_FULL_NAME = "Recruitment Management Information System (RMIS)";

/** The compact wordmark — "RMIS" alone, for surface-constrained brand rows
    (the desktop nav rail brand; user QA 2026-11: the rail shows the
    two-emblem plate and the wordmark only, not the 48-character title). */
export const RMIS_WORDMARK = "RMIS";

/** The mobile two-line brand lockup (user QA, mobile-only pass): the official
    title breaks after "Recruitment Management" so every header prints
      Recruitment Management
      Information System (RMIS)
    regardless of how much right-cluster room the bar has (the sign-in view
    hides its own pill, which used to let the title drift onto one line).
    Derived from RMIS_FULL_NAME — the name stays single-sourced. */
export const RMIS_MOBILE_NAME_LINES: readonly [string, string] = (() => {
  const at = RMIS_FULL_NAME.indexOf("Information");
  return [RMIS_FULL_NAME.slice(0, at).trim(), RMIS_FULL_NAME.slice(at)];
})();
