"use client";

// ============================================================================
// RMIS — Avatar image with graceful initials fallback.
//
// The profile-photo layer for KanbanAvatar (kanban.tsx) and MonogramAvatar
// (shell.tsx): renders the image filling the host tile whenever a src is
// present and quietly swaps back to the initials monogram if the file is
// missing/403s/404s (stale avatarPath, deleted document, transient API
// error). The fallback must be INVISIBLE to the user when things work —
// no layout shift (the img is absolutely positioned over the existing
// monogram tile, which keeps rendering underneath).
// ============================================================================

import { useState } from "react";
import { cn } from "@/lib/utils";

export function AvatarImage({
  src,
  alt = "",
  className,
}: {
  src: string;
  alt?: string;
  className?: string;
}) {
  // Track WHICH url failed, not just "a load failed": when the photo is
  // replaced the path changes (uuid filename), so the new src retries
  // automatically without a remount key.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return null;
  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailedSrc(src)}
      className={cn("absolute inset-0 h-full w-full rounded-full object-cover", className)}
      loading="lazy"
      decoding="async"
    />
  );
}
