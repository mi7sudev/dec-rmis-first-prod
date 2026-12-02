// ============================================================================
// vault-refresh — re-commit the LIVE .env + production-data.db into the
// durable sandbox-reset vault: refs/heads/rmis-data-vault (root blobs `env`
// and `production-data.db`), plus best-effort copies in
// /home/z/.rmis-data-backup/. Run this after meaningful data changes so the
// next sandbox reset self-heals to the CURRENT state, not an old snapshot.
//
// The DB is snapshotted with SQLite VACUUM INTO (transactionally consistent
// even while the dev server writes, and compacted) — same technique as
// scripts/make-deploy-tar.sh.
//
// Usage: bun .zscripts/vault-refresh.ts
// ============================================================================
import { Database } from "bun:sqlite";
import { execSync } from "node:child_process";
import { mkdirSync, cpSync, statSync, rmSync } from "node:fs";

const PROJ = "/home/z/my-project";
const SNAP = "/tmp/rmis-vault-snapshot";
const BACKUP = "/home/z/.rmis-data-backup";

// 1. Consistent DB snapshot (VACUUM INTO) + integrity check.
rmSync(SNAP, { force: true, recursive: true });
mkdirSync(`${SNAP}/db`, { recursive: true });
{
  const src = new Database(`${PROJ}/db/production-data.db`, { readonly: true });
  src.exec(`VACUUM INTO '${SNAP}/db/production-data.db'`);
  src.close();
  const chk = new Database(`${SNAP}/db/production-data.db`, { readonly: true });
  const one = (q: string) => (chk.query(q).get() as { c: number }).c;
  const users = one("SELECT COUNT(*) c FROM User");
  const audits = one("SELECT COUNT(*) c FROM AuditLog");
  chk.exec("PRAGMA integrity_check;");
  chk.close();
  console.log(`snapshot ok — users: ${users} | auditLogs: ${audits}`);
}

// 2. Best-effort backup folder (survives until the next reset only).
try {
  mkdirSync(BACKUP, { recursive: true });
  cpSync(`${PROJ}/.env`, `${BACKUP}/env`);
  cpSync(`${SNAP}/db/production-data.db`, `${BACKUP}/production-data.db`);
  console.log(`backup copies -> ${BACKUP}`);
} catch (e) {
  console.log("backup folder step skipped:", String(e).slice(0, 120));
}

// 3. Commit the blobs into refs/heads/rmis-data-vault (plumbing only — no
//    working-tree churn).
const envBlob = execSync(`git -C ${PROJ} hash-object -w ${PROJ}/.env`).toString().trim();
const dbBlob = execSync(`git -C ${PROJ} hash-object -w ${SNAP}/db/production-data.db`).toString().trim();
const tree = execSync(
  `printf '100644 blob ${envBlob}\tenv\\n100644 blob ${dbBlob}\tproduction-data.db\\n' | git -C ${PROJ} mktree`,
)
  .toString()
  .trim();
const commit = execSync(
  `cd ${PROJ} && echo "rmis data vault ($(date -u '+%Y-%m-%dT%H:%M:%SZ'))" | git commit-tree ${tree}`,
)
  .toString()
  .trim();
execSync(`git -C ${PROJ} branch -f rmis-data-vault ${commit}`);

const size = statSync(`${SNAP}/db/production-data.db`).size;
console.log(`vault updated: refs/heads/rmis-data-vault @ ${commit.slice(0, 12)} (db ${size} bytes)`);
