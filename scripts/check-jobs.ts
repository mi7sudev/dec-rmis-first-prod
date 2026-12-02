import { PrismaClient } from "@prisma/client";
const DB_URL = "file:/home/z/my-project/db/production-data.db";
const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });
async function main() {
  const jobs = await db.jobPosting.findMany({
    select: { id: true, title: true, positionType: true, status: true, publishDate: true, deadlineDate: true },
    orderBy: { id: "asc" },
  });
  for (const j of jobs) {
    console.log(
      `#${j.id} [${j.status}] ${j.title} | type=${j.positionType} | publish=${j.publishDate?.toISOString() ?? "null"} | deadline=${j.deadlineDate?.toISOString() ?? "null"}`
    );
  }
}
main().finally(() => db.$disconnect());
