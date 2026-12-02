"use client";

// ============================================================================
// RMIS — Profile builder · Section 03 Work Experience (spec §7.4). Entry
// cards + add/edit dialog + confirm delete. Edits are delete + recreate
// (§6.3). "Currently employed here?" clears/disables Date to.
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

import { BriefcaseBusiness, Pencil, TriangleAlert } from "lucide-react";
import { WorkExperienceIcon } from "@/components/icons/section-icons";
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
import { formatCurrency, humanize } from "@/lib/client";
import { EMPLOYMENT_STATUS_OPTIONS } from "@/lib/constants";
import InlineEntryForm, { type FormFieldConfig } from "./entry-form";
import AddEntryButton from "./add-entry-button";
import FormDialog from "./form-dialog";
import { useSectionMutations } from "./section-mutations";
import { EntryTile, EntryTileActions, EntryRegion } from "./preview-kit";
import { ItemGroup } from "@/components/ui/item";
import { dateInput, type WorkRow } from "./section-types";

export default function WorkExperienceSection({
  items,
  onChanged,
}: {
  items: WorkRow[];
  onChanged: () => void | Promise<void>;
}) {
  // ONE shared section edit session (editMode / dialog open / editing row /
  // delete confirm) — the former four hand-rolled useStates, see the hook.
  const session = useSectionEditSession<WorkRow>("Work Experience");
  const { open, editing, deleteId, editMode } = session;

  // §6.3 mutation contract (delete+recreate edits, toast language, parent
  // refresh, busy gating) lives in the shared deep module —
  // this section owns only its field config and dialog/confirm state.
  const { saveEntry, removeEntry, busy } = useSectionMutations({
    resource: "work-experiences",
    noun: "Work experience",
    onChanged,
  });

  // Shared field config — powers both the add/edit dialog and the inline
  // first-entry form shown while the section is empty (Task 25).
  const fields: FormFieldConfig[] = [
    { key: "positionTitle", label: "Position Title", type: "text", required: true, full: true },
    { key: "employerName", label: "Employer Name", type: "text", required: true, full: true },
    {
      key: "statusOfEmployment",
      label: "Status of Employment",
      type: "select",
      options: EMPLOYMENT_STATUS_OPTIONS.map((s) => ({ value: s, label: s })),
    },
    { key: "employerAddress", label: "Employer Address", type: "text" },
    {
      key: "dateFrom",
      toKey: "dateTo",
      label: "Inclusive dates",
      type: "daterange",
      placeholder: "Select employment period",
      disabledIf: (v) => v.isPresentWork === true,
      helper: "Leave the end open while this is your current role",
      full: true,
    },
    { key: "isPresentWork", label: "Currently employed here?", type: "checkbox" },
    { key: "monthlySalary", label: "Monthly Salary (PHP)", type: "number", placeholder: "0" },
    { key: "isGovtService", label: "Government service", type: "switch" },
    { key: "actualDuties", label: "Actual Duties", type: "textarea", required: true, placeholder: "Summarize your responsibilities" },
  ];

  const initial = editing
    ? {
        positionTitle: editing.positionTitle ?? "",
        employerName: editing.employerName ?? "",
        statusOfEmployment: editing.statusOfEmployment ?? "",
        employerAddress: editing.employerAddress ?? "",
        dateFrom: dateInput(editing.dateFrom),
        dateTo: dateInput(editing.dateTo),
        isPresentWork: editing.isPresentWork === true,
        monthlySalary: editing.monthlySalary ?? "",
        isGovtService: editing.isGovtService === true,
        actualDuties: editing.actualDuties ?? "",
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

  // Enterprise pass (2026-11-24, "match the Review Queue modal") — the
  // dossier ExperienceTimeline's headline STAT STRIP, adapted to the live
  // WorkRow shape: total span (month-sum of the date ranges, the same math
  // dossier-kit's rowMonths uses), role count, and the current role. The
  // #1 fact the experience requirement leans on, readable without summing
  // rows by eye.
  const monthsOf = (w: WorkRow) => {
    const from = w.dateFrom ? new Date(w.dateFrom).getTime() : NaN;
    const to = w.isPresentWork || !w.dateTo ? Date.now() : new Date(w.dateTo).getTime();
    if (Number.isNaN(from) || Number.isNaN(to) || to < from) return 0;
    return Math.max(0, Math.floor((to - from) / (30.44 * 86_400_000)));
  };
  const totalMonths = items.reduce((s, w) => s + monthsOf(w), 0);
  const totalYears = totalMonths / 12;
  const totalLabel =
    totalYears >= 10 ? Math.round(totalYears).toString() : (Math.round(totalYears * 10) / 10).toString();
  const current = items.find((w) => w.isPresentWork);
  const currentLabel = current
    ? [current.positionTitle, current.employerName].filter(Boolean).join(" · ")
    : "";

  return (
    <SectionCard
      variant="plain"
      bareOnMobile
      iconArt={<WorkExperienceIcon className="size-9" />}
      title="Work Experience"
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
      {/* OJT/Internship advisory (user request 2026-11) — verbatim, always
          visible above every section state (preview, edit, empty, entries):
          the amber --warn system from the PDS notice bar, so the reading
          treatment matches the app's one advisory voice. */}
      <div
        role="note"
        aria-label="Work experience advisory"
        className="rounded-2xl border border-[var(--warn)]/30 bg-[var(--warn-bg)] px-4 py-3 sm:px-5"
      >
        <div className="flex items-start gap-2.5">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warn)]" aria-hidden="true" />
          <p className="min-w-0 text-[13px] leading-relaxed text-ink">
            Please be advised that work experiences classified as On-the-Job (OJT) Training or Internship, except for
            the Government Internship Program (GIP), are not considered actual work experience. Kindly refrain from
            including these entries in your work experience list. Thank you.
          </p>
        </div>
      </div>
      {editMode && items.length === 0 ? (
        <InlineEntryForm
          fields={fields}
          busy={busy}
          submitLabel="Add Work Experience"
          onSubmit={save}
          title="Add your first work experience"
        />
      ) : items.length === 0 ? (
        <StackedCardsEmpty
          icon={BriefcaseBusiness}
          title="No work experience on file yet"
          description="Click Edit Profile to add your first work experience entry."
        />
      ) : (
        <>
          {/* Dossier stat strip — white divided headline row (the review
              modal's ExperienceTimeline anatomy; the border defines it on
              the section's white panel where the modal had a cloud canvas). */}
          <div className="mb-3 flex flex-wrap items-stretch divide-x divide-divider overflow-hidden rounded-xl border border-border bg-white shadow-sm">
            {totalMonths > 0 && (
              <div className="px-4 py-2.5">
                <p className="num text-lg font-semibold leading-6 text-ink">
                  {totalLabel}{" "}
                  <span className="text-xs font-medium text-stone">yr{totalYears >= 2 ? "s" : ""}</span>
                </p>
                <p className="text-[11px] leading-4 text-stone">Total experience</p>
              </div>
            )}
            <div className="px-4 py-2.5">
              <p className="num text-lg font-semibold leading-6 text-ink">{items.length}</p>
              <p className="text-[11px] leading-4 text-stone">Role{items.length === 1 ? "" : "s"} on file</p>
            </div>
            {currentLabel && (
              <div className="min-w-0 flex-1 basis-40 px-4 py-2.5">
                <p className="truncate text-[13px] font-medium leading-6 text-ink" title={currentLabel}>
                  {currentLabel}
                </p>
                <p className="text-[11px] leading-4 text-stone">Current role</p>
              </div>
            )}
          </div>
          <EntryRegion label="Work experience entries">
            <ItemGroup className="gap-2.5" aria-label="Work experience entries">
              {items.map((row) => (
                <EntryTile
                  key={row.id}
                  title={row.positionTitle ?? "Position not specified"}
                  subtitle={row.employerName ?? undefined}
                  pill={row.isPresentWork ? { label: "Current", tone: "ok" } : undefined}
                  meta={[
                row.statusOfEmployment ? humanize(row.statusOfEmployment) : null,
                row.dateFrom || row.dateTo || row.isPresentWork
                  ? `${row.dateFrom ? new Date(row.dateFrom).toLocaleDateString("en-PH", { month: "short", year: "numeric" }) : "?"} – ${
                      row.isPresentWork || !row.dateTo
                        ? "Present"
                        : new Date(row.dateTo).toLocaleDateString("en-PH", { month: "short", year: "numeric" })
                    }`
                  : null,
                row.monthlySalary != null ? formatCurrency(row.monthlySalary) : null,
                    row.isGovtService ? "Government service" : null,
                  ]}
                  actions={
                    editMode ? (
                      <EntryTileActions
                        onEdit={() => session.openRow(row)}
                        onDelete={() => session.onRequestDelete(row.id)}
                        editLabel="Edit work experience"
                        deleteLabel="Delete work experience"
                      />
                    ) : undefined
                  }
                >
                  {row.actualDuties && (
                    <p className="mt-3 line-clamp-2 border-t border-divider pt-2.5 text-xs leading-relaxed text-stone">
                      {row.actualDuties}
                    </p>
                  )}
                </EntryTile>
              ))}
              {/* Add additional entry — always reachable at the foot of the
                  list, however many entries exist (mirrors the header Add
                  button). Task 41: hidden in the read-only preview. */}
              {editMode && <AddEntryButton onClick={session.openAdd} />}
            </ItemGroup>
          </EntryRegion>
        </>
      )}

      <FormDialog
        open={open}
        onOpenChange={session.onDialogOpenChange}
        title={editing ? "Edit Work Experience" : "Add Work Experience"}
        busy={busy}
        initial={initial}
        submitLabel={editing ? "Save Entry" : "Add Entry"}
        onSubmit={save}
        fields={fields}
      />

      <AlertDialog open={deleteId !== null} onOpenChange={session.onDeleteDialogOpenChange}>
        <AlertDialogContent className="dlg-card-plain">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl text-ink">Remove this work experience?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-relaxed text-body-gray">
              This permanently removes the entry from your profile and may change your experience-years total.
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
