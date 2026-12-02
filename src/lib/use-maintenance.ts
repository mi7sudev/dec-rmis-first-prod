"use client";

// ============================================================================
// RMIS — the React binding for the maintenance flag (2026-11-25). Split out
// of lib/maintenance-client.ts so the store itself stays React-free: the
// store sits on the import path of server route handlers (lib/client.ts →
// job-meta → api/jobs), and a useSyncExternalStore import there breaks the
// RSC build. Only client components (the Router gate in app/page.tsx) may
// import this hook.
// ============================================================================

import { useSyncExternalStore } from "react";
import {
  getMaintenanceServerSnapshot,
  getMaintenanceSnapshot,
  subscribeMaintenance,
  type MaintenanceFlag,
} from "@/lib/maintenance-client";

export type { MaintenanceFlag };

/** The React binding — `{ enabled, message, employeeDoor }`; SSR/hydration
    renders the closed state as open (never flash a takeover before the first
    read). */
export function useMaintenanceFlag(): MaintenanceFlag {
  return useSyncExternalStore(subscribeMaintenance, getMaintenanceSnapshot, getMaintenanceServerSnapshot);
}
