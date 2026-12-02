// ============================================================================
// RMIS — audit-hub emission (2026-11-25 realtime pass).
//
// The write side of the audit trail's live fan-out: after auditLog() lands a
// row, this helper POSTs a tiny notification frame to the audit-hub mini
// service (mini-services/audit-hub, loopback :3004/emit), which broadcasts
// `audit:new` to every connected console — the dashboard's compact Audit Log
// and the Settings main ledger refetch instantly (user QA: "make those table
// realtime or live ... so that i can just leave my screen open looking at it
// without needing to refresh").
//
// Delivery contract: BEST-EFFORT, never awaited by the caller, never throws.
// A hub outage must not delay or fail an audit write (the write itself is
// fire-and-forget and must never break its operation — spec §11); the
// consoles' 30s/60s silent polls + socket reconnection catch-up cover the
// gap. The frame carries identifying fields only (id/action/actor/role/ip) —
// the real row is always refetched from the session-gated API.
// ============================================================================

/** The notification frame — deliberately small; consoles use it as a
 *  refetch hint (and a new-row flash key), never as the row itself. */
export type AuditHubFrame = {
  id?: number;
  action?: string;
  userLabel?: string | null;
  userRole?: string | null;
  ipAddress?: string | null;
  at?: string;
};

// Standalone/intranet deployments move the hub off 3003/3004 (a second RMIS
// instance on the same VM must not collide) — point this at the matching
// emit port, e.g. AUDIT_HUB_EMIT_URL=http://127.0.0.1:3104/emit.
const HUB_EMIT_URL = process.env.AUDIT_HUB_EMIT_URL || "http://127.0.0.1:3004/emit";

export function emitAuditEvent(frame: AuditHubFrame): void {
  void (async () => {
    try {
      await fetch(HUB_EMIT_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event: "audit:new", payload: frame }),
        // A hub hiccup may never hold the write path: 700ms ceiling, swallow.
        signal: AbortSignal.timeout(700),
      });
    } catch {
      // best-effort by contract — hub down, timeout, whatever: the polls and
      // the socket's reconnect catch-up keep the consoles honest.
    }
  })();
}
