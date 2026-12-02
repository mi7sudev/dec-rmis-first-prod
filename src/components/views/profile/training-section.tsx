"use client";

// ============================================================================
// RMIS — Profile builder · Section 04 Training (spec §7.4). Entry cards +
// add/edit dialog + confirm delete. Edits are delete + recreate (§6.3).
// "Specify" field appears for Non-Technical / Others training types.
// AddEntryButton: dashed "Add additional entry" slot at the foot of the
// list — reachable at any list length.
// Task 41 — READ-ONLY PREVIEW BY DEFAULT (user request, extended to every
// section): with entries on file the section opens as a quiet preview —
// entry tiles render WITHOUT the per-row Edit/Delete cluster and without any
// Add affordance. "Edit Profile" reveals the row actions and the foot
// dashed slot — the Task 15 header Add button is RETIRED (user request):
// the foot "Add additional entry" slot is the single add path
// (mutations still persist immediately, per entry); "Done Editing" returns to the preview.
// QA fix — an empty section no longer boots straight into edit mode (that
// showed Cancel / "Done Editing" before any "Edit Profile" click); it boots
// as the preview over the quiet stacked-cards empty state (reui c-empty-15,
// shared StackedCardsEmpty), and "Edit Profile" reveals the
// inline first-entry form.
// No draft state exists here, so the view-level unsaved navigation guard
// does not apply to this section.
// Bevel pass: local white section panel (dlg-card-plain) + cloud/60 entry
// tiles + header save indicator + functional destructive styling (--bad);
// all save/delete behavior unchanged.
// ============================================================================

import { Pencil, Presentation } from "lucide-react";
import { TrainingIcon } from "@/components/icons/section-icons";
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
import { ghostBadBtn, cancelBtn, sectionEditBtn } from "@/components/ui/buttons";
import { SectionEditActions } from "./section-edit-actions";
import { useSectionEditSession } from "./use-section-edit-session";
import { formatDate } from "@/lib/client";
import { TRAINING_TYPES } from "@/lib/constants";
import InlineEntryForm, { type FormFieldConfig } from "./entry-form";
import AddEntryButton from "./add-entry-button";
import FormDialog from "./form-dialog";
import { useSectionMutations } from "./section-mutations";
import { EntryTile, EntryTileActions, EntryRegion } from "./preview-kit";
import { ItemGroup } from "@/components/ui/item";
import { dateInput, type TrainingRow } from "./section-types";

const TRAINING_OPTIONS = [...TRAINING_TYPES, "Others"];

// Shared field config — powers both the add/edit dialog and the inline
// first-entry form shown while the section is empty (Task 25).
const FIELDS: FormFieldConfig[] = [
  { key: "title", label: "Title of Training", type: "text", required: true, full: true },
  {
    key: "typeOfTraining",
    label: "Type of Training",
    type: "select",
    options: TRAINING_OPTIONS.map((t) => ({ value: t, label: t })),
  },
  {
    key: "specifyTraining",
    label: "Specify",
    type: "text",
    showIf: (v) => v.typeOfTraining === "Non-Technical" || v.typeOfTraining === "Others",
  },
  { key: "numberHours", label: "Number of Hours", type: "number", placeholder: "0" },
  {
    key: "dateFrom",
    toKey: "dateTo",
    label: "Inclusive dates",
    type: "daterange",
    placeholder: "Select training period",
    full: true,
  },
];

export default function TrainingSection({
  items,
  onChanged,
}: {
  items: TrainingRow[];
  onChanged: () => void | Promise<void>;
}) {
  // ONE shared section edit session (editMode / dialog open / editing row /
  // delete confirm) — the former four hand-rolled useStates, see the hook.
  const session = useSectionEditSession<TrainingRow>("Training");
  const { open, editing, deleteId, editMode } = session;

  // §6.3 mutation contract (delete+recreate edits, toast language, parent
  // refresh, busy gating) lives in the shared deep module —
  // this section owns only its field config and dialog/confirm state.
  const { saveEntry, removeEntry, busy } = useSectionMutations({
    resource: "trainings",
    noun: "Training entry",
    onChanged,
  });

  const initial = editing
    ? {
        title: editing.title ?? "",
        typeOfTraining: editing.typeOfTraining ?? "",
        specifyTraining: editing.specifyTraining ?? "",
        numberHours: editing.numberHours ?? "",
        dateFrom: dateInput(editing.dateFrom),
        dateTo: dateInput(editing.dateTo),
      }
    : {};

  const save = async (values: Record<string, unknown>) => {
    // Dialog closes the moment the POST settles (hook onSuccess), BEFORE
    // the refresh runs — exact legacy ordering; failures keep it open.
    await saveEntry(values, editing, session.closeDialog);
  };

  const remove = (id: number) =>
    // Row snapshot arms the six-second Undo toast (shared mutation module).
    removeEntry(id, session.closeDeleteConfirm, items.find((r) => r.id === id) ?? null);

  return (
    <SectionCard
      variant="plain"
      bareOnMobile
      iconArt={<TrainingIcon className="size-9" />}
      title="Training"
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
          fields={FIELDS}
          busy={busy}
          submitLabel="Add Training"
          onSubmit={save}
          title="Add your first training"
        />
      ) : items.length === 0 ? (
        <StackedCardsEmpty
          icon={Presentation}
          title="No training on file yet"
          description="Click Edit Profile to add your first training entry."
        />
      ) : (
        <EntryRegion label="Training entries">
          <ItemGroup className="gap-2.5" aria-label="Training entries">
          {items.map((row) => (
            <EntryTile
              key={row.id}
              title={row.title ?? "Training not specified"}
              meta={[
                row.typeOfTraining
                  ? row.specifyTraining
                    ? `${row.typeOfTraining} (${row.specifyTraining})`
                    : row.typeOfTraining
                  : null,
                row.numberHours != null ? `${row.numberHours} hrs` : null,
                row.dateFrom || row.dateTo
                  ? `${row.dateFrom ? formatDate(row.dateFrom) : "?"} – ${row.dateTo ? formatDate(row.dateTo) : "?"}`
                  : null,
              ]}
              actions={
                editMode ? (
                  <EntryTileActions
                    onEdit={() => session.openRow(row)}
                    onDelete={() => session.onRequestDelete(row.id)}
                    editLabel="Edit training entry"
                    deleteLabel="Delete training entry"
                  />
                ) : undefined
              }
            />
          ))}
          {/* Add additional entry — always reachable at the foot of the list,
              however many entries exist (mirrors the header Add Training).
              Task 41: hidden in the read-only preview. */}
          {editMode && (
            <AddEntryButton onClick={session.openAdd} />
          )}
          </ItemGroup>
        </EntryRegion>
      )}

      <FormDialog
        open={open}
        onOpenChange={session.onDialogOpenChange}
        title={editing ? "Edit Training" : "Add Training"}
        busy={busy}
        initial={initial}
        submitLabel={editing ? "Save Entry" : "Add Entry"}
        onSubmit={save}
        fields={FIELDS}
      />

      <AlertDialog open={deleteId !== null} onOpenChange={session.onDeleteDialogOpenChange}>
        <AlertDialogContent className="dlg-card-plain">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl text-ink">Remove this training entry?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-relaxed text-body-gray">
              This permanently removes the entry from your profile and may change your training-hours total.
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
