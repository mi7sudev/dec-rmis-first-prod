// Minimal QA accounts (mirrors prisma/seed.ts upsert pattern, password123).
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const db = new PrismaClient();
const hash = await bcrypt.hash("password123", 10);
for (const a of [
  { username: "testapplicant", email: "testapplicant@mirdc.gov.ph", firstName: "Test", lastName: "Applicant", role: "APPLICANT" },
  { username: "testadmin", email: "testadmin@mirdc.gov.ph", firstName: "Test", lastName: "Admin", role: "ADMIN" },
] as const) {
  const user = await db.user.upsert({
    where: { username: a.username },
    update: { password: hash, role: a.role, blocked: false },
    create: { ...a, password: hash },
  });
  if (a.role === "APPLICANT") {
    const existing = await db.applicant.findUnique({ where: { userId: user.id } });
    if (!existing) {
      await db.applicant.create({
        data: { userId: user.id, firstName: a.firstName, lastName: a.lastName, emailAddress: a.email },
      });
    }
  }
  console.log("upserted", a.username, user.id);
}
await db.$disconnect();
