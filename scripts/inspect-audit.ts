// Show recent AuditLog entries (ipAddress, action, timestamp).
// Usage: bun scripts/inspect-audit.ts <db-path> [limit]
import { Database } from "bun:sqlite";

const path = process.argv[2];
const limit = Number(process.argv[3] ?? 15);
const db = new Database(path, { readonly: true });
const rows = db
  .query(
    `SELECT action, ipAddress, userLabel, entityType, entityId, timestamp
     FROM AuditLog ORDER BY timestamp DESC LIMIT ${limit}`
  )
  .all() as Record<string, string>[];
console.log("action | ip | userLabel | entity | timestamp");
for (const r of rows) {
  console.log(`${r.action} | ${r.ipAddress} | ${r.userLabel ?? "-"} | ${r.entityType}/${r.entityId} | ${r.timestamp}`);
}
db.close();
