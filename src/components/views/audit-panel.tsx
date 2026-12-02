"use client";

// ============================================================================
// RMIS — Settings › Audit Log (ADMIN). The enterprise security surface.
//
// 2026-11-25 security pass — rebuilt around the reui c-trace-11 pattern and
// a standalone cybersecurity layer:
//
//   • Vercel-grade ledger — actor · action · target · LOCATION · RISK · time.
//     Location resolves every row's source IP through the IpIntel cache
//     (lib/ip-intel: country/city + ISP/ASN + datacenter/proxy flags;
//     intranet addresses never leave the network boundary to be labeled).
//     Risk is the shared threat classifier (lib/threat-intel): auth probing
//     grades by action, payload fingerprints (' OR 1=1--, $(id), ../, XXE,
//     CRLF, the pentest filename battery) grade the description.
//   • Threat strip — one honest line above the ledger when attack activity
//     exists in the window: totals, sources, last attempt, and a one-click
//     "Review threats" filter.
//   • Trace modal (c-trace-11) — the clicked event as root span; lenses:
//     entity timeline, actor activity, and the SOURCE activity (everything
//     the same IP did ±window — the backtrack that turns one failed sign-in
//     into the attacker's whole session). A source dossier tile carries the
//     geo/ISP/hosting verdict, all-time event + failure counts and the
//     distinct identifiers the source tried. The raw stored record opens in
//     a JSON CodeBlock dialog (highlighted on the identifying fields), the
//     template's "response body too long to expand" move.
//   • Zen mode — the maximize button lifts the ledger into a fullscreen
//     overlay (fixed inset-0): toolbar stays, the table fills the screen,
//     Esc exits. Built for sitting with a live attack, not for scrolling a
//     settings card.
//   • 2026-11-25 realtime pass (user: "make those table realtime or live
//     because that is the main audit log so that i can just leave my screen
//     open looking at it without needing to refresh") — the ledger subscribes
//     to the audit-hub socket (lib/use-audit-live): every freshly written
//     row triggers a debounced silent refetch, the newest row flashes
//     briefly, a Live chip speaks the connection truth, and a 60s silent
//     poll stays as the outage fallback + keeps the timeAgo column honest.
//   • 2026-11-25 equal-height + mobile pass (user: "the minimum/maximum
//     height of the audit log table is too small compared to the detection
//     table… i will be monitoring from my mobile device") — the detections
//     pane and the audit ledger pane share ONE height system: a fixed 320px
//     envelope in the normal tab, an equal flex split (same 160px floor) in
//     zen — previously the rigid detections panel squeezed the audit ledger
//     to ZERO height in zen on a phone. The toolbar reflows to three compact
//     rows on a phone (search / filters / command cluster), the incident
//     rows wrap, and the stat rail reads after the ledger (shell flag).
//
// Read-only everywhere: opening a trace, a dossier or zen mode never writes.
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "@/lib/toast";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/overlay-scroll-lock";
import {
  AlertTriangle, Building2, ChevronDown, ChevronRight, Clock, Code, Database, Download, FileJson, Globe, MapPin,
  Maximize2, Minimize2, Route, ScrollText, Search, Server, ShieldAlert, Ban,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/motion/input";
import { useAuditLive } from "@/lib/use-audit-live";
import { useSilentPoll } from "@/lib/use-silent-poll";
import { LivePill } from "@/components/ui/live-pill";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/motion/select";
import {
  EmptyState, ErrorCard, IconChip, Pagination, RefreshButton, SkeletonRows, dialogScroll,
} from "@/components/ui/shell";
import { RailLedger } from "@/components/ui/data-ledger";
import { Badge } from "@/components/reui/badge";
import { Frame, FramePanel } from "@/components/reui/frame";
import { auditBadgeVariant, auditInitials } from "@/components/ui/log-badges";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Trace, TraceCollapsible, TraceCollapsibleContent, TraceCollapsibleTrigger,
  TraceDescription, TraceIcon, TraceLine, TraceTitle,
} from "@/components/ui/trace";
import { CodeBlock } from "@/components/reui/code-block/code-block";
import { apiFetch, errorMessage, formatDateTime, humanize, timeAgo } from "@/lib/client";
import { cn } from "@/lib/utils";
import { ghostBtn } from "@/components/ui/buttons";
import type { ThreatSeverity } from "@/lib/threat-intel";
import { severityLabel } from "@/lib/threat-intel";

// ─────────────────────────────────────────────────────────────── Wire shapes

/** Audit summary lifted to the Settings root (the panel's loader reports it
 *  upward — one fetch, no duplicate request). */
export type AuditSummary = { totalEvents: number; byRole: Record<string, number> };

/** Per-IP intelligence (lib/ip-intel, cached in the IpIntel table). */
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

type ThreatSignalView = { id: string; label: string };

export type AuditRow = {
  id: number;
  timestamp: string;
  userId: string | null;
  userLabel: string | null;
  userRole: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  description: string | null;
  ipAddress: string | null;
  edgeIp: string | null;
  forwardedChain: string | null;
  userAgent: string | null;
  requestId: string | null;
  sessionId: string | null;
  attemptedIdentifier: string | null;
  avatarUrl?: string | null;
  threat: { severity: ThreatSeverity; signals: ThreatSignalView[] } | null;
  ipIntel: IpIntelView | null;
};

/** GET /api/admin/audit-logs/intel — the attack-surface aggregate. */
export type IntelResponse = {
  windowHours: number;
  generatedAt: string;
  totals: {
    authFailures: number;
    unverifiedProbes: number;
    staffDoorProbes: number;
    payloadEvents: number;
    threatEvents: number;
    attackerIps: number;
  };
  latestThreatAt: string | null;
  topSources: {
    ip: string;
    events: number;
    failedSignIns: number;
    unverifiedProbes: number;
    staffDoorProbes: number;
    payloadEvents: number;
    bruteForce: boolean;
    risk: "critical" | "high" | "medium" | "low";
    targets: string[];
    userAgents: string[];
    firstSeen: string;
    lastSeen: string;
    lastEventAction: string;
    geo: IpIntelView | null;
  }[];
  blockedIps?: string[];
};

/** GET /api/admin/audit-logs/incidents — the correlated incident ledger. */
export type IncidentsResponse = {
  incidents: {
    id: string;
    fingerprint: string;
    ruleId: string;
    ruleLabel: string;
    ruleMeaning: string;
    severity: "critical" | "high" | "medium" | "low";
    status: "OPEN" | "ACKNOWLEDGED" | "DISMISSED";
    sourceIp: string | null;
    identifier: string | null;
    eventCount: number;
    successCount: number;
    targets: string[];
    evidenceCount: number;
    userAgentSample: string | null;
    firstSeenAt: string;
    lastSeenAt: string;
    geo: IpIntelView | null;
    notes: { at: string; author: string; text: string }[];
    responses: { at: string; author: string; action: string; detail: string }[];
    blocked: boolean;
  }[];
  counts: { open: number; acknowledged: number; dismissed: number };
  blockedSources: { ip: string; reason: string | null; createdBy: string; createdAt: string; expiresAt: string | null }[];
  /** The requester's own resolved source IP — incident rows whose source
   *  matches it get the "your session" marking and the block confirm gate. */
  viewerIp?: string | null;
  detectedAt: string;
};

// ───────────────────────────────────────────── Row actions (Track + Block)

/** GET /api/admin/audit-logs/user-activity — the "Track user" lens. The
 *  server composes each event's plain-English sentence; the client only
 *  groups the feed into hour buckets and renders it with the trace grammar. */
export type UserActivityEvent = {
  id: number;
  at: string;
  action: string;
  sentence: string;
  detail: string | null;
  ip: string | null;
  place: string | null;
  entity: string | null;
  error: boolean;
  role: string | null;
};

export type UserActivityResponse = {
  user: { userId: string | null; label: string | null; role: string | null; avatarUrl: string | null };
  window: { hours: number; from: string; to: string };
  summary: {
    events: number;
    failures: number;
    sources: string[];
    sourcesCount: number;
    entities: number;
    firstSeen: string | null;
    lastSeen: string | null;
  };
  truncated: boolean;
  events: UserActivityEvent[];
};

// ───────────────────────────────────────────── Trace span tree (shared with
// the Email Notices panel — ONE renderer, two data sources)

export type TraceSpan = {
  id: string;
  name: string;
  icon: "server" | "database" | "http" | "code";
  ms: number;
  at: string;
  error?: boolean;
  anchor?: boolean;
  attributes?: Record<string, string>;
  children?: TraceSpan[];
};

export type TraceSource = {
  ip: string;
  intel: IpIntelView;
  allTime: { events: number; failures: number; distinctTargets: number; firstSeen: string | null; lastSeen: string | null };
  window: { events: number };
  targets: string[];
};

export type TraceResponse = {
  root: TraceSpan | null;
  hotId: string | null;
  rootMs: number;
  windowMinutes: number;
  counts: { entity: number; actor: number; source: number };
  entityLabel: string | null;
  actorLabel: string | null;
  source: TraceSource | null;
};

/** c-trace-10 glyph picker — the template's four span kinds. */
function TraceGlyph({ icon }: { icon: TraceSpan["icon"] }) {
  switch (icon) {
    case "server": return <Server />;
    case "database": return <Database />;
    case "http": return <Globe />;
    case "code": return <Code />;
  }
}

/** Does `span`'s subtree contain `id`? (template helper — drives the
 *  auto-opened path to the hot span) */
function traceContains(span: TraceSpan, id: string): boolean {
  return span.id === id || (span.children ?? []).some((c) => traceContains(c, id));
}

/** Title-case an ACTION constant ("LOGIN_FAILED" → "Login failed") — matches
 *  the API's span names so the modal header and the tree agree. */
export function auditActionLabel(action: string): string {
  const s = action.toLowerCase().replaceAll("_", " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The stored row as the JSON body the CodeBlock dialog renders — ONE stable
 *  key order so the highlighted-line math is deterministic. */
function rawRecordObject(row: AuditRow): Record<string, unknown> {
  return {
    id: row.id,
    occurredAt: row.timestamp,
    action: row.action,
    actor: row.userLabel ?? "System",
    role: row.userRole ?? "SYSTEM",
    attribution: {
      sourceIp: row.ipAddress ?? null,
      edgeIp: row.edgeIp ?? null,
      forwardedChain: row.forwardedChain ?? null,
      userAgent: row.userAgent ?? null,
      requestId: row.requestId ?? null,
      sessionId: row.sessionId ?? null,
      attemptedIdentifier: row.attemptedIdentifier ?? null,
    },
    entity: row.entityType && row.entityId ? `${row.entityType}#${row.entityId}` : null,
    detail: row.description,
    threat: row.threat && row.threat.severity !== "none"
      ? { severity: row.threat.severity, signals: row.threat.signals.map((s) => s.label) }
      : null,
  };
}

/** Recursive span row — the template's SpanRow rendered over real audit
 *  events: error spans in destructive ink, the hot span gets the warning
 *  share badge, the clicked event gets a "this log" marker, childless spans
 *  expand to their stored audit attributes. The ROOT audit span carries
 *  `rawRecord` — the c-trace-11 dialog move: the raw stored row opens in a
 *  JSON CodeBlock (too wide to expand between one-line events). */
export function TraceSpanRow({
  span, hotId, rootMs, isRoot = false, rawRecord,
}: {
  span: TraceSpan;
  hotId: string | null;
  rootMs: number;
  isRoot?: boolean;
  /** Only the root audit span receives this (the email trace modal doesn't). */
  rawRecord?: { json: string; highlightLines: number[]; errorLines: number[]; id: number };
}) {
  const share = rootMs > 0 ? Math.round((span.ms / rootMs) * 100) : 0;
  const [rawOpen, setRawOpen] = useState(false);
  return (
    <TraceCollapsible
      defaultOpen={
        span.children
          ? isRoot || (hotId !== null && traceContains(span, hotId))
          : span.id === hotId /* the hot leaf starts open — its attributes are the evidence */
      }
    >
      <TraceCollapsibleTrigger>
        <TraceLine status={span.error ? "error" : undefined}>
          <TraceIcon>
            <TraceGlyph icon={span.icon} />
          </TraceIcon>
          <TraceTitle>
            <code className="text-xs">{span.name}</code>
            {span.error && !/failed|blocked|denied|unverified/i.test(span.name) ? " failed" : null}
          </TraceTitle>
          <TraceDescription>{span.ms} ms</TraceDescription>
          {!isRoot && span.anchor ? (
            <Badge variant="outline" size="sm">this log</Badge>
          ) : null}
          {span.id === hotId ? (
            <Badge variant="warning-light">
              {share}%<span className="sr-only"> of the trace window</span>
            </Badge>
          ) : null}
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent keepMounted>
        {span.children ? (
          <Trace>
            {span.children.map((child) => (
              <TraceSpanRow key={child.id} span={child} hotId={hotId} rootMs={rootMs} />
            ))}
          </Trace>
        ) : (
          <dl className="flex flex-col gap-1 font-mono text-xs">
            {Object.entries(span.attributes ?? {}).map(([key, value]) => (
              <div key={key} className="flex gap-3">
                <dt className="min-w-0 truncate" title={`${key}: ${value}`}>{key}</dt>
                {/* min-w-0 + truncate: a long delivery error or subject line
                    shrinks with its own ellipsis instead of flooring the row
                    into a horizontal scroll. */}
                <dd
                  className="text-foreground ml-auto min-w-0 truncate text-right"
                  title={typeof value === "string" || typeof value === "number" ? String(value) : undefined}
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {/* c-trace-11 — the raw record line. The stored JSON body is too long
            to expand between one-line events, so it opens in a dialog. */}
        {rawRecord && (
          <Dialog open={rawOpen} onOpenChange={setRawOpen}>
            <DialogTrigger>
              <TraceLine>
                <TraceIcon>
                  <FileJson />
                </TraceIcon>
                <TraceTitle>Raw audit record (JSON)</TraceTitle>
                <TraceDescription>#{rawRecord.id}</TraceDescription>
                <TraceIcon>
                  <ChevronRight />
                </TraceIcon>
              </TraceLine>
            </DialogTrigger>
            <DialogContent
              className={cn(dialogScroll, "rounded-3xl border border-border bg-white", "sm:max-w-xl")}
              ariaLabel={`Raw audit record #${rawRecord.id}`}
            >
              <DialogHeader>
                <DialogTitle>Raw audit record</DialogTitle>
                <DialogDescription>
                  Event #{rawRecord.id}, stored exactly as written. Highlighted: the fields that
                  identify the actor and the source.
                </DialogDescription>
              </DialogHeader>
              <CodeBlock
                code={rawRecord.json}
                language="json"
                showLineNumbers
                wrap
                highlightedLines={rawRecord.highlightLines}
                lineLevels={rawRecord.errorLines.length > 0 ? { error: rawRecord.errorLines } : undefined}
                label="audit_logs row"
              />
            </DialogContent>
          </Dialog>
        )}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

// ─────────────────────────────────────────────────── Risk / location cells

/** Severity → Badge variant (the audit badge grammar). */
function severityBadgeVariant(severity: ThreatSeverity) {
  switch (severity) {
    case "critical": return "destructive" as const;
    case "high": return "destructive-light" as const;
    case "medium": return "warning-light" as const;
    default: return "secondary-light" as const;
  }
}

function RiskDot({ threat }: { threat: AuditRow["threat"] }) {
  const severity = threat?.severity ?? "none";
  if (severity === "none") return null;
  const dot =
    severity === "critical" || severity === "high"
      ? "bg-destructive"
      : severity === "medium"
        ? "bg-warn"
        : "bg-ash";
  const label = [
    severityLabel(severity),
    ...(threat?.signals.map((s) => s.label) ?? []),
  ].join(" — ");
  return (
    <span
      className={cn("size-1.5 shrink-0 rounded-full", dot)}
      title={`Risk: ${label}`}
      aria-label={`Risk ${label}`}
      role="img"
    />
  );
}

function LocationCell({ intel }: { intel: IpIntelView | null }) {
  if (!intel || intel.source === "unknown") return <span className="text-ash">—</span>;
  if (intel.isPrivate) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-stone">
        <Building2 className="size-3.5 shrink-0" aria-hidden />
        Intranet
      </span>
    );
  }
  const place = [intel.city, intel.countryCode].filter(Boolean).join(", ") || intel.country || "Unknown";
  const flags: string[] = [];
  if (intel.isHosting) flags.push("Datacenter");
  if (intel.isProxy) flags.push("Proxy");
  return (
    <span
      className="inline-flex items-center gap-1.5 text-sm text-stone"
      title={[intel.ip, intel.region, intel.country, intel.isp, intel.asn, ...flags].filter(Boolean).join(" · ")}
    >
      <MapPin className="size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 max-w-[120px] truncate lg:max-w-full">{place}</span>
      {/* The datacenter/proxy verdict rides the tooltip (and the trace
          modal's dossier tile) — a chip here costs ~90px of column on a
          shell that is already tight. */}
      {flags.length > 0 ? <span className="sr-only">({flags.join(", ")})</span> : null}
    </span>
  );
}

// ───────────────────────────────────────────────────────────── Threat strip

/** The one honest line about attack activity — rendered above the ledger
 *  (and inside zen mode) whenever the window holds threat events. */
function ThreatStrip({ intel, onReview }: { intel: IntelResponse | null; onReview: () => void }) {
  if (!intel || intel.totals.threatEvents === 0) return null;
  const days = Math.max(1, Math.round(intel.windowHours / 24));
  const top = intel.topSources[0];
  return (
    // 2026-11-25 mobile-compact pass — on a phone the strip is ONE line
    // (count + review command); the full totals sentence is desktop
    // furniture — wrapped it ate ~140px of the zen overlay on a 390px
    // viewport, starving both security panes.
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-2.5 text-sm">
      <span className="inline-flex items-center gap-2 text-destructive">
        <ShieldAlert className="size-4 shrink-0" aria-hidden />
        <span className="font-semibold">
          {intel.totals.threatEvents} threat event{intel.totals.threatEvents === 1 ? "" : "s"}
          <span className="text-stone font-normal sm:hidden">
            {" · "}{intel.totals.authFailures} failed sign-in{intel.totals.authFailures === 1 ? "" : "s"}
          </span>
        </span>
      </span>
      <span className="hidden text-stone sm:inline">
        {intel.totals.authFailures} failed sign-in{intel.totals.authFailures === 1 ? "" : "s"}
        {" · "}{intel.totals.staffDoorProbes} staff-door probe{intel.totals.staffDoorProbes === 1 ? "" : "s"}
        {" · "}{intel.totals.attackerIps} source{intel.totals.attackerIps === 1 ? "" : "s"}
        {" · "}{days}-day window
        {intel.latestThreatAt ? ` · last attempt ${timeAgo(intel.latestThreatAt)}` : ""}
      </span>
      {top ? (
        <span className="num hidden text-xs text-ash xl:inline" title="Highest-weight source in the window">
          top {top.ip}
          {top.geo?.city ? ` · ${top.geo.city}, ${top.geo.countryCode ?? ""}` : ""}
        </span>
      ) : null}
      <button type="button" onClick={onReview} className={cn(ghostBtn, "ml-auto shrink-0")}>
        Review threats
        <ChevronRight className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}

// ────────────────────────────────────────────────────── Source dossier tile

/** The IP dossier inside the trace modal — geo + network verdict + the
 *  all-time record of what this source has done to the system. The origin
 *  is a NETWORK verdict, never a physical location (the caveat line is part
 *  of the evidence, not fine print). */
function SourceDossier({
  source, fallbackIp, blockedIps,
}: { source: TraceSource | null; fallbackIp: string | null; blockedIps?: string[] }) {
  const ip = source?.ip ?? fallbackIp;
  if (!ip) return null;
  const intel = source?.intel ?? null;
  const known = intel && intel.source !== "unknown";
  const blocked = blockedIps?.includes(ip) ?? false;
  return (
    <div className="rounded-xl border border-border bg-fog/40 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-mono font-medium text-ink">
          {intel?.isPrivate ? <Building2 className="size-3.5" aria-hidden /> : <MapPin className="size-3.5" aria-hidden />}
          {ip}
        </span>
        {known && !intel?.isPrivate ? (
          <span className="text-stone">
            {[intel?.city, intel?.region, intel?.country].filter(Boolean).join(", ") || "Location unknown"}
            {intel?.countryCode ? ` · ${intel.countryCode}` : ""}
          </span>
        ) : null}
        {intel?.isp ? (
          <span className="text-stone">
            {intel.isp}
            {intel.asn ? ` · ${intel.asn}` : ""}
          </span>
        ) : null}
        {intel?.isPrivate ? <Badge variant="outline" size="sm">Intranet</Badge> : null}
        {intel?.isHosting ? <Badge variant="warning-light" size="sm">Datacenter</Badge> : null}
        {intel?.isProxy ? <Badge variant="destructive-light" size="sm">Proxy / VPN</Badge> : null}
        {blocked ? <Badge variant="destructive" size="sm">Blocked</Badge> : null}
      </div>
      {source ? (
        <div className="num mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ash">
          <span>{source.allTime.events} events all-time</span>
          <span className={source.allTime.failures > 0 ? "text-destructive" : undefined}>
            {source.allTime.failures} failures
          </span>
          <span>{source.allTime.distinctTargets} identifier{source.allTime.distinctTargets === 1 ? "" : "s"} tried</span>
          <span>{source.window.events} in ±window</span>
          {source.allTime.firstSeen ? (
            <span>first seen {formatDateTime(source.allTime.firstSeen)}</span>
          ) : null}
          {source.targets.length > 0 ? (
            <span className="w-full truncate font-mono" title={source.targets.join(", ")}>
              identifiers tried: {source.targets.join(", ")}
            </span>
          ) : null}
        </div>
      ) : null}
      <p className="mt-2 border-t border-border pt-1.5 text-[11px] leading-relaxed text-ash">
        Network origin, not a physical location — VPNs, shared NATs, carrier CGNATs and
        datacenter ranges make attribution approximate. The forwarded chain and edge hop
        on each event are the authoritative hops.
      </p>
    </div>
  );
}

// ─────────────────────────────────────────────────────────── Trace modal

/** The audit log trace modal: event header (actor · role · severity · signals
 *  · ip · entity · time · request/session), the source dossier tile, and the
 *  span tree reconstructed from REAL related events (entity / actor / SOURCE
 *  lenses). The raw stored record opens in a JSON CodeBlock dialog.
 *  Read-only. */
function AuditTraceModal({
  row, onClose, blockedIps,
}: {
  row: AuditRow | null;
  onClose: () => void;
  blockedIps?: string[];
}) {
  const [trace, setTrace] = useState<TraceResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!row) return;
    let alive = true;
    setTrace(null);
    setFailed(false);
    apiFetch<TraceResponse>(`/api/admin/audit-logs/trace?id=${row.id}`)
      .then((data) => { if (alive) setTrace(data.root ? data : { ...data, root: null }); })
      .catch((e) => {
        if (!alive) return;
        setFailed(true);
        toast.error(errorMessage(e, "Failed to load the trace"));
      });
    return () => { alive = false; };
  }, [row]);

  // The CodeBlock body + its deterministic highlight math (per-mount memo).
  const rawRecord = useMemo(() => {
    if (!row) return undefined;
    const json = JSON.stringify(rawRecordObject(row), null, 2);
    const lines = json.split("\n");
    const highlightLines: number[] = [];
    const errorLines: number[] = [];
    lines.forEach((line, i) => {
      if (/"(detail|sourceIp|userAgent|action|attemptedIdentifier|forwardedChain)":/.test(line)) highlightLines.push(i + 1);
      if (/"detail":/.test(line)) errorLines.push(i + 1);
    });
    const severe = row.threat?.severity === "critical" || row.threat?.severity === "high";
    return {
      json,
      highlightLines,
      errorLines: severe ? errorLines : [],
      id: row.id,
    };
  }, [row]);

  return (
    <Dialog open={!!row} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className={cn(dialogScroll, "rounded-3xl border border-border bg-white", "sm:max-w-3xl")}
        ariaLabel={row ? `Event trace — ${auditActionLabel(row.action)}` : "Event trace"}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 pr-6">
            <IconChip icon={ScrollText} tone="plum" size={32} iconSize={15} />
            <span className="min-w-0 truncate">Trace — {row ? auditActionLabel(row.action) : ""}</span>
          </DialogTitle>
          <DialogDescription>
            {row?.description ?? "No description recorded"}
            {row ? <span className="num block text-xs">{formatDateTime(row.timestamp)}</span> : null}
          </DialogDescription>
        </DialogHeader>

        {row && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-body-gray">
            <span className="inline-flex items-center gap-1.5">
              <Avatar size="sm">
                {row.avatarUrl ? <AvatarImage src={row.avatarUrl} alt={row.userLabel ?? "System"} /> : null}
                <AvatarFallback>{auditInitials(row.userLabel)}</AvatarFallback>
              </Avatar>
              {row.userLabel ?? "System"}
              {row.userRole ? <span className="num text-[11px]">{row.userRole}</span> : null}
            </span>
            {row.threat && row.threat.severity !== "none" ? (
              <Badge variant={severityBadgeVariant(row.threat.severity)} size="sm">
                {severityLabel(row.threat.severity)}
              </Badge>
            ) : null}
            {row.threat?.signals.map((s) => (
              <Badge key={s.id} variant="outline" size="sm">{s.label}</Badge>
            ))}
            {row.ipAddress ? <span className="font-mono">ip {row.ipAddress}</span> : null}
            {row.attemptedIdentifier ? (
              <span className="font-mono" title={`Attempted identifier: ${row.attemptedIdentifier}`}>
                tried "{row.attemptedIdentifier.slice(0, 24)}"
              </span>
            ) : null}
            {row.requestId ? (
              <span className="font-mono" title={`Request ${row.requestId} — every audit event this HTTP request wrote shares it`}>
                req {row.requestId.slice(0, 8)}
              </span>
            ) : null}
            {row.sessionId ? (
              <span className="font-mono" title={`Session ${row.sessionId} — sha256 prefix of the session token`}>
                session {row.sessionId.slice(0, 8)}
              </span>
            ) : null}
            {row.entityType && row.entityId ? (
              <span className="font-mono">{row.entityType}#{row.entityId}</span>
            ) : null}
            <span className="font-mono">event #{row.id}</span>
          </div>
        )}

        {row?.ipAddress ? (
          <SourceDossier source={trace?.source ?? null} fallbackIp={row.ipAddress} blockedIps={blockedIps} />
        ) : null}

        <div className="min-h-[160px]">
          {(!trace || !trace.root) && !failed && (
            <div className="space-y-2 pt-1">
              <SkeletonRows rows={4} rowClassName="h-7" />
            </div>
          )}
          {trace?.root && (
            <>
              {/* Interior inversion — the lens tile is white + hairline on the
                  white dialog surface, never a cloud-tinted card. */}
              <div className="rounded-xl border border-border bg-white p-3">
                <Trace>
                  <TraceSpanRow span={trace.root} hotId={trace.hotId} rootMs={trace.rootMs} isRoot rawRecord={rawRecord} />
                </Trace>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-body-gray">
                Reconstructed from real audit events — elapsed values are actual gaps between
                consecutive related events (audit records are instants); attributes are the stored
                record fields. Lenses: entity timeline ({trace.counts.entity} events)
                {" · "}actor activity ±{trace.windowMinutes} min ({trace.counts.actor} events)
                {" · "}source activity ±{trace.windowMinutes} min ({trace.counts.source} events).
              </p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────── Row actions

/** The audit ledger's per-row action menu — the Jobs table's Publication
 *  dropdown grammar (state-tinted trigger + icon-chip choice list with a
 *  stacked title/description pair) adapted to security row actions
 *  (2026-11-28, user request: a Block shortcut and a Track feature on every
 *  audit row):
 *   • Track user — opens the 24-hour activity lens (UserTrackModal below).
 *   • Block source — the shortcut to the Phase-4 source blocklist: one menu
 *     click instead of walking Detections → incident → block. When the row's
 *     source is ALREADY blocked the item flips to Unblock (ok tone, Globe —
 *     the same tone-flip grammar the publication dropdown uses), and when
 *     the source matches the VIEWER's own session IP the parent's warning
 *     dialog runs first (machine #35's operator-safety law; the server also
 *     refuses an unconfirmed self-block).
 *  The trigger mirrors the publication control's state-speech: a neutral
 *  "Actions" pill that turns destructive "Blocked" when the row's source is
 *  on the blocklist. The ledger row opens the trace modal on click/Enter, so
 *  trigger + content swallow clicks/keys — choosing an action must never
 *  ALSO open the trace behind the panel (portaled content still bubbles
 *  through the React row). */
function RowActionsMenu({
  row, blocked, viewerIp, busy, onTrack, onBlockRequest, onUnblock,
}: {
  row: AuditRow;
  blocked: boolean;
  viewerIp: string | null;
  busy: boolean;
  onTrack: (row: AuditRow) => void;
  onBlockRequest: (row: AuditRow) => void;
  onUnblock: (row: AuditRow) => void;
}) {
  const ip = row.ipAddress;
  const selfSource = !!ip && !!viewerIp && ip === viewerIp;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className={cn(
          "focus-ring tap-44 inline-flex w-full max-w-[104px] items-center justify-between gap-1.5 rounded-lg border font-medium text-ink transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          blocked
            ? "border-destructive/30 bg-destructive/5 hover:bg-destructive/10"
            : "border-border bg-white hover:bg-fog/60",
          "h-7 px-2 text-[11px]",
        )}
        aria-label={
          blocked
            ? `Source blocked — row actions for ${row.userLabel ?? "System"}`
            : `Row actions for ${row.userLabel ?? "System"} — block the source or track the user`
        }
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden
            className={cn("size-1.5 shrink-0 rounded-full", blocked ? "bg-destructive" : "bg-ash")}
          />
          <span className="truncate">{blocked ? "Blocked" : "Actions"}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-stone" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64"
        onClick={(e) => e.stopPropagation()}
      >
        <DropdownMenuLabel>Row actions</DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => onTrack(row)}
          className="items-start gap-2.5 py-2.5"
        >
          <span
            aria-hidden
            className="grid size-7 shrink-0 place-items-center rounded-lg bg-cloud text-ink"
          >
            <Route className="size-3.5" />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[13px] font-medium leading-none text-ink">Track user</span>
            <span className="text-[11px] leading-snug text-stone">
              Everything {row.userLabel ?? "System"} did in the last 24 hours
            </span>
          </span>
        </DropdownMenuItem>
        {blocked ? (
          <DropdownMenuItem
            onClick={() => onUnblock(row)}
            disabled={busy}
            className="items-start gap-2.5 py-2.5"
          >
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-lg bg-ok-bg text-ok"
            >
              <Globe className="size-3.5" />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[13px] font-medium leading-none text-ink">Unblock source</span>
              <span className="num text-[11px] leading-snug text-stone">Lift the block on {ip}</span>
            </span>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onClick={() => onBlockRequest(row)}
            disabled={busy || !ip}
            className="items-start gap-2.5 py-2.5"
          >
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-lg bg-bad-bg text-destructive"
            >
              <Ban className="size-3.5" />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[13px] font-medium leading-none text-ink">Block source</span>
              <span className="text-[11px] leading-snug text-stone">
                {ip
                  ? <>Shortcut — 403 every request from <span className="num">{ip}</span>{selfSource ? " (your session)" : ""}</>
                  : "No source IP recorded on this event"}
              </span>
            </span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** c-trace glyph picker for TRACK leaves — the four span kinds, the SAME
 *  semantics the trace endpoint uses (identity/auth → server, records →
 *  database, notices → http, everything else → code). */
function glyphKindFor(action: string): TraceSpan["icon"] {
  if (/^(LOGIN|LOGOUT|PASSWORD|SESSION)/.test(action) || /_BLOCKED/.test(action) || /^USER_/.test(action)) {
    return "server";
  }
  if (/^(PROFILE|DOCUMENT|POSITION|REFERENCE|ELIGIBILITY|APPLICATION)/.test(action)) {
    return "database";
  }
  if (/SENT$|^(SMS|EMAIL|NOTICE)/.test(action)) {
    return "http";
  }
  return "code";
}

/** Clock time for a leaf's description slot ("2:41:07 PM") — the hour
 *  grouping already carries the day, so the leaf stays compact. */
function clockLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
}

/** Feed buckets — one per clock hour, newest first (the admin reads the
 *  freshest hour first); a bucket's events stay newest-first so the whole
 *  lens reads like a feed. Labels carry the DAY in words ("Today · 2:00 PM –
 *  3:00 PM", "Yesterday · …", "Nov 26 · …") because a 24h window routinely
 *  spans three calendar days. */
function hourBuckets(events: UserActivityEvent[]): { key: string; label: string; events: UserActivityEvent[] }[] {
  const buckets = new Map<number, UserActivityEvent[]>();
  for (const ev of events) {
    const hourStart = new Date(ev.at);
    hourStart.setMinutes(0, 0, 0);
    const list = buckets.get(hourStart.getTime()) ?? [];
    list.push(ev);
    buckets.set(hourStart.getTime(), list);
  }
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const fmt = (t: Date) => t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return [...buckets.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([hourStart, list]) => {
      const d = new Date(hourStart);
      const dayDiff = Math.round((startOfToday.getTime() - hourStart) / 86_400_000);
      const day =
        dayDiff === 0 ? "Today" : dayDiff === 1 ? "Yesterday" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      return {
        key: String(hourStart),
        label: `${day} · ${fmt(d)} – ${fmt(new Date(hourStart + 3_600_000))}`,
        events: list,
      };
    });
}

/** One tracked action as a trace leaf — the sentence is the title (words
 *  carry the status first: "Failed a sign-in attempt…"), the clock time
 *  rides the description slot, failures wear the red word badge, and
 *  expanding opens the stored evidence (detail, source, entity, event). */
function TrackLeaf({ ev }: { ev: UserActivityEvent }) {
  const attrs: [string, string][] = [];
  if (ev.detail) attrs.push(["detail", ev.detail]);
  if (ev.ip) attrs.push(["source", `${ev.ip}${ev.place ? ` · ${ev.place}` : ""}`]);
  if (ev.entity) attrs.push(["entity", ev.entity]);
  if (ev.role) attrs.push(["role", ev.role]);
  attrs.push(["event", `#${ev.id}`]);
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={ev.error ? "error" : undefined}>
          <TraceIcon>
            <TraceGlyph icon={glyphKindFor(ev.action)} />
          </TraceIcon>
          <TraceTitle>
            <code className="text-xs">{ev.sentence}</code>
          </TraceTitle>
          <TraceDescription>{clockLabel(ev.at)}</TraceDescription>
          {ev.error ? <Badge variant="destructive-light" size="sm">failed</Badge> : null}
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <dl className="flex flex-col gap-1 font-mono text-xs">
          {attrs.map(([key, value]) => (
            <div key={key} className="flex gap-3">
              <dt className="min-w-0 truncate" title={`${key}: ${value}`}>{key}</dt>
              <dd
                className="text-foreground ml-auto min-w-0 truncate text-right"
                title={value}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

// ─────────────────────────────────────────────────────── Track modal

/** The Track modal — one user's last 24 hours as a human-readable feed
 *  (2026-11-28 user request: "a new feature that displays all the actions
 *  made by the user within 24 hours that can easily understand by a human
 *  looking or reading it"), rendered with the reui trace component set: hour
 *  groups as collapsible spans, each action as a sentence-first leaf over
 *  its stored evidence. The subject is matched server-side by userId when
 *  the row has one, or label+role for SYSTEM events. Read-only. */
function UserTrackModal({ row, onClose }: { row: AuditRow | null; onClose: () => void }) {
  const [data, setData] = useState<UserActivityResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!row) return;
    let alive = true;
    setData(null);
    setFailed(false);
    const qs = row.userId
      ? `userId=${encodeURIComponent(row.userId)}`
      : `label=${encodeURIComponent(row.userLabel ?? "System")}${row.userRole ? `&role=${encodeURIComponent(row.userRole)}` : ""}`;
    apiFetch<UserActivityResponse>(`/api/admin/audit-logs/user-activity?${qs}`)
      .then((d) => { if (alive) setData(d); })
      .catch((e) => {
        if (!alive) return;
        setFailed(true);
        toast.error(errorMessage(e, "Failed to load the user's activity"));
      });
    return () => { alive = false; };
  }, [row]);

  const groups = useMemo(() => (data ? hourBuckets(data.events) : []), [data]);

  return (
    <Dialog open={!!row} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className={cn(dialogScroll, "rounded-3xl border border-border bg-white", "sm:max-w-3xl")}
        ariaLabel={row ? `Track — ${row.userLabel ?? "System"}` : "Track user"}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 pr-6">
            <IconChip icon={Route} tone="blue" size={32} iconSize={15} />
            <span className="min-w-0 truncate">Track — {row?.userLabel ?? "System"}</span>
          </DialogTitle>
          <DialogDescription>
            Everything this user did in the last 24 hours, told as a story from the audit trail.
            {data ? <span className="num block text-xs">{formatDateTime(data.window.from)} → {formatDateTime(data.window.to)}</span> : null}
          </DialogDescription>
        </DialogHeader>

        {row && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-body-gray">
            <span className="inline-flex items-center gap-1.5">
              <Avatar size="sm">
                {(data?.user.avatarUrl || row.avatarUrl) ? (
                  <AvatarImage src={(data?.user.avatarUrl ?? row.avatarUrl) as string} alt={row.userLabel ?? "System"} />
                ) : null}
                <AvatarFallback>{auditInitials(row.userLabel)}</AvatarFallback>
              </Avatar>
              {row.userLabel ?? "System"}
              {row.userRole ? <span className="num text-[11px]">{row.userRole}</span> : null}
            </span>
            {data ? (
              <>
                <span className="num">{data.summary.events} action{data.summary.events === 1 ? "" : "s"}</span>
                {data.summary.failures > 0 ? (
                  <span className="num text-destructive">{data.summary.failures} failed</span>
                ) : null}
                <span className="num">{data.summary.sourcesCount} source{data.summary.sourcesCount === 1 ? "" : "s"}</span>
                <span className="num">{data.summary.entities} record{data.summary.entities === 1 ? "" : "s"} touched</span>
                {data.summary.lastSeen ? <span className="num">last action {timeAgo(data.summary.lastSeen)}</span> : null}
              </>
            ) : null}
          </div>
        )}

        <div className="min-h-[160px]">
          {!data && !failed && (
            <div className="space-y-2 pt-1">
              <SkeletonRows rows={5} rowClassName="h-7" />
            </div>
          )}
          {failed && <EmptyState icon={Route} tone="slate" title="Couldn't load the activity" compact />}
          {data && data.events.length === 0 && (
            <EmptyState icon={Route} tone="slate" title="No actions recorded in the last 24 hours" compact />
          )}
          {data && data.events.length > 0 && (
            <>
              {/* Interior inversion — white + hairline on the white dialog
                  surface (the trace modal's lens tile). */}
              <div className="rounded-xl border border-border bg-white p-3">
                <Trace>
                  {groups.map((g, gi) => (
                    <TraceCollapsible key={g.key} defaultOpen={gi === 0}>
                      <TraceCollapsibleTrigger>
                        <TraceLine>
                          <TraceIcon>
                            <Clock />
                          </TraceIcon>
                          <TraceTitle>{g.label}</TraceTitle>
                          <TraceDescription>
                            {g.events.length} action{g.events.length === 1 ? "" : "s"}
                          </TraceDescription>
                        </TraceLine>
                      </TraceCollapsibleTrigger>
                      <TraceCollapsibleContent>
                        <Trace>
                          {g.events.map((ev) => (
                            <TrackLeaf key={ev.id} ev={ev} />
                          ))}
                        </Trace>
                      </TraceCollapsibleContent>
                    </TraceCollapsible>
                  ))}
                </Trace>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-body-gray">
                Newest first, grouped by clock hour — straight from the immutable audit trail, nothing
                synthesized. Failed attempts wear the red word; expand any line for the stored evidence.
                {data.truncated
                  ? ` Showing the newest ${data.events.length} of ${data.summary.events} actions.`
                  : ""}
              </p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ────────────────────────────────────────────── Detections (Phase 3 UI)

/** The incident ledger UI — one expandable row per correlated attack
 *  pattern, with the response actions inline. Silence when the ledger is
 *  clean (enterprise minimal: an empty control is noise).
 *  2026-11-25 equal-height pass (user: "the minimum/maximum height of the
 *  audit log table is too small compared to the detection table") — the
 *  detections rows pane and the audit ledger rows pane share ONE height
 *  system: a fixed 320px (h-80) envelope in the normal tab, and in zen mode
 *  both panes become equal flex siblings (same share of the leftover space,
 *  the same 160px floor) so neither can starve the other — on a phone the
 *  rigid detections panel used to squeeze the audit ledger to ZERO height
 *  inside the zen overlay. */
function IncidentsPanel({
  data, busyId, onAct, onReviewSource, zen = false,
}: {
  data: IncidentsResponse | null;
  busyId: string | null;
  onAct: (id: string, action: string, text?: string, opts?: { confirmSelfBlock?: boolean }) => void;
  onReviewSource: (ip: string) => void;
  zen?: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  // Dismissed fingerprints — hidden from the active list but NOT destroyed;
  // a collapsed muted section keeps them reviewable (and reversible).
  const [showDismissed, setShowDismissed] = useState(false);
  if (!data) return null;
  const active = data.incidents.filter((i) => i.status !== "DISMISSED");
  const dismissed = data.incidents.filter((i) => i.status === "DISMISSED");
  if (active.length === 0 && dismissed.length === 0) return null;
  return (
    <Frame spacing="xs" className={zen ? "flex min-h-0 flex-1 flex-col" : undefined}>
      <FramePanel className={cn("p-0!", zen && "flex min-h-0 flex-1 flex-col")}>
        <div className="flex items-center gap-2 px-4 pt-3 text-sm font-medium text-ink">
          <ShieldAlert className="size-4 text-destructive" aria-hidden />
          Detections — {data.counts.open} active
          {data.counts.acknowledged > 0 ? `, ${data.counts.acknowledged} handled` : ""}
          {/* The window note is desktop furniture — on a phone it only steals
              row width from the rule labels (compactness pass). */}
          <span className="num ml-auto hidden text-xs font-normal text-ash sm:inline">
            24h window · rules run on every load
          </span>
        </div>
        <div
          className={
            zen
              ? "min-h-40 flex-1 divide-y overflow-y-auto scroll-thin px-1 py-1"
              : "min-h-80 max-h-80 divide-y overflow-y-auto scroll-thin px-1 py-1"
          }
        >
          {active.map((inc) => (
            <IncidentRow
              key={inc.id}
              inc={inc}
              open={openId === inc.id}
              onToggle={() => setOpenId((v) => (v === inc.id ? null : inc.id))}
              busy={busyId === inc.id}
              onAct={onAct}
              onReviewSource={onReviewSource}
              viewerIp={data.viewerIp ?? null}
            />
          ))}
        </div>
        {dismissed.length > 0 ? (
          <div className="border-t border-border px-3 py-2">
            <button
              type="button"
              onClick={() => setShowDismissed((v) => !v)}
              aria-expanded={showDismissed}
              className="flex w-full items-center gap-1.5 rounded-md px-1 py-1 text-left text-xs text-ash transition-colors hover:text-stone"
            >
              <ChevronDown className={cn("size-3.5 transition-transform", !showDismissed && "-rotate-90")} aria-hidden />
              Dismissed ({dismissed.length}) — silenced fingerprints
            </button>
            {showDismissed ? (
              <div className="mt-1 space-y-1">
                {dismissed.map((inc) => (
                  <div key={inc.id} className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1 text-xs text-ash">
                    <span className="size-1.5 shrink-0 rounded-full bg-border" aria-hidden />
                    <span className="shrink-0 font-medium text-stone">{inc.ruleLabel}</span>
                    {inc.sourceIp ? <span className="num shrink-0 font-mono">{inc.sourceIp}</span> : null}
                    {/* The trail's dismiss entry is the real decision time —
                        lastSeenAt is the last ATTACK event, not the verdict. */}
                    <span className="num ml-auto shrink-0">dismissed {timeAgo(dismissalAt(inc) ?? inc.lastSeenAt)}</span>
                    <button
                      type="button"
                      disabled={busyId === inc.id}
                      className={cn(ghostBtn, busyId === inc.id && "opacity-50")}
                      onClick={() => onAct(inc.id, "reopen")}
                    >
                      Re-enable
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </FramePanel>
    </Frame>
  );
}

const ACTION_LABELS: Record<string, string> = {
  acknowledge: "acknowledged",
  dismiss: "dismissed",
  "block-source": "blocked source",
  "unblock-source": "unblocked source",
  note: "noted",
};

/** The dismissal decision's timestamp from the responses trail (the last
 *  'dismiss' entry); null when the trail predates the action or was edited. */
function dismissalAt(inc: IncidentsResponse["incidents"][number]): string | null {
  for (let i = inc.responses.length - 1; i >= 0; i--) {
    if (inc.responses[i].action === "dismiss") return inc.responses[i].at;
  }
  return null;
}

function IncidentRow({
  inc, open, onToggle, busy, onAct, onReviewSource, viewerIp,
}: {
  inc: IncidentsResponse["incidents"][number];
  open: boolean;
  onToggle: () => void;
  busy: boolean;
  onAct: (id: string, action: string, text?: string, opts?: { confirmSelfBlock?: boolean }) => void;
  onReviewSource: (ip: string) => void;
  viewerIp: string | null;
}) {
  const [note, setNote] = useState("");
  // The block gate (machine #35's operator-safety law + machine #57's confirm
  // gate, 2026-11-28): EVERY "Block source" click — self or not — arms the
  // shared ConfirmDialog and speaks the plan before the write. When the
  // incident's source is the VIEWER's own session IP the dialog carries the
  // lockout warning and the write rides confirmSelfBlock (the server refuses
  // an unconfirmed self-block even if a stale client skips the dialog).
  const isSelfSource = !!inc.sourceIp && !!viewerIp && inc.sourceIp === viewerIp;
  const [blockArmed, setBlockArmed] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full min-w-0 cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg px-3 py-2 text-left transition-colors hover:bg-fog/60"
      >
        <span
          className={cn(
            "size-2 shrink-0 rounded-full",
            inc.severity === "critical" || inc.severity === "high" ? "bg-destructive" : "bg-warn"
          )}
          aria-hidden
        />
        <span className="shrink-0 text-sm font-medium text-ink">{inc.ruleLabel}</span>
        {inc.sourceIp ? <span className="num shrink-0 font-mono text-xs text-stone">{inc.sourceIp}</span> : null}
        {inc.identifier ? <span className="truncate font-mono text-xs text-stone">→ {inc.identifier}</span> : null}
        {inc.geo?.city ? (
          <span className="hidden shrink-0 text-xs text-ash md:inline">
            {inc.geo.city}, {inc.geo.countryCode ?? ""}
          </span>
        ) : null}
        {inc.blocked ? <Badge variant="destructive" size="sm">Blocked</Badge> : null}
        {inc.status === "ACKNOWLEDGED" ? <Badge variant="outline" size="sm">Handled</Badge> : null}
        {inc.successCount > 0 ? (
          <Badge variant="destructive" size="sm">{inc.successCount} sign-in success</Badge>
        ) : null}
        <span className="num ml-auto shrink-0 text-xs text-ash">
          {inc.eventCount} events · {timeAgo(inc.lastSeenAt)}
        </span>
        <ChevronRight className={cn("size-4 shrink-0 text-ash transition-transform", open && "rotate-90")} aria-hidden />
      </button>
      {open ? (
        <div className="ml-6 space-y-2 border-l border-border px-3 pb-3">
          <p className="text-xs leading-relaxed text-stone">{inc.ruleMeaning}</p>
          <div className="num flex flex-wrap gap-x-4 gap-y-1 text-xs text-ash">
            <span>{formatDateTime(inc.firstSeenAt)} → {formatDateTime(inc.lastSeenAt)}</span>
            <span>evidence: {inc.evidenceCount} events</span>
            {inc.userAgentSample ? (
              <span className="w-full truncate font-mono" title={inc.userAgentSample}>agent: {inc.userAgentSample}</span>
            ) : null}
          </div>
          {inc.targets.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {inc.targets.map((t) => (
                <span key={t} className="num rounded border border-border bg-white px-1.5 py-0.5 font-mono text-[11px] text-stone">
                  {t}
                </span>
              ))}
            </div>
          ) : null}
          {inc.successCount > 0 ? (
            <p className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              The source got in — {inc.successCount} successful sign-in(s) inside this window.
              Consider resetting the affected account and reviewing everything that session did.
            </p>
          ) : null}
          {isSelfSource && !inc.blocked ? (
            <p className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                This source matches <span className="num font-semibold">your own current session&apos;s IP</span> — blocking it
                cuts off your own access from this network, including this admin session. You&apos;ll be asked to confirm.
              </span>
            </p>
          ) : null}
          {inc.notes.length > 0 ? (
            <div className="space-y-1">
              {inc.notes.map((n, i) => (
                <p key={i} className="text-xs text-stone">
                  <span className="num text-ash">{timeAgo(n.at)}</span>{" "}
                  <span className="font-medium">{n.author}</span> — {n.text}
                </p>
              ))}
            </div>
          ) : null}
          {inc.responses.length > 0 ? (
            <p className="num text-[11px] text-ash">
              trail: {inc.responses.slice(-3).map((r) => `${ACTION_LABELS[r.action] ?? r.action} by ${r.author} (${timeAgo(r.at)})`).join(" · ")}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {inc.status === "OPEN" ? (
              <button type="button" disabled={busy} className={cn(ghostBtn, busy && "opacity-50")} onClick={() => onAct(inc.id, "acknowledge")}>
                Acknowledge
              </button>
            ) : null}
            <button type="button" disabled={busy} className={cn(ghostBtn, busy && "opacity-50")} onClick={() => onAct(inc.id, "dismiss")}>
              Dismiss
            </button>
            {inc.sourceIp && inc.blocked ? (
              <button type="button" disabled={busy} className={cn(ghostBtn, busy && "opacity-50")} onClick={() => onAct(inc.id, "unblock-source")}>
                <Ban className="h-3.5 w-3.5" aria-hidden />
                Unblock source
              </button>
            ) : inc.sourceIp ? (
              <button
                type="button"
                disabled={busy}
                className={cn(ghostBtn, "text-destructive", busy && "opacity-50")}
                onClick={() => setBlockArmed(true)}
              >
                <Ban className="h-3.5 w-3.5" aria-hidden />
                Block source
              </button>
            ) : null}
            {inc.sourceIp ? (
              <button type="button" className={ghostBtn} onClick={() => onReviewSource(inc.sourceIp as string)}>
                <Search className="h-3.5 w-3.5" aria-hidden />
                Review its events
              </button>
            ) : null}
            <div className="flex min-w-0 items-center gap-1.5">
              <Input
                aria-label="Investigation note"
                value={note}
                onChange={setNote}
                placeholder="Add investigation note…"
                className="w-56 min-w-0"
              />
              <button
                type="button"
                disabled={busy || !note.trim()}
                className={cn(ghostBtn, (busy || !note.trim()) && "opacity-50")}
                onClick={() => {
                  onAct(inc.id, "note", note.trim());
                  setNote("");
                }}
              >
                Note
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {/* The block gate — the shared confirm speaks the plan (machine #57):
          source, blast radius, reason; self-source rows add the lockout
          warning. Unblock stays one-click — the rescue-path law (machine #35). */}
      <ConfirmDialog
        request={blockArmed ? {
          title: isSelfSource ? "Block your own session's IP?" : "Block this source?",
          tone: "bad",
          description: (
            <>
              The instant this confirms, every request RMIS receives from{" "}
              <span className="num font-semibold text-ink">{inc.sourceIp}</span> is refused with a bare 403 —
              sign-ins, forms, every route — before it reaches any handler. The block lands on the audit trail and
              stays reviewable (and reversible) under Settings › Blocked Sources.
            </>
          ),
          facts: [
            { label: "Source", value: <span className="num">{inc.sourceIp}</span> },
            { label: "Incident", value: <>{inc.ruleLabel} — {inc.eventCount} events</> },
            { label: "Reason", value: "Shortcut block — security incident" },
          ],
          warning: isSelfSource ? (
            <>
              This is the address you are signed in from right now. Confirming 403s your own session — you would need
              another administrator (or server access) to lift the block.
            </>
          ) : undefined,
          confirmLabel: "Block source",
          cancelLabel: isSelfSource ? "Keep my access" : "Cancel",
        } : null}
        onClose={() => setBlockArmed(false)}
        onConfirm={() => onAct(inc.id, "block-source", undefined, { confirmSelfBlock: isSelfSource })}
      />
    </div>
  );
}

// ────────────────────────────────────────────────── Control-surface fill

/** Measured control-surface height (moved here as the ONE copy): the scroll
 *  box stretches from its top edge to near the viewport's bottom so the
 *  table — the surface's main control — fills the screen; `reserve` clears
 *  whatever furniture sits below (the pagination row). Re-measures on window
 *  resize and body changes.
 *  2026-11-25 equal-height pass: the AUDIT ledger left this system — its
 *  pane now shares the detections pane's fixed 320px envelope (normal view)
 *  and an equal flex split (zen), so both surfaces on the audit tab always
 *  read at the same height. The Email panel keeps the measured fill (it has
 *  no sibling pane to stay consistent with). */
export function useControlSurfaceFill(reserve: number) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [fillMax, setFillMax] = useState(440);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const top = el.getBoundingClientRect().top;
        const next = Math.max(320, Math.round(window.innerHeight - top - reserve));
        setFillMax((prev) => (prev === next ? prev : next));
      });
    };
    measure();
    window.addEventListener("resize", measure);
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      ro.disconnect();
    };
  }, [reserve]);
  return { scrollRef, fillMax };
}

// ─────────────────────────────────────────────────────────────── The panel

export function AuditPanel({
  onSummary,
  onIntel,
  onIncidents,
}: {
  onSummary?: (summary: AuditSummary | null) => void;
  onIntel?: (intel: IntelResponse | null) => void;
  onIncidents?: (incidents: IncidentsResponse | null) => void;
}) {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  // A failed load renders the shared ErrorCard instead of an empty table that
  // lies ("No audit events match"); silent refetches keep the loaded rows on
  // screen (toast only).
  const [auditError, setAuditError] = useState<string | null>(null);
  const [summary, setSummary] = useState<AuditSummary | null>(null);
  const [intel, setIntel] = useState<IntelResponse | null>(null);
  const [incidents, setIncidents] = useState<IncidentsResponse | null>(null);
  const [incidentBusyId, setIncidentBusyId] = useState<string | null>(null);
  const [actions, setActions] = useState<string[]>([]);
  const [q, setQ] = useState("");
  // The FILTERED total (this query's match count) — the unfiltered total
  // lives in `summary`. Pagination must ride the filtered count: after
  // "Review its events" the footer said "15609 events · 313 pages" while
  // the filtered set was 41 — and Next led to empty pages.
  const [filteredTotal, setFilteredTotal] = useState(0);
  const [action, setAction] = useState("ALL");
  const [severity, setSeverity] = useState("all");
  const [page, setPage] = useState(1);
  const [traceRow, setTraceRow] = useState<AuditRow | null>(null);
  // Row actions (2026-11-28) — the Track lens + the Block shortcut. The
  // blocklist write lives behind TWO gates: the per-row busy id and the
  // self-source confirm dialog (machine #35's operator-safety law + machine
  // #57's confirm gate — every block passes the plan dialog first).
  const [trackRow, setTrackRow] = useState<AuditRow | null>(null);
  const [rowActionBusyId, setRowActionBusyId] = useState<number | null>(null);
  const [blockConfirmRow, setBlockConfirmRow] = useState<AuditRow | null>(null);
  // Zen mode — the fullscreen audit console (Maximize2 lifts, Esc exits).
  const [zen, setZen] = useState(false);
  // "Review its events" — the ledger gets scrolled into view and briefly
  // ringed, so the filter change is VISIBLE from the detections list.
  const ledgerRef = useRef<HTMLDivElement | null>(null);
  const [ledgerFlash, setLedgerFlash] = useState(false);
  const pageSize = 50;
  // 2026-11-25 equal-height pass — the measured-fill system (formerly
  // useControlSurfaceFill(64)) left the audit tab: the ledger pane now shares
  // the detections pane's fixed 320px envelope in the normal view and an
  // equal flex split in zen, so the two security surfaces always read at the
  // same height on every device (the user monitors from a phone).

  // 2026-11-25 realtime pass — the hub socket + the new-row flash (the hook
  // wiring lives just below `load`'s definition — the loader closures read
  // it lazily, never during render).
  const pendingFlashRef = useRef(false);
  const [flashRowId, setFlashRowId] = useState<number | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setRows(null);
      setAuditError(null);
    }
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (q.trim()) params.set("search", q.trim());
      if (action !== "ALL") params.set("action", action);
      if (severity !== "all") params.set("severity", severity);
      const [data, intelData, incidentsData] = await Promise.all([
        apiFetch<{
          data: AuditRow[];
          total: number;
          actions: string[];
          summary: { totalEvents: number; onPage: number; topActions: { action: string; count: number }[]; byRole: Record<string, number> };
        }>(`/api/admin/audit-logs?${params.toString()}`),
        // The intel aggregate is the security rail + threat strip; its failure
        // degrades to a quiet dash — it must never take the ledger down.
        apiFetch<IntelResponse>("/api/admin/audit-logs/intel?window=168").catch(() => null),
        // The incident ledger (detection pass + persisted findings) — same
        // degradation contract.
        apiFetch<IncidentsResponse>("/api/admin/audit-logs/incidents").catch(() => null),
      ]);
      setRows(data.data);
      // The live flash — only the load a hub frame armed (see the hook
      // wiring above); the newest row's tint fades out over ~2.6s.
      if (pendingFlashRef.current && data.data.length > 0) {
        pendingFlashRef.current = false;
        const topId = data.data[0].id;
        setFlashRowId(topId);
        window.setTimeout(() => setFlashRowId((cur) => (cur === topId ? null : cur)), 2600);
      }
      setSummary({ totalEvents: data.summary.totalEvents, byRole: data.summary.byRole });
      setFilteredTotal(data.total);
      onSummary?.({ totalEvents: data.summary.totalEvents, byRole: data.summary.byRole });
      setActions(data.actions);
      setIntel(intelData);
      onIntel?.(intelData);
      setIncidents(incidentsData);
      onIncidents?.(incidentsData);
      setAuditError(null);
    } catch (e) {
      const message = errorMessage(e, "Failed to load audit log");
      if (silent) {
        // Silent refetch — no toast (a poll must never spam), no state
        // mutation; the loaded rows stay.
        return;
      }
      toast.error(message);
      setAuditError(message);
      setRows([]);
    }
  }, [q, action, severity, page, onSummary, onIntel, onIncidents]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  // 2026-11-25 realtime pass — the hub socket + the new-row flash. The
  // hook's debounced loader arms the flash flag FIRST so the load it
  // triggers knows the refetch is live (an operator's RefreshButton click
  // must not flash anything); the newest row then wears a brief cloud tint
  // that fades when the flag clears.
  const { live: auditLive } = useAuditLive(() => {
    pendingFlashRef.current = true;
    void load(true);
  });
  // The outage fallback + the timeAgo freshness tick (60s cadence — the
  // socket carries the instants, the poll carries the clock).
  useSilentPoll({ intervalMs: 60_000, load });

  // Zen mode: Esc exits, body scroll locks (the overlay owns the viewport).
  // Esc is deferred while a stacked dialog (trace / raw record / confirm) is
  // open — Radix consumes that first Esc for itself; the next Esc leaves zen.
  // 2026-11-25 — the listener moved to the CAPTURE phase (Radix's own Escape
  // handler rides a document listener; capture sees the truth first), and the
  // stacked check stopped keying on [data-state="open"] — this Radix renders
  // DialogContent WITHOUT a data-state attribute, so the check never matched
  // and one Esc collapsed BOTH the modal and zen. "Any open dialog that is
  // not the zen overlay itself" is the real predicate.
  useEffect(() => {
    if (!zen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const stackedDialog = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')]
        .some((d) => d.getAttribute("aria-label") !== "Audit log — zen mode");
      if (stackedDialog) return;
      setZen(false);
    };
    window.addEventListener("keydown", onKey, true);
    // Shared reference-counted lock (lib/overlay-scroll-lock) — replaces the
    // snapshot-restore that could unlock under an overlay stacked above zen.
    lockBodyScroll();
    return () => {
      window.removeEventListener("keydown", onKey, true);
      unlockBodyScroll();
    };
  }, [zen]);

  const pages = Math.max(1, Math.ceil((rows === null ? 0 : filteredTotal) / pageSize));

  /** Phase 4 — the incident response surface: acknowledge/dismiss/note and
   *  block/unblock go to the incidents endpoint, then the ledger reloads.
   *  `opts.confirmSelfBlock` rides only the self-source block (the warning
   *  dialog set it — the server refuses an unconfirmed self-block). */
  const actOnIncident = useCallback(async (
    id: string,
    act: string,
    text?: string,
    opts?: { confirmSelfBlock?: boolean }
  ) => {
    setIncidentBusyId(id);
    try {
      await apiFetch("/api/admin/audit-logs/incidents", {
        method: "POST",
        body: { id, action: act, text, confirmSelfBlock: opts?.confirmSelfBlock }, // apiFetch stringifies + sets the header
      });
      toast.success(
        act === "block-source" ? "Source blocked — requests from it now get 403"
        : act === "unblock-source" ? "Source unblocked"
        : act === "acknowledge" ? "Incident acknowledged"
        : act === "dismiss" ? "Incident dismissed — fingerprint silenced"
        : act === "reopen" ? "Detection re-enabled — the fingerprint can fire again"
        : act === "note" ? "Note recorded on the incident"
        : "Incident updated"
      );
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Incident action failed"));
    } finally {
      setIncidentBusyId(null);
    }
  }, [load]);

  /** Review a source — "Review its events" on an incident. The promise is
   *  EVERYTHING this source did, so the scoped filters (action/severity)
   *  are cleared, not just the query set: a stale "Threats & attacks"
   *  selection must never narrow the investigation. The ledger then scrolls
   *  into view with a brief ring — the change must be visible from where
   *  the button sits (detections panel sits above the table). */
  const reviewSource = useCallback((ip: string) => {
    setQ(ip);
    setPage(1);
    setSeverity("all");
    setAction("ALL");
    requestAnimationFrame(() => {
      ledgerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      setLedgerFlash(true);
      window.setTimeout(() => setLedgerFlash(false), 1800);
    });
  }, []);

  // Row-action wiring (2026-11-28) — the viewer's own IP (incidents response)
  // drives the self-block gate; the blocklist set drives the trigger's
  // "Blocked" state and the menu's Block ⇄ Unblock flip.
  const viewerIp = incidents?.viewerIp ?? null;
  const blockedIpSet = useMemo(
    () => new Set(incidents?.blockedSources.map((b) => b.ip) ?? []),
    [incidents]
  );

  /** Block shortcut — POST /api/admin/blocklist with the row's source. The
   *  same lib the Detections + Blocked Sources surfaces use, so enforcement,
   *  expiry and the SECURITY_SOURCE_BLOCKED audit record are all identical. */
  const blockRowSource = useCallback(async (row: AuditRow, opts?: { confirmSelfBlock?: boolean }) => {
    if (!row.ipAddress) return;
    setRowActionBusyId(row.id);
    try {
      await apiFetch("/api/admin/blocklist", {
        method: "POST",
        body: {
          ip: row.ipAddress,
          reason: `Shortcut block — Audit Log event #${row.id}`,
          confirmSelfBlock: opts?.confirmSelfBlock,
        },
      });
      toast.success(`Source blocked — requests from ${row.ipAddress} now get 403`);
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Block failed"));
    } finally {
      setRowActionBusyId(null);
    }
  }, [load]);

  const unblockRowSource = useCallback(async (row: AuditRow) => {
    if (!row.ipAddress) return;
    setRowActionBusyId(row.id);
    try {
      await apiFetch("/api/admin/blocklist", { method: "DELETE", body: { ip: row.ipAddress } });
      toast.success(`Source unblocked — ${row.ipAddress} can reach the system again`);
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Unblock failed"));
    } finally {
      setRowActionBusyId(null);
    }
  }, [load]);

  /** The Block item's entry point — ALWAYS arms the confirm gate (machine
   *  #57, 2026-11-28: a consequential security write never fires on the click
   *  that intends it). The dialog speaks the plan before the write; self
   *  sources add the lockout warning, and the server still refuses an
   *  unconfirmed self-block even if a stale client skips the dialog. */
  const requestBlockRow = useCallback((row: AuditRow) => {
    setBlockConfirmRow(row);
  }, []);

  const zenToggle = (
    <button
      type="button"
      className={cn(ghostBtn, "shrink-0")}
      aria-label={zen ? "Exit zen mode" : "Enter zen mode — fullscreen audit log"}
      aria-pressed={zen}
      title={zen ? "Exit zen mode (Esc)" : "Zen mode — fullscreen audit log"}
      onClick={() => { setTraceRow(null); setZen((v) => !v); }}
    >
      {zen ? <Minimize2 className="h-4 w-4" aria-hidden /> : <Maximize2 className="h-4 w-4" aria-hidden />}
      {/* Icon-only on phones (accessible name rides the aria-label). */}
      <span aria-hidden className="hidden sm:inline">{zen ? "Exit" : "Zen"}</span>
    </button>
  );

  // Phase 5 — the evidence export rides the current filters (cookie auth, so
  // a plain anchor works); the download itself is audited server-side.
  const exportHref = useMemo(() => {
    const params = new URLSearchParams({ format: "csv" });
    if (q.trim()) params.set("search", q.trim());
    if (action !== "ALL") params.set("action", action);
    if (severity !== "all") params.set("severity", severity);
    return `/api/admin/audit-logs/export?${params.toString()}`;
  }, [q, action, severity]);

  const toolbar = (
    // 2026-11-25 mobile-compact pass (user: monitor from the phone) — on a
    // phone the search owns row 1, the two filters split row 2 (flex-1 each),
    // and the command cluster (live · refresh · evidence · zen) rides as ONE
    // row-3 unit instead of scattering; desktop keeps the exact wrap grammar.
    // The search carries sm:basis-72 + sm:grow (NOT sm:flex-1 — the shorthand
    // would reset flex-basis back to 0% and undo the basis) so its hypothetical
    // row size is real: a basis-0 item never triggers a wrap and grew only into
    // whatever the command tail left over (a ~147px search on a 1600px
    // console). The cluster's sm:ml-auto pins it right on whichever line it
    // lands.
    <div className="flex flex-wrap items-center gap-3">
      {zen ? (
        <div className="flex min-w-0 items-center gap-2.5 pr-1">
          <IconChip icon={ScrollText} tone="plum" size={36} iconSize={16} />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-ink">Audit log — Zen</div>
            <div className="num truncate text-xs text-ash">
              {summary?.totalEvents ?? "—"} events
              {/* Phones have no Esc — the hint is desktop-only furniture. */}
              <span className="hidden sm:inline"> · Esc to exit</span>
            </div>
          </div>
        </div>
      ) : null}
      <Input
        leftIcon={<Search className="h-4 w-4" aria-hidden />}
        aria-label="Search audit log"
        value={q}
        onChange={(next) => { setQ(next); setPage(1); }}
        placeholder="Search descriptions, actors, IPs…"
        className="w-full min-w-0 sm:max-w-xl sm:basis-72 sm:grow"
      />
      {/* No ml-auto here: an auto margin would absorb the row's free space
          BEFORE the search's flex-grow could (the search used to starve at
          its placeholder width). The search growing pushes the whole command
          tail right instead — same grammar, sane widths. */}
      <Select className={zen ? "min-w-0 flex-1 sm:w-40 sm:flex-none" : "min-w-0 flex-1 sm:w-44 sm:flex-none"} value={severity} onValueChange={(v) => { setSeverity(v); setPage(1); }}>
        <SelectTrigger className="min-h-[40px] rounded-full border-border bg-white"><span className="sr-only">Severity filter</span><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All events</SelectItem>
          <SelectItem value="threats">Threats &amp; attacks</SelectItem>
          <SelectItem value="auth">Sign-in failures</SelectItem>
        </SelectContent>
      </Select>
      <Select className="min-w-0 flex-1 sm:w-48 sm:flex-none" value={action} onValueChange={(v) => { setAction(v); setPage(1); }}>
        <SelectTrigger className="min-h-[40px] rounded-full border-border bg-white"><span className="sr-only">Action filter</span><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">All actions</SelectItem>
          {actions.map((a) => <SelectItem key={a} value={a}>{humanize(a)}</SelectItem>)}
        </SelectContent>
      </Select>
      {/* Own row on phones (w-full) so the flex-1 filters keep row 2; at sm+
          it shrinks to content and ml-auto pins it to the line's right end. */}
      <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto sm:gap-3">
        {/* The connection truth (2026-11-25 realtime pass) — Live while the
            audit-hub socket is up; the 60s poll + refresh button cover the gap. */}
        <LivePill live={auditLive} />
        <RefreshButton onRefresh={() => load(true)} />
        <a
          className={cn(ghostBtn, "shrink-0")}
          href={exportHref}
          download
          aria-label="Export audit evidence (CSV)"
          title="Export the filtered ledger as CSV evidence"
        >
          <Download className="h-4 w-4" aria-hidden />
          {/* Icon-only on phones (accessible name rides the aria-label). */}
          <span aria-hidden className="hidden sm:inline">Evidence</span>
        </a>
        {zenToggle}
      </div>
    </div>
  );

  const scrollBox = (
    <div
      // Equal-height pass — normal view: a fixed 320px pane (the SAME
      // min-h-80/max-h-80 envelope the detections pane rides); zen: an equal
      // flex sibling with the same 160px floor as the detections pane.
      className={
        zen
          ? "min-h-40 flex-1 overflow-y-auto scroll-thin"
          : "min-h-80 max-h-80 overflow-y-auto scroll-thin"
      }
    >
      {/* The audit ledger runs one notch tighter than the shared Table
          default (px-3 cells): six columns of security data must fit the
          240px-rail settings shell without horizontal scroll.
          Column-width pass (user QA 2026-11-26): lg+ switches the ledger to
          table-fixed with proportional tracks so the cells USE the available
          width — text no longer ellipses at arbitrary pixel caps while a
          huge gap sits before the next column. Mobile keeps the auto layout
          (compact caps + the horizontal scroll pattern). */}
      <Table className="lg:table-fixed [&_th]:px-3 [&_td]:px-3">
        <TableHeader>
          <TableRow>
            <TableHead className="lg:w-[21%]">User</TableHead>
            <TableHead className="lg:w-[15%]">Action</TableHead>
            <TableHead>Target</TableHead>
            <TableHead className="hidden lg:w-[12%] lg:table-cell">Location</TableHead>
            <TableHead className="text-right lg:w-[76px]">Time</TableHead>
            <TableHead className="text-right lg:w-[104px]">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows === null &&
            Array.from({ length: 6 }).map((_, i) => (
              <TableRow key={`skeleton-${i}`}>
                <TableCell colSpan={6}>
                  <SkeletonRows rows={1} rowClassName="h-6" />
                </TableCell>
              </TableRow>
            ))}
          {rows?.length === 0 && (
            <TableRow>
              <TableCell colSpan={6}>
                <EmptyState icon={ScrollText} tone="plum" title="No audit events match" compact />
              </TableCell>
            </TableRow>
          )}
          {rows?.map((r) => (
            <TableRow
              key={r.id}
              tabIndex={0}
              aria-label={`View trace for ${auditActionLabel(r.action)}`}
              title="Click to view the event trace"
              onClick={() => setTraceRow(r)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setTraceRow(r);
                }
              }}
              className={cn(
                "cursor-pointer transition-colors hover:bg-fog/60 focus-visible:bg-fog/60 focus-visible:outline-none",
                flashRowId === r.id && "bg-cloud/80"
              )}
            >
              <TableCell>
                <div className="flex items-center gap-2.5">
                  <RiskDot threat={r.threat} />
                  <Avatar size="sm">
                    {r.avatarUrl ? <AvatarImage src={r.avatarUrl} alt={r.userLabel ?? "System"} /> : null}
                    <AvatarFallback>{auditInitials(r.userLabel)}</AvatarFallback>
                  </Avatar>
                  <span
                    className="min-w-0 max-w-[105px] flex-1 truncate text-sm font-medium sm:max-w-[130px] lg:max-w-none"
                    title={r.userLabel ?? "System"}
                  >
                    {r.userLabel ?? "System"}
                    {r.userRole ? (
                      <span className="num ml-1.5 text-xs text-stone">{r.userRole}</span>
                    ) : null}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant={auditBadgeVariant(r.action)} size="sm" className="max-w-full">
                  <span className="max-w-[140px] truncate lg:max-w-full" title={humanize(r.action)}>
                    {humanize(r.action)}
                  </span>
                </Badge>
              </TableCell>
              <TableCell className="font-mono text-[13px]">
                <span
                  className="block max-w-[170px] truncate sm:max-w-[200px] lg:max-w-full"
                  title={r.description ?? undefined}
                >
                  {r.description ?? "-"}
                </span>
              </TableCell>
              <TableCell className="hidden lg:table-cell">
                <LocationCell intel={r.ipIntel} />
              </TableCell>
              <TableCell
                className="text-stone whitespace-nowrap text-right text-sm"
                title={formatDateTime(r.timestamp)}
              >
                {timeAgo(r.timestamp)}
              </TableCell>
              <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-end">
                  <RowActionsMenu
                    row={r}
                    blocked={!!r.ipAddress && blockedIpSet.has(r.ipAddress)}
                    viewerIp={viewerIp}
                    busy={rowActionBusyId === r.id}
                    onTrack={setTrackRow}
                    onBlockRequest={requestBlockRow}
                    onUnblock={(row) => void unblockRowSource(row)}
                  />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  // Shared overlays — the Track lens and the self-block warning render in
  // BOTH the normal tab and the zen console (the trace modal's pattern).
  const trackModal = <UserTrackModal row={trackRow} onClose={() => setTrackRow(null)} />;
  // The block gate (machine #57) — the shared confirm for the ledger's
  // Block shortcut, armed for EVERY row (self sources add the lockout
  // warning and ride confirmSelfBlock). Unblock stays one-click — the
  // rescue-path law (machine #35).
  const isSelfBlockSource = !!blockConfirmRow?.ipAddress && !!viewerIp && blockConfirmRow.ipAddress === viewerIp;
  const blockConfirmDialog = (
    <ConfirmDialog
      request={blockConfirmRow ? {
        title: isSelfBlockSource ? "Block your own session's IP?" : "Block this source?",
        tone: "bad",
        description: (
          <>
            The instant this confirms, every request RMIS receives from{" "}
            <span className="num font-semibold text-ink">{blockConfirmRow.ipAddress}</span> is refused with a bare 403 —
            sign-ins, forms, every route — before it reaches any handler. The block lands on the audit trail and stays
            reviewable (and reversible) under Settings › Blocked Sources.
          </>
        ),
        facts: [
          { label: "Source", value: <span className="num">{blockConfirmRow.ipAddress}</span> },
          { label: "Event", value: <>#{blockConfirmRow.id} — {blockConfirmRow.userLabel ?? "System"}</> },
          { label: "Reason", value: `Shortcut block — Audit Log event #${blockConfirmRow.id}` },
        ],
        warning: isSelfBlockSource ? (
          <>
            This is the address you are signed in from right now. Confirming 403s your own session — you would need
            another administrator (or server access) to lift the block.
          </>
        ) : undefined,
        confirmLabel: "Block source",
        cancelLabel: isSelfBlockSource ? "Keep my access" : "Cancel",
      } : null}
      onClose={() => setBlockConfirmRow(null)}
      onConfirm={() => {
        const r = blockConfirmRow;
        if (r) void blockRowSource(r, { confirmSelfBlock: isSelfBlockSource });
      }}
    />
  );

  const threatStrip = <ThreatStrip intel={intel} onReview={() => { setSeverity("threats"); setPage(1); }} />;

  const detections = (
    <IncidentsPanel
      data={incidents}
      busyId={incidentBusyId}
      onAct={(id, act, text) => void actOnIncident(id, act, text)}
      onReviewSource={reviewSource}
      zen={zen}
    />
  );

  const ledger = auditError ? (
    <ErrorCard
      title="Couldn't load the audit log"
      description={auditError}
      onRetry={() => void load()}
    />
  ) : (
    <div
      ref={ledgerRef}
      className={cn(
        "scroll-mt-4 rounded-xl transition-shadow duration-500",
        zen && "flex min-h-0 flex-1 flex-col",
        ledgerFlash && "ring-2 ring-ring/50"
      )}
    >
      <Frame spacing="xs" className={zen ? "flex min-h-0 flex-1 flex-col" : undefined}>
        <FramePanel className={cn("p-0!", zen && "flex min-h-0 flex-1 flex-col")}>
          {scrollBox}
        </FramePanel>
      </Frame>
    </div>
  );

  const pagination = pages > 1 ? (
    <Pagination page={page} pageCount={pages} total={filteredTotal} onPage={setPage} unit="events" />
  ) : null;

  // Zen — the fullscreen console: toolbar bar, threat strip, the ledger
  // filling the viewport, pagination pinned at the bottom. Esc exits.
  // 2026-11-25 mobile pass — the overlay PORTALS to document.body: the app
  // shell's content column carries will-change-transform, which both creates
  // a stacking context (the overlay's z-50 was trapped under the shell
  // chrome) and becomes the containing block for fixed descendants (the
  // "fullscreen" overlay rendered inside the column, under the mobile brand
  // bar and above nothing). Portaled, z-50 competes at body level and the
  // console genuinely owns the viewport on every device.
  if (zen) {
    return createPortal(
      <div className="fixed inset-0 z-50 flex flex-col bg-background" role="dialog" aria-label="Audit log — zen mode">
        <div className="border-b border-border px-4 py-3 sm:px-6">
          {toolbar}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 py-4 sm:px-6">
          {threatStrip}
          {detections}
          {ledger}
          {pagination}
        </div>
        <AuditTraceModal row={traceRow} onClose={() => setTraceRow(null)} blockedIps={incidents?.blockedSources.map((b) => b.ip)} />
        {trackModal}
        {blockConfirmDialog}
      </div>,
      document.body
    );
  }

  return (
    <div className="space-y-4">
      {toolbar}
      {threatStrip}
      {detections}
      {ledger}
      {pagination}
      {/* Real-event trace for the clicked log (read-only; mounts per row). */}
      <AuditTraceModal row={traceRow} onClose={() => setTraceRow(null)} blockedIps={incidents?.blockedSources.map((b) => b.ip)} />
      {/* Row-action overlays — the 24-hour Track lens + the block gate. */}
      {trackModal}
      {blockConfirmDialog}
    </div>
  );
}

// ─────────────────────────────────────────────────────── Settings rail cards

/** The compact left-rail audit summary (totals + role split). */
export function AuditSummaryRail({ summary }: { summary: AuditSummary | null }) {
  return (
    <RailLedger
      ariaLabel="Audit log summary"
      loading={summary === null}
      rows={[
        { label: "Total events", value: summary?.totalEvents ?? "-" },
        { label: "Admin", value: summary?.byRole?.ADMIN ?? "-" },
        { label: "Evaluator", value: summary?.byRole?.EVALUATOR ?? "-" },
        { label: "Applicant", value: summary?.byRole?.APPLICANT ?? "-" },
      ]}
    />
  );
}

/** The security rail — the intel aggregate's quiet twin: totals + the
 *  highest-weight source with its network verdict, plus the incident ledger
 *  count (Phase 3). Empty state renders the all-clear line (an explicit
 *  "no attack activity" beats silence). */
export function SecurityRail({
  intel,
  incidents,
}: {
  intel: IntelResponse | null;
  incidents: IncidentsResponse | null;
}) {
  const top = intel?.topSources[0] ?? null;
  const days = intel ? Math.max(1, Math.round(intel.windowHours / 24)) : 7;
  return (
    <div className="space-y-2">
      <RailLedger
        ariaLabel="Security intelligence"
        loading={intel === null}
        rows={[
          { label: "Active incidents", value: incidents ? incidents.counts.open : "-" },
          { label: `Threat events (${days}d)`, value: intel ? intel.totals.threatEvents : "-" },
          { label: "Attacker sources", value: intel ? intel.totals.attackerIps : "-" },
          { label: "Failed sign-ins", value: intel ? intel.totals.authFailures : "-" },
          { label: "Staff-door probes", value: intel ? intel.totals.staffDoorProbes : "-" },
          { label: "Blocked sources", value: incidents ? incidents.blockedSources.length : "-" },
        ]}
      />
      {intel ? (
        intel.totals.threatEvents > 0 && top ? (
          <p className="px-1 text-xs leading-relaxed text-ash">
            Top source{" "}
            <span className="num text-ash">{top.ip}</span>
            {top.geo?.city ? ` — ${top.geo.city}, ${top.geo.countryCode ?? ""}` : ""}
            {top.geo?.isHosting ? " · datacenter" : ""}
            {top.bruteForce ? " · brute force" : ""}.
          </p>
        ) : (
          <p className="px-1 text-xs leading-relaxed text-ash">
            No attack activity in the window.
          </p>
        )
      ) : null}
    </div>
  );
}
