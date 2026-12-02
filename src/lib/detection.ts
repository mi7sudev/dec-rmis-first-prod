// ============================================================================
// RMIS — Attack detection engine (Phase 2/3: detection + incident
// correlation, 2026-11-25).
//
// The reviewer directive: "The goal is not to label every failed login as
// an attack. You want to identify behavioral patterns." This engine reads
// the auth surface's audit events over a sliding window and correlates them
// into INCIDENTS — one row per behavioral pattern, not one per event:
//
//   BRUTE_FORCE        repeated attempts against ONE account from one
//                      source (>= 6 failures / 60 min)
//   CREDENTIAL_STUFFING many username/password combinations from one source
//                      (>= 5 distinct identifiers AND >= 8 failures / 60 min)
//   PASSWORD_SPRAYING  a small number of common passwords across many
//                      accounts, slowly (>= 8 identifiers, >= 6h span, and
//                      no single identifier hammered — the stuffing inverse)
//   DISTRIBUTED_LOGIN  one account hit from >= 3 distinct public sources
//                      (>= 6 failures / 24 h) — the stuffing inverse again
//   BOT_TRAFFIC        scripted tooling fingerprints (curl/python/go/
//                      headless…) driving failures
//   RESET_ABUSE        password-reset requests repeated per source
//   SUSPICIOUS_SUCCESS a successful sign-in from a source that had >= 3
//                      failures in the hour BEFORE it — the "they got in"
//                      signal, highest priority of all
//   STAFF_DOOR_PROBE   the staff-only door tried from a public network
//
// Detection is STATELESS (recomputed from stored events on every intel
// load — no timers, no missed windows) and the findings are PERSISTED by
// fingerprint (rule:source:identifier) into SecurityIncident, where admin
// decisions live: DISMISSED silences a fingerprint, ACKNOWLEDGED marks it
// handled, notes/responses carry the investigation trail. Evidence is the
// real audit event ids — every incident links back to raw records.
//
// Deliberate limits (honesty of the evidence): thresholds are conservative,
// the pass caps its scan (5000 events / 24 h), intranet sources are excluded
// from source-scoped rules (staff networks have their own noise), and an
// IP never equals a person — the UI says so.
// ============================================================================

import { db } from "@/lib/db";
import { isPrivateIp } from "@/lib/ip-intel";
import { attemptedIdentifier } from "@/lib/threat-intel";

export const DETECTION_RULES = [
  "BRUTE_FORCE",
  "CREDENTIAL_STUFFING",
  "PASSWORD_SPRAYING",
  "DISTRIBUTED_LOGIN",
  "BOT_TRAFFIC",
  "RESET_ABUSE",
  "SUSPICIOUS_SUCCESS",
  "STAFF_DOOR_PROBE",
] as const;

export type DetectionRuleId = (typeof DETECTION_RULES)[number];

export const RULE_LABELS: Record<DetectionRuleId, string> = {
  BRUTE_FORCE: "Brute force",
  CREDENTIAL_STUFFING: "Credential stuffing",
  PASSWORD_SPRAYING: "Password spraying",
  DISTRIBUTED_LOGIN: "Distributed login attack",
  BOT_TRAFFIC: "Automated bot traffic",
  RESET_ABUSE: "Password-reset abuse",
  SUSPICIOUS_SUCCESS: "Suspicious successful sign-in",
  STAFF_DOOR_PROBE: "Staff-door probe",
};

export const RULE_SEVERITY: Record<DetectionRuleId, "critical" | "high" | "medium"> = {
  BRUTE_FORCE: "high",
  CREDENTIAL_STUFFING: "high",
  PASSWORD_SPRAYING: "medium",
  DISTRIBUTED_LOGIN: "high",
  BOT_TRAFFIC: "medium",
  RESET_ABUSE: "medium",
  SUSPICIOUS_SUCCESS: "critical",
  STAFF_DOOR_PROBE: "critical",
};

/** What each rule means, one line — the UI renders it on the incident. */
export const RULE_MEANINGS: Record<DetectionRuleId, string> = {
  BRUTE_FORCE: "Repeated password attempts against one account from one source.",
  CREDENTIAL_STUFFING: "Many username/password combinations tried from one source.",
  PASSWORD_SPRAYING: "A few common passwords spread slowly across many accounts.",
  DISTRIBUTED_LOGIN: "One account attempted from several distinct sources.",
  BOT_TRAFFIC: "Scripted tooling driving the authentication surface.",
  RESET_ABUSE: "Repeated password-reset requests from one source.",
  SUSPICIOUS_SUCCESS: "A successful sign-in right after a burst of failures from the same source.",
  STAFF_DOOR_PROBE: "A staff-only account tried from the public internet.",
};

// ── Thresholds (the tuning surface — every rule cites its own numbers) ──────

const BRUTE_FORCE_FAILURES = 6;      // failures per identifier
const BRUTE_FORCE_WINDOW_MS = 60 * 60_000;

const STUFFING_MIN_IDENTIFIERS = 5;  // distinct identifiers from one source
const STUFFING_MIN_FAILURES = 8;
const STUFFING_WINDOW_MS = 60 * 60_000;

const SPRAYING_MIN_IDENTIFIERS = 8;  // wide net, slow cadence
const SPRAYING_MIN_FAILURES = 8;
const SPRAYING_SPAN_MS = 6 * 60 * 60_000;
const SPRAYING_MAX_PER_IDENT = 3;    // …but no single account hammered

const DISTRIBUTED_MIN_SOURCES = 3;   // distinct public sources per identifier
const DISTRIBUTED_MIN_FAILURES = 6;
const DISTRIBUTED_WINDOW_MS = 24 * 60 * 60_000;

const BOT_UA_RE = /(curl|wget|python-requests|python-urllib|go-http-client|java\/|okhttp|httpclient|scrapy|headless|phantomjs|libwww|httpx|masscan|nmap|hydra|nikto|wfuzz|dirbuster|gobuster|ffmf|feroxbuster)/i;
const BOT_MIN_FAILURES = 3;
const BOT_WINDOW_MS = 60 * 60_000;

const RESET_ABUSE_COUNT = 5;
const RESET_ABUSE_WINDOW_MS = 60 * 60_000;

const SUSPICIOUS_SUCCESS_MIN_FAILURES = 3;
const SUSPICIOUS_SUCCESS_WINDOW_MS = 60 * 60_000;

const STAFF_DOOR_ACTIONS = new Set(["LOGIN_BLOCKED_EXTERNAL", "STAFF_ACCESS_BLOCKED_EXTERNAL"]);

/** Evidence is capped — an incident links to its 50 freshest events, the
 *  full series stays queryable in the ledger. */
const EVIDENCE_CAP = 50;
const TARGETS_CAP = 12;
const SCAN_CAP = 5000;

export type DetectedIncident = {
  fingerprint: string;
  ruleId: DetectionRuleId;
  severity: "critical" | "high" | "medium";
  sourceIp: string | null;
  identifier: string | null;
  eventCount: number;
  successCount: number;
  targets: string[];
  evidence: number[];
  userAgentSample: string | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
};

type Row = {
  id: number;
  timestamp: Date;
  action: string;
  description: string | null;
  ipAddress: string | null;
  userAgent: string | null;
};

function isFailure(action: string): boolean {
  return action === "LOGIN_FAILED" || action === "PASSWORD_CHANGE_FAILED";
}

function uaSample(rows: Row[]): string | null {
  const counts = new Map<string, number>();
  for (const r of rows) {
    if (r.userAgent) counts.set(r.userAgent, (counts.get(r.userAgent) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}

function incident(
  ruleId: DetectionRuleId,
  fingerprint: string,
  windowRows: Row[],
  opts: { sourceIp: string | null; identifier: string | null }
): DetectedIncident {
  const targets = [...new Set(
    windowRows
      .map((r) => attemptedIdentifier(r.description))
      .filter((v): v is string => !!v)
  )];
  return {
    fingerprint,
    ruleId,
    severity: RULE_SEVERITY[ruleId],
    sourceIp: opts.sourceIp,
    identifier: opts.identifier,
    eventCount: windowRows.length,
    successCount: windowRows.filter((r) => r.action === "LOGIN_SUCCESS").length,
    targets: targets.slice(0, TARGETS_CAP),
    evidence: [...windowRows].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime()).slice(0, EVIDENCE_CAP).map((r) => r.id),
    userAgentSample: uaSample(windowRows),
    firstSeenAt: windowRows.reduce((min, r) => (r.timestamp < min ? r.timestamp : min), windowRows[0].timestamp),
    lastSeenAt: windowRows.reduce((max, r) => (r.timestamp > max ? r.timestamp : max), windowRows[0].timestamp),
  };
}

/** Sliding window scan — the densest `windowMs` window in `rows` where the
 *  predicate count >= min (default predicate: auth failures). Returns null
 *  when no window crosses the threshold. */
function densestWindow(
  rows: Row[],
  windowMs: number,
  minCount: number,
  predicate: (r: Row) => boolean = (r) => isFailure(r.action)
): Row[] | null {
  const sorted = [...rows].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  let best: Row[] | null = null;
  let left = 0;
  for (let right = 0; right < sorted.length; right++) {
    while (sorted[right].timestamp.getTime() - sorted[left].timestamp.getTime() > windowMs) left++;
    const window = sorted.slice(left, right + 1);
    const count = window.filter(predicate).length;
    if (count >= minCount && (!best || window.length > best.length)) best = window;
  }
  return best;
}

function densestFailureWindow(rows: Row[], windowMs: number, minFailures: number): Row[] | null {
  return densestWindow(rows, windowMs, minFailures);
}

/**
 * One detection pass over the last `windowHours`. Pure: reads stored events,
 * returns findings; persistence is a separate step (persistIncidents).
 */
export async function runDetectionPass(windowHours = 24): Promise<DetectedIncident[]> {
  const since = new Date(Date.now() - windowHours * 3_600_000);
  const rows: Row[] = await db.auditLog.findMany({
    where: {
      timestamp: { gte: since },
      action: {
        in: [
          "LOGIN_SUCCESS", "LOGIN_FAILED", "LOGIN_UNVERIFIED",
          "LOGIN_BLOCKED_EXTERNAL", "STAFF_ACCESS_BLOCKED_EXTERNAL",
          "PASSWORD_CHANGE_FAILED", "PASSWORD_RESET_REQUESTED",
        ],
      },
    },
    orderBy: { timestamp: "desc" },
    take: SCAN_CAP,
  });
  if (rows.length === 0) return [];

  // Attribution sanity: a row with a loopback/unknown source still belongs
  // to identifier-scoped rules (distributed login), never source-scoped ones.
  const publicRows = rows.filter((r) => r.ipAddress && !isPrivateIp(r.ipAddress) && r.ipAddress !== "unknown");

  // Pre-buckets.
  const byIp = new Map<string, Row[]>();
  for (const r of publicRows) {
    const key = r.ipAddress as string;
    const bucket = byIp.get(key);
    if (bucket) bucket.push(r);
    else byIp.set(key, [r]);
  }
  const byIpIdent = new Map<string, Row[]>();
  for (const r of publicRows) {
    const ident = attemptedIdentifier(r.description);
    if (!ident) continue;
    const key = `${r.ipAddress}|${ident}`;
    const bucket = byIpIdent.get(key);
    if (bucket) bucket.push(r);
    else byIpIdent.set(key, [r]);
  }
  const byIdent = new Map<string, Row[]>();
  for (const r of rows) {
    const ident = attemptedIdentifier(r.description);
    if (!ident) continue;
    const bucket = byIdent.get(ident);
    if (bucket) bucket.push(r);
    else byIdent.set(ident, [r]);
  }

  const incidents: DetectedIncident[] = [];

  // 1. BRUTE_FORCE — one source hammering ONE identifier.
  for (const [key, group] of byIpIdent) {
    const window = densestFailureWindow(group, BRUTE_FORCE_WINDOW_MS, BRUTE_FORCE_FAILURES);
    if (!window) continue;
    const [ip, ident] = key.split("|");
    incidents.push(incident("BRUTE_FORCE", `BRUTE_FORCE:${ip}:${ident}`, window, { sourceIp: ip, identifier: ident }));
  }

  // 2. CREDENTIAL_STUFFING — one source, many identifiers, fast.
  for (const [ip, group] of byIp) {
    const window = densestFailureWindow(group, STUFFING_WINDOW_MS, STUFFING_MIN_FAILURES);
    if (!window) continue;
    const idents = new Set(window.map((r) => attemptedIdentifier(r.description)).filter(Boolean));
    if (idents.size >= STUFFING_MIN_IDENTIFIERS) {
      incidents.push(incident("CREDENTIAL_STUFFING", `CREDENTIAL_STUFFING:${ip}`, window, { sourceIp: ip, identifier: null }));
    }
  }

  // 3. PASSWORD_SPRAYING — one source, many identifiers, SLOW, none hammered.
  for (const [ip, group] of byIp) {
    const failures = group.filter((r) => isFailure(r.action));
    if (failures.length < SPRAYING_MIN_FAILURES) continue;
    const idents = [...new Set(failures.map((r) => attemptedIdentifier(r.description)).filter((v): v is string => !!v))];
    if (idents.length < SPRAYING_MIN_IDENTIFIERS) continue;
    const perIdent = idents.map((ident) => failures.filter((r) => attemptedIdentifier(r.description) === ident).length);
    if (Math.max(...perIdent) > SPRAYING_MAX_PER_IDENT) continue;
    const span = failures.reduce((max, r) => Math.max(max, r.timestamp.getTime()), 0) -
      failures.reduce((min, r) => Math.min(min, r.timestamp.getTime()), failures[0].timestamp.getTime());
    if (span < SPRAYING_SPAN_MS) continue;
    incidents.push(incident("PASSWORD_SPRAYING", `PASSWORD_SPRAYING:${ip}`, failures, { sourceIp: ip, identifier: null }));
  }

  // 4. DISTRIBUTED_LOGIN — one identifier from many public sources.
  for (const [ident, group] of byIdent) {
    const window = densestFailureWindow(group, DISTRIBUTED_WINDOW_MS, DISTRIBUTED_MIN_FAILURES);
    if (!window) continue;
    const sources = new Set(window.map((r) => r.ipAddress).filter((v): v is string => !!v && !isPrivateIp(v)));
    if (sources.size >= DISTRIBUTED_MIN_SOURCES) {
      incidents.push(incident("DISTRIBUTED_LOGIN", `DISTRIBUTED_LOGIN:${ident}`, window, { sourceIp: null, identifier: ident }));
    }
  }

  // 5. BOT_TRAFFIC — scripted tooling behind failures (the window is
  //    computed over the bot-UA rows themselves, not the whole group).
  for (const [ip, group] of byIp) {
    const botRows = group.filter((r) => r.userAgent && BOT_UA_RE.test(r.userAgent));
    if (botRows.length < BOT_MIN_FAILURES) continue;
    const window = densestFailureWindow(botRows, BOT_WINDOW_MS, BOT_MIN_FAILURES);
    if (!window) continue;
    incidents.push(incident("BOT_TRAFFIC", `BOT_TRAFFIC:${ip}`, window, { sourceIp: ip, identifier: null }));
  }

  // 6. RESET_ABUSE — the recovery door hammered from one source.
  for (const [ip, group] of byIp) {
    const resets = group.filter((r) => r.action === "PASSWORD_RESET_REQUESTED");
    if (resets.length < RESET_ABUSE_COUNT) continue;
    const window = densestWindow(resets, RESET_ABUSE_WINDOW_MS, RESET_ABUSE_COUNT, () => true);
    if (!window) continue;
    incidents.push(incident("RESET_ABUSE", `RESET_ABUSE:${ip}`, window, { sourceIp: ip, identifier: null }));
  }

  // 7. SUSPICIOUS_SUCCESS — a success right after failures from the same
  //    source. The "they got in" signal: each qualifying success is its own
  //    incident (fingerprint carries the success event id).
  for (const [ip, group] of byIp) {
    const failures = group.filter((r) => isFailure(r.action)).sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    const successes = group.filter((r) => r.action === "LOGIN_SUCCESS");
    for (const success of successes) {
      const before = failures.filter(
        (r) =>
          success.timestamp.getTime() - r.timestamp.getTime() > 0 &&
          success.timestamp.getTime() - r.timestamp.getTime() <= SUSPICIOUS_SUCCESS_WINDOW_MS
      );
      if (before.length >= SUSPICIOUS_SUCCESS_MIN_FAILURES) {
        incidents.push(
          incident(
            "SUSPICIOUS_SUCCESS",
            `SUSPICIOUS_SUCCESS:${ip}:${success.id}`,
            [...before, success],
            { sourceIp: ip, identifier: attemptedIdentifier(success.description) }
          )
        );
      }
    }
  }

  // 8. STAFF_DOOR_PROBE — the staff-only door from a public network. Any
  //    single event is a critical incident (public sources never see the
  //    staff door by design); grouped per source per day.
  for (const [ip, group] of byIp) {
    const probes = group.filter((r) => STAFF_DOOR_ACTIONS.has(r.action));
    if (probes.length === 0) continue;
    const dayKey = probes[0].timestamp.toISOString().slice(0, 10);
    incidents.push(incident("STAFF_DOOR_PROBE", `STAFF_DOOR_PROBE:${ip}:${dayKey}`, probes, { sourceIp: ip, identifier: null }));
  }

  return incidents;
}

const severityRank = { low: 1, medium: 2, high: 3, critical: 4 } as const;

/** Merge detected findings into the SecurityIncident ledger (by fingerprint).
 *  DISMISSED fingerprints stay silenced (an admin decision outlives the
 *  detection pass); OPEN/ACKNOWLEDGED rows get counts, evidence and windows
 *  refreshed. Returns the upserted rows in priority order. */
export async function persistIncidents(incidents: DetectedIncident[]): Promise<void> {
  for (const inc of incidents) {
    const existing = await db.securityIncident.findUnique({ where: { fingerprint: inc.fingerprint } });
    if (!existing) {
      await db.securityIncident.create({
        data: {
          fingerprint: inc.fingerprint,
          ruleId: inc.ruleId,
          severity: inc.severity,
          status: "OPEN",
          sourceIp: inc.sourceIp,
          identifier: inc.identifier,
          eventCount: inc.eventCount,
          successCount: inc.successCount,
          targets: JSON.stringify(inc.targets),
          evidence: JSON.stringify(inc.evidence),
          userAgentSample: inc.userAgentSample,
          firstSeenAt: inc.firstSeenAt,
          lastSeenAt: inc.lastSeenAt,
        },
      }).catch(() => undefined); // a concurrent pass may have won the create
      continue;
    }
    if (existing.status === "DISMISSED") continue; // silenced by an admin

    const existingTargets: string[] = JSON.parse(existing.targets ?? "[]");
    const existingEvidence: number[] = JSON.parse(existing.evidence ?? "[]");
    const mergedTargets = [...new Set([...existingTargets, ...inc.targets])].slice(0, TARGETS_CAP);
    const mergedEvidence = [...new Set([...inc.evidence, ...existingEvidence])].slice(0, EVIDENCE_CAP);
    const severity =
      severityRank[inc.severity as keyof typeof severityRank] > severityRank[existing.severity as keyof typeof severityRank]
        ? inc.severity
        : existing.severity;

    await db.securityIncident.update({
      where: { fingerprint: inc.fingerprint },
      data: {
        severity,
        eventCount: Math.max(existing.eventCount, inc.eventCount),
        successCount: Math.max(existing.successCount, inc.successCount),
        targets: JSON.stringify(mergedTargets),
        evidence: JSON.stringify(mergedEvidence),
        userAgentSample: existing.userAgentSample ?? inc.userAgentSample,
        firstSeenAt: existing.firstSeenAt < inc.firstSeenAt ? existing.firstSeenAt : inc.firstSeenAt,
        lastSeenAt: existing.lastSeenAt > inc.lastSeenAt ? existing.lastSeenAt : inc.lastSeenAt,
      },
    }).catch(() => undefined);
  }
}
