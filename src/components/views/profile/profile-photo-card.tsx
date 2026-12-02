"use client";

// ============================================================================
// RMIS — Profile photo upload (Account Settings › Profile photo).
//
// Task 37 (user QA): the old strip ("description + Replace photo / Remove"
// pill buttons beside a bare sr-only file input) read as half-built plumbing
// on a production system. The card is REBUILT on the official ReUI avatar
// upload block (@reui/c-file-upload-2 — hooks/use-file-upload + reui/alert):
// a round dashed drop-target avatar, drag & drop or click to pick, an X
// overlay to remove, and a proper error alert — no raw file-input chrome
// anywhere. It also MOVES OFF the profile page: the photo is optional
// account furniture, not part of the PDS forms, so it now lives on
// Account Settings (applicant accounts only) and profile-view no longer
// mounts it.
//
// Write path unchanged (exactly ONE pipeline for photos): uploads POST
// /api/applicant/documents with category=PROFILE_PICTURE (its replace
// semantics + transactional avatarPath sync), removal DELETEs the avatar
// document, which clears the denormalized avatarPath. The applicant's face
// keeps feeding every people surface (kanban cards, registry and queue
// tables, dossier headers, mini profile, nav rail, mobile bar) — surfaces
// reconcile through the parent's onUpdated (profile refetch + session
// refresh); the uuid filename in the response URL cache-busts for free.
//
// State model (deliberately simple):
//   • pick → the hook validates size/type, previews instantly, and the file
//     uploads IMMEDIATELY (the old instant-apply contract — no Save step).
//   • success → hook state cleared (blob URL revoked), onUpdated() pulls
//     fresh profile + session truth, preview falls back to avatarUrl.
//   • failure → the picked file STAYS as the preview (honest about what was
//     chosen), the API error renders in the alert; X discards the pick and
//     falls back to the saved photo. The hook's own size/type errors render
//     through the same alert.
//   • X → discards a picked file, or (saved photo, none picked) deletes the
//     server document. Both states can't mix because success clears the pick.
// ============================================================================

import { useState } from "react";
import { formatBytes, useFileUpload } from "@/hooks/use-file-upload";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { CircleAlertIcon, Loader2, UserIcon, XIcon } from "lucide-react";
import { apiFetch, apiUpload, ApiClientError } from "@/lib/client";
import { avatarUrlFromPath } from "@/lib/avatar";
import { AvatarImage } from "@/components/ui/avatar-image";
import { cn } from "@/lib/utils";
import type { ApplicantProfile } from "./section-types";

const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/bmp";
const MAX_BYTES = 10 * 1024 * 1024; // mirror of the route's 10 MB cap

type DocumentRow = { id: string; filePath: string; originalName: string };

export function ProfilePhotoCard({
  profile,
  displayName,
  onUpdated,
}: {
  profile: ApplicantProfile | null;
  /** Display name (alt text voice only — the empty state is the ReUI icon). */
  displayName: string;
  /** Composed parent reload (profile refetch + session refresh) fired after
   *  a successful upload OR remove so every surface reconciles. */
  onUpdated: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  /** Instant-feedback override — the URL from the just-completed upload. */
  const [freshUrl, setFreshUrl] = useState<string | null>(null);

  const [
    { files, isDragging, errors },
    {
      removeFile,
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
    maxSize: MAX_BYTES,
    accept: ACCEPT,
    multiple: false,
    onFilesChange: (next) => {
      // Only a REAL picked file triggers the pipeline (removeFile/clearFiles
      // also fire this callback with an empty array — those are not uploads).
      const picked = next[0];
      if (picked && picked.file instanceof File) void uploadFile(picked.file);
    },
  });

  const savedUrl = freshUrl ?? profile?.avatarUrl ?? null;
  const canDeleteSaved = !!profile?.avatarDocId && !freshUrl;
  const currentFile = files[0];
  const previewUrl = currentFile?.preview ?? savedUrl;
  const name = displayName || "Profile photo";

  async function uploadFile(file: File) {
    setApiError(null);
    setBusy("upload");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", "PROFILE_PICTURE");
      const doc = await apiUpload<DocumentRow>("/api/applicant/documents", form);
      // uuid filename → the URL is new on every replace (no stale cache).
      setFreshUrl(avatarUrlFromPath(doc.filePath));
      clearFiles(); // the pick is now server truth — drop the local copy
      await onUpdated();
      // Refresh landed (profile now carries the NEW avatarDocId) — drop the
      // instant-feedback override so the saved-photo affordances (X delete)
      // engage again. On a failed refresh the override stays: the preview
      // keeps showing what was actually saved and the stale docId can never
      // be deleted by mistake.
      setFreshUrl(null);
    } catch (e) {
      // The pick stays as the preview (what the user chose is still on
      // screen); the reason it did not save renders below.
      setApiError(e instanceof ApiClientError ? e.message : "Upload failed — please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function deleteSavedPhoto() {
    if (!profile?.avatarDocId) return;
    setApiError(null);
    setBusy("remove");
    try {
      await apiFetch(`/api/applicant/documents/${profile.avatarDocId}`, { method: "DELETE" });
      setFreshUrl(null);
      await onUpdated();
    } catch (e) {
      setApiError(e instanceof ApiClientError ? e.message : "Could not remove the photo — please try again.");
    } finally {
      setBusy(null);
    }
  }

  /** X overlay — discard the picked file, or delete the saved photo. The two
      states never coexist: a successful upload clears the pick. */
  const handleRemove = () => {
    if (busy) return;
    if (currentFile) removeFile(currentFile.id);
    else if (canDeleteSaved) void deleteSavedPhoto();
  };

  const showRemove = !busy && (!!currentFile || canDeleteSaved);
  const hasError = errors.length > 0 || !!apiError;

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Round avatar target — click / Enter / Space opens the picker; a
          dragged image drops straight into the same pipeline. */}
      <div className="relative">
        <div
          role="button"
          tabIndex={0}
          aria-label={previewUrl ? `Change profile photo for ${name}` : `Upload profile photo for ${name}`}
          className={cn(
            "group/avatar relative h-24 w-24 cursor-pointer overflow-hidden rounded-full border border-dashed transition-colors",
            "border-divider hover:border-stone/40 focus-ring",
            isDragging ? "border-primary bg-primary/5" : "",
            previewUrl && "border-solid border-divider bg-white",
            busy && "cursor-progress",
          )}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onClick={() => {
            if (!busy) openFileDialog();
          }}
          onKeyDown={(e) => {
            if (busy) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openFileDialog();
            }
          }}
        >
          <input {...getInputProps()} className="sr-only" aria-label="Choose profile photo" />

          {previewUrl ? (
            <AvatarImage src={previewUrl} alt="" />
          ) : (
            <span className="flex h-full w-full items-center justify-center">
              <UserIcon className="size-6 text-stone" aria-hidden="true" />
            </span>
          )}

          {/* Pipeline overlay — the photo stays visible under the spinner so
              the swap never reads as a flash of empty state. */}
          {busy && (
            <span className="absolute inset-0 grid place-items-center bg-ink/50">
              <Loader2 className="h-5 w-5 animate-spin text-white" aria-hidden="true" />
            </span>
          )}
        </div>

        {/* Remove — X overlay per the ReUI block (discards a pick or deletes
            the saved photo); hidden while a pipeline run is in flight. */}
        {showRemove && (
          <button
            type="button"
            onClick={handleRemove}
            className="focus-ring absolute end-0.5 top-0.5 z-10 grid size-6 place-items-center rounded-full border border-divider bg-white text-stone shadow-xs transition-colors hover:bg-fog hover:text-ink"
            aria-label={currentFile ? "Discard chosen photo" : "Remove profile photo"}
          >
            <XIcon className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Instructions — the ReUI block's quiet two-liner, RMIS voice. */}
      <div className="space-y-0.5 text-center">
        <p className="text-sm font-medium text-foreground">
          {busy === "upload"
            ? "Saving photo…"
            : busy === "remove"
              ? "Removing photo…"
              : previewUrl
                ? "Photo on file"
                : "Upload photo"}
        </p>
        <p className="text-xs text-muted-foreground">
          PNG, JPG or WEBP · up to {formatBytes(MAX_BYTES)}
        </p>
      </div>

      {/* Errors — the hook's size/type verdicts and the API's share one
          destructive alert so there is exactly one error voice. */}
      {hasError && (
        <Alert variant="destructive" className="max-w-sm">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>{errors.length > 0 ? "Photo not added" : "Photo not saved"}</AlertTitle>
          <AlertDescription>
            {errors.length > 0 ? (
              errors.map((error, index) => <p key={index} className="last:mb-0">{error}</p>)
            ) : (
              <p>{apiError}</p>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Screen-reader live region — the spinner + photo swap carry the
          state for sighted users; this announces it for assistive tech. */}
      <p className="sr-only" role="status">
        {busy === "upload" ? "Uploading profile photo" : busy === "remove" ? "Removing profile photo" : ""}
      </p>
    </div>
  );
}
