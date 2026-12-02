#!/bin/bash
# ============================================================================
# preboot-heal.sh — runs BEFORE `next dev` on EVERY dev-server start
# (wired into package.json's "dev" script), so even a raw platform boot
# (which does NOT go through dev-daemon.sh) heals the untracked runtime
# files the sandbox reset wipes: .env and db/production-data.db.
#
# Same restore_if_reset contract as dev-daemon.sh (the supervisor path):
#   1. refs/heads/rmis-data-vault — the durable store (refs/heads/* are the
#      only git refs proven to survive sandbox resets). Holds two root blobs:
#      `env` (the production .env) and `production-data.db`.
#   2. /home/z/.rmis-data-backup — convenience copy (wiped by resets, refilled
#      by the vault-refresh script).
# A live file at/above the minimum plausible size is left untouched; a
# missing/truncated file is restored from the first source that exists.
# ============================================================================
# `set -u` only when executed standalone; when SOURCED into the dev chain
# (see the tail of this file) it must not leak nounset into the parent shell.
(return 0 2>/dev/null) || set -u

PROJECT_DIR="/home/z/my-project"
cd "$PROJECT_DIR"
restore_if_reset() { # <source: <ref>:<path> or path> <live-file> <min-plausible-bytes>
  local src="$1" dst="$2" min="$3" size sha dir
  # Missing live file must be a silent "size 0", not stderr noise — and NOT
  # via `wc -c < "$dst" 2>/dev/null`: bash applies redirections left-to-right,
  # so a failed input redirection reports to stderr BEFORE the stderr redirect
  # exists (this fired the upload.tar warning on every boot before the fix).
  if [ -f "$dst" ]; then
    size=$(wc -c < "$dst" 2>/dev/null || true)
  else
    size=0
  fi
  size=${size:-0}
  size=${size//[^0-9]/}
  [ "$size" -ge "$min" ] && return 0
  dir=$(dirname "$dst")
  mkdir -p "$dir" 2>/dev/null || true
  case "$src" in
    refs/*)
      sha=$(git rev-parse --verify --quiet "$src") || return 0
      git cat-file blob "$sha" > "$dst"
      ;;
    *)
      [ -f "$src" ] || return 0
      cp -f "$src" "$dst"
      ;;
  esac
  echo "[preboot-heal] self-healed $dst from $src" >&2
}

# .env min-plausible (2026-11-28 fix): the shipped threshold (100) EXCEEDED the
# real production .env's size (59 bytes — the single absolute DATABASE_URL
# line), so a healthy .env failed the check on EVERY boot and got re-healed
# from the second source — letting a stale /home/z/.rmis-data-backup/env
# clobber the vault-restored one. 30 sits below the live file (59) and far
# above empty/truncated (0), so a healthy file is now a true no-op.
#
# CONTENT LAW (2026-11-29 incident hardening): the size law above can only
# catch a MISSING/TRUNCATED .env — it faithfully skipped a 45-byte live file
# whose DATABASE_URL pointed at db/custom.db (the dev database), so the app
# booted on the wrong database and "admin login 401s" were audited into
# custom.db while production-data.db sat untouched. The user reported "the
# database reset again i cant login ... pointing again to custom.db". The
# vault's `env` blob is the declared durable truth for this file, so a live
# .env whose DATABASE_URL does not resolve to production-data.db is treated
# exactly like a reset-wiped one: removed (only when a heal source exists —
# never trade a wrong pointer for NO file) and re-healed by the size law
# below. Wrong pointer and missing file converge to the same law.
ENV_MIN=30
if [ -f "$PROJECT_DIR/.env" ] && ! grep -qE '^DATABASE_URL=.*production-data\.db' "$PROJECT_DIR/.env" 2>/dev/null; then
  if git rev-parse --verify --quiet "refs/heads/rmis-data-vault:env" >/dev/null 2>&1 || [ -f /home/z/.rmis-data-backup/env ]; then
    echo "[preboot-heal] .env DATABASE_URL points away from production-data.db — re-healing from the vault" >&2
    rm -f "$PROJECT_DIR/.env"
  fi
fi
restore_if_reset "refs/heads/rmis-data-vault:env" "$PROJECT_DIR/.env" "$ENV_MIN"
restore_if_reset "/home/z/.rmis-data-backup/env" "$PROJECT_DIR/.env" "$ENV_MIN"
restore_if_reset "refs/heads/rmis-data-vault:production-data.db" "$PROJECT_DIR/db/production-data.db" 500000
restore_if_reset "/home/z/.rmis-data-backup/production-data.db" "$PROJECT_DIR/db/production-data.db" 500000
# upload/ (2026-11-28 review fix): 939MB of applicant originals previously had
# NO heal source — a reset wiped them with no recovery. The vault now holds a
# third root blob, upload.tar (transfer vehicle only, gitignored at root);
# if the live folder is missing/truncated but the tar survived, unpack it.
restore_if_reset "refs/heads/rmis-data-vault:upload.tar" "$PROJECT_DIR/upload.tar" 500000000
restore_if_reset "/home/z/.rmis-data-backup/upload.tar" "$PROJECT_DIR/upload.tar" 500000000
upload_min=500000000
upload_size=$(du -sb "$PROJECT_DIR/upload" 2>/dev/null | cut -f1)
upload_size=${upload_size:-0}
if [ "$upload_size" -lt "$upload_min" ] && [ -f "$PROJECT_DIR/upload.tar" ]; then
  tar -xf "$PROJECT_DIR/upload.tar" -C "$PROJECT_DIR"
  echo "[preboot-heal] restored upload/ from upload.tar" >&2
fi
[ -f "$PROJECT_DIR/.env" ] && chmod 600 "$PROJECT_DIR/.env" 2>/dev/null || true

# ---------------------------------------------------------------------------
# DATABASE_URL sync (2026-11-28): a stale DATABASE_URL exported by the shell
# session silently overrides .env — Next.js never overrides existing process
# env vars, so the app can boot on the wrong database (dev custom.db instead
# of production) even though .env is correct. Symptom seen: admin login 401s
# audited into custom.db's AuditLog while production-data.db sat untouched.
# .env is the declared single source of truth; export its value so `next dev`
# inherits the right URL no matter what the parent session carries.
# ---------------------------------------------------------------------------
env_url=$(grep -E '^DATABASE_URL=' "$PROJECT_DIR/.env" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'" | tr -d ' ')
if [ -n "$env_url" ]; then
  if [ "${DATABASE_URL:-}" != "$env_url" ]; then
    echo "[preboot-heal] synced DATABASE_URL from .env (was: ${DATABASE_URL:-unset})" >&2
  fi
  export DATABASE_URL="$env_url"
fi

# Sourced by package.json's dev script (`. .zscripts/preboot-heal.sh`) so the
# exported DATABASE_URL lands in the SAME shell that then runs `next dev` —
# a child-process export dies with the child, which is exactly how the
# 2026-11-28 wrong-database boot slipped through. `return ... || exit` works
# in both modes: sourced → returns to the dev chain; executed → exits clean.
return 0 2>/dev/null || exit 0
