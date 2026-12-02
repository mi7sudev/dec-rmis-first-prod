import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
await db.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS _z_write_test (id INTEGER PRIMARY KEY, at TEXT)");
await db.$executeRawUnsafe("INSERT INTO _z_write_test (at) VALUES ('now')");
const rows = await db.$queryRawUnsafe<{ c: number }[]>("SELECT count(*) as c FROM _z_write_test");
console.log("write ok, rows:", rows[0]?.c);
await db.$executeRawUnsafe("DROP TABLE _z_write_test");
console.log("dropped, db is WRITABLE");
await db.$disconnect();
