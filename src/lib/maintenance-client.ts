// ============================================================================
// RMIS — client maintenance flag (2026-11-25; door model 2026-11-26).
// The ONE client-side source of truth for the gate: a module-level store fed by
// GET /api/system/maintenance (public, exempt from the gate itself). The
// payload carries the flag AND the caller's door classification
// (employeeDoor — the same verdict the server gate uses, lib/net-classify).
//
// DELIBERATELY REACT-FREE: this module is imported by lib/client.ts, which
// sits on the import path of SERVER route handlers (job-meta → api/jobs).
// Any React import here would poison that server bundle (RSC build error:
// useSyncExternalStore is client-only). The React binding lives in
// lib/use-maintenance.ts and is imported only by client components.
//
// Consumers:
//   · app/page.tsx Router — via useMaintenanceFlag(); renders the
//     MaintenanceScreen takeover for every session that is not ADMIN while
//     the flag is on AND the tab is on the PUBLIC door (employeeDoor: false
//     — the intranet console keeps operating during maintenance).
//   · lib/client.ts — every 503 whose details.code is MAINTENANCE pokes
//     refreshMaintenanceFlag(), so an open tab flips to the takeover the
//     moment the doors close behind it.
//   · the admin Settings panel — refreshes after a successful toggle.
//
// Recovery: while the flag is ON the store polls the status endpoint every
// 30s, so locked-out tabs return to the app automatically when the admin
// reopens — no reload required.
//
// 2026-11-26 gap-audit hardening (the two provable stuck states, closed):
//   · a FAILED read no longer marks the store healthy. `fetched` flips only
//     on a 2xx now; a 5xx / network flap on the very first read used to set
//     `fetched = true` and was NEVER retried — the tab stayed blind (app
//     visible during a closure) until some API call happened to 503. Failed
//     reads now self-reschedule on a 15s cadence until one succeeds.
//   · background reads are visibility-gated: hidden tabs pause the 30s
//     recovery poll and the retry cadence (battery + server load), and
//     becoming visible re-reads immediately when the store is unhealthy or
//     in recovery mode. The 503 poke seam and the toggle refresh are
//     untouched — this only changes the background watchers.
// ============================================================================

export type MaintenanceFlag = {
  enabled: boolean;
  message: string | null;
  /** TRUE = this browser is riding the employee door (intranet host/source
   *  or loopback): the takeover does not render here — staff keep working.
   *  Defaults to false ("assume public") until the first status read, which
   *  also carries enabled:false, so nothing flashes either way. */
  employeeDoor: boolean;
};

let flag: MaintenanceFlag = { enabled: false, message: null, employeeDoor: false };
/** True once a read has SUCCEEDED (2xx). A failed read keeps the store in
 *  the retry cadence instead of pretending it is healthy. */
let fetched = false;
let inflight: Promise<void> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let visibilityBound = false;

const POLL_INTERVAL_MS = 30_000;
const RETRY_INTERVAL_MS = 15_000;

const listeners = new Set<() => void>();

function emit(next: MaintenanceFlag) {
  if (
    next.enabled === flag.enabled &&
    next.message === flag.message &&
    next.employeeDoor === flag.employeeDoor
  ) {
    flag = next; // keep identity stable for useSyncExternalStore snapshots
    return;
  }
  flag = next;
  listeners.forEach((l) => l());
}

/** The recovery poll tick — skipped while the tab is hidden; becoming
 *  visible re-reads immediately (onVisibilityChange below). */
function pollTick() {
  if (typeof document !== "undefined" && document.hidden) return;
  void fetchFlag();
}

function onVisibilityChange() {
  if (typeof document === "undefined" || document.hidden) return;
  // Resume: read when the store is in recovery (doors closed) or unhealthy
  // (never succeeded). An open-and-healthy store keeps its natural triggers
  // (subscribe, the 503 poke, the Settings toggle).
  if (!fetched || pollTimer !== null) void fetchFlag();
}

function syncVisibilityWatcher() {
  if (typeof document === "undefined") return;
  const needed = pollTimer !== null || retryTimer !== null;
  if (needed && !visibilityBound) {
    document.addEventListener("visibilitychange", onVisibilityChange);
    visibilityBound = true;
  } else if (!needed && visibilityBound) {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    visibilityBound = false;
  }
}

function setPolling(on: boolean) {
  if (on && pollTimer === null) {
    pollTimer = setInterval(pollTick, POLL_INTERVAL_MS);
    syncVisibilityWatcher();
  } else if (!on && pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
    syncVisibilityWatcher();
  }
}

/** Self-rescheduling retry for reads that never succeeded (pre-first-success
 *  only — once healthy, the store relies on its natural triggers). */
function scheduleRetry() {
  if (fetched || retryTimer !== null) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void fetchFlag();
  }, RETRY_INTERVAL_MS);
  syncVisibilityWatcher();
}

function clearRetry() {
  if (retryTimer !== null) {
    clearTimeout(retryTimer);
    retryTimer = null;
    syncVisibilityWatcher();
  }
}

async function fetchFlag(): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      // Plain fetch — a private endpoint that must NEVER 503 back into this
      // seam (the server exempts it from the gate), so the apiFetch error
      // wrapper buys nothing here.
      const res = await fetch("/api/system/maintenance", { credentials: "include" });
      if (res.ok) {
        const data = (await res.json()) as {
          enabled?: boolean;
          message?: string | null;
          employeeDoor?: boolean;
        };
        emit({
          enabled: data.enabled === true,
          message: data.message ?? null,
          employeeDoor: data.employeeDoor === true,
        });
        fetched = true; // success only — a 5xx read must not mark health
        clearRetry();
        setPolling(data.enabled === true);
      } else {
        scheduleRetry();
      }
    } catch {
      // network flap — keep the last known flag; retry while unhealthy
      scheduleRetry();
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Force a re-read — called by the 503 MAINTENANCE seam in lib/client.ts and
    by the Settings panel after a successful toggle. */
export function refreshMaintenanceFlag(): Promise<void> {
  return fetchFlag();
}

/** Kick the initial read once per page lifetime (lazy, client-only). */
export function ensureMaintenanceFlag(): void {
  if (!fetched) void fetchFlag();
}

/** Binding primitives for lib/use-maintenance.ts (the React hook). */
export function subscribeMaintenance(cb: () => void): () => void {
  listeners.add(cb);
  ensureMaintenanceFlag();
  return () => listeners.delete(cb);
}

export function getMaintenanceSnapshot(): MaintenanceFlag {
  return flag;
}

/** SSR/hydration renders the closed state as open (never flash a takeover
    before the first read). A STABLE module constant — React requires the
    server snapshot to be cached (a fresh literal per call trips the
    "getServerSnapshot should be cached" infinite-loop guard). */
const SERVER_SNAPSHOT: MaintenanceFlag = { enabled: false, message: null, employeeDoor: false };

export function getMaintenanceServerSnapshot(): MaintenanceFlag {
  return SERVER_SNAPSHOT;
}
