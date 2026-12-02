"use client";

// ============================================================================
// RMIS — the React binding for the blocked-source latch (2026-11-26). Split
// out of lib/blocked-source-client.ts so the store itself stays React-free:
// the store sits on the import path of server route handlers (lib/client.ts
// → job-meta → api/jobs), and a useSyncExternalStore import there breaks the
// RSC build (same split as maintenance-client / use-maintenance). Only
// client components (sign-in door, public landing, the job boards) may
// import this hook.
// ============================================================================

import { useSyncExternalStore } from "react";
import {
  getBlockedSourceServerSnapshot,
  getBlockedSourceSnapshot,
  subscribeBlockedSource,
} from "@/lib/blocked-source-client";

/** TRUE once the server's blocklist gate refused this browser — surfaces
 *  render the Security Enforcement Notice in place of their normal error
 *  UI. SSR/hydration always renders FALSE (never flash the notice before
 *  the first refused request). */
export function useBlockedSource(): boolean {
  return useSyncExternalStore(
    subscribeBlockedSource,
    getBlockedSourceSnapshot,
    getBlockedSourceServerSnapshot
  );
}
