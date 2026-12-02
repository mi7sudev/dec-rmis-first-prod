// ============================================================================
// RMIS — GET / POST / DELETE /api/admin/blocklist (ADMIN, 2026-11-25).
//
// The Settings › Blocked Sources surface's own endpoint — the management side
// of the Phase-4 source blocklist (machine #35). The enforcement side stays
// in handleApi (lib/ip-blocklist); this route only curates the list:
//
//   GET    — the active blocks (expired rows are already filtered by the
//            lib read) + viewerIp (the requester's resolved source IP, so the
//            UI can mark "your session" rows and warn before a self-block).
//   POST   — block an IP manually: { ip, reason?, days? } → blockSource.
//            Same operator-safety gates as the incident action: intranet/
//            loopback refused by the lib, and a source matching the
//            REQUESTER's own session IP is refused without confirmSelfBlock —
//            the warning is mandatory, never decorative.
//   DELETE — lift a block: { ip } → unblockSource. Always allowed (lifting a
//            block is the rescue path, even for your own IP).
//
// Every mutation writes SECURITY_SOURCE_BLOCKED / SECURITY_SOURCE_UNBLOCKED
// to the immutable trail (inside the lib helpers) — Settings operators are on
// the audit log exactly like the incident-response ones.
// ============================================================================

import { z } from "zod";
import { handleApi, ok, ApiError, getClientIp } from "@/lib/api";
import { requireRouteAccess } from "@/lib/role-policy";
import { userLabelOf } from "@/lib/audit";
import { listBlockedSources, blockSource, unblockSource } from "@/lib/ip-blocklist";

export const dynamic = "force-dynamic";

export const GET = handleApi(async (req: Request) => {
  await requireRouteAccess(req, "admin/blocklist", "GET");
  const sources = await listBlockedSources();
  return ok({ sources, viewerIp: getClientIp(req) });
});

const blockSchema = z.object({
  // Tolerant shape check — the lib + Prisma accept any string key, but a
  // malformed "IP" would create an unmatchable block row (an entry that
  // looks blocked but guards nothing). IPv4 / IPv6 (compressed or full).
  ip: z.string().regex(
    /^(\d{1,3}(?:\.\d{1,3}){3}|(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4})$/,
    "Enter a valid IPv4 or IPv6 address"
  ),
  reason: z.string().max(300).optional(),
  // Optional expiry, in days — mirrors the lib's "never permanent by default"
  // stance; a permanent block is the explicit "no days" choice.
  days: z.number().int().min(1).max(365).optional(),
  confirmSelfBlock: z.boolean().optional(),
});

export const POST = handleApi(async (req: Request) => {
  const admin = await requireRouteAccess(req, "admin/blocklist", "POST");
  const author = userLabelOf({ username: admin.username, email: admin.email });
  const body = (await req.json().catch(() => null)) as unknown;
  const { ip, reason, days, confirmSelfBlock } = blockSchema.parse(body);

  // The self-block gate — the requester's own current session IP needs the
  // explicit confirm flag (the dialog's warning + "Block anyway" sets it).
  if (ip === getClientIp(req) && !confirmSelfBlock) {
    throw new ApiError(
      "This is your own current session's IP — blocking it would cut off your own access. Confirm to block anyway.",
      400
    );
  }

  const expiresAt = days ? new Date(Date.now() + days * 86_400_000) : null;
  const result = await blockSource(ip, {
    reason: reason?.trim() || "Manual block — Settings › Blocked Sources",
    createdBy: author,
    expiresAt,
  });
  if (!result.ok) throw new ApiError(result.reason ?? "Could not block this source", 400);
  return ok({ blocked: true, ip });
});

const unblockSchema = z.object({ ip: z.string().min(1) });

export const DELETE = handleApi(async (req: Request) => {
  const admin = await requireRouteAccess(req, "admin/blocklist", "DELETE");
  const author = userLabelOf({ username: admin.username, email: admin.email });
  const body = (await req.json().catch(() => null)) as unknown;
  const { ip } = unblockSchema.parse(body);
  await unblockSource(ip, author);
  return ok({ unblocked: true, ip });
});
