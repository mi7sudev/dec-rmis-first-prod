import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const apps = await db.applicant.findMany({ take: 6, orderBy: { createdAt: "asc" }, select: { id: true, firstName: true, lastName: true, userId: true, documents: { select: { category: true, status: true }, take: 3 } } });
for (const a of apps) console.log(a.id, a.firstName, a.lastName, a.userId ?? "nouser", JSON.stringify(a.documents.map(d => d.category + ":" + d.status)));
await db.$disconnect();
