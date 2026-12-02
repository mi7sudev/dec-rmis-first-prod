import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const docs = await db.document.findMany({ where: { applicant: { firstName: "Jean" } }, select: { category: true, status: true } });
console.log("jean docs:", JSON.stringify(docs));
await db.$disconnect();
