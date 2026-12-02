"use client";

// ============================================================================
// RMIS — Shared toolbar primitives (enterprise-minimal).
// ONE anatomy for every board/filter row in the system (public job board,
// applicant board, review queue, users, jobs, contact requests, audit):
//
//   <Toolbar ariaLabel="Job board filters">     — the flex-wrap row itself
//     <ToolbarSearch … />                       — 40px lens w/ inline clear
//     <ToolbarChip …>Clear filters</ToolbarChip>— quiet reset chip
//   </Toolbar>
//
// Geometry contract: every control in a toolbar is the 40px step at the
// shared 8px control radius (rounded-md), hairline border, neutral ink;
// capsules stay reserved for status pills. AX contract: ToolbarSearch
// exposes data-toolbar-search, Toolbar exposes data-toolbar, and every
// control carries an accessible name (aria-label or the visible label).
// Pure presentation — no fetching, no business logic.
// ============================================================================

import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** The shared filter-row container. Renders a div (rows compose selects,
 *  chips and pills freely); pass ariaLabel ONLY when the row is a genuine
 *  control toolbar (role="toolbar" is a widget role — never fake it on a
 *  passive wrapper). */
export function Toolbar({
  children,
  className,
  ariaLabel,
  ...rest
}: React.ComponentProps<"div"> & { ariaLabel?: string }) {
  return (
    <div
      role={ariaLabel ? "toolbar" : undefined}
      aria-label={ariaLabel}
      data-toolbar=""
      className={cn("flex flex-wrap items-center gap-2", className)}
      {...rest}
    >
      {children}
    </div>
  );
}

/** The ONE scoped search lens: 40px input, leading search glyph, inline
 *  clear button when a query is active. Controlled — the view owns its
 *  state and filtering logic exactly as before. */
export function ToolbarSearch({
  value,
  onChange,
  label,
  placeholder,
  className,
  widthClassName = "w-full min-w-0 sm:w-80",
}: {
  value: string;
  onChange: (next: string) => void;
  /** Accessible name (rendered as aria-label). */
  label: string;
  placeholder?: string;
  className?: string;
  /** Width utilities for the field wrapper (default: full → sm:80). */
  widthClassName?: string;
}) {
  return (
    <div className={cn("relative min-w-0", widthClassName, className)}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ash"
        aria-hidden="true"
      />
      <input
        type="text"
        role="searchbox"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-toolbar-search=""
        className="tap-44 h-10 w-full rounded-md border border-border bg-background pl-9 pr-9 text-[13px] text-ink outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-ash focus:border-foreground/40 focus:ring-2 focus:ring-ring/40"
      />
      {value !== "" && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={`Clear ${label.toLowerCase()}`}
          title="Clear search"
          className="focus-ring absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-ash transition-colors hover:bg-cloud hover:text-ink"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** The quiet lens-reset chip — a filter is a LENS, never a commitment, so
 *  the reset affordance stays hairline-bordered neutral ink. */
export function ToolbarChip({
  children,
  className,
  ...rest
}: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-toolbar-chip=""
      className={cn(
        "tap-44 inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-stone transition-colors hover:bg-cloud hover:text-ink focus-ring",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Hairline divider between toolbar groups. */
export function ToolbarDivider({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("h-6 w-px shrink-0 bg-divider", className)} />;
}
