"use client";

// ============================================================================
// RMIS — Admin notification center (spec §9.2): bell + popover fed by
// GET /api/admin/stats. Mount + 30s poll (visible tabs only) + refetch on
// open. Badge count = total actionable items.
// ============================================================================

import { useCallback, useEffect, useState } from "react";
import { Bell, ChevronRight, RefreshCcw } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSession } from "@/components/session-provider";
import { apiFetch } from "@/lib/client";
import { seesOpsBell } from "@/lib/capabilities";
import { navigate } from "@/lib/router";
import { useSilentPoll } from "@/lib/use-silent-poll";

type AdminStats = {
  pendingReview: number;
  needsAttention: {
    failedLogins24h: number;
    deadlinesThisWeek: number;
    blockedUsers: number;
    incompleteProfiles: number;
  };
};

type Item = { label: string; singular: string; count: number; go: () => void };

export function NotificationCenter() {
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const [stats, setStats] = useState<AdminStats | null>(null);
  // The panel is non-critical chrome, but a silent failure used to leave it
  // stuck on an infinite spinner-looking empty state — loading and failure
  // now render honest states (skeleton rows / an inline retry), so the
  // moment is self-explanatory without ever shouting.
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // Who polls the stats feed (2026-11-25 remote-monitor pass): seesOpsBell —
  // the ADMIN tier by legacy behavior, plus dynamic roles carrying
  // analytics.view (the same checklist the /api/admin/stats gate reads).
  // The EVALUATOR tier keeps its legacy no-bell behavior (system-tier branch).
  const seesBell = seesOpsBell(user);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<AdminStats>("/api/admin/stats");
      setStats(data);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoaded(true);
    }
  }, []);

  // Mount fetch + 30 s silent poll while the tab is visible — the ONE shared
  // polling hook (adds the same refetch-on-focus the other boards have; the
  // panel still refetches on open).
  useEffect(() => {
    if (!seesBell) return;
    void load();
  }, [seesBell, load]);
  useSilentPoll({ intervalMs: 30_000, load, enabled: seesBell });

  // Refetch whenever the panel opens.
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  if (!seesBell) return null;

  const attention: Item[] = [
    {
      label: "applications awaiting review",
      singular: "application awaiting review",
      count: stats?.pendingReview ?? 0,
      go: () => navigate("review-queue"),
    },
    {
      label: "job deadlines this week",
      singular: "job deadline this week",
      count: stats?.needsAttention.deadlinesThisWeek ?? 0,
      go: () => navigate("recruitment"),
    },
  ];
  const updates: Item[] = [
    {
      label: "incomplete applicant profiles",
      singular: "incomplete applicant profile",
      count: stats?.needsAttention.incompleteProfiles ?? 0,
      go: () => navigate("candidates", { status: "incomplete" }),
    },
  ];
  const system: Item[] = [
    {
      label: "failed logins (24h)",
      singular: "failed login (24h)",
      count: stats?.needsAttention.failedLogins24h ?? 0,
      go: () => navigate("settings", { tab: "audit" }),
    },
  ];
  const groups: { group: string; rows: Item[] }[] = [
    { group: "Needs attention", rows: attention },
    { group: "Updates", rows: updates },
    { group: "System", rows: system },
  ];
  const total = groups.reduce(
    (sum, g) => sum + g.rows.reduce((n, r) => n + r.count, 0),
    0
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="relative grid h-11 w-11 place-items-center rounded-full text-stone transition-colors hover:bg-fog hover:text-ink"
          aria-label={`Notifications${total > 0 ? ` (${total} new)` : ""}`}
        >
          <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
          {total > 0 && (
            <span className="num absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[11px] font-medium text-primary-foreground">
              {total > 99 ? "99+" : total}
            </span>
          )}
        </button>
      </PopoverTrigger>
      {/* min(340px, 100vw-2rem): the popover must never exceed a 320px phone
          viewport (Radix can reposition but cannot shrink a fixed width). */}
      <PopoverContent align="end" className="w-[min(340px,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="text-sm font-medium text-ink">Notifications</p>
          <span className="dlg-pill bg-fog px-2.5 py-0.5 text-[11px] font-medium text-graphite">
            {loadError && loaded ? "—" : `${total} item${total === 1 ? "" : "s"}`}
          </span>
        </div>

        {loadError && loaded ? (
          <div className="px-4 py-8 text-center">
            <p className="text-sm font-medium text-ink">Couldn&rsquo;t load notifications</p>
            <p className="mt-1 text-xs text-pebble">Check your connection and try again.</p>
            <button
              type="button"
              onClick={() => void load()}
              className="focus-ring dlg-ghost mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 text-xs font-medium"
            >
              <RefreshCcw className="h-3 w-3" aria-hidden="true" /> Retry
            </button>
          </div>
        ) : !loaded ? (
          <div className="space-y-3 px-4 py-6" aria-busy="true" aria-label="Loading notifications">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center justify-between gap-3">
                <div className="skel h-3.5 w-40 rounded-full" />
                <div className="skel h-3.5 w-6 rounded-full" />
              </div>
            ))}
          </div>
        ) : total === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-pebble">You&rsquo;re up to date</p>
        ) : (
          <div className="max-h-96 overflow-y-auto scroll-thin p-2">
            {groups.map((g) => {
              const rows = g.rows.filter((r) => r.count > 0);
              if (rows.length === 0) return null;
              return (
                <div key={g.group} className="mb-1">
                  <p className="eyebrow px-3 pb-1 pt-2">{g.group}</p>
                  {rows.map((r) => (
                    <button
                      key={r.label}
                      onClick={() => {
                        setOpen(false);
                        r.go();
                      }}
                      className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xs px-3 text-left transition-colors hover:bg-fog"
                    >
                      <span className="text-sm text-stone">
                        <span className="num font-medium text-ink">{r.count}</span>{" "}
                        {r.count === 1 ? r.singular : r.label}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-pebble" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export default NotificationCenter;
