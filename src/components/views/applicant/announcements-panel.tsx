"use client";

// ============================================================================
// RMIS — Announcements rail (2026-11-24 user directive, pixel-lock pass;
// 2026-11-25 compact type pass; 2026-11-25 header-on-leading-card fix):
// the applicant home's desktop top-right slot, REPLACING the mini profile.
// Every announcement is its OWN white rounded card. The HEADER (blue mega-
// phone + "Announcements" + "View All →" → the shared all-announcements
// drawer) lives on the LEADING card only — the user's reference mock shows
// card 2+ as notice-only surfaces (repeating the header on every card
// inflated each card by ~64px, which made settleClip() pin the viewport to
// a single short card: the rail read SHORTER than the vector hero instead
// of the mock's "a little bit longer"). The notice sits directly on the
// card surface (the crop has NO inner box): a 4px blue accent bar flush
// with the card's left edge, an 8px dot leading the semibold title, then
// the body and the calendar-date row aligned under the title text, with a
// 12px gap between cards.
// 2026-11-25 (user directive): the rail's type read a step LARGE next to
// the rest of the page — the 2xl header hit 24px, ABOVE the app's
// documented 21px section step (F2: one fixed step at every width so the
// ladder never reads upside-down), and the notice text (18/17/15px)
// outsized even the drawer's own announcement cards (15/14/12px). The rail
// now WEARS THE APP'S STEPS: header = the 21px section step (its 22px
// megaphone mirrors the section-tick's 5×22px), notice = the drawer card's
// exact steps (15px title / 14px body / 12px date — same content, same
// steps), header pads pt-5/pb-4 with NO 2xl bumps, skeletons shrink to
// match. Same anatomy, same repeated header — one step down in scale.
// The COLUMN is the viewport — on lg+ it fills the top row's height exactly
// (absolute inset-0 over the hero column, whose hero + CAREERS heading set
// the row height) minus the caller's 48px bottom inset, and the rest
// scrolls (scroll-thin + snap). Because the row height is content-driven,
// where the viewport's bottom edge lands is otherwise pure luck: on wide
// screens the cut fell between cards (smooth rounded bottom), on narrower
// or shorter desktops it chopped a card mid-body — the sharp bottom edge
// the user reported. settleClip() removes the luck: it walks the rendered
// card heights and pins the viewport's bottom to the LAST CARD THAT FULLY
// FITS, so the section always ends on a card's rounded corners at every
// desktop size (a taller row simply reveals more whole cards).
// Data: GET /api/announcements (ANY_SESSION) — mount fetch + quiet retry on
// focus via the shared poll hook; a failure never blanks the page, it
// renders an inline retry card.
// 2026-11-30 (desktop dashboard-mock replica pass — the EMPTY-STATE card):
// the mock's announcements card wears a PALE-BLUE INNER BOX with the solid
// blue info crest + the one-line "No announcements yet." copy, and the
// header KEEPS its "View All →" affordance in the empty state (the drawer
// renders the same zero-notice truth). Populated rails are untouched.
// 2026-11-30b (user directive — "for the desktop view on the announcement
// empty result use this for it", upload/announcementbg.png): the empty
// card's notice box is now the OPERATOR'S ARTWORK itself — the wide
// info-crest + megaphone banner (copy baked in) rendered full-bleed under
// the header, exactly like the desktop homepage's operator-banner empty
// state (baked-light artwork shipped as-is in both themes). The image's
// load resizes the card, so onLoad re-runs settleClip() to keep the rail
// ending on a whole card.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Calendar, Megaphone, X } from "lucide-react";
import { Drawer } from "@/components/motion/drawer";
import { apiFetch, formatDate } from "@/lib/client";
import { type AnnouncementWire } from "@/lib/router";
import { useBoardData } from "@/lib/use-board-data";

/** The rail's card shell — white rounded surface, hairline border, and the
 *  soft diffused shadow the row's other cards carry. shrink-0 keeps every
 *  card at its natural height in the constrained flex column (they must
 *  OVERFLOW into the scroll, never compress). snap-start lets a scroll
 *  rest land on a card boundary instead of mid-card. */
const railCardShell =
  "shrink-0 snap-start overflow-hidden rounded-2xl border border-divider/70 bg-card shadow-[0_1px_2px_rgba(7,30,66,0.05),0_12px_32px_-16px_rgba(7,30,66,0.16)]";

/** Card header — the crop's row at the app's own steps (2026-11-25 compact
 *  pass): 22px blue megaphone (mirrors the section-tick's 5×22px), the 21px
 *  semibold display title (THE section step — the same fixed step PageHeader
 *  uses, so this header and the Careers heading across the row read as
 *  peers), "View All →" at the standard 14px link step, 24px side padding.
 *  The link is omitted on the error card only — the mock's EMPTY card keeps
 *  its View All affordance (2026-11-30 desktop replica). */
function RailCardHeader({ onViewAll }: { onViewAll?: () => void }) {
  return (
    <div className="flex items-center gap-3 px-6 pt-5 pb-4">
      <Megaphone aria-hidden="true" className="h-[22px] w-[22px] shrink-0 text-metric-blue" />
      <h2 className="min-w-0 flex-1 font-display text-[21px] font-semibold leading-[1.2] text-ink">
        Announcements
      </h2>
      {onViewAll && (
        <button
          type="button"
          onClick={onViewAll}
          aria-haspopup="dialog"
          className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-md text-sm font-semibold text-primary transition-colors hover:text-metric-blue"
        >
          View All
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** One announcement rail card — ONE notice directly on the card surface:
 *  the blue accent bar is flush with the card's left edge (spanning exactly
 *  from the notice block's top to its bottom), the dot leads the semibold
 *  title, and the body + date align with the title text (pl-4 = dot + gap).
 *  Notice steps = the drawer card's exact steps (2026-11-25: 15px title /
 *  14px body / 12px date — same content, same steps as AnnouncementCard, so
 *  the rail can never out-type the drawer). `leading` (card 1 only) mounts
 *  the shared header row above the notice — the reference mock's card 2+
 *  are notice-only (2026-11-25 header-on-leading-card fix). */
function AnnouncementRailCard({
  announcement,
  onViewAll,
  leading = false,
}: {
  announcement: AnnouncementWire;
  onViewAll: () => void;
  leading?: boolean;
}) {
  return (
    <article data-rail-card className={`${railCardShell} pb-4`}>
      {leading && <RailCardHeader onViewAll={onViewAll} />}
      <div className="relative">
        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-metric-blue" />
        <div className="pt-2 pr-6 pl-8">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-metric-blue"
            />
            <h3 className="min-w-0 text-[15px] font-semibold leading-snug text-ink">
              {announcement.title}
            </h3>
          </div>
          <p className="mt-2 pl-4 text-sm leading-relaxed text-stone">
            {announcement.body}
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 pl-4 text-xs text-stone">
            <Calendar aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ash" />
            {formatDate(announcement.publishedAt)}
          </p>
        </div>
      </div>
    </article>
  );
}

/** One boxed notice card — the View All drawer's item (the drawer keeps the
 *  inset-box treatment; the rail itself carries the flush surface replica). */
function AnnouncementCard({ announcement }: { announcement: AnnouncementWire }) {
  return (
    <article className="relative overflow-hidden rounded-xl border border-divider/60 bg-background py-3.5 pr-4 pl-5">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-metric-blue" />
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-metric-blue" />
        <h3 className="min-w-0 text-[15px] font-semibold leading-snug text-ink">
          {announcement.title}
        </h3>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-stone">{announcement.body}</p>
      <p className="mt-2.5 flex items-center gap-1.5 text-xs text-stone">
        <Calendar aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ash" />
        {formatDate(announcement.publishedAt)}
      </p>
    </article>
  );
}

/** Announcements rail — the desktop top-right slot of the applicant home.
 *  On lg+ the section ABSOLUTELY fills its grid cell (the caller makes the
 *  cell relative) but stops 48px short of the row's bottom edge — user
 *  directive 2026-11-24: the container must end clearly ABOVE the Job
 *  Opportunities section, not crowd it. The hero column still sets the row;
 *  settleClip() then pins the scroll viewport's bottom to the last card
 *  that fully fits, so whatever the row height turns out to be, the rail
 *  ends on a whole card (never a mid-card chop) and the rest scrolls. */
export function AnnouncementsPanel() {
  // The §13 board discipline (trio + loud/silent split + mount + 60s poll)
  // lives in useBoardData — this component keeps only its presentation.
  const { data: rows, error, load } = useBoardData<AnnouncementWire[]>({
    fetch: () => apiFetch<AnnouncementWire[]>("/api/announcements"),
    failureMessage: "Unable to load announcements",
    pollMs: 60_000,
  });
  const [viewAllOpen, setViewAllOpen] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  /** Pin the viewport's bottom edge to a CARD BOUNDARY. Walks the rendered
   *  card heights (+ the flex gap) and sizes the viewport to the last card
   *  that fully fits the section, plus the viewport's own tail padding —
   *  the bottom-most card therefore always shows its rounded bottom. Below
   *  lg the section grows with its content (no definite height) and must
   *  never be clipped, so the inline height is cleared there. When not even
   *  one card fits, fall back to h-full — a cut is unavoidable and h-full
   *  is the least surprising reply. */
  const settleClip = useCallback(() => {
    const section = sectionRef.current;
    const viewport = viewportRef.current;
    if (!section || !viewport) return;
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      if (viewport.style.height !== "") viewport.style.height = "";
      return;
    }
    const available = section.clientHeight;
    const styles = window.getComputedStyle(viewport);
    const gap = parseFloat(styles.rowGap) || 0;
    const tail = parseFloat(styles.paddingBottom) || 0;
    const cards = Array.from(viewport.querySelectorAll<HTMLElement>("[data-rail-card]"));
    let used = 0;
    let count = 0;
    if (available > 0) {
      for (const card of cards) {
        const next = used + (count > 0 ? gap : 0) + card.offsetHeight;
        if (next + tail > available) break;
        used = next;
        count += 1;
      }
    }
    const height = count > 0 ? `${Math.round(used + tail)}px` : "";
    if (viewport.style.height !== height) viewport.style.height = height;
  }, []);

  // Re-settle whenever the geometry can change: any section resize (the
  // hero column sets the row, so window resizes, sidebar collapse and font
  // swaps all land here), the lg breakpoint itself, and webfont metric
  // swaps (document.fonts.ready re-measures once text settles).
  useEffect(() => {
    settleClip();
    const section = sectionRef.current;
    const mq = window.matchMedia("(min-width: 1024px)");
    const onMq = () => settleClip();
    mq.addEventListener("change", onMq);
    let ro: ResizeObserver | undefined;
    if (section && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => settleClip());
      ro.observe(section);
    }
    void document.fonts.ready
      .then(() => settleClip())
      .catch(() => undefined);
    return () => {
      mq.removeEventListener("change", onMq);
      ro?.disconnect();
    };
  }, [settleClip]);

  // The data swap changes WHICH cards exist (skeleton → cards, retry card,
  // drawer rows) — re-measure right after the DOM commits.
  useEffect(() => {
    settleClip();
  }, [rows, error, settleClip]);

  const announcements = rows ?? [];
  const openViewAll = useCallback(() => setViewAllOpen(true), []);

  return (
    <section
      ref={sectionRef}
      aria-label="Announcements"
      className="lg:absolute lg:inset-x-0 lg:top-0 lg:bottom-12"
    >
      {/* The rail viewport — the COLUMN scrolls: the visible run ends on a
          whole card (settleClip) with clear air before the jobs board, the
          rest one wheel-tick away (scroll-thin hairline + card snap). */}
      <div
        ref={viewportRef}
        className="scroll-thin flex h-full snap-y snap-proximity flex-col gap-3 overflow-y-auto pr-1 pb-1"
      >
        {rows === null && !error ? (
          <div data-rail-card className="flex shrink-0 snap-start flex-col gap-3" aria-hidden="true">
            <div className="skel h-[190px] rounded-2xl" />
            <div className="skel h-[190px] rounded-2xl" />
          </div>
        ) : error ? (
          <article data-rail-card className={railCardShell}>
            <RailCardHeader />
            <div className="px-6 pb-4">
              <p className="text-sm text-stone">Couldn&rsquo;t load the announcements.</p>
              <button
                type="button"
                onClick={() => void load(false)}
                className="focus-ring mt-2 text-sm font-semibold text-primary underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </article>
        ) : announcements.length === 0 ? (
          // 2026-11-30b (user directive): the empty card carries the
          // operator's announcementbg.png artwork full-bleed — info crest,
          // "No announcements yet. / Stay tuned for the latest updates and
          // recruitment advisories." copy and the megaphone are baked into
          // the image (alt text carries the message for readers). The header
          // KEEPS its View All affordance (the drawer renders the same
          // zero-notice truth); the load re-settles the card clip.
          <article data-rail-card className={railCardShell}>
            <RailCardHeader onViewAll={openViewAll} />
            <img
              src="/announcementbg.png"
              alt="No announcements yet. Stay tuned for the latest updates and recruitment advisories."
              className="block w-full"
              loading="eager"
              onLoad={() => settleClip()}
            />
          </article>
        ) : (
          announcements.map((a, i) => (
            <AnnouncementRailCard
              key={a.id}
              announcement={a}
              onViewAll={openViewAll}
              leading={i === 0}
            />
          ))
        )}
      </div>

      {/* "View All" — the right-side drawer with EVERY announcement in full
          (same card anatomy, same scroll treatment, history-drawer header). */}
      <Drawer
        open={viewAllOpen}
        onOpenChange={setViewAllOpen}
        side="right"
        ariaLabel="All announcements"
        className="sm:w-96"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-3.5 pb-2.5 pt-3 sm:px-5 sm:pb-4 sm:pt-5">
          <div className="min-w-0">
            <p className="eyebrow">Portal Notices</p>
            <h2 className="mt-0 font-display text-sm font-medium tracking-[0.01em] text-ink sm:mt-1 sm:text-lg">
              Announcements
            </h2>
            <p className="mt-0.5 text-[10px] text-stone sm:text-xs">
              {announcements.length} {announcements.length === 1 ? "notice" : "notices"} posted
            </p>
          </div>
          <button
            type="button"
            onClick={() => setViewAllOpen(false)}
            aria-label="Close"
            className="focus-ring grid h-7 w-7 shrink-0 place-items-center rounded-full border border-divider bg-background text-stone transition-colors hover:bg-fog hover:text-ink sm:h-9 sm:w-9"
          >
            <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
            {announcements.map((a) => (
              <AnnouncementCard key={a.id} announcement={a} />
            ))}
          </div>
        </div>
      </Drawer>
    </section>
  );
}
