// Remove the Document row orphaned by the probe-cleanup mistake: row
// 0b993e5e (applicant 13, "Initial RMIS Minutes of Meeting.docx") pointed
// at upload/13/6d3dbc37717a44a2ac435a4125b096a6.docx, which was deleted
// alongside the gate-probe dirs on 2026-11-19. The row referenced no file,
// so it falsely satisfied the documents requirement; the original file
// must be re-uploaded by the applicant (it lives on the uploader's machine).
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient({ datasources: { db: { url: "file:/home/z/my-project/db/production-data.db" } } });
async function main() {
  const id = "0b993e5e-ad45-4440-a3b6-bd3d84943651";
  const row = await db.document.findUnique({ where: { id } });
  if (!row) { console.log("row already gone"); return; }
  if (row.applicantId !== 13 || !row.filePath.startsWith("upload/13/")) throw new Error("unexpected row — refusing");
  await db.document.delete({ where: { id } });
  console.log("removed orphan row:", JSON.stringify({ id, applicantId: row.applicantId, originalName: row.originalName, filePath: row.filePath, createdAt: row.createdAt }));
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
