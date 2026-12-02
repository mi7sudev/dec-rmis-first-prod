import { signSession } from "../src/lib/jwt";
import { PrismaClient } from "@prisma/client";

async function main() {
  const db = new PrismaClient();
  const [admin, evaluator, applicant] = await Promise.all([
    db.user.findFirst({ where: { role: "ADMIN" } }),
    db.user.findFirst({ where: { role: "EVALUATOR" } }),
    db.user.findFirst({ where: { role: "APPLICANT" } }),
  ]);
  await db.$disconnect();
  if (!admin || !evaluator || !applicant) throw new Error("missing role users in db");
  const out = {
    admin: await signSession({ id: admin.id, role: "ADMIN", email: admin.email, name: [admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.username }),
    evalr: await signSession({ id: evaluator.id, role: "EVALUATOR", email: evaluator.email, name: [evaluator.firstName, evaluator.lastName].filter(Boolean).join(" ") || evaluator.username }),
    applicant: await signSession({ id: applicant.id, role: "APPLICANT", email: applicant.email, name: [applicant.firstName, applicant.lastName].filter(Boolean).join(" ") || applicant.username }),
  };
  console.log(JSON.stringify(out));
}
main();
