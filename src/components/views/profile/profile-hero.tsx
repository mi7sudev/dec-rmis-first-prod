"use client";

// ============================================================================
// RMIS — Profile builder · the premium identity hero (profile replica pass).
//
// The wizard header (back circle + "My Profile" + Mark-Complete CTA) is
// REPLACED by the reference design's identity banner: the initials/photo
// avatar with the verified check badge, the display name, the role pill, the
// email + contact row, the completion ring with its % readout, and — over the
// glass-tower art on the right — the "Profile Up to Date" stamp with the
// "Last updated" caption. While the record is incomplete the stamp slot
// hands over to the Mark Profile as Complete CTA (canMarkComplete, still
// gated on every section's green check) or a quiet amber "Profile In
// Progress" pill — so the Task 15/62/88 gate, its tour hook
// ([data-tour="mark-complete-desktop"]) and the §7.4 flow all keep working
// from the same spot, top-right.
//
// USER REQUEST — the photo upload moved here from the Personal Information
// identity block: the monogram/photo disc IS the uploader. The camera badge
// marks the affordance at the universal bottom-right slot (the verified
// check yields and now rides top-right); click / Enter / Space picks a file
// and drag & drop works too. It runs the SAME single photo pipeline as
// Account Settings › Profile photo — POST /api/applicant/documents with
// category=PROFILE_PICTURE (replace semantics + transactional avatarPath
// sync) — then fires onPhotoUpdated so profile + session truth reload and
// every avatar surface (shell, mini profile, people tables) reconciles.
// Errors ride toasts (the banner has no alert slot); a failed pick keeps its
// preview so the disc stays honest about what was chosen.
//
// Data is REAL account data only: name/email/mobile from the saved applicant
// record (session fallbacks before it loads), the % from the shared
// computeProfileCompletion math, updatedAt from the Prisma stamp.
// ============================================================================

import { useState } from "react";
import { CalendarClock, Camera, Check, CircleDashed, Loader2, Mail, Phone } from "lucide-react";
import { toast } from "@/lib/toast";
import { apiUpload, ApiClientError } from "@/lib/client";
import { avatarUrlFromPath } from "@/lib/avatar";
import { useFileUpload } from "@/hooks/use-file-upload";
import { AvatarImage } from "@/components/ui/avatar-image";
import { navigate, type SessionUser } from "@/lib/router";
import { cn } from "@/lib/utils";
import type { ApplicantProfile } from "./section-types";
import { initialsOf } from "./section-types";

/** ISO datetime → "Oct 24, 2026" (the reference's short-month stamp).
 *  Unparseable input renders nothing (the caption hides itself). */
function formatStamp(v: string | null | undefined): string | null {
  const raw = (v ?? "").trim();
  if (raw === "") return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
}

// Photo picker contract — mirrors Account Settings › Profile photo
// (profile-photo-card): same ACCEPT list, same 10 MB cap (the route's).
const PHOTO_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/bmp";
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

type PhotoDocumentRow = { id: string; filePath: string; originalName: string };

/** The hero's completion ring — the mini-profile's solid Metric-Blue arc on a
 *  divider track, scaled up to the banner's 44px readout (no inner text; the
 *  percentage is displayed exactly once, beside the ring). */
function HeroRing({ pct }: { pct: number }) {
  const R = 30;
  const C = 2 * Math.PI * R;
  return (
    <div
      className="relative h-11 w-11 shrink-0"
      role="img"
      aria-label={`${pct}% profile complete`}
    >
      <svg viewBox="0 0 72 72" className="h-full w-full -rotate-90">
        <circle cx="36" cy="36" r={R} fill="none" className="stroke-divider" strokeWidth="7.5" />
        {pct > 0 && (
          <circle
            cx="36"
            cy="36"
            r={R}
            fill="none"
            className="stroke-metric-blue motion-safe:transition-[stroke-dasharray] duration-700 ease-out"
            strokeWidth="7.5"
            strokeLinecap="round"
            strokeDasharray={`${(pct / 100) * C} ${C}`}
          />
        )}
      </svg>
    </div>
  );
}

export function ProfileHero({
  user,
  profile,
  pct,
  isComplete,
  canMarkComplete,
  marking,
  onMarkComplete,
  onPhotoUpdated,
  className,
}: {
  user: SessionUser | null;
  profile: ApplicantProfile | null;
  /** Completion % (shared §7.4 math). */
  pct: number;
  isComplete: boolean;
  canMarkComplete: boolean;
  marking: boolean;
  onMarkComplete: () => void;
  /** Fired after a successful avatar upload — the parent reloads profile +
   *  session truth so every avatar surface reconciles (same composed reload
   *  the Account Settings photo card fires). */
  onPhotoUpdated: () => void | Promise<void>;
  /** Layout hook — the phones' restored form-first view hides the banner
   *  (hidden lg:block): the pre-replica mobile UI the user kept is the
   *  compact wizard strip + section cards, with no identity surface. */
  className?: string;
}) {
  const displayName =
    [profile?.firstName ?? user?.firstName, profile?.lastName ?? user?.lastName]
      .map((p) => (p ?? "").trim())
      .filter(Boolean)
      .join(" ") || "Applicant";
  const initials = initialsOf(profile?.firstName ?? user?.firstName, profile?.lastName ?? user?.lastName);
  const avatarUrl = profile?.avatarUrl ?? user?.applicant?.avatarUrl ?? null;
  const email = (profile?.emailAddress ?? "").trim() || user?.email || "";
  const mobile = (profile?.mobileNumber ?? "").trim();
  const stamp = formatStamp(profile?.updatedAt);

  // ── Photo upload (user request — the affordance moved here from the
  //    Personal Information identity block). Exact same state model as the
  //    Account Settings card: pick → validate → upload IMMEDIATELY (no save
  //    step); success swaps the preview to the server URL and reloads; a
  //    failed pick keeps its local preview and the reason rides a toast.
  const [photoBusy, setPhotoBusy] = useState(false);
  /** Instant-feedback override — the URL from the just-completed upload. */
  const [freshUrl, setFreshUrl] = useState<string | null>(null);

  const [
    { files, isDragging },
    {
      clearFiles,
      handleDragEnter,
      handleDragLeave,
      handleDragOver,
      handleDrop,
      openFileDialog,
      getInputProps,
    },
  ] = useFileUpload({
    maxFiles: 1,
    maxSize: PHOTO_MAX_BYTES,
    accept: PHOTO_ACCEPT,
    multiple: false,
    onFilesChange: (next) => {
      // Only a REAL picked file triggers the pipeline (clearFiles also fires
      // this callback with an empty array — that is not an upload).
      const picked = next[0];
      if (picked && picked.file instanceof File) void uploadPhoto(picked.file);
    },
    onError: (errs) => {
      const first = errs[0];
      if (first) toast.error("Photo not added", { description: first });
    },
  });

  async function uploadPhoto(file: File) {
    setPhotoBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", "PROFILE_PICTURE");
      const doc = await apiUpload<PhotoDocumentRow>("/api/applicant/documents", form);
      // uuid filename → the URL is new on every replace (no stale cache).
      setFreshUrl(avatarUrlFromPath(doc.filePath));
      clearFiles(); // server truth landed — drop the local blob preview
      await onPhotoUpdated(); // profile + session reload → every avatar surface
      setFreshUrl(null);
    } catch (e) {
      // The picked file stays as the preview (what the user chose is still
      // on screen); the banner has no alert slot, so the reason rides a toast.
      toast.error("Photo not saved", {
        description:
          e instanceof ApiClientError ? e.message : "Upload failed — please try again.",
      });
    } finally {
      setPhotoBusy(false);
    }
  }

  const pickedPhoto = files[0];
  const previewUrl = freshUrl ?? pickedPhoto?.preview ?? avatarUrl;

  return (
    <section
      aria-label="Profile summary"
      className={cn(
        "relative overflow-hidden rounded-2xl border border-border bg-card",
        className
      )}
    >
      {/* Glass-tower art — the reference's right-side photo, blended into the
          wash with a left fade (mask) so the card edge stays soft. Decorative
          only: aria-hidden, pointer-events-none, clipped by the card. */}
      <img
        src="/profile-building.png?v=2"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[34%] object-cover lg:block"
        style={{
          maskImage: "linear-gradient(to right, transparent 0%, black 34%)",
          WebkitMaskImage: "linear-gradient(to right, transparent 0%, black 34%)",
        }}
      />
      {/* Soft neutral fade so the photo merges into the card instead of
          cutting (decorative, aria-hidden). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden bg-[linear-gradient(90deg,transparent_55%,rgba(250,250,250,0.4)_78%,rgba(244,244,245,0.55)_100%)] lg:block"
      />

      <div className="relative flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:gap-5 lg:px-8 lg:py-6">
        {/* Avatar — the "MD" monogram/photo disc IS the photo upload (user
            request: the affordance moved here from the Personal Information
            identity block). Click / Enter / Space opens the picker, drag &
            drop works, and the camera badge marks the affordance at the
            universal bottom-right slot; the verified check yields and now
            rides top-right. The disc clips its OWN content (overflow-hidden
            + rounded-full holds the initials/photo); both badges ride
            OUTSIDE the clip as siblings — inside the disc, the circular
            boundary slices them in half (same wrapper/disc/badge split the
            retired identity block used). */}
        <div className="relative mx-auto shrink-0 sm:mx-0">
          <div
            role="button"
            tabIndex={0}
            aria-label={
              previewUrl
                ? `Change profile photo for ${displayName}`
                : `Upload profile photo for ${displayName}`
            }
            title="Upload profile photo"
            onClick={() => {
              if (!photoBusy) openFileDialog();
            }}
            onKeyDown={(e) => {
              if (photoBusy) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openFileDialog();
              }
            }}
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className={cn(
              "focus-ring group/avatar relative block cursor-pointer rounded-full transition-transform duration-200",
              photoBusy ? "cursor-progress" : "hover:scale-[1.03] active:scale-[0.98]",
              isDragging && "scale-[1.03]"
            )}
          >
            <input {...getInputProps()} className="sr-only" aria-label="Choose profile photo" />

            <span
              className={cn(
                "relative grid h-20 w-20 place-items-center overflow-hidden rounded-full bg-[#0b2d55] text-[26px] font-semibold text-white ring-2 transition-shadow lg:h-24 lg:w-24 lg:text-[30px]",
                isDragging ? "ring-primary" : "ring-white/70 dark:ring-white/25"
              )}
            >
              {previewUrl ? <AvatarImage src={previewUrl} alt="" /> : initials}
              {/* Pipeline overlay — the photo stays visible under the spinner
                  so the swap never reads as a flash of empty state. */}
              {photoBusy && (
                <span className="absolute inset-0 grid place-items-center bg-ink/50">
                  <Loader2 className="h-5 w-5 animate-spin text-white" aria-hidden="true" />
                </span>
              )}
            </span>

            {/* Camera badge — the upload affordance, bottom-right on the
                navy disc (same badge anatomy the identity block used). */}
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full bg-[#0b2d55] text-white ring-[3px] ring-white transition-colors group-hover/avatar:bg-primary dark:ring-white/25"
            >
              <Camera className="h-3.5 w-3.5" />
            </span>

            {/* Verified check — moved to the top-right edge. */}
            {isComplete && (
              <span
                className="absolute -top-1 -right-1 grid h-7 w-7 place-items-center rounded-full bg-[var(--ok)] text-white ring-[3px] ring-white"
                title="Profile complete"
              >
                <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
              </span>
            )}
          </div>
        </div>

        {/* Identity — name, role pill, contact row, ring readout. */}
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <div className="flex min-w-0 flex-col items-center gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-1">
            <h2 className="font-display truncate text-[22px] font-semibold leading-tight text-ink lg:text-[30px]">
              {displayName}
            </h2>
            <span className="dlg-pill shrink-0 bg-cloud px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-stone">
              {user?.role ?? "APPLICANT"}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] leading-snug text-stone sm:justify-start lg:gap-x-6">
            {email && (
              <span className="flex min-w-0 items-center gap-1.5">
                <Mail aria-hidden="true" className="h-4 w-4 shrink-0 text-ash" />
                <span className="truncate">{email}</span>
              </span>
            )}
            {mobile && (
              <span className="flex min-w-0 items-center gap-1.5">
                <Phone aria-hidden="true" className="h-4 w-4 shrink-0 text-ash" />
                <span className="num truncate">{mobile}</span>
              </span>
            )}
            {/* Completion readout — ring, bold %, state label. The vertical
                hairline matches the reference's divider before this metric. */}
            <span className="flex items-center gap-3 max-sm:w-full max-sm:justify-center sm:ms-1 sm:border-l sm:border-divider/70 sm:ps-6">
              <HeroRing pct={pct} />
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="num font-display text-lg font-semibold text-ink">{pct}%</span>
                <span
                  className={cn(
                    "text-xs font-medium",
                    isComplete ? "text-[var(--ok)]" : "text-warn"
                  )}
                >
                  Profile {isComplete ? "Complete" : "In Progress"}
                </span>
              </span>
            </span>
          </div>
        </div>

        {/* Stamp column — top-right over the tower art. Complete → the
            reference's green "Profile Up to Date" pill; ready-but-unmarked →
            the Mark Complete CTA (the Task 15 gate, tour hook intact);
            otherwise the quiet amber in-progress pill. "Last updated" rides
            beneath whenever the record carries the stamp. */}
        <div className="relative z-10 flex flex-col items-center gap-1.5 sm:items-end">
          {isComplete ? (
            <span
              className="inline-flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-[13px] font-semibold text-[var(--ok)] shadow-[0_1px_3px_rgba(7,30,66,0.12)] ring-1 ring-divider/60 backdrop-blur"
              role="status"
            >
              <span className="grid h-5 w-5 place-items-center rounded-full bg-[var(--ok)] text-white">
                <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
              </span>
              Profile Up to Date
            </span>
          ) : canMarkComplete ? (
            <button
              type="button"
              onClick={onMarkComplete}
              disabled={marking}
              data-tour="mark-complete-desktop"
              className="dlg-cta focus-ring inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 text-sm disabled:pointer-events-none disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden="true" /> Mark Profile as Complete
            </button>
          ) : (
            <span
              className="inline-flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-[13px] font-semibold text-warn shadow-[0_1px_3px_rgba(7,30,66,0.12)] ring-1 ring-divider/60 backdrop-blur"
              role="status"
              title="Fill every section (1–7) — green checks — to enable Mark Complete"
            >
              <CircleDashed className="h-4 w-4" aria-hidden="true" />
              Profile In Progress
            </span>
          )}
          {stamp && (
            <p className="flex items-center gap-1 text-[11px] leading-none text-stone/80">
              <CalendarClock aria-hidden="true" className="h-3 w-3" />
              Last updated: <span className="num">{stamp}</span>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
