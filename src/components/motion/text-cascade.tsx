"use client";

// ============================================================================
// RMIS — TextCascade (beui.dev text-cascade registry, MIT).
// Letter-by-letter slot roll for standalone text: when `text` changes, the
// old letters drop away as the new ones land, left to right. Reduced-motion
// safe — the cascade collapses to a snap swap under prefers-reduced-motion.
// Restored 2026-11-30 (user directive): powers the mobile header's
// Sign in ⇄ Contact CTA cycler in shell/site-header.tsx.
// ============================================================================

import { ActionSwapText } from "./action-swap";

export interface TextCascadeProps {
  /** Current text. Changing it cascades the letters to the new value. */
  text: string;
  /** Classes merged onto the root element. */
  className?: string;
}

/**
 * Letter-by-letter slot roll for standalone text - the old letters drop away
 * as the new ones land, left to right. Same motion as the action-swap
 * cascade variant, with a text-first API.
 */
export function TextCascade({ text, className }: TextCascadeProps) {
  return (
    <ActionSwapText value={text} animation="cascade" className={className}>
      {text}
    </ActionSwapText>
  );
}
