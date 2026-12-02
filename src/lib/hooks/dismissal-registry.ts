"use client";

// ============================================================================
// RMIS — shared dismissal-scope registry (machine pass 2026-11-19).
//
// ONE Escape press must close ONE layer — the topmost. Before this registry
// existed, ~10 window/document keydown listeners (center-morph-modal, select,
// select-morph, popover-morph, table-menu, expandable-tabs, combobox, the job
// sheet, the drawer's focus trap) coexisted with Radix's own DismissableLayer
// stack, and every one of them fired on the same press: Escape inside a
// select opened over a dialog closed BOTH the select and the dialog; the
// z-[110] Radix confirm tier opened above a z-[100] dialog closed BOTH.
//
// Contract: any overlay that self-dismisses on Escape/outside calls
// `useDismissalScope(active)` while it is open and consults the returned
// `isTopmost()` before closing. Registration order is stacking order — each
// mount bumps a sequence counter, the last mount is the top layer, and
// unmounting hands the top back to the layer beneath (exit animations
// included: the scope is released when `active` flips, not when the DOM node
// leaves). Radix layers join the same stack through a null-rendering
// participant child inside their Content (which mounts only while open), so
// the custom primitives and the Radix tier coordinate as ONE stack.
//
// Legacy escape hatch: an overlay whose scope is not registered while open
// is not part of the stack, and `isTopmost()` returns true for it — partial
// wiring can therefore never strand a layer that can no longer be dismissed;
// it merely falls back to the old uncoordinated behavior.
// ============================================================================

import { useCallback, useEffect, useRef } from "react";

/** Mount order = stacking order; the highest sequence still open is top. */
let seq = 0;
const openScopes = new Map<number, true>();

export function useDismissalScope(active: boolean) {
  const idRef = useRef(0);

  useEffect(() => {
    if (!active) return;
    const id = ++seq;
    idRef.current = id;
    openScopes.set(id, true);
    return () => {
      if (openScopes.get(id) === true) openScopes.delete(id);
      idRef.current = 0;
    };
  }, [active]);

  return useCallback(() => {
    const id = idRef.current;
    if (id === 0) return true; // not participating — legacy behavior
    let top = 0;
    for (const key of openScopes.keys()) top = key;
    return top === id;
  }, []);
}

/** Mount-only participant for Radix portals (content mounts only while the
 *  primitive is open). Render as a child of any Radix Content component. */
export function DismissalScopeParticipant() {
  useDismissalScope(true);
  return null;
}
