// Verify the remote-door gate logic (2026-11-25 user direction) with the
// PRODUCTION posture (INTRANET_ENFORCEMENT=on, public source IP):
//   1. isIntranetRequest classifies a public IP as off-intranet;
//   2. roleMaySignRemote honors the Role row's access.remote flag —
//      4YE0NM3 true, the system tiers and unknown keys false;
//   3. the full chokepoint predicate (login / session / requireRole /
//      role-policy all share it) admits 4YE0NM3 from the public network and
//      still refuses ADMIN/EVALUATOR and a flag-less dynamic role.
// Usage: DATABASE_URL=file:.../production-data.db INTRANET_ENFORCEMENT=on NEXTAUTH_SECRET=... bun scripts/verify-remote-gate.ts
const { isIntranetRequest, roleMaySignRemote, isStaffRole } = await import("../src/lib/auth");
const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL || "file:/home/z/my-project/db/production-data.db" } },
});

function reqFromIp(ip: string): Request {
  return new Request("http://localhost:3000/api/session", {
    headers: { "x-real-ip": ip },
  });
}

let failed = 0;
function check(label: string, got: unknown, want: unknown) {
  const ok = got === want;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}  → ${String(got)}${ok ? "" : ` (want ${String(want)})`}`);
}

try {
  check("enforcement is on", (process.env.INTRANET_ENFORCEMENT || "").toLowerCase(), "on");

  // 1. Network classification (public device vs office device).
  check("isIntranetRequest(8.8.4.4) = false (public device)", isIntranetRequest(reqFromIp("8.8.4.4")), false);
  check("isIntranetRequest(21.0.0.1) = false (public IP, no CIDR)", isIntranetRequest(reqFromIp("21.0.0.1")), false);
  check("isIntranetRequest(192.168.1.50) = true (office LAN)", isIntranetRequest(reqFromIp("192.168.1.50")), true);

  // 2. The role datum — read from the live Role row.
  check("roleMaySignRemote('4YE0NM3') = true", await roleMaySignRemote("4YE0NM3"), true);
  check("roleMaySignRemote('ADMIN') = false (system tier)", await roleMaySignRemote("ADMIN"), false);
  check("roleMaySignRemote('EVALUATOR') = false (system tier)", await roleMaySignRemote("EVALUATOR"), false);
  check("roleMaySignRemote('OFFICIAL_ED') = false (flag-less dynamic)", await roleMaySignRemote("OFFICIAL_ED"), false);
  check("roleMaySignRemote('NO_SUCH_ROLE') = false (fail closed)", await roleMaySignRemote("NO_SUCH_ROLE"), false);

  // 3. The shared chokepoint predicate: staff && off-intranet && !remote → block.
  const blocked = async (role: string, ip: string) =>
    isStaffRole(role) && !isIntranetRequest(reqFromIp(ip)) && !(await roleMaySignRemote(role));

  check("chokepoint(4YE0NM3, public device) NOT blocked", await blocked("4YE0NM3", "8.8.4.4"), false);
  check("chokepoint(4YE0NM3, office LAN) NOT blocked", await blocked("4YE0NM3", "192.168.1.50"), false);
  check("chokepoint(ADMIN, public device) BLOCKED", await blocked("ADMIN", "8.8.4.4"), true);
  check("chokepoint(EVALUATOR, public device) BLOCKED", await blocked("EVALUATOR", "8.8.4.4"), true);
  check("chokepoint(OFFICIAL_ED, public device) BLOCKED", await blocked("OFFICIAL_ED", "8.8.4.4"), true);
  check("chokepoint(APPLICANT, public device) NOT blocked", await blocked("APPLICANT", "8.8.4.4"), false);

  // The stored checklist really carries the flag (what the Roles editor shows).
  const row = await db.role.findUnique({ where: { key: "4YE0NM3" }, select: { capabilities: true } });
  const caps = row ? JSON.parse(row.capabilities) as string[] : [];
  check("Role 4YE0NM3 stores access.remote", caps.includes("access.remote"), true);
  check("Role 4YE0NM3 carries the monitor set (audit.view)", caps.includes("audit.view"), true);
  check("Role 4YE0NM3 carries settings.manage", caps.includes("settings.manage"), true);

  // The account exists and is assignable (roleKeySchema fix verified upstream
  // by the successful POST /api/admin/users — re-checked here for the report).
  const user = await db.user.findUnique({ where: { username: "4ye0nM3" }, select: { username: true, email: true, role: true, blocked: true, confirmed: true, firstName: true, lastName: true } });
  console.log("ACCOUNT:", JSON.stringify(user));
} finally {
  await db.$disconnect();
}
console.log(failed === 0 ? "ALL GATE CHECKS PASSED" : `${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
