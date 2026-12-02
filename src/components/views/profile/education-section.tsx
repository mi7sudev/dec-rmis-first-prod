"use client";

// ============================================================================
// RMIS — Profile builder · Section 02 Education (spec §7.4). Entry cards +
// add/edit dialog + confirm delete. Edits are delete + recreate (no update
// endpoints — §6.3). Course uses the official Combobox fed from
// /api/reference courses. AddEntryButton: dashed "Add additional entry" slot
// at the foot of the list — reachable at any list length.
// Task 41 — READ-ONLY PREVIEW BY DEFAULT (user request, extended to every
// section): with entries on file the section opens as a quiet preview — the
// entry tiles render WITHOUT the per-row Edit/Delete cluster and without any
// Add affordance. Editing is an explicit session:
//   • "Edit Profile" reveals the row actions and the foot dashed slot (the
//     Task 15 header Add button is retired — the foot "Add additional
//     entry" slot is the single add path; mutations still persist
//     immediately, per entry);
//   • "Done Editing" returns to the preview.
// QA fix — an empty section no longer boots straight into edit mode (that
// showed Cancel / "Done Editing" before any "Edit Profile" click); it boots
// as the preview over the quiet stacked-cards empty state (reui c-empty-15,
// shared StackedCardsEmpty), and "Edit Profile" reveals the
// inline first-entry form. No draft state exists here, so the view-level
// unsaved navigation guard does not apply to this section.
// Bevel pass: local white section panel (dlg-card-plain) + cloud/60 entry
// tiles + header save indicator + functional destructive styling (--bad);
// all save/delete behavior unchanged.
// ============================================================================

import { GraduationCap, Pencil } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SectionCard } from "@/components/ui/shell";
import { StackedCardsEmpty } from "@/components/ui/stacked-cards-empty";
import { EducationIcon } from "@/components/icons/section-icons";
import { ghostBadBtn, cancelBtn, sectionEditBtn } from "@/components/ui/buttons";
import { SectionEditActions } from "./section-edit-actions";
import { useSectionEditSession } from "./use-section-edit-session";
import { humanize } from "@/lib/client";
import { EDUCATION_LEVELS } from "@/lib/constants";
import InlineEntryForm, { type FormFieldConfig } from "./entry-form";
import AddEntryButton from "./add-entry-button";
import FormDialog from "./form-dialog";
import { announceSectionSaved, useSectionMutations } from "./section-mutations";
import { EntryTile, EntryTileActions, EntryRegion } from "./preview-kit";
import { ItemGroup } from "@/components/ui/item";
import type { EducationRow } from "./section-types";

export default function EducationSection({
  items,
  courses,
  onChanged,
}: {
  items: EducationRow[];
  courses: string[];
  onChanged: () => void | Promise<void>;
}) {
  // ONE shared section edit session (editMode / dialog open / editing row /
  // delete confirm) — the former four hand-rolled useStates, see the hook.
  const session = useSectionEditSession<EducationRow>("Education");
  const { open, editing, deleteId, editMode } = session;

  // §6.3 mutation contract (delete+recreate edits, toast language, parent
  // refresh, busy gating) lives in the shared deep module —
  // this section owns only its field config and dialog/confirm state.
  const { saveEntry, removeEntry, busy } = useSectionMutations({
    resource: "educations",
    noun: "Education entry",
    onChanged,
  });

  // Shared field config — powers both the add/edit dialog and the inline
  // first-entry form shown while the section is empty (Task 25).
  const fields: FormFieldConfig[] = [
    {
      key: "educationLevel",
      label: "Education Level",
      type: "select",
      options: EDUCATION_LEVELS.map((l) => ({ value: l, label: l })),
    },
    {
      key: "course",
      label: "Course / Degree",
      type: "datalist",
      datalistOptions: courses,
      placeholder: "Start typing to see suggestions",
      // Task 83 — a persistent "Other — type your own" row in the panel: the
      // applicant can type a course that is not in the reference list. The
      // typed text is saved verbatim into Education.course; the MQR engine
      // evaluates education on the Education Level choice (this row's level
      // field), so a custom course never blocks a College-level applicant.
      allowOther: true,
    },
    { key: "schoolName", label: "School Name", type: "text", required: true, full: true },
    { key: "yearFrom", label: "Year From", type: "text", placeholder: "YYYY" },
    { key: "yearTo", label: "Year To", type: "text", placeholder: "YYYY" },
    { key: "yearGraduated", label: "Year Graduated", type: "text", placeholder: "YYYY" },
    { key: "unitsEarned", label: "Units Earned", type: "text" },
    { key: "awards", label: "Awards / Honors Received", type: "text", full: true },
  ];

  const initial = editing
    ? {
        educationLevel: editing.educationLevel ?? "",
        course: editing.course ?? "",
        schoolName: editing.schoolName ?? "",
        yearFrom: editing.yearFrom ?? "",
        yearTo: editing.yearTo ?? "",
        yearGraduated: editing.yearGraduated ?? "",
        unitsEarned: editing.unitsEarned ?? "",
        awards: editing.awards ?? "",
      }
    : {};

  const save = async (values: Record<string, unknown>) => {
    // On success the hook fires onSuccess right after the toast — the
    // dialog closes the moment the POST settles, BEFORE the refresh runs
    // (exact legacy ordering). On failure nothing closes: retry in place.
    await saveEntry(values, editing, session.closeDialog);
  };

  const remove = (id: number) =>
    // Pass the row snapshot — arms the six-second Undo toast in the shared
    // mutation module (one tap restores the entry instead of a re-type).
    removeEntry(id, session.closeDeleteConfirm, items.find((r) => r.id === id) ?? null);

  return (
    <SectionCard
      variant="plain"
      bareOnMobile
      iconArt={<EducationIcon className="size-9" />}
      title="Education"
      count={items.length}
      description={
        editMode
          ? "Editing — entries save as you add or change them."
          : "Read-only preview — click Edit Profile to make changes."
      }
      /* User QA 2026-10-21: BOTH header controls — "Edit Profile" AND "Done
         Editing" — stay top-right beside the
         heading on phones in both states (same anatomy as sm+) — the Done
         Editing pill occupies the exact Edit Profile slot. */
      actionsInlineOnMobile
      actions={
        editMode ? (
          <SectionEditActions
            onCancel={session.cancelEditing}
            onDone={session.doneEditing}
          />
        ) : (
          <button
            type="button"
            onClick={session.startEditing}
            className={sectionEditBtn}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" /> Edit Profile
          </button>
        )
      }
    >
      {editMode && items.length === 0 ? (
        <InlineEntryForm
          fields={fields}
          busy={busy}
          submitLabel="Add Education"
          onSubmit={save}
          title="Add your first education entry"
        />
      ) : items.length === 0 ? (
        <StackedCardsEmpty
          icon={GraduationCap}
          title="No education on file yet"
          description="Click Edit Profile to add your first education entry."
        />
      ) : (
        <EntryRegion label="Education entries">
          <ItemGroup className="gap-2.5" aria-label="Education entries">
            {items.map((row) => (
              <EntryTile
                key={row.id}
                title={row.educationLevel ? humanize(row.educationLevel) : "Education entry"}
                subtitle={[row.course, row.schoolName].filter(Boolean).join(" · ") || undefined}
                pill={row.ongoing ? { label: "Ongoing", tone: "neutral" } : undefined}
                meta={[
                row.yearFrom || row.yearTo ? `${row.yearFrom ?? "?"}–${row.yearTo ?? "Ongoing"}` : null,
                row.yearGraduated ? `Graduated ${row.yearGraduated}` : null,
                row.unitsEarned ? `Units: ${row.unitsEarned}` : null,
                row.awards ? `Honors: ${row.awards}` : null,
              ]}
                actions={
                  editMode ? (
                    <EntryTileActions
                      onEdit={() => session.openRow(row)}
                      onDelete={() => session.onRequestDelete(row.id)}
                      editLabel="Edit education entry"
                      deleteLabel="Delete education entry"
                    />
                  ) : undefined
                }
              />
            ))}
            {/* Add additional entry — always reachable at the foot of the list,
                however many entries exist (mirrors the header Add Education).
                Task 41: hidden in the read-only preview. */}
            {editMode && (
              <AddEntryButton
                onClick={session.openAdd}
              />
            )}
          </ItemGroup>
        </EntryRegion>
      )}

      <FormDialog
        open={open}
        onOpenChange={session.onDialogOpenChange}
        title={editing ? "Edit Education" : "Add Education"}
        description="Entries are saved against your profile for MQR evaluation."
        busy={busy}
        initial={initial}
        submitLabel={editing ? "Save Entry" : "Add Entry"}
        onSubmit={save}
        fields={fields}
      />

      <AlertDialog open={deleteId !== null} onOpenChange={session.onDeleteDialogOpenChange}>
        <AlertDialogContent className="dlg-card-plain">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl text-ink">Remove this education entry?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-relaxed text-body-gray">
              This permanently removes the entry from your profile.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={cancelBtn}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (deleteId !== null) void remove(deleteId);
              }}
              className={`${ghostBadBtn} px-5 py-2.5`}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SectionCard>
  );
}
