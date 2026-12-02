import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const docs = await db.document.findMany({ where: { applicant: { firstName: "Jirel" } }, select: { category: true, status: true } });
console.log("jirel docs:", JSON.stringify(docs));
await db.$disconnect();
