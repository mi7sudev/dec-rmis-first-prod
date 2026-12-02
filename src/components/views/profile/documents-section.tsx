"use client";

// ============================================================================
// RMIS — Profile builder · Section 07 Supporting Documents (spec §7.4, §10).
// Storage-only by design (no extraction here — the PDS pipeline owns that).
//
// Task 63 (user, 2026-11-24) — the documentary requirements ARE the upload
// surface. The former anatomy (Document-type dropdown + the big blue
// FolderUpload folder + a flat uncategorized file list) is RETIRED; each of
// the six required document types is now an ATTACHMENT SLOT — a card that
// shows its live on-file status ("On file" / "— missing"), its guidance line,
// the files attached to it, and its own beui Animated Context Menu
// (motion/context-menu — right-click, long-press, Shift+F10) with Attach /
// Open / Remove actions. Minimum of ONE file per slot; the status glyphs and
// the header counter make the apply-blocking state impossible to miss.
//   · Attach = a hidden multi-file <input> opened with the slot's category
//     pre-set — one sequential POST per file to /api/applicant/documents via
//     the apiUpload seam (TRUE byte progress, inline on the slot), category
//     validated against the shared DOCUMENT_CATEGORIES vocabulary. Client
//     validation mirrors the server rules (extension allowlist → reject,
//     10 MB cap → reject) so bad files fail before a byte is sent.
//   · The failed-run strip survives (the onError toasts are ephemeral): the
//     files that didn't make it stay listed with one-tap Try Again.
//   · Files attached under any OTHER category (legacy uploads, the PDS card,
//     resume/trainings) render in a catch-all "Other files on record" group —
//     same row anatomy, their own context menu (Open / Remove).
// Task 64 (user) — the beui preview's FOLDER ILLUSTRATION now anchors every
// required slot, so each requirement reads as a physical file: the manila
// folder from the beui Animated Context Menu demo (verbatim ambers, light +
// dark) carries the slot's live state — papers peek from the pocket once
// files are on file (up to three sheets, one per file), the folder sits
// empty and dimmed while the requirement is missing, and the incoming sheet
// pulses mid-upload. The met/unmet glyph rides the pocket as a corner
// badge, and the folder gets the demo's press feedback (scale on :active).
// Task 65 (user) — the slots are now an ACCORDION (beui motion/collapsible):
// exactly ONE drawer is open at a time — clicking a folder header expands
// that slot's file drawer and collapses the previously open one, and the
// section boots fully collapsed instead of every drawer hanging open. Slots
// with nothing to reveal (preview mode + missing) render as static compact
// cards (trigger disabled, no chevron). An active transfer keeps its slot
// forced open (the drawer can't be hidden mid-upload), and every attach
// entry point (header click, Attach button, context menu) opens the target
// slot first.
// Task 66 (user) — THE FOLDER ITSELF IS THE ATTACH BUTTON: in edit mode
// clicking the folder art fires the SAME hidden input as "Attach file" —
// the slot's drawer pops open (with the progress strip ready) and the OS
// file picker appears. In read-only preview the folder falls back to the
// drawer toggle (view its files), and a preview+missing slot keeps it
// inert. The title row stays the drawer's accordion toggle in both modes.
// Task 41's edit gate still governs MUTATIONS: preview mode is read-only
// (rows open the preview modal — opening a document is a read action), Edit
// Profile reveals the attach/remove affordances. The checkbox batch-delete
// retired with the flat list — slot-level Remove covers the bulk case.
// Mutations are immediate, so no draft/unsaved guard applies here.
// ============================================================================

import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "@/lib/toast";
import { announceSectionSaved } from "./section-mutations";
import {
  Check,
  Eye,
  LoaderCircle,
  Paperclip,
  Pencil,
  RefreshCcw,
  Trash2,
  X,
} from "lucide-react";
import { DocumentsIcon } from "@/components/icons/section-icons";
import { FileType, getFileType } from "@/components/reui/file-type";
import {
  DOCUMENTARY_REQUIREMENTS,
  missingDocumentaryRequirements,
  type DocumentaryRequirement,
} from "@/lib/document-requirements";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@/components/motion/context-menu";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleIndicator,
  CollapsibleTrigger,
} from "@/components/motion/collapsible";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Button } from "@/components/ui/button";
import { DocumentPreviewModal, documentStatusChip } from "@/components/ui/document-preview";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SectionCard, StatusPill } from "@/components/ui/shell";
import { ghostBadBtn, iconBtnBad, cancelBtn, sectionEditBtn } from "@/components/ui/buttons";
import { SectionEditActions } from "./section-edit-actions";
import { Tooltip, TooltipProvider } from "@/components/motion/tooltip";
import { apiFetch, apiUpload, errorMessage, formatDate, humanize } from "@/lib/client";
import { UPLOAD_ACCEPT, UPLOAD_EXTENSIONS } from "@/lib/validation";
import type { DocumentWire } from "@/lib/router";
import { cn } from "@/lib/utils";

/** Client-side mirror of the server contract (route.ts): the accept string
    derives from the ONE shared allowlist (lib/validation UPLOAD_EXTENSIONS —
    the server imports the same list for its 415 backstop) + the 10 MB cap.
    Bad files are rejected before a byte is sent. */
const DOCUMENT_ACCEPT = UPLOAD_ACCEPT;
const MAX_UPLOAD_SIZE = 10 * 1024 * 1024; // 10 MB (spec §10 → server 413)

type FailedItem = { id: string; file: File; category: string; message: string };

// ── FolderArt (Task 64) — the beui Animated Context Menu demo's folder ───────
// illustration, adapted as the required-slot identity glyph so each
// requirement reads as a physical file. Manila ambers are the beui demo's
// verbatim (with its dark variants); the state lives IN the art:
//   · papers peek from the folder top — one sheet per file on record (max 3);
//   · missing → empty pocket, whole folder dimmed (nothing inside);
//   · busy → the incoming sheet pulses mid-upload;
//   · the met/unmet glyph rides the pocket as a corner badge (white ring).
// The wrapper carries the demo's press feedback (scale on :active via the
// card's `group`).
// Task 67 (user, mobile QA) — the art sits on a responsive stage: 70% scale
// below `sm` so the slot cards read compact on phones, full size from `sm`.
function FolderArt({
  unmet,
  busy,
  fileCount,
}: {
  unmet: boolean;
  busy: boolean;
  fileCount: number;
}) {
  const sheets = Math.max(1, Math.min(fileCount, 3));
  const paperBase =
    "absolute h-[27px] w-5 rounded-[3px] bg-white shadow-[0_1px_2px_rgba(90,58,8,0.18)] ring-1 ring-black/[0.07]";
  // Responsive stage — the art is still drawn at its fixed 80×64 size (the
  // internals are pixel-positioned), but centered on a stage scaled to 70%
  // below `sm`. The badge rides INSIDE the stage so it scales with the
  // folder instead of floating at full size next to a shrunken art.
  return (
    <div
      aria-hidden="true"
      className="relative h-12 w-14 shrink-0 transition-transform duration-150 group-active:scale-[0.98] sm:h-16 sm:w-20"
    >
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="relative h-16 w-20 scale-[0.7] sm:scale-100">
          <div
            className={cn(
              "relative h-16 w-20",
              unmet && !busy && "opacity-[0.68]"
            )}
          >
            {/* Back tab */}
            <div className="absolute left-[3px] top-0 h-5 w-10 rounded-t-[9px] bg-[#d4a84f] dark:bg-[#a77d2f]" />
            {/* Papers on file — white sheets fanned out of the folder top. */}
            {sheets >= 3 && (
              <div className={cn(paperBase, "left-[46px] top-[4px] rotate-[8deg]")} />
            )}
            {sheets >= 2 && (
              <div className={cn(paperBase, "left-[51px] top-[6px] rotate-[-3deg]")} />
            )}
            <div
              className={cn(
                paperBase,
                "left-[55px] top-[8px] rotate-[2deg]",
                busy && "animate-pulse"
              )}
            />
            {/* Folder body */}
            <div className="absolute inset-x-0 bottom-0 top-[17px] rounded-xl bg-[#e7bb61] shadow-[0_10px_18px_-12px_rgba(90,58,8,0.6)] dark:bg-[#bd8d36]" />
            {/* Front pocket + the demo's line detail */}
            <div className="absolute inset-x-0 bottom-0 top-[30px] rounded-xl bg-[#efc86f] dark:bg-[#cb9a41]" />
            <div className="absolute inset-x-4 bottom-[13px] h-px bg-black/10 dark:bg-white/10" />
          </div>
          {/* Corner badge — the met/unmet glyph rides the pocket. */}
          <span
            className={cn(
              "absolute -bottom-1 -right-1 inline-flex size-5 items-center justify-center rounded-full text-white ring-2 ring-white",
              busy ? "bg-[var(--warn)]" : unmet ? "bg-[var(--bad)]" : "bg-[var(--ok)]"
            )}
          >
            {busy ? (
              <LoaderCircle className="h-3 w-3 animate-spin" />
            ) : unmet ? (
              <X className="h-3 w-3" />
            ) : (
              <Check className="h-3 w-3" />
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function DocumentsSection({
  docs,
  onChanged,
}: {
  docs: DocumentWire[];
  onChanged: () => void | Promise<void>;
}) {
  const [deleteTargets, setDeleteTargets] = useState<string[] | null>(null);
  const [deleteContext, setDeleteContext] = useState<string>("");
  const [deleting, setDeleting] = useState(false);
  const [preview, setPreview] = useState<DocumentWire | null>(null);
  // Task 41 — section-level edit gate (unchanged): the record boots as the
  // read-only preview; "Edit Profile" reveals the attach/remove affordances.
  const [editMode, setEditMode] = useState(false);
  // Task 65 — accordion state: the ONE slot whose drawer is open (null =
  // all collapsed, the boot state). An upload pins its own slot open while
  // in flight regardless of this value.
  const [openSlot, setOpenSlot] = useState<string | null>(null);

  // ── Slot uploads (Task 63) — one hidden input, per-slot category. ─────────
  const [uploading, setUploading] = useState<{ category: string; name: string; pct: number } | null>(
    null
  );
  const [failed, setFailed] = useState<FailedItem[]>([]);
  const activeCategoryRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Documentary requirements — the live checklist state: which required
  // document types are already on file.
  const missingReqs = useMemo(() => missingDocumentaryRequirements(docs), [docs]);
  const onFileCount = DOCUMENTARY_REQUIREMENTS.length - missingReqs.length;

  // Files grouped by category — each slot reads its own bucket.
  const byCategory = useMemo(() => {
    const map = new Map<string, DocumentWire[]>();
    for (const d of docs) {
      const list = map.get(d.category) ?? [];
      list.push(d);
      map.set(d.category, list);
    }
    return map;
  }, [docs]);

  // Catch-all — uploads whose category is not one of the six slots (legacy
  // uncategorized files, the PDS card's own pipeline, resume/trainings…).
  const otherDocs = useMemo(
    () => docs.filter((d) => !DOCUMENTARY_REQUIREMENTS.some((r) => r.key === d.category)),
    [docs]
  );

  const openPreview = useCallback((doc: DocumentWire) => setPreview(doc), []);

  const openPicker = useCallback((category: string) => {
    setOpenSlot(category); // the target drawer opens for the transfer (Task 65)
    activeCategoryRef.current = category;
    inputRef.current?.click();
  }, []);

  // Sequential per-file upload (SQLite-safe, one POST at a time) with TRUE
  // byte progress rendered inline on the originating slot. Client-side rules
  // mirror the server (extension allowlist + 10 MB) — failures land in the
  // recovery strip instead of vanishing with their toasts.
  const attachFiles = useCallback(
    async (category: string, files: File[]) => {
      if (!category || files.length === 0) return;
      const run: FailedItem[] = [];
      let ok = 0;
      for (const file of files) {
        const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
        if (!(UPLOAD_EXTENSIONS as readonly string[]).includes(ext)) {
          run.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            category,
            message: "Unsupported file type — PDF, Word, Excel or image",
          });
          continue;
        }
        if (file.size > MAX_UPLOAD_SIZE) {
          run.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            category,
            message: "File exceeds the 10 MB limit",
          });
          continue;
        }
        try {
          setUploading({ category, name: file.name, pct: 0 });
          const fd = new FormData();
          fd.append("file", file);
          fd.append("category", category);
          await apiUpload<DocumentWire>("/api/applicant/documents", fd, {
            onProgress: (loaded, total) =>
              setUploading({
                category,
                name: file.name,
                pct: total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0,
              }),
          });
          ok += 1;
        } catch (e) {
          run.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            category,
            message: errorMessage(e, "Upload failed"),
          });
        }
      }
      setUploading(null);
      if (run.length > 0) {
        setFailed((prev) => [...prev, ...run]);
        toast.error(
          run.length === files.length
            ? "Nothing was attached — see the failed list"
            : "Some files didn't attach — see the failed list"
        );
      }
      if (ok > 0) {
        toast.success(ok === 1 ? "1 file attached" : `${ok} files attached`);
        await onChanged();
      }
    },
    [onChanged]
  );

  const handlePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ""; // allow re-picking the same file
    const category = activeCategoryRef.current;
    if (category) void attachFiles(category, files);
  };

  const runDelete = async (ids: string[]) => {
    setDeleting(true);
    let okCount = 0;
    for (const id of ids) {
      try {
        await apiFetch(`/api/applicant/documents/${id}`, { method: "DELETE" });
        okCount += 1;
      } catch (e) {
        toast.error(errorMessage(e, "A document could not be deleted"));
      }
    }
    setDeleting(false);
    setDeleteTargets(null);
    if (okCount > 0) {
      toast.success(okCount === 1 ? "Document removed" : `${okCount} documents removed`);
      await onChanged();
    }
  };

  // ── The requirement slot — one card per required document type. ───────────
  const renderSlot = (req: DocumentaryRequirement) => {
    const files = byCategory.get(req.key) ?? [];
    const unmet = missingReqs.some((m) => m.key === req.key);
    const slotBusy = uploading?.category === req.key;
    // Task 65 — accordion: one drawer open at a time. An active transfer
    // keeps its slot open regardless of openSlot; a slot with nothing to
    // reveal (preview + missing) is a static card (trigger disabled).
    const isOpen = openSlot === req.key || slotBusy;
    const hasBody = files.length > 0 || editMode;
    // Task 66 — the folder button's action: attach in edit mode, drawer
    // toggle in preview, inert on a static card (preview + nothing to show).
    const folderClickable = editMode || hasBody;
    const folderLabel = editMode
      ? `Attach files to ${req.label}`
      : `View files for ${req.label}`;
    return (
      <ContextMenu key={req.key}>
        <ContextMenuTrigger className="contents">
          <Collapsible
            open={isOpen}
            onOpenChange={(o) => setOpenSlot(o ? req.key : null)}
            disabled={!hasBody}
            className={cn(
              "group rounded-2xl border bg-white transition-[box-shadow,border-color] duration-200 hover:shadow-[0_1px_8px_rgba(14,28,38,0.07)]",
              unmet ? "border-[var(--bad)]/35" : "border-border"
            )}
          >
            {/* Task 66 — the header row splits in two real buttons: the
                folder (upload in edit mode / drawer toggle in preview) and
                the accordion trigger (title + chevron). A <button> can't nest
                inside the Radix trigger, so they sit side by side; the
                trigger's -m-2 p-2 keeps its hover wash aligned with the
                original padding while the folder gets its own hover lift. */}
            <div className="flex w-full items-start gap-2.5 p-3 text-left sm:gap-3 sm:p-4">
              {/* Folder art (Task 64) — the beui file-folder illustration
                  carries the state: papers when on file, empty + dimmed when
                  missing, pulsing sheet mid-upload, badge glyph on pocket. */}
              <button
                type="button"
                onClick={() => {
                  if (editMode) {
                    openPicker(req.key); // drawer opens + OS picker appears
                  } else {
                    setOpenSlot(openSlot === req.key ? null : req.key);
                  }
                }}
                disabled={!folderClickable}
                title={folderClickable ? folderLabel : undefined}
                aria-label={folderClickable ? folderLabel : undefined}
                className={cn(
                  "focus-ring shrink-0 rounded-2xl transition-transform duration-150",
                  folderClickable
                    ? "cursor-pointer hover:-translate-y-0.5 active:translate-y-0"
                    : "cursor-default"
                )}
              >
                <FolderArt unmet={unmet} busy={slotBusy} fileCount={files.length} />
              </button>

              <CollapsibleTrigger className="-m-2 min-w-0 flex-1 rounded-xl p-2 text-left hover:bg-cloud/50 disabled:opacity-100">
                <div className="min-w-0 flex-1">
                {/* Title line — the user's exact grammar: "… — missing". */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p
                    className={cn(
                      "text-sm",
                      unmet ? "font-semibold text-[var(--bad)]" : "font-medium text-ink"
                    )}
                  >
                    {req.label}
                    {unmet && " — missing"}
                  </p>
                  <span
                    className={cn(
                      "dlg-pill shrink-0 px-2 py-0.5 text-[11px] font-medium",
                      unmet
                        ? "bg-[var(--bad-bg)] text-[var(--bad)]"
                        : "bg-[var(--ok-bg)] text-[var(--ok)]"
                    )}
                  >
                    {unmet ? "Missing" : "On file"}
                  </span>
                  {files.length > 0 && (
                    <span className="num shrink-0 text-[11px] text-stone">
                      {files.length} file{files.length === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                {/* Guidance line — the hint when missing, "On file" when met
                    (the user's mock structure, verbatim). */}
                <p className="mt-0.5 text-xs text-stone">{unmet ? req.hint : "On file"}</p>
                </div>
                {/* One-at-a-time affordance — the beui chevron (rotates 180°). */}
                {hasBody && <CollapsibleIndicator className="mt-1 shrink-0 text-stone" />}
              </CollapsibleTrigger>
            </div>

            {/* The drawer (Task 65) — files, transfer progress, attach path;
                exactly ONE drawer is open system-wide. */}
            <CollapsibleContent>
              <div className="pb-3 pe-3 ps-16 sm:pb-4 sm:pe-4 sm:ps-[5.75rem]">
                {/* Inline upload progress for THIS slot. */}
                {slotBusy && uploading && (
                  <div className="mt-2 rounded-xl bg-cloud/60 px-3 py-2" role="status" aria-live="polite">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-stone">
                      <span className="min-w-0 truncate">
                        Attaching <span className="font-medium text-ink">{uploading.name}</span>…
                      </span>
                      <span className="num shrink-0">{uploading.pct}%</span>
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-border">
                      <div
                        className="h-full rounded-full bg-[var(--brand-500)] transition-[width] duration-150"
                        style={{ width: `${uploading.pct}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Attached files — the slot's own mini ledger. */}
                {files.length > 0 && (
                  <ul className="mt-2.5 space-y-1.5">
                    {files.map((doc) => {
                      const chip = documentStatusChip(doc);
                      return (
                        <li
                          key={doc.id}
                          className="flex items-center gap-2.5 rounded-xl bg-cloud/50 px-2.5 py-2"
                        >
                          <FileType
                            type={getFileType(doc.originalName)}
                            variant="light"
                            aria-hidden="true"
                          />
                          <button
                            type="button"
                            onClick={() => openPreview(doc)}
                            className="focus-ring min-w-0 flex-1 cursor-pointer truncate rounded-sm text-left text-xs font-medium text-ink transition-colors hover:text-primary"
                            title={doc.originalName}
                            aria-label={`View ${doc.originalName}`}
                          >
                            {doc.originalName}
                          </button>
                          {chip && (
                            <Tooltip content={doc.extractionError} arrow>
                              <span className="inline-flex shrink-0 cursor-default">
                                <StatusPill
                                  status={chip.label}
                                  variant={chip.variant}
                                  pulse={chip.pulse}
                                  className="shrink-0 cursor-default"
                                />
                              </span>
                            </Tooltip>
                          )}
                          <span className="num shrink-0 text-[11px] text-stone">
                            {Math.max(1, Math.round(doc.size / 1024))} KB
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => openPreview(doc)}
                            aria-label={`View ${doc.originalName}`}
                            className="text-stone hover:bg-white hover:text-ink"
                          >
                            <Eye aria-hidden="true" />
                          </Button>
                          {editMode && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteTargets([doc.id]);
                                setDeleteContext(req.label);
                              }}
                              aria-label={`Remove ${doc.originalName}`}
                              className={iconBtnBad}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Attach affordance (edit mode) — the primary pointer path;
                    the context menu (right-click / long-press) is the power
                    path for the same action. */}
                {editMode && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openPicker(req.key)}
                      className="focus-ring inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-dashed border-border bg-white px-3.5 text-xs font-medium text-stone transition-colors hover:border-[var(--brand-500)] hover:bg-cloud/60 hover:text-ink"
                    >
                      <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                      Attach file{files.length > 0 ? "s" : ""}
                    </button>
                    <span className="text-[11px] text-pebble">
                      or just click the folder — same picker · min 1 file · max 10 MB
                    </span>
                  </div>
                )}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </ContextMenuTrigger>

        {/* The slot's beui Animated Context Menu — the power path. */}
        <ContextMenuContent ariaLabel={`${req.label} actions`} className="w-64">
          <ContextMenuLabel>{req.label}</ContextMenuLabel>
          {editMode && (
            <ContextMenuItem textValue="Attach files" onSelect={() => openPicker(req.key)}>
              <Paperclip aria-hidden="true" className="h-4 w-4" />
              Attach files…
              <ContextMenuShortcut>A</ContextMenuShortcut>
            </ContextMenuItem>
          )}
          <ContextMenuItem
            textValue="Open attachment"
            disabled={files.length === 0}
            onSelect={() => setPreview(files[0])}
          >
            <Eye aria-hidden="true" className="h-4 w-4" />
            Open attachment
            <ContextMenuShortcut>↵</ContextMenuShortcut>
          </ContextMenuItem>
          {editMode && (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem
                textValue="Remove attachments"
                tone="destructive"
                disabled={files.length === 0 || deleting}
                onSelect={() => {
                  setDeleteTargets(files.map((f) => f.id));
                  setDeleteContext(req.label);
                }}
              >
                <Trash2 aria-hidden="true" className="h-4 w-4" />
                Remove attachment{files.length === 1 ? "" : "s"}…
                <ContextMenuShortcut>⌫</ContextMenuShortcut>
              </ContextMenuItem>
            </>
          )}
        </ContextMenuContent>
      </ContextMenu>
    );
  };

  return (
    <SectionCard
      variant="plain"
      bareOnMobile
      iconArt={<DocumentsIcon className="size-9" />}
      title="Supporting Documents"
      description={
        editMode
          ? "Editing — attachments apply immediately. One file minimum per requirement."
          : "Read-only preview — click Edit Profile to make changes."
      }
      /* User QA 2026-10-21: BOTH header controls — "Edit Profile" AND "Done
         Editing" — stay top-right beside the heading on phones in both
         states (same anatomy as sm+). */
      actionsInlineOnMobile
      actions={
        editMode ? (
          <SectionEditActions
            onCancel={() => setEditMode(false)}
            onDone={() => {
              setEditMode(false);
              announceSectionSaved("Supporting Documents");
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditMode(true)}
            className={sectionEditBtn}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" /> Edit Profile
          </button>
        )
      }
    >
      {/* The one hidden multi-file input that serves EVERY slot — opened with
          the target slot's category parked in activeCategoryRef. */}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={DOCUMENT_ACCEPT}
        onChange={handlePicked}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* The required-document slots (Task 63) — the checklist IS the upload
          surface, in preview AND edit mode (the apply-blocking state is never
          hidden behind the edit gate). */}
      <div role="region" aria-label="Required attachments" className="rounded-3xl border border-border bg-cloud/60 p-3 sm:p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-ink">Required attachments</p>
          <p
            className={cn(
              "num text-xs font-medium",
              missingReqs.length === 0 ? "text-[var(--ok)]" : "text-[var(--warn)]"
            )}
          >
            {missingReqs.length === 0
              ? "Complete — you can apply"
              : `${onFileCount}/${DOCUMENTARY_REQUIREMENTS.length} on file`}
          </p>
        </div>
        <p className="mt-0.5 text-xs text-stone">
          Attach at least one file for each requirement — applications cannot proceed until
          every slot is on file, even if you meet the position&apos;s qualifications.
          {editMode
            ? " Click a folder to upload into it — click a title to browse; right-click for actions."
            : " Click a folder to view its files — one folder opens at a time."}
        </p>
        <div className="mt-3 space-y-2.5">
          {DOCUMENTARY_REQUIREMENTS.map(renderSlot)}
        </div>
      </div>

      {/* Failed-run recovery strip — persists until resolved or dismissed
          (the error toasts are ephemeral). Try Again replays the SAME file
          into its slot's category. */}
      {failed.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 rounded-2xl border border-border bg-white p-3"
        >
          <p className="text-xs font-medium text-ink">
            {failed.length === 1 ? "1 file didn't attach" : `${failed.length} files didn't attach`}
            <span className="ml-1.5 font-normal text-stone">— nothing was lost, try again below.</span>
          </p>
          <ul className="mt-2 space-y-1.5">
            {failed.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-cloud/60 px-3 py-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-ink" title={item.file.name}>
                    {item.file.name}
                    <span className="ml-1.5 font-normal text-stone">→ {humanize(item.category)}</span>
                  </span>
                  <span className="block truncate text-[11px] text-stone">{item.message}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFailed((prev) => prev.filter((f) => f.id !== item.id));
                    void attachFiles(item.category, [item.file]);
                  }}
                  className="focus-ring inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-border bg-white px-3 text-xs font-medium text-ink transition-colors hover:bg-cloud"
                >
                  <RefreshCcw className="h-3 w-3" aria-hidden="true" /> Try again
                </button>
                <button
                  type="button"
                  onClick={() => setFailed((prev) => prev.filter((f) => f.id !== item.id))}
                  aria-label={`Dismiss ${item.file.name}`}
                  className="focus-ring inline-flex size-8 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-cloud hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Other files on record — uploads under non-requirement categories
          (legacy uncategorized files, the PDS card's pipeline, resumes,
          trainings…). Same row anatomy; each row carries its own context
          menu (Open / Remove). */}
      {otherDocs.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-stone">
            Other files on record
          </p>
          <TooltipProvider delay={150}>
            <div className="overflow-y-auto scroll-thin pr-1 lg:max-h-96">
              <ItemGroup aria-label="Other files on record" className="gap-2">
                {otherDocs.map((doc) => {
                  const chip = documentStatusChip(doc);
                  return (
                    <ContextMenu key={doc.id}>
                      <ContextMenuTrigger className="contents">
                        <Item
                          role="listitem"
                          variant="outline"
                          size="sm"
                          className="cursor-default rounded-xl border-border bg-white/80 transition-colors hover:bg-card hover:shadow-[0_1px_6px_rgba(14,28,38,0.06)]"
                        >
                          <ItemMedia>
                            <FileType type={getFileType(doc.originalName)} variant="light" aria-hidden="true" />
                          </ItemMedia>
                          <ItemContent className="min-w-0">
                            <ItemTitle className="max-w-full">
                              <button
                                type="button"
                                onClick={() => openPreview(doc)}
                                className="focus-ring min-w-0 cursor-pointer truncate rounded-sm text-left text-ink transition-colors hover:text-primary"
                                title={doc.originalName}
                                aria-label={`View ${doc.originalName}`}
                              >
                                {doc.originalName}
                              </button>
                            </ItemTitle>
                            <ItemDescription>
                              <span className="block truncate">
                                {humanize(doc.category)}
                                <span
                                  aria-hidden="true"
                                  className="bg-muted-foreground/40 mx-1.5 inline-block size-1 rounded-full align-middle"
                                />
                                <span className="num">{Math.max(1, Math.round(doc.size / 1024))} KB</span>
                                <span
                                  aria-hidden="true"
                                  className="bg-muted-foreground/40 mx-1.5 inline-block size-1 rounded-full align-middle"
                                />
                                <time dateTime={doc.createdAt}>{formatDate(doc.createdAt)}</time>
                              </span>
                            </ItemDescription>
                          </ItemContent>
                          {chip && (
                            <Tooltip content={doc.extractionError} arrow>
                              <span className="inline-flex shrink-0 cursor-default">
                                <StatusPill
                                  status={chip.label}
                                  variant={chip.variant}
                                  pulse={chip.pulse}
                                  className="shrink-0 cursor-default"
                                />
                              </span>
                            </Tooltip>
                          )}
                          <ItemActions>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openPreview(doc)}
                              aria-label={`View ${doc.originalName}`}
                              className="text-stone hover:bg-cloud/70 hover:text-ink"
                            >
                              <Eye aria-hidden="true" />
                            </Button>
                            {editMode && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteTargets([doc.id]);
                                  setDeleteContext("other files");
                                }}
                                aria-label={`Remove ${doc.originalName}`}
                                className={iconBtnBad}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </ItemActions>
                        </Item>
                      </ContextMenuTrigger>
                      <ContextMenuContent ariaLabel={`${doc.originalName} actions`} className="w-60">
                        <ContextMenuItem textValue="Open document" onSelect={() => openPreview(doc)}>
                          <Eye aria-hidden="true" className="h-4 w-4" />
                          Open document
                          <ContextMenuShortcut>↵</ContextMenuShortcut>
                        </ContextMenuItem>
                        {editMode && (
                          <>
                            <ContextMenuSeparator />
                            <ContextMenuItem
                              textValue="Remove document"
                              tone="destructive"
                              onSelect={() => {
                                setDeleteTargets([doc.id]);
                                setDeleteContext("other files");
                              }}
                            >
                              <Trash2 aria-hidden="true" className="h-4 w-4" />
                              Remove document…
                              <ContextMenuShortcut>⌫</ContextMenuShortcut>
                            </ContextMenuItem>
                          </>
                        )}
                      </ContextMenuContent>
                    </ContextMenu>
                  );
                })}
              </ItemGroup>
            </div>
          </TooltipProvider>
        </div>
      )}

      <AlertDialog open={deleteTargets !== null} onOpenChange={(o) => !o && setDeleteTargets(null)}>
        <AlertDialogContent className="dlg-card-plain">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl text-ink">
              {deleteTargets !== null && deleteTargets.length > 1
                ? `Remove ${deleteTargets.length} documents?`
                : "Remove this document?"}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-relaxed text-body-gray">
              {deleteContext ? `From ${deleteContext}. ` : ""}The file will be permanently removed
              from your records.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={cancelBtn}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (deleteTargets) void runDelete(deleteTargets);
              }}
              disabled={deleting}
              className={`${ghostBadBtn} px-5 py-2.5`}
            >
              {deleting ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Document preview modal — click a file name to view it here (shared
          component: PDFs inline, images, download fallback for Word/Excel). */}
      <DocumentPreviewModal
        doc={preview}
        open={preview !== null}
        onOpenChange={(o) => {
          if (!o) setPreview(null);
        }}
      />
    </SectionCard>
  );
}
