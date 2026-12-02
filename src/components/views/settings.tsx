"use client";

// ============================================================================
// RMIS — Admin settings (spec §7.14, `#/settings?tab=users|audit|email`).
// Sub-nav: Audit Log / AI Provider / Email Notices / Contact Requests. Deep
// linkable; the dashboard links to ?tab=audit.
// Task 32 (user) — the SMS Gateway page is DELETED (tab, panel, and the
// /api/admin/sms route); Email Notices is the only messaging surface.
// Task 32 — the user dialogs carry the sign-in/sign-up look: bordered dialog
// cards, auth header typography, icon-led fields with reserved error lines,
// and the auth-exact error timing via useAuthErrors — rules derived on every
// render, revealed once a field was left (onBlur) or the form submitted,
// clearing the moment it is fixed. Official StatefulButton submit.
// Task 33 (user) — the Email Notices tab carries the Audit Log's
// control-surface anatomy: the audit toolbar (search + status filter + a
// Test send dialog command), the measured-fill table with NO heading row or
// provider card, and every row opening a real-data delivery trace modal
// (recipient timeline + ±30 min gateway-activity lenses, built client-side
// from the same one-pass ledger). Provider/stats moved to the left rail.
// 2026-11-24 — enterprise-minimal alignment pass (ErrorCard load failures, trace-modal dialog chrome, stone table ink, field-level test-send validation).
// 2026-11-24 (batch 2-e) — presentation-consistency pass: both toolbar lens
// selects sit on the 40px capsule step (unified w-56, rounded-full white
// triggers), the trace-modal lens tiles follow the interior-inversion rule
// (white + hairline inside the white dialog, no cloud tint), and the retired
// imports are gone. Zero handler/fetch/state changes.
// 2026-11-25 security pass — the Audit Log panel moved to its own module
// (views/audit-panel.tsx): the Vercel-grade ledger, the threat classifier,
// the source-IP dossier, the c-trace-11 raw-record JSON dialog and zen mode
// all live there now; Settings keeps the shared span-tree renderer imports
// (the email trace modal reuses them — ONE renderer, two data sources).
// ============================================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "@/lib/toast";
import {
  Bot, Inbox, Mail, Megaphone, Search, Send, ShieldBan, ShieldCheck, Wrench,
} from "lucide-react";
import { useSession } from "@/components/session-provider";
// BEUI Phase 8 — official Input (beui.dev/r/input, vendored at
// src/components/motion/input): label prop renders the field's own label,
// onChange receives the string, error drives the animated message line.
import { Input } from "@/components/motion/input";
import { Textarea } from "@/components/forms/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/motion/select";
import { EmptyState, ErrorCard, IconChip, PageHeader, Pagination, RefreshButton, SkeletonRows, dialogScroll } from "@/components/ui/shell";
// Task 29 (user) — the Users & Security roster joins the Users-page anatomy
// through the shared DataLedger kit (rail left, capped-height grid right).
// Task 33 (user) — the Email delivery log moved OUT of DataLedger into the
// Audit Log's control-surface anatomy (toolbar + measured-fill Table +
// per-row trace modals); the audit tab keeps that same anatomy.
import { RailLedger } from "@/components/ui/data-ledger";
import { SettingsShell } from "@/components/views/settings-shell";
import { isEmailShape, useAuthErrors } from "@/components/forms/field-errors";
import { StatefulButton } from "@/components/motion/button";
// Task 18 — the Audit Log panel renders as the EXACT reui c-table-9 template
// (Frame › FramePanel p-0 › ui/table; Avatar + Badge + mono target + right
// time) — that template block moved with the panel into views/audit-panel.tsx.
// The email trace modal reuses the span-tree renderer + wire types from
// there (ONE renderer, two data sources), so the two trace modals cannot
// drift apart.
import {
  AuditPanel, AuditSummaryRail, SecurityRail, TraceSpanRow,
  useControlSurfaceFill,
  auditActionLabel,
  type AuditSummary, type IncidentsResponse, type IntelResponse, type TraceResponse, type TraceSpan,
} from "@/components/views/audit-panel";
import { Badge } from "@/components/reui/badge";
import { Frame, FramePanel } from "@/components/reui/frame";
import {
  auditBadgeVariant, auditInitials, emailBadgeVariant, emailInitials,
} from "@/components/ui/log-badges";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
// Task: audit trace modal — vendored shadcn "base" Trace (span tree) rendered
// from REAL audit events built by /api/admin/audit-logs/trace.
import {
  Trace, TraceCollapsible, TraceCollapsibleContent, TraceCollapsibleTrigger,
  TraceDescription, TraceIcon, TraceLine, TraceTitle,
} from "@/components/ui/trace";
// Task 27 — the Contact Requests panel moved into its own view module so the
// EVALUATOR rail can hang it off the sidebar; Admin Settings' Contact tab
// embeds the SAME panel (one component, both surfaces).
import { ContactRequestsPanel } from "@/components/views/contact-requests";
// 2026-11-25 — the Blocked Sources panel: the management side of the source
// blocklist (machine #35) — the list of cut-off sources, manual blocks and
// the unblock rescue action, so lifting a block never leaves Settings.
import { BlockedSourcesPanel } from "@/components/views/blocked-sources-panel";
// 2026-11-25 — the Announcements panel: the management side of the portal
// notice feed (publish / edit / retire) — the writer surface the applicant
// home's rail never had, ADMIN + EVALUATOR per the staff-workforce pass.
import { AnnouncementsAdminPanel } from "@/components/views/announcements-admin-panel";
// Task 2026-11-23 — the AI Provider panel: the admin's OpenAI-compatible
// endpoint configuration (Settings → AI Provider, ADMIN only).
import { AiProviderPanel } from "@/components/views/ai-provider-panel";
// 2026-11-25 — the maintenance panel: the system-wide gate switch (ADMIN via
// system.maintain; the takeover + API lock live in lib/maintenance*.ts).
import { MaintenancePanel } from "@/components/views/maintenance-panel";
import { apiFetch, errorMessage, formatDateTime, humanize, timeAgo } from "@/lib/client";
import { canUse } from "@/lib/capabilities";
import { useHashRoute, navigate } from "@/lib/router";
import { deliveryStatusMeta } from "@/lib/status-ui";
import { cn } from "@/lib/utils";
import { ghostBtn } from "@/components/ui/buttons";

// QA 2026-02: Settings contents are role-scoped — administrators get the system
// configuration set (Audit Log, Email Notices, Contact Requests); evaluators get
// Email Notices (read-only) + Contact Requests, per the approved module map.
// Task 32 (user): the SMS Gateway page was deleted. Task 62 (user): Users &
// Security left Settings for the dedicated Team & Access view (the dynamic-role
// identity hub) — accounts are people management, not system configuration.
// 2026-11-25 remote-monitor pass: tabs gate on the session's CAPABILITY
// checklist (canUse) instead of role names — system tiers resolve their
// display checklist to the exact same tabs as before, and dynamic roles
// (e.g. the remote-monitoring role) get the sections their checklist carries.
const ALL_TABS = [
  { key: "audit", label: "Audit Log", icon: ShieldCheck, cap: "audit.view" },
  { key: "blocked", label: "Blocked Sources", icon: ShieldBan, cap: "settings.manage" },
  { key: "maintenance", label: "Maintenance", icon: Wrench, cap: "system.maintain" },
  { key: "announcements", label: "Announcements", icon: Megaphone, cap: "notices.manage" },
  { key: "ai", label: "AI Provider", icon: Bot, cap: "settings.manage" },
  { key: "email", label: "Email Notices", icon: Mail, cap: "email.view" },
  { key: "contact", label: "Contact Requests", icon: Inbox, cap: "contact.manage" },
] as const;

type TabKey = (typeof ALL_TABS)[number]["key"];

// Monogram initials, filter chips, pagination and the audit-feed rows are the
// shared primitives (ui/shell + ui/audit-row) — no local copies.

// ── Users & Security — RETIRED (Task 62) ────────────────────────────────────
// Account management moved to the dedicated Team & Access view (src/components/
// views/team.tsx): the roster, the create/edit dialogs and the role dropdown
// all live there now, rebuilt around the dynamic-role registry. Settings keeps
// the system-configuration sections only (Audit / Email / Contact).

// ── Audit Log — MOVED (2026-11-25 security pass) ─────────────────────────
// The entire audit surface (ledger, threat strip, source dossier, trace
// modal, zen mode, rail cards) lives in views/audit-panel.tsx now. The
// email trace modal below reuses its span-tree renderer + types.

// ─────────────────────────────────────────────── Email notices panel

type MsgLog = {
  id: number;
  to: string;
  subject?: string;
  message?: string;
  provider: string;
  status: string;
  error: string | null;
  createdAt: string;
  attachments?: string | null;
};

type MsgPanelData = {
  provider: string;
  configured: boolean;
  stats: { total: number; sent: number; failed: number; skipped?: number; mock?: number; last24h: number };
};

// Task 33 (user) — the Email tab carries the Audit Log's control-surface
// anatomy, including the per-row trace modal. The email ledger loads in one
// pass, so the trace is built CLIENT-SIDE from the same real logs — same
// semantics as /api/admin/audit-logs/trace: the clicked email is the root
// span; two REAL lenses (every other delivery to the same recipient, and
// every delivery inside a ±30 min gateway window) with real inter-event
// gaps; failed deliveries render as error spans; attributes are the stored
// record fields. Nothing is synthesized.

/** Outcome → span name + error flag (the audit action grammar). Derives
 *  from the ONE delivery-status vocabulary (status-ui deliveryStatusMeta)
 *  — the label grammar keeps the trace-modal copy, the variant decides the
 *  error flag, so a new stored status renders instead of lying as "sent". */
function emailSpanMeta(status: string): { name: string; error: boolean } {
  const meta = deliveryStatusMeta(status);
  const name =
    meta.label === "Sent" ? "Email sent"
    : meta.label === "Failed" ? "Email failed"
    : meta.label === "Skipped" ? "Email skipped"
    : meta.label === "Mock" ? "Email logged (mock)"
    : meta.label === "Queued" ? "Email queued"
    : `Email ${meta.label.toLowerCase()}`;
  return { name, error: meta.variant === "bad" };
}

/** Real stored fields → OTel-style attribute pairs (order-stable). */
function emailAttributes(l: MsgLog): Record<string, string> {
  const attrs: Record<string, string> = {
    "email.id": String(l.id),
    "email.to": l.to,
    "email.provider": l.provider,
    "email.status": l.status,
    "email.time": l.createdAt,
  };
  if (l.subject) attrs["email.subject"] = l.subject;
  if (l.error) attrs["email.error"] = l.error;
  return attrs;
}

/** Client-side twin of the audit trace builder — same span math, real rows. */
function buildEmailTrace(logs: MsgLog[], anchor: MsgLog, windowMinutes = 30): TraceResponse {
  const t = (l: MsgLog) => new Date(l.createdAt).getTime();
  const isoMs = (iso: string) => new Date(iso).getTime();

  const spansWithGaps = (rows: MsgLog[], prefix: string): TraceSpan[] =>
    rows.map((l, i) => {
      const next = rows[i + 1];
      const meta = emailSpanMeta(l.status);
      return {
        id: `${prefix}-${l.id}`,
        name: meta.name,
        icon: "http" as const,
        ms: next ? Math.max(0, t(next) - t(l)) : 0,
        at: l.createdAt,
        ...(meta.error ? { error: true } : {}),
        ...(l.id === anchor.id ? { anchor: true } : {}),
        attributes: emailAttributes(l),
      };
    });

  // Lens 1 — the recipient's full delivery history (same address).
  const recipientRows = logs
    .filter((l) => l.to.trim().toLowerCase() === anchor.to.trim().toLowerCase() && l.id !== anchor.id)
    .sort((a, b) => t(a) - t(b)); // oldest first

  // Lens 2 — everything the gateway handled around the click (±window).
  const windowMs = windowMinutes * 60_000;
  const anchorT = t(anchor);
  const gatewayRows = logs
    .filter((l) => l.id !== anchor.id && Math.abs(t(l) - anchorT) <= windowMs)
    .sort((a, b) => Math.abs(t(a) - anchorT) - Math.abs(t(b) - anchorT))
    .slice(0, 40)
    .sort((a, b) => t(a) - t(b)); // oldest first

  const recipientSpans = spansWithGaps(recipientRows, "recipient");
  const gatewaySpans = spansWithGaps(gatewayRows, "gateway");

  const children: TraceSpan[] = [];
  if (recipientSpans.length > 0) {
    children.push({
      id: "group-recipient",
      name: `Recipient timeline — ${anchor.to}`,
      icon: "database",
      ms: 0,
      at: recipientSpans[0].at,
      children: recipientSpans,
    });
  }
  if (gatewaySpans.length > 0) {
    children.push({
      id: "group-gateway",
      name: `Gateway activity (±${windowMinutes} min)`,
      icon: "server",
      ms: 0,
      at: gatewaySpans[0].at,
      children: gatewaySpans,
    });
  }
  // Group spans cover their own windows (child gaps telescope to it).
  for (const child of children) {
    const list = child.children ?? [];
    child.ms = list.length > 1 ? isoMs(list[list.length - 1].at) - isoMs(list[0].at) : 0;
  }

  const allTimes = [anchorT, ...recipientRows.map(t), ...gatewayRows.map(t)];
  const rootMs = allTimes.length > 1 ? Math.max(...allTimes) - Math.min(...allTimes) : 0;

  const anchorMeta = emailSpanMeta(anchor.status);
  const root: TraceSpan = {
    id: "root",
    name: anchorMeta.name,
    icon: "http",
    ms: rootMs,
    at: anchor.createdAt,
    ...(anchorMeta.error ? { error: true } : {}),
    anchor: true,
    attributes: emailAttributes(anchor),
    ...(children.length > 0 ? { children } : {}),
  };

  // "Hot" span — failure spans preferred, then the largest real gap.
  let hotId: string | null = null;
  if (children.length > 0) {
    const leaves = children.flatMap((g) => g.children ?? []);
    const errorLeaves = leaves.filter((s) => s.error);
    const pool = errorLeaves.length > 0 ? errorLeaves : leaves;
    hotId = pool.reduce((best, s) => (s.ms > best.ms ? s : best), pool[0]).id;
  }

  return {
    root,
    hotId,
    rootMs,
    windowMinutes,
    // source = IP-source bucket in the audit grammar — the email trace has no
    // IP source surface (renders entity + gateway activity only), so 0.
    counts: { entity: recipientSpans.length, actor: gatewaySpans.length, source: 0 },
    entityLabel: anchor.to,
    actorLabel: null,
    source: null,
  };
}

/** The email delivery trace modal — the audit trace modal over client-built
 *  spans (synchronous: the whole ledger is already loaded, so there is no
 *  fetch and no loading state). Read-only — opening a trace writes nothing. */
function EmailTraceModal({ row, logs, onClose }: { row: MsgLog | null; logs: MsgLog[]; onClose: () => void }) {
  const trace = useMemo(() => (row ? buildEmailTrace(logs, row) : null), [row, logs]);

  return (
    <Dialog open={!!row} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className={cn(dialogScroll, "rounded-3xl border border-border bg-white", "sm:max-w-3xl")}
        ariaLabel={row ? `Delivery trace — ${emailSpanMeta(row.status).name}` : "Delivery trace"}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 pr-6">
            <IconChip icon={Mail} tone="emerald" size={32} iconSize={15} />
            <span className="min-w-0 truncate">Trace — {row ? emailSpanMeta(row.status).name : ""}</span>
          </DialogTitle>
          <DialogDescription>
            {row?.subject ?? row?.message ?? "No subject recorded"}
            {row ? <span className="num block text-xs">{formatDateTime(row.createdAt)}</span> : null}
          </DialogDescription>
        </DialogHeader>

        {row && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-body-gray">
            <span className="inline-flex items-center gap-1.5">
              <Avatar size="sm">
                <AvatarFallback>{emailInitials(row.to)}</AvatarFallback>
              </Avatar>
              <span className="font-mono">{row.to}</span>
            </span>
            <Badge variant={emailBadgeVariant(row.status)} size="sm">{humanize(row.status)}</Badge>
            <span className="font-mono">{humanize(row.provider)}</span>
            <span className="font-mono">message #{row.id}</span>
          </div>
        )}

        {trace?.root && (
          <>
            {/* Interior inversion — same white + hairline lens tile as the
                audit trace modal (white dialog, white tile). */}
            <div className="rounded-xl border border-border bg-white p-3">
              <Trace>
                <TraceSpanRow span={trace.root} hotId={trace.hotId} rootMs={trace.rootMs} isRoot />
              </Trace>
            </div>
            <p className="text-xs leading-relaxed text-body-gray">
              Reconstructed from real delivery logs — elapsed values are actual gaps between
              consecutive sends; attributes are the stored record fields. Lenses: recipient
              timeline ({trace.counts.entity} emails)
              {" · "}gateway activity ±{trace.windowMinutes} min ({trace.counts.actor} emails).
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

type MsgPage = MsgPanelData & { logs: MsgLog[]; nextCursor: number | null };

function EmailPanel({ readOnly = false, nav }: { readOnly?: boolean; nav: React.ReactNode }) {
  const [data, setData] = useState<MsgPanelData | null>(null);
  // Task 29 — the whole delivery ledger loads in one pass (100/page cursor
  // pages, capped at 10 pages = 1,000 rows) so the control table holds every
  // log and the trace modal can build its lenses from the same real rows.
  const [logs, setLogs] = useState<MsgLog[]>([]);
  // Task 33 — the audit-toolbar grammar: search + status filter over the
  // loaded ledger (client-side), and rows that open the delivery trace.
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [traceRow, setTraceRow] = useState<MsgLog | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // 2026-11-24 — a failed load renders the shared ErrorCard instead of a
  // fabricated "mock provider" panel; silent refetches keep the loaded
  // ledger on screen (toast only).
  const [emailError, setEmailError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setData(null);
      setLogs([]);
      setEmailError(null);
    }
    try {
      const first = await apiFetch<MsgPage>(`/api/admin/email?limit=100`);
      const all = [...first.logs];
      let cursor = first.nextCursor;
      for (let i = 0; i < 9 && cursor !== null; i++) {
        const res = await apiFetch<MsgPage>(`/api/admin/email?before=${cursor}&limit=100`);
        all.push(...res.logs);
        cursor = res.nextCursor;
      }
      setData({ provider: first.provider, configured: first.configured, stats: first.stats });
      setLogs(all);
      setEmailError(null);
    } catch (e) {
      const message = errorMessage(e, "Failed to load");
      if (silent) {
        // Silent refresh (the post-test-send reload) — stay silent: no toast,
        // no state mutation; the loaded ledger stays on screen.
        return;
      }
      toast.error(message);
      setEmailError(message);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // 2026-11-24 — the test-send form joins the house auth-error pattern
  // (team.tsx create-account): rules derive on every render, reveal once the
  // field is left or the form is submitted, and clear the moment it is fixed.
  const testRules = {
    to: !to.trim()
      ? "Recipient email is required"
      : !isEmailShape(to.trim())
        ? "Enter a valid email address."
        : undefined,
  };
  const { shown: testShown, touch: testTouch, touchAll: testTouchAll, reset: testReset } = useAuthErrors(testRules);

  const testSend = async () => {
    testTouchAll();
    if (testRules.to) return;
    setBusy(true);
    try {
      const body = { to, subject: subject || undefined, message: message || undefined };
      const res = await apiFetch<{ email?: { status: string } }>("/api/admin/email", { method: "POST", body });
      const result = res.email?.status ?? "sent";
      if (result === "sent") toast.success("Test email sent");
      else if (result === "mock") toast.info("Test email logged in mock mode", { description: "Configure a provider to deliver for real." });
      else if (result === "skipped") toast.warning("Recipient skipped", { description: "Check the address format." });
      else toast.error("Delivery failed. Check the logs");
      // The attempt is logged either way — close the dialog and let the
      // refreshed control table show the new row (Task 33 audit anatomy).
      setTestOpen(false);
      setTo("");
      setSubject("");
      setMessage("");
      testReset();
    } catch (e) {
      toast.error(errorMessage(e, "Send failed"));
    } finally {
      setBusy(false);
      // Refresh the ledger even after a failed attempt — the row is logged
      // (status "failed") and the admin should see it without leaving the tab.
      await load(true);
    }
  };

  // Task 33 — the rail carries the stats AND the provider identity (the
  // provider card retired with the tab's card furniture).
  const tiles: { label: string; value: React.ReactNode }[] = [
    { label: "Total", value: data?.stats.total ?? "-" },
    { label: "Sent", value: data?.stats.sent ?? "-" },
    { label: "Failed", value: data?.stats.failed ?? "-" },
    { label: "Last 24h", value: data?.stats.last24h ?? "-" },
    { label: "Provider", value: data ? (data.provider === "mock" ? "Mock (log only)" : humanize(data.provider)) : "-" },
  ];

  // Task 33 — audit-toolbar grammar: client-side search + status filter over
  // the whole loaded ledger.
  const filtered = useMemo(() => {
    let out = logs;
    const needle = q.trim().toLowerCase();
    if (needle) {
      out = out.filter((l) =>
        `${l.to} ${l.subject ?? ""} ${l.message ?? ""} ${l.error ?? ""}`.toLowerCase().includes(needle)
      );
    }
    if (status !== "ALL") out = out.filter((l) => l.status === status);
    return out;
  }, [logs, q, status]);

  // The email table IS the control surface (the audit anatomy) — it fills
  // the viewport from its top edge down; no pagination row sits below, so
  // the reserve is just breathing room.
  const { scrollRef, fillMax } = useControlSurfaceFill(24);

  return (
    <SettingsShell
      nav={nav}
      rail={<RailLedger ariaLabel="Email summary" loading={data === null} rows={tiles} />}
    >
      <div className="space-y-4">
        {/* Task 33 — the audit toolbar: search + status filter, with the
            test-send action (admin only) as the panel's single command.
            2026-11-25 toolbar pass — same grammar as the audit toolbar: the
            search carries a real sm basis (a basis-0 item never wraps and
            starves), the status filter drops its ml-auto (an auto margin
            absorbs free space BEFORE flex-grow, shrinking the search to its
            placeholder width). On a phone: search row 1, filter row 2, the
            command cluster wraps as one unit. */}
        <div className="flex flex-wrap items-center gap-3">
          <Input
            leftIcon={<Search className="h-4 w-4" aria-hidden />}
            aria-label="Search email notices"
            value={q}
            onChange={(next) => setQ(next)}
            placeholder="Search recipients and subjects…"
            className="w-full min-w-0 sm:max-w-xl sm:basis-72 sm:grow"
          />
          <Select className="w-full min-w-0 flex-1 sm:w-56 sm:flex-none" value={status} onValueChange={setStatus}>
            <SelectTrigger className="min-h-[40px] rounded-full border-border bg-white"><span className="sr-only">Status filter</span><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              <SelectItem value="sent">Sent</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
              <SelectItem value="skipped">Skipped</SelectItem>
              <SelectItem value="mock">Mock</SelectItem>
            </SelectContent>
          </Select>
          {/* Own row on phones (w-full) so the flex-1 status filter keeps its
              own row; at sm+ it shrinks to content and ml-auto pins it right. */}
          <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto sm:gap-3">
            {!readOnly && (
              <button type="button" className={ghostBtn} onClick={() => setTestOpen(true)}>
                <Send className="h-4 w-4" aria-hidden />
                Test send
              </button>
            )}
            <RefreshButton onRefresh={() => load(true)} />
          </div>
        </div>

        {/* Task 33 — the EXACT audit control-surface anatomy: Frame ›
            FramePanel p-0 › measured-fill scroll › Table (recipient · status
            badge · mono subject · right time); every row opens the real-data
            delivery trace modal. No pagination — the whole ledger is loaded
            and the surface scrolls (Task 32 direction stands).
            2026-11-24 — a failed load renders the shared ErrorCard in place
            of the table (no fabricated mock-provider panel). */}
        {emailError ? (
          <ErrorCard
            title="Couldn't load email notices"
            description={emailError}
            onRetry={() => void load()}
          />
        ) : (
        <Frame spacing="xs">
          <FramePanel className="p-0!">
            <div
              ref={scrollRef}
              className="overflow-y-auto scroll-thin"
              style={{ maxHeight: fillMax }}
            >
              {/* Column-width pass (user QA 2026-11-26): lg+ table-fixed
                  proportional tracks — Recipient/Subject use the available
                  width instead of ellipsing at fixed pixel caps while a wide
                  gap precedes the next column. Mobile keeps the auto layout. */}
              <Table className="lg:table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="lg:w-[26%]">Recipient</TableHead>
                    <TableHead className="lg:w-[18%]">Status</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead className="text-right lg:w-[110px]">When</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data === null &&
                    Array.from({ length: 6 }).map((_, i) => (
                      <TableRow key={`skeleton-${i}`}>
                        <TableCell colSpan={4}>
                          <SkeletonRows rows={1} rowClassName="h-6" />
                        </TableCell>
                      </TableRow>
                    ))}
                  {data !== null && filtered.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4}>
                        <EmptyState icon={Mail} tone="emerald" title="No email deliveries match" compact />
                      </TableCell>
                    </TableRow>
                  )}
                  {filtered.map((l) => (
                    <TableRow
                      key={l.id}
                      tabIndex={0}
                      aria-label={`View delivery trace for ${l.to}`}
                      title="Click to view the delivery trace"
                      onClick={() => setTraceRow(l)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setTraceRow(l);
                        }
                      }}
                      className="cursor-pointer transition-colors hover:bg-fog/60 focus-visible:bg-fog/60 focus-visible:outline-none"
                    >
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar size="sm">
                            <AvatarFallback>{emailInitials(l.to)}</AvatarFallback>
                          </Avatar>
                          <span
                            className="min-w-0 max-w-[140px] flex-1 truncate font-mono text-sm sm:max-w-[220px] lg:max-w-none"
                            title={l.to}
                          >
                            {l.to}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={emailBadgeVariant(l.status)} size="sm">
                          {humanize(l.status)}
                        </Badge>
                        {l.error ? (
                          <p className="mt-1 max-w-[150px] truncate text-xs text-stone lg:max-w-full" title={l.error}>
                            {l.error}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-mono text-sm">
                        <span
                          className="block max-w-[200px] truncate sm:max-w-[280px] lg:max-w-full"
                          title={l.subject ?? l.message ?? undefined}
                        >
                          {l.subject ?? l.message ?? "—"}
                        </span>
                      </TableCell>
                      <TableCell
                        className="text-stone whitespace-nowrap text-right text-sm"
                        title={formatDateTime(l.createdAt)}
                      >
                        {timeAgo(l.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </FramePanel>
        </Frame>
        )}

        {/* Task 33 — test send moved off the canvas into a dialog (the
            audit surface keeps only its table); same handler as the retired
            card, official StatefulButton submit like the other dialogs. */}
        <Dialog
          open={testOpen}
          onOpenChange={(o) => {
            setTestOpen(o);
            if (!o) testReset();
          }}
        >
          <DialogContent
            className={cn(dialogScroll, "rounded-3xl border border-border bg-white sm:max-w-md")}
            ariaLabel="Test send"
          >
            <DialogHeader className="text-left">
              <DialogTitle className="text-xl font-medium text-foreground">Test send</DialogTitle>
              <DialogDescription>
                Sends one email through the active provider and logs the delivery in the table.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-5">
              <Input
                label="Recipient email *"
                type="email"
                inputMode="email"
                value={to}
                onChange={(next) => setTo(next)}
                onBlur={() => testTouch("to")}
                placeholder="name@mirdc.gov.ph"
                leftIcon={<Mail />}
                error={testShown("to")}
                reserveErrorLine
              />
              <Input
                label="Subject"
                value={subject}
                onChange={(next) => setSubject(next)}
                placeholder="RMIS test email"
              />
              {/* Long text via the official Textarea (the reference composer's
                  invitation-details field) — a one-line input truncated the
                  message and gave it the wrong field voice. */}
              <Textarea
                label="Message"
                classNames={{ textarea: "min-h-[100px]" }}
                value={message}
                onChange={(next) => setMessage(next)}
                placeholder="Optional message"
              />
            </div>
            <DialogFooter className="flex-col gap-3 sm:flex-row">
              <button type="button" className={ghostBtn} onClick={() => setTestOpen(false)}>Cancel</button>
              <StatefulButton
                type="button"
                size="md"
                state={busy ? "loading" : "idle"}
                loadingText="Sending"
                className="min-h-[44px] px-5 py-2.5"
                onClick={() => void testSend()}
              >
                Send
              </StatefulButton>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Real-data delivery trace for the clicked row (read-only). */}
        <EmailTraceModal row={traceRow} logs={logs} onClose={() => setTraceRow(null)} />
      </div>
    </SettingsShell>
  );
}

// ───────────────────────────────────────────────────────────── Root view

export default function Settings() {
  const { user } = useSession();
  // 2026-11-25 remote-monitor pass — capability-gated tabs (see ALL_TABS).
  // The first unlocked tab is the default (audit for ADMIN, email for the
  // evaluator tier, whatever the checklist carries for dynamic roles).
  const tabs = ALL_TABS.filter((t) => canUse(user?.capabilities, t.cap));
  const route = useHashRoute();
  const tabParam = route.params.tab;
  const defaultTab: TabKey = tabs[0]?.key ?? "audit";
  const tab: TabKey = tabs.some((t) => t.key === tabParam) ? (tabParam as TabKey) : defaultTab;
  // Task 19 — audit summary shared between the panel (fetcher) and the left
  // rail card (renderer); the panel reports it up on every load.
  const [auditSummary, setAuditSummary] = useState<AuditSummary | null>(null);
  // 2026-11-25 security pass — the intel aggregate (threat totals + top
  // attacker sources) rides the same load; the Security rail renders it
  // under the summary card.
  const [auditIntel, setAuditIntel] = useState<IntelResponse | null>(null);
  // Phase 3 — the incident ledger rides the same load (active count in
  // the Security rail, response actions in the panel).
  const [auditIncidents, setAuditIncidents] = useState<IncidentsResponse | null>(null);

  // Task 29 — the section nav node is shared by every tab's SettingsShell
  // (the 240px left column: nav card + the tab's rail content).
  const settingsNav = (
    <nav className="dlg-card-plain p-2" aria-label="Settings sections">
      <div className="flex gap-1 overflow-x-auto scroll-thin lg:flex-col lg:overflow-visible">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => navigate("settings", { tab: t.key })}
            aria-current={tab === t.key ? "page" : undefined}
            className={`focus-ring inline-flex h-11 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-4 text-sm transition-colors ${
              tab === t.key ? "bg-cloud text-ink" : "text-stone hover:bg-fog hover:text-ink"
            }`}
          >
            <t.icon className="h-4 w-4 shrink-0" aria-hidden />
            {t.label}
          </button>
        ))}
      </div>
    </nav>
  );

  return (
    <div className="space-y-6">
      {/* Enterprise page header (PageHeader) — shared anatomy across all views */}
      <PageHeader
        eyebrow="Administration"
        title="Settings"
        description="Review the audit trail, operate the maintenance gate and configure the AI engine and notification channels."
      />

      {/* Task 29 — every tab renders through SettingsShell: the left column
          carries the nav card plus the tab's rail (audit keeps its
          AuditSummaryRail; users/sms/email/contact carry their filters and
          compact stat ledgers — Users-page registry anatomy). The audit
          table itself keeps its own control-surface anatomy (excluded by the
          user). */}
      {tab === "audit" && (
        <SettingsShell
          nav={settingsNav}
          // 2026-11-25 mobile pass — the audit rail is stats, not filters: on
          // a phone it reads after the ledger (nav → toolbar → detections →
          // ledger → rail) so the security surfaces are reachable immediately;
          // desktop keeps the sticky left column.
          railAfterOnMobile
          rail={(
            <div className="space-y-4">
              <AuditSummaryRail summary={auditSummary} />
              <SecurityRail intel={auditIntel} incidents={auditIncidents} />
            </div>
          )}
        >
          <AuditPanel onSummary={setAuditSummary} onIntel={setAuditIntel} onIncidents={setAuditIncidents} />
        </SettingsShell>
      )}
      {tab === "blocked" && <BlockedSourcesPanel nav={settingsNav} />}
      {tab === "maintenance" && <MaintenancePanel nav={settingsNav} />}
      {tab === "announcements" && <AnnouncementsAdminPanel nav={settingsNav} />}
      {tab === "ai" && <AiProviderPanel nav={settingsNav} />}
      {tab === "email" && (
        <EmailPanel readOnly={!canUse(user?.capabilities, "settings.manage")} nav={settingsNav} />
      )}
      {tab === "contact" && <ContactRequestsPanel settingsNav={settingsNav} />}
    </div>
  );
}
