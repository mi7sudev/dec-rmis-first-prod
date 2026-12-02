"use client";

// ============================================================================
// RMIS — the ONE audit-live hook (2026-11-25 realtime pass).
//
// Subscribes a console to the audit trail's realtime fan-out: the audit-hub
// mini service (mini-services/audit-hub, socket.io :3003 behind the Caddy
// gateway) broadcasts `audit:new` the instant lib/audit lands a row; this
// hook turns each frame into a DEBOUNCED loader call, so a brute-force
// storm (dozens of LOGIN_FAILED rows a second) coalesces into one refetch.
//
// Contract with the caller's loader (mirrors useSilentPoll):
//   • the loader is read through a ref — unstable (inline) or
//     filter-dependent loaders never re-arm the socket;
//   • the hook refires the loader on RECONNECT (a dropped socket's missed
//     frames are one catch-up refetch away);
//   • `live` is the connection truth for the console's Live chip — a gray
//     "Reconnecting" chip beats a green lie.
//
// Transport: io("/?XTransformPort=3003") — relative URL, gateway-forwarded;
// websocket-first with the polling fallback the demo ships. One socket per
// hook instance (the two audit surfaces never mount together); dev Strict
// Mode double-mounts are handled by the cleanup disconnect.
// ============================================================================

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

export type AuditLiveFrame = {
  id?: number;
  action?: string;
  at?: string;
};

export function useAuditLive(
  /** Loader called (debounced) on every broadcast, and once on reconnect. */
  onEvent: () => void,
  opts: {
    /** Default true. False closes the socket without unmounting the hook. */
    enabled?: boolean;
    /** Debounce window for event bursts (ms). Default 400. */
    debounceMs?: number;
  } = {}
) {
  const { enabled = true, debounceMs = 400 } = opts;
  const [live, setLive] = useState(false);
  const [lastFrame, setLastFrame] = useState<AuditLiveFrame | null>(null);
  const loaderRef = useRef(onEvent);
  useEffect(() => {
    loaderRef.current = onEvent;
  });

  useEffect(() => {
    if (!enabled) {
      setLive(false);
      return;
    }
    // Deployment-aware transport. Two forms:
    //   · sandbox/preview (default) — the Caddy gateway contract: relative URL,
    //     the gateway reads XTransformPort and forwards to the hub's :3003.
    //   · standalone/intranet deployments (the office test box) — set
    //     NEXT_PUBLIC_AUDIT_HUB_PORT=<hub port> (e.g. 3103) and the socket
    //     connects same-host directly; the hub serves engine path "/" which
    //     matches every request path, so the client's default /socket.io
    //     still lands. CORS on the hub is wide-open (frames carry ids/actions
    //     only — the real rows are refetched from the session-gated API).
    const hubPort = process.env.NEXT_PUBLIC_AUDIT_HUB_PORT;
    const socket: Socket = io(
      hubPort
        ? `${window.location.protocol}//${window.location.hostname}:${hubPort}`
        : "/?XTransformPort=3003",
      {
        transports: ["websocket", "polling"],
        forceNew: true,
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 10000,
        timeout: 10000,
      }
    );

    let timer = 0;
    const schedule = () => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        loaderRef.current();
      }, debounceMs);
    };

    const onConnect = () => {
      setLive(true);
      // Catch-up: everything missed while disconnected arrives as ONE refetch.
      schedule();
    };
    const onDisconnect = () => setLive(false);
    const onFrame = (frame: AuditLiveFrame | null) => {
      setLastFrame(frame ?? null);
      schedule();
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("audit:new", onFrame);

    return () => {
      if (timer) window.clearTimeout(timer);
      socket.disconnect();
    };
  }, [enabled, debounceMs]);

  return { live, lastFrame };
}
