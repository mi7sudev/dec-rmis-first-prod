// ============================================================================
// RMIS — GET /api/meta/state-machines — the live state-machine registry.
// Serves the SAME descriptors as src/lib/state-machines.ts as JSON: the one
// machine-readable surface for agents, docs tooling, and developers who
// prefer `curl` to archaeology. Pure static data from the registry module —
// no db reads, no secrets, no user data (statuses, transitions, predicates
// and file pointers only — everything the UI already renders publicly).
// ============================================================================

import { ok, handleApi } from "@/lib/api";
import { stateMachinesPayload } from "@/lib/state-machines";

export const dynamic = "force-dynamic";

export const GET = handleApi(async () => {
  return ok(stateMachinesPayload());
});
