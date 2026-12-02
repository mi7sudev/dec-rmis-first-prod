#!/bin/bash
# ============================================================================
# keep-awake.sh — TUNNEL WARMER + SUPERVISOR BACKSTOP (2026-11-28 redesign)
#
# ROLE SPLIT (one restart authority per timescale — never a race):
#   • preview-supervisor.sh is the PRIMARY revival authority: probes every 12s
#     and revives a dead server within ~30s via dev-daemon.sh. It is spawned
#     by EVERY boot path now (package.json "dev" wires it after preboot-heal),
#     so a sandbox reset always brings its own guardian back.
#   • THIS script covers the one death the supervisor cannot heal: the
#     supervisor ITSELF dying mid-run. It pings the public preview URL to
#     keep the tunnel warm, and only intervenes after health has been down
#     for ~8 consecutive ticks (~6 minutes) — a window FAR beyond the
#     supervisor's 30s revival contract, so it can never double-restart a
#     death the supervisor is already handling.
#
# Spawned double-fork (setsid --fork) so it survives tool-session teardown.
# ============================================================================
set -u

PROJECT_DIR="/home/z/my-project"
LOG="$PROJECT_DIR/.zscripts/keep-awake.log"
PIDFILE="$PROJECT_DIR/.zscripts/keep-awake.pid"
PREVIEW_URL="https://preview-chat-3d421ee8-10f9-4f25-9a49-2ec50936fc82.space-z.ai/"
TICK_SECS=45
# 8 fails x 45s ≈ 6 minutes of continuous downtime before the backstop acts.
# The supervisor revives within ~30s, so reaching this threshold means the
# supervisor is dead or wedged — exactly the case this script exists for.
BACKSTOP_FAILS=8

# --- single-instance guard ---
if [ -f "$PIDFILE" ]; then
  oldpid=$(cat "$PIDFILE" 2>/dev/null)
  if [ -n "$oldpid" ] && kill -0 "$oldpid" 2>/dev/null; then
    exit 0  # another watchdog already running
  fi
fi
echo $$ > "$PIDFILE"

log() {
  echo "[$(date '+%F %T')] $*" >> "$LOG"
  if [ "$(wc -c < "$LOG" 2>/dev/null || echo 0)" -gt 204800 ]; then
    tail -c 51200 "$LOG" > "$LOG.tmp" 2>/dev/null && mv "$LOG.tmp" "$LOG"
  fi
}

health() {
  curl -s -m 8 -o /dev/null -w '%{http_code}' http://localhost:3000/api/health 2>/dev/null
}

log "watchdog started (pid $$) — tunnel-warmer + supervisor backstop (${BACKSTOP_FAILS}-fail window)"

fails=0
tick=0
while true; do
  code=$(health)
  if [ "$code" = "200" ]; then
    if [ "$fails" -ge 2 ]; then log "recovered (health 200)"; fi
    fails=0
  else
    fails=$((fails+1))
    # Routine failures are NOT logged — the supervisor owns them and will
    # revive within ~30s; a log line per miss here would just be noise.
    if [ "$fails" -eq "$BACKSTOP_FAILS" ]; then
      log "health down for $fails consecutive ticks (~$((BACKSTOP_FAILS * TICK_SECS / 60)) min) — supervisor likely dead; backstop restart via dev-daemon.sh"
      bash "$PROJECT_DIR/.zscripts/dev-daemon.sh" >> "$LOG" 2>&1 || true
      for w in 1 2 3 4 5 6 7 8 9 10 11 12; do
        sleep 10
        c=$(health)
        [ "$c" = "200" ] && break
      done
      [ "$c" = "200" ] && log "backstop restart OK (health 200)" || log "backstop restart still failing (code='$c')"
      fails=0
    fi
  fi

  # every 4th tick (~3 min) ping the public preview URL to keep the
  # preview tunnel/session warm (failures logged, never fatal)
  tick=$((tick+1))
  if [ $((tick % 4)) -eq 0 ]; then
    pcode=$(curl -s -m 15 -o /dev/null -w '%{http_code}' "$PREVIEW_URL" 2>/dev/null)
    if [ -n "$pcode" ] && [ "$pcode" != "200" ]; then
      log "preview URL ping: $pcode"
    fi
  fi

  sleep "$TICK_SECS"
done
