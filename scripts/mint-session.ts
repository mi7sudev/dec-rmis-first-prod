// Mint a session JWT for a staff user (role arg: ADMIN | EVALUATOR) — the
// browser-verification twin of check-staff.ts. Usage:
//   DATABASE_URL="file:/home/z/my-project/db/production-data.db" bun scripts/mint-session.ts ADMIN
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL || "file:/home/z/my-project/db/production-data.db" } },
});
const role = (process.argv[2] || "ADMIN").toUpperCase();
async function main() {
  const user = await db.user.findFirst({ where: { role } });
  if (!user) throw new Error(`No ${role} user found`);
  const { signSession } = await import("../src/lib/jwt");
  const token = await signSession({
    id: user.id,
    role: user.role,
    email: user.email,
    name: [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username,
  });
  console.log(token);
}
main().finally(() => db.$disconnect());
