"use client";

// ============================================================================
// RMIS — Animated Context Menu (beui motion/context-menu).
//
// Composable right-click menu primitives with a pointer-origin clip morph, a
// gliding active row, checkbox and radio choices, keyboard navigation,
// typeahead, and long-press support — vendored per the official beui registry
// docs (used exactly per its API reference, not re-imagined):
//   ContextMenu → ContextMenuTrigger → ContextMenuContent → items.
//
// Interaction contract (beui docs):
//   · opens on right-click OR a long press on touch screens (move >10px
//     cancels) OR Shift+F10 / the Keyboard ContextMenu key;
//   · the panel grows out of the exact invocation point through a clip morph
//     (keyboard + reduced-motion opens fade/scale instead — no morph);
//   · the highlight GLIDES between rows (a shared layout id);
//   · ArrowUp/Down wrap, Home/End jump, printable keys typeahead, Escape
//     closes and returns focus to the trigger, Tab closes, Enter/Space select
//     (native button activation);
//   · roles: menu / menuitem / menuitemcheckbox / menuitemradio with
//     aria-checked; the trigger carries aria-haspopup + aria-expanded.
//
// Positioning: fixed, portal to body, clamped to the viewport (8px margin),
// measured after mount and corrected before the morph is visible.
// ============================================================================

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check } from "lucide-react";
import { SPRING_MOUSE, SPRING_SWAP } from "@/lib/ease";
import { cn } from "@/lib/utils";

// ── Root context ────────────────────────────────────────────────────────────

type Coords = { x: number; y: number; keyboard: boolean };

type RootCtxValue = {
  open: boolean;
  coords: Coords;
  keyboard: boolean;
  openAt: (x: number, y: number, keyboard: boolean) => void;
  close: (refocus?: boolean) => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  /** Unique per menu instance — the gliding highlight's layoutId namespace. */
  groupId: string;
  /** Roving active row (hover + keyboard share one highlight). */
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  /** Typeahead registry: id → textValue (enabled items only). */
  itemsRef: React.RefObject<Map<string, { textValue: string; disabled: boolean }>>;
  /** Focus a registered item's element (keyboard navigation). */
  focusItem: (id: string) => void;
  registerItem: (id: string, textValue: string, disabled: boolean) => void;
  unregisterItem: (id: string) => void;
};

const RootCtx = createContext<RootCtxValue | null>(null);

function useRoot(component: string): RootCtxValue {
  const ctx = useContext(RootCtx);
  if (!ctx) throw new Error(`<${component}> must be used inside <ContextMenu>`);
  return ctx;
}

export function ContextMenu({
  children,
  open,
  defaultOpen = false,
  onOpenChange,
}: {
  children: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  labels?: Partial<{ label: string }>;
  className?: string;
}) {
  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? (open as boolean) : uncontrolled;

  const [coords, setCoords] = useState<Coords>({ x: 0, y: 0, keyboard: false });
  const triggerRef = useRef<HTMLElement | null>(null);
  const groupId = useId();
  const [activeId, setActiveId] = useState<string | null>(null);
  const itemsRef = useRef<Map<string, { textValue: string; disabled: boolean }>>(new Map());

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolled(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange]
  );

  const openAt = useCallback(
    (x: number, y: number, keyboard: boolean) => {
      setCoords({ x, y, keyboard });
      setActiveId(null);
      setOpen(true);
    },
    [setOpen]
  );

  const close = useCallback(
    (refocus = false) => {
      setOpen(false);
      setActiveId(null);
      if (refocus) requestAnimationFrame(() => triggerRef.current?.focus?.());
    },
    [setOpen]
  );

  const registerItem = useCallback((id: string, textValue: string, disabled: boolean) => {
    itemsRef.current.set(id, { textValue, disabled });
  }, []);
  const unregisterItem = useCallback((id: string) => {
    itemsRef.current.delete(id);
  }, []);
  const focusItem = useCallback((id: string) => {
    const el = document.getElementById(id) as HTMLElement | null;
    el?.focus();
  }, []);

  const value = useMemo<RootCtxValue>(
    () => ({
      open: isOpen,
      coords,
      keyboard: coords.keyboard,
      openAt,
      close,
      triggerRef,
      groupId,
      activeId,
      setActiveId,
      itemsRef,
      focusItem,
      registerItem,
      unregisterItem,
    }),
    [isOpen, coords, openAt, close, groupId, activeId, focusItem, registerItem, unregisterItem]
  );

  return <RootCtx.Provider value={value}>{children}</RootCtx.Provider>;
}

// ── Trigger ─────────────────────────────────────────────────────────────────

const LONG_PRESS_MS = 500;
const LONG_PRESS_DRIFT = 10;

export function ContextMenuTrigger({
  children,
  disabled = false,
  className,
}: {
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const root = useRoot("ContextMenuTrigger");

  // Long-press state (touch) — refs so the gesture never re-renders.
  const pressTimer = useRef<number | null>(null);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const pressed = useRef<HTMLElement | null>(null);

  const clearPress = useCallback(() => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
    pressStart.current = null;
    pressed.current = null;
  }, []);

  useEffect(() => clearPress, [clearPress]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled || e.pointerType !== "touch") return;
    pressed.current = e.currentTarget as HTMLElement;
    pressStart.current = { x: e.clientX, y: e.clientY };
    pressTimer.current = window.setTimeout(() => {
      const at = pressStart.current;
      if (at) root.openAt(at.x, at.y, false);
      pressTimer.current = null;
    }, LONG_PRESS_MS);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (pressTimer.current === null || !pressStart.current) return;
    const dx = Math.abs(e.clientX - pressStart.current.x);
    const dy = Math.abs(e.clientY - pressStart.current.y);
    if (dx > LONG_PRESS_DRIFT || dy > LONG_PRESS_DRIFT) clearPress(); // finger wandered — scroll intent
  };

  const onPointerUp = () => clearPress();
  const onPointerCancel = () => clearPress();

  return (
    <span
      className={cn("contents", className)}
      onContextMenu={(e) => {
        if (disabled) return;
        e.preventDefault();
        root.openAt(e.clientX, e.clientY, false);
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      // Keyboard door: Shift+F10 or the Keyboard ContextMenu key — opens at
      // the trigger's center (beui docs: opens from the keyboard without the
      // clip morph).
      onKeyDown={(e) => {
        if (disabled) return;
        if ((e.shiftKey && e.key === "F10") || e.key === "ContextMenu") {
          e.preventDefault();
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          root.openAt(rect.left + rect.width / 2, rect.top + rect.height / 2, true);
        }
      }}
    >
      {children}
    </span>
  );
}

// ── Content ─────────────────────────────────────────────────────────────────

const VIEWPORT_MARGIN = 8;
const EST_W = 260; // pre-measure clamp estimate (menus are w-56..w-64 here)
const EST_H = 200;

export function ContextMenuContent({
  children,
  className,
  ariaLabel,
}: {
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  const root = useRoot("ContextMenuContent");
  const reduce = useReducedMotion() ?? false;
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const typeahead = useRef({ buffer: "", at: 0 });

  useEffect(() => setMounted(true), []);

  // Measure + clamp whenever the panel mounts (open) — runs BEFORE paint, so
  // the corrected position and morph origin are set before the first frame.
  useLayoutEffect(() => {
    if (!root.open) {
      setPos(null);
      setOrigin(null);
      return;
    }
    const el = panelRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = el?.offsetWidth || EST_W;
    const h = el?.offsetHeight || EST_H;
    const left = Math.min(Math.max(VIEWPORT_MARGIN, root.coords.x), Math.max(VIEWPORT_MARGIN, vw - w - VIEWPORT_MARGIN));
    const top = Math.min(Math.max(VIEWPORT_MARGIN, root.coords.y), Math.max(VIEWPORT_MARGIN, vh - h - VIEWPORT_MARGIN));
    setPos({ left, top });
    setOrigin({ x: Math.max(0, Math.min(root.coords.x - left, w)), y: Math.max(0, Math.min(root.coords.y - top, h)) });
  }, [root.open, root.coords]);

  // Keyboard navigation + typeahead (beui contract).
  const handleKeyDown = (e: React.KeyboardEvent) => {
    const items = [...root.itemsRef.current.entries()]
      .map(([id, meta]) => ({ id, ...meta }))
      .filter((i) => document.getElementById(i.id) !== null);
    const enabled = items.filter((i) => !i.disabled);
    if (enabled.length === 0) return;
    const currentIndex = enabled.findIndex((i) => i.id === root.activeId);

    const move = (delta: number) => {
      const next = enabled[(currentIndex + delta + enabled.length) % enabled.length];
      root.setActiveId(next.id);
      root.focusItem(next.id);
      e.preventDefault();
    };

    switch (e.key) {
      case "ArrowDown":
        return move(currentIndex >= enabled.length - 1 ? -currentIndex : 1);
      case "ArrowUp":
        return move(currentIndex <= 0 ? enabled.length - 1 : -1);
      case "Home":
        root.setActiveId(enabled[0].id);
        root.focusItem(enabled[0].id);
        return e.preventDefault();
      case "End":
        root.setActiveId(enabled[enabled.length - 1].id);
        root.focusItem(enabled[enabled.length - 1].id);
        return e.preventDefault();
      case "Escape":
        e.preventDefault();
        return root.close(true);
      case "Tab":
        e.preventDefault();
        return root.close(true);
      default: {
        // Typeahead — printable characters jump to a matching item.
        if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const now = Date.now();
          const fresh = now - typeahead.current.at > 500;
          typeahead.current.buffer = fresh ? e.key : typeahead.current.buffer + e.key;
          typeahead.current.at = now;
          const needle = typeahead.current.buffer.toLowerCase();
          const match =
            enabled.find((i) => i.textValue.toLowerCase().startsWith(needle)) ??
            enabled.find((i) => i.textValue.toLowerCase().includes(needle));
          if (match) {
            root.setActiveId(match.id);
            root.focusItem(match.id);
          }
          e.preventDefault();
        }
      }
    }
  };

  // Outside-press closes (capture — clicks anywhere outside the panel).
  useEffect(() => {
    if (!root.open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (!panelRef.current?.contains(target)) root.close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [root.open, root.close]);

  // Keyboard open focuses the first enabled item (no focus steal on pointer open).
  useEffect(() => {
    if (!root.open || !root.keyboard) return;
    const t = window.setTimeout(() => {
      const first = [...root.itemsRef.current.entries()].find(([, m]) => !m.disabled);
      if (first) {
        root.setActiveId(first[0]);
        root.focusItem(first[0]);
      }
    }, 30);
    return () => window.clearTimeout(t);
  }, [root.open, root.keyboard, root.focusItem, root.setActiveId]);

  if (!mounted) return null;

  const morphless = root.keyboard || reduce;

  return createPortal(
    <AnimatePresence>
      {root.open && (
        <motion.div
          ref={panelRef}
          id={`${root.groupId}-panel`}
          role="menu"
          aria-label={ariaLabel}
          aria-activedescendant={root.activeId ?? undefined}
          className={cn(
            "z-[80] min-w-[11rem] overflow-hidden rounded-xl border border-border bg-popover p-1.5 shadow-[0_18px_40px_-18px_rgba(14,28,38,0.45)]",
            className
          )}
          style={{
            position: "fixed",
            left: pos?.left ?? root.coords.x,
            top: pos?.top ?? root.coords.y,
          }}
          initial={
            morphless
              ? { opacity: 0, scale: 0.96, y: -4 }
              : {
                  clipPath: `circle(0px at ${origin?.x ?? 8}px ${origin?.y ?? 8}px)`,
                }
          }
          animate={
            morphless
              ? { opacity: 1, scale: 1, y: 0 }
              : { clipPath: `circle(${180}% at ${origin?.x ?? 8}px ${origin?.y ?? 8}px)` }
          }
          exit={
            morphless
              ? { opacity: 0, transition: { duration: 0.12 } }
              : {
                  clipPath: `circle(0px at ${origin?.x ?? 8}px ${origin?.y ?? 8}px)`,
                  transition: { duration: 0.18, ease: "easeIn" },
                }
          }
          transition={morphless ? { duration: 0.14 } : { duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
          onKeyDown={handleKeyDown}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

// ── Item internals (shared chrome + gliding highlight) ──────────────────────

const ItemCtx = createContext<{ id: string } | null>(null);

function useItemRole(role: string) {
  const root = useRoot("ContextMenuItem");
  const item = useContext(ItemCtx);
  if (!item) throw new Error(`<${role}> must be used inside <ContextMenuContent>`);
  return { root, item };
}

type ItemChromeProps = {
  id: string;
  disabled?: boolean;
  tone?: "default" | "destructive";
  inset?: boolean;
  className?: string;
  children: ReactNode;
  textValue: string;
  onSelect?: () => void;
  closeOnSelect: boolean;
  indicator?: ReactNode;
  ariaChecked?: boolean;
  role: string;
};

function ItemChrome({
  id,
  disabled = false,
  tone = "default",
  inset = false,
  className,
  children,
  textValue,
  onSelect,
  closeOnSelect,
  indicator,
  ariaChecked,
  role,
}: ItemChromeProps) {
  const root = useRoot("ContextMenuItem");
  const isActive = root.activeId === id && !disabled;

  // Register for keyboard navigation + typeahead (id is stable per mount).
  useEffect(() => {
    root.registerItem(id, textValue, disabled);
    return () => root.unregisterItem(id);
  }, [root, id, textValue, disabled]);

  const select = () => {
    if (disabled) return;
    onSelect?.();
    if (closeOnSelect) root.close();
  };

  return (
    <motion.button
      type="button"
      id={id}
      role={role}
      aria-checked={ariaChecked}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      data-active={isActive || undefined}
      onPointerMove={() => root.setActiveId(id)}
      onPointerLeave={() => {
        if (root.activeId === id) root.setActiveId(null);
      }}
      onFocus={() => root.setActiveId(id)}
      onClick={select}
      className={cn(
        "relative flex w-full cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium outline-none transition-colors",
        inset && "pl-8",
        tone === "destructive"
          ? "text-[var(--bad)] data-active:bg-[var(--bad-bg)]"
          : "text-ink",
        disabled && "pointer-events-none opacity-45",
        className
      )}
    >
      {/* The gliding highlight — one shared layout id moves the active well
          between rows as the pointer/keyboard moves (beui signature motion). */}
      {isActive && (
        <motion.span
          layoutId={`ctx-active-${root.groupId}`}
          className={cn(
            "absolute inset-0 rounded-lg",
            tone === "destructive" ? "bg-[var(--bad-bg)]" : "bg-cloud"
          )}
          transition={SPRING_MOUSE}
        />
      )}
      <span className="relative z-[1] flex min-w-0 flex-1 items-center gap-2.5">
        {indicator}
        {children}
      </span>
    </motion.button>
  );
}

// ── Item ────────────────────────────────────────────────────────────────────

export function ContextMenuItem({
  onSelect,
  disabled,
  closeOnSelect = true,
  tone = "default",
  inset = false,
  className,
  textValue,
  children,
}: {
  onSelect?: () => void;
  disabled?: boolean;
  closeOnSelect?: boolean;
  tone?: "default" | "destructive";
  inset?: boolean;
  className?: string;
  textValue?: string;
  children: ReactNode;
}) {
  const id = useId();
  const label = typeof children === "string" ? children : (textValue ?? "");
  return (
    <ItemCtx.Provider value={{ id }}>
      <ItemChrome
        id={id}
        role="menuitem"
        textValue={textValue ?? label}
        onSelect={onSelect}
        disabled={disabled}
        closeOnSelect={closeOnSelect}
        tone={tone}
        inset={inset}
        className={className}
      >
        {children}
      </ItemChrome>
    </ItemCtx.Provider>
  );
}

// ── Checkbox / Radio items ──────────────────────────────────────────────────

export function ContextMenuCheckboxItem({
  checked,
  onCheckedChange,
  tone = "default",
  inset = false,
  disabled,
  closeOnSelect = true,
  textValue,
  className,
  children,
}: {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  tone?: "default" | "destructive";
  inset?: boolean;
  disabled?: boolean;
  closeOnSelect?: boolean;
  textValue?: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const label = typeof children === "string" ? children : (textValue ?? "");
  return (
    <ItemCtx.Provider value={{ id }}>
      <ItemChrome
        id={id}
        role="menuitemcheckbox"
        ariaChecked={checked}
        textValue={textValue ?? label}
        disabled={disabled}
        closeOnSelect={closeOnSelect}
        tone={tone}
        inset={inset}
        className={className}
        onSelect={() => onCheckedChange?.(!checked)}
        indicator={
          <span
            aria-hidden="true"
            className={cn(
              "grid size-4 shrink-0 place-items-center rounded-[5px] border transition-colors",
              checked ? "border-[var(--brand-500)] bg-[var(--brand-500)] text-white" : "border-border bg-white"
            )}
          >
            {checked && <Check className="h-3 w-3" />}
          </span>
        }
      >
        {children}
      </ItemChrome>
    </ItemCtx.Provider>
  );
}

const RadioGroupCtx = createContext<{ value: string; onValueChange: (v: string) => void } | null>(null);

export function ContextMenuRadioGroup({
  value,
  onValueChange,
  className,
  children,
}: {
  value: string;
  onValueChange?: ((value: string) => void) | undefined;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="group" className={className}>
      <RadioGroupCtx.Provider value={{ value, onValueChange: onValueChange ?? (() => {}) }}>
        {children}
      </RadioGroupCtx.Provider>
    </div>
  );
}

export function ContextMenuRadioItem({
  value,
  tone = "default",
  inset = false,
  disabled,
  closeOnSelect = true,
  textValue,
  className,
  children,
}: {
  value: string;
  tone?: "default" | "destructive";
  inset?: boolean;
  disabled?: boolean;
  closeOnSelect?: boolean;
  textValue?: string;
  className?: string;
  children: ReactNode;
}) {
  const group = useContext(RadioGroupCtx);
  const id = useId();
  const label = typeof children === "string" ? children : (textValue ?? "");
  if (!group) throw new Error("<ContextMenuRadioItem> must be used inside <ContextMenuRadioGroup>");
  const checked = group.value === value;
  return (
    <ItemCtx.Provider value={{ id }}>
      <ItemChrome
        id={id}
        role="menuitemradio"
        ariaChecked={checked}
        textValue={textValue ?? label}
        disabled={disabled}
        closeOnSelect={closeOnSelect}
        tone={tone}
        inset={inset}
        className={className}
        onSelect={() => group.onValueChange(value)}
        indicator={
          <span
            aria-hidden="true"
            className={cn(
              "grid size-4 shrink-0 place-items-center rounded-full border transition-colors",
              checked ? "border-[var(--brand-500)]" : "border-border bg-white"
            )}
          >
            {checked && <span className="size-2 rounded-full bg-[var(--brand-500)]" />}
          </span>
        }
      >
        {children}
      </ItemChrome>
    </ItemCtx.Provider>
  );
}

// ── Label / Separator / Shortcut ────────────────────────────────────────────

export function ContextMenuLabel({
  inset = false,
  className,
  children,
}: {
  inset?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="presentation"
      className={cn(
        "px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-stone",
        inset && "pl-8",
        className
      )}
    >
      {children}
    </div>
  );
}

export function ContextMenuSeparator({ className }: { className?: string }) {
  return <div role="separator" className={cn("my-1 h-px bg-hairline", className)} />;
}

export function ContextMenuShortcut({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className={cn("num ml-auto shrink-0 text-[11px] font-normal text-pebble", className)}
    >
      {children}
    </span>
  );
}

// SPRING_SWAP is re-exported for callers that animate their own status
// confirmations (the beui demo pattern) — one easing source.
export { SPRING_SWAP };
