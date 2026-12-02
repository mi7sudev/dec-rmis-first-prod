// Fill ALL 7 profile sections for the session in $SESSION_TOKEN (or argv[2])
// — used to reach the "ready to mark complete" state for UI QA.
import { PrismaClient } from "@prisma/client";

const DB_URL = "file:/home/z/my-project/db/production-data.db";
const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });
const BASE = "http://localhost:3000";
const token = process.argv[2] ?? process.env.SESSION_TOKEN;
if (!token) throw new Error("usage: bun run scripts/probe-fill.ts <SESSION_TOKEN>");

async function api(path: string, init?: RequestInit) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { "Content-Type": "application/json", Cookie: `next-auth.session-token=${token}`, ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: res.status, json };
}

async function main() {
  const profile = (await api("/api/applicant/profile")).json as { id: number; email: string };
  const applicantId = profile.id;
  console.log("filling applicant", applicantId);

  const put = await api("/api/applicant/profile", {
    method: "PUT",
    body: JSON.stringify({
      firstName: "Seeded", lastName: "Probe", emailAddress: profile.email ?? "probe.fill@mirdc.test",
      mobileNumber: "09170000002",
      characterReferences: [{ name: "Ref One", title: "Lead", company: "Acme", contact: "09171112222" }],
    }),
  });
  console.log("personal:", put.status);
  const S = (p: string, body: unknown) => api(p, { method: "POST", body: JSON.stringify(body) });
  console.log("education:", (await S("/api/applicant/educations", { schoolName: "UP Diliman", degree: "BS", course: "Computer Science", yearFrom: "2014", yearTo: "2018" })).status);
  console.log("work:", (await S("/api/applicant/work-experiences", { positionTitle: "Software Engineer", employerName: "Acme Corp", dateFrom: "2018-07-01", dateTo: "2022-08-31" })).status);
  console.log("training:", (await S("/api/applicant/trainings", { title: "Data Privacy Seminar", numberHours: 16, dateFrom: "2019-03-01", dateTo: "2019-03-02" })).status);
  console.log("eligibility:", (await S("/api/applicant/eligibilities", { title: "Civil Service Professional", rating: "88", examDate: "2019-06-02" })).status);
  console.log("awards:", (await S("/api/applicant/awards", { recognitionType: "Employee of the Year", scope: "Company", details: "Outstanding performance" })).status);
  const docCount = await db.document.count({ where: { applicantId } });
  if (docCount === 0) {
    await db.document.create({
      data: {
        applicantId, category: "CERTIFICATE", fileName: "cert-probe.pdf",
        originalName: "cert-probe.pdf", mimeType: "application/pdf",
        filePath: `upload/${applicantId}/cert-probe.pdf`, size: 1024,
      },
    });
    console.log("document row created");
  } else {
    console.log("document rows already:", docCount);
  }
}

main()
  .catch((e) => { console.error("FILL FAILED:", e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
