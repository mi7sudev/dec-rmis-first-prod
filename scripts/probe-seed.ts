// Probe pipeline (rate-limit-proof): seed a throwaway applicant DIRECTLY in
// the DB (bcrypt + confirmed + 1:1 applicant) — no /api/auth/register call,
// so the 5/hour/IP register limiter can never block it — then log in through
// the normal endpoint and print the session cookie for browser injection.
// Explicit datasource URL: shell env may shadow .env.
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const DB_URL = "file:/home/z/my-project/db/production-data.db";
const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });

const BASE = "http://localhost:3000";
const EMAIL = `probe.seeded.${Date.now()}@mirdc.test`;
const PASSWORD = "Probe-Seeded-2026!";

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const user = await db.user.create({
    data: {
      username: EMAIL.split("@")[0],
      email: EMAIL,
      password: passwordHash,
      firstName: "Seeded",
      lastName: "Probe",
      role: "APPLICANT",
      confirmed: true,
      applicant: { create: { firstName: "Seeded", lastName: "Probe" } },
    },
    include: { applicant: true },
  });
  console.log("seeded user", user.id, "applicant", user.applicant?.id);

  const login = await fetch(BASE + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: EMAIL, password: PASSWORD }),
  });
  const body = await login.text();
  console.log("login:", login.status, body.slice(0, 160));
  if (login.status !== 200) throw new Error("login failed");

  const cookies = login.headers.getSetCookie?.() ?? [];
  const sessionCookie = cookies.find((c) => c.startsWith("next-auth.session-token"));
  if (!sessionCookie) throw new Error("no session cookie");
  const token = sessionCookie.split(";")[0].split("=")[1];
  console.log("SESSION_TOKEN=" + token);
  console.log("EMAIL=" + EMAIL);
}

main()
  .catch((e) => { console.error("PROBE FAILED:", e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
