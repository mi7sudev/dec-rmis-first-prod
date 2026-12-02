"use client";

// ============================================================================
// RMIS — Shared welcome-back auth field kit (sign-in, sign-up).
//
// The new auth UI (2026-11-26, user direction): both auth doors reproduce the
// supplied reference composition — a white rounded-2xl card (the system's own
// edge language, shared with the sign-up/reset family) on the electric-blue
// canvas, with hairline underline fields instead of boxed capsules. The
// UnderlineField lives here so the sign-up form can wear the EXACT same
// anatomy as the sign-in form — the two doors read as one family.
//
// UnderlineField carries the same behavior contract as the official Input:
// shake on error, animated inline message, aria wiring, disabled dimming.
// The accessible name rides aria-label (no visible label — the placeholder
// IS the label, exactly like the reference).
//
// 2026-11-28 — UnderlineTextarea joins the kit: the CONTACT page replicates
// the welcome-back card exactly (user direction), so its message field wears
// the identical hairline anatomy — the same border/ink/error/shake/reserved
// message-line contract, in a multi-line grow shape.
// ============================================================================

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AnimatePresence, animate, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface UnderlineFieldProps {
  id: string;
  label: string;
  type?: string;
  value: string;
  onValueChange: (next: string) => void;
  onBlur?: () => void;
  placeholder: string;
  error?: string;
  disabled?: boolean;
  autoComplete?: string;
  inputMode?: "email" | "text";
  trailing?: ReactNode;
}

export function UnderlineField({
  id,
  label,
  type = "text",
  value,
  onValueChange,
  onBlur,
  placeholder,
  error,
  disabled,
  autoComplete,
  inputMode,
  trailing,
}: UnderlineFieldProps) {
  const [focused, setFocused] = useState(false);
  const reduce = useReducedMotion();
  const lineRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!lineRef.current || reduce || !error) return;
    animate(lineRef.current, { x: [0, -6, 6, -4, 4, -2, 0] }, { duration: 0.45 });
  }, [error, reduce]);

  const errorId = `${id}-error`;

  return (
    <div className="flex flex-col">
      <div
        ref={lineRef}
        className={cn(
          "relative flex h-12 items-center border-b-2 transition-colors duration-200",
          error ? "border-[#c2553f]" : focused ? "border-[#1591dc]" : "border-[#d9e2ef]",
        )}
      >
        <input
          id={id}
          type={type}
          value={value}
          disabled={disabled}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          autoComplete={autoComplete}
          inputMode={inputMode}
          placeholder={placeholder}
          onChange={(e) => onValueChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          className={cn(
            "h-full w-full bg-transparent text-[15px] leading-6 text-[#101828] caret-[#1591dc] outline-none",
            "placeholder:text-[#9fb0c9]",
            "disabled:cursor-not-allowed disabled:opacity-60",
            trailing ? "pr-11" : "pr-3",
          )}
        />
        {trailing}
      </div>
      {/* Reserved message line — validation never shifts the rows below. */}
      <div className="min-h-[20px] pt-1">
        <AnimatePresence initial={false}>
          {error ? (
            <motion.p
              id={errorId}
              role="alert"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: -4, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4, filter: "blur(4px)" }}
              transition={{ duration: 0.2 }}
              className="text-xs text-[#a8432f]"
            >
              {error}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Multi-line twin of UnderlineField — the contact card's message field.
 *  Identical border/ink/error contract, one grow shape. */
export function UnderlineTextarea({
  id,
  label,
  value,
  onValueChange,
  onBlur,
  placeholder,
  error,
  disabled,
  maxLength,
  minRows = 4,
}: {
  id: string;
  label: string;
  value: string;
  onValueChange: (next: string) => void;
  onBlur?: () => void;
  placeholder: string;
  error?: string;
  disabled?: boolean;
  maxLength?: number;
  minRows?: number;
}) {
  const [focused, setFocused] = useState(false);
  const reduce = useReducedMotion();
  const lineRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!lineRef.current || reduce || !error) return;
    animate(lineRef.current, { x: [0, -6, 6, -4, 4, -2, 0] }, { duration: 0.45 });
  }, [error, reduce]);

  const errorId = `${id}-error`;

  return (
    <div className="flex flex-col">
      <div
        ref={lineRef}
        className={cn(
          "relative flex items-start border-b-2 transition-colors duration-200",
          error ? "border-[#c2553f]" : focused ? "border-[#1591dc]" : "border-[#d9e2ef]",
        )}
      >
        <textarea
          id={id}
          value={value}
          disabled={disabled}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          placeholder={placeholder}
          maxLength={maxLength}
          rows={minRows}
          onChange={(e) => onValueChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          className={cn(
            "w-full resize-none bg-transparent py-3 text-[15px] leading-6 text-[#101828] caret-[#1591dc] outline-none",
            "placeholder:text-[#9fb0c9]",
            "disabled:cursor-not-allowed disabled:opacity-60",
          )}
        />
      </div>
      {/* Reserved message line — validation never shifts the rows below. */}
      <div className="min-h-[20px] pt-1">
        <AnimatePresence initial={false}>
          {error ? (
            <motion.p
              id={errorId}
              role="alert"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: -4, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4, filter: "blur(4px)" }}
              transition={{ duration: 0.2 }}
              className="text-xs text-[#a8432f]"
            >
              {error}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Reveal toggle — the password eye button shared by every password field
    (identical anatomy to the sign-in field's trailing control). */
export function RevealButton({
  revealed,
  onToggle,
  labelReveal,
  labelHide,
  disabled,
}: {
  revealed: boolean;
  onToggle: () => void;
  labelReveal: string;
  labelHide: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      aria-label={revealed ? labelHide : labelReveal}
      aria-pressed={revealed}
      className="absolute right-0 grid h-11 w-11 place-items-center text-[#9fb0c9] outline-none transition-colors hover:text-[#101828] focus-visible:text-[#101828] focus-visible:ring-2 focus-visible:ring-[#1591dc]/40"
    >
      {/* Eye glyphs — inline so the kit stays dependency-free. */}
      {revealed ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-[18px] w-[18px]">
          <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
          <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
          <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
          <line x1="2" x2="22" y1="2" y2="22" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-[18px] w-[18px]">
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      )}
    </button>
  );
}
