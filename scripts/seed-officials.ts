// ============================================================================
// RMIS — seed the four division-scoped officer DEMO accounts (2026-11-25
// user direction — "test these newly 4 roles"). Idempotent (upsert by
// username): one account per officer role; the three scoped ones carry a
// User.division so their views can be verified against the seeded postings
// (TSD ×2 jobs · FAD ×3 · ATD ×1), while the Executive Director rides with
// division=null (unrestricted oversight — the "sees everything" case).
//
//   official.ed   Executive Director           (all divisions)
//   official.ded  Deputy Executive Director    TSD
//   official.dc   Division Chief               FAD
//   official.sc   Section Chief                ATD
//
// Every account uses the demo convention password "password123" (same as
// prisma/seed.ts's testevaluator/testapplicant). Production accounts are
// created by the admin in Team & Access — this script exists so the roles
// can be exercised end-to-end without manual setup.
//
// Run: DATABASE_URL="file:/home/z/my-project/db/production-data.db" \
//        bun scripts/seed-officials.ts
// ============================================================================

import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL || "file:/home/z/my-project/db/production-data.db" } },
});

const OFFICIALS = [
  { username: "official.ed", email: "official.ed@mirdc.gov.ph", firstName: "Samuel", lastName: "Reyes", role: "OFFICIAL_ED", division: null as string | null },
  { username: "official.ded", email: "official.ded@mirdc.gov.ph", firstName: "Marites", lastName: "Santos", role: "OFFICIAL_DED", division: "TSD" },
  { username: "official.dc", email: "official.dc@mirdc.gov.ph", firstName: "Jonathan", lastName: "Cruz", role: "OFFICIAL_DC", division: "FAD" },
  { username: "official.sc", email: "official.sc@mirdc.gov.ph", firstName: "Angela", lastName: "Bautista", role: "OFFICIAL_SC", division: "ATD" },
];

async function main() {
  const password = await bcrypt.hash("password123", 10);
  const roles = await db.role.findMany({ where: { key: { in: OFFICIALS.map((o) => o.role) } }, select: { key: true } });
  const known = new Set(roles.map((r) => r.key));
  for (const o of OFFICIALS) {
    if (!known.has(o.role)) {
      console.log(`SKIP ${o.username} — role ${o.role} not in the registry (run seed-roles.ts first)`);
      continue;
    }
    const data = {
      email: o.email,
      password,
      firstName: o.firstName,
      lastName: o.lastName,
      role: o.role,
      division: o.division,
      blocked: false,
      confirmed: true,
    };
    const row = await db.user.upsert({
      where: { username: o.username },
      create: { username: o.username, ...data },
      update: data,
    });
    console.log(`officer ${row.username.padEnd(13)} ${row.role.padEnd(13)} division=${row.division ?? "(all)"}`);
  }
}

main()
  .then(() => console.log("official demo accounts seeded."))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
