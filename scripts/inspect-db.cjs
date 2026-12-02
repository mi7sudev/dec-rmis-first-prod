const Database = require('better-sqlite3');
const path = process.argv[2];
const db = new Database(path, { readonly: true });
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma%' ORDER BY name").all();
for (const t of tables) {
  const c = db.prepare(`SELECT COUNT(*) as n FROM "${t.name}"`).get().n;
  console.log(`${t.name}: ${c}`);
}
db.close();
