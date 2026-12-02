import { cn } from "@/lib/utils"
import {
  CARD_TARGET_CLASS,
  Card as MotionCard,
  type CardProps,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/motion/card"

/**
 * RMIS card adapter — the official beUI motion Card (variant / size /
 * interactive / selected / CardAction) behind the legacy `ui/card` import
 * path, so data-ledger and the vendored examples render the same composable
 * anatomy as the shell and analytics panels.
 *
 * One compat shim: `bg-card` is the default surface. Light mode is
 * pixel-identical (--card == --background == #ffffff); dark mode keeps the
 * raised #1a1d24 cell the legacy Card guaranteed. Pass any bg-* in className
 * to override.
 */
function Card({ variant = "outlined", className, ...props }: CardProps) {
  return (
    <MotionCard
      variant={variant}
      className={cn("bg-card", className)}
      {...props}
    />
  )
}

export {
  CARD_TARGET_CLASS,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
}
export type { CardProps, CardSize, CardVariant } from "@/components/motion/card"
