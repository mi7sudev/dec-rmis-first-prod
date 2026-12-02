// Live verification of the mark-complete gate (user QA: profile could be
// marked complete without filling sections 1-7). Proves:
//   1. PUT /api/applicant/profile { isProfileComplete: true } on an EMPTY
//      profile → 400 + missing-requirements list.
//   2. POST /api/applicant/profile/complete on an empty profile → 400.
//   3. After filling ALL 7 sections → mark → 200.
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const DB_URL = "file:/home/z/my-project/db/production-data.db";
const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });
const BASE = "http://localhost:3000";
const EMAIL = `probe.gate.${Date.now()}@mirdc.test`;
const PASSWORD = "Probe-Gate-2026!";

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
  // Seed directly (register limiter-proof)
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const user = await db.user.create({
    data: {
      username: EMAIL.split("@")[0], email: EMAIL, password: passwordHash,
      firstName: "Gate", lastName: "Probe", role: "APPLICANT", confirmed: true,
      applicant: { create: { firstName: "Gate", lastName: "Probe" } },
    },
    include: { applicant: true },
  });
  const applicantId = user.applicant!.id;
  console.log("seeded applicant", applicantId);

  const login = await api("/api/auth/login", {
    method: "POST", body: JSON.stringify({ identifier: EMAIL, password: PASSWORD }),
  });
  const token = (login.headers.getSetCookie?.() ?? [])
    .find((c) => c.startsWith("next-auth.session-token"))?.split(";")[0].split("=")[1];
  if (!token) throw new Error("no session token");
  const auth = { Cookie: `next-auth.session-token=${token}` };

  // 1. Mark complete on EMPTY profile → expect 400 + missing list
  const emptyPut = await api("/api/applicant/profile", {
    method: "PUT", headers: auth, body: JSON.stringify({ isProfileComplete: true }),
  });
  console.log("\n[1] PUT mark-complete on EMPTY profile:", emptyPut.status);
  console.log("    ", JSON.stringify(emptyPut.json)?.slice(0, 420));

  // 2. /profile/complete on empty → expect 400
  const emptyComplete = await api("/api/applicant/profile/complete", {
    method: "POST", headers: auth, body: JSON.stringify({ isProfileComplete: true }),
  });
  console.log("[2] POST /profile/complete on EMPTY:", emptyComplete.status);
  console.log("    ", JSON.stringify(emptyComplete.json)?.slice(0, 300));

  // 3. Fill ALL 7 sections then mark → expect 200
  await api("/api/applicant/profile", {
    method: "PUT", headers: auth,
    body: JSON.stringify({
      firstName: "Gate", lastName: "Probe", emailAddress: EMAIL,
      mobileNumber: "09170000001",
      characterReferences: [{ name: "Ref One", title: "Lead", company: "Acme", contact: "09171112222" }],
    }),
  });
  const S = (p: string, body: unknown) =>
    api(p, { method: "POST", headers: auth, body: JSON.stringify(body) });
  await S("/api/applicant/educations", { schoolName: "UP Diliman", degree: "BS", course: "CS", yearFrom: "2014", yearTo: "2018" });
  await S("/api/applicant/work-experiences", { positionTitle: "Engineer", employerName: "Acme", dateFrom: "2018-07-01", dateTo: "2022-08-31" });
  await S("/api/applicant/trainings", { title: "Safety Training", numberHours: 24, dateFrom: "2019-03-01", dateTo: "2019-03-05" });
  await S("/api/applicant/eligibilities", { title: "Civil Service Professional", rating: "85", examDate: "2019-06-02" });
  await S("/api/applicant/awards", { recognitionType: "Excellence", scope: "National", details: "Top performer" });
  // Documents: an upload requires a file — simulate the doc row the same way
  // the upload endpoint would create it (multipart flow is covered by UI QA;
  // for the gate math any document row counts).
  await db.document.create({
    data: {
      applicantId, category: "CERTIFICATE", fileName: "cert.pdf",
      originalName: "cert.pdf", mimeType: "application/pdf",
      filePath: "/uploads/probe/cert.pdf", size: 1024,
    },
  });

  const filledPut = await api("/api/applicant/profile", {
    method: "PUT", headers: auth, body: JSON.stringify({ isProfileComplete: true }),
  });
  console.log("[3] PUT mark-complete after ALL 7 sections:", filledPut.status);
  if (filledPut.status !== 200) console.log("    ", JSON.stringify(filledPut.json)?.slice(0, 420));

  const row = await db.applicant.findUnique({
    where: { id: applicantId }, select: { isProfileComplete: true, submittedDate: true },
  });
  console.log("    DB flag now:", JSON.stringify(row));
}

main()
  .catch((e) => { console.error("VERIFY FAILED:", e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
