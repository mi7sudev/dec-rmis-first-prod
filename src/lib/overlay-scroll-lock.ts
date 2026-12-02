// ============================================================================
// RMIS — THE body scroll lock (law module; 2026-11-26 gap-audit pass).
//
// Reference-counted across ALL open overlay hosts (modals, drawers, zen
// boards, mobile sheets). The old per-component snapshot-restore ("remember
// overflow, put it back on cleanup") DEADLOCKS when overlay kinds stack:
// every layer snapshots the "hidden" set by the layer beneath it, and when
// two layers close in the same commit (both listen for Escape on window)
// the inner restore can land AFTER the outer one — wedging
// `body.overflow = hidden` with no overlay left open, or releasing the lock
// under an overlay that is still open. Task 60 fixed exactly this inside
// center-morph-modal; the 2026-11-26 audit found the snapshot pattern still
// alive in three other hosts (drawer, the audit zen board, the posting
// detail sheet) and moved them all onto THIS module — the wedge is no
// longer representable anywhere.
//
// With the counter, the lock lifts exactly once, when the LAST host
// unlocks. The one trade-off (deliberate, recorded in the atlas): an exotic
// inline `body.style.overflow` someone set before the first lock is not
// restored — every host in this codebase only ever sets "" or "hidden", so
// nothing in practice relies on that value.
// ============================================================================

let lockCount = 0;

/** Acquire the shared lock. Every overlay open effect calls this; it must
 *  be paired with exactly one unlockBodyScroll() in the effect cleanup. */
export function lockBodyScroll(): void {
  lockCount += 1;
  document.body.style.overflow = "hidden";
}

/** Release one acquisition. The lock lifts (and stays lifted) only when the
 *  last host releases — closing order between stacked overlays is
 *  irrelevant, which is the whole point. */
export function unlockBodyScroll(): void {
  lockCount -= 1;
  if (lockCount <= 0) {
    lockCount = 0;
    document.body.style.overflow = "";
  }
}
