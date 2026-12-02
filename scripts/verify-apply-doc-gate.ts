// Apply-gate ladder for the documentary requirements: with the profile
// complete but only a SUPPORTING doc on file, POST /jobs/apply must 400
// with the documentary missing list; after uploading the 6 required
// categories the documentary error must be GONE (MQR or success follows).
import { readFileSync } from "fs";
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient({ datasources: { db: { url: "file:/home/z/my-project/db/production-data.db" } } });
const PASSWORD = "Probe-Gate-2026!";
function png() {
  return new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" });
}
async function main() {
  const u = await db.user.findFirst({ where: { email: { startsWith: "probe.gate." } }, orderBy: { createdAt: "desc" } });
  if (!u) throw new Error("no probe user");
  console.log("probe:", u.email);
  const login = await fetch("http://localhost:3000/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: u.email, password: PASSWORD }) });
  const raw = login.headers.getSetCookie().find((c) => c.startsWith("next-auth.session-token")) ?? "";
  const token = raw.split(";")[0].split("=")[1];
  if (!token) throw new Error("login failed");

  const H = { Cookie: `next-auth.session-token=${token}` };
  const upload = async (category: string) => {
    const fd = new FormData();
    fd.append("file", png(), `${category.toLowerCase()}.png`);
    fd.append("category", category);
    const r = await fetch("http://localhost:3000/api/applicant/documents", { method: "POST", headers: H, body: fd });
    return r.status;
  };
  const apply = async () => {
    const r = await fetch("http://localhost:3000/api/jobs/apply", { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ jobId: 1 }) });
    const j = await r.json() as { error?: string };
    return { status: r.status, error: j.error ?? "(no error)" };
  };

  // 0. complete the profile (6 sections done by the ladder; add the doc now)
  const up0 = await upload("SUPPORTING");
  const complete = await fetch("http://localhost:3000/api/applicant/profile/complete", { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({}) });
  console.log("doc upload:", up0, "| /complete:", complete.status);

  // 1. apply with ZERO documentary docs → 400 documentary gate
  const blocked = await apply();
  console.log("apply (no documentary docs):", blocked.status, "|", blocked.error.slice(0, 180));
  if (blocked.status !== 400 || !blocked.error.startsWith("Please upload the required supporting documents")) {
    throw new Error("documentary gate did not block");
  }

  // 2. upload the 6 required categories → gate opens
  const CATS = ["PDS", "APPLICATION_LETTER", "EDUCATION", "ELIGIBILITY", "WORK_EXPERIENCE", "PERFORMANCE_EVALUATION"];
  for (const c of CATS) {
    const s = await upload(c);
    if (s !== 200 && s !== 201) throw new Error(`upload ${c} failed ${s}`);
  }
  const open = await apply();
  console.log("apply (all 6 on file):", open.status, "|", open.error.slice(0, 180));
  if (open.status === 400 && open.error.startsWith("Please upload the required supporting documents")) {
    throw new Error("documentary gate STILL blocking after uploads");
  }
  console.log("DOCUMENTARY APPLY GATE: blocks incomplete, opens when complete ✓");
}
main().catch((e) => { console.error("VERIFY FAILED:", e); process.exitCode = 1; }).finally(() => db.$disconnect());
