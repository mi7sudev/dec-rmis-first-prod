import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const docs = await db.document.findMany({ where: { applicant: { firstName: "Eric" } }, select: { category: true, status: true, fileName: true, createdAt: true } });
console.log(JSON.stringify(docs, null, 1));
await db.$disconnect();
