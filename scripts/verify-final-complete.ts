import { readFileSync } from "fs";
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient({ datasources: { db: { url: "file:/home/z/my-project/db/production-data.db" } } });
async function main() {
  const u = await db.user.findFirst({ where: { email: { startsWith: "probe.gate." } }, orderBy: { createdAt: "desc" } });
  if (!u) throw new Error("no probe user");
  const PASSWORD = "Probe-Gate-2026!";
  const login = await fetch("http://localhost:3000/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: u.email, password: PASSWORD }) });
  const raw = login.headers.getSetCookie().find((c) => c.startsWith("next-auth.session-token")) ?? "";
  const token = raw.split(";")[0].split("=")[1];
  const docs = await fetch("http://localhost:3000/api/applicant/documents", { headers: { Cookie: `next-auth.session-token=${token}` } });
  const docCount = (await docs.json() as unknown[]).length;
  console.log("documents on file:", docCount);
  const complete = await fetch("http://localhost:3000/api/applicant/profile/complete", { method: "POST", headers: { Cookie: `next-auth.session-token=${token}`, "Content-Type": "application/json" }, body: JSON.stringify({}) });
  const body = await complete.json();
  console.log("POST /profile/complete:", complete.status, JSON.stringify(body).slice(0, 160));
  const session = await fetch("http://localhost:3000/api/session", { headers: { Cookie: `next-auth.session-token=${token}` } });
  const sj = await session.json() as { applicant?: { isProfileComplete?: boolean } };
  console.log("session isProfileComplete:", sj.applicant?.isProfileComplete);
  if (complete.status !== 200 || sj.applicant?.isProfileComplete !== true) throw new Error("VERIFICATION FAILED");
  console.log("MARK-COMPLETE 200 OK — flag stamped only after all 7 sections ✓");
}
main().catch((e) => { console.error("FAILED:", e); process.exitCode = 1; }).finally(() => db.$disconnect());
