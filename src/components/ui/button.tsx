import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import {
  BUTTON_BASE_CLASS,
  Button as MotionButton,
  type ButtonProps,
  SIZE_CLASS as BUTTON_SIZE_CLASS,
  VARIANT_CLASS as BUTTON_VARIANT_CLASS,
} from "@/components/motion/button/base"

/**
 * RMIS button adapter — the vendored beUI motion Button expressed through the
 * legacy `ui/button` API, so every block still importing this module gets the
 * official engine (spring press, capsule geometry, focus ring, hover gating)
 * with zero call-site churn.
 *
 * `buttonVariants` is the same recipe as a cva mirror, built from the engine's
 * own VARIANT_CLASS / SIZE_CLASS tables (single source of truth), for the
 * blocks that compose classes onto native buttons and anchors (calendar,
 * alert-dialog, upload, pagination). Those compositions add the legacy
 * anatomy extras the engine deliberately omits: nowrap, svg auto-sizing,
 * aria-invalid rings.
 */
const buttonVariants = cva(
  [
    BUTTON_BASE_CLASS,
    "gap-2 whitespace-nowrap",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    "aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
  ].join(" "),
  {
    variants: {
      variant: BUTTON_VARIANT_CLASS,
      size: BUTTON_SIZE_CLASS,
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
)

/**
 * Legacy surface: exactly the pre-beUI prop contract (React.ComponentProps<
 * "button"> + cva variant/size + asChild), so the blocks importing this
 * module type-check exactly as before. The engine receives a cast at the
 * boundary — motion accepts plain CSS/handler props at runtime.
 */
function Button({
  className,
  variant = "primary",
  size = "md",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  // asChild hands styling to a child control (link, trigger). Motion props
  // cannot survive the Slot merge, so this path renders the same recipe
  // without the spring — the look stays unified, the press stays local.
  if (asChild) {
    return (
      <Slot
        data-slot="button"
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    )
  }

  return (
    <MotionButton
      data-slot="button"
      variant={variant ?? undefined}
      size={size ?? undefined}
      className={className}
      {...(props as ButtonProps)}
    />
  )
}

export { Button, buttonVariants }
