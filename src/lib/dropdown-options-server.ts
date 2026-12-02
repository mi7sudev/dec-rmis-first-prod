// ============================================================================
// RMIS — Dropdown vocabulary SERVER functions (2026-11-25 split).
//
// addDropdownOption/listDropdownOptions write through Prisma and audit —
// they live in their OWN module so the client-safe vocabulary contract
// (lib/dropdown-options.ts, imported by client views for canonicalOptionValue
// + types) never references the audit/db graph. Turbopack statically links
// dynamic imports of client-reachable modules into the browser chunk; a
// dynamic import("@/lib/audit") inside a client-reachable file pulled
// node:async_hooks into the /page browser bundle and panicked the compiler
// ("chunking context does not support external modules"). One clean seam:
// views import the contract, the API route imports the writes.
// ============================================================================

import { db } from "@/lib/db";
import { auditLog } from "@/lib/audit";
import {
  canonicalOptionValue,
  isDropdownField,
  type DropdownField,
  type DropdownOptionWire,
  type DropdownVocabulary,
} from "@/lib/dropdown-options";

/**
 * Persist a staff-added choice. Canonical dedup: if the (field, value)
 * already exists under any casing/spacing the EXISTING row wins (no
 * duplicate options ever mount). Returns the wire row and whether it was
 * newly created.
 */
export async function addDropdownOption(input: {
  field: DropdownField;
  value: string;
  label?: string;
  hint?: string | null;
  user: { id: string; username: string; role: string };
}): Promise<{ option: DropdownOptionWire; created: boolean }> {
  const value = input.value.replace(/\s+/g, " ").trim();
  const label = (input.label ?? value).replace(/\s+/g, " ").trim();
  const hint = input.hint?.replace(/\s+/g, " ").trim() || null;
  // The dedup identity — "Seasonal", "  seasonal " and "SEASONAL" all land
  // on the same stored row.
  const valueKey = canonicalOptionValue(value);

  const existing = await db.dropdownOption.findFirst({
    where: { fieldKey: input.field, valueKey },
  });

  if (existing) {
    return {
      option: { value: existing.value, label: existing.label, hint: existing.hint ?? undefined, added: true },
      created: false,
    };
  }

  try {
    const row = await db.dropdownOption.create({
      data: {
        fieldKey: input.field,
        value,
        valueKey,
        label,
        hint,
        createdById: input.user.id,
        createdByLabel: `${input.user.username} (${input.user.role})`,
      },
    });

    auditLog({
      userId: input.user.id,
      userLabel: input.user.username,
      userRole: input.user.role,
      action: "REFERENCE_OPTION_ADDED",
      entityType: "DropdownOption",
      entityId: row.id,
      description: `Added "${row.value}" to the ${input.field} dropdown choices`,
    });

    return {
      option: { value: row.value, label: row.label, hint: row.hint ?? undefined, added: true },
      created: true,
    };
  } catch (e) {
    // Concurrent add raced past the findFirst — the (fieldKey, valueKey)
    // unique constraint fired; the winner's row is the answer.
    const code = (e as { code?: string }).code;
    if (code !== "P2002") throw e;
    const row = await db.dropdownOption.findUniqueOrThrow({
      where: { fieldKey_valueKey: { fieldKey: input.field, valueKey } },
    });
    return {
      option: { value: row.value, label: row.label, hint: row.hint ?? undefined, added: true },
      created: false,
    };
  }
}

/** All staff-added choices, grouped by field (rows only — the caller merges
 *  them under the base registries). */
export async function listDropdownOptions(): Promise<{
  positionType: DropdownOptionWire[];
  division: DropdownOptionWire[];
  cscEducation: DropdownOptionWire[];
  cscEligibility: DropdownOptionWire[];
}> {
  const rows = await db.dropdownOption.findMany({ orderBy: { createdAt: "asc" } });
  const grouped: DropdownVocabulary = {
    positionType: [],
    division: [],
    cscEducation: [],
    cscEligibility: [],
  };
  for (const r of rows) {
    if (!isDropdownField(r.fieldKey)) continue; // ignore stray keys defensively
    grouped[r.fieldKey].push({
      value: r.value,
      label: r.label,
      hint: r.hint ?? undefined,
      added: true,
    });
  }
  return grouped;
}
