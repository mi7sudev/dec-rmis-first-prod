"use client";

// Minimal message-resolution shim for the vendored beUI components.
// Upstream beUI resolves strings through a LocaleProvider at app scope; RMIS
// ships English-only, so this hook returns the English defaults with
// per-instance `labels` overrides — same call shape, no provider required.
// If the app ever gains real locales, this is the single swap point.

import { useCallback } from "react";

export function useMessages<Messages extends Record<string, string>>(
  _scope: string,
  defaults: Messages,
  overrides?: Partial<Messages>,
) {
  return useCallback(
    (key: keyof Messages): string => overrides?.[key] ?? defaults[key],
    [defaults, overrides],
  );
}
