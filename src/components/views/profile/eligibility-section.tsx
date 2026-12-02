"use client";

// ============================================================================
// RMIS — Profile builder · Section 05 Eligibility (spec §7.4). SELECT-first,
// spec-driven form: options come from the CSC eligibility registry merged
// with /api/reference eligibilities, plus "Others". Choosing a name reveals
// only its relevant fields via ELIGIBILITY_SPECS (exam → rating/date/place;
// license → + license no./validity; conferment → Date/Place of Conferment
// written to examDate/examPlace; Others → one free-text title). The title is
// required and stored verbatim so the MQR eligibility matcher can find it.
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

import { useMemo } from "react";
import { toast } from "@/lib/toast";
import { BadgeCheck, Pencil } from "lucide-react";
import { EligibilityIcon } from "@/components/icons/section-icons";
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
import { CSC_ELIGIBILITY_REGISTRY, ELIGIBILITY_SPECS, canonicalEligibilityName } from "@/lib/constants";
import InlineEntryForm from "./entry-form";
import AddEntryButton from "./add-entry-button";
import FormDialog, { type FormFieldConfig, type FormValue } from "./form-dialog";
import { EntryTile, EntryTileActions, EntryRegion } from "./preview-kit";
import { ItemGroup } from "@/components/ui/item";
import { useSectionMutations } from "./section-mutations";
import type { EligibilityRow } from "./section-types";

const OTHERS = "Others";

type Kind = "exam" | "license" | "conferment" | "custom";

function kindFor(title: string): Kind {
  if (title === OTHERS) return "custom";
  return ELIGIBILITY_SPECS[title]?.kind ?? "exam";
}

function kindOfValue(values: Record<string, FormValue>): Kind {
  return kindFor(String(values.title ?? ""));
}

export default function EligibilitySection({
  items,
  referenceNames,
  onChanged,
}: {
  items: EligibilityRow[];
  referenceNames: string[];
  onChanged: () => void | Promise<void>;
}) {
  // ONE shared section edit session (editMode / dialog open / editing row /
  // delete confirm) — the former four hand-rolled useStates, see the hook.
  const session = useSectionEditSession<EligibilityRow>("Eligibility");
  const { open, editing, deleteId, editMode } = session;

  // §6.3 mutation contract (delete+recreate edits, toast language, parent
  // refresh, busy gating) lives in the shared deep module —
  // this section keeps only its domain concerns: the title validation and
  // the custom-title payload mapping below.
  const { saveEntry, removeEntry, busy } = useSectionMutations({
    resource: "eligibilities",
    noun: "Eligibility",
    onChanged,
  });

  // Registry ∪ reference (deduped CANONICALLY — case/whitespace variants of
  // a name collapse onto the first spelling, so draft vocabulary rows can
  // never mount a near-duplicate option) + Others.
  const options = useMemo(() => {
    const seen = new Set<string>();
    const merged: string[] = [];
    for (const name of [...CSC_ELIGIBILITY_REGISTRY.map((r) => r.name), ...referenceNames]) {
      const key = canonicalEligibilityName(name);
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(name);
      }
    }
    merged.push(OTHERS);
    return merged;
  }, [referenceNames]);

  const initial = editing
    ? {
        title: options.includes(editing.title) ? editing.title : OTHERS,
        customTitle: options.includes(editing.title) ? "" : editing.title,
        rating: editing.rating ?? "",
        examDate: editing.examDate ?? "",
        examPlace: editing.examPlace ?? "",
        licenseNumber: editing.licenseNumber ?? "",
        licenseValidity: editing.licenseValidity ?? "",
      }
    : {};

  const fields: FormFieldConfig[] = useMemo(
    () => [
      {
        key: "title",
        label: "Eligibility",
        type: "select",
        required: true,
        full: true,
        options: options.map((o) => ({ value: o, label: o })),
        helper: "Only the fields relevant to the selected eligibility appear.",
      },
      {
        key: "customTitle",
        label: "Specify Eligibility",
        type: "text",
        required: true,
        full: true,
        placeholder: "e.g. Career Service (Second Level), PD 907 grantee",
        showIf: (v) => kindOfValue(v) === "custom",
      },
      {
        key: "rating",
        label: "Rating",
        type: "text",
        placeholder: "e.g. 86.45",
        showIf: (v) => {
          const k = kindOfValue(v);
          return k === "exam" || k === "license";
        },
      },
      {
        key: "examDate",
        label: "Exam Date",
        labelOf: (v) => (kindOfValue(v) === "conferment" ? "Date of Conferment" : "Exam Date"),
        type: "date",
        showIf: (v) => {
          const k = kindOfValue(v);
          return k === "exam" || k === "license" || k === "conferment";
        },
      },
      {
        key: "examPlace",
        label: "Exam Place",
        labelOf: (v) => (kindOfValue(v) === "conferment" ? "Place of Conferment" : "Exam Place"),
        type: "text",
        showIf: (v) => {
          const k = kindOfValue(v);
          return k === "exam" || k === "license" || k === "conferment";
        },
      },
      {
        key: "licenseNumber",
        label: "License Number",
        type: "text",
        showIf: (v) => kindOfValue(v) === "license",
      },
      {
        key: "licenseValidity",
        label: "License Validity",
        type: "text",
        placeholder: "e.g. Valid until 2029 / Lifetime",
        showIf: (v) => kindOfValue(v) === "license",
      },
    ],
    [options]
  );

  const save = async (values: Record<string, FormValue>) => {
    // Domain concerns (validation + custom-title mapping) stay here; the
    // network orchestration is the shared deep module. Validation runs
    // BEFORE the hook sets busy — same observable gating as before.
    const isOthers = values.title === OTHERS;
    const title = String(isOthers ? (values.customTitle ?? "") : (values.title ?? "")).trim();
    if (!title) {
      toast.error("Eligibility title is required");
      return;
    }
    const payload = {
      title,
      rating: (values.rating as string) || null,
      examDate: (values.examDate as string) || null,
      examPlace: (values.examPlace as string) || null,
      licenseNumber: (values.licenseNumber as string) || null,
      licenseValidity: (values.licenseValidity as string) || null,
    };
    // Dialog closes the moment the POST settles (hook onSuccess), BEFORE
    // the refresh runs — exact legacy ordering; failures keep it open.
    await saveEntry(payload, editing, session.closeDialog);
  };

  const remove = (id: number) =>
    // Row snapshot arms the six-second Undo toast (shared mutation module).
    removeEntry(id, session.closeDeleteConfirm, items.find((r) => r.id === id) ?? null);

  return (
    <SectionCard
      variant="plain"
      bareOnMobile
      iconArt={<EligibilityIcon className="size-9" />}
      title="Eligibility"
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
          submitLabel="Add Eligibility"
          onSubmit={save}
          title="Add your first eligibility"
        />
      ) : items.length === 0 ? (
        <StackedCardsEmpty
          icon={BadgeCheck}
          title="No eligibility on file yet"
          description="Click Edit Profile to add your first eligibility entry."
        />
      ) : (
        <EntryRegion label="Eligibility entries">
          <ItemGroup className="gap-2.5" aria-label="Eligibility entries">
          {items.map((row) => (
            <EntryTile
              key={row.id}
              title={row.title}
              meta={[
                row.rating ? `Rating ${row.rating}` : null,
                row.examDate ? `Exam ${formatDate(row.examDate)}` : null,
                row.examPlace,
                row.licenseNumber ? `License ${row.licenseNumber}` : null,
                row.licenseValidity,
                !row.rating && !row.examDate && !row.licenseNumber ? "Details not specified" : null,
              ]}
              actions={
                editMode ? (
                  <EntryTileActions
                    onEdit={() => session.openRow(row)}
                    onDelete={() => session.onRequestDelete(row.id)}
                    editLabel="Edit eligibility entry"
                    deleteLabel="Delete eligibility"
                  />
                ) : undefined
              }
            />
          ))}
          {/* Add additional entry — always reachable at the foot of the list,
              however many entries exist (mirrors the header Add button).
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
        title={editing ? "Edit Eligibility" : "Add Eligibility"}
        busy={busy}
        initial={initial}
        submitLabel={editing ? "Save Entry" : "Add Entry"}
        onSubmit={save}
        fields={fields}
      />

      <AlertDialog open={deleteId !== null} onOpenChange={session.onDeleteDialogOpenChange}>
        <AlertDialogContent className="dlg-card-plain">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl text-ink">Remove this eligibility?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-relaxed text-body-gray">
              This permanently removes the entry. Jobs requiring this eligibility may no longer match your profile.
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
