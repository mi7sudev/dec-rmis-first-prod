"use client";

// ============================================================================
// RMIS — Settings › Blocked Sources (ADMIN, 2026-11-25).
//
// The management side of the source blocklist (state machine #35): the list
// of sources currently cut off, manual blocks, and the unblock (rescue)
// action — the surface the user asked for so lifting a block never requires
// touching the incidents ledger or the database.
//
// Anatomy = the Email Notices tab's control-surface (audit) anatomy:
// toolbar (search + refresh + the panel's one command) › measured-fill
// Frame › FramePanel p-0 › Table, rail tiles left. Field-level errors follow
// the house auth-error pattern (rules derive every render, reveal on
// blur/submit, clear on fix); submit is the official StatefulButton.
//
// Operator-safety laws carried over from the incidents surface (ONE blocklist,
// two doors into it):
//   • Intranet/loopback sources are refused server-side (the staff door never
//     hardens against the staff) — the inline hint says so before the submit.
//   • A source matching the requester's OWN session IP warns first: the
//     dialog shows the destructive advisory and the submit becomes
//     "Block anyway" (confirmSelfBlock) — the server refuses without it.
//   • Unblock is always one click — lifting a block is the rescue path.
// Every mutation lands on the immutable trail (SECURITY_SOURCE_*).
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "@/lib/toast";
import { Ban, Plus, Search, ShieldBan } from "lucide-react";
import { Input } from "@/components/motion/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/motion/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  EmptyState, ErrorCard, IconChip, RefreshButton, SkeletonRows, dialogScroll,
} from "@/components/ui/shell";
import { RailLedger } from "@/components/ui/data-ledger";
import { SettingsShell } from "@/components/views/settings-shell";
import { useAuthErrors } from "@/components/forms/field-errors";
import { StatefulButton } from "@/components/motion/button";
import { Badge } from "@/components/reui/badge";
import { Frame, FramePanel } from "@/components/reui/frame";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { apiFetch, errorMessage, formatDateTime, timeAgo } from "@/lib/client";
import { cn } from "@/lib/utils";
import { ghostBtn } from "@/components/ui/buttons";

/** GET /api/admin/blocklist — the active blocks + the viewer's own IP. */
type BlocklistResponse = {
  sources: {
    ip: string;
    reason: string | null;
    createdBy: string;
    createdAt: string;
    expiresAt: string | null;
  }[];
  viewerIp: string | null;
};

// Tolerant IPv4/IPv6 shape — the same contract the server enforces (a
// malformed "IP" would create an entry that looks blocked but guards nothing).
const IP_SHAPE =
  /^(\d{1,3}(?:\.\d{1,3}){3}|(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4})$/;

/** Local RFC1918/loopback/link-local/CGNAT check — a HINT only (the server
 *  refuses these with its own authoritative message; the hint just spares the
 *  admin a doomed submit). Mirrors lib/ip-intel's isPrivateIp ranges. */
function looksPrivateIp(ip: string): boolean {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return /^(::1|f[cd][0-9a-f]{2}:|fe80:|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/i.test(ip);
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a === 127 ||
    a === 169 && b === 254 ||
    a === 100 && b >= 64 && b <= 127 ||
    a === 0
  );
}

const EXPIRY_OPTIONS = [
  { value: "permanent", label: "Permanent (until lifted)", days: undefined as number | undefined },
  { value: "1", label: "24 hours", days: 1 },
  { value: "7", label: "7 days", days: 7 },
  { value: "30", label: "30 days", days: 30 },
];

export function BlockedSourcesPanel({ nav }: { nav: React.ReactNode }) {
  const [data, setData] = useState<BlocklistResponse | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [busyIp, setBusyIp] = useState<string | null>(null);

  // Block dialog state
  const [blockOpen, setBlockOpen] = useState(false);
  const [ip, setIp] = useState("");
  const [reason, setReason] = useState("");
  const [expiry, setExpiry] = useState("permanent");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setData(null);
      setListError(null);
    }
    try {
      const res = await apiFetch<BlocklistResponse>("/api/admin/blocklist");
      setData(res);
      setListError(null);
    } catch (e) {
      const message = errorMessage(e, "Failed to load the blocklist");
      if (silent) return; // silent refetch — the loaded rows stay, no toast spam
      toast.error(message);
      setListError(message);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const viewerIp = data?.viewerIp ?? null;
  const sources = data?.sources ?? [];

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return sources;
    return sources.filter((s) =>
      `${s.ip} ${s.reason ?? ""} ${s.createdBy}`.toLowerCase().includes(needle)
    );
  }, [sources, q]);

  // Rail tiles — the ledger's quiet summary (Users-page registry anatomy).
  const weekMs = 7 * 86_400_000;
  const now = Date.now();
  const tiles: { label: string; value: React.ReactNode }[] = [
    { label: "Blocked sources", value: data ? sources.length : "-" },
    { label: "Your IP", value: viewerIp ? <span className="num font-mono">{viewerIp}</span> : "-" },
    { label: "Permanent", value: data ? sources.filter((s) => !s.expiresAt).length : "-" },
    {
      label: "Expiring ≤ 7 days",
      value: data ? sources.filter((s) => s.expiresAt && new Date(s.expiresAt).getTime() - now <= weekMs).length : "-",
    },
  ];

  // The house auth-error pattern — rules derive on every render.
  const rules = {
    ip: !ip.trim()
      ? "Source IP is required"
      : !IP_SHAPE.test(ip.trim())
        ? "Enter a valid IPv4 or IPv6 address."
        : undefined,
  };
  const { shown, touch, touchAll, reset } = useAuthErrors(rules);

  const selfBlock = viewerIp !== null && ip.trim() === viewerIp;
  const privateIp = ip.trim() !== "" && IP_SHAPE.test(ip.trim()) && looksPrivateIp(ip.trim());

  const block = async () => {
    touchAll();
    if (rules.ip) return;
    setBusy(true);
    try {
      const days = EXPIRY_OPTIONS.find((o) => o.value === expiry)?.days;
      await apiFetch("/api/admin/blocklist", {
        method: "POST",
        body: { ip: ip.trim(), reason: reason.trim() || undefined, days, confirmSelfBlock: selfBlock || undefined },
      });
      toast.success("Source blocked — requests from it now get 403");
      setBlockOpen(false);
      setIp("");
      setReason("");
      setExpiry("permanent");
      reset();
    } catch (e) {
      toast.error(errorMessage(e, "Block failed"));
    } finally {
      setBusy(false);
      await load(true);
    }
  };

  const unblock = async (target: string) => {
    setBusyIp(target);
    try {
      await apiFetch("/api/admin/blocklist", { method: "DELETE", body: { ip: target } });
      toast.success("Source unblocked");
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Unblock failed"));
    } finally {
      setBusyIp(null);
    }
  };

  return (
    <SettingsShell
      nav={nav}
      rail={<RailLedger ariaLabel="Blocked sources summary" loading={data === null} rows={tiles} />}
    >
      <div className="space-y-4">
        {/* The audit-toolbar grammar: search + refresh + the panel's one
            command (manual block). */}
        <div className="flex flex-wrap items-center gap-3">
          <Input
            leftIcon={<Search className="h-4 w-4" aria-hidden />}
            aria-label="Search blocked sources"
            value={q}
            onChange={(next) => setQ(next)}
            placeholder="Search IPs, reasons, operators…"
            className="w-full min-w-0 sm:max-w-xl sm:flex-1"
          />
          <button
            type="button"
            className={cn(ghostBtn, "shrink-0")}
            onClick={() => {
              setIp("");
              setReason("");
              setExpiry("permanent");
              reset();
              setBlockOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Block IP
          </button>
          <RefreshButton onRefresh={() => load(true)} />
        </div>

        {listError ? (
          <ErrorCard
            title="Couldn't load the blocklist"
            description={listError}
            onRetry={() => void load()}
          />
        ) : (
          <Frame spacing="xs">
            <FramePanel className="p-0!">
              <div
                className="max-h-96 overflow-y-auto scroll-thin"
              >
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Source</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Blocked by</TableHead>
                      <TableHead className="hidden sm:table-cell">Expires</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data === null &&
                      Array.from({ length: 4 }).map((_, i) => (
                        <TableRow key={`skeleton-${i}`}>
                          <TableCell colSpan={5}>
                            <SkeletonRows rows={1} rowClassName="h-6" />
                          </TableCell>
                        </TableRow>
                      ))}
                    {data !== null && filtered.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5}>
                          <EmptyState
                            icon={ShieldBan}
                            tone="plum"
                            title={q.trim() ? "No blocked sources match" : "No sources are blocked"}
                            compact
                          />
                        </TableCell>
                      </TableRow>
                    )}
                    {filtered.map((s) => (
                      <TableRow key={s.ip} className={cn(busyIp === s.ip && "opacity-50")}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="num font-mono text-sm" title={s.ip}>{s.ip}</span>
                            {viewerIp && s.ip === viewerIp ? (
                              <Badge variant="outline" size="sm">Your session</Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-[260px]">
                          <span
                            className="block truncate text-sm text-stone"
                            title={s.reason ?? undefined}
                          >
                            {s.reason ?? "—"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="truncate text-sm text-stone">{s.createdBy}</span>
                            <span className="num text-xs text-ash" title={formatDateTime(s.createdAt)}>
                              {timeAgo(s.createdAt)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          {s.expiresAt ? (
                            <span className="num text-sm text-stone" title={formatDateTime(s.expiresAt)}>
                              {timeAgo(s.expiresAt)}
                            </span>
                          ) : (
                            <span className="text-sm text-ash">Until lifted</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <button
                            type="button"
                            disabled={busyIp === s.ip}
                            className={cn(ghostBtn, "min-h-[36px] px-3 text-xs", busyIp === s.ip && "opacity-50")}
                            onClick={() => void unblock(s.ip)}
                            aria-label={`Unblock source ${s.ip}`}
                          >
                            <Ban className="h-3.5 w-3.5" aria-hidden />
                            Unblock
                          </button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </FramePanel>
          </Frame>
        )}
        <p className="text-xs leading-relaxed text-ash">
          Blocked sources get a 403 on every API request before any handler runs — the block itself is on the
          immutable audit trail. Intranet/loopback sources are refused by design (the staff door never hardens
          against the staff); blocks default to reviewable and reversible.
        </p>

        {/* Manual block dialog — the sign-in/sign-out dialog look (bordered
            card, icon-led field, reserved error line, StatefulButton). */}
        <Dialog open={blockOpen} onOpenChange={(o) => { setBlockOpen(o); if (!o) reset(); }}>
          <DialogContent
            className={cn(dialogScroll, "rounded-3xl border border-border bg-white sm:max-w-md")}
            ariaLabel="Block source IP"
          >
            <DialogHeader className="text-left">
              <DialogTitle className="flex items-center gap-2.5 text-xl font-medium text-foreground">
                <IconChip icon={ShieldBan} tone="plum" size={32} iconSize={15} />
                Block a source IP
              </DialogTitle>
              <DialogDescription>
                Every API request from this address will be refused with a 403 before any handler runs.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-5">
              <Input
                label="Source IP *"
                inputMode="text"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={ip}
                onChange={(next) => setIp(next)}
                onBlur={() => touch("ip")}
                placeholder="203.0.113.7"
                leftIcon={<Ban />}
                error={shown("ip")}
                reserveErrorLine
              />
              {selfBlock ? (
                <p className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                  <ShieldBan className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span>
                    This is <span className="num font-semibold">your own current session&apos;s IP</span> — blocking it
                    cuts off your own access from this network, including this admin session. You would need another
                    administrator (or server access) to lift it.
                  </span>
                </p>
              ) : privateIp ? (
                <p className="text-xs leading-relaxed text-ash">
                  Private/intranet address — the blocklist refuses these, so the staff door stays open.
                </p>
              ) : null}
              <Input
                label="Reason"
                value={reason}
                onChange={(next) => setReason(next)}
                placeholder="e.g. brute-force sign-in probe"
              />
              <div>
                <Select value={expiry} onValueChange={setExpiry}>
                  <SelectTrigger className="min-h-[40px] rounded-[10px] border-border bg-white">
                    <span className="sr-only">Block expiry</span>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPIRY_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-1.5 text-xs leading-relaxed text-ash">
                  Blocks default to reviewable, never permanent-by-default — expiry is the retreat path.
                </p>
              </div>
            </div>
            <DialogFooter className="flex-col gap-3 sm:flex-row">
              <button type="button" className={ghostBtn} onClick={() => setBlockOpen(false)}>Cancel</button>
              <StatefulButton
                type="button"
                size="md"
                state={busy ? "loading" : "idle"}
                loadingText="Blocking"
                className={cn(
                  "min-h-[44px] px-5 py-2.5",
                  selfBlock && "dlg-ghost-bad"
                )}
                onClick={() => void block()}
              >
                {selfBlock ? "Block anyway" : "Block IP"}
              </StatefulButton>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </SettingsShell>
  );
}
