#!/bin/bash
# Park the REAL .env + production-data.db into reset-proof storage, then
# install them live. Worklog Tasks 6-8.
#
# LESSON (Oct 27 reset): sandbox resets wipe /tmp, /home/z outside the project,
# untracked project files, AND custom git refs (refs/rmis-data/*) + unreferenced
# git blobs. The ONLY storage layers proven to survive are:
#   - git commits reachable from refs/heads/* (branches)
#   - tracked files in the working tree
# So this script vaults both files as blobs inside a ROOT commit on the LOCAL
# branch refs/heads/rmis-data-vault:
#   - refs/heads/* survive resets (proven Oct 25 + Oct 27)
#   - reachable blobs are gc-safe
#   - the branch is NEVER pushed (pushes are manual/explicit; default push of
#     main does not include other branches) — secrets/PII stay on this machine
# A plain copy also lands in /home/z/.rmis-data-backup (same-session second copy).
#
# Usage:  bash .zscripts/restore-data.sh <path-to-env> <path-to-db>
# Pull:   the dev-daemon self-heals automatically at start; manual pull:
#         git show refs/heads/rmis-data-vault:production-data.db > db/production-data.db
#         git show refs/heads/rmis-data-vault:env > .env && chmod 600 .env
set -eu
cd /home/z/my-project

ENV_SRC="${1:?usage: restore-data.sh <env-file> <db-file>}"
DB_SRC="${2:?usage: restore-data.sh <env-file> <db-file>}"
[ -f "$ENV_SRC" ] || { echo "env file not found: $ENV_SRC" >&2; exit 1; }
[ -f "$DB_SRC" ]  || { echo "db file not found: $DB_SRC" >&2; exit 1; }

# 1) Plain backups (outside the project tree — same-session second copy only)
mkdir -p /home/z/.rmis-data-backup
install -m 600 "$ENV_SRC" /home/z/.rmis-data-backup/env
install -m 644 "$DB_SRC"  /home/z/.rmis-data-backup/production-data.db

# 2) Branch vault: root commit containing both files
GIT_INDEX_FILE="$PWD/.git/rmis-vault-index"
export GIT_INDEX_FILE
rm -f "$GIT_INDEX_FILE"
git read-tree --empty
git update-index --add --cacheinfo 100644,"$(git hash-object -w /home/z/.rmis-data-backup/env)",env
git update-index --add --cacheinfo 100644,"$(git hash-object -w /home/z/.rmis-data-backup/production-data.db)",production-data.db
tree=$(git write-tree)
commit=$(git commit-tree "$tree" -m "RMIS data vault $(date -u +%FT%TZ): env + production-data.db")
git update-ref -m "rmis data vault" refs/heads/rmis-data-vault "$commit"
rm -f "$PWD/.git/rmis-vault-index"
unset GIT_INDEX_FILE
echo "vault: refs/heads/rmis-data-vault -> $commit"
git show --stat --oneline refs/heads/rmis-data-vault | tail -4

# 3) Install live (restart the dev server afterwards)
install -m 600 /home/z/.rmis-data-backup/env .env
install -m 644 /home/z/.rmis-data-backup/production-data.db db/production-data.db
echo "installed live: .env (600) + db/production-data.db"
echo "restart the dev server with: bash .zscripts/dev-daemon.sh"
