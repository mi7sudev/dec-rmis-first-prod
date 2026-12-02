"use client";

// ============================================================================
// RMIS — Settings › Announcements (ADMIN + EVALUATOR, 2026-11-25).
//
// The management side of the portal notice feed (user: "there is a missing
// functionality for the evaluator and admin for the announcement — how can
// they edit and announce, you forgot to implement it"). Until this panel the
// feed had no writer surface anywhere: the applicant home only READ it.
//
// Anatomy = the Blocked Sources panel's control-surface (audit) anatomy:
// toolbar (search + refresh + the panel's one command — New announcement) ›
// measured-fill Frame › FramePanel p-0 › Table. Rows edit and retire inline;
// the compose/edit dialog is the house sign-in dialog look (bordered card,
// icon-led fields, reserved error lines, StatefulButton); retirement runs
// the §7.7 destructive AlertDialog. Field errors follow the house auth-error
// pattern (rules derive every render, reveal on blur/submit, clear on fix).
// Every mutation lands on the immutable trail (ANNOUNCEMENT_*).
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "@/lib/toast";
import { Megaphone, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Input } from "@/components/motion/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Textarea } from "@/components/forms/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  EmptyState, ErrorCard, IconChip, RefreshButton, SkeletonRows, dialogScroll,
} from "@/components/ui/shell";
import { RailLedger } from "@/components/ui/data-ledger";
import { SettingsShell } from "@/components/views/settings-shell";
import { useAuthErrors } from "@/components/forms/field-errors";
import { StatefulButton } from "@/components/motion/button";
import { Frame, FramePanel } from "@/components/reui/frame";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { apiFetch, errorMessage, formatDateTime, timeAgo } from "@/lib/client";
import { cn } from "@/lib/utils";
import { cancelBtn, ghostBtn, ghostBadBtn } from "@/components/ui/buttons";
import type { AnnouncementWire } from "@/lib/router";

/** GET /api/announcements — the full feed, newest first (rows carry the
 *  complete text; the table truncates, the edit dialog shows it all). */
type AnnouncementsResponse = AnnouncementWire[];

const TITLE_MAX = 120;
const BODY_MAX = 2000;

export function AnnouncementsAdminPanel({ nav }: { nav: React.ReactNode }) {
  const [rows, setRows] = useState<AnnouncementsResponse | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  // Compose dialog state (create + edit share one dialog — the panel's ONE
  // writing surface; `editing` null means publish).
  const [composeOpen, setComposeOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementWire | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  // Machine #56 (confirm gate, 2026-11-28) — a publish/update hits every
  // signed-in portal visitor at once; the gate speaks the plan before the
  // write (the retire AlertDialog below already covers the removal).
  const [confirmCompose, setConfirmCompose] = useState(false);

  // Retire confirm state
  const [retireTarget, setRetireTarget] = useState<AnnouncementWire | null>(null);
  const [retireBusy, setRetireBusy] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setRows(null);
      setListError(null);
    }
    try {
      const res = await apiFetch<AnnouncementsResponse>("/api/announcements");
      setRows(res);
      setListError(null);
    } catch (e) {
      const message = errorMessage(e, "Failed to load announcements");
      if (silent) return; // silent refetch — the loaded rows stay, no toast spam
      toast.error(message);
      setListError(message);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const announcements = rows ?? [];

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return announcements;
    return announcements.filter((a) =>
      `${a.title} ${a.body}`.toLowerCase().includes(needle)
    );
  }, [announcements, q]);

  // Rail tiles — the ledger's quiet summary (Users-page registry anatomy).
  const weekMs = 7 * 86_400_000;
  const now = Date.now();
  const tiles: { label: string; value: React.ReactNode }[] = [
    { label: "Published notices", value: rows === null ? "-" : announcements.length },
    {
      label: "Posted this week",
      value: rows === null
        ? "-"
        : announcements.filter((a) => now - new Date(a.publishedAt).getTime() <= weekMs).length,
    },
    {
      label: "Newest",
      value: announcements[0]
        ? <span className="num">{timeAgo(announcements[0].publishedAt)}</span>
        : "-",
    },
    { label: "Who edits", value: "Admin · Evaluator" },
  ];

  // The house auth-error pattern — rules derive on every render; both fields
  // reveal on blur/submit and clear the moment they become valid.
  const rules = {
    title: !title.trim()
      ? "Title is required"
      : title.trim().length < 3
        ? "Title must be at least 3 characters"
        : title.trim().length > TITLE_MAX
          ? `Title must be ${TITLE_MAX} characters or fewer`
          : undefined,
    body: !body.trim()
      ? "Message is required"
      : body.trim().length < 3
        ? "Message must be at least 3 characters"
        : body.trim().length > BODY_MAX
          ? `Message must be ${BODY_MAX} characters or fewer`
          : undefined,
  };
  const { shown, touch, touchAll, reset } = useAuthErrors(rules);

  const openCompose = (existing: AnnouncementWire | null) => {
    setEditing(existing);
    setTitle(existing?.title ?? "");
    setBody(existing?.body ?? "");
    reset();
    setComposeOpen(true);
  };

  const closeCompose = () => {
    setComposeOpen(false);
    setEditing(null);
    reset();
  };

  const compose = () => {
    touchAll();
    if (rules.title || rules.body) return;
    setConfirmCompose(true);
  };

  const runCompose = async () => {
    setBusy(true);
    try {
      if (editing) {
        await apiFetch("/api/announcements", {
          method: "PATCH",
          body: { id: editing.id, title: title.trim(), body: body.trim() },
        });
        toast.success("Announcement updated");
      } else {
        await apiFetch("/api/announcements", {
          method: "POST",
          body: { title: title.trim(), body: body.trim() },
        });
        toast.success("Announcement published", {
          description: "It is now live on the portal's Announcements rail.",
        });
      }
      closeCompose();
      await load(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : editing ? "Update failed" : "Publish failed");
    } finally {
      setBusy(false);
    }
  };

  const retire = async () => {
    if (!retireTarget) return;
    setRetireBusy(true);
    try {
      await apiFetch("/api/announcements", {
        method: "DELETE",
        body: { id: retireTarget.id },
      });
      toast.success("Announcement removed");
      setRetireTarget(null);
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Delete failed"));
    } finally {
      setRetireBusy(false);
    }
  };

  return (
    <SettingsShell
      nav={nav}
      rail={<RailLedger ariaLabel="Announcements summary" loading={rows === null} rows={tiles} />}
    >
      <div className="space-y-4">
        {/* The audit-toolbar grammar: search + refresh + the panel's one
            command (New announcement). */}
        <div className="flex flex-wrap items-center gap-3">
          <Input
            leftIcon={<Search className="h-4 w-4" aria-hidden />}
            aria-label="Search announcements"
            value={q}
            onChange={(next) => setQ(next)}
            placeholder="Search titles and messages…"
            className="w-full min-w-0 sm:max-w-xl sm:flex-1"
          />
          <button
            type="button"
            className={cn(ghostBtn, "shrink-0")}
            onClick={() => openCompose(null)}
          >
            <Plus className="h-4 w-4" aria-hidden />
            New announcement
          </button>
          <RefreshButton onRefresh={() => load(true)} />
        </div>

        {listError ? (
          <ErrorCard
            title="Couldn't load the announcements"
            description={listError}
            onRetry={() => void load()}
          />
        ) : (
          <Frame spacing="xs">
            <FramePanel className="p-0!">
              <div className="max-h-96 overflow-y-auto scroll-thin">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Notice</TableHead>
                      <TableHead className="hidden sm:table-cell">Published</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows === null &&
                      Array.from({ length: 4 }).map((_, i) => (
                        <TableRow key={`skeleton-${i}`}>
                          <TableCell colSpan={3}>
                            <SkeletonRows rows={1} rowClassName="h-6" />
                          </TableCell>
                        </TableRow>
                      ))}
                    {rows !== null && filtered.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3}>
                          <EmptyState
                            icon={Megaphone}
                            tone="blue"
                            title={q.trim() ? "No announcements match" : "No announcements yet"}
                            description={q.trim() ? undefined : "Publish the first portal notice to get started."}
                            compact
                          />
                        </TableCell>
                      </TableRow>
                    )}
                    {filtered.map((a) => (
                      <TableRow key={a.id} className={cn(busyId === a.id && "opacity-50")}>
                        <TableCell className="max-w-[420px]">
                          <div className="flex flex-col">
                            <span className="truncate text-sm font-medium text-ink" title={a.title}>
                              {a.title}
                            </span>
                            <span className="block truncate text-sm text-stone" title={a.body}>
                              {a.body}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <div className="flex flex-col">
                            <span className="num text-sm text-stone" title={formatDateTime(a.publishedAt)}>
                              {timeAgo(a.publishedAt)}
                            </span>
                            <span className="num text-xs text-ash">{formatDateTime(a.publishedAt)}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === a.id}
                              className={cn(ghostBtn, "min-h-[36px] px-3 text-xs", busyId === a.id && "opacity-50")}
                              onClick={() => openCompose(a)}
                              aria-label={`Edit announcement ${a.title}`}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={busyId === a.id}
                              className={cn(ghostBtn, "min-h-[36px] px-3 text-xs text-destructive", busyId === a.id && "opacity-50")}
                              onClick={() => setRetireTarget(a)}
                              aria-label={`Remove announcement ${a.title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />
                              Remove
                            </button>
                          </div>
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
          Notices appear on the portal&apos;s Announcements rail (applicant home) the moment they are published —
          newest first, full text on the View All drawer. Every publish, edit and removal lands on the immutable
          audit trail.
        </p>

        {/* Compose / edit dialog — the sign-in dialog look (bordered card,
            icon-led fields, reserved error line, StatefulButton). */}
        <Dialog open={composeOpen} onOpenChange={(o) => { if (!o) closeCompose(); }}>
          <DialogContent
            className={cn(dialogScroll, "rounded-3xl border border-border bg-white sm:max-w-lg")}
            ariaLabel={editing ? "Edit announcement" : "New announcement"}
          >
            <DialogHeader className="text-left">
              <DialogTitle className="flex items-center gap-2.5 text-xl font-medium text-foreground">
                <IconChip icon={Megaphone} tone="blue" size={32} iconSize={15} />
                {editing ? "Edit announcement" : "New announcement"}
              </DialogTitle>
              <DialogDescription>
                {editing
                  ? "The notice keeps its original publish date — editing is not re-publishing."
                  : "The notice goes live on the portal's Announcements rail the moment you publish."}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-5">
              <Input
                label="Title *"
                inputMode="text"
                value={title}
                onChange={(next) => setTitle(next)}
                onBlur={() => touch("title")}
                placeholder="e.g. System maintenance on Saturday"
                leftIcon={<Megaphone />}
                error={shown("title")}
                reserveErrorLine
                maxLength={TITLE_MAX}
              />
              <Textarea
                label="Message *"
                value={body}
                onChange={(next) => setBody(next)}
                onBlur={() => touch("body")}
                placeholder="What should the portal's applicants know?"
                error={shown("body")}
                reserveErrorLine
                rows={6}
                maxLength={BODY_MAX}
              />
              <p className="num text-xs text-ash">
                {body.trim().length}/{BODY_MAX} characters
              </p>
            </div>
            <DialogFooter className="flex-col gap-3 sm:flex-row">
              <button type="button" className={ghostBtn} onClick={closeCompose}>Cancel</button>
              <StatefulButton
                type="button"
                size="md"
                state={busy ? "loading" : "idle"}
                loadingText={editing ? "Saving" : "Publishing"}
                className="min-h-[44px] px-5 py-2.5"
                onClick={() => void compose()}
              >
                {editing ? "Save changes" : "Publish"}
              </StatefulButton>
            </DialogFooter>
            {/* The confirm gate (machine #57) — the notice goes live for every
                signed-in visitor at once; the plan dialog makes that known. */}
            <ConfirmDialog
              request={confirmCompose ? {
                title: editing ? "Update this announcement?" : "Publish this announcement?",
                tone: "ok",
                description: editing
                  ? "The edited text replaces the notice on the portal's Announcements rail immediately."
                  : "The notice goes live on the portal's Announcements rail (applicant home) the moment this confirms — every signed-in visitor sees it, newest first.",
                facts: [
                  { label: "Title", value: title.trim() },
                  { label: "Audience", value: "Everyone signed into the portal" },
                  { label: "Mode", value: editing ? "Update live notice" : "Publish new notice" },
                ],
                confirmLabel: editing ? "Save changes" : "Publish",
              } : null}
              onClose={() => setConfirmCompose(false)}
              onConfirm={() => void runCompose()}
            />
          </DialogContent>
        </Dialog>

        {/* Retire confirm — the §7.7 destructive AlertDialog (a removal is
            irreversible; the confirm names the notice being removed). */}
        <AlertDialog open={!!retireTarget} onOpenChange={(o) => { if (!o) setRetireTarget(null); }}>
          <AlertDialogContent className="dlg-card-plain">
            <AlertDialogHeader>
              <AlertDialogTitle className="font-display text-2xl text-ink">Remove this announcement?</AlertDialogTitle>
              <AlertDialogDescription asChild className="block text-sm leading-relaxed text-stone">
                <div>
                  <span className="font-semibold text-ink">&ldquo;{retireTarget?.title}&rdquo;</span> will disappear
                  from the portal&apos;s Announcements rail immediately. Removal is not reversible — to bring it
                  back you would publish it again.
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className={cancelBtn} disabled={retireBusy}>Keep it</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  void retire();
                }}
                disabled={retireBusy}
                className={ghostBadBtn}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                {retireBusy ? "Removing…" : "Remove"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </SettingsShell>
  );
}
