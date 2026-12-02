"use client";

// ============================================================================
// RMIS glue — Competency Requirements rich text editor (Task 25; the UI term
// was corrected from "Key Competency", the data field stays keyCompetency).
// NOT a vendored block: the registry has no rich-text field and the unused
// @mdxeditor/editor dep is MDX-markdown shaped, not form-field shaped. This
// is RMIS glue that mirrors the official Input/Textarea field anatomy:
//   • identical label classes (px-1 text-sm font-medium text-foreground)
//   • identical border/focus tokens (border-border, ring-foreground/40 +
//     ring-ring/40 focus) and the white field box (bg-white) the job form
//     paints onto every control
//   • identical value contract: onChange receives the STRING (the field's
//     HTML), not the event
// The toolbar covers the posting's needs — font size, bold, italic,
// underline, strikethrough, bullet/numbered lists, clear formatting — backed
// by document.execCommand (deprecated but the only cross-browser
// contentEditable command surface; every lightweight RTE in production uses
// it). Task 36 (user): the FONT SIZE control joins the toolbar — a compact
// select (12–32px) that applies through the classic marker trick
// (execCommand fontSize "7" → swap <font size="7"> for a span carrying the
// chosen px) because execCommand only accepts the legacy 1–7 scale. The
// span output is the ONE inline style the server sanitizer whitelists (a
// lone font-size: Npx — see lib/sanitize.ts), so sizes survive the write
// path and render on the posting pages. The select restores the last
// in-pane selection before applying (picking from a native dropdown blurs
// the editor), ALWAYS reads out a number — the pane's base 16 before any
// selection, the caret's computed px once it moves (raw px for pasted
// out-of-scale sizes) — never the old "Size" title placeholder (user
// follow-up), and re-normalizes at emit time so marker fonts the browser
// inserts for typed text never leak into the stored HTML.
// The editor pane is a page-tall scrollable surface because Competency
// Requirements content runs long. Output is HTML; the jobs API sanitizes it
// server-side (spec §12.4) before it ever reaches the Position master or
// the public page.
// Selection state: toolbar buttons use onMouseDown preventDefault so the
// caret/selection survives the click, and queryCommandState drives the
// active-button tint via the document selectionchange event.
// ============================================================================

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Bold, Eraser, Italic, List, ListOrdered, Strikethrough, Underline,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** One toolbar command. */
type RichCommand = "bold" | "italic" | "underline" | "strikeThrough" | "insertUnorderedList" | "insertOrderedList";

const COMMANDS: { cmd: RichCommand; icon: LucideIcon; label: string }[] = [
  { cmd: "bold", icon: Bold, label: "Bold (Ctrl+B)" },
  { cmd: "italic", icon: Italic, label: "Italic (Ctrl+I)" },
  { cmd: "underline", icon: Underline, label: "Underline (Ctrl+U)" },
  { cmd: "strikeThrough", icon: Strikethrough, label: "Strikethrough" },
  { cmd: "insertUnorderedList", icon: List, label: "Bullet list" },
  { cmd: "insertOrderedList", icon: ListOrdered, label: "Numbered list" },
];

// Task 36 (user) — the sanctioned font-size scale for posting rich text.
// These exact px values are what the server sanitizer whitelists. A caret
// parked in an out-of-scale size (pasted content) still reads out its raw
// px as a display-only value — only the scale options are pickable.
const FONT_SIZES = [12, 14, 16, 18, 20, 24, 32] as const;
/** The pane's base size (text-base) — the select's default read-out and
    the chosenSize fallback for typed text after a collapsed-caret apply. */
const BASE_PANE_PX = 16;
const FONT_SIZE_MARKER = "7"; // execCommand fontSize's largest legacy step — our unique swap marker

/** True when the editor holds no user-visible content — covers "", "<br>",
    "<div><br></div>" and the whitespace-only states browsers produce when the
    last formatting is cleared, so the form submits null instead of debris. */
export function richEditorIsEmpty(html: string): boolean {
  const doc = new DOMParser().parseFromString(
    /<[a-z][\s\S]*>/i.test(html) ? html : `<body>${html}</body>`,
    "text/html",
  );
  return (doc.body.textContent ?? "").trim() === "" && !doc.body.querySelector("img,li");
}

export interface RichEditorProps {
  id?: string;
  label?: string;
  /** Controlled HTML value. */
  value: string;
  /** Receives the field's HTML on every input ("" when emptied). */
  onChange: (html: string) => void;
  disabled?: boolean;
  /** Field-box classes (the job form passes bg-white like every control). */
  classNames?: { root?: string; label?: string; field?: string; pane?: string };
  placeholder?: string;
}

export function RichEditor({
  id: idProp,
  label,
  value,
  onChange,
  disabled = false,
  classNames,
  placeholder,
}: RichEditorProps) {
  const reactId = useId();
  const id = idProp ?? reactId;
  const paneRef = useRef<HTMLDivElement>(null);
  /** The last HTML this instance emitted — external value round-trips only
      when they genuinely differ (prefill/reset), never on our own echoes. */
  const emittedRef = useRef<string>("");
  // Task 36 — font-size machinery. lastRangeRef remembers the last selection
  // inside the pane so the size select (which surrenders focus to the native
  // dropdown) can restore it before applying; chosenSizeRef carries the last
  // picked px into emit-time normalization (covers the typed-text path where
  // the browser inserts marker fonts after a collapsed-caret apply).
  const lastRangeRef = useRef<Range | null>(null);
  const chosenSizeRef = useRef<number>(BASE_PANE_PX);
  // (Task 36 follow-up, user) the select defaults to the pane's base 16 —
  // always a NUMBER, never the old "Size" title placeholder.
  const [sizeValue, setSizeValue] = useState(String(BASE_PANE_PX));
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState<Record<string, boolean>>({});

  // External value → pane (prefill when the dialog opens / job switches).
  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    if ((value ?? "") !== emittedRef.current) {
      pane.innerHTML = value ?? "";
      emittedRef.current = value ?? "";
    }
  }, [value]);

  // Toolbar active states follow the caret — plus (Task 36) the font-size
  // read-out snaps to the caret's computed size, and the live range is
  // remembered for the size select's restore-before-apply.
  useEffect(() => {
    if (disabled) return;
    const readState = () => {
      const sel = document.getSelection();
      if (!sel || sel.rangeCount === 0 || !paneRef.current) return;
      if (!paneRef.current.contains(sel.anchorNode)) return;
      lastRangeRef.current = sel.getRangeAt(0).cloneRange();
      const next: Record<string, boolean> = {};
      for (const { cmd } of COMMANDS) {
        try {
          next[cmd] = document.queryCommandState(cmd);
        } catch {
          next[cmd] = false;
        }
      }
      setActive(next);
      let node: Node | null = sel.anchorNode;
      if (node && node.nodeType === Node.TEXT_NODE) node = node.parentElement;
      const el = node as HTMLElement | null;
      if (el) {
        const px = parseFloat(window.getComputedStyle(el).fontSize);
        // Always a number: in-scale sizes read out as themselves; out-of-scale
        // pasted sizes read out their raw px (display-only option below).
        if (Number.isFinite(px)) setSizeValue(String(px));
      }
    };
    document.addEventListener("selectionchange", readState);
    return () => document.removeEventListener("selectionchange", readState);
  }, [disabled]);

  /** Task 36 — swap the execCommand fontSize marker (<font size="7">) for a
      span carrying the chosen px. Runs right after a command apply and again
      at emit time, so marker fonts the browser inserts for typed text never
      leak into the stored HTML. */
  const normalizeFontMarkers = (pane: HTMLElement) => {
    const px = chosenSizeRef.current;
    pane.querySelectorAll(`font[size="${FONT_SIZE_MARKER}"]`).forEach((f) => {
      const span = document.createElement("span");
      span.style.fontSize = `${px}px`;
      while (f.firstChild) span.appendChild(f.firstChild);
      f.replaceWith(span);
    });
  };

  const emit = useCallback(() => {
    const pane = paneRef.current;
    if (!pane) return;
    normalizeFontMarkers(pane);
    const html = richEditorIsEmpty(pane.innerHTML) ? "" : pane.innerHTML;
    emittedRef.current = html;
    onChange(html);
  }, [onChange]);

  const run = (cmd: RichCommand) => {
    if (disabled) return;
    paneRef.current?.focus();
    document.execCommand(cmd, false);
    emit();
  };

  /** Task 36 — apply a font size to the current selection (or to text typed
      next when the caret is collapsed, browser-permitting). The native
      dropdown blurs the editor, so the last in-pane range is restored before
      the command runs; the legacy font markers are swapped for px spans and
      the field re-emits through the normal channel. */
  const applyFontSize = (value: string) => {
    const pane = paneRef.current;
    const px = Number(value);
    if (disabled || !pane || !Number.isFinite(px) || px <= 0) return;
    chosenSizeRef.current = px;
    setSizeValue(String(px));
    pane.focus();
    const sel = document.getSelection();
    if (sel && (sel.rangeCount === 0 || !pane.contains(sel.anchorNode))) {
      const saved = lastRangeRef.current;
      if (saved) {
        sel.removeAllRanges();
        sel.addRange(saved);
      }
    }
    document.execCommand("fontSize", false, FONT_SIZE_MARKER);
    normalizeFontMarkers(pane);
    emit();
  };

  return (
    <div className={cn("flex flex-col gap-1.5", classNames?.root)}>
      {label ? (
        <label htmlFor={id} className={cn("px-1 text-sm font-medium text-foreground", classNames?.label)}>
          {label}
        </label>
      ) : null}

      <div
        data-state={focused ? "focused" : "idle"}
        className={cn(
          "overflow-hidden rounded-2xl border transition-colors duration-200",
          "border-border",
          focused && "border-foreground/40 ring-2 ring-ring/40",
          disabled && "opacity-60",
          classNames?.field,
        )}
      >
        {/* Toolbar — the font-size select leads (Task 36); it CANNOT
            preventDefault the mousedown (a native dropdown needs the default
            behavior to open), so applyFontSize restores the remembered range
            instead. The format buttons keep the selection via mousedown
            preventDefault; the divider separates inline marks from lists. */}
        <div
          role="toolbar"
          aria-label="Formatting"
          className="flex flex-wrap items-center gap-0.5 border-b border-border bg-fog/60 px-2 py-1.5"
        >
          <select
            aria-label="Font size"
            title="Font size"
            value={sizeValue}
            disabled={disabled}
            onChange={(e) => applyFontSize(e.target.value)}
            className={cn(
              "h-8 rounded-md border border-border bg-snow px-1.5 text-xs text-ink outline-none transition-colors",
              "hover:border-foreground/30",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            {/* Out-of-scale caret read-out (pasted sizes) rides a hidden
                display-only option; the pickable list stays the 7 px steps. */}
            {(FONT_SIZES as readonly number[]).includes(Number(sizeValue)) ? null : (
              <option value={sizeValue} disabled hidden>{sizeValue}</option>
            )}
            {FONT_SIZES.map((px) => (
              <option key={px} value={String(px)}>{px}</option>
            ))}
          </select>
          <span aria-hidden className="mx-1 h-4 w-px bg-divider" />
          {COMMANDS.map(({ cmd, icon: Icon, label: tip }, i) => (
            <span key={cmd} className="flex items-center">
              {i === 4 && <span aria-hidden className="mx-1 h-4 w-px bg-divider" />}
              <button
                type="button"
                title={tip}
                aria-label={tip}
                aria-pressed={!!active[cmd]}
                disabled={disabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => run(cmd)}
                className={cn(
                  "grid h-8 w-8 place-items-center rounded-md text-stone transition-colors",
                  "hover:bg-white hover:text-ink",
                  active[cmd] && "bg-white text-ink shadow-xs",
                  disabled && "cursor-not-allowed",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </button>
            </span>
          ))}
          <span aria-hidden className="mx-1 h-4 w-px bg-divider" />
          <button
            type="button"
            title="Clear formatting"
            aria-label="Clear formatting"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (disabled) return;
              paneRef.current?.focus();
              document.execCommand("removeFormat");
              emit();
            }}
            className={cn(
              "grid h-8 w-8 place-items-center rounded-md text-stone transition-colors",
              "hover:bg-white hover:text-ink",
              disabled && "cursor-not-allowed",
            )}
          >
            <Eraser className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* The pane — a page-tall scrollable writing surface. contentEditable
            is intentionally UNCONTROLLED: React-controlled contentEditable
            fights the caret. External values sync through the effect above. */}
        <div
          ref={paneRef}
          id={id}
          contentEditable={!disabled}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={label ?? "Rich text"}
          data-placeholder={placeholder}
          onInput={emit}
          onBlur={() => {
            setFocused(false);
            emit();
          }}
          onFocus={() => setFocused(true)}
          className={cn(
            "rich-editor-pane block w-full overflow-y-auto bg-white px-3.5 py-2.5 text-base leading-6 text-foreground outline-none scroll-thin",
            "min-h-[360px] max-h-[65vh]",
            disabled && "cursor-not-allowed",
            classNames?.pane,
          )}
        />
      </div>
    </div>
  );
}
