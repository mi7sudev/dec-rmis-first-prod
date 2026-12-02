// Compare JobPosting titles across both databases.
import { Database } from "bun:sqlite";

for (const p of ["db/custom.db", "db/production-data.db"]) {
  const db = new Database(p, { readonly: true });
  const rows = db
    .query(`SELECT jp.id, jp.title, jp.status, p.positionTitle FROM JobPosting jp LEFT JOIN Position p ON p.id = jp.positionId ORDER BY jp.id`)
    .all() as Record<string, unknown>[];
  console.log(`=== ${p} (${rows.length} postings) ===`);
  for (const r of rows) console.log(`#${r.id} "${r.title}" [${r.status}] pos=${r.positionTitle}`);
  db.close();
}
