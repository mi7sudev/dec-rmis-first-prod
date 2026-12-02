// Verification-only probe: throwaway applicant + 4 synthetic applications
// (one per pipeline stage) + a real /api/auth/login to mint a session cookie.
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const DB_URL = "file:/home/z/my-project/db/production-data.db";
const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });
const BASE = "http://localhost:3000";
const EMAIL = `probe.stepper.${Date.now()}@mirdc.test`;
const PASSWORD = "Probe-Stepper-2026!";

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const user = await db.user.create({
    data: {
      username: EMAIL.split("@")[0],
      email: EMAIL,
      password: passwordHash,
      firstName: "Step",
      lastName: "Verifier",
      role: "APPLICANT",
      confirmed: true,
      applicant: { create: { firstName: "Step", lastName: "Verifier", mobileNumber: "0917 000 0000" } },
    },
    include: { applicant: true },
  });
  const applicantId = user.applicant!.id;
  const jobs = await db.jobPosting.findMany({ orderBy: { id: "asc" }, take: 4, select: { id: true } });
  if (jobs.length < 4) throw new Error("need 4 postings, found " + jobs.length);
  const stages = ["Applied", "Under Review", "Shortlisted", "Rejected"];
  const created: number[] = [];
  for (let i = 0; i < 4; i++) {
    const app = await db.application.create({
      data: {
        applicantId,
        jobId: jobs[i].id,
        status: stages[i],
        dateApplied: new Date(Date.now() - i * 86400000),
      },
      select: { id: true },
    });
    created.push(app.id);
  }
  console.log("seeded applicant", applicantId, "applications", created.join(","));

  const login = await fetch(BASE + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: EMAIL, password: PASSWORD }),
  });
  console.log("login:", login.status);
  if (login.status !== 200) throw new Error("login failed: " + (await login.text()).slice(0, 200));
  const cookies = login.headers.getSetCookie?.() ?? [];
  const sessionCookie = cookies.find((c) => c.startsWith("next-auth.session-token"));
  if (!sessionCookie) throw new Error("no session cookie");
  const token = sessionCookie.split(";")[0].split("=")[1];
  console.log("SESSION_TOKEN=" + token);
  console.log("EMAIL=" + EMAIL);
}

main().catch((e) => { console.error("PROBE FAILED:", e); process.exitCode = 1; }).finally(() => db.$disconnect());
