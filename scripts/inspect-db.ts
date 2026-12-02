// Inspect a SQLite database: table list + row counts (read-only).
// Usage: bun scripts/inspect-db.ts <path-to-db>
import { Database } from "bun:sqlite";

const path = process.argv[2];
if (!path) {
  console.error("Usage: bun scripts/inspect-db.ts <db-path>");
  process.exit(1);
}

const db = new Database(path, { readonly: true });
const tables = db
  .query(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma%' ORDER BY name"
  )
  .all() as { name: string }[];

for (const t of tables) {
  const n = db.query(`SELECT COUNT(*) as n FROM "${t.name}"`).get() as { n: number };
  console.log(`${t.name}: ${n.n}`);
}
db.close();
