import { signSession } from "../src/lib/jwt";
import { PrismaClient } from "@prisma/client";

async function main() {
  const db = new PrismaClient();
  const applicant = await db.applicant.findFirst({
    where: { firstName: "Ferdinand" },
    include: { user: true },
  });
  await db.$disconnect();
  if (!applicant?.user) throw new Error("Eric Casila user not found");
  const u = applicant.user;
  console.log(JSON.stringify({
    applicantId: applicant.id,
    token: await signSession({ id: u.id, role: "APPLICANT", email: u.email, name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username }),
  }));
}
main();
