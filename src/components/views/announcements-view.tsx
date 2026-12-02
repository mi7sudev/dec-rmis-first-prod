"use client";

// ============================================================================
// RMIS — Announcements view (2026-11-30, mobile tab bar pass): the full-page
// notice board behind the mobile tab bar's ANNOUNCEMENT tab (Home · Jobs ·
// Announcement · More). The applicant home's desktop rail
// (views/applicant/announcements-panel) stays the lg+ home surface; this view
// gives the tab its own destination on every role + breakpoint, fed by the
// same ANY_SESSION feed (GET /api/announcements).
//
// Presentation reuses the established announcement vocabulary so every
// surface reads as one system:
//   • notice cards  = the View-All drawer's boxed card anatomy
//     (views/applicant/announcements-panel AnnouncementCard): white rounded
//     surface, flush blue accent bar, dot + semibold title, body, date.
//   • empty state   = the rail's dashboard-mock pale-blue inner box
//     ("No announcements yet.") with the solid blue info crest.
//   • failure       = the shared ErrorCard with a Retry that re-runs the
//     loader (a failure never blanks the page silently).
// Data discipline: useBoardData (mount fetch + 60s silent poll + focus
// refetch — the §13 board contract), same as the rail.
// ============================================================================

import { Calendar, Megaphone } from "lucide-react";
import { useBoardData } from "@/lib/use-board-data";
import { apiFetch, formatDate } from "@/lib/client";
import { type AnnouncementWire } from "@/lib/router";
import { ErrorCard, PageHeader } from "@/components/ui/shell";

/** One boxed notice card — the View-All drawer's exact card anatomy so the
 *  tab's page, the home rail's drawer and the rail itself read as one feed. */
function AnnouncementNoticeCard({ announcement }: { announcement: AnnouncementWire }) {
  return (
    <article className="relative overflow-hidden rounded-xl border border-divider/60 bg-background py-3.5 pr-4 pl-5 shadow-[0_1px_2px_rgba(7,30,66,0.04)]">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-metric-blue" />
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-metric-blue" />
        <h2 className="min-w-0 text-[15px] font-semibold leading-snug text-ink">
          {announcement.title}
        </h2>
      </div>
      <p className="mt-1 pl-4 text-sm leading-relaxed text-stone">{announcement.body}</p>
      <p className="mt-2.5 flex items-center gap-1.5 pl-4 text-xs text-stone">
        <Calendar aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ash" />
        {formatDate(announcement.publishedAt)}
      </p>
    </article>
  );
}

export default function AnnouncementsView() {
  // §13 board discipline (trio + loud/silent split + mount + 60s poll) — the
  // one shared hook, same as the applicant home's announcements rail.
  const { data: rows, error, load } = useBoardData<AnnouncementWire[]>({
    fetch: () => apiFetch<AnnouncementWire[]>("/api/announcements"),
    failureMessage: "Unable to load announcements",
    pollMs: 60_000,
  });

  const announcements = rows ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Portal Notices"
        title="Announcements"
        description={
          rows === null && !error
            ? "Loading the agency notice feed…"
            : `${announcements.length} ${announcements.length === 1 ? "notice" : "notices"} posted`
        }
        leading={
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[var(--accent-wash)]"
          >
            <Megaphone className="h-[22px] w-[22px] text-metric-blue" />
          </span>
        }
      />

      {rows === null && !error ? (
        // Skeletons — the rail's own loading anatomy, sized for the page list.
        <div className="flex flex-col gap-3" aria-hidden="true" aria-busy="true">
          <div className="skel h-[132px] rounded-2xl" />
          <div className="skel h-[132px] rounded-2xl" />
          <div className="skel h-[132px] rounded-2xl" />
        </div>
      ) : error ? (
        <ErrorCard
          title="Couldn't load the announcements"
          description={error}
          onRetry={() => void load(false)}
        />
      ) : announcements.length === 0 ? (
        // The dashboard mock's empty card (the rail's exact inner box): the
        // pale-blue well with the solid blue info crest + the one-line copy.
        <div className="dlg-card p-5 sm:p-6">
          <div className="flex items-center gap-3 rounded-2xl bg-[#EAF1FD] px-4 py-3.5 dark:bg-[#1E2A3C]">
            <span
              aria-hidden="true"
              className="grid size-[22px] shrink-0 place-items-center rounded-full bg-[#2062E9]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="white"
                strokeWidth={2.5}
                strokeLinecap="round"
                className="size-3"
              >
                <path d="M12 16v-4.5" />
                <path d="M12 8h.01" strokeWidth={3} />
              </svg>
            </span>
            <p className="text-[15px] font-medium text-ink dark:text-[#DCE7F8]">
              No announcements yet.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {announcements.map((a) => (
            <AnnouncementNoticeCard key={a.id} announcement={a} />
          ))}
        </div>
      )}
    </div>
  );
}
