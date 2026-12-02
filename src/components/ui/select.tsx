"use client"

// ============================================================================
// Select — Base UI wrapper matching the reui data-grid API surface.
//
// The reui DataGrid (Task 27) renders its rows-per-page selector with
// `alignItemWithTrigger` on SelectContent — a Base UI Positioner prop with no
// radix equivalent, so the vendored shadcn/radix select cannot serve it. This
// module exposes the familiar shadcn component names (Select, SelectTrigger,
// SelectValue, SelectContent, SelectItem) over @base-ui/react/select.
//
// Scope note: installed for the reui data grid (nothing else imports
// ui/select — the app's own selects live in components/motion/select.tsx).
// ============================================================================

import * as React from "react"
import { Select as SelectPrimitive } from "@base-ui/react/select"
import { CheckIcon, ChevronDownIcon } from "lucide-react"

import { cn } from "@/lib/utils"

function Select({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
  return <SelectPrimitive.Root data-slot="select" {...props} />
}

function SelectValue({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Value>) {
  // data-slot is what the trigger's *:data-[slot=select-value] rules key on.
  // Base UI's Value renders a bare <span> with no slot marker of its own, so
  // without this the trigger's value-slot classes never matched and the
  // selected label could not shrink — long values (civil-service position
  // titles) painted straight over the adjacent header cells.
  return <SelectPrimitive.Value data-slot="select-value" {...props} />
}

function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: "sm" | "default"
}) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        // min-w-0 + the value-slot shrink rules below are the overflow law:
        // the value span is a flex item whose automatic minimum floors at the
        // full nowrap label width unless it gets min-w-0 + overflow-hidden.
        // With them, a selected label longer than the trigger ellipsizes at
        // the slot boundary instead of painting over adjacent controls (the
        // header-cell position-filter bug). max-w-full keeps w-fit triggers
        // capped inside grid/flex parents whose track is narrower than the
        // label. Full value stays reachable via the popup (and title at the
        // call site); the underlying selected value is never altered.
        "border-input flex w-fit min-w-0 items-center justify-between gap-2 whitespace-nowrap rounded-md border bg-transparent px-3 py-2 text-sm shadow-none transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/15 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive data-[size=default]:h-9 data-[size=sm]:h-8 data-[size=sm]:rounded-md data-[size=sm]:px-2.5 data-[size=sm]:text-xs *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:max-w-full *:data-[slot=select-value]:truncate [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {children}
      <ChevronDownIcon
        aria-hidden="true"
        className="text-muted-foreground size-4 opacity-60"
      />
    </SelectPrimitive.Trigger>
  )
}

function SelectContent({
  className,
  align = "start",
  alignItemWithTrigger = true,
  sideOffset = 4,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Popup> & {
  align?: React.ComponentProps<typeof SelectPrimitive.Positioner>["align"]
  alignItemWithTrigger?: boolean
  sideOffset?: number
}) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner
        align={align}
        alignItemWithTrigger={alignItemWithTrigger}
        sideOffset={sideOffset}
        className="z-50 outline-none"
      >
        <SelectPrimitive.ScrollUpArrow className="text-muted-foreground top-1 z-10 flex h-4 w-full items-center justify-center" />
        <SelectPrimitive.Popup
          data-slot="select-content"
          className={cn(
            "bg-popover text-popover-foreground data-[open]:animate-in data-[open]:fade-in-0 data-[open]:zoom-in-95 relative max-h-[min(var(--available-height),20rem)] min-w-32 origin-(--transform-origin) overflow-y-auto overflow-x-hidden rounded-lg border shadow-md data-[closed]:animate-out data-[closed]:fade-out-0 data-[closed]:zoom-out-95",
            className
          )}
          {...props}
        >
          {children}
          <SelectPrimitive.ScrollDownArrow className="text-muted-foreground bottom-1 z-10 flex h-4 w-full items-center justify-center" />
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  )
}

function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "data-[highlighted]:bg-fog/60 data-[highlighted]:text-foreground relative flex w-full cursor-default select-none items-center gap-2 rounded-md py-1.5 pr-8 pl-2 text-sm outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <SelectPrimitive.ItemText className="min-w-0 flex-1">{children}</SelectPrimitive.ItemText>
      <span className="absolute right-2 flex size-3.5 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <CheckIcon className="size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
    </SelectPrimitive.Item>
  )
}

function SelectGroup({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return (
    <SelectPrimitive.Group
      data-slot="select-group"
      className={cn(className)}
      {...props}
    />
  )
}

function SelectGroupLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.GroupLabel>) {
  return (
    <SelectPrimitive.GroupLabel
      data-slot="select-group-label"
      className={cn("text-muted-foreground px-2 py-1.5 text-xs", className)}
      {...props}
    />
  )
}

export {
  Select,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectGroup,
  SelectGroupLabel,
}
