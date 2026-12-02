// Inspect users in a SQLite DB (read-only).
// Usage: bun scripts/inspect-users.ts <db-path>
import { Database } from "bun:sqlite";

const path = process.argv[2];
if (!path) {
  console.error("Usage: bun scripts/inspect-users.ts <db-path>");
  process.exit(1);
}

const db = new Database(path, { readonly: true });
const rows = db
  .query("SELECT username, email, role, division, blocked, confirmed, createdAt FROM User ORDER BY role, username")
  .all() as Record<string, string | number>[];

console.log(`Total users: ${rows.length}\n`);
for (const r of rows) {
  console.log(
    `${String(r.role).padEnd(10)} ${String(r.username).padEnd(20)} ${String(r.email).padEnd(34)} div=${r.division ?? "-"} blocked=${r.blocked} confirmed=${r.confirmed}`
  );
}
db.close();
