// ============================================================================
// RMIS — API helpers (spec §6 conventions): response envelope, error handling,
// client IP. Every route handler is wrapped in handleApi().
//   - ok(data, status)    → payload JSON directly (200/201)
//   - err(message, status, details?) → { error, details? }
//   - ApiError            → carries its message + status through handleApi
//   - unexpected throws   → generic 500 (never leak internals)
// 2026-11-25 Phase 1 (reliable telemetry) — handleApi builds the per-request
// telemetry context (requestId, source/edge IP attribution, user agent,
// session fingerprint) and runs the handler inside it, so every audit event
// written anywhere in the request carries the full bundle (lib/telemetry.ts).
// 2026-11-25 Phase 4 (automated response) — handleApi is ALSO the choke
// point for the source blocklist: a blocked IP gets a 403 before any
// handler runs, with a throttled SOURCE_BLOCKED audit event (lib/ip-blocklist).
// 2026-11-25 Phase 5 (maintenance mode) — and for the maintenance gate: while
// the admin's flag is closed, the PUBLIC door's non-ADMIN callers get a 503
// MAINTENANCE before any handler runs (lib/maintenance.ts — the employee door
// keeps operating, 2026-11-26 door model).
// getClientIp (+ the whole network classifier) lives in lib/net-classify — the
// leaf both this module and lib/maintenance.ts sit on top of.
// ============================================================================

import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { buildRequestTelemetry, runWithTelemetry } from "@/lib/telemetry";
import { auditLog } from "@/lib/audit";
import { isIpBlocked, blockedSourceRefusal } from "@/lib/ip-blocklist";
import { maintenanceGateResponse } from "@/lib/maintenance";
import { getClientIp } from "@/lib/net-classify";

export { getClientIp };

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status = 400, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function ok(data: unknown, status = 200) {
  return NextResponse.json(data as Record<string, unknown>, { status });
}

export function err(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    details === undefined ? { error: message } : { error: message, details },
    { status }
  );
}

export type ApiCtx = { params: Promise<Record<string, string>> };

export function handleApi<Args extends unknown[]>(
  fn: (...args: Args) => Promise<Response>
) {
  return async (...args: Args): Promise<Response> => {
    // Phase 1 — the request's telemetry context (requestId + attribution).
    // args[0] is the Request for every wrapped route handler.
    const telemetry = buildRequestTelemetry(args[0] as Request | undefined);

    // Phase 4 — the blocklist gate. Blocked sources get a bare 403 before
    // any handler runs (and before requireRouteAccess burns a DB lookup).
    if (telemetry && (await isIpBlocked(telemetry.sourceIp))) {
      return runWithTelemetry(telemetry, () => Promise.resolve(blockedSourceRefusal(telemetry.sourceIp)));
    }

    // Phase 5 — the maintenance gate (2026-11-25). While the admin's flag is
    // closed, every non-exempt API 503s for non-ADMIN callers with the
    // structured MAINTENANCE envelope (login enforces the same rule per-
    // account after credential verification — see auth/login). The gate is
    // fail-open by design; see lib/maintenance.ts.
    const maintenanceRefusal = await maintenanceGateResponse(args[0] as Request | undefined);
    if (maintenanceRefusal) return maintenanceRefusal;

    try {
      return await runWithTelemetry(telemetry, () => fn(...args));
    } catch (e) {
      if (e instanceof ApiError) {
        return err(e.message, e.status, e.details);
      }
      if (e instanceof ZodError) {
        return err("Validation failed", 400, e.flatten());
      }
      console.error("[API ERROR]", e);
      return err("An unexpected error occurred. Please try again.", 500);
    }
  };
}

/**
 * The audit event's client context — IP + User-Agent in one spread, so every
 * audit-writing route captures the attacker's tooling fingerprint alongside
 * the origin (lib/threat-intel + the audit surface render it). Usage:
 *   auditLog({ action: "LOGIN_FAILED", ...auditClientContext(req), ... })
 */
export function auditClientContext(req: Request): {
  ipAddress: string;
  userAgent: string | null;
} {
  return {
    ipAddress: getClientIp(req),
    userAgent: req.headers.get("user-agent")?.slice(0, 300) || null,
  };
}

/**
 * Parse a path id strictly — non-numeric/garbage ids are a 400 (client
 * error), never a Prisma throw surfaced as a generic 500.
 */
export function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError("Invalid id", 400);
  return id;
}

/** Applicant-owned row or 404 — ONE ownership law for the applicant's own
 *  section rows (was byte-identical inline in 6 routes). */
export async function ownedRowOr404<T extends { applicantId?: string | number | null }>(
  find: () => Promise<T | null>,
  applicantId: string | number,
): Promise<T> {
  const row = await find();
  if (!row || row.applicantId !== applicantId) throw new ApiError("Not found", 404);
  return row;
}

/**
 * Blank-entry guard for the profile section routes: a submission where every
 * writable field is empty must never become a row (a blank row used to
 * satisfy the profile-completion apply gate — audit 2026-10-22). Call after
 * schema parse with the exact data object the route is about to persist
 * (booleans that default to false and nulls don't count as content).
 */
export function requireEntryContent(label: string, data: Record<string, unknown>): void {
  const hasContent = Object.values(data).some(
    (v) => (typeof v === "string" ? v.trim() !== "" : v !== null && v !== undefined && v !== false)
  );
  if (!hasContent) {
    throw new ApiError(`Enter at least one field before saving this ${label}.`, 400);
  }
}
