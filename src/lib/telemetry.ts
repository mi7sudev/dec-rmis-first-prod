// ============================================================================
// RMIS — Request telemetry (Phase 1: reliable telemetry, 2026-11-25).
//
// ONE AsyncLocalStorage context per HTTP request, created by handleApi
// (lib/api.ts) and read by auditLog (lib/audit.ts) — so EVERY audit event
// written anywhere inside a request automatically carries the full
// attribution bundle without any call site passing it by hand:
//
//   requestId       one UUID per HTTP request — the correlation key that
//                   ties every audit event one request produced together.
//   sourceIp        the ORIGINAL client IP through trusted proxy infra
//                   (CF-Connecting-IP when the request verifiably traversed
//                   our Cloudflare edge — see the trust contract below).
//   edgeIp          the hop OUR edge observed (last x-forwarded-for entry) —
//                   the CDN edge / reverse proxy, never presented as the
//                   client.
//   forwardedChain  the FULL x-forwarded-for chain verbatim, for forensics.
//                   Never used for attribution decisions (client-supplied
//                   entries are attacker-writable).
//   userAgent       attacker tooling fingerprint.
//   sessionId       sha256 prefix of the session token — correlates an
//                   attacker's requests without ever storing the token.
//
// TRUST CONTRACT (lib reviewer directive — never blindly trust forwarding
// headers): CF-Connecting-IP is authoritative ONLY when the request shows
// corroborating evidence that OUR Cloudflare proxy handled it (CF-Ray set +
// CF-Connecting-IP present). Cloudflare overwrites that header at ingress,
// so a client-sent copy through CF is stripped. A direct-to-origin request
// can still forge all CF headers — the durable fix is origin firewalling to
// Cloudflare ranges (DEPLOYMENT.md runbook); the corroboration check here
// narrows the window to that one misconfiguration.
// ============================================================================

import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";

export type RequestTelemetry = {
  requestId: string;
  sourceIp: string;
  edgeIp: string | null;
  forwardedChain: string | null;
  userAgent: string | null;
  sessionId: string | null;
};

const telemetryStorage = new AsyncLocalStorage<RequestTelemetry>();

/** The telemetry of the request currently being handled (null outside one). */
export function getRequestTelemetry(): RequestTelemetry | null {
  return telemetryStorage.getStore() ?? null;
}

/** Stable, non-reversible session fingerprint — correlates requests from one
 *  session across the audit trail without storing the token itself. */
export function sessionFingerprint(token: string): string {
  return createHash("sha256").update(token).digest("hex").slice(0, 16);
}

function sessionFingerprintFrom(req: Request): string | null {
  const cookie = req.headers.get("cookie");
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === "next-auth.session-token" && rest.length > 0) {
      const token = rest.join("=");
      return token ? sessionFingerprint(token) : null;
    }
  }
  return null;
}

export type Attribution = {
  sourceIp: string;
  edgeIp: string | null;
  forwardedChain: string | null;
  userAgent: string | null;
};

/**
 * Full attribution bundle for a request. The audit writers (and the
 * rate-limit buckets) take sourceIp from here; edgeIp/forwardedChain are
 * FORENSIC ONLY — they identify our own edge hops, never the client.
 */
export function getAttribution(req: Request): Attribution {
  const chain = req.headers.get("x-forwarded-for");
  const parts = chain ? chain.split(",").map((s) => s.trim()).filter(Boolean) : [];
  const edgeIp = parts.length > 0 ? parts[parts.length - 1] : null;
  const userAgent = req.headers.get("user-agent")?.slice(0, 300) || null;

  // Trust contract (see header): CF-Connecting-IP only with CF corroboration.
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  const cfRay = req.headers.get("cf-ray")?.trim();
  if (cfIp && cfRay) {
    return { sourceIp: cfIp, edgeIp, forwardedChain: chain, userAgent };
  }

  // No verified edge proxy: the LAST XFF entry is the spoof-resistant
  // fallback (first entries are client-writable), then x-real-ip.
  if (parts.length > 0) {
    return { sourceIp: parts[parts.length - 1], edgeIp, forwardedChain: chain, userAgent };
  }
  return {
    sourceIp: req.headers.get("x-real-ip") || "unknown",
    edgeIp,
    forwardedChain: chain,
    userAgent,
  };
}

/** Build the per-request telemetry context (called once in handleApi). */
export function buildRequestTelemetry(req: Request | undefined): RequestTelemetry | null {
  if (!req) return null;
  const attribution = getAttribution(req);
  return {
    requestId: randomUUID(),
    sourceIp: attribution.sourceIp,
    edgeIp: attribution.edgeIp,
    forwardedChain: attribution.forwardedChain,
    userAgent: attribution.userAgent,
    sessionId: sessionFingerprintFrom(req),
  };
}

/** Run `fn` with `telemetry` as the request context. */
export function runWithTelemetry<T>(telemetry: RequestTelemetry | null, fn: () => Promise<T>): Promise<T> {
  if (!telemetry) return fn();
  return telemetryStorage.run(telemetry, fn);
}
