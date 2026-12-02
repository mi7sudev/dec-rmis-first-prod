// ============================================================================
// RMIS audit-hub — the audit trail's realtime fan-out (2026-11-25).
//
// The ONE socket.io service the audit surfaces subscribe to. The Next.js
// backend POSTs every freshly-written audit row to the emit listener
// (fire-and-forget, see src/lib/audit-hub.ts) and this hub broadcasts an
// `audit:new` frame to every connected client — the dashboard's compact
// Audit Log and the Settings' main Audit Log ledger refetch instantly, so
// an admin can leave the screen open and watch the trail arrive live
// (user QA: "so that i can just leave my screen open looking at it without
// needing to refresh").
//
// Transport contract (matches examples/websocket + the Caddy gateway):
//   · port 3003 — the socket.io endpoint; engine path "/" (Caddy forwards
//     by XTransformPort, never by path); clients connect
//     io("/?XTransformPort=3003"); CORS wide open — the gateway is the
//     only ingress. Standalone/intranet deployments move BOTH ports via
//     AUDIT_HUB_SOCKET_PORT / AUDIT_HUB_EMIT_PORT (e.g. 3103/3104 for the
//     second RMIS instance) — the client then connects directly via
//     NEXT_PUBLIC_AUDIT_HUB_PORT (engine path "/" matches every request
//     path, so no gateway is needed).
//   · port 3004 (loopback-only) — the PLAIN-HTTP emit listener. It must be
//     a second server because engine.io owns every request on the socket
//     path "/" — a co-routed /emit would never be reached.
//
// Emission contract: POST :3004/emit { event?, payload? } → io.emit(event
// ?? "audit:new", payload). No auth: the listener binds loopback only,
// carries no PII of its own (payloads are ids/actions — the client
// refetches the real rows from the session-gated API), and a forged frame
// could only trigger a refetch.
// ============================================================================

import { createServer } from "http";
import { Server } from "socket.io";

// ── Port 3003 — the client-facing socket.io endpoint ────────────────────────

const io = new Server({ path: "/", cors: { origin: "*", methods: ["GET", "POST"] } });

io.on("connection", (socket) => {
  console.log(`[audit-hub] client connected: ${socket.id} (total ${io.engine.clientsCount})`);
  socket.on("disconnect", (reason) => {
    console.log(`[audit-hub] client ${socket.id} disconnected: ${reason} (total ${io.engine.clientsCount})`);
  });
  socket.on("error", (error) => {
    console.error(`[audit-hub] socket error (${socket.id}):`, error);
  });
});

// socket.io attaches to a bare Node server on its engine path ("/" — DO NOT
// change it, Caddy + the client contract both speak it).
const ioServer = createServer();
io.attach(ioServer, { path: "/", cors: { origin: "*", methods: ["GET", "POST"] } });
const SOCKET_PORT = Number(process.env.AUDIT_HUB_SOCKET_PORT) || 3003;
ioServer.listen(SOCKET_PORT, () => {
  console.log(`[audit-hub] realtime fan-out running on port ${SOCKET_PORT}`);
});

// ── Port 3004 — the loopback-only emit listener (Next.js write path) ────────

function json(res: import("http").ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

const emitServer = createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    json(res, 200, { ok: true, service: "audit-hub", clients: io.engine.clientsCount });
    return;
  }
  if (req.method === "POST" && req.url === "/emit") {
    let body = "";
    let overflow = false;
    req.on("data", (chunk: Buffer) => {
      body += chunk.toString();
      if (body.length > 64 * 1024) {
        overflow = true;
        req.destroy();
      }
    });
    req.on("end", () => {
      if (overflow) return;
      try {
        const parsed = JSON.parse(body || "{}") as { event?: string; payload?: unknown };
        const event = typeof parsed.event === "string" && parsed.event ? parsed.event : "audit:new";
        io.emit(event, parsed.payload ?? null);
        json(res, 200, { ok: true, clients: io.engine.clientsCount });
      } catch {
        json(res, 400, { ok: false, error: "bad json" });
      }
    });
    return;
  }
  json(res, 404, { ok: false, error: "not found" });
});

const EMIT_PORT = Number(process.env.AUDIT_HUB_EMIT_PORT) || 3004;
emitServer.listen(EMIT_PORT, "127.0.0.1", () => {
  console.log(`[audit-hub] emit listener on 127.0.0.1:${EMIT_PORT} (loopback only)`);
});

process.on("SIGTERM", () => {
  console.log("[audit-hub] SIGTERM — shutting down");
  ioServer.close(() => process.exit(0));
});
process.on("SIGINT", () => {
  console.log("[audit-hub] SIGINT — shutting down");
  ioServer.close(() => process.exit(0));
});
