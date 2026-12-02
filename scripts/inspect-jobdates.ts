// Show JobPosting dates + status fields (production-data.db).
import { Database } from "bun:sqlite";
const db = new Database("db/production-data.db", { readonly: true });
const rows = db
  .query(`SELECT id, title, status, publishDate, deadlineDate, publishedAt FROM JobPosting ORDER BY id`)
  .all() as Record<string, unknown>[];
console.log("now =", new Date().toISOString());
for (const r of rows) {
  console.log(`#${r.id} [${r.status}] publish=${r.publishDate} deadline=${r.deadlineDate} publishedAt=${r.publishedAt} — ${String(r.title).slice(0, 50)}`);
}
db.close();
