// ============================================================================
// Seed a realistic attack battery into the audit log — mirrors the REAL
// evidence from the production incident screenshots (2026-11): a datacenter
// origin (206.238.68.215 — Singapore, Tcloudnet) credential-guessing the
// admin door on the public applicant side and uploading payload-probe
// documents, plus the SQLi string in the sign-in form.
//
// Sandbox-only (scripts/): makes the security surface verifiable against the
// exact shapes the production log carries. Idempotent — wipes its own rows
// (userLabel "ptri.picts …" replay set) before inserting.
// ============================================================================

import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL ?? "file:/home/z/my-project/db/production-data.db";
const db = new PrismaClient({ datasources: { db: { url } } });

const ATTACK_IP = "206.238.68.215";
const ATTACK_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const MARKER = "ptri.picts";
const mins = (n: number) => new Date(Date.now() - n * 60_000); // n minutes ago

type Row = {
  minsAgo: number;
  userLabel: string;
  userRole: string;
  action: string;
  entityType?: string;
  entityId?: string;
  description: string;
  userAgent?: string;
};

const rows: Row[] = [
  // Credential-stuffing run — 10 failures / 7 identifiers in ~18 minutes
  { minsAgo: 90, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "admin"', userAgent: ATTACK_UA },
  { minsAgo: 88, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "admin@mirdc.dost.gov.ph"', userAgent: ATTACK_UA },
  { minsAgo: 86, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "administrator"', userAgent: ATTACK_UA },
  { minsAgo: 84, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "mis"', userAgent: ATTACK_UA },
  { minsAgo: 82, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: `Failed sign-in attempt for "' OR 1=1--"`, userAgent: ATTACK_UA },
  { minsAgo: 80, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: `Failed sign-in attempt for "' OR ''='`, userAgent: ATTACK_UA },
  { minsAgo: 78, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "evaluator"', userAgent: ATTACK_UA },
  { minsAgo: 76, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "hr_admin"', userAgent: ATTACK_UA },
  { minsAgo: 74, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "root"', userAgent: ATTACK_UA },
  { minsAgo: 72, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "mis.admin"', userAgent: ATTACK_UA },

  // Staff door from the public internet — critical by design
  { minsAgo: 70, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_BLOCKED_EXTERNAL", description: 'Staff sign-in blocked: external network for "admin"', userAgent: ATTACK_UA },
  { minsAgo: 68, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_UNVERIFIED", description: 'Sign-in blocked: email not yet verified for "rmis.test.a1z"', userAgent: ATTACK_UA },

  // Reset-door abuse
  { minsAgo: 100, userLabel: "System", userRole: "SYSTEM", action: "PASSWORD_RESET_REQUESTED", description: 'Password reset link requested for hr.manager@mirdc.dost.gov.ph', userAgent: ATTACK_UA },
  { minsAgo: 99, userLabel: "System", userRole: "SYSTEM", action: "PASSWORD_RESET_REQUESTED", description: 'Password reset link requested for finance@mirdc.dost.gov.ph', userAgent: ATTACK_UA },
  { minsAgo: 98, userLabel: "System", userRole: "SYSTEM", action: "PASSWORD_RESET_REQUESTED", description: 'Password reset link requested for director@mirdc.dost.gov.ph', userAgent: ATTACK_UA },
  { minsAgo: 97, userLabel: "System", userRole: "SYSTEM", action: "PASSWORD_RESET_REQUESTED", description: 'Password reset link requested for admin@mirdc.dost.gov.ph', userAgent: ATTACK_UA },
  { minsAgo: 96, userLabel: "System", userRole: "SYSTEM", action: "PASSWORD_RESET_REQUESTED", description: 'Password reset link requested for mis@mirdc.dost.gov.ph', userAgent: ATTACK_UA },

  // Brute force — 6 admin failures in 10 minutes, scripted tooling (curl):
  // fires BRUTE_FORCE and BOT_TRAFFIC together
  { minsAgo: 50, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "admin"', userAgent: "curl/8.5.0" },
  { minsAgo: 48, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "admin"', userAgent: "curl/8.5.0" },
  { minsAgo: 46, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "admin"', userAgent: "curl/8.5.0" },
  { minsAgo: 44, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "admin"', userAgent: "curl/8.5.0" },
  { minsAgo: 42, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "admin"', userAgent: "curl/8.5.0" },
  { minsAgo: 40, userLabel: "System", userRole: "SYSTEM", action: "LOGIN_FAILED", description: 'Failed sign-in attempt for "admin"', userAgent: "curl/8.5.0" },

  // Suspicious success — the "they got in" signal, right after the burst
  { minsAgo: 38, userLabel: "admin (admin@mirdc.dost.gov.ph)", userRole: "ADMIN", action: "LOGIN_SUCCESS", description: "Signed in", userAgent: ATTACK_UA },

  // Payload-probe document uploads (the pentest filename battery, 7d strip)
  { minsAgo: 2640, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_UPLOADED", entityType: "document", entityId: "seed-att-1", description: 'Uploaded PDS document "zipslip.xlsx" (1240 bytes)', userAgent: ATTACK_UA },
  { minsAgo: 2580, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_UPLOADED", entityType: "document", entityId: "seed-att-2", description: 'Uploaded PDS document "xxe_doc.docx" (988 bytes)', userAgent: ATTACK_UA },
  { minsAgo: 2520, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_UPLOADED", entityType: "document", entityId: "seed-att-3", description: 'Uploaded PDS document "try_$(id).xlsx" (5757 bytes)', userAgent: ATTACK_UA },
  { minsAgo: 2460, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_UPLOADED", entityType: "document", entityId: "seed-att-4", description: `Uploaded PDS document "try' sleep 5'.xlsx" (5757 bytes)`, userAgent: ATTACK_UA },
  { minsAgo: 2400, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_UPLOADED", entityType: "document", entityId: "seed-att-5", description: 'Uploaded PDS document "crlfX-Injected:1.xlsx" (1264 bytes)', userAgent: ATTACK_UA },
  { minsAgo: 2340, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_UPLOADED", entityType: "document", entityId: "seed-att-6", description: 'Uploaded PDS document "billion.xlsx" (1260 bytes)', userAgent: ATTACK_UA },
  { minsAgo: 2280, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_UPLOADED", entityType: "document", entityId: "seed-att-7", description: 'Uploaded PDS document "e_passwd.xlsx" (1204 bytes)', userAgent: ATTACK_UA },
  { minsAgo: 2220, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_UPLOADED", entityType: "document", entityId: "seed-att-8", description: 'Uploaded PDS document "e_environ.xlsx" (1204 bytes)', userAgent: ATTACK_UA },
  { minsAgo: 2160, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_DELETED", entityType: "document", entityId: "seed-att-9", description: 'Deleted PDS document "zipslip.xlsx"', userAgent: ATTACK_UA },
  { minsAgo: 2100, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_UPLOADED", entityType: "document", entityId: "seed-att-10", description: 'Uploaded PDS document "deepnest.xlsx" (1875 bytes)', userAgent: ATTACK_UA },
  { minsAgo: 1440, userLabel: `${MARKER} (${MARKER}@ptri.dost.gov.ph)`, userRole: "APPLICANT", action: "DOCUMENT_UPLOADED", entityType: "document", entityId: "seed-att-11", description: 'Uploaded PDS document "malformed.xlsx" (2153 bytes)', userAgent: ATTACK_UA },
];

async function main() {
  // Wipe the previous replay set (idempotent re-runs).
  await db.auditLog.deleteMany({
    where: {
      OR: [
        { userLabel: { contains: MARKER }, action: { in: ["DOCUMENT_UPLOADED", "DOCUMENT_DELETED"] } },
        { userRole: "SYSTEM", action: { in: ["LOGIN_FAILED", "LOGIN_BLOCKED_EXTERNAL", "LOGIN_UNVERIFIED", "PASSWORD_RESET_REQUESTED"] }, ipAddress: ATTACK_IP },
        { userRole: "ADMIN", action: "LOGIN_SUCCESS", ipAddress: ATTACK_IP },
      ],
    },
  });

  for (const r of rows) {
    await db.auditLog.create({
      data: {
        timestamp: mins(r.minsAgo),
        userId: null,
        userLabel: r.userLabel,
        userRole: r.userRole,
        action: r.action,
        entityType: r.entityType ?? null,
        entityId: r.entityId ?? null,
        description: r.description,
        ipAddress: ATTACK_IP,
        userAgent: r.userAgent ?? null,
      },
    });
  }
  console.log(`Seeded ${rows.length} attack-battery rows from ${ATTACK_IP}.`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
