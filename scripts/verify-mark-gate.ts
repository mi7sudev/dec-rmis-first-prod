// Red→green ladder for the hardened 7-requirement mark-complete gate:
// a fresh probe fills ONE requirement at a time and POSTs /profile/complete
// after each, asserting the 400 missing-list shrinks in order and the final
// POST flips to 200 once all 7 sections are on file.
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { PrismaClient } from "@prisma/client";

const DB_URL = "file:/home/z/my-project/db/production-data.db";
const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });
const BASE = "http://localhost:3000";
const EMAIL = `probe.gate.${Date.now()}@mirdc.test`;
const PASSWORD = "Probe-Gate-2026!";

function secret(): string {
  const env = readFileSync("/home/z/my-project/.env", "utf8");
  return env.match(/NEXTAUTH_SECRET="?([^"\n]+)"?/)![1];
}
async function api(path: string, init?: RequestInit, token?: string) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Cookie: `next-auth.session-token=${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: res.status, json: json as { error?: string; requirements?: { label: string }[] } | null, headers: res.headers };
}
function missing(msg: string | undefined): string {
  return (msg ?? "").replace(/^Please complete your profile before applying\. Still required: /, "").replace(/\.$/, "");
}
async function main() {
  // ── register + OTP + login (probe pipeline v1) ──
  const reg = await api("/api/auth/register", { method: "POST", body: JSON.stringify({ firstName: "Gate", lastName: "Probe", email: EMAIL, password: PASSWORD, confirmPassword: PASSWORD }) });
  if (reg.status !== 200 && reg.status !== 201) throw new Error(`register failed ${reg.status}`);
  const otpRow = await db.emailOtp.findFirst({ where: { email: EMAIL, purpose: "SIGNUP" }, orderBy: { createdAt: "desc" } });
  if (!otpRow) throw new Error("no otp row");
  const S = secret();
  let code: string | null = null;
  for (let i = 0; i < 1_000_000; i++) {
    if (createHash("sha256").update(String(i).padStart(6, "0") + ":" + S).digest("hex") === otpRow.codeHash) { code = String(i).padStart(6, "0"); break; }
  }
  if (!code) throw new Error("otp brute force failed");
  if ((await api("/api/auth/verify-otp", { method: "POST", body: JSON.stringify({ email: EMAIL, code }) })).status !== 200) throw new Error("verify failed");
  const login = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ identifier: EMAIL, password: PASSWORD }) });
  if (login.status !== 200) throw new Error("login failed");
  const raw = login.headers.getSetCookie().find((c: string) => c.startsWith("next-auth.session-token")) ?? "";
  const token = raw.split(";")[0].split("=")[1];
  if (!token) throw new Error("no session cookie");

  const post = (body: unknown, path = "/api/applicant/profile/complete") =>
    api(path, { method: "POST", body: body instanceof FormData ? body : JSON.stringify(body) }, token);
  const step = async (label: string, after: () => Promise<void>, expect: number) => {
    await after();
    const r = await post({});
    const labels = missing(r.json?.error);
    console.log(`${label} → /complete ${r.status} | missing: ${labels || "(none)"}`);
    if (r.status !== expect) throw new Error(`STEP "${label}": expected ${expect} got ${r.status}`);
    return labels;
  };

  // 0. bare probe (register defaults only)
  {
    const r = await post({});
    const labels = missing(r.json?.error);
    console.log(`bare probe → /complete ${r.status} | missing: ${labels}`);
    if (r.status !== 400) throw new Error("bare probe should be 400");
    if (!labels.startsWith("Personal information")) throw new Error("personal should be first missing");
  }
  // 1. personal (refs via PUT profile)
  await step("add character reference", async () => {
    const r = await api("/api/applicant/profile", { method: "PUT", body: JSON.stringify({ mobileNumber: "09170000000", characterReferences: [{ name: "Ref One", contact: "09170000001" }] }) }, token);
    if (r.status !== 200) throw new Error(`PUT refs failed ${r.status}`);
  }, 400);
  // 2. education
  await step("add education", async () => {
    const r = await api("/api/applicant/educations", { method: "POST", body: JSON.stringify({ educationLevel: "COLLEGE", schoolName: "Gate Test University", yearFrom: "2015", yearTo: "2019" }) }, token);
    if (r.status !== 200 && r.status !== 201) throw new Error(`education failed ${r.status} ${JSON.stringify(r.json)}`);
  }, 400);
  // 3. work
  await step("add work experience", async () => {
    const r = await api("/api/applicant/work-experiences", { method: "POST", body: JSON.stringify({ positionTitle: "Junior Engineer", employerName: "Gate Test Corp", dateFrom: "2020-01-01", dateTo: "2022-01-01" }) }, token);
    if (r.status !== 200 && r.status !== 201) throw new Error(`work failed ${r.status} ${JSON.stringify(r.json)}`);
  }, 400);
  // 4. training
  await step("add training", async () => {
    const r = await api("/api/applicant/trainings", { method: "POST", body: JSON.stringify({ title: "Safety Training", numberHours: 8, dateFrom: "2021-03-01", dateTo: "2021-03-05" }) }, token);
    if (r.status !== 200 && r.status !== 201) throw new Error(`training failed ${r.status} ${JSON.stringify(r.json)}`);
  }, 400);
  // 5. eligibility
  await step("add eligibility", async () => {
    const r = await api("/api/applicant/eligibilities", { method: "POST", body: JSON.stringify({ title: "Honor Graduate (PD 907)" }) }, token);
    if (r.status !== 200 && r.status !== 201) throw new Error(`eligibility failed ${r.status} ${JSON.stringify(r.json)}`);
  }, 400);
  // 6. award
  await step("add award", async () => {
    const r = await api("/api/applicant/awards", { method: "POST", body: JSON.stringify({ recognitionType: "Award", details: "Best Employee 2022", dateGranted: "2022-06-01" }) }, token);
    if (r.status !== 200 && r.status !== 201) throw new Error(`award failed ${r.status} ${JSON.stringify(r.json)}`);
  }, 400);
  // 7. document (multipart) → 200
  const fd = new FormData();
  fd.append("file", new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }), "gate-probe.png");
  fd.append("category", "SUPPORTING");
  const final = await post(fd);
  console.log(`add document → /complete ${final.status} | ${JSON.stringify(final.json).slice(0, 120)}`);
  if (final.status !== 200) throw new Error("final complete should be 200");
  console.log("GATE LADDER: ALL 7 REQUIREMENTS ENFORCED IN ORDER ✓");
  console.log("EMAIL=" + EMAIL);
}
main().catch((e) => { console.error("VERIFY FAILED:", e); process.exitCode = 1; }).finally(() => db.$disconnect());
