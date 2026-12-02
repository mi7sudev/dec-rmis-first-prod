import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const apps = await db.applicant.findMany({ where: { firstName: { contains: "Clarence" } }, select: { id: true, firstName: true, lastName: true, userId: true, user: { select: { id: true, email: true } } } });
console.log(JSON.stringify(apps, null, 1));
await db.$disconnect();
