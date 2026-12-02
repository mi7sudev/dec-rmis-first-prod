import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const apps = await db.applicant.findMany({
  where: { documents: { none: {} } },
  take: 4,
  select: { id: true, firstName: true, lastName: true, userId: true },
});
for (const a of apps) console.log(a.id, a.firstName, a.lastName, a.userId ? "hasuser" : "nouser");
await db.$disconnect();
