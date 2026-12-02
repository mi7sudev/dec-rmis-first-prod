"use client";

// ============================================================================
// RMIS — Profile builder · section mutations (the deep mutation module).
//
// The five entry sections (education, work experience, training,
// eligibility, awards) share ONE mutation contract, and before this module
// that contract existed as five hand-copied orchestration blocks:
//
//   · spec §6.3 — EDITS ARE DELETE + RECREATE (there are no update
//     endpoints) — the invariant itself was duplicated ×5;
//   · successes toast "{noun} added" / "{noun} updated" / "{noun} removed";
//   · failures toast the server's verbatim { error } message (via the
//     ApiClientError the client seam throws) with the shared fallback;
//   · after every save the parent refresh is awaited (busy gates the
//     dialog/inline form the whole time) — the header save indicator the
//     saves used to flash was RETIRED with save-hint.tsx (Task 22: the
//     toast system is the single save-feedback surface);
//   · the dialog closes and editing clears the moment the POST settles —
//     BEFORE the refresh runs — and stays open on any failure.
//
// Interface (everything a caller must know):
//   const { saveEntry, removeEntry, busy } = useSectionMutations({
//     resource, noun, onChanged,
//   });
//   · saveEntry(values, editing, onSuccess?) — DELETE+recreate when
//     `editing` is present, plain POST otherwise; toasts; calls onSuccess
//     right after the toast (the caller's hook to close its own dialog);
//     awaits onChanged. Resolves TRUE when the record is on file,
//     FALSE on any failure — never throws. A failure keeps the dialog open
//     (retry-in-place) AND arms the error toast with a one-click Retry
//     action that replays the exact same payload — the unglamorous moment
//     recovers in one tap instead of a re-fill.
//   · removeEntry(id, onSuccess?, entry?) — DELETE + toast, then onSuccess
//     (the caller clears its confirm-dialog state) before awaiting the
//     parent refresh — the exact legacy ordering. Resolves TRUE when
//     removed; never throws. Does not touch `busy` (row deletes were never
//     gated on it). Pass the removed row as `entry` to arm the success toast
//     with a six-second UNDO: the action re-POSTs the snapshot (the §6.3
//     create endpoint is the inverse of the delete), so an accidental
//     removal is one tap from recovery instead of a full re-type.
//   · busy — single in-flight flag for dialog submit buttons.
//
// Sections keep their own domain concerns (field configs, payload mapping,
// dialog/confirm state) and hand this module exactly the network
// orchestration — so a change to the §6.3 contract or the toast language
// lands in ONE place (locality), and the next entry section gets the whole
// pipeline through a four-option interface (leverage).
// ============================================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/lib/toast";
import { apiFetch, errorMessage } from "@/lib/client";

export type SectionMutationOptions = {
  /** Resource segment under /api/applicant — e.g. "educations", "awards". */
  resource: string;
  /** Domain noun for the toasts — "Education entry", "Award", "Eligibility". */
  noun: string;
  /** Parent refresh, awaited after every settled change (as today). */
  onChanged: () => void | Promise<void>;
};

export function useSectionMutations({
  resource,
  noun,
  onChanged,
}: SectionMutationOptions) {
  const [busy, setBusy] = useState(false);

  // Late-bound self reference — lets the failure toast's Retry replay the
  // exact same submission through saveEntry without putting saveEntry in
  // its own dependency array (a TDZ crash) . Set after the memo below.
  const saveAgainRef = useRef<
    (
      values: Record<string, unknown>,
      editing: { id: number } | null | undefined,
      onSuccess?: () => void,
    ) => Promise<boolean>
  >(null);

  /** Create (or delete+recreate) one entry. `editing` is the row being
      replaced — only `{ id }` is read, so full rows pass structurally. */
  const saveEntry = useCallback(
    async (
      values: Record<string, unknown>,
      editing: { id: number } | null | undefined,
      onSuccess?: () => void,
    ): Promise<boolean> => {
      setBusy(true);
      try {
        if (editing)
          await apiFetch(`/api/applicant/${resource}/${editing.id}`, { method: "DELETE" });
        await apiFetch(`/api/applicant/${resource}`, { method: "POST", body: values });
        toast.success(editing ? `${noun} updated` : `${noun} added`);
        onSuccess?.();
        await onChanged();
        return true;
      } catch (e) {
        const message = errorMessage(e, "Unable to save this entry");
        // Retry-in-place: the dialog stays open (below), and the toast arms a
        // one-tap replay of the SAME submission so a dropped connection or a
        // transient 500 never costs the user a re-fill.
        toast.error(message, {
          description: "Your entry is still open — nothing was saved.",
          action: {
            label: "Retry",
            onClick: () => { void saveAgainRef.current?.(values, editing, onSuccess); },
          },
        });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [resource, noun, onChanged],
  );
  // Keep the late-bound retry handle current AFTER commit (refs must not be
  // written during render). Any click can only happen post-commit, so the
  // toast action always replays through the freshest saveEntry.
  useEffect(() => {
    saveAgainRef.current = saveEntry;
  });

  /** Remove one entry. Fires onSuccess after the toast (caller clears its
      confirm-dialog state) and then awaits the parent refresh — the exact
      legacy ordering. Resolves TRUE on success so failures stay visible;
      never throws. Passing `entry` (the removed row) arms a six-second
      Undo toast that re-creates the entry from the snapshot via the same
      POST the add form uses. */
  const removeEntry = useCallback(
    async (
      id: number,
      onSuccess?: () => void,
      entry?: Record<string, unknown> | null,
    ): Promise<boolean> => {
      try {
        await apiFetch(`/api/applicant/${resource}/${id}`, { method: "DELETE" });
        if (entry) {
          // Snapshot → the create endpoint is the exact inverse of the
          // delete (§6.3 has no update path, so re-POST IS the restore).
          // Server-assigned fields (id/applicantId/ord/timestamps) are
          // stripped — the route re-derives all of them.
          const snapshot: Record<string, unknown> = { ...entry };
          delete snapshot.id;
          delete snapshot.applicantId;
          delete snapshot.ord;
          delete snapshot.createdAt;
          delete snapshot.updatedAt;
          toast.success(`${noun} removed`, {
            description: "Changed your mind? Restore it from here.",
            duration: 6000,
            action: {
              label: "Undo",
              onClick: () => {
                void (async () => {
                  try {
                    await apiFetch(`/api/applicant/${resource}`, {
                      method: "POST",
                      body: snapshot,
                    });
                    toast.success(`${noun} restored`);
                    await onChanged();
                  } catch (e) {
                    toast.error(
                      e instanceof Error
                        ? e.message
                        : `Unable to restore this ${noun.toLowerCase()}`,
                    );
                  }
                })();
              },
            },
          });
        } else {
          toast.success(`${noun} removed`);
        }
        onSuccess?.();
        await onChanged();
        return true;
      } catch (e) {
        toast.error(errorMessage(e, "Unable to remove this entry"));
        return false;
      }
    },
    [resource, noun, onChanged],
  );

  return { saveEntry, removeEntry, busy };
}

// ── Task 21 — "Done Editing" confirmation ────────────────────────────────────
// Exiting an edit session in ANY profile section (01–07) announces the save
// with the SAME toast system the row mutations and the navigation guard use.
// The user asked for a proper description — never a bare "Saved": the title
// names the section, and the description states the autosave model (changes
// land automatically and stay editable anytime). Shared by all seven section
// components so the wording can never drift apart.
export function announceSectionSaved(sectionTitle: string) {
  toast.success(`${sectionTitle} saved`, {
    description:
      "All changes in this section are saved automatically — you can update them anytime.",
  });
}
