import { PrismaClient } from "@prisma/client";
const db = new PrismaClient({ datasources: { db: { url: "file:/home/z/my-project/db/custom.db" } } });
async function main() {
  const jobs = await db.jobPosting.findMany({ select: { id: true, title: true, status: true, deadlineDate: true }, orderBy: { id: "asc" } });
  console.log(`jobPostings: ${jobs.length}`);
  for (const j of jobs) console.log(`  #${j.id} [${j.status}] ${j.title} deadline=${j.deadlineDate?.toISOString() ?? "null"}`);
  const users = await db.user.count();
  const applicants = await db.applicant.count();
  const apps = await db.application.count();
  console.log(`users: ${users}, applicants: ${applicants}, applications: ${apps}`);
}
main().then(() => db.$disconnect()).catch((e) => { console.error("ERR:", e.message.slice(0, 200)); process.exit(1); });
