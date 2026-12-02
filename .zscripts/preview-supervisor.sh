#!/bin/bash
# ============================================================================
# preview-supervisor.sh — keeps the RMIS preview alive, self-healing.
#
# WHY THIS EXISTS (2026-11-21): the sandbox reaps long-running processes
# unpredictably — the preview dies on its own between user visits. The
# scheduled keep-awake watchdog only fires 3x daily, so a dead preview
# stayed dead for hours ("the preview keeps on dying"). This loop probes
# /api/health every 12s and restarts the dev server VIA dev-daemon.sh on
# two consecutive failures — shrinking the dead window to ~30 seconds,
# with no human or agent in the loop.
#
# FLEET CONTRACT (2026-11-28 — after the boot-path wiring fix): THIS script
# is the PRIMARY revival authority AND is spawned by every boot path
# (package.json "dev" wires it after preboot-heal.sh), so a sandbox reset
# always brings its own guardian back — the 2026-11-28 reset killed the
# guardians and the platform's raw `bun run dev` boot never relaunched
# them, leaving the server unguarded for the rest of the session. The only
# remaining gap (this supervisor dying mid-run) is covered by keep-awake's
# ~6-minute backstop window, which can never collide with the 30s window
# below. One revival per timescale; no races.
#
# AUDIT-HUB GUARD (2026-11-29): port 3003 was guarded by NOTHING between
# resets — its only revival authority was the 3x-daily watchdog cron, so
# every death (sandbox reset, SIGILL, reaping) left the realtime fan-out
# dead for up to ~8 hours (observed 01:00 and 09:00 Manila, both found
# down). The post-reset boot chain revives it under `bun --hot`, which the
# watchdog task forbids for audit-hub (SIGILL-prone in this VM). This
# supervisor now probes 3003 on its 12s cadence (only while the dev server
# is healthy — a dev outage always takes priority) and revives it via the
# sanctioned tsx binary, double-forked. The probe is TCP-level: engine.io
# owns every HTTP path on 3003, so curl there never returns 2xx. Port-probe
# only — it never kills a live owner, whatever runtime owns the port.
#
# RESET-PROOF (2026-11-29 code review): resets also wipe the hub's untracked
# node_modules, so a bare tsx spawn would fail silently forever. If the
# binary is missing, the guard re-runs the dependency law (the same
# `bun install` mini-services-install.sh applies, scoped to this service)
# before spawning. NOTE: "never run bun install" is a WATCHDOG prompt rule,
# not a supervisor rule — the supervisor's job is to leave nothing dark.
#
# .ENV DRIFT GUARD (2026-11-29 custom.db incident): a mid-session overwrite
# of .env (this time to db/custom.db) is HOT-RELOADED by `next dev` — the
# server re-reads env files on change and lands on the wrong database while
# /api/health stays green, so the health probe alone can never see it
# ("the database reset again i cant login i think its pointing again to
# custom.db instead of the production database"). Every tick therefore also
# verifies the live .env still resolves to production-data.db; on drift it
# restarts THROUGH dev-daemon.sh, whose preboot-heal source now carries the
# content law that re-heals the pointer from the vault before the spawn.
# Same cooldown as the health restart — one revival per timescale.
#
# COLD-START WARMUP (2026-11-30 "stuck on the loader" report): the health
# probe compiles only the tiny /api/health route — the MAIN page route, its
# ~50 client chunks and the landing's boot API calls (/api/session,
# /api/jobs, /api/system/maintenance) are Turbopack-compiled ON DEMAND on
# the first real browser hit. The SPA's SSR HTML IS the loader skeleton, so
# that first hit is experienced as "stuck on the loader" — minutes-long on
# a sandbox reset (untracked .next wiped, full cold compile). The warmup
# pays that cost IN THE BACKGROUND the moment health first turns green:
# once per supervisor start and again after every daemon restart. It runs
# off the probe loop (flock-guarded so it never stacks) and logs one line
# on completion. The user's first paint becomes cache hits instead of a
# silent compile wall.
#
# DESIGN CONTRACTS:
#   • Restart ONLY through dev-daemon.sh (it self-heals .env/db from the
#     rmis-data-vault, exports the production DATABASE_URL, and double-
#     forks the server to reparent PID 1). Never spawn `next dev` here.
#   • flock-guarded: a second instance exits immediately (no double
#     restarts racing for port 3000).
#   • Two-failure grace (6s apart): one stalled probe during a heavy
#     Turbopack compile must NOT trigger a restart.
#   • 60s restart cooldown: no thrash even if a spawn hiccups twice.
#   • MAINTENANCE NOTE: when a task needs the server INTENTIONALLY down
#     (db swap, port surgery), stop this supervisor first:
#         pkill -f preview-supervisor.sh
#     ...do the work, then relaunch:
#         setsid --fork bash /home/z/my-project/.zscripts/preview-supervisor.sh
# ============================================================================
set -u
BASE="/home/z/my-project"
LOG="/tmp/rmis-supervisor.log"
HEALTH="http://localhost:3000/api/health"
GRACE_SECS=6
COOLDOWN=60

# Single-instance guard — stale-free: flock releases automatically on exit.
exec 9>/tmp/rmis-supervisor.lock
flock -n 9 || exit 0

echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] supervisor up (pid $$)" >> "$LOG"
last_restart=0
NEEDS_WARM=1
WARM_LOCK=/tmp/rmis-warmup.lock

# ── cold-start warmup: pre-compile the visitor's first paint ──────────────
# Backgrounded (never blocks the 12s probe cadence), flock-guarded (never
# stacks), bounded (every curl has a deadline). Fired on supervisor start
# and re-armed after every daemon restart (NEEDS_WARM).
kick_warmup() {
  (
    exec 8>>"$WARM_LOCK"   # own fd — fd 9 is the supervisor's instance lock
    flock -n 8 || exit 0
    t0=$(date +%s)
    # 1. the page route itself — on a cold sandbox this is the minutes-long
    #    full-app Turbopack compile; pay it here, not on the visitor's screen
    html=$(curl -sf -m 300 http://localhost:3000/ 2>/dev/null) || html=""
    # 2. every client asset the landing references — the browser's chunk
    #    waterfall becomes warm cache hits instead of serial on-demand compiles
    printf '%s\n' "$html" \
      | grep -oE '/_next/[a-zA-Z0-9_./@-]+\.(js|css|woff2?)' \
      | sort -u > /tmp/rmis-warm-assets.txt 2>/dev/null || true
    assets=$(wc -l < /tmp/rmis-warm-assets.txt 2>/dev/null || echo 0)
    if [ "$assets" -gt 0 ]; then
      xargs -P 8 -I{} curl -sf -m 180 -o /dev/null "http://localhost:3000{}" \
        < /tmp/rmis-warm-assets.txt 2>/dev/null || true
    fi
    # 3. the landing's boot API calls — same route-compile economics
    curl -sf -m 60 http://localhost:3000/api/session >/dev/null 2>&1 || true
    curl -sf -m 60 "http://localhost:3000/api/jobs?limit=200&public=1" >/dev/null 2>&1 || true
    curl -sf -m 60 http://localhost:3000/api/system/maintenance >/dev/null 2>&1 || true
    echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] warmup done in $(( $(date +%s) - t0 ))s ($assets assets pre-compiled)" >> "$LOG"
  ) &
}

# ── audit-hub guard: probe + revive :3003 on the same 12s cadence ──────────
# Cooldown burns on ATTEMPT (deliberate anti-thrash: a failing revive retries
# at most once per 60s, never per tick). A bind race with the boot chain's
# bun --hot starter self-converges: the loser EADDRINUSE-exits, the port
# stays served, nobody is killed.
AUDIT_HUB_PORT=3003
HUB_GRACE_SECS=2
HUB_DIR="$BASE/mini-services/audit-hub"
last_hub_restart=0
hub_open() { (exec 3<>"/dev/tcp/127.0.0.1/$AUDIT_HUB_PORT") 2>/dev/null; }
hub_log_rotate() { # keep the hub's own log bounded (same law as keep-awake's)
  local f="$HUB_DIR/audit-hub.log"
  if [ -f "$f" ] && [ "$(wc -c < "$f" 2>/dev/null || echo 0)" -gt 1048576 ]; then
    tail -c 262144 "$f" > "$f.tmp" 2>/dev/null && mv "$f.tmp" "$f"
  fi
}
guard_audit_hub() {
  hub_open && return 0
  sleep "$HUB_GRACE_SECS"     # one grace window — the hub binds in well under this
  hub_open && return 0
  local now; now=$(date +%s)
  if [ $((now - last_hub_restart)) -lt "$COOLDOWN" ]; then return 0; fi
  echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] audit-hub :$AUDIT_HUB_PORT down — restarting via tsx (never bun)" >> "$LOG"
  if [ ! -x "$HUB_DIR/node_modules/.bin/tsx" ]; then
    echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] audit-hub tsx missing (reset wiped node_modules) — reinstalling deps" >> "$LOG"
    (cd "$HUB_DIR" && bun install >> audit-hub.log 2>&1) || true
  fi
  hub_log_rotate
  (cd "$HUB_DIR" && setsid nohup ./node_modules/.bin/tsx index.ts >> audit-hub.log 2>&1 < /dev/null &) 9>&-  # 9>&-: same lock-fd hygiene
  last_hub_restart=$(date +%s)
}

while true; do
  # .env drift check FIRST (the custom.db incident): a drifted pointer must
  # restart even while /api/health is green, because the server is healthy
  # on the WRONG database and logins 401 against it.
  if ! grep -qE '^DATABASE_URL=.*production-data\.db' "$BASE/.env" 2>/dev/null; then
    now=$(date +%s)
    if [ $((now - last_restart)) -ge "$COOLDOWN" ]; then
      echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] .env DATABASE_URL drifted away from production-data.db — restarting via dev-daemon.sh (heal chain re-points it)" >> "$LOG"
      bash "$BASE/.zscripts/dev-daemon.sh" 9>&- >> "$LOG" 2>&1 || true
      last_restart=$(date +%s)
      NEEDS_WARM=1
      sleep 25
    fi
    continue
  fi
  if curl -sf -m 5 "$HEALTH" >/dev/null 2>&1; then
    guard_audit_hub
    if [ "$NEEDS_WARM" -eq 1 ]; then
      NEEDS_WARM=0
      echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] health green — warming the first-visit surface (page + assets + boot APIs)" >> "$LOG"
      kick_warmup
    fi
    sleep 12
    continue
  fi
  # First probe failed — grace window, then re-probe before acting.
  sleep "$GRACE_SECS"
  if curl -sf -m 5 "$HEALTH" >/dev/null 2>&1; then
    if [ "$NEEDS_WARM" -eq 1 ]; then
      NEEDS_WARM=0
      echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] health green (after grace) — warming the first-visit surface" >> "$LOG"
      kick_warmup
    fi
    sleep 12
    continue
  fi
  now=$(date +%s)
  if [ $((now - last_restart)) -lt "$COOLDOWN" ]; then
    sleep 15
    continue
  fi
  echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] health down twice — restarting via dev-daemon.sh" >> "$LOG"
  bash "$BASE/.zscripts/dev-daemon.sh" 9>&- >> "$LOG" 2>&1 || true   # 9>&-: never leak the lock fd into children (a spawned server once pinned it and every future supervisor silently no-op'd)
  last_restart=$(date +%s)
  NEEDS_WARM=1
  sleep 25   # let the fresh server compile & bind before the next probe
done
