// Reusable probe pipeline: register a throwaway applicant, brute-force the
// email OTP offline (sha256(code + ":" + NEXTAUTH_SECRET)), verify, and log
// in — printing the session cookie for browser injection.
// Explicit datasource URL: shell env may shadow .env (lesson from the
// deadline fix).
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { PrismaClient } from "@prisma/client";

const DB_URL = "file:/home/z/my-project/db/production-data.db";
const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });

const BASE = "http://localhost:3000";
const EMAIL = `probe.styling.${Date.now()}@mirdc.test`;
const PASSWORD = "Probe-Styling-2026!";

function secret(): string {
  const env = readFileSync("/home/z/my-project/.env", "utf8");
  const m = env.match(/NEXTAUTH_SECRET="?([^"\n]+)"?/);
  if (!m) throw new Error("NEXTAUTH_SECRET not found in .env");
  return m[1];
}

async function api(path: string, init?: RequestInit) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: res.status, json, headers: res.headers };
}

async function main() {
  const secretValue = secret();

  // 1. Register
  const reg = await api("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      firstName: "Styling",
      lastName: "Probe",
      email: EMAIL,
      password: PASSWORD,
      confirmPassword: PASSWORD,
    }),
  });
  console.log("register:", reg.status, JSON.stringify(reg.json)?.slice(0, 200));
  if (reg.status !== 200 && reg.status !== 201) throw new Error("register failed");

  // 2. Read OTP hash straight from the DB
  const otpRow = await db.emailOtp.findFirst({
    where: { email: EMAIL, purpose: "SIGNUP" },
    orderBy: { createdAt: "desc" },
  });
  if (!otpRow) throw new Error("no otp row");
  console.log("otp hash:", otpRow.codeHash.slice(0, 16) + "…");

  // 3. Brute force the 6-digit code offline (10^6 worst case, ~230 ms)
  let code: string | null = null;
  for (let i = 0; i < 1_000_000; i++) {
    const candidate = String(i).padStart(6, "0");
    if (createHash("sha256").update(candidate + ":" + secretValue).digest("hex") === otpRow.codeHash) {
      code = candidate;
      break;
    }
  }
  if (!code) throw new Error("otp brute force failed");
  console.log("otp code:", code);

  // 4. Verify
  const ver = await api("/api/auth/verify-otp", {
    method: "POST",
    body: JSON.stringify({ email: EMAIL, code }),
  });
  console.log("verify:", ver.status, JSON.stringify(ver.json)?.slice(0, 160));
  if (ver.status !== 200) throw new Error("verify failed");

  // 5. Login → capture session cookie
  const login = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: EMAIL, password: PASSWORD }),
  });
  console.log("login:", login.status, JSON.stringify(login.json)?.slice(0, 160));
  if (login.status !== 200) throw new Error("login failed");

  const cookies = login.headers.getSetCookie?.() ?? [];
  const sessionCookie = cookies.find((c) => c.startsWith("next-auth.session-token"));
  if (!sessionCookie) throw new Error("no session cookie");
  const token = sessionCookie.split(";")[0].split("=")[1];
  console.log("SESSION_TOKEN=" + token);
  console.log("EMAIL=" + EMAIL);

  // 6. Complete the profile minimally so the apply gate is open and the
  //    home page renders at 100% (ring + rail render fine either way).
  const completeRes = await api("/api/applicant/profile", {
    method: "PUT",
    headers: { Cookie: `next-auth.session-token=${token}` },
    body: JSON.stringify({
      firstName: "Styling",
      lastName: "Probe",
      mobileNumber: "09170000000",
      sex: "MALE",
      civilStatus: "SINGLE",
      birthDate: "1996-04-12",
      // address fields the serializer expects
      houseNumber: "12",
      street: "Test St",
      barangay: "Brgy. Sample",
      cityMunicipality: "Taguig City",
      province: "Metro Manila",
      zipCode: "1630",
    }),
  });
  console.log("profile:", completeRes.status);
  const compRes = await api("/api/applicant/profile/complete", {
    method: "POST",
    headers: { Cookie: `next-auth.session-token=${token}` },
    body: JSON.stringify({ isProfileComplete: true }),
  });
  console.log("complete:", compRes.status);
}

main()
  .catch((e) => { console.error("PROBE FAILED:", e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
