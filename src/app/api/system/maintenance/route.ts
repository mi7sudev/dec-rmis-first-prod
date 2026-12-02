// ============================================================================
// RMIS — GET /api/system/maintenance (public). The ONE status read every
// client surface uses: the takeover on the frontpage (anonymous), the staff
// shell, and the 30s recovery poll on the maintenance screen itself. Public
// BY DESIGN — during an outage this is the notice board; when the gate is
// open it leaks nothing (enabled: false). Exempt from the maintenance gate
// itself (lib/maintenance.ts MAINTENANCE_EXEMPT_PATHS).
//
// `employeeDoor` (2026-11-26 door model) classifies THIS request's door with
// the same verdict the server gate uses (lib/net-classify isEmployeeDoor) —
// the client Router gate renders the takeover only on the PUBLIC door, so
// the staff console (intranet / loopback) keeps operating while the public
// site is closed.
// ============================================================================

import { handleApi, ok } from "@/lib/api";
import { getMaintenanceState } from "@/lib/maintenance";
import { isEmployeeDoor } from "@/lib/net-classify";

export const dynamic = "force-dynamic";

export const GET = handleApi(async (req: Request) => {
  const state = await getMaintenanceState();
  return ok({
    enabled: state.enabled,
    message: state.message,
    updatedAt: state.updatedAt,
    employeeDoor: isEmployeeDoor(req),
  });
});
