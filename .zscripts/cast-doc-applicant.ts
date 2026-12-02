import { signSession } from "../src/lib/jwt";
import { PrismaClient } from "@prisma/client";
async function main() {
  const db = new PrismaClient();
  const u = await db.user.findUnique({ where: { id: "cmvjaly8s0008thrltcmpntgl" } });
  if (!u) throw new Error("user not found");
  const app = await db.applicant.findFirst({ where: { userId: u.id } });
  const docs = app ? await db.document.count({ where: { applicantId: app.id } }) : 0;
  const token = await signSession({ id: u.id, role: "APPLICANT", email: u.email, name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username });
  console.log(JSON.stringify({ name: u.username, docs, token }));
  await db.$disconnect();
}
main();
