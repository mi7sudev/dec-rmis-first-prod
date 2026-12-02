// Verify Prisma sees the BlockedIp row exactly as isIpBlocked reads it.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
async function main() {
  const rows = await db.blockedIp.findMany();
  console.log("findMany:", JSON.stringify(rows, null, 2));
  const row = await db.blockedIp.findUnique({ where: { ip: "127.0.0.1" } });
  console.log("findUnique 127.0.0.1:", row);
  if (row) {
    const blocked = !row.expiresAt || row.expiresAt.getTime() > Date.now();
    console.log("verdict blocked =", blocked, "| expiresAt =", row.expiresAt);
  }
}
main()
  .catch((e) => { console.error("PRISMA ERROR:", e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
