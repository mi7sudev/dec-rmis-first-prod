"use client";

// ============================================================================
// RMIS — Candidate detail (spec §7.11, `#/candidate?id=<applicantId>`). FULL
// LIVE profile from the admin applicants API — every section, document and
// application on file, with deep links into the review workspace. Focus
// refresh only — no poll (spec §13).
// Dossier-kit pass (2026-11-24, user direction): the page renders through the
// SAME presentation language as the Review Queue modal (views/dossier-kit —
// "same ui ux on the complete profile page just like on what we have in
// review queue modal"): DossierSectionCard headers with icon-chip tones and
// count pills, the composed About card (bio + contact tiles + personal-facts
// grid + character references), the Work Experience stat strip + reui
// timeline with gutter month-year ranges, the shadowed white credential
// entry cards, and the kind-chip document rows with the shared preview
// modal. The live registry rows are structurally identical projections of
// the frozen snapshot rows, so the kit renders both byte-identically. The
// page-level chrome (PageHeader back affordance, KPI cards, the application
// history list with its review-workspace deep links) stays on the shared
// shell primitives.
// Enterprise-minimal pass (2026-11-24): Skeleton loading anatomy, sm-up KPI
// skeleton parity, tokenized timeline rail re-centered over the 20px dot.
// ============================================================================

import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight, Award, BadgeCheck, BookOpen, BriefcaseBusiness, ClipboardList,
  FileText, GraduationCap, MessageSquareWarning, Phone, UserRound,
} from "lucide-react";
import {
  EmptyNote, EmptyState, ErrorCard, KpiCard, MonogramAvatar, PageHeader,
  SkeletonKpis, SkeletonRows, StatusDot, StatusPill,
} from "@/components/ui/shell";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, errorMessage, formatDate, fullName } from "@/lib/client";
import { glyphForStatus, variantForCompletion, variantForStatus } from "@/lib/status-ui";
import { isRejectedStatus } from "@/lib/status";
import { navigate, useHashRoute } from "@/lib/router";
import { useFocusRefresh } from "@/lib/use-focus-refresh";
import { ctaBtn, ghostBtn } from "@/components/ui/buttons";
import {
  DossierSectionCard, DossierAbout, DossierDocuments,
  ExperienceTimeline, EducationList, TrainingList, EligibilityList, AwardList,
  str, type DossierRow,
} from "@/components/views/dossier-kit";

// ── Wire shapes ─────────────────────────────────────────────────────────────

type Row = Record<string, unknown>;

type DocumentRow = {
  id: string;
  originalName: string;
  fileName: string;
  category: string;
  status: string;
  filePath: string;
  mimeType: string;
  size: number;
  createdAt: string;
};

type ApplicantDetail = {
  id: number;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  extensionName: string | null;
  emailAddress: string | null;
  mobileNumber: string | null;
  contactNumber: string | null;
  contactNumberSec: string | null;
  telephoneNumber: string | null;
  gender: string | null;
  civilStatus: string | null;
  birthDate: string | null;
  birthPlace: string | null;
  presentAddress: string | null;
  isProfileComplete: boolean;
  /** Resolved profile-photo URL (lib/avatar via the admin detail payload). */
  avatarUrl?: string | null;
  user: { id: string; email: string; username: string; role: string; blocked: boolean } | null;
  educations: Row[];
  workExperiences: Row[];
  trainings: Row[];
  eligibilities: Row[];
  awards: Row[];
  documents: DocumentRow[];
  characterReferences: Row[];
  applications: {
    id: number;
    status: string;
    /** The recorded decision reason (rejection "why") — null when none. */
    reason: string | null;
    dateApplied: string;
    jobId: number;
    positionTitle: string | null;
    jobTitle: string;
  }[];
};

// ── Registry ────────────────────────────────────────────────────────────────

export default function CandidateDetail() {
  const { params } = useHashRoute();
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0;

  const [detail, setDetail] = useState<ApplicantDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!valid) return;
      if (!silent) setError(null);
      try {
        const data = await apiFetch<ApplicantDetail>(`/api/admin/applicants/${id}`);
        setDetail(data);
      } catch (e) {
        if (!silent) setError(errorMessage(e, "Failed to load the candidate"));
      }
    },
    [id, valid]
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Focus refresh only (no poll — spec §13).
  useFocusRefresh(load);

  if (!valid) {
    return (
      <div className="dlg-card py-6">
        <EmptyState
          icon={UserRound}
          tone="slate"
          title="No candidate selected"
          description="Open a candidate from the registry to see their full profile."
          action={
            <button type="button" className={ctaBtn} onClick={() => navigate("candidates")}>
              Go to candidates
            </button>
          }
        />
      </div>
    );
  }

  if (error) {
    return (
      <ErrorCard
        title="Couldn't load the candidate"
        description={error}
        onRetry={() => void load()}
        secondary={
          <button type="button" className={ghostBtn} onClick={() => navigate("candidates")}>
            Back to candidates
          </button>
        }
      />
    );
  }

  if (!detail) {
    return (
      <div className="space-y-6">
        {/* Header skeleton (shared anatomy) */}
        <div aria-hidden="true" className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <Skeleton className="h-12 w-12 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-7 w-1/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
        </div>
        <SkeletonKpis count={4} className="sm:grid-cols-4" />
        <SkeletonRows rows={6} />
      </div>
    );
  }

  const name = fullName(detail);
  const latestApp = detail.applications[0] ?? null;
  const latestPosition = latestApp ? latestApp.positionTitle || latestApp.jobTitle : null;

  // Dossier-kit rows: the live payload rows are schemaless projections of the
  // frozen snapshot rows (same PDS field names), so the shared renderers read
  // them identically. The full detail row doubles as the About card's profile
  // projection (email / phones / gender / civil status / birth / address).
  const edus = detail.educations as DossierRow[];
  const exps = detail.workExperiences as DossierRow[];
  const trainings = detail.trainings as DossierRow[];
  const eligs = detail.eligibilities as DossierRow[];
  const awards = detail.awards as DossierRow[];
  const refs = detail.characterReferences as DossierRow[];

  // Every phone on record rides the About card's contact list, below the
  // canonical email / phone / address trio (the modal's trio + extras).
  const extraContact = [
    detail.contactNumber && detail.contactNumber !== detail.mobileNumber
      ? { icon: Phone, value: detail.contactNumber }
      : null,
    detail.contactNumberSec ? { icon: Phone, value: detail.contactNumberSec } : null,
    detail.telephoneNumber ? { icon: Phone, value: detail.telephoneNumber } : null,
  ].filter((r): r is { icon: typeof Phone; value: string } => Boolean(r && str(r.value)));

  return (
    <div className="space-y-6">
      {/* Enterprise page header (PageHeader) — shared anatomy across all views,
          with the labelled back affordance, identity monogram, and status pills */}
      <PageHeader
        back={{ label: "Back to Candidates", onClick: () => navigate("candidates") }}
        leading={<MonogramAvatar name={name} size={48} warm src={detail.avatarUrl} />}
        title={name}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {latestPosition && <span>{latestPosition}</span>}
            {latestApp && (
              <>
                <span aria-hidden>·</span>
                <span className="num">Applied {formatDate(latestApp.dateApplied)}</span>
              </>
            )}
            <span aria-hidden>·</span>
            <span className="num">#{detail.id}</span>
            {detail.user && (
              <>
                <span aria-hidden>·</span>
                <span>{detail.user.username}</span>
              </>
            )}
          </span>
        }
        actions={
          <>
            <StatusPill
              status={detail.isProfileComplete ? "Complete profile" : "Incomplete profile"}
              variant={variantForCompletion(detail.isProfileComplete)}
            />
            {latestApp && <StatusPill status={latestApp.status} />}
          </>
        }
      />

      {/* Bevel cloud stat grid — canonical shell KpiCards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <KpiCard icon={ClipboardList} tone="info" label="Applications" value={detail.applications.length} />
        <KpiCard icon={GraduationCap} tone="neutral" label="Education" value={detail.educations.length} />
        <KpiCard icon={BriefcaseBusiness} tone="neutral" label="Experience" value={detail.workExperiences.length} />
        <KpiCard icon={FileText} tone="neutral" label="Documents" value={detail.documents.length} />
      </div>

      {/* Dossier sections — the review modal's exact card anatomy via the
          shared kit (About → Work Experience → credential lists → Documents);
          a full page stacks every section, so no tab nav is needed here. */}
      <DossierAbout
        profile={detail as unknown as DossierRow}
        refs={refs}
        exps={exps}
        edus={edus}
        eligs={eligs}
        fallbackEmail={detail.emailAddress}
        extraContact={extraContact}
      />

      <DossierSectionCard
        title="Work Experience"
        icon={BriefcaseBusiness}
        tone="blue"
        count={detail.workExperiences.length || undefined}
      >
        <ExperienceTimeline rows={exps} />
      </DossierSectionCard>

      <DossierSectionCard
        title="Education"
        icon={GraduationCap}
        tone="blue"
        count={detail.educations.length || undefined}
      >
        <EducationList rows={edus} />
      </DossierSectionCard>

      <DossierSectionCard
        title="Training"
        icon={BookOpen}
        tone="gold"
        count={detail.trainings.length || undefined}
      >
        <TrainingList rows={trainings} />
      </DossierSectionCard>

      <DossierSectionCard
        title="Eligibility"
        icon={BadgeCheck}
        tone="emerald"
        count={detail.eligibilities.length || undefined}
      >
        <EligibilityList rows={eligs} />
      </DossierSectionCard>

      <DossierSectionCard
        title="Awards"
        icon={Award}
        tone="rose"
        count={detail.awards.length || undefined}
      >
        <AwardList rows={awards} />
      </DossierSectionCard>

      <DossierSectionCard
        title="Documents"
        icon={FileText}
        tone="slate"
        count={detail.documents.length || undefined}
      >
        <DossierDocuments docs={detail.documents} />
      </DossierSectionCard>

      {/* Applications timeline — every application on file, most recent first,
          deep-linking into the review workspace. */}
      <DossierSectionCard
        title="Applications"
        icon={ClipboardList}
        tone="plum"
        count={detail.applications.length || undefined}
      >
        {detail.applications.length === 0 ? (
          // The kit's quiet empty voice — the dossier sections above speak
          // EmptyNote, so the Applications section does too.
          <EmptyNote>No applications on file.</EmptyNote>
        ) : (
          <div className="relative before:absolute before:bottom-4 before:left-[13.5px] before:top-4 before:w-px before:bg-divider before:content-['']">
            {detail.applications.map((app) => (
              <button
                key={app.id}
                type="button"
                className="group/row relative flex w-full items-center gap-3 rounded-lg py-3 pl-1 pr-2 text-left transition-colors hover:bg-fog/60 focus-ring"
                onClick={() => navigate("evaluator-review", { id: String(app.id) })}
                aria-label={`Open review workspace for ${app.positionTitle || app.jobTitle}`}
              >
                <StatusDot variant={variantForStatus(app.status)} glyph={glyphForStatus(app.status) ?? undefined} className="relative shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{app.positionTitle || app.jobTitle}</p>
                  <p className="num mt-0.5 text-xs text-stone">Applied {formatDate(app.dateApplied)}</p>
                  {/* 2026-11-26 user direction — the recorded decision reason
                      rides the backtrack view: a rejected row speaks WHY, so
                      reopening the applicant never loses the story. */}
                  {isRejectedStatus(app.status) && app.reason && app.reason.trim() !== "" && (
                    <p className="mt-1 flex min-w-0 items-start gap-1 text-xs text-stone">
                      <MessageSquareWarning className="mt-0.5 h-3 w-3 shrink-0 text-[var(--bad)]" aria-hidden />
                      <span className="min-w-0 break-words" title={app.reason}>
                        Reason: “{app.reason}”
                      </span>
                    </p>
                  )}
                </div>
                <StatusPill status={app.status} />
                <ArrowUpRight
                  className="h-4 w-4 shrink-0 text-pebble transition-transform group-hover/row:translate-x-0.5"
                  aria-hidden
                />
              </button>
            ))}
          </div>
        )}
      </DossierSectionCard>
    </div>
  );
}
