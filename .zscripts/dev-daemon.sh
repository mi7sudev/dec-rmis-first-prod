#!/bin/bash
# Daemon spawner: double-fork so the dev server reparents to PID 1
# and survives the tool-session teardown (same pattern as agent-browser).
set -u

PROJECT_DIR="/home/z/my-project"
cd "$PROJECT_DIR"

# --- Self-heal (worklog Tasks 6-8; deepened 2026-11-28) -------------------------
# Sandbox resets wipe UNTRACKED runtime files (.env, db/*.db), /tmp, /home/z
# outside the project, AND custom git refs (refs/rmis-data/* died Oct 27).
# The only refs proven to survive are refs/heads/*. The real .env +
# production-data.db are vaulted as blobs in a root commit on the LOCAL branch
# refs/heads/rmis-data-vault (never pushed; see .zscripts/restore-data.sh).
#
# 2026-11-28 DEEPENING: this script used to carry its own copy of the
# restore law — which drifted (the stale 100-byte .env threshold exceeded
# the real file's 59 bytes, so every daemon restart re-healed .env from the
# BACKUP source, letting a stale backup clobber the vault-restored one; see
# preboot-heal.sh's ENV_MIN note). One law, one module: source preboot-heal.sh
# (the same file the boot path's "dev" script sources) instead of a forked
# copy. It heals .env, production-data.db, upload.tar→upload/, chmods 600,
# and exports the .env-truth DATABASE_URL into THIS shell before the spawn.
# ---------------------------------------------------------------------------------
. "$PROJECT_DIR/.zscripts/preboot-heal.sh"

export NEXT_TELEMETRY_DISABLED=1

# Any stale server holding port 3000?
pkill -f "next dev" 2>/dev/null || true
sleep 1

# --fork guarantees the setsid'd process is a grandchild; this script exits
# immediately, so the dev server is reparented to init (PID 1).
setsid --fork bun run dev < /dev/null > /dev/null 2>&1

# Self-healing companion (2026-11-21): ensure the preview supervisor is
# running alongside the fresh server. It probes /api/health every 12s and
# revives the server within ~30s of any spontaneous death — the sandbox
# reaps long-running processes unpredictably, and the 3x-daily watchdog
# alone left the preview dead for hours (see preview-supervisor.sh for the
# design contract). The supervisor's own flock makes this a no-op when an
# instance already exists, so repeated daemon calls never stack loops.
setsid --fork bash "$PROJECT_DIR/.zscripts/preview-supervisor.sh" < /dev/null > /dev/null 2>&1 || true

echo "spawned"
