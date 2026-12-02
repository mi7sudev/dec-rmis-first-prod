// Demote legacy shell flags: applicants with isProfileComplete=true that
// fail the 7-section gate (only personal info on file) get the flag and
// submittedDate cleared — the same semantics the app's own un-mark path
// uses (PUT profile isProfileComplete:false). The pre-state DB snapshot is
// in the vault (commit 7e0291e, production-data.db.pre-demote-20261119).
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient({ datasources: { db: { url: "file:/home/z/my-project/db/production-data.db" } } });
async function main() {
  const flagged = await db.applicant.findMany({
    where: { isProfileComplete: true },
    select: { id: true, firstName: true, lastName: true, emailAddress: true, mobileNumber: true, characterReference: true },
  });
  const hasText = (v: unknown) => typeof v === "string" && v.trim() !== "";
  let demoted = 0;
  for (const a of flagged) {
    const refs = JSON.parse(a.characterReference || "[]") as { name?: string | null }[];
    const personal = Boolean(a.firstName?.trim() && a.lastName?.trim() && a.emailAddress?.trim() && a.mobileNumber?.trim() && refs.some((r) => String(r?.name ?? "").trim() !== ""));
    const [edu, work, training, elig, award, docs] = await Promise.all([
      db.education.count({ where: { applicantId: a.id } }),
      db.workExperience.count({ where: { applicantId: a.id } }),
      db.training.count({ where: { applicantId: a.id } }),
      db.eligibility.count({ where: { applicantId: a.id } }),
      db.award.count({ where: { applicantId: a.id } }),
      db.document.count({ where: { applicantId: a.id } }),
    ]);
    if (personal && edu > 0 && work > 0 && training > 0 && elig > 0 && award > 0 && docs > 0) continue;
    await db.applicant.update({ where: { id: a.id }, data: { isProfileComplete: false, submittedDate: null } });
    demoted++;
    console.log(`demoted applicant#${a.id} ${a.firstName} ${a.lastName} <${a.emailAddress ?? "?"}>`);
  }
  console.log(`flagged=${flagged.length} demoted=${demoted} kept=${flagged.length - demoted}`);
}
main().finally(() => db.$disconnect());
