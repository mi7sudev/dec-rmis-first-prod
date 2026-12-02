"use client";

// ============================================================================
// RMIS — Session provider (spec §3.2, §13): boot refresh (failure clears
// user), silent fetch on focus/visibilitychange + 60s interval (visible tabs
// only, in-flight guard; failure keeps the user). The applicant
// isProfileComplete flag drives the apply gate client-side.
// ============================================================================

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { SessionUser } from "@/lib/router";
import { apiFetch } from "@/lib/client";

// 2026-11-30 "stuck on the loader" hardening — the boot gate (`loading`) is
// what holds the app on the LoadingShell skeleton, and it used to depend on
// a fetch with NO deadline: a stalled /api/session after a dev-server or
// sandbox restart pinned the loader indefinitely. Both session calls now
// carry deadlines, and a successful keepAlive clears `loading` too — so the
// loader can always settle, then the focus/visibility/60s cadence re-syncs
// the session truth (the documented silent-failure contract, spec §3.2).
const SESSION_BOOT_TIMEOUT_MS = 12_000;
const SESSION_POLL_TIMEOUT_MS = 15_000;

type SessionState = {
  user: SessionUser | null;
  loading: boolean;
  refresh: () => Promise<SessionUser | null>;
  keepAlive: () => Promise<void>;
};

const SessionContext = createContext<SessionState>({
  user: null,
  loading: true,
  refresh: async () => null,
  keepAlive: async () => {},
});

export function useSession() {
  return useContext(SessionContext);
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const inFlight = useRef(false);

  const hardRefresh = useCallback(async (): Promise<SessionUser | null> => {
    inFlight.current = true;
    try {
      const data = await apiFetch<{ user: SessionUser | null }>("/api/session", {
        timeoutMs: SESSION_BOOT_TIMEOUT_MS,
      });
      setUser(data.user);
      setLoading(false);
      return data.user;
    } catch {
      setUser(null);
      setLoading(false);
      return null;
    } finally {
      inFlight.current = false;
    }
  }, []);

  const keepAlive = useCallback(async () => {
    if (inFlight.current || document.hidden) return;
    inFlight.current = true;
    try {
      const data = await apiFetch<{ user: SessionUser | null }>("/api/session", {
        timeoutMs: SESSION_POLL_TIMEOUT_MS,
      });
      // A SUCCESSFUL response reflects the server's session truth — including
      // its fail-closed nulls (expired cookie, blocked/deleted user, staff on
      // a non-intranet network; see /api/session). Adopt it like the boot
      // refresh does, so an open tab can never render a zombie authenticated
      // shell after the server has ended the session. Only a THROWN fetch
      // (network flap — the catch below) keeps the current user; that is the
      // documented "silent failure keeps the user" contract (spec §3.2).
      setUser(data.user ?? null);
      // 2026-11-30 — a successful response is also proof the backend is up:
      // end the boot gate even if the boot refresh itself somehow never
      // settled (the rescue path for a loader pinned past its deadline).
      setLoading(false);
    } catch {
      // keep
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    void hardRefresh();
    const onFocus = () => void keepAlive();
    const onVisible = () => void keepAlive();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const interval = setInterval(() => {
      if (!document.hidden) void keepAlive();
    }, 60_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
    };
  }, [hardRefresh, keepAlive]);

  return (
    <SessionContext.Provider value={{ user, loading, refresh: hardRefresh, keepAlive }}>
      {children}
    </SessionContext.Provider>
  );
}
