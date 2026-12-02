"use client";

// ============================================================================
// RMIS — staff kanban on the ReUI kanban primitive (reui.io registry port,
// installed as src/components/reui/kanban.tsx). Presentation + the ONE move
// seam; no business logic leaves the server.
//
// What changed vs the previous presentation-only module: the three staff
// boards (review queue, job-workspace pipeline, candidate registry) run on
// the ReUI dnd skeleton — cards drag between the four pipeline stages with a
// live preview, keyboard + touch sensors, and a drag overlay — while the
// stage vocabulary stays exactly as it was. A drop NEVER writes on its own:
// it opens one confirm dialog whose disclosures mirror the review dossier's
// decision dialogs, and only "Confirm" PATCHes the existing guarded endpoint
// (PATCH /api/evaluator/applications/[id] → transition law + optimistic
// concurrency + notice fan-out stay the server's business). Cancel,
// Escape (restoreOnCancel), and any failure snap the card back to its
// pre-drag column. Cards with a terminal status (final decisions) are not
// draggable — the transition law says decisions are irreversible, so the
// board never offers a move it cannot honor.
//
// Reference-board restyle (user: "make it as simple and minimal as this with
// the exact same look … no change of functionalities"): the cloud column
// panels are gone — a pale stage-tinted header pill (uppercase label + solid
// count badge) sits on the canvas above flat white bordered cards. Card
// CONTENTS and every behavior (click, drag, guarded confirm, scroll cap)
// are unchanged.
// ============================================================================

import * as React from "react";
import { Building2, Clock, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { AvatarImage } from "@/components/ui/avatar-image";
import {
  Kanban,
  KanbanBoard,
  KanbanColumn as ReuiKanbanColumn,
  KanbanColumnContent,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
  type KanbanCommitMeta,
} from "@/components/reui/kanban";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getStatusMeta,
  isTerminalApplicationStatus,
  stageForStatus,
  type StageKey,
} from "@/lib/status";
import { bucketByStage, type QueueRow } from "@/lib/pipeline-board";
import { apiFetch, errorMessage, fullName } from "@/lib/client";
import { toast } from "@/lib/toast";
import { Textarea } from "@/components/forms/textarea";
import { ctaBtn, ghostBadModifier, ghostBtn } from "@/components/ui/buttons";
import { STAGE_GLYPH, STAGE_VARIANT, type StatusVariant } from "@/lib/status-ui";
import { StatusDot } from "@/components/ui/shell";

// ── Stage dots (kanban board palette) ───────────────────────────────────────

/** The ONE kanban board container: touch-snap horizontal scroller on phones,
 *  2-col grid on md, 4-col on xl. Now passed to the ReUI KanbanBoard as its
 *  layout className — the responsive lane geometry is unchanged. */
export const KANBAN_BOARD_CLASS =
  "flex snap-x snap-proximity items-stretch gap-4 overflow-x-auto scroll-thin pb-2 md:grid md:grid-cols-2 xl:grid-cols-4 md:overflow-visible md:pb-0";

/** One board lane: snap lane card on phones, stretched grid column from md. */
const KANBAN_LANE =
  "flex w-[min(320px,85vw)] shrink-0 snap-start flex-col md:w-auto md:shrink";

/** Stage → functional status variant. The disc always carries its shape-coded
 *  glyph (bare color-only dots read as ambiguous — QA 2026-02), and shares the
 *  exact hue+glyph mapping of the analytics funnel and pipeline headers. */
const STAGE_VARIANT_WITH_NEUTRAL: Record<StageKey | "Neutral", StatusVariant> = {
  ...STAGE_VARIANT,
  "Neutral": "neutral",
};

export function StageDot({ stage, className }: { stage: StageKey | "Neutral"; className?: string }) {
  return (
    <StatusDot
      variant={STAGE_VARIANT_WITH_NEUTRAL[stage]}
      glyph={stage === "Neutral" ? undefined : STAGE_GLYPH[stage]}
      className={className}
    />
  );
}

// ── The BLUE profile avatar (2026-11-25 user) ─────────────────────────────
// The per-name pastel palette retired with the user's reference image: every
// staff table/board avatar now wears the app's blue monogram — the SAME
// .monogram CSS law as MonogramAvatar (ui/shell.tsx → globals.css), so the
// two can never drift ("blue is our main color so it fits well").

export function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/** The app's avatar law for every staff table/board row: the blue gradient
 *  circle with white initials. With `src` (profile photo), the image fills
 *  the circle and the initials stay underneath as the loading/error
 *  fallback. */
export function KanbanAvatar({ name, src, size = 36 }: { name: string; src?: string | null; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.34) }}
      className="monogram relative grid shrink-0 place-items-center overflow-hidden rounded-full font-medium"
    >
      {initialsOf(name)}
      {src && <AvatarImage src={src} />}
    </span>
  );
}

// ── Match indicator ──────────────────────────────────────────────────────────

/** Compact match chip — the review modal's outcome-chip grammar (tinted
 *  capsule, functional ink, 12px glyph) with a micro radial arc as the
 *  glyph: a whisper of the dossier's gauge, not a second hero. 100% → ok
 *  green, partial → warn amber, 0% → bad red; the tint + ink ride the
 *  bg/fg tokens so dark mode flips for free. Hidden when nothing is
 *  required (unchanged contract). Cards are many — keep the chip cheap
 *  (static SVG, no animation machinery). */
export function MatchBadge({
  metCount,
  requiredCount,
  className,
}: {
  metCount: number;
  requiredCount: number;
  className?: string;
}) {
  if (!requiredCount || requiredCount <= 0) return null;
  const pct = Math.round((metCount / requiredCount) * 100);
  const tone =
    pct >= 100
      ? "var(--ok)"
      : pct > 0
        ? "var(--warn)"
        : "var(--bad)";
  const tint =
    pct >= 100
      ? "var(--ok-bg)"
      : pct > 0
        ? "var(--warn-bg)"
        : "var(--bad-bg)";
  // The 12px gauge glyph — one ring, tone-colored arc over a 25% track.
  const size = 12;
  const stroke = 2;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const filled = (Math.min(100, Math.max(0, pct)) / 100) * c;
  return (
    <span
      className={cn(
        "num inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-[3px] text-[11px] font-medium leading-none",
        className
      )}
      style={{ background: tint, color: tone }}
      aria-label={`Meets ${pct}% of the minimum requirements`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone}
          strokeOpacity={0.25}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${filled} ${c - filled}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {pct}%
    </span>
  );
}

// ── Credential tag chips ────────────────────────────────────────────────────

const MAX_TAGS = 3;

export function KanbanTags({ tags, className }: { tags: string[]; className?: string }) {
  const visible = tags.slice(0, MAX_TAGS);
  const extra = tags.length - visible.length;
  if (visible.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {visible.map((t, i) => (
        <span
          key={`${i}-${t}`}
          className="inline-flex max-w-full items-center rounded-full bg-neutral-bg px-2 py-1 text-[11px] font-medium leading-none text-stone"
        >
          <span className="truncate">{t}</span>
        </span>
      ))}
      {extra > 0 && (
        <span className="num inline-flex items-center rounded-full bg-neutral-bg px-2 py-1 text-[11px] font-medium leading-none text-stone">
          +{extra}
        </span>
      )}
    </div>
  );
}

// ── Card shell ──────────────────────────────────────────────────────────────

/** White applicant card — the review modal's white-tile anatomy, board-sized:
    hairline border + 12px radius (the MERMS card step — the same radius the
    dossier's dlg-card sections and stat tiles wear) + the tiles' whisper
    resting elevation (shadow-e1 ≈ the modal stat tiles' shadow-sm), so a
    card reads as a tile on the canvas before any hover. A whisper hover
    lift (1px rise + the e2 elevation) continues the dossier's credential
    cards' hover language; `transition-[box-shadow,transform]` gives the
    lift a 200ms ease. Contents stay the caller's. */
export const KANBAN_CARD =
  "rounded-xl border border-border bg-white transition-colors duration-200 hover:border-[#c9c9cf] dark:hover:border-[#3a3a42]";

/** Hairline divider above the credential tags — the modal's own hairline
    token (border-divider) so the line flips with dark mode like every
    dossier hairline. */
export const KANBAN_DIVIDER = "mt-3 border-t border-divider pt-2.5";

// ── Shared card body ────────────────────────────────────────────────────────

/**
 * The ONE applicant card body for every staff kanban board (job workspace
 * pipeline, candidate registry, review queue): pastel avatar + name + position
 * + applied meta row + match badge, then the credential tags over the hairline
 * divider. `action` (review queue's profile quick-action) renders anchored
 * top-right inside the divider row and keeps that divider visible even when
 * the card has no tags. `statusFlag` (review queue's MOM prior-rejection
 * pill) is the one sanctioned status slot: when present it forms a status
 * line under the name with the match badge moved AFTER it — the warning flag
 * reads immediately before the "100%" badge (user QA). Cards without a flag
 * render exactly as before. User QA: the position meta is a single
 * "Applying for {title} Position" sentence (the separate place-of-assignment
 * line was dropped — it doubled the card's meta noise; the detail stays in
 * the review dossier). Pure presentation — the card shell, click wiring and
 * aria-labels stay with the caller.
 */
export function KanbanCardBody({
  name,
  position,
  appliedLabel,
  match,
  tags,
  action,
  statusFlag,
  avatarSrc,
}: {
  name: string;
  /** Position title (humanized by the caller where needed). */
  position: string;
  /** Preformatted applied-age label, e.g. "Applied 3d ago". */
  appliedLabel: string;
  match?: { metCount: number; requiredCount: number };
  tags: string[];
  action?: React.ReactNode;
  /** Optional status badge (e.g. PriorRejectionPill) shown before the match badge. */
  statusFlag?: React.ReactNode;
  /** Profile-photo URL — fills the avatar circle, initials stay the fallback. */
  avatarSrc?: string | null;
}) {
  return (
    <>
      {/* Row 1 — avatar + name + match badge. With a statusFlag the badge
          drops to the flag's own line (below) so the flag reads immediately
          BEFORE the percentage. */}
      <div className="flex items-start gap-2.5">
        <KanbanAvatar name={name} src={avatarSrc} />
        <p className="mt-1.5 min-w-0 flex-1 truncate text-sm font-medium text-ink">{name}</p>
        {!statusFlag && match ? <MatchBadge metCount={match.metCount} requiredCount={match.requiredCount} /> : null}
      </div>
      {/* Status line — flag first, match badge right after it (user QA: the
          prior-rejection badge must precede the "100%"). */}
      {statusFlag && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {statusFlag}
          {match ? <MatchBadge metCount={match.metCount} requiredCount={match.requiredCount} /> : null}
        </div>
      )}
      {/* Rows 2+ — full-width meta lines (reference-board pattern): every line
          gets the whole card width instead of the avatar-indented column, so
          nothing degrades to single letters when the badge is present. User
          QA: one "Applying for … Position" sentence (2-line clamp) replaced
          the position + place-of-assignment line pair. */}
      <p className="mt-1.5 flex items-start gap-1.5 text-xs text-stone">
        <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pebble" aria-hidden />
        <span className="min-w-0 line-clamp-2">Applying for {position} Position</span>
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-pebble">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">{appliedLabel}</span>
      </p>
      {(action || tags.length > 0) && (
        <div className={cn(KANBAN_DIVIDER, action && "relative flex items-center")}>
          <KanbanTags tags={tags} className={cn(action && "min-w-0 flex-1 pr-8")} />
          {action}
        </div>
      )}
    </>
  );
}

// ── Column ──────────────────────────────────────────────────────────────────

/** Scroll cap on the column body — the board's DEFAULT visual size (4 preview
 *  cards + the old "+ N more" chip measured 714px on both 390px phones and
 *  1440px desktop, lanes being width-fixed). Content beyond the cap scrolls
 *  INSIDE the lane (user direction: "the 10+ more should be scrollable so
 *  make the current kanban default size as the maximum height and the rest
 *  are scrollable") instead of growing the lane. The cap equals the old
 *  default body height, so each lane keeps its previous footprint and the
 *  next card peeks above the fold as the scroll affordance. */
const COLUMN_BODY_MAX_H = 714;

/** Reference-board column header palette: each stage's viz color paints the
 *  pale header pill (14% over the canvas) and the solid count badge. The
 *  badge ink follows the house fill law — white on dark fills in light mode,
 *  the near-black --primary-foreground in dark — EXCEPT Signal Gold, too
 *  bright for white ink in ANY mode, which always carries dark ink. */
const STAGE_HEADER: Record<StageKey, { color: string; inkClass: string }> = {
  "Applied": { color: "var(--viz-1)", inkClass: "text-white dark:text-[var(--primary-foreground)]" },
  "Under Review": { color: "var(--viz-3)", inkClass: "text-[#4a3b00] dark:text-[var(--primary-foreground)]" },
  "Shortlisted": { color: "var(--viz-2)", inkClass: "text-white dark:text-[var(--primary-foreground)]" },
  "Rejected": { color: "var(--bad)", inkClass: "text-white dark:text-[var(--primary-foreground)]" },
};

/**
 * Board column — the reference-board minimal lane riding the ReUI droppable:
 * NO column panel — a pale stage-tinted header pill (uppercase label + solid
 * stage-color count badge) sits on the canvas with the white bordered cards
 * stacked below it. The body is capped at the board's default footprint
 * (COLUMN_BODY_MAX_H) and SCROLLS internally — every card is reachable by
 * wheel/touch/drag auto-scroll; the old "+ N more" / "Show less" expander
 * pair is retired. Empty columns show a quiet dashed inset. Rendered INSIDE
 * the PipelineBoard's ReUI Kanban context so the column is a registered drop
 * target (dropping on a column's empty space moves the card to that stage).
 */
function BoardColumn({
  stage,
  action,
  children,
}: {
  stage: StageKey;
  /** Optional column-scoped control (full-width pill under the header). */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const cards = React.Children.toArray(children);
  const count = cards.length;
  const header = STAGE_HEADER[stage];

  return (
    <ReuiKanbanColumn value={stage} className={KANBAN_LANE}>
      <div className="flex min-h-[280px] flex-1 flex-col md:min-h-0">
        {/* Header — pale stage-tinted pill: the shape-coded StageDot glyph
            (the same dot the toolbar's stage chips and the analytics funnel
            wear — bare color-only dots read as ambiguous, QA 2026-02) leads
            the uppercase label, and the count rides a true capsule badge
            (the .dlg-pill grammar every modal pill wears). */}
        <div
          className="flex items-center gap-2 rounded-lg px-3 py-2"
          style={{ background: `color-mix(in srgb, ${header.color} 14%, var(--background))` }}
        >
          <StageDot stage={stage} className="shrink-0" />
          <h2 className="min-w-0 flex-1 truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-ink">
            {stage}
          </h2>
          <span
            className={cn(
              "num inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-2 text-[11px] font-semibold tabular-nums leading-none",
              header.inkClass
            )}
            style={{ background: header.color }}
            aria-label={`${count} in ${stage}`}
          >
            {count}
          </span>
        </div>
        {/* Column-scoped action (optional) — full-width pill under the header */}
        {action && <div className="pt-2.5">{action}</div>}
        {/* Body — white bordered cards straight on the canvas, capped at the
            board's default footprint and scrollable beyond it (dnd-kit's
            auto-scroll drives this container during drags). */}
        <KanbanColumnContent
          value={stage}
          className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto scroll-thin pt-2.5"
          style={{ maxHeight: COLUMN_BODY_MAX_H }}
        >
          {count === 0 ? (
            <div className="flex min-h-28 flex-1 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-divider">
              <Inbox className="h-5 w-5 text-ash" aria-hidden="true" />
              <span className="text-xs text-pebble">No applications</span>
            </div>
          ) : (
            cards
          )}
        </KanbanColumnContent>
      </div>
    </ReuiKanbanColumn>
  );
}

// ── PipelineBoard — the ONE staff board (ReUI dnd + guarded move seam) ──────

export interface PipelineBoardProps {
  /** Server-truth rows the view already loaded (already scoped to the view:
     the whole queue, one posting's applications, or the registry page). */
  rows: QueueRow[];
  /** Called after the server CONFIRMS a stage change so the view can settle
      its own cache: (applicationId, canonical status). Views map it onto
      their rows ({ status, stage } both refreshed).
      2026-11-25 officers pass: OMIT it (undefined) for read-only boards —
      the drag machinery stays off and cards render without handles (same
      treatment as terminal rows), so a view-only role never meets a confirm
      dialog it cannot lawfully confirm. */
  onStatusChange?: (id: number, status: string) => void;
  /** The view's interactive card (button/div + KanbanCardBody) — click opens
      the dossier/profile exactly as before; the board wraps it in the drag
      machinery. */
  renderCard: (row: QueueRow) => React.ReactNode;
  /** Optional column-scoped control (job-workspace's invitation pill). */
  renderColumnAction?: (stage: StageKey) => React.ReactNode;
}

/** A drag awaiting confirmation. */
type PendingMove = {
  row: QueueRow;
  to: StageKey;
  /** Pre-drag snapshot — every abort path snaps back to this. */
  previousValue: Record<string, QueueRow[]>;
};

/**
 * The ONE pipeline board for every staff surface (review queue §7.8, job
 * workspace §7.10, candidate registry §7.11). Drag-and-drop on the ReUI
 * kanban primitive with the RMIS move law:
 *   1. Cards drag with a live preview; Escape restores the pre-drag board.
 *   2. Same-column drops (pure reordering) snap back — order is not a
 *      server concept in RMIS, so the board never pretends it persisted.
 *   3. Cross-stage drops open ONE confirm dialog with the same disclosures
 *      as the review dossier's decision dialogs (who gets notified, and —
 *      for Rejected — that the decision is final). Confirm PATCHes the
 *      guarded endpoint; failure or 409 snaps the card back and surfaces
 *      the server's reason.
 *   4. Terminal applications (final decisions) render without a drag handle
 *      — the board never offers a move the transition law forbids.
 */
export function PipelineBoard({ rows, onStatusChange, renderCard, renderColumnAction }: PipelineBoardProps) {
  const [columns, setColumns] = React.useState<Record<string, QueueRow[]>>(() => bucketByStage(rows));
  const [pending, setPending] = React.useState<PendingMove | null>(null);
  const [remarks, setRemarks] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  // Freezes — while a drag is in flight or a confirm is open the board does
  // not re-bucket from props (the 15 s silent polls + focus refetch would
  // otherwise yank the card out from under the pointer/dialog).
  const draggingRef = React.useRef(false);
  const pendingRef = React.useRef(false);

  // Re-bucket whenever the view's server truth changes — unless frozen.
  React.useEffect(() => {
    if (!draggingRef.current && !pendingRef.current) {
      setColumns(bucketByStage(rows));
    }
  }, [rows]);

  const getItemValue = React.useCallback((row: QueueRow) => String(row.id), []);

  /** Drag end → the board's move law (see component doc). */
  const handleCommit = React.useCallback(
    (_value: Record<string, QueueRow[]>, meta: KanbanCommitMeta<QueueRow>) => {
      if (meta.kind !== "item") return;
      if (meta.activeContainer === meta.overContainer) {
        // Pure reorder: order is not a server concept — snap back honestly.
        setColumns(meta.previousValue);
        return;
      }
      const row = meta.previousValue[meta.activeContainer]?.find(
        (r) => String(r.id) === String(meta.event.active.id)
      );
      if (!row) {
        setColumns(meta.previousValue);
        return;
      }
      setRemarks("");
      pendingRef.current = true;
      setPending({ row, to: meta.overContainer as StageKey, previousValue: meta.previousValue });
    },
    []
  );

  const closePending = React.useCallback(() => {
    pendingRef.current = false;
    setPending(null);
    setBusy(false);
  }, []);

  const abortPending = React.useCallback(() => {
    if (pending) setColumns(pending.previousValue);
    closePending();
  }, [pending, closePending]);

  const confirmMove = React.useCallback(async () => {
    if (!pending) return;
    // Read-only boards never reach here (dragging is off), so the guard is a
    // defensive no-op rather than reachable UX.
    if (!onStatusChange) return;
    setBusy(true);
    const { row, to } = pending;
    try {
      await apiFetch(`/api/evaluator/applications/${row.id}`, {
        method: "PATCH",
        body: { status: to, reason: remarks.trim() || undefined },
      });
      onStatusChange(row.id, to);
      const label = getStatusMeta(to).label;
      const email = row.applicant.emailAddress;
      // Stage comparisons go through the ONE canonical mapping (stageForStatus)
      // so a legacy spelling stored upstream can never dodge the toast copy —
      // same spelling-neutral style the queue and pipeline board speak.
      if (stageForStatus(to) === "Applied") {
        toast.success("Application moved back to Applied", {
          description: "No notifications are sent for this change.",
        });
      } else {
        toast.success(`Applicant marked as ${label}`, {
          description: email
            ? `A notification email was sent to ${email}.`
            : "No email on record; HR will contact the applicant directly.",
        });
      }
      closePending();
    } catch (e) {
      // Snap the card back to where the drag started; the server's message
      // (transition law, 409 concurrency, …) is already human copy.
      setColumns(pending.previousValue);
      closePending();
      toast.error(errorMessage(e, "Failed to update the application"));
    }
  }, [pending, remarks, onStatusChange, closePending]);

  const email = pending?.row.applicant.emailAddress ?? null;
  const name = pending ? fullName(pending.row.applicant) : "";
  const isRejection = pending != null && stageForStatus(pending.to) === "Rejected";
  const isRevert = pending != null && stageForStatus(pending.to) === "Applied";

  return (
    <>
      <Kanban
        value={columns}
        onValueChange={setColumns}
        getItemValue={getItemValue}
        onValueCommit={handleCommit}
        restoreOnCancel
        onDragStart={() => {
          draggingRef.current = true;
        }}
        onDragEnd={() => {
          draggingRef.current = false;
        }}
        onDragCancel={() => {
          draggingRef.current = false;
        }}
      >
        <KanbanBoard className={KANBAN_BOARD_CLASS}>
          {Object.entries(columns).map(([stage, stageRows]) => (
            <BoardColumn
              key={stage}
              stage={stage as StageKey}
              action={renderColumnAction?.(stage as StageKey)}
            >
              {stageRows.map((row) => {
                // Read-only boards (no onStatusChange) and terminal rows
                // render without drag handles — same visual treatment.
                const draggable = !!onStatusChange && !isTerminalApplicationStatus(row.status);
                return (
                  <KanbanItem
                    key={row.id}
                    value={String(row.id)}
                    disabled={!draggable}
                    className={cn(!draggable && "opacity-100!")}
                  >
                    {draggable ? (
                      <KanbanItemHandle className="text-left">{renderCard(row)}</KanbanItemHandle>
                    ) : (
                      renderCard(row)
                    )}
                  </KanbanItem>
                );
              })}
            </BoardColumn>
          ))}
        </KanbanBoard>
        {/* Drag ghost — the same card the viewer grabbed, lifted. The radius
            follows the card step (rounded-xl), not a step larger. */}
        <KanbanOverlay className="rounded-xl">
          {({ value }) => {
            const row = Object.values(columns)
              .flat()
              .find((r) => String(r.id) === String(value));
            if (!row) return null;
            return (
              <div className="w-[min(320px,85vw)] [&>*]:w-full [&>*]:shadow-e2">
                {renderCard(row)}
              </div>
            );
          }}
        </KanbanOverlay>
      </Kanban>

      {/* Move confirmation — the board's only door to the server. */}
      <Dialog
        open={pending !== null}
        onOpenChange={(v) => {
          if (!v) abortPending();
        }}
      >
        <DialogContent
          className="rounded-3xl border border-border bg-white sm:max-w-lg"
          ariaLabel={pending ? `Move ${name} to ${pending.to}` : "Move application"}
        >
          <DialogHeader>
            <DialogTitle className="text-xl font-medium text-foreground">
              Move {name} to {pending?.to}?
            </DialogTitle>
            <DialogDescription>
              {isRevert
                ? "No notifications are sent when an application returns to Applied."
                : isRejection
                  ? "This decision is final — decisions cannot be undone."
                  : null}
              {!isRevert &&
                (email
                  ? isRejection
                    ? ` A notification email will be sent to ${email}.`
                    : `Confirming will notify the applicant at ${email}.`
                  : " No email on record; HR will contact the applicant directly.")}
            </DialogDescription>
          </DialogHeader>
          {!isRevert && (
            <Textarea
              id="kanban-move-remarks"
              label="Remarks (optional) — included as the reason"
              classNames={{ textarea: "min-h-[100px]" }}
              placeholder={
                isRejection
                  ? "e.g. Does not meet the experience requirement"
                  : "e.g. Strong match on the minimum standards"
              }
              value={remarks}
              maxLength={500}
              onChange={(next) => setRemarks(next)}
            />
          )}
          <DialogFooter>
            <button type="button" className={ghostBtn} onClick={abortPending} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className={isRejection ? cn(ghostBadModifier, ctaBtn) : ctaBtn}
              disabled={busy}
              onClick={() => void confirmMove()}
            >
              {busy ? "Working…" : "Confirm"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
