#!/usr/bin/env bash
# Build the RMIS deploy .tar (same lineage as the Nov-03 bundle:
# app source + configs + scripts + production db; NO node_modules/.next/.git,
# NO upload/, NO download/, NO dev/tooling runtime artifacts).
#
# DB file: pass DB_BASENAME to archive a different SQLite file (the sandbox
# dev database is db/custom.db; the live replica keeps db/production-data.db).
set -euo pipefail

PROJ=/home/z/my-project
DB_BASENAME="${DB_BASENAME:-production-data.db}"
STAMP=$(date "+%Y%m%d-%H%M")
OUT="/tmp/rmis-prod-deploy-${STAMP}.tar"
SNAP=/tmp/rmis-tar-snapshot

# 1. Snapshot the live SQLite db so the archive is a consistent copy even
#    while the dev server is running. VACUUM INTO takes a transactionally
#    consistent snapshot (no cp-vs-checkpoint race, includes WAL contents,
#    and compacts). Then self-verify: open the snapshot and report counts.
rm -rf "$SNAP"
mkdir -p "$SNAP/db"
bun -e "
const { Database } = require('bun:sqlite');
const src = new Database('$PROJ/db/$DB_BASENAME', { readonly: true });
src.exec(\"VACUUM INTO '$SNAP/db/$DB_BASENAME'\");
src.close();
const chk = new Database('$SNAP/db/$DB_BASENAME', { readonly: true });
const one = (q) => chk.query(q).get().c;
console.log('snapshot ok — users:', one('SELECT COUNT(*) c FROM User'),
  '| applicants:', one('SELECT COUNT(*) c FROM Applicant'),
  '| applications:', one('SELECT COUNT(*) c FROM Application'),
  '| auditLogs:', one('SELECT COUNT(*) c FROM AuditLog'));
chk.exec('PRAGMA integrity_check;');
chk.close();
"

# 1b. Snapshot mini-services WITHOUT runtime artifacts (node_modules,
#     *.log) — the deployer runs `bun install` inside audit-hub on the
#     server (DEPLOY-NOTES.txt step 5b). cp-then-prune auto-adapts when
#     new services/files are added.
cp -r "$PROJ/mini-services" "$SNAP/mini-services"
rm -rf "$SNAP"/mini-services/*/node_modules "$SNAP"/mini-services/*/*.log "$SNAP"/mini-services/*/.cache

# 2. Pack: explicit top-level list (Nov-03 set + v4.8 additions
#    STATE-MACHINES.md / DEPLOYMENT-TEST-INSTANCE.md / tests;
#    db and mini-services come from the clean snapshot; .zscripts ships
#    but without its dev-daemon runtime artifacts).
tar -cf "$OUT" \
  --exclude='.zscripts/dev.log' \
  --exclude='.zscripts/dev.pid' \
  --exclude='.zscripts/*.log' \
  --exclude='.zscripts/*.png' \
  -C "$PROJ" \
  ./.env \
  ./.gitignore \
  ./.workbuddy-ai \
  ./.zscripts \
  ./AGENTS.md \
  ./Caddyfile \
  ./DEPLOY-NOTES.txt \
  ./DEPLOYMENT-TEST-INSTANCE.md \
  ./DEPLOYMENT.md \
  ./GLOSSARY.md \
  ./README.md \
  ./RELEASE-NOTES.md \
  ./RUN-ME-FIRST.txt \
  ./STATE-MACHINES.md \
  ./bun.lock \
  ./components.json \
  ./db-check.ts \
  ./db-schema.txt \
  ./deploy \
  ./design-review.html \
  ./eslint.config.mjs \
  ./examples \
  ./next-env.d.ts \
  ./next.config.ts \
  ./package-lock.json \
  ./package.json \
  ./postcss.config.mjs \
  ./prisma \
  ./public \
  ./scripts \
  ./src \
  ./tailwind.config.ts \
  ./tests \
  ./tsconfig.json \
  ./worklog.md \
  -C "$SNAP" ./db/$DB_BASENAME \
  -C "$SNAP" ./mini-services

# 3. Place the archive where the user asked (project root) + a copy in download/.
mv "$OUT" "$PROJ/rmis-prod-deploy-${STAMP}.tar"
cp "$PROJ/rmis-prod-deploy-${STAMP}.tar" "$PROJ/download/rmis-prod-deploy-${STAMP}.tar"

# 4. Sanity report.
echo "BUNDLE: rmis-prod-deploy-${STAMP}.tar"
ls -la "$PROJ/rmis-prod-deploy-${STAMP}.tar" "$PROJ/download/rmis-prod-deploy-${STAMP}.tar"
echo "--- entries ---"
tar -tf "$PROJ/rmis-prod-deploy-${STAMP}.tar" | wc -l
echo "--- top-level ---"
tar -tf "$PROJ/rmis-prod-deploy-${STAMP}.tar" | sed 's|^\./||' | awk -F/ '{print $1}' | sort -u
echo "--- forbidden (must be 0) ---"
tar -tf "$PROJ/rmis-prod-deploy-${STAMP}.tar" | grep -Ec 'node_modules|^\./\.next|^\./\.git/|tool-results|/download/|/upload/|\.log$|\.pid$' || true
echo "--- db present ---"
tar -tvf "$PROJ/rmis-prod-deploy-${STAMP}.tar" | grep "$DB_BASENAME"
echo "--- audit-hub payload (must have NO node_modules/log) ---"
tar -tf "$PROJ/rmis-prod-deploy-${STAMP}.tar" | grep 'mini-services/audit-hub' | head -10
