"use client";

// ============================================================================
// IconPlaceholder shim — the reui registry components are authored against
// reui's docs app, where this module resolves the active icon library
// (lucide / tabler / hugeicons / phosphor / remixicon) from a build flag.
// Our RMIS app ships lucide only, so the shim renders the component named by
// the `lucide` prop and ignores the other sets. Registry files stay
// byte-identical (same approach as the Task 26 trace port, but as a module
// instead of inline call-site rewrites — the data grid references ~15 icons
// across 6 vendored files).
// ============================================================================

import type { ComponentProps } from "react";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowLeftToLineIcon,
  ArrowRightIcon,
  ArrowRightToLineIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  CirclePlusIcon,
  GripHorizontalIcon,
  GripVerticalIcon,
  PinOffIcon,
  PlusIcon,
} from "lucide-react";

const ICONS = {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowLeftToLineIcon,
  ArrowRightIcon,
  ArrowRightToLineIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  CirclePlusIcon,
  GripHorizontalIcon,
  GripVerticalIcon,
  PinOffIcon,
  PlusIcon,
} as const;

export type IconName = keyof typeof ICONS;

export type IconPlaceholderProps = {
  lucide: IconName;
  /** Other icon sets are accepted by the registry call sites and ignored. */
  tabler?: string;
  hugeicons?: string;
  phosphor?: string;
  remixicon?: string;
} & Omit<ComponentProps<"svg">, "name">;

export function IconPlaceholder({ lucide, ...svgProps }: IconPlaceholderProps) {
  const Icon = ICONS[lucide];
  return <Icon {...svgProps} />;
}
