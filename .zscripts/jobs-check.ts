import { Database } from "bun:sqlite";
const db = new Database("/home/z/my-project/db/production-data.db", { readonly: true });
const t = db.query(`SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`).all() as any[];
for (const { name } of t) {
  const c = (db.query(`SELECT COUNT(*) as n FROM "${name}"`).get() as any).n;
  console.log(`${name}: ${c}`);
}
