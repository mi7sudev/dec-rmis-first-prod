// ============================================================================
// RMIS — seed the role registry (Task 62; officers pass 2026-11-25).
// Idempotent (upsert by key):
//   • the three platform tiers (isSystem — locked, display checklists only)
//   • the four view-only officer roles (2026-11-25 user direction): Executive
//     Director, Deputy Executive Director, Division Chief, Section Chief.
//     Officers READ jobs / application status / applicant dossiers — they
//     carry NO mutation capability (no review.decide, no jobs.manage), and
//     their visibility is division-scoped per the ACCOUNT's User.division
//     column (lib/division-scope.ts), not by the role alone.
// Run: DATABASE_URL="file:/home/z/my-project/db/production-data.db" \
//        bun scripts/seed-roles.ts
// ============================================================================

import { PrismaClient } from "@prisma/client";
import {
  serializeCapabilities,
  SYSTEM_ROLE_CAPABILITIES,
} from "../src/lib/capabilities";

const db = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL || "file:/home/z/my-project/db/production-data.db" } },
});

// The view-only officer checklist (2026-11-25 user direction — "only for
// viewing of jobs and applicant profile and their application status"):
// read the queue (application status), open candidate dossiers, browse the
// registry and the postings. NO review.decide, NO jobs.manage/jobs.delete —
// every write route fails closed for these roles via ROUTE_CAPABILITIES.
const OFFICIAL_VIEW_CAPS = [
  "queue.view",
  "dossier.view",
  "candidates.view",
  "jobs.view",
];

const SEED = [
  { key: "ADMIN", name: "Administrator", description: "Full platform control — every capability, by definition of the tier.", caps: SYSTEM_ROLE_CAPABILITIES.ADMIN, isSystem: true },
  { key: "EVALUATOR", name: "Evaluator", description: "The review workforce — queue, dossiers, decisions, postings, analytics.", caps: SYSTEM_ROLE_CAPABILITIES.EVALUATOR, isSystem: true },
  { key: "APPLICANT", name: "Applicant", description: "The public portal tier — self-service profile and applications (no staff capabilities).", caps: [], isSystem: true },
  { key: "OFFICIAL_ED", name: "Executive Director", description: "View-only oversight of jobs, application status and applicant dossiers. Account division unset = all divisions; assign one to scope the view.", caps: OFFICIAL_VIEW_CAPS, isSystem: false },
  { key: "OFFICIAL_DED", name: "Deputy Executive Director", description: "View-only oversight of jobs, application status and applicant dossiers, scoped to the account's division.", caps: OFFICIAL_VIEW_CAPS, isSystem: false },
  { key: "OFFICIAL_DC", name: "Division Chief", description: "View-only oversight of jobs, application status and applicant dossiers, scoped to the account's division.", caps: OFFICIAL_VIEW_CAPS, isSystem: false },
  { key: "OFFICIAL_SC", name: "Section Chief", description: "View-only oversight of jobs, application status and applicant dossiers, scoped to the account's division.", caps: OFFICIAL_VIEW_CAPS, isSystem: false },
];

async function main() {
  for (const r of SEED) {
    const data = {
      name: r.name,
      description: r.description,
      capabilities: serializeCapabilities(r.caps),
      isSystem: r.isSystem,
    };
    const row = await db.role.upsert({ where: { key: r.key }, create: { key: r.key, ...data }, update: data });
    console.log(`${row.isSystem ? "system  " : "dynamic "} ${row.key.padEnd(14)} ${row.name} — ${JSON.parse(row.capabilities).length} caps`);
  }
}

main()
  .then(() => console.log("role registry seeded."))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
