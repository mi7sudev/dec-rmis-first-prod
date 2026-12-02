"use client";

// ============================================================================
// RMIS — Profile builder · shared SECTION EDIT SESSION (machine pass
// 2026-11-19). The edit-session machine of the row sections (02 Education,
// 03 Work Experience, 04 Training, 05 Eligibility, 06 Awards) is ONE state
// cluster — it was copy-pasted six times and could drift:
//
//   editMode   — the section-level gate (Task 41): sections boot as the
//                READ-ONLY PREVIEW; "Edit Profile" opens the session, "Done
//                Editing"/Cancel return to the preview. Mutations still
//                persist immediately per entry, so there is NO draft state
//                here and the view-level unsaved-changes guard does NOT
//                apply to these sections (that guard exists only for
//                Personal Information's live autosave session).
//   open       — the add/edit FormDialog visibility;
//   editing    — the row being edited (null = add);
//   deleteId   — the row awaiting the delete confirm.
//
// Done/Cancel semantics (identical everywhere by construction):
//   doneEditing  → closes the session + announceSectionSaved(noun) toast;
//   cancelEditing→ closes the session, no toast (nothing to roll back —
//                  entries already saved themselves).
// ============================================================================

import { useCallback, useState } from "react";
import { announceSectionSaved } from "./section-mutations";

export function useSectionEditSession<Row extends { id: number }>(noun: string) {
  const [editMode, setEditMode] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  // Session gate
  const startEditing = useCallback(() => setEditMode(true), []);
  const cancelEditing = useCallback(() => setEditMode(false), []);
  const doneEditing = useCallback(() => {
    setEditMode(false);
    announceSectionSaved(noun);
  }, [noun]);

  // Dialog session
  const openAdd = useCallback(() => {
    setEditing(null);
    setOpen(true);
  }, []);
  const openRow = useCallback((row: Row) => {
    setEditing(row);
    setOpen(true);
  }, []);
  const onDialogOpenChange = useCallback((o: boolean) => {
    setOpen(o);
    if (!o) setEditing(null);
  }, []);
  /** Success callback for the section mutation — close the dialog, reset the row. */
  const closeDialog = useCallback(() => {
    setOpen(false);
    setEditing(null);
  }, []);

  // Delete confirm
  const onRequestDelete = useCallback((id: number) => setDeleteId(id), []);
  const onDeleteDialogOpenChange = useCallback((o: boolean) => {
    if (!o) setDeleteId(null);
  }, []);
  const closeDeleteConfirm = useCallback(() => setDeleteId(null), []);

  return {
    editMode,
    setEditMode,
    open,
    setOpen,
    editing,
    setEditing,
    deleteId,
    setDeleteId,
    startEditing,
    cancelEditing,
    doneEditing,
    openAdd,
    openRow,
    onDialogOpenChange,
    closeDialog,
    onRequestDelete,
    onDeleteDialogOpenChange,
    closeDeleteConfirm,
  };
}
