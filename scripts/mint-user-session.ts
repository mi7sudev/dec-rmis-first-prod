// Mint a session JWT for a specific user by username (any role) — the
// applicant-portal twin of mint-session.ts (which is staff-role only).
// Usage:
//   DATABASE_URL="file:/home/z/my-project/db/production-data.db" bun scripts/mint-user-session.ts casila.eric
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL || "file:/home/z/my-project/db/production-data.db" } },
});
const username = process.argv[2] || "";
async function main() {
  const user = await db.user.findFirst({ where: { username } });
  if (!user) throw new Error(`No user named "${username}" found`);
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
