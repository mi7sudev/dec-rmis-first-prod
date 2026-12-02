// ============================================================================
// RMIS — the ONE illustrated empty state · reui c-empty-15 adaptation.
// Task 46 (user direction): empty form sections and the zero-postings job
// boards wear the official reui c-empty-15 "stacked cards" pattern instead
// of the bare shell EmptyState chip — the same anatomy as the registry
// example (back/middle/front card stack + fade overlay + Empty header),
// with ONE production adaptation: the front card's muted placeholder square
// doubles as the caller's metaphor icon slot (Trophy / GraduationCap / …),
// so every surface keeps its wizard-metaphor glyph inside the illustration.
// Pure presentation — no hooks; callers stay client/server agnostic.
//
// Image mode RETIRED (user directive 2026-11-30): the jobs boards' supplied
// vector4.png artwork swap is gone — the zero-postings boards wear the
// illustrated EmptyBoardScene (ui/empty-board-scene.tsx) on every viewport
// now, and this component is back to the pure card-stack + copy pattern the
// profile sections use.
// ============================================================================

import type { LucideIcon } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";

function StackedCardsIllustration({ icon: Icon }: { icon?: LucideIcon }) {
  return (
    <div className="relative h-24 w-52" aria-hidden="true">
      {/* Back card */}
      <div className="bg-muted/60 dark:bg-muted/30 border-border/50 absolute inset-x-6 top-0 h-6 rounded-t-lg border" />
      {/* Middle card */}
      <div className="bg-muted/80 dark:bg-muted/50 border-border/60 absolute inset-x-3 top-3 h-6 rounded-t-lg border" />
      {/* Front card — the muted square carries the surface's metaphor icon
          when one is passed (Task 46 adaptation); bare placeholder otherwise. */}
      <div className="bg-background border-border absolute inset-x-0 top-6 flex h-16 items-center gap-3 rounded-lg border px-4 shadow-sm">
        {Icon ? (
          <div className="bg-muted flex size-8 shrink-0 items-center justify-center rounded">
            <Icon className="size-4 text-stone" />
          </div>
        ) : (
          <div className="bg-muted size-8 shrink-0 rounded" />
        )}
        <div className="flex flex-1 flex-col gap-1.5">
          <div className="bg-muted h-2.5 w-3/4 rounded" />
          <div className="bg-muted/60 h-2 w-1/2 rounded" />
        </div>
      </div>
      {/* Fade overlay */}
      <div className="from-background/0 via-background/60 to-background pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-linear-to-b" />
    </div>
  );
}

export function StackedCardsEmpty({
  icon,
  title,
  description,
  className,
}: {
  /** Surface's metaphor glyph, drawn inside the illustration's front card. */
  icon?: LucideIcon;
  title?: string;
  description?: string;
  className?: string;
}) {
  return (
    <Empty className={cn("py-12", className)}>
      <EmptyHeader>
        <EmptyMedia>
          <StackedCardsIllustration icon={icon} />
        </EmptyMedia>
        <EmptyTitle className="text-foreground">{title}</EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
    </Empty>
  );
}
