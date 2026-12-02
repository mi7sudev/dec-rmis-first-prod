import { PrismaClient } from "@prisma/client";
const db = new PrismaClient({ datasources: { db: { url: "file:/home/z/my-project/db/production-data.db" } } });
async function main() {
  const counts = await db.user.groupBy({ by: ["role"], _count: { _all: true } });
  console.log(counts.map((c) => `${c.role}: ${c._count._all}`).join("\n"));
  const ev = await db.user.findFirst({ where: { role: "EVALUATOR" } });
  if (ev) {
    const { signSession } = await import("../src/lib/jwt");
    const token = await signSession({ id: ev.id, role: "EVALUATOR", email: ev.email, name: [ev.firstName, ev.lastName].filter(Boolean).join(" ") || ev.username });
    console.log("EVAL_TOKEN=" + token);
  }
}
main().finally(() => db.$disconnect());
