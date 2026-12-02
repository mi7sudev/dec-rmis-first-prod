// QA harness: add / remove / list BlockedIp rows (direct DB write).
// Usage:
//   bun scripts/block-ip.ts add <ip> [reason] [expiresInMinutes]
//   bun scripts/block-ip.ts remove <ip>
//   bun scripts/block-ip.ts list
import { Database } from "bun:sqlite";

const [cmd, ip, reason, mins] = process.argv.slice(2);
const DB = new (await import("bun:sqlite")).Database(
  new URL("../db/production-data.db", import.meta.url).pathname
);
const now = new Date().toISOString();

if (cmd === "add") {
  const expiresAt = mins ? new Date(Date.now() + Number(mins) * 60000).toISOString() : null;
  DB.run(
    `INSERT INTO BlockedIp (ip, reason, createdBy, createdAt, expiresAt)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(ip) DO UPDATE SET reason=excluded.reason, createdBy=excluded.createdBy, expiresAt=excluded.expiresAt`,
    [ip, reason ?? "QA blocked-state verification", "qa-verify", now, expiresAt]
  );
  console.log(`blocked ${ip}${expiresAt ? ` until ${expiresAt}` : " (permanent)"}`);
} else if (cmd === "remove") {
  DB.run(`DELETE FROM BlockedIp WHERE ip = ?`, [ip]);
  console.log(`unblocked ${ip}`);
} else {
  const rows = DB.query(`SELECT ip, reason, createdBy, createdAt, expiresAt FROM BlockedIp`).all();
  console.log(JSON.stringify(rows, null, 2));
}
DB.close();
