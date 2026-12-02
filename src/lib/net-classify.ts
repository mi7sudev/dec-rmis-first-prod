// ============================================================================
// RMIS — Network classification leaf (2026-11-26). The ONE module that answers
// "where did this request come from": client IP extraction (getClientIp),
// host resolution (requestHost), the two-door host allowlists, private/
// intranet source classification, and the trust/door verdicts built on them.
//
// DELIBERATELY A LEAF — it imports NOTHING from the internal graph:
//   · lib/api.ts sits on top of it (re-exports getClientIp);
//   · lib/auth.ts sits on top of it (re-exports the door helpers);
//   · lib/maintenance.ts — whose gate runs INSIDE handleApi, so its import
//     edge must stay acyclic (api → maintenance → net-classify) — reads the
//     maintenance door verdict directly from here.
//
// The maintenance door model (2026-11-26, user direction): maintenance closes
// the PUBLIC applicant door (recruitment.bakalmirdc.site); the EMPLOYEE door —
// 10.10.120.102:3000, the office intranet, loopback — keeps operating, so
// administrators and evaluators can always sign in and the operator can always
// reach the switch that reopens. The gate's verdict is isEmployeeDoor(req):
// host allowlist first, then the SOURCE IP ALONE via isIntranetSourceIp —
// deliberately NOT the INTRANET_ENFORCEMENT-gated isIntranetRequest, whose
// "off" short-circuit (sandbox/preview) would flatten every door to "employee"
// and make the takeover both undemonstrable and untestable.
// ============================================================================

/**
 * Client IP for audit/rate-limiting. Attribution order (2026-11-25 security
 * pass — the audit surface must record the ATTACKER's origin, not the CDN
 * edge):
 *   1. CF-Connecting-IP — Cloudflare overwrites this header at ingress with
 *      the true client address; a client-sent copy is stripped. The live
 *      attack log records CF edge ranges (162.158.x/172.68.x) as the actor
 *      IP without this branch, which defeats the whole "pinpoint the source"
 *      feature.
 *   2. True-Client-IP — Cloudflare/akamai legacy equivalent.
 *   3. The LAST X-Forwarded-For entry — the spoof-resistant form (same
 *      contract as the staff intranet gate): the FIRST entry is
 *      client-supplied behind any proxy, so keying the login lockout on it
 *      let an attacker rotate their identity per request and evade the
 *      IP+identifier bucket entirely.
 *   4. X-Real-IP.
 */
export function getClientIp(req: Request): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const tcIp = req.headers.get("true-client-ip")?.trim();
  if (tcIp) return tcIp;
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return req.headers.get("x-real-ip") || "unknown";
}

/** The host this request was addressed to — the LAST x-forwarded-host entry
 *  wins (the spoof-resistant form, same contract as getClientIp: the first
 *  entry is client-supplied behind any proxy chain), then the Host header.
 *  "unknown" = no proxy and no Host header at all. */
export function requestHost(req: Request): string {
  const xfh = req.headers.get("x-forwarded-host");
  if (xfh) {
    const parts = xfh.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last;
  }
  const host = req.headers.get("host");
  return host ? host.toLowerCase() : "unknown";
}

function hostAllowlist(env: string | undefined): string[] {
  return (env || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

/** Hosts served on the employee door (RMIS_INTRANET_HOSTS). */
export function isStaffHost(host: string): boolean {
  return hostAllowlist(process.env.RMIS_INTRANET_HOSTS).includes(host);
}

/** Hosts served on the public applicant door (RMIS_PUBLIC_HOSTS). */
export function isPublicHost(host: string): boolean {
  return hostAllowlist(process.env.RMIS_PUBLIC_HOSTS).includes(host);
}

/** Loopback hosts (dev boxes, same-box health probes) — trusted like the
 *  intranet: 127.0.0.1:3000, localhost:3000, [::1]:3000, *.localhost. */
export function isLoopbackHost(host: string): boolean {
  const bare = host.replace(/:\d+$/, "").toLowerCase();
  return (
    bare === "localhost" ||
    bare.endsWith(".localhost") ||
    bare === "127.0.0.1" ||
    bare === "::1" ||
    bare === "[::1]"
  );
}

/**
 * RFC1918 / loopback / CGNAT / link-local / IPv6-ULA classification — the
 * LOCAL intranet verdict (staff attribution never leaves the network boundary
 * to be labeled). "unknown" is NOT private: enforcement ON + an unparseable/
 * absent client address fails CLOSED (a stripped-header request must never
 * pass as intranet). Direct on-box calls that need the staff gate should ride
 * through the proxy (which sets XFF) or send x-real-ip.
 */
export function isPrivateIp(ip: string): boolean {
  if (ip === "::1" || ip === "127.0.0.1") return true; // loopback = on-box
  // IPv6-mapped IPv4 (::ffff:10.0.0.1 — Node/Next often synthesizes this
  // form for direct connections) — unwrap and classify as plain IPv4.
  const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) ip = mapped[1];
  if (ip.startsWith("127.")) return true; // loopback range (covers ::ffff:127.x)
  if (ip.startsWith("10.") || ip.startsWith("192.168.")) return true;
  const m172 = ip.match(/^172\.(\d+)\./);
  if (m172) { const n = Number(m172[1]); if (n >= 16 && n <= 31) return true; }
  if (ip.startsWith("169.254.") || ip.startsWith("100.64.") || ip.startsWith("100.65.") || ip.startsWith("100.66.") || ip.startsWith("100.67.") || ip.startsWith("100.68.") || ip.startsWith("100.69.")) return true;
  // CGNAT 100.64/10 broadly
  const m100 = ip.match(/^100\.(\d+)\./);
  if (m100) { const n = Number(m100[1]); if (n >= 64 && n <= 127) return true; }
  // IPv6 ULA fc00::/7
  const lower = ip.toLowerCase();
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
  return false;
}

function ipv4ToInt(ip: string): number | null {
  const m = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return null;
  const [a, b, c, d] = m.slice(1).map(Number);
  if ([a, b, c, d].some((n) => n > 255)) return null;
  return ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
}

/**
 * Source-IP-ONLY intranet classification — private ranges + INTRANET_CIDRS,
 * with NO enforcement flag in the path. This is the raw network fact; the
 * §2.2 staff tier (isIntranetRequest below) layers the INTRANET_ENFORCEMENT
 * switch on top of it, and the maintenance door verdict consumes it directly.
 */
export function isIntranetSourceIp(ip: string): boolean {
  if (ip === "unknown") return false; // fail closed — no address, no verdict
  if (isPrivateIp(ip)) return true;
  const cidrs = (process.env.INTRANET_CIDRS || "").split(",").map((s) => s.trim()).filter(Boolean);
  for (const cidr of cidrs) {
    const [base, bitsRaw] = cidr.split("/");
    const bits = Number(bitsRaw || "32");
    if (ip === base) return true;
    const baseN = ipv4ToInt(base); const ipN = ipv4ToInt(ip);
    if (baseN === null || ipN === null) continue;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    if ((baseN & mask) === (ipN & mask)) return true;
  }
  return false;
}

/**
 * The §2.2 staff intranet verdict (chokepoints: login, /api/session,
 * requireRole). Fail SECURE: production defaults ON when the env is missing
 * (a forgotten deployment variable must never silently disable the staff
 * gate); explicit "off" (sandbox/preview) is still honored.
 */
export function isIntranetRequest(req: Request): boolean {
  const enforcement = (
    process.env.INTRANET_ENFORCEMENT ?? (process.env.NODE_ENV === "production" ? "on" : "off")
  ).toLowerCase();
  if (enforcement === "off") return true;
  return isIntranetSourceIp(getClientIp(req));
}

/**
 * Trust decision used by the auth chokepoints and the captcha gate.
 * Precedence: an explicit staff host is the employee door; an explicit public
 * host is the applicant door; loopback hosts (direct dev / health access) are
 * trusted; everything else — including an UNIDENTIFIABLE host — falls back
 * to the §2.2 source-IP verdict. Fail closed: an unidentifiable host is
 * never trusted by itself.
 */
export function isTrustedGate(req: Request): boolean {
  const host = requestHost(req);
  if (host === "unknown") return false; // fail closed — no host, no trust
  if (isStaffHost(host)) return true;
  if (isPublicHost(host)) return false;
  if (isLoopbackHost(host)) return true;
  return isIntranetRequest(req);
}

/**
 * The MAINTENANCE door verdict (2026-11-26): TRUE = employee door. Same host
 * precedence as isTrustedGate, but the fallback classifies the SOURCE IP
 * directly (isIntranetSourceIp) instead of riding the INTRANET_ENFORCEMENT
 * switch — a sandbox/preview (enforcement off) must still classify its
 * public-egress visitors as the public door, or the takeover could never be
 * demonstrated. Fail closed: no host → public door.
 */
export function isEmployeeDoor(req: Request): boolean {
  const host = requestHost(req);
  if (host === "unknown") return false; // fail closed → public door
  if (isStaffHost(host)) return true;
  if (isPublicHost(host)) return false;
  if (isLoopbackHost(host)) return true;
  return isIntranetSourceIp(getClientIp(req));
}
