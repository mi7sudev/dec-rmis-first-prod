// ============================================================================
// RMIS — IP intelligence for the audit surface (2026-11-25 security pass).
//
// The audit log's attacker-tracing features answer "WHERE is this actor and
// WHAT KIND of network are they on?" from two sources:
//   1. Local classification — intranet/loopback/link-local/CGNAT ranges are
//      labeled WITHOUT any external call (staff logins from the office
//      intranet must never leave the network boundary to be identified).
//   2. Cached public lookups — every public IP is resolved once through
//      ip-api.com (primary, http) then ipwho.is (HTTPS fallback), stored in
//      the IpIntel table, and served from the cache thereafter. Both
//      providers return the geo (country/region/city) plus the network
//      owner (ISP, ASN) and the threat-relevant flags: isHosting (the IP
//      belongs to a datacenter/VPS — a residential user's browser never
//      does) and isProxy (known proxy/VPN exit).
//
// Hard rules: fire-and-forget friendly. Every fetch has an AbortController
// timeout; failures write an "unavailable" tombstone row so a dead upstream
// is retried at most every TOMBSTONE_TTL instead of on every page load; no
// helper ever throws — callers render "unknown" and the API stays healthy.
// ============================================================================

import { db } from "@/lib/db";

/** The shape the API surfaces (a plain view of the IpIntel row). */
export type IpIntelView = {
  ip: string;
  country: string | null;
  countryCode: string | null;
  region: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  isp: string | null;
  asn: string | null;
  isHosting: boolean;
  isProxy: boolean;
  isPrivate: boolean;
  source: string;
  lookedUpAt: string;
};

/** Values the audit writers store when the client IP is not resolvable. */
const UNKNOWN_IPS = new Set(["unknown", "", "-", "0.0.0.0"]);

/** Fresh success rows are trusted for 30 days; tombstones refetch after 30
 *  minutes (a transient upstream outage must not become a permanent one). */
const SUCCESS_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOMBSTONE_TTL_MS = 30 * 60 * 1000;

/** Lookup timeout — the audit page must never stall on a slow geo provider. */
const LOOKUP_TIMEOUT_MS = 4_000;

/** Parse an IPv4 address into its 32-bit integer (0 on malformed input). */
function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    const v = Number(part);
    if (!Number.isInteger(v) || v < 0 || v > 255 || !/^\d+$/.test(part)) return null;
    n = n * 256 + v;
  }
  return n;
}

/** Inclusive IPv4 range check (ints). */
function inRange(ip: string, lo: number, hi: number): boolean {
  const v = ipv4ToInt(ip);
  return v !== null && v >= lo && v <= hi;
}

/**
 * Local network classification. TRUE for loopback, RFC1918 private space,
 * CGNAT (100.64/10), link-local and IPv6 loopback/link-local/ULA — the
 * addresses an intranet or localhost request carries. Anything else (and
 * anything unparseable-but-nonempty) is treated as public.
 */
export function isPrivateIp(ip: string): boolean {
  if (!ip || UNKNOWN_IPS.has(ip)) return true;
  if (ip === "::1" || ip === "localhost") return true;
  const v6 = ip.toLowerCase();
  if (v6.startsWith("fc") || v6.startsWith("fd")) return true; // IPv6 ULA fc00::/7
  if (v6.startsWith("fe80")) return true; // IPv6 link-local
  if (v6.startsWith("::ffff:")) return isPrivateIp(v6.slice(7)); // IPv4-mapped
  return (
    inRange(ip, 0x0a000000, 0x0affffff) || // 10.0.0.0/8
    inRange(ip, 0xac100000, 0xac1fffff) || // 172.16.0.0/12
    inRange(ip, 0xc0a80000, 0xc0a8ffff) || // 192.168.0.0/16
    inRange(ip, 0x7f000000, 0x7fffffff) || // 127.0.0.0/8
    inRange(ip, 0xa9fe0000, 0xa9feffff) || // 169.254.0.0/16
    inRange(ip, 0x64400000, 0x647fffff) // 100.64.0.0/10 CGNAT
  );
}

/** Row → plain view (dates ISO-stringed for API transport). */
function toView(row: {
  ip: string;
  country: string | null;
  countryCode: string | null;
  region: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  isp: string | null;
  asn: string | null;
  isHosting: boolean;
  isProxy: boolean;
  isPrivate: boolean;
  source: string;
  lookedUpAt: Date;
}): IpIntelView {
  return {
    ip: row.ip,
    country: row.country,
    countryCode: row.countryCode,
    region: row.region,
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
    isp: row.isp,
    asn: row.asn,
    isHosting: row.isHosting,
    isProxy: row.isProxy,
    isPrivate: row.isPrivate,
    source: row.source,
    lookedUpAt: row.lookedUpAt.toISOString(),
  };
}

/** Persist a lookup result (upsert; a race on a fresh IP is harmless). */
async function saveIntel(ip: string, intel: Omit<IpIntelView, "ip" | "lookedUpAt">): Promise<void> {
  try {
    await db.ipIntel.upsert({
      where: { ip },
      create: { ip, ...intel, lookedUpAt: new Date() },
      update: { ...intel, lookedUpAt: new Date() },
    });
  } catch {
    // cache write failure must never break the caller — return the value anyway
  }
}

type IpApiPayload = {
  status?: string;
  country?: string;
  countryCode?: string;
  regionName?: string;
  city?: string;
  lat?: number;
  lon?: number;
  isp?: string;
  org?: string;
  as?: string;
  proxy?: boolean;
  hosting?: boolean;
};

type IpWhoPayload = {
  success?: boolean;
  country?: string;
  country_code?: string;
  region?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  connection?: { asn?: number; org?: string; isp?: string };
  security?: { proxy?: boolean; hosting?: boolean };
};

async function fetchJson(url: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** ip-api.com — free tier (http, no key). Fields pinned to what we store. */
async function lookupIpApi(ip: string): Promise<Omit<IpIntelView, "ip" | "lookedUpAt"> | null> {
  const data = (await fetchJson(
    `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city,lat,lon,isp,org,as,proxy,hosting`
  )) as IpApiPayload | null;
  if (!data || data.status !== "success") return null;
  return {
    country: data.country ?? null,
    countryCode: data.countryCode ?? null,
    region: data.regionName ?? null,
    city: data.city ?? null,
    latitude: typeof data.lat === "number" ? data.lat : null,
    longitude: typeof data.lon === "number" ? data.lon : null,
    isp: data.isp ?? data.org ?? null,
    asn: data.as ?? null,
    isHosting: data.hosting === true,
    isProxy: data.proxy === true,
    isPrivate: false,
    source: "ip-api",
  };
}

/** ipwho.is — HTTPS fallback with the same facts (plus security block). */
async function lookupIpWhoIs(ip: string): Promise<Omit<IpIntelView, "ip" | "lookedUpAt"> | null> {
  const data = (await fetchJson(`https://ipwho.is/${encodeURIComponent(ip)}`)) as IpWhoPayload | null;
  if (!data || data.success !== true) return null;
  return {
    country: data.country ?? null,
    countryCode: data.country_code ?? null,
    region: data.region ?? null,
    city: data.city ?? null,
    latitude: typeof data.latitude === "number" ? data.latitude : null,
    longitude: typeof data.longitude === "number" ? data.longitude : null,
    isp: data.connection?.isp ?? data.connection?.org ?? null,
    asn: data.connection?.asn ? `AS${data.connection.asn} ${data.connection.org ?? ""}`.trim() : null,
    isHosting: data.security?.hosting === true,
    isProxy: data.security?.proxy === true,
    isPrivate: false,
    source: "ipwhois",
  };
}

/** In-flight de-duplication — a page of 50 rows can repeat one attacker IP. */
const inflight = new Map<string, Promise<IpIntelView>>();

/**
 * Resolve ONE IP to its intel (cache-first). Never throws.
 *  • unknown/blank/private → local row, no network call
 *  • cached fresh row → served as-is
 *  • cached tombstone inside TOMBSTONE_TTL → served (dead upstream stays quiet)
 *  • otherwise → ip-api → ipwho.is → tombstone
 */
async function getIpIntelUncached(ip: string): Promise<IpIntelView> {
  if (!ip || UNKNOWN_IPS.has(ip)) {
    return {
      ip: ip || "unknown",
      country: null, countryCode: null, region: null, city: null,
      latitude: null, longitude: null, isp: null, asn: null,
      isHosting: false, isProxy: false, isPrivate: true,
      source: "unknown", lookedUpAt: new Date().toISOString(),
    };
  }
  if (isPrivateIp(ip)) {
    return {
      ip, country: null, countryCode: null, region: null, city: null,
      latitude: null, longitude: null, isp: null, asn: null,
      isHosting: false, isProxy: false, isPrivate: true,
      source: "local", lookedUpAt: new Date().toISOString(),
    };
  }

  const cached = await db.ipIntel.findUnique({ where: { ip } }).catch(() => null);
  if (cached) {
    const age = Date.now() - cached.lookedUpAt.getTime();
    if (cached.source === "unavailable") {
      if (age < TOMBSTONE_TTL_MS) return toView(cached);
    } else if (age < SUCCESS_TTL_MS) {
      return toView(cached);
    }
  }

  const resolved =
    (await lookupIpApi(ip)) ??
    (await lookupIpWhoIs(ip)) ??
    ({
      country: null, countryCode: null, region: null, city: null,
      latitude: null, longitude: null, isp: null, asn: null,
      isHosting: false, isProxy: false, isPrivate: false,
      source: "unavailable",
    } satisfies Omit<IpIntelView, "ip" | "lookedUpAt">);

  const view: IpIntelView = { ip, ...resolved, lookedUpAt: new Date().toISOString() };
  await saveIntel(ip, resolved);
  return view;
}

/** Cache-first, de-duplicated, never-throwing resolve of one IP. */
export function getIpIntel(ip: string): Promise<IpIntelView> {
  let p = inflight.get(ip);
  if (!p) {
    p = getIpIntelUncached(ip).finally(() => inflight.delete(ip));
    inflight.set(ip, p);
  }
  return p;
}

/**
 * Batch resolve for one page of audit rows — dedupes the page's IPs and
 * resolves them concurrently (bounded), returning an ip → intel map. Never
 * throws; a failed lookup just carries `source: "unavailable"`.
 */
export async function enrichIps(ips: (string | null)[]): Promise<Record<string, IpIntelView>> {
  const distinct = [...new Set(ips.filter((v): v is string => !!v))];
  const map: Record<string, IpIntelView> = {};
  if (distinct.length === 0) return map;

  const CONCURRENCY = 4;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, distinct.length) }, async () => {
    while (cursor < distinct.length) {
      const ip = distinct[cursor++];
      try {
        map[ip] = await getIpIntel(ip);
      } catch {
        // never surface a lookup failure
      }
    }
  });
  await Promise.all(workers);
  return map;
}
