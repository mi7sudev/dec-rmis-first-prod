"use client";
// beui.dev/components/motion/drawer — vendored 2026-10-21 (registry CLI
// unreachable in the sandbox; source supplied verbatim by the user).
// Transitive deps all vendored/present: @/lib/ease (EASE_OUT, SPRING_PANEL),
// @/lib/hooks/use-focus-trap, @/lib/presence-gate, @/lib/utils (cn).

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { EASE_OUT, SPRING_PANEL } from "@/lib/ease";
import { useFocusTrap } from "@/lib/hooks/use-focus-trap";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/overlay-scroll-lock";
import { PresenceGate } from "@/lib/presence-gate";
import { cn } from "@/lib/utils";

export interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  side?: "left" | "right";
  children: ReactNode;
  /** Class for the panel surface. */
  className?: string;
  /** Class for the backdrop. */
  backdropClassName?: string;
  ariaLabel?: string;
  /** Close when the backdrop is clicked or Escape is pressed. Default true. */
  dismissable?: boolean;
}

export function Drawer({
  open,
  onOpenChange,
  side = "right",
  children,
  className,
  backdropClassName,
  ariaLabel,
  dismissable = true,
}: DrawerProps) {
  const reduce = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);

  // Portal to <body> — the layers below are position:fixed, but this component
  // is routinely mounted INSIDE transformed scroll containers (the mobile
  // workspace renders views under the PullToRefresh wrapper, whose content
  // carries will-change:transform plus a live motion `y`). Per spec such
  // ancestors become the CONTAINING BLOCK for fixed descendants, so without
  // the portal the panel would inset against the scroller box — starting
  // below the navy top bar and never scrimming the chrome — while the lg+
  // branch (no scroller wrapper) got true viewport-level behavior. That
  // desktop-vs-mobile gap is exactly what the portal removes: both siblings
  // land in the root stacking context, one full-viewport backdrop over every
  // chrome layer (mobile top bar z-40, floating tab bar z-40) and one
  // full-height edge sheet, IDENTICAL on both breakpoints. (The mounted gate
  // only guards SSR/prerender — content renders strictly after a user
  // interaction opens the drawer, so gating costs nothing visually.)
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Focus moves into the panel on open, Tab stays inside it, and focus returns
  // to the opener on close.
  useFocusTrap(open, panelRef, {
    onEscape: dismissable ? () => onOpenChange(false) : undefined,
  });

  useEffect(() => {
    if (!open) return;
    // Shared reference-counted lock (lib/overlay-scroll-lock) — the old
    // snapshot-restore deadlocks when a drawer stacks over another overlay
    // (or is stacked OVER): the restore can land out of order and wedge
    // "hidden" with nothing open, or unlock under an overlay that still is.
    lockBodyScroll();
    return () => {
      unlockBodyScroll();
    };
  }, [open]);

  const offscreen = side === "right" ? "100%" : "-100%";

  // Two fixed siblings, no wrapper: the backdrop spans the viewport edges but
  // paints the scrim, and the panel is inset off one side and paints its own
  // surface, so neither is a transparent edge-spanning layer. Both hang off
  // `PresenceGate`, so interaction releases in the same commit that starts the
  // exit rather than when it ends. Portaled to <body> (see the mounted gate
  // above) so `fixed` always resolves against the viewport.
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open ? (
        <PresenceGate key="backdrop">
          {({ gate }) => (
            <motion.button
              type="button"
              aria-label="Close"
              // Outside the panel, so the focus trap never lands on it; it is
              // a pointer target only.
              tabIndex={-1}
              onClick={() => dismissable && onOpenChange(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: EASE_OUT }}
              {...gate}
              className={cn(
                "fixed inset-0 z-50 h-full w-full cursor-default bg-black/40 backdrop-blur-sm",
                backdropClassName,
              )}
            />
          )}
        </PresenceGate>
      ) : null}
      {open ? (
        <PresenceGate key="panel">
          {({ gate }) => (
            <motion.div
              ref={panelRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={ariaLabel}
              initial={reduce ? { opacity: 0 } : { x: offscreen }}
              animate={reduce ? { opacity: 1 } : { x: 0 }}
              exit={reduce ? { opacity: 0 } : { x: offscreen }}
              transition={
                reduce ? { duration: 0.2, ease: EASE_OUT } : SPRING_PANEL
              }
              {...gate}
              className={cn(
                "fixed inset-y-0 z-50 flex w-80 max-w-[85vw] flex-col bg-background shadow-2xl outline-none",
                side === "right"
                  ? "right-0 border-l border-border"
                  : "left-0 border-r border-border",
                className,
              )}
            >
              {children}
            </motion.div>
          )}
        </PresenceGate>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
