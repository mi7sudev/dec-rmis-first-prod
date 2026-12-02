"use client";

// ============================================================================
// RMIS — Contact Requests view (QA 2026-02 · Task 27 rework, user direction:
// "add the contact request on the evaluator sidebar … the evaluator can view
// the request of the user in a modal … update the resolve and re-open button
// on the table it should be view and the resolve will be inside the modal and
// the evaluator will be able to reply the reply will be send to the retrieved
// email of the user that contacted us").
//
// The panel moved out of Admin Settings into its own view so it can hang on
// the EVALUATOR rail (Settings keeps embedding the same panel for ADMIN — one
// component, both surfaces). The table's row action is now a single "View"
// button that opens the request modal; inside the modal the evaluator gets:
//   · the full inquiry (sender, their email, received stamp, status),
//   · the Resolve / Re-open control (status changes live INSIDE the modal —
//     the table button is gone),
//   · a reply composer whose email goes to the address RETRIEVED from the
//     stored request row (POST /api/admin/contact-requests/reply resolves
//     the recipient server-side, mirroring the direct-email trust model),
//   · the reply thread (every reply is logged to email_logs with
//     relatedType "contact-request" and shown back here).
// 2026-11-24 (R4): enterprise-minimal alignment pass — shell-owned page padding, shared .eyebrow micro-labels, capsule row action, SkeletonRows/EmptyNote reply states + thread error banner.
// 2026-11-25 (R5, UI-consistency batch): the modal's interior tiles (sender
// facts + reply composer) left the cloud-tint stop for the white + hairline
// recipe the message/reply tiles already spoke; the thread Retry link moved
// from the raw --primary token to the sanctioned text-metric-blue role; the
// panel's dead inline-intro prop (both call sites passed false) is gone.
// ============================================================================

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Mail, Send } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deliveryStatusMeta } from "@/lib/status-ui";
import {
  EmptyNote, ErrorCard, FilterChip, PageHeader, RefreshButton, SkeletonRows, StatusPill, dialogScroll,
} from "@/components/ui/shell";
// Task 29 (user) — the request ledger joins the Users-page anatomy through
// the shared DataLedger kit (capped-height grid); inside Admin Settings the
// same panel renders through the SettingsShell so the filters share the
// section-nav column instead of nesting a rail. Task 52 (user) — the
// compact stat rail is GONE: its three counts ride the ToolbarCounts pill
// at the top of the table (the Task-35 candidates/jobs grammar), so the
// ledger spans the page's full width on both surfaces.
import { DataLedger, ToolbarCounts } from "@/components/ui/data-ledger";
import { SettingsShell } from "@/components/views/settings-shell";
import type { DataGridFeatures } from "@/components/reui/data-grid/data-grid";
import type { ColumnDef } from "@tanstack/react-table";
import { ghostBtn, ctaOkBtn, rowCtaBtn } from "@/components/ui/buttons";
import { StatefulButton } from "@/components/motion/button";
import { Input } from "@/components/motion/input";
import { Textarea } from "@/components/forms/textarea";
import { useAuthErrors } from "@/components/forms/field-errors";
import { apiFetch, errorMessage, formatDateTime, timeAgo } from "@/lib/client";
import { useSilentPoll } from "@/lib/use-silent-poll";

export type ContactRow = {
  id: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: "OPEN" | "RESOLVED";
  createdAt: string;
  resolvedAt: string | null;
  handledBy?: { firstName: string | null; lastName: string | null; username: string } | null;
};

type ReplyLog = {
  id: number;
  to: string;
  subject: string;
  status: string;
  provider: string;
  error: string | null;
  createdAt: string;
};

// ── The request modal — view · reply · resolve, all inside ──────────────────

function RequestModal({
  row,
  onOpenChange,
  onStatusChanged,
}: {
  row: ContactRow | null;
  onOpenChange: (open: boolean) => void;
  onStatusChanged: () => void;
}) {
  const [current, setCurrent] = useState<ContactRow | null>(row);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [replies, setReplies] = useState<ReplyLog[] | null>(null);
  const [repliesError, setRepliesError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [busyStatus, setBusyStatus] = useState(false);

  const rules = {
    message: !message.trim() ? "Write the reply message." : undefined,
    subject: !subject.trim() ? "Enter a subject." : undefined,
  };
  const { shown, touch, touchAll, reset } = useAuthErrors(rules);

  // Re-seed the composer + thread each time a different request is opened.
  // reset() is stable in useAuthErrors — including it clears the touched-flag
  // state so a reopened modal never shows stale field errors.
  useEffect(() => {
    setCurrent(row);
    setSubject(row ? `Re: ${row.subject}` : "");
    setMessage("");
    setReplies(null);
    setRepliesError(null);
    reset();
  }, [row, reset]);

  const loadReplies = useCallback(async (id: number, silent = false) => {
    try {
      const res = await apiFetch<{ replies: ReplyLog[] }>(
        `/api/admin/contact-requests/reply?id=${id}`
      );
      setReplies(res.replies);
      setRepliesError(null);
    } catch (e) {
      const message = errorMessage(e, "Failed to load the reply thread");
      setReplies([]);
      setRepliesError(message);
      if (!silent) toast.error(message);
    }
  }, []);

  useEffect(() => {
    if (current) void loadReplies(current.id);
  }, [current, loadReplies]);

  // Machine #56 (confirm gate, 2026-11-28) — a reply EMAILS the applicant
  // the moment it fires: the gate speaks the plan (recipient + subject)
  // before the send, mirroring the other email composers in the system.
  const [confirmSend, setConfirmSend] = useState(false);

  const sendReply = () => {
    if (!current) return;
    touchAll();
    if (Object.values(rules).some(Boolean)) return;
    setConfirmSend(true);
  };

  const runReply = async () => {
    if (!current) return;
    setSending(true);
    try {
      await apiFetch("/api/admin/contact-requests/reply", {
        method: "POST",
        body: { id: current.id, subject: subject.trim(), message: message.trim() },
      });
      toast.success("Reply sent", {
        description: `Emailed to ${current.email} — the address on the request.`,
      });
      setMessage("");
      reset();
      await loadReplies(current.id, true);
    } catch (e) {
      toast.error(errorMessage(e, "Reply failed"));
    } finally {
      setSending(false);
    }
  };

  const setStatus = async (status: "OPEN" | "RESOLVED") => {
    if (!current) return;
    setBusyStatus(true);
    try {
      await apiFetch("/api/admin/contact-requests", {
        method: "PATCH",
        body: { id: current.id, status },
      });
      toast.success(status === "RESOLVED" ? "Marked as resolved" : "Reopened");
      setCurrent({ ...current, status });
      onStatusChanged();
    } catch (e) {
      toast.error(errorMessage(e, "Update failed"));
    } finally {
      setBusyStatus(false);
    }
  };

  const resolved = current?.status === "RESOLVED";

  return (
    <Dialog
      open={current !== null}
      onOpenChange={(o) => {
        if (!o) onOpenChange(false);
      }}
    >
      {/* Official dialog anatomy (Task 32 contract): hairline-bordered white
          rounded card + auth header typography + reserved error lines.
          User QA 2026-10 — the xl card was too thin for the reader + composer
          stack: 2xl on laptops, 3xl (768px) from lg. */}
      <DialogContent
        className={`${dialogScroll} rounded-3xl border border-border bg-white sm:max-w-2xl lg:max-w-3xl`}
        ariaLabel="Contact request"
      >
        <DialogHeader className="text-left">
          <DialogTitle className="text-xl font-medium text-foreground">
            {current?.subject ?? "Contact request"}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {current
              ? `Received ${formatDateTime(current.createdAt)} (${timeAgo(current.createdAt)})`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {current && (
          <div className="flex flex-col gap-5">
            {/* Sender facts + live status — interior tile on the white dialog:
                white + hairline (the message/reply-tile recipe), never a
                cloud tint stacked inside the dialog surface. */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-border bg-white px-4 py-3">
              <div className="min-w-0">
                <p className="eyebrow">From</p>
                <p className="truncate text-sm font-medium text-ink">{current.name}</p>
              </div>
              <div className="min-w-0">
                <p className="eyebrow">Email</p>
                <p className="truncate text-sm font-medium text-ink">{current.email}</p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <StatusPill status={resolved ? "Resolved" : "Open"} variant={resolved ? "ok" : "warn"} />
              </div>
            </div>

            {/* The inquiry message */}
            <div>
              <p className="eyebrow">Message</p>
              <p className="mt-1.5 whitespace-pre-line rounded-2xl border border-border bg-white px-4 py-3 text-sm leading-relaxed text-ink">
                {current.message}
              </p>
            </div>

            {/* Reply thread — every email sent for this request */}
            <div>
              <p className="eyebrow">Replies</p>
              {replies === null ? (
                <SkeletonRows rows={2} className="mt-1.5" />
              ) : repliesError ? (
                <div
                  role="alert"
                  className="mt-1.5 flex items-start justify-between gap-2.5 rounded-xl border border-[color-mix(in_srgb,var(--bad)_30%,transparent)] bg-[var(--bad-bg)] px-3.5 py-2.5"
                >
                  <p className="text-[13px] leading-relaxed text-ink">{repliesError}</p>
                  <button
                    type="button"
                    className="focus-ring inline-flex shrink-0 items-center rounded px-2 py-1 text-xs font-medium text-metric-blue transition-colors hover:bg-fog"
                    onClick={() => {
                      if (current) void loadReplies(current.id);
                    }}
                  >
                    Retry
                  </button>
                </div>
              ) : replies.length === 0 ? (
                <EmptyNote className="mt-1.5">
                  No replies yet — the first one is drafted below.
                </EmptyNote>
              ) : (
                <ul className="mt-1.5 space-y-2">
                  {replies.map((r) => (
                    <li
                      key={r.id}
                      className="rounded-2xl border border-border bg-white px-4 py-3"
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Mail aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ash" />
                        <span className="min-w-0 truncate text-sm font-medium text-ink">{r.subject}</span>
                        <StatusPill
                          status={deliveryStatusMeta(r.status).label}
                          variant={deliveryStatusMeta(r.status).variant}
                          className="ml-auto shrink-0"
                        />
                      </div>
                      <p className="mt-1 text-xs text-stone">
                        To {r.to} · {formatDateTime(r.createdAt)}
                        {r.error ? ` · ${r.error}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Reply composer — delivered to the email on the request. Same
                white + hairline interior tile as the siblings above (the
                fields stay explicitly bg-white). */}
            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="eyebrow">
                Reply by email
              </p>
              <p className="mt-1 text-xs leading-relaxed text-stone">
                The reply is sent to the address the sender submitted with this request ({current.email}).
              </p>
              <div className="mt-3 flex flex-col gap-4">
                <Input
                  id="contact-reply-subject"
                  label="Subject"
                  value={subject}
                  onChange={setSubject}
                  onBlur={() => touch("subject")}
                  maxLength={200}
                  error={shown("subject")}
                  reserveErrorLine
                  classNames={{ field: "bg-white" }}
                />
                <Textarea
                  id="contact-reply-message"
                  label="Message"
                  value={message}
                  onChange={setMessage}
                  onBlur={() => touch("message")}
                  placeholder="Write the reply…"
                  maxLength={5000}
                  error={shown("message")}
                  reserveErrorLine
                  classNames={{ field: "bg-white", textarea: "min-h-[120px]" }}
                >
                  <p className="px-1 text-xs text-stone">Up to 5,000 characters.</p>
                </Textarea>
                <StatefulButton
                  type="button"
                  size="md"
                  state={sending ? "loading" : "idle"}
                  loadingText="Sending"
                  className="self-start min-h-[44px] px-5 py-2.5"
                  onClick={() => void sendReply()}
                >
                  <Send aria-hidden="true" className="h-4 w-4" /> Send reply
                </StatefulButton>
              </div>
            </div>
          </div>
        )}

        {/* Resolve / Re-open lives INSIDE the modal (user direction) — the
            table row action is a plain View. */}
        <DialogFooter className="flex-col gap-3 sm:flex-row">
          <button type="button" className={ghostBtn} onClick={() => onOpenChange(false)}>
            Close
          </button>
          {current && (
            <StatefulButton
              type="button"
              size="md"
              state={busyStatus ? "loading" : "idle"}
              loadingText={resolved ? "Reopening" : "Resolving"}
              className={resolved ? ghostBtn : ctaOkBtn}
              onClick={() => void setStatus(resolved ? "OPEN" : "RESOLVED")}
            >
              {resolved ? "Re-open Request" : "Mark as Resolved"}
            </StatefulButton>
          )}
        </DialogFooter>
        {/* The confirm gate (machine #57) — a reply emails immediately; the
            plan dialog names the recipient and the subject before it fires. */}
        <ConfirmDialog
          request={confirmSend && current ? {
            title: "Send this reply?",
            tone: "ok",
            description: (
              <>
                The reply emails the moment this confirms and lands on the request&apos;s thread — every reply sent
                from here stays on the record.
              </>
            ),
            facts: [
              { label: "To", value: current.email },
              { label: "Subject", value: subject.trim() },
              { label: "Request", value: current.subject },
            ],
            confirmLabel: "Send reply",
          } : null}
          onClose={() => setConfirmSend(false)}
          onConfirm={() => void runReply()}
        />
      </DialogContent>
    </Dialog>
  );
}

// ── The panel — table + filters + modal (shared by the evaluator rail view
//    and Admin Settings' Contact tab) ────────────────────────────────────────

export function ContactRequestsPanel({
  /** Task 29 — when the Admin Settings Contact tab embeds the panel it
      passes its section nav; the panel then renders through SettingsShell
      (nav + rail share the 240px column) instead of nesting a rail inside
      the tab body.
      The panel's inline "Contact Requests" intro block was removed (R5):
      every remaining mount already renders under its own heading — the rail
      view's PageHeader, the Settings Contact tab's section title — so the
      intro was unreachable duplication (both call sites had passed false;
      the prop is gone, not defaulted). */
  settingsNav,
}: {
  settingsNav?: React.ReactNode;
} = {}) {
  const [rows, setRows] = useState<ContactRow[] | null>(null);
  const [filter, setFilter] = useState<"ALL" | "OPEN" | "RESOLVED">("ALL");
  const [active, setActive] = useState<ContactRow | null>(null);
  // Load failure surfaced as the shared ErrorCard (never an empty ledger).
  const [loadError, setLoadError] = useState<string | null>(null);
  // Task 30 — c-spinner-3: fetch-in-flight flag for the ledger's Spinner badge.
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setRows(null);
    setSyncing(true);
    try {
      // Task 29 — the whole request ledger loads in one fetch; the status
      // lenses filter client-side so the rail's counts stay absolute.
      const res = await apiFetch<{ data: ContactRow[] }>(`/api/admin/contact-requests`);
      setRows(res.data);
      setLoadError(null);
    } catch (e) {
      const message = errorMessage(e, "Failed to load contact requests");
      // §13 polling contract — keep the last good ledger on a SILENT failure
      // (the poll must never wipe visible rows to []; the header comment's
      // "never an empty ledger" applies to the data, not just the view). A
      // LOUD failure still surfaces the ErrorCard.
      if (!silent) {
        setLoadError(message);
        setRows([]);
      }
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // 30 s silent poll + refetch-on-focus — the ONE shared polling hook. The
  // inbox is externally fed (the public Contact page), so it keeps the house
  // registry cadence instead of loading once.
  useSilentPoll({ intervalMs: 30_000, load });

  const list = rows ?? [];
  const filtered = filter === "ALL" ? list : list.filter((r) => r.status === filter);
  const openCount = list.filter((r) => r.status === "OPEN").length;
  const resolvedCount = list.filter((r) => r.status === "RESOLVED").length;

  // Task 29 — DataLedger columns: contents preserved 1:1 from the beui
  // mount (sender + email, subject + two-line message preview, status pill
  // + resolver, received timeAgo, View action). Rows click into the modal.
  const columns = [
    {
      accessorFn: (r) => r.name,
      id: "from",
      header: "From",
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{row.original.name}</p>
          <p className="truncate text-xs text-stone">{row.original.email}</p>
        </div>
      ),
      size: 180,
      enableSorting: false,
      enableHiding: false,
      meta: { skeleton: <Skeleton className="h-8 w-3/4" /> },
    },
    {
      accessorKey: "subject",
      header: "Subject",
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{row.original.subject}</p>
          <p className="line-clamp-2 whitespace-pre-line text-xs leading-relaxed text-stone">{row.original.message}</p>
        </div>
      ),
      size: 240,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="h-8 w-2/3" /> },
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <div className="min-w-0">
          <StatusPill status={row.original.status === "RESOLVED" ? "Resolved" : "Open"} variant={row.original.status === "RESOLVED" ? "ok" : "warn"} />
          {row.original.handledBy && (
            <p className="mt-1 truncate text-xs text-stone">
              by {[row.original.handledBy.firstName, row.original.handledBy.lastName].filter(Boolean).join(" ") || row.original.handledBy.username}
            </p>
          )}
        </div>
      ),
      size: 140,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="h-8 w-20 rounded-full" /> },
    },
    {
      accessorFn: (r) => r.createdAt,
      id: "received",
      header: "Received",
      cell: ({ row }) => (
        <div className="flex justify-end">
          <span className="num text-xs text-stone" title={formatDateTime(row.original.createdAt)}>
            {timeAgo(row.original.createdAt)}
          </span>
        </div>
      ),
      size: 96,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="ml-auto h-4 w-12" /> },
    },
    {
      id: "action",
      header: "Action",
      cell: ({ row }) => (
        <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setActive(row.original)}
            className={rowCtaBtn}
            aria-label={`View request from ${row.original.name}`}
          >
            View
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      ),
      size: 88,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="ml-auto h-8 w-14" /> },
    },
  ] satisfies ColumnDef<DataGridFeatures, ContactRow>[];

  const tableNode = loadError !== null ? (
    <ErrorCard
      title="Couldn't load requests"
      description={loadError}
      onRetry={() => void load()}
    />
  ) : (
    <DataLedger
      columns={columns}
      data={filtered}
      recordCount={filtered.length}
      isLoading={rows === null}
      syncing={syncing}
      getRowId={(r) => String(r.id)}
      onRowClick={(r) => setActive(r)}
      compactHiddenColumnIds={["received", "status"]}
      compactPinnedColumnId="from"
      compactColumnSizes={{ from: 150, subject: 190 }}
      emptyMessage="Messages from the public Contact page will appear here."
    />
  );

  // Task 34 (user) — the status lenses live in a toolbar directly above the
  // table (the audit/email grammar — clickable filters at the top of the
  // table, not beside it). Task 52 (user) — the compact stat rail is gone:
  // the same three counts ride a ToolbarCounts pill at the toolbar's right
  // end (the Task-35 candidates/jobs grammar — label/num pairs divided by
  // hairlines), so the request ledger spans the page's full width. The pill
  // keeps the rail's loading skeleton so first paint holds its height.
  const toolbarNode = (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
        {(["ALL", "OPEN", "RESOLVED"] as const).map((f) => (
          <FilterChip
            key={f}
            active={filter === f}
            onClick={() => setFilter(f)}
          >
            {f === "ALL" ? "All" : f === "OPEN" ? "Open" : "Resolved"}
          </FilterChip>
        ))}
      </div>
      <ToolbarCounts
        ariaLabel="Requests summary"
        loading={rows === null}
        className="w-full sm:ml-auto sm:w-auto"
        rows={[
          { label: "Total requests", value: list.length },
          { label: "Open", value: openCount },
          { label: "Resolved", value: resolvedCount },
        ]}
      />
      <RefreshButton onRefresh={() => load(true)} />
    </div>
  );

  const bodyNode = (
    <div className="space-y-3">
      {toolbarNode}
      {tableNode}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Task 29 (user) — the request ledger joined the Users-page registry
          anatomy. Task 52 (user) — the two-column registry is retired for
          this surface: the counts moved to the ToolbarCounts pill at the
          table's top edge (Task-35 grammar), so the panel is one full-width
          column. Inside Admin Settings the panel still renders through
          SettingsShell so its filters share the section-nav column. */}
      {settingsNav ? (
        <SettingsShell nav={settingsNav}>
          {bodyNode}
        </SettingsShell>
      ) : (
        bodyNode
      )}

      <RequestModal
        row={active}
        onOpenChange={(o) => {
          if (!o) setActive(null);
        }}
        onStatusChanged={() => void load(true)}
      />
    </div>
  );
}

// ── The rail view — PageHeader + panel (evaluator sidebar destination) ──────

export default function ContactRequestsView() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Support desk"
        title="Contact Requests"
        description="Inquiries and requests submitted through the system's Contact page. Open a request to read it in full, reply to the sender's email, and mark it resolved."
      />
      <ContactRequestsPanel />
    </div>
  );
}
