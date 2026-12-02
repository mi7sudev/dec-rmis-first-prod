"use client";

// ReUI data-grid IconPlaceholder — registry shim (Task 9).
// The upstream item renders one of five icon libraries via props
// (lucide/tabler/hugeicons/phosphor/remixicon). This project standardizes on
// lucide (components.json "iconLibrary"), so we resolve the `lucide` prop
// name (e.g. "PlusIcon") from lucide-react and render it.

import * as LucideIcons from "lucide-react";
import type { SVGProps } from "react";
import { cn } from "@/lib/utils";

type IconPlaceholderProps = {
  lucide?: string;
  tabler?: string;
  hugeicons?: string;
  phosphor?: string;
  remixicon?: string;
} & Omit<SVGProps<SVGSVGElement>, "name">;

export function IconPlaceholder({
  lucide,
  className,
  ...props
}: IconPlaceholderProps) {
  if (!lucide) return null;
  const Icon = (
    LucideIcons as unknown as Record<
      string,
      React.ComponentType<SVGProps<SVGSVGElement>> | undefined
    >
  )[lucide];
  if (!Icon) return null;
  return <Icon className={cn("shrink-0", className)} {...props} />;
}
