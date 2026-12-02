// One-off ops: move every JobPosting deadline to 2026-11-26 (matches the
// existing storage convention: midnight UTC date-only stamp).
import { PrismaClient } from "@prisma/client";
const DB_URL = "file:/home/z/my-project/db/production-data.db";
const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });

const TARGET = new Date("2026-11-26T00:00:00.000Z");

async function main() {
  const jobs = await db.jobPosting.findMany({ select: { id: true, title: true, deadlineDate: true } });
  for (const j of jobs) {
    const before = j.deadlineDate?.toISOString() ?? "null";
    const after = TARGET.toISOString();
    await db.jobPosting.update({ where: { id: j.id }, data: { deadlineDate: TARGET } });
    console.log(`#${j.id} ${j.title}\n    ${before} -> ${after}`);
  }
  const count = await db.jobPosting.count({ where: { deadlineDate: TARGET } });
  console.log(`\nVerified: ${count}/${jobs.length} postings now carry ${TARGET.toISOString()}`);
}
main().finally(() => db.$disconnect());
