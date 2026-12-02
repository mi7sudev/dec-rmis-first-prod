"use client";

// ============================================================================
// RMIS — Public landing (spec §7.1): the anonymous job explorer.
// USER DIRECTIVE 2026-11-24 — FULL BOARD PARITY, REVERSED: the applicant
// Job Opportunities board (views/jobs/applicant-jobs-board.tsx) evolved past
// this landing (Task 69 enterprise-minimal pass) and the two surfaces
// diverged; the user wants ONE job-opportunities UI everywhere: "update the
// frontpage job opportunities page to have the same ui that we have on the
// applicant job opportunities". The landing now renders the board's exact
// anatomy:
//   TOP   · the shared enterprise PageHeader (eyebrow "Careers" · tick-bar
//           "Job Opportunities" heading · description) — the navy marketing
//           hero band retires from this surface and the heading is a plain
//           static string (enterprise-minimal: no chromatic reveal).
//   LEFT  · the board's toolbar lens row (ToolbarSearch lens with inline
//           clear · "Sort · value" token · "N of M" scope pill while
//           searching) over the board's OWN register card — `JobListCard`
//           is imported from
//           applicant-jobs-board.tsx (title · Applied pill · division ·
//           salary + the tinted DeadlinePill · clamped snippet · posted age
//           · bookmark; mobile quick-view chevron → View Details).
//   RIGHT · the board's sticky posting pane rendering the SHARED JobDetail
//           (jobs/posting-detail.tsx) — display title, divide-divider icon
//           meta strip, brand-blue Apply + ghost Save, description,
//           Qualifications / Compensation, folded Competency Requirements.
//           The pane keeps the LANDING's sticky offsets (lg:top-[88px] — the
//           public SiteHeader rides above this pane; the workspace board
//           pins at top-6 because its shell has no sticky header).
// Frontpage-specific behavior kept: the shared apply gate (anonymous
// "Apply" opens the sign-in prompt — useApplyFlow), saves persist in
// localStorage (lib/use-saved-jobs), 30 s silent poll + focus refetch,
// footer pinned to the real bottom (mt-auto anatomy via min-h-screen flex).
// Data from GET /api/jobs?limit=200; the applications array on each job
// personalizes the gold "Applied" pill exactly like the board (always empty
// for anonymous visitors — the pill simply never renders here).
//
// MOBILE REFERENCE PASS (user directive 2026-11-28 — the operator's mock):
// below sm the landing wears the mock's presentation — floating arcs over
// the workspace gradient (the lower-edge waves retire from phones), the
// mock's hero lockup (CAREERS eyebrow + dash · display-bold navy title ·
// roomy slate description), and the zero-postings state becomes the
// illustrated scene card (ui/empty-board-scene.tsx: browser-window mock +
// generated figures). DESKTOP JOINS THE SCENE (user directive 2026-11-30 —
// "update the desktop job opportunities page to match the vector or svg
// that we have on the mobile view"): the scene serves every viewport now,
// centered at the mock's phone-native width above sm; the supplied
// vector4.png artwork retires from the boards. Dark mode keeps the prior
// canvas (the mock is a light-mode design); the mobile pieces and the scene
// carry dark variants so both themes stay coherent.
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { toast } from "@/lib/toast";
import { SiteHeader } from "@/components/shell/site-header";
import { Footer } from "@/components/shell/footer";
import { WavesBackdrop } from "@/components/shell/waves-backdrop";
import { useApplyFlow } from "@/components/apply/apply-dialogs";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  PageHeader,
  StatusPill,
} from "@/components/ui/shell";
import { EmptyBoardScene } from "@/components/ui/empty-board-scene";
import { BriefcaseArt, SearchArt } from "@/components/ui/empty-illustrations";
import { Toolbar, ToolbarSearch } from "@/components/ui/toolbar";
import { Alert, AlertAction, AlertContent, AlertDescription, AlertIcon } from "@/components/motion/alert";
import {
  MorphSelect,
  MorphSelectContent,
  MorphSelectItem,
  MorphSelectTrigger,
  MorphSelectValue,
} from "@/components/motion/select-morph";
import { apiFetch, deadlineState, errorMessage, humanize } from "@/lib/client";
import { BLOCKED_SOURCE_MESSAGE } from "@/lib/blocked-source-client";
import { useBlockedSource } from "@/lib/use-blocked-source";
import { BlockedSourceNotice } from "@/components/views/security-enforcement-notice";
import { divisionFullName } from "@/lib/constants";
import { useSavedJobs } from "@/lib/use-saved-jobs";
import { useSilentPoll } from "@/lib/use-silent-poll";
import { navigate, type JobWire } from "@/lib/router";
import { jobPlace } from "@/lib/job-meta";
import { isActiveApplicationStatus } from "@/lib/status";
import { JobListCard } from "@/components/views/jobs/applicant-jobs-board";
import { JobDetail } from "@/components/views/jobs/posting-detail";
// 2026-11-30 (user directive): the chromatic Opportunities/Openings headline
// is BACK — the beui reveal the 2026-11-26 enterprise-minimal pass retired
// rides both of this view's headings again (phone hero + sm+ PageHeader).
import { ChromaticTextReveal } from "@/components/motion/chromatic-text-reveal";

// Sort keys — the same trio as the Job Opportunities board.
type SortKey = "newest" | "deadline" | "salary";

// ── View ────────────────────────────────────────────────────────────────────

export default function PublicLanding() {
  const [jobs, setJobs] = useState<JobWire[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Last non-null error — keeps the BEUI alert's exit animation populated with
  // content while the message state has already cleared.
  const [lastError, setLastError] = useState<string | null>(null);
  useEffect(() => {
    if (error !== null) setLastError(error);
  }, [error]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  // Single-line browse filter — the board's capsule lens row.
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");
  const [isDesktop, setIsDesktop] = useState(false);
  const lastJson = useRef("");
  const paneRef = useRef<HTMLDivElement>(null);
  const { saved, toggle: toggleSave } = useSavedJobs();
  // Blocked-source pass (2026-11-26): when the blocklist gate refuses this
  // browser, the small destructive alert gives way to the full Security
  // Enforcement Notice — the user-supplied warning card, text resolving
  // through the @beui/text-scramble cascade.
  const sourceBlocked = useBlockedSource();
  // Shared apply gate — anonymous visitors get the sign-in prompt, complete
  // applicants get the confirm flow (same as the board), incomplete profiles
  // are sent to finish their profile first.
  const { requestApply, dialogs } = useApplyFlow();

  const load = useCallback(async (silent: boolean) => {
    try {
      // `public=1` — the PUBLIC board contract (2026-11-25 officers pass):
      // the frontpage always shows every published posting, even for a
      // signed-in division-scoped officer. Division scoping applies to the
      // STAFF surfaces (recruitment table, job workspace) after login, never
      // to the public frontpage ("every role sees all the jobs on the
      // frontpage; once logged in they see their division's jobs").
      const data = await apiFetch<JobWire[]>("/api/jobs?limit=200&public=1");
      const json = JSON.stringify(data);
      if (!silent || json !== lastJson.current) {
        lastJson.current = json;
        setJobs(data);
      }
      setError(null);
    } catch (e) {
      if (!silent) setError(errorMessage(e, "Failed to load positions"));
    }
  }, []);

  // Mount fetch + 30 s silent poll + refetch on focus (the ONE shared
  // polling hook, spec §13 cadence).
  useEffect(() => {
    void load(false);
  }, [load]);
  useSilentPoll({ intervalMs: 30_000, load });

  // Breakpoint sync — desktop keeps both panes; mobile swaps list ↔ detail.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const openJobs = useMemo(
    () => (jobs ?? []).filter((j) => !deadlineState(j.deadlineDate).overdue),
    [jobs]
  );

  // Active-application map — the gold "Applied" pill source, the SAME read
  // the board speaks. The jobs API personalizes `applications` per job for
  // the signed-in applicant; on the anonymous landing the array is always
  // empty, so the pill simply never renders.
  const appliedIds = useMemo(() => {
    const set = new Set<number>();
    for (const j of jobs ?? []) {
      if ((j.applications ?? []).some((a) => isActiveApplicationStatus(a.status))) set.add(j.id);
    }
    return set;
  }, [jobs]);

  // Filter + sort over the open corpus — the needle covers every line the
  // register cards actually display: title, position title, item number and
  // division name (a visitor typing "metrology" must match the card that
  // reads "Metrology Laboratory"). Sort = the board trio (Newest · Deadline ·
  // Salary desc).
  const filteredOpenJobs = useMemo(() => {
    let list = openJobs;
    const needle = query.trim().toLowerCase();
    if (needle) {
      list = list.filter((j) =>
        `${j.title} ${j.position?.positionTitle ?? ""} ${j.position?.itemNumber ?? ""} ${
          j.position?.division ? divisionFullName(j.position.division) : ""
        } ${jobPlace(j)}`
          .toLowerCase()
          .includes(needle)
      );
    }
    const deadlineTime = (j: JobWire) =>
      j.deadlineDate ? new Date(j.deadlineDate).getTime() : Number.POSITIVE_INFINITY;
    const sorted = [...list];
    if (sort === "newest") {
      sorted.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    } else if (sort === "deadline") {
      sorted.sort((a, b) => deadlineTime(a) - deadlineTime(b));
    } else {
      sorted.sort((a, b) => (b.position?.salaryAmount ?? -1) - (a.position?.salaryAmount ?? -1));
    }
    return sorted;
  }, [openJobs, query, sort]);

  const selectedJob = useMemo(
    () => openJobs.find((j) => j.id === selectedId) ?? null,
    [openJobs, selectedId]
  );

  // Desktop opens with the first posting pre-selected (board behavior) and
  // snaps to the top of the FILTERED register whenever the current selection
  // is filtered out (search/sort) or closed by a poll — the posting pane
  // never lags the register.
  useEffect(() => {
    if (
      isDesktop &&
      filteredOpenJobs.length > 0 &&
      !filteredOpenJobs.some((j) => j.id === selectedId)
    ) {
      setSelectedId(filteredOpenJobs[0].id);
    }
  }, [isDesktop, filteredOpenJobs, selectedId]);

  useEffect(() => {
    if (selectedId !== null && !openJobs.some((j) => j.id === selectedId)) {
      setSelectedId(openJobs[0]?.id ?? null);
    }
  }, [openJobs, selectedId]);

  // Board behavior — a freshly picked posting opens from the top, even when
  // the previous posting was scrolled deep into its body.
  useEffect(() => {
    if (paneRef.current) paneRef.current.scrollTop = 0;
  }, [selectedId]);

  const select = useCallback(
    (id: number) => {
      setSelectedId(id);
      if (!window.matchMedia("(min-width: 1024px)").matches) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    []
  );

  const saveAndToast = useCallback(
    (job: JobWire) => {
      const wasSaved = saved.includes(job.id);
      toggleSave(job.id);
      if (wasSaved) {
        // Undo stays consistent across all three bookmark surfaces (frontpage,
        // jobs board, posting page) — same words, same six-second window.
        toast.success("Removed from your saved jobs", {
          description: "You can restore it from this message.",
          duration: 6000,
          action: { label: "Undo", onClick: () => toggleSave(job.id) },
        });
      } else {
        toast.success(`Saved ${humanize(job.position?.positionTitle || job.title)}`);
      }
    },
    [saved, toggleSave]
  );

  const showList = isDesktop || selectedId === null;
  const showDetail = isDesktop || selectedId !== null;

  return (
    // Viewport-adaptive board (no app pinning): a normal min-h-screen flex
    // column whose footer always sits at the real bottom — pinned to the
    // viewport on short pages, pushed down naturally on tall ones.
    // Canvas (user directive 2026-11-26): the OLD RMIS gradient blue wash
    // with the WavesBackdrop SVG sweeping the lower edge — the root is
    // relative so the waves anchor here; the sticky header, relative main
    // and relative footer paint over them (layering contract in
    // waves-backdrop.tsx).
    <div className="relative flex min-h-screen flex-col bg-workspace workspace-canvas">
      {/* MOBILE SKY (reference mock) — floating arcs over the same workspace
          gradient below sm; the waves retire from phones. sm+ keeps the
          WavesBackdrop sweep exactly as before; dark mode keeps the plain
          dark canvas (both decorations hide). */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden sm:hidden dark:hidden"
      >
        <div className="absolute -right-24 top-8 size-72 rounded-full bg-[#E4EDFA]/70" />
        <div className="absolute -right-20 top-[36%] size-80 rounded-full bg-[#EAF1FB]/70" />
        <div className="absolute -left-24 top-[54%] size-72 rounded-full bg-[#E4EEFA]/70" />
        <div className="absolute -right-16 bottom-[6%] size-64 rounded-full bg-[#DFEAF8]/60" />
        <div className="absolute -left-14 bottom-[20%] size-48 rounded-full bg-[#E9F1FA]/50" />
      </div>
      <div className="hidden sm:block">
        <WavesBackdrop />
      </div>
      <SiteHeader />

      {/* Wide-screen grid — the landing shares the workspace shell's 1600px
          page max-width; the floating header pill matches. */}
      <main className="relative mx-auto w-full max-w-[1600px] flex-1 px-5 pb-10 pt-7 sm:px-6 lg:px-8">
        {/* MOBILE HERO (reference mock) — CAREERS eyebrow + dash, display
            bold navy title, roomy description. sm+ keeps the board-parity
            PageHeader (below) exactly as before. */}
        <div className="sm:hidden">
          <p className="flex items-center gap-3 text-[13px] font-semibold uppercase tracking-[0.24em] text-[#5C6E90] dark:text-[#9DB0CC]">
            Careers
            <span aria-hidden className="h-[3px] w-10 rounded-full bg-[#2E62E9]" />
          </p>
          {/* 2026-11-30 (user directive): the chromatic reveal is restored —
              "Job" stays static ink and "Opportunities ⇄ Openings" cycles on
              the beui sweep (10 s rest, the cadence the original mounting
              used). --chromatic-fg mirrors the h1's own navy/dark ink so the
              revealed word matches its static prefix in both themes. */}
          <h1 className="mt-3 [--chromatic-fg:#17244B] text-[36px] font-bold leading-[1.06] tracking-[-0.02em] text-[#17244B] dark:text-[#E6ECF6] dark:[--chromatic-fg:#E6ECF6]">
            <ChromaticTextReveal
              prefix="Job"
              words={["Opportunities", "Openings"]}
              foregroundColor="var(--chromatic-fg)"
              pauseDuration={10}
            />
          </h1>
          <p className="mt-3 max-w-[42ch] text-[16.5px] leading-[1.5] text-[#5C6E90] dark:text-[#9DB0CC]">
            Every open post at DOST-MIRDC. Review each posting, then apply
            before its deadline.
          </p>
        </div>

        {/* Board-parity page header (user directive 2026-11-24) — the
            applicant board's exact PageHeader anatomy: eyebrow · tick-bar
            heading · description. The count pills and the manual
            RefreshButton are retired (user direction 2026-11-24): the board
            is live — 30 s silent poll + focus refetch — so there is nothing
            to refresh by hand and the tallies read as filler next to a dead
            button.
            2026-11-30 (user directive): the heading is the chromatic reveal
            again — "Job" static in the section ink, "Opportunities ⇄
            Openings" sweeping behind the 10 s rest (var(--section-ink) is
            the exact color .section-heading wears in BOTH themes).
            Mobile reference pass: phones render the mock hero above instead,
            so the shared header only mounts from sm up. */}
        <PageHeader
          className="hidden sm:block"
          eyebrow="Careers"
          title={
            <ChromaticTextReveal
              prefix="Job"
              words={["Opportunities", "Openings"]}
              foregroundColor="var(--section-ink)"
              pauseDuration={10}
            />
          }
          description="Every open post at DOST-MIRDC. Review each posting, then apply before its deadline."
        />

        {sourceBlocked || error === BLOCKED_SOURCE_MESSAGE ? (
          // Blocked source — the Security Enforcement Notice replaces the
          // bare "Access denied for this source." alert (user directive
          // 2026-11-26: "display the warning … instead of just simple access
          // denied for this source"). The silent poll keeps failing behind
          // it; the notice is the only surface while the block stands.
          <BlockedSourceNotice className="mt-6" />
        ) : (
          <Alert variant="destructive" open={error !== null} className="mt-6">
            <AlertIcon />
            <AlertContent>
              <AlertDescription>{error ?? lastError}</AlertDescription>
              {error !== null && (
                <AlertAction>
                  <Button
                    type="button"
                    variant="link"
                    size="md"
                    className="min-h-[44px] text-metric-blue underline underline-offset-2"
                    onClick={() => void load(false)}
                  >
                    Try again
                  </Button>
                </AlertAction>
              )}
            </AlertContent>
          </Alert>
        )}
        {error !== null ? null : jobs === null ? (
          <div className="mt-6 space-y-3.5" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skel h-32" />
            ))}
          </div>
        ) : openJobs.length === 0 ? (
          // Zero postings — the ONE illustrated scene card on every viewport
          // (exact-replica vector pass 2026-11-30: ui/empty-board-scene.tsx
          // is a single viewBox SVG now, so the whole cast scales together
          // and the card grows past the old max-w-sm cap on desktop without
          // anything drifting — the mock at phone width, the same replica
          // scaled up from sm up).
          <div className="relative mx-auto mt-6 w-full max-w-sm sm:mt-8 sm:max-w-[560px] lg:max-w-[680px]">
            <EmptyBoardScene />
          </div>
        ) : (
          // Board-parity two-pane layout — the posting pane sizes to its own
          // content, capped at the LIVE viewport height; the register is a
          // plain block that scrolls with the page. The grid row reserves
          // 100dvh + 128px so the sticky pane keeps travel room even when the
          // register is shorter than the posting. The pane keeps the
          // LANDING's header-aware pin offset (lg:top-[88px] — the public
          // sticky SiteHeader rides above it).
          <div className="mt-6 grid grid-cols-1 gap-8 sm:mt-8 lg:min-h-[calc(100dvh+128px)] lg:grid-cols-[minmax(340px,430px)_minmax(0,1fr)]">
            {/* Left · the register — plain block, natural height, scrolls
                with the page (NOT sticky). */}
            {showList && (
              <div aria-label="Job opportunities list" className="scroll-thin">
                {/* Toolbar lens row (board parity) — the ONE 40px control
                    step carrying the shared ToolbarSearch lens (inline
                    clear), the Sort token (muted key · ink value) and the
                    "N of M" scope readout while a search is active. */}
                <Toolbar>
                  <ToolbarSearch
                    value={query}
                    onChange={setQuery}
                    label="Search positions"
                    placeholder="Search position, item no., or division…"
                    widthClassName="min-w-0 flex-1 sm:max-w-sm"
                  />
                  <MorphSelect
                    className="w-fit min-w-[150px] shrink-0"
                    value={sort}
                    onValueChange={(v) => setSort(v as SortKey)}
                  >
                    <MorphSelectTrigger className="min-h-[40px] rounded-md!">
                      <span className="flex min-w-0 items-center gap-2">
                        <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-ash" aria-hidden />
                        <span className="min-w-0 truncate text-meta">
                          <span className="text-ash">Sort</span>
                          <span className="mx-1.5 opacity-40" aria-hidden>·</span>
                          <MorphSelectValue />
                        </span>
                      </span>
                    </MorphSelectTrigger>
                    <MorphSelectContent>
                      <MorphSelectItem value="newest">Newest</MorphSelectItem>
                      <MorphSelectItem value="deadline">Deadline</MorphSelectItem>
                      <MorphSelectItem value="salary">Salary desc</MorphSelectItem>
                    </MorphSelectContent>
                  </MorphSelect>
                  {query.trim() !== "" && (
                    <StatusPill
                      status={`${filteredOpenJobs.length} of ${openJobs.length}`}
                      variant="neutral"
                      className="num"
                    />
                  )}
                </Toolbar>

                {filteredOpenJobs.length === 0 ? (
                  <div className="mt-3.5 rounded-2xl bg-fog text-stone">
                    <EmptyState
                      art={<SearchArt />}
                      title="No positions match your search"
                      description="Try a different term or clear the search to see every opening."
                      action={
                        <Button
                          type="button"
                          variant="secondary"
                          size="md"
                          className="min-h-[44px] px-6"
                          onClick={() => setQuery("")}
                        >
                          Clear search
                        </Button>
                      }
                    />
                  </div>
                ) : (
                  <div className="mt-3.5 space-y-3.5">
                    {filteredOpenJobs.map((job) => (
                      <JobListCard
                        key={job.id}
                        job={job}
                        selected={selectedId === job.id}
                        expanded={expandedId === job.id}
                        saved={saved.includes(job.id)}
                        applied={appliedIds.has(job.id)}
                        interactive={isDesktop}
                        onSelect={() => select(job.id)}
                        onToggle={() => setExpandedId(expandedId === job.id ? null : job.id)}
                        onSave={() => saveAndToast(job)}
                        onOpenDetails={() => navigate("job-opportunities", { job: String(job.id) })}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Right · the posting — ONE sticky, viewport-capped scroller.
                The pane keeps the LANDING's header-aware pin offset (the
                sticky SiteHeader rides above it; the workspace board pins at
                top-6 because its shell has no sticky header). On mobile it
                is a plain block (single-pane swap, page scroll). */}
            {showDetail && (
              <div
                ref={paneRef}
                className="scroll-thin lg:sticky lg:top-[88px] lg:self-start lg:max-h-[calc(100dvh-112px)] lg:overflow-y-auto lg:pr-2"
              >
                {selectedJob ? (
                  <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
                    <JobDetail
                      job={selectedJob}
                      saved={saved.includes(selectedJob.id)}
                      applied={appliedIds.has(selectedJob.id)}
                      onApply={() => requestApply(selectedJob)}
                      onSave={() => saveAndToast(selectedJob)}
                      onBack={() => setSelectedId(null)}
                    />
                  </div>
                ) : (
                  <div className="rounded-2xl bg-fog text-stone">
                    <EmptyState
                      art={<BriefcaseArt />}
                      title="Select a position"
                      description="Choose a role from the list to read the full posting."
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

      </main>

      <Footer wide />
      {/* Shared apply dialog (confirm / MQR / done), mounted once. */}
      {dialogs}
    </div>
  );
}
