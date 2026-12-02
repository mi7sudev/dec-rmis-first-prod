import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  // 1. Raw storage types in production DB
  console.log("=== typeof checks (production-data.db) ===");
  const rawProd: any[] = await db.$queryRawUnsafe(
    `SELECT typeof(publishedAt) t, publishedAt v FROM JobPosting LIMIT 3`
  );
  console.log("JobPosting.publishedAt:", JSON.stringify(rawProd));
  const rawAudit: any[] = await db.$queryRawUnsafe(
    `SELECT typeof(timestamp) t FROM AuditLog LIMIT 2`
  );
  console.log("AuditLog.timestamp:", JSON.stringify(rawAudit));
  const rawUser: any[] = await db.$queryRawUnsafe(
    `SELECT typeof(createdAt) t, typeof(updatedAt) t2 FROM User LIMIT 2`
  );
  console.log("User.createdAt/updatedAt:", JSON.stringify(rawUser));

  // 2. The exact jobs-route query
  const jobs = await db.jobPosting.findMany({
    where: { publishedAt: { gte: new Date(0) } },
    take: 10,
    select: { id: true, title: true, publishedAt: true, status: true },
  });
  console.log("=== prisma filter result ===", jobs.length);
  jobs.slice(0, 3).forEach((j) => console.log(JSON.stringify(j)));

  // 3. Unfiltered read
  const all = await db.jobPosting.findMany({ take: 3, select: { id: true, publishedAt: true, status: true } });
  console.log("=== unfiltered ===", all.length);
  all.forEach((j) => console.log(JSON.stringify(j)));

  await db.$disconnect();
}

main().catch((e) => {
  console.error("ERR:", e.message);
  process.exit(1);
});
