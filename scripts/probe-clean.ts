// Delete the styling probe account + its applicant profile (established
// cleanup order: child tables -> otp -> user -> applicant).
// Explicit datasource URL: shell env may shadow .env.
import { unlink } from "fs/promises";
import { PrismaClient } from "@prisma/client";

const DB_URL = "file:/home/z/my-project/db/production-data.db";
const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });

const EMAIL = process.argv[2];
if (!EMAIL) throw new Error("usage: bun run scripts/probe-clean.ts <email>");

async function main() {
  const user = await db.user.findFirst({
    where: { email: EMAIL },
    include: { applicant: true },
  });
  if (!user) {
    console.log("no user found for", EMAIL);
    return;
  }
  const applicantId = user.applicant?.id ?? null;
  if (applicantId) {
    // Files FIRST, by DB record — the upload/<applicantId>/ namespace is
    // SHARED with real applicants (lesson 2026-11-19: a glob rm -rf of an
    // upload/<id> dir deleted a real user's document). Read the probe's
    // document rows, delete each file from disk (existence-checked, path
    // must sit inside upload/<applicantId>/), THEN drop the rows.
    const docs = await db.document.findMany({
      where: { applicantId },
      select: { id: true, filePath: true },
    });
    for (const d of docs) {
      const expectedPrefix = `upload/${applicantId}/`;
      if (!d.filePath.startsWith(expectedPrefix)) {
        console.error(`skip suspicious path (not under ${expectedPrefix}):`, d.filePath);
        continue;
      }
      const abs = `/home/z/my-project/${d.filePath}`;
      try {
        await unlink(abs);
        console.log("deleted file:", d.filePath);
      } catch {
        console.log("file already absent:", d.filePath);
      }
    }
    await db.education.deleteMany({ where: { applicantId } });
    await db.training.deleteMany({ where: { applicantId } });
    await db.eligibility.deleteMany({ where: { applicantId } });
    await db.award.deleteMany({ where: { applicantId } });
    await db.workExperience.deleteMany({ where: { applicantId } });
    await db.document.deleteMany({ where: { applicantId } });
    await db.applicant.delete({ where: { id: applicantId } });
  }
  await db.emailOtp.deleteMany({ where: { email: EMAIL } });
  await db.user.delete({ where: { id: user.id } });
  console.log("deleted probe:", EMAIL, "applicantId:", applicantId);
  const users = await db.user.count();
  console.log("user count now:", users);
}

main()
  .catch((e) => { console.error("CLEANUP FAILED:", e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
