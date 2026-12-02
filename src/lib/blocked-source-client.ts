// ============================================================================
// RMIS — client blocked-source latch (2026-11-26).
//
// The client-side source of truth for the Phase 4 source blocklist: when the
// server's gate refuses a request with the 403 blocklist envelope (lib/api →
// lib/ip-blocklist — "Access denied for this source."), the ONE client seam
// (lib/client.ts) latches this store. Every blocked surface — the sign-in
// door's brand panel, the public frontpage board, the posting detail — reads
// the latch and renders the Security Enforcement Notice instead of the bare
// refusal copy (user directive 2026-11-26: "display the warning … to every
// blocked user").
//
// DELIBERATELY REACT-FREE: this module is imported by lib/client.ts, which
// sits on the import path of SERVER route handlers (job-meta → api/jobs).
// Any React import here would poison that server bundle (the exact reason
// lib/maintenance-client.ts is shaped the same way). The React binding lives
// in lib/use-blocked-source.ts and is imported only by client components.
//
// LATCH SEMANTICS: one-way for the tab's lifetime, by design. The blocklist
// gate runs BEFORE every handler (handleApi Phase 4), so a blocked source
// cannot read ANY endpoint — including a hypothetical recovery/status probe.
// The honest release path is the browser reload after the administrator
// lifts the block (mirrors the server's 30 s blocklist cache settling).
// ============================================================================

/** The verbatim blocklist refusal copy — the server's exact envelope string
 *  (lib/ip-blocklist.ts blockedSourceRefusal). Matched, never re-typed at
 *  call sites, so a wording change is a one-line edit here. */
export const BLOCKED_SOURCE_MESSAGE = "Access denied for this source.";

let blocked = false;

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

/** Latch the blocked state (idempotent) — called from the apiFetch/apiUpload
 *  seam the moment a blocklist refusal arrives. */
export function markSourceBlocked(): void {
  if (blocked) return;
  blocked = true;
  emit();
}

export function isSourceBlocked(): boolean {
  return blocked;
}

/** Does this thrown error carry the blocklist refusal? Used by views that
 *  hold the message string in state (the boards' `error`). */
export function isBlockedSourceError(e: unknown): boolean {
  return e instanceof Error && e.message === BLOCKED_SOURCE_MESSAGE;
}

/** Binding primitives for lib/use-blocked-source.ts (the React hook). */
export function subscribeBlockedSource(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getBlockedSourceSnapshot(): boolean {
  return blocked;
}

/** SSR/hydration always renders the open state (never flash the notice
 *  before the client's first refused request). A STABLE module constant —
 *  React requires the server snapshot to be cached (a fresh literal per
 *  call trips the "getServerSnapshot should be cached" infinite-loop guard). */
export function getBlockedSourceServerSnapshot(): boolean {
  return false;
}
