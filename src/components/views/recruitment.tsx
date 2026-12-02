"use client";

// ============================================================================
// RMIS — HR recruitment list + job form (spec §7.10). Filterable, sortable,
// paginated postings table (10/page, 30 s silent poll). JobFormDialog handles
// create + edit: RICH description sections (Brief description, Other
// qualifications, Compensation package and Competency Requirements — sanitized HTML
// companions + tag-stripped plain columns, Task 26), qualification vitals
// (write-through to the position master), and publish/deadline/processing
// dates. (Task 26 — Duties & responsibilities is retired; drafts persist to
// localStorage across modal close / page reload and clear only on save.)
// QA 2026-02 — the form carries the full CSC posting identity: Plantilla Item
// No. (required for Plantilla types — 1:1 with the position), Salary Grade
// (SG-1…SG-33 combobox, free-typing allowed) and Monthly Salary (PHP), all
// write-through to the linked Position so every job board shows them.
// Task 32 — JobFormDialog carries the sign-in/sign-up look: bordered dialog
// card, auth header typography, icon-led fields with reserved error lines,
// blur-timed field errors, official StatefulButton submit.
// Save-as-later batch (user direction 2026-10) — the create dialog grows a
// "Save as later" action beside Create & publish: it POSTs status PENDING so
// the posting stays OFF the public board (staff-only workspace fact, §8.7)
// until published. The Jobs table's Status column carries the matching
// per-row publication dropdown (Published ⇄ Pending, portal dropdown — the
// table card's overflow clipping rules out the in-field motion Select), and
// the toolbar status filter learns the Pending / Published lenses.
// Task 24 (user direction) — Place of Assignment is RETIRED system-wide (the
// agency doesn't use one): the field left the form, the API and the Position
// master; the public board's location line now speaks the division full name
// (jobPlace) with the agency address as fallback. (Task 10-d earlier retired
// the Salary Step field — the board renders the SG grade alone when no step
// is stored.) The modal itself
// grows into an enterprise form frame: a wider card — max-w-5xl (1024px) on
// laptops, scaling to 80vw capped at 1440px from the 2xl breakpoint so wide
// desktop monitors get a proportionally larger dialog — with a sticky
// header (eyebrow + title + guidance) and sticky footer (contextual hint +
// actions) framing a scrollable body, and the panels in a two-column grid at
// lg — Position Details beside Compensation & Vacancy — so the whole posting
// fits one glance instead of an endless single column. Task 10-d — every
// field box is WHITE (bg-white on the Input/Textarea field wrappers) so the
// controls pop against the cloud FormPanel tint instead of melting into it.
// Identical for ADMIN and EVALUATOR: both roles create/edit through this one
// dialog (#/recruitment "New posting", #/job edit).
// Scalability 2026-10 — the four type-or-pick fields are STAFF-EXTENSIBLE:
// the Combobox panels grow an "Add …" row whenever typed text matches no
// choice; confirming it POSTs /api/options (EVALUATOR/ADMIN-gated), which
// stores the choice in the DropdownOption table (canonical dedup) so the
// vocabulary grows for every staff member with zero code changes. Base
// registries (lib/constants) still lead; added choices merge underneath.
// Task 11 (user direction) — the cross-job "Send interview invitations" bulk
// send moved OFF the Review Queue onto the per-posting surfaces. Task 13
// (user direction) — the Jobs-table per-row Video action is retired: the
// invitation send lives ONLY inside the Pipeline kanban's Shortlisted column
// of a specific job (job-workspace), which fans out to THAT posting's
// shortlist only. The table stays lean — no queue fetch, no composer here.
// 2026-11-24 — enterprise-minimal alignment pass (visual only): dialog eyebrow
// recipe, 12px FormPanel radius, white-tile vitals box, num on the count
// numeral only, division added to the search hay.
// 2026-11-24b — UI/UX consistency batch (visual only): the vitals white tile
// drops its shadow (interior tiles invert against the FormPanel tint — never
// shadow-stack), the dialog description steps to text-stone (the three-step
// ink/stone/ash ladder), the jobs toolbar joins the 40px capsule step (search
// capsule + status lens + the review-queue Clear chip) and the form footer
// stacks on phones instead of forcing a three-button row at 390px.
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/lib/toast";
import {
  Banknote, Briefcase, CalendarClock, Check, ChevronDown, Clock, EyeOff, FileText, Globe, ListChecks,
  Plus, X, type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
// BEUI Phase 8 — official Input (beui.dev/r/input, vendored at
// src/components/motion/input): label prop renders the field's own label,
// onChange receives the string, error drives the animated message line.
// Task 32 — the title/vacancy rules are derived on every render and revealed
// only once a field was left (onBlur) or the form submitted, clearing the
// moment it is fixed (useAuthErrors — the auth-exact contract).
import { Input } from "@/components/motion/input";
import { Combobox, type ComboboxOption } from "@/components/motion/combobox";
// Task 25/26 — the long-form fields (Competency Requirements, Brief description,
// Other qualifications, Compensation package) are rich editors
// (src/components/forms/rich-editor): toolbar formatting + sanitized HTML.
import { RichEditor } from "@/components/forms/rich-editor";
import { useAuthErrors } from "@/components/forms/field-errors";
import { StatefulButton } from "@/components/motion/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/motion/select";
import {
  ErrorCard, IconChip, PageHeader, StatusPill, type ChipTone,
} from "@/components/ui/shell";
import { apiFetch, deadlineState, errorMessage, formatCurrency, formatDate } from "@/lib/client";
import type { JobWire } from "@/lib/router";
import { navigate } from "@/lib/router";
import { canUse } from "@/lib/capabilities";
import { useSession } from "@/components/session-provider";
import { DivisionScopeBanner } from "@/components/views/division-scope-banner";
import { useSilentPoll } from "@/lib/use-silent-poll";
import { BrandLogo } from "@/components/brand-logo";
import { htmlToPlainText } from "@/lib/sanitize";
import { jobStatusView } from "@/lib/job-meta";
// Task 29 (user) — the postings table joins the Users-page anatomy: the
// reui c-data-grid-2 grid through the shared DataLedger kit, toolbar (search /
// status filter) above the capped-height scrollable grid, no pagination. The
// inline Vacancies edit rides the official EditableCell input (same value →
// onCellEdit contract the beui block used). Task 35 (user): the left stat
// rail is gone — its counts ride the ToolbarCounts pill next to the search
// bar and the table spans the page's full width.
import { EditableCell } from "@/components/motion/table/editable-cell";
import {
  DataLedger,
  HeaderSortButton,
  ToolbarCounts,
} from "@/components/ui/data-ledger";
// The shared toolbar anatomy (enterprise-minimal): the postings filter row
// renders as Toolbar › ToolbarSearch + ToolbarChip — ONE 40px control step at
// the 8px control radius; capsules stay reserved for status pills.
import { Toolbar, ToolbarChip, ToolbarSearch } from "@/components/ui/toolbar";
import type { DataGridFeatures } from "@/components/reui/data-grid/data-grid";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CSC_EDUCATION_FIRST_LEVEL, CSC_EDUCATION_HIGHER_LEVEL, CSC_ELIGIBILITY_REGISTRY,
  DIVISIONS, POSITION_TYPES,
} from "@/lib/constants";
import {
  canonicalOptionValue,
  type DropdownField,
  type DropdownOptionWire,
  type DropdownVocabulary,
} from "@/lib/dropdown-options";

// ── Shared visuals ──────────────────────────────────────────────────────────

// Canonical button classes live in @/components/ui/buttons — this file and
// all importers use them from there directly.
import { ghostBtn, ctaBtn } from "@/components/ui/buttons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";

/**
 * Bevel dialog sub-panel: cloud-tint 16px nested surface with an ink heading —
 * used inside the white job-form dialog instead of bordered cards.
 */
function FormPanel({
  title,
  icon,
  chipTone = "slate",
  children,
}: {
  title: string;
  icon: LucideIcon;
  chipTone?: ChipTone;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl bg-cloud/60 p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-3">
        <IconChip icon={icon} tone={chipTone} size={32} iconSize={15} />
        <h3 className="text-sm font-medium text-ink">{title}</h3>
      </div>
      {children}
    </section>
  );
}

function isOpenJob(j: JobWire): boolean {
  return j.isActive && !deadlineState(j.deadlineDate).overdue;
}

/** Job posting status pill — THE system badge. Speaks the deadline ladder
    (jobStatusView, lib/job-meta) so the Jobs table, the job workspace header
    AND the Job Opportunities board render one identical status story:
    Closed (red) → Closing today / Closing in N days (amber) → N days left /
    Open until filled (gray) → Open (green). Previously this pill showed a
    binary Open/Closed that disagreed with the ladder the rest of the system
    speaks. */
export function JobStatusPill({ job }: { job: JobWire }) {
  const view = jobStatusView(job);
  return <StatusPill status={view.label} variant={view.variant} />;
}

/** Per-row publication dropdown — the Jobs table's status dropdown. Shows the
    posting's current publication state and PATCHes /api/jobs/[id] { status }
    to flip it either way (the jobCreateSchema.status contract). This is the
    publish path for Save-as-later drafts, and the unpublish path when a live
    posting must come off the board. Portal-based DropdownMenu because the
    table card's overflow-hidden/overflow-auto wrappers would clip an
    absolutely-positioned select panel. The deadline-ladder pill renders
    beside/below it only for PUBLISHED rows — a "Closing in 3 days" badge on a
    posting that is not even on the board would read as a contradiction.
    Task 62 (user: the old white box + two plain rows read too simple) — the
    trigger now SPEAKS the state like the rest of the system's badges: a tinted
    control (ok-green wash + dot when Published, amber wash when Pending)
    instead of a flat white field. The panel grew into an icon-led choice
    list: a "Publication" eyebrow label, each option as a tone icon chip
    (Globe = live on the board, EyeOff = hidden from it) beside a stacked
    title/description pair — no more side-caption wrapping into three ragged
    lines — and the live state closes with a check in its tone color. Clicking
    the active row is a safe no-op (onStatusChange guards same-status). */
function PublicationDropdown({
  job,
  compact,
  onChange,
}: {
  job: JobWire;
  /** Mobile cell — 28px trigger, 11px label (the 140px column is tight). */
  compact?: boolean;
  onChange: (job: JobWire, status: "PENDING" | "PUBLISHED") => void;
}) {
  const pending = job.status === "PENDING";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "focus-ring tap-44 inline-flex w-full max-w-[140px] items-center justify-between gap-1.5 rounded-lg border font-medium text-ink transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          pending
            ? "border-warn/40 bg-warn-bg/70 hover:bg-warn-bg"
            : "border-ok/30 bg-ok-bg/70 hover:bg-ok-bg",
          compact ? "h-7 px-2 text-[11px]" : "h-8 px-2.5 text-xs",
        )}
        aria-label={`Publication status: ${pending ? "Pending" : "Published"} — change for ${job.title}`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden
            className={cn("size-1.5 shrink-0 rounded-full", pending ? "bg-warn" : "bg-ok")}
          />
          <span className="truncate">{pending ? "Pending" : "Published"}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-stone" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Publication</DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => onChange(job, "PUBLISHED")}
          className="items-start gap-2.5 py-2.5"
        >
          <span
            aria-hidden
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-lg",
              pending ? "bg-cloud text-stone" : "bg-ok-bg text-ok",
            )}
          >
            <Globe className="size-3.5" />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[13px] font-medium leading-none text-ink">Published</span>
            <span className="text-[11px] leading-snug text-stone">Live on the public job board</span>
          </span>
          {!pending && <Check className="ml-auto size-4 shrink-0 text-ok" aria-hidden />}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => onChange(job, "PENDING")}
          className="items-start gap-2.5 py-2.5"
        >
          <span
            aria-hidden
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-lg",
              pending ? "bg-warn-bg text-warn" : "bg-cloud text-stone",
            )}
          >
            <EyeOff className="size-3.5" />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[13px] font-medium leading-none text-ink">Pending</span>
            <span className="text-[11px] leading-snug text-stone">Hidden from the job board</span>
          </span>
          {pending && <Check className="ml-auto size-4 shrink-0 text-warn" aria-hidden />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ── Job form dialog (create + edit) — named export, reused by job-workspace ─

export function JobFormDialog({
  open,
  onOpenChange,
  job,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  job?: JobWire | null;
  onSaved: () => void;
}) {
  const editing = job != null;
  const [title, setTitle] = useState("");
  const [positionType, setPositionType] = useState("");
  const [itemNumber, setItemNumber] = useState("");
  const [salaryGrade, setSalaryGrade] = useState("");
  const [salaryAmount, setSalaryAmount] = useState("");
  const [vacancy, setVacancy] = useState("1");
  const [division, setDivision] = useState("");
  // Task 25 — organizational Section (sits under Division on the form and the
  // posting page) and the Competency Requirements rich-editor HTML.
  const [section, setSection] = useState("");
  const [keyCompetency, setKeyCompetency] = useState("");
  const [education, setEducation] = useState("");
  const [experience, setExperience] = useState("");
  const [training, setTraining] = useState("");
  const [eligibility, setEligibility] = useState("");
  const [license, setLicense] = useState("");
  const [brief, setBrief] = useState("");
  const [compensation, setCompensation] = useState("");
  const [otherQuals, setOtherQuals] = useState("");
  const [publishDate, setPublishDate] = useState("");
  const [deadlineDate, setDeadlineDate] = useState("");
  const [processingDate, setProcessingDate] = useState("");
  // Save-as-later batch — the dialog has two submit actions in create mode
  // (Create & publish → PUBLISHED, Save as later → PENDING) plus the edit
  // save. busyMode records WHICH action is mid-flight so only that button
  // shows the loading state and the others disable while it runs.
  const [busyMode, setBusyMode] = useState<null | "publish" | "later" | "edit">(null);
  const busy = busyMode !== null;
  // Machine #56 (confirm gate, 2026-11-28) — armed when a PUBLIC-facing
  // outcome passes validation: "publish" (create & publish) and "edit"
  // (saving changes to a LIVE posting). The dialog speaks the plan; only its
  // confirm fires runWrite. "later" and edits to pending drafts stay direct
  // (staff-only, the form submit is the deliberate act).
  const [confirmMode, setConfirmMode] = useState<null | "publish" | "edit">(null);

  // Scalability 2026-10 — staff-extensible dropdown vocabulary: choices added
  // through the panels' "Add" input persist server-side (DropdownOption
  // table); this dialog loads them each time it opens and merges them under
  // the base registries, so every staff member sees the same growing vocab.
  const [dyna, setDyna] = useState<DropdownVocabulary>({
    positionType: [],
    division: [],
    cscEducation: [],
    cscEligibility: [],
  });
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    apiFetch<DropdownVocabulary>("/api/options")
      .then((v) => {
        if (!cancelled) setDyna(v);
      })
      .catch(() => {
        /* base registries still render; adding a choice still works */
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  /** "Add \"…\"" handler — persists the typed choice (canonical dedup
      server-side; re-adding under any casing returns the stored row) and
      returns it so the Combobox selects it like a picked option. */
  const addChoice = async (
    field: DropdownField,
    raw: string,
  ): Promise<ComboboxOption | undefined> => {
    // Division nicety: typing an official division NAME stores its code,
    // exactly what picking the row would have stored.
    let value = raw;
    if (field === "division") {
      const hit = DIVISIONS.find((d) => d.name.toLowerCase() === raw.toLowerCase());
      if (hit) value = hit.code;
    }
    try {
      const res = await apiFetch<{ option: DropdownOptionWire; created: boolean }>(
        "/api/options",
        { method: "POST", body: { field, value } },
      );
      setDyna((prev) => {
        const list = prev[field] ?? [];
        if (list.some((o) => o.value === res.option.value)) return prev;
        const next = { ...prev } as DropdownVocabulary;
        next[field] = [...list, res.option];
        return next;
      });
      toast.success(
        res.created
          ? `Choice added — “${res.option.value}” is now available to all staff`
          : `“${res.option.value}” is already one of the choices`,
      );
      return res.option;
    } catch (e) {
      toast.error(errorMessage(e, "Could not add the choice"));
      return undefined; // panel stays open; the choice can be retried
    }
  };

  /** Base registry first, staff-added choices underneath — deduped
      canonically so a choice that mirrors a base entry never mounts twice. */
  const mergeVocab = (
    base: { value: string; label: string; hint?: string }[],
    added?: DropdownOptionWire[],
  ) => {
    if (!added || added.length === 0) return base;
    const seen = new Set(base.map((o) => canonicalOptionValue(o.value)));
    const extra = added.filter(
      (o) => o.value.trim() !== "" && !seen.has(canonicalOptionValue(o.value)),
    );
    return extra.length === 0 ? base : [...base, ...extra];
  };

  const positionTypeOptions = mergeVocab(
    POSITION_TYPES.map((t) => ({ value: t, label: t })),
    dyna.positionType,
  );
  const divisionOptions = mergeVocab(
    DIVISIONS.map((d) => ({ value: d.code, label: d.code, hint: d.name })),
    dyna.division,
  );
  const educationOptions = mergeVocab(
    [...CSC_EDUCATION_FIRST_LEVEL, ...CSC_EDUCATION_HIGHER_LEVEL].map((t) => ({
      value: t,
      label: t,
    })),
    dyna.cscEducation,
  );
  const eligibilityOptions = mergeVocab(
    CSC_ELIGIBILITY_REGISTRY.map((r) => ({ value: r.name, label: r.name, hint: r.description })),
    dyna.cscEligibility,
  );
  // QA 2026-02 — CSC salary schedule grades; the stored value is the bare
  // grade number (display surfaces render it as SG-19). Free typing is kept
  // so future schedules or non-standard grades still work.
  const salaryGradeOptions = Array.from({ length: 33 }, (_, i) => ({
    value: String(i + 1),
    label: String(i + 1),
    hint: `SG-${i + 1}`,
  }));

  // Task 32 — auth-exact error timing (useAuthErrors): the rules map is
  // derived on EVERY render (an error clears the moment its field is fixed);
  // `shown` reveals a rule only once its field was left (onBlur) or the form
  // was submitted. Messages/logic are exactly what the submit computed in
  // Task 31; the vacancy parse runs here once and feeds the payload too.
  // QA 2026-02: vacancy count is required for contractual postings (COS and
  // Job Order alike); Plantilla positions map 1:1 to a Plantilla Item Number,
  // so the count is optional there and the ITEM NUMBER is what is required.
  const typeUpper = (positionType ?? "").toUpperCase();
  const isCos =
    typeUpper.includes("COS") || typeUpper.includes("CONTRACT") || typeUpper.includes("JOB ORDER");
  const isPlantilla = !isCos && typeUpper !== "";
  let vacancyNum: number | null = null;
  let vacancyRule: string | undefined;
  if (vacancy.trim() !== "") {
    const n = Number(vacancy);
    if (!Number.isInteger(n) || n < 1) {
      vacancyRule = "Vacancies must be a whole number of at least 1";
    } else {
      vacancyNum = n;
    }
  } else if (isCos) {
    vacancyRule = "Contract of Service / Job Order postings must specify the number of vacancies";
  }
  let salaryAmountNum: number | null | undefined;
  if (salaryAmount.trim() === "") {
    salaryAmountNum = undefined;
  } else {
    const n = Number(salaryAmount);
    salaryAmountNum = Number.isFinite(n) && n >= 0 ? n : null;
  }
  const rules = {
    title: !title.trim() ? "Title is required" : undefined,
    vacancy: vacancyRule,
    itemNumber:
      isPlantilla && !itemNumber.trim()
        ? "Plantilla postings need the Plantilla Item No."
        : undefined,
    salaryAmount:
      salaryAmountNum === null ? "Monthly salary must be a positive amount" : undefined,
  };
  const { shown, touch, touchAll, reset } = useAuthErrors(rules);

  // Task 26 — draft continuity: everything the user types persists to
  // localStorage (debounced) under a per-form key, so closing the modal or
  // reloading the page never wipes their input. The draft is restored on
  // open and cleared ONLY by a successful save.
  const draftKey = editing ? `rmis-jobform-draft:job-${job.id}` : "rmis-jobform-draft:new";

  const prefill = useCallback(() => {
    reset();
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const d = JSON.parse(raw) as Record<string, unknown>;
        const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
        setTitle(str("title"));
        setPositionType(str("positionType"));
        setItemNumber(str("itemNumber"));
        setSalaryGrade(str("salaryGrade"));
        setSalaryAmount(str("salaryAmount"));
        setVacancy(str("vacancy") || "1");
        setDivision(str("division"));
        setSection(str("section"));
        setKeyCompetency(str("keyCompetency"));
        setEducation(str("education"));
        setExperience(str("experience"));
        setTraining(str("training"));
        setEligibility(str("eligibility"));
        setLicense(str("license"));
        setBrief(str("brief"));
        setCompensation(str("compensation"));
        setOtherQuals(str("otherQuals"));
        setPublishDate(str("publishDate"));
        setDeadlineDate(str("deadlineDate"));
        setProcessingDate(str("processingDate"));
        return;
      }
    } catch {
      /* unreadable draft — fall through to the defaults */
    }
    if (!job) {
      setTitle("");
      setPositionType("");
      setItemNumber("");
      setSalaryGrade("");
      setSalaryAmount("");
      setVacancy("1");
      setDivision("");
      setSection("");
      setKeyCompetency("");
      setEducation("");
      setExperience("");
      setTraining("");
      setEligibility("");
      setLicense("");
      setBrief("");
      setCompensation("");
      setOtherQuals("");
      setPublishDate(new Date().toISOString().slice(0, 10));
      setDeadlineDate("");
      setProcessingDate("");
      return;
    }
    setTitle(job.title ?? "");
    setPositionType(job.positionType ?? "");
    setItemNumber(job.position?.itemNumber ?? "");
    setSalaryGrade(job.position?.salaryGrade ?? "");
    setSalaryAmount(job.position?.salaryAmount == null ? "" : String(job.position.salaryAmount));
    setVacancy(job.numberOfVacancy == null ? "" : String(job.numberOfVacancy));
    setDivision(job.position?.division ?? "");
    setSection(job.position?.section ?? "");
    setKeyCompetency(job.position?.keyCompetency ?? "");
    setEducation(job.position?.cscEducation ?? "");
    setExperience(job.position?.cscWorkExperience ?? "");
    setTraining(job.position?.cscTraining ?? "");
    setEligibility(job.position?.cscEligibilityGroup ?? job.position?.cscEligibility ?? "");
    setLicense(job.position?.license ?? "");
    setBrief(job.briefDescriptionHtml || job.briefDescription || "");
    setCompensation(job.compensationHtml || job.compensationPackage || "");
    setOtherQuals(job.otherQualificationsHtml || job.otherQualifications || "");
    setPublishDate(job.publishDate ? job.publishDate.slice(0, 10) : "");
    setDeadlineDate(job.deadlineDate ? job.deadlineDate.slice(0, 10) : "");
    setProcessingDate(job.processingDate ? job.processingDate.slice(0, 10) : "");
  }, [job, reset, draftKey]);

  useEffect(() => {
    if (open) prefill();
  }, [open, prefill]);

  // Debounced draft write — every field change lands in localStorage 300ms
  // after the last keystroke (fires only while the dialog is open).
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(
          draftKey,
          JSON.stringify({
            title, positionType, itemNumber, salaryGrade, salaryAmount,
            vacancy, division, section, keyCompetency, education, experience,
            training, eligibility, license, brief, compensation, otherQuals,
            publishDate, deadlineDate, processingDate,
          }),
        );
      } catch {
        /* storage unavailable — the form still works, just without drafts */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [
    open, draftKey, title, positionType, itemNumber, salaryGrade, salaryAmount,
    vacancy, division, section, keyCompetency, education, experience, training,
    eligibility, license, brief, compensation, otherQuals,
    publishDate, deadlineDate, processingDate,
  ]);

  // Task 70 — optional fields serialize as explicit null when cleared, never
  // undefined: JSON.stringify drops undefined keys, so an emptied field used
  // to vanish from the PATCH body and the server read its absence as "don't
  // touch" — deleting the Competency Requirements (and every other optional field)
  // silently survived "Save Changes". null = "clear it", absent = untouched.
  const opt = (v: string) => {
    const t = v.trim();
    return t === "" ? null : t;
  };

  const submit = (mode: "publish" | "later" | "edit") => {
    touchAll();
    if (Object.values(rules).some(Boolean)) return;
    // Machine #56 — the confirm gate (2026-11-28): the two PUBLIC-facing
    // outcomes confirm before they write. Create & publish puts a posting
    // on the public job board; saving edits to a LIVE posting rewrites
    // public content. "Save as later" (a staff-only draft) and edits to a
    // pending draft stay direct writes.
    if (!editing && mode === "publish") {
      setConfirmMode("publish");
      return;
    }
    if (editing && mode === "edit" && job.status === "PUBLISHED") {
      setConfirmMode("edit");
      return;
    }
    void runWrite(mode);
  };

  const runWrite = async (mode: "publish" | "later" | "edit") => {
    touchAll();
    if (Object.values(rules).some(Boolean)) return;

    setBusyMode(mode);
    try {
      const body = {
        title: title.trim(),
        positionType: opt(positionType),
        itemNumber: opt(itemNumber),
        salaryGrade: opt(salaryGrade),
        salaryAmount: salaryAmountNum ?? null,
        numberOfVacancy: vacancyNum,
        division: opt(division),
        section: opt(section),
        education: opt(education),
        experience: opt(experience),
        training: opt(training),
        eligibility: opt(eligibility),
        license: opt(license),
        // Task 26 — the description fields are rich editors: the sanitized
        // HTML companion carries the formatting; the plain column gets the
        // tag-stripped text that card snippets and plain labels render.
        // Task 70 — all of these are clearable: empty must reach the server
        // as null (see opt above), or the PATCH would keep the old value.
        briefDescription: htmlToPlainText(brief) || null,
        briefDescriptionHtml: brief || null,
        compensationPackage: htmlToPlainText(compensation) || null,
        compensationHtml: compensation || null,
        otherQualifications: htmlToPlainText(otherQuals) || null,
        otherQualificationsHtml: otherQuals || null,
        keyCompetency: keyCompetency || null,
        publishDate: publishDate || null,
        deadlineDate: deadlineDate || null,
        processingDate: processingDate || null,
        // Save-as-later batch — create carries the publication decision
        // (Create & publish → PUBLISHED, Save as later → PENDING); edits
        // never touch status (the table dropdown owns that flip).
        status: editing ? undefined : mode === "later" ? ("PENDING" as const) : ("PUBLISHED" as const),
      };
      if (editing) {
        await apiFetch(`/api/jobs/${job.id}`, { method: "PATCH", body });
        toast.success("Job posting updated");
      } else if (mode === "later") {
        await apiFetch("/api/jobs", { method: "POST", body });
        toast.success("Job posting saved as pending", {
          description: "It stays off the public job board until you publish it from the jobs table.",
        });
      } else {
        await apiFetch("/api/jobs", { method: "POST", body });
        toast.success("Job posting created and published");
      }
      // Task 26 — the draft has been fulfilled; clear it so the next open
      // prefills from the saved record instead of the stale scratchpad.
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* non-fatal */
      }
      onOpenChange(false);
      onSaved();
    } catch (e) {
      toast.error(errorMessage(e, "Failed to save the job posting"));
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Task 10 — enterprise form frame: a wider card structured as
          a pinned header (eyebrow + title + guidance) over a scrollable body
          over a pinned footer (contextual hint + actions). Header and footer
          never scroll away, so guidance and the save action stay on screen
          for the whole fill — the panels read in a two-column grid at lg.
          Task 10-b — width tiers with the screen: 1024px from sm (laptop
          sweet spot), then 80vw capped at 1440px from 2xl so wide desktop
          monitors get a proportionally larger frame instead of a fixed card
          floating in space. */}
      <DialogContent
        className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden rounded-3xl border border-border bg-white p-0 sm:max-w-5xl 2xl:w-[80vw] 2xl:max-w-[90rem]"
        ariaLabel={editing ? "Edit job posting" : "Create job posting"}
      >
        <DialogHeader className="shrink-0 gap-1.5 border-b border-border/70 bg-white px-5 pb-4 pr-14 pt-5 text-left sm:px-6 sm:pt-6">
          <p className="text-[11px] font-medium uppercase tracking-wider text-inst-ink-2">
            {editing ? "Edit posting" : "New posting"}
          </p>
          <DialogTitle className="text-xl font-medium text-foreground">
            {editing ? "Edit job posting" : "Create job posting"}
          </DialogTitle>
          {/* 2026-11-24b — text-stone: the dialog's secondary line sits on the
              three-step ink/stone/ash ladder (muted-foreground retired with
              the audit); the DialogTitle keeps its sanctioned recipe. */}
          <DialogDescription className="text-sm text-stone">
            {editing
              ? "Updates are saved to the posting; qualification vitals write through to the position master."
              : "Create & publish puts the posting on the job board immediately; Save as later keeps it pending (off the board) until you publish it from the jobs table. Qualification vitals create or update the linked position."}{" "}
            The form carries every fact the public job board shows — fields marked * are required.
          </DialogDescription>
        </DialogHeader>

        {/* Scrollable body — identity + pay panels sit side by side at lg. */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto scroll-thin px-5 py-5 sm:px-6">
          <div className="grid gap-5 lg:grid-cols-2">
            <FormPanel title="Position Details" icon={Briefcase} chipTone="slate">
              <div className="space-y-4">
                <Input
                  id="job-title"
                  label="Title *"
                  value={title}
                  maxLength={200}
                  onChange={setTitle}
                  onBlur={() => touch("title")}
                  placeholder="e.g. Science Research Specialist I"
                  leftIcon={<Briefcase />}
                  classNames={{ field: "bg-white" }}
                  error={shown("title")}
                  reserveErrorLine
                />

                {/* Type-or-pick fields — official Combobox (the select family
                    with typing), the same dropdown UI the applicant profile
                    forms use; no native datalist anywhere. Each panel carries
                    an "Add …" row: confirming it stores the typed choice
                    server-side (/api/options) so the vocabulary grows for all
                    staff without a code change. */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Combobox
                    id="job-type"
                    label="Position type"
                    value={positionType}
                    onValueChange={(next) => setPositionType(next)}
                    options={positionTypeOptions}
                    placeholder="Select or type"
                    triggerClassName="h-11 bg-white"
                    onAddOption={(raw) => addChoice("positionType", raw)}
                  />

                  <Combobox
                    id="job-division"
                    label="Division"
                    value={division}
                    onValueChange={(next) => setDivision(next)}
                    options={divisionOptions}
                    placeholder="Official code or custom"
                    triggerClassName="h-11 bg-white"
                    onAddOption={(raw) => addChoice("division", raw)}
                  />
                </div>

                {/* QA 2026-02 — Plantilla identity. A Plantilla position maps
                    1:1 to its Plantilla Item No. (required for
                    Permanent/Temporary types); COS / Job Order postings may
                    have none. Task 24 — the old Place-of-assignment Combobox
                    that sat beside it is retired system-wide. Task 25 — the
                    right-hand slot below Division now holds the organizational
                    Section. */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Input
                      id="job-item-number"
                      label={`Item No. (Plantilla)${isPlantilla ? " *" : ""}`}
                      value={itemNumber}
                      maxLength={60}
                      onChange={setItemNumber}
                      onBlur={() => touch("itemNumber")}
                      placeholder="e.g. MIRDC-OSDS-SSRS-1-2026"
                      classNames={{ field: "bg-white" }}
                      error={shown("itemNumber")}
                      reserveErrorLine
                    />
                    {!shown("itemNumber") && (
                      <p className="px-1 text-xs text-stone">
                        Plantilla positions carry one unique item number; Contract of Service / Job Order postings may leave this empty.
                      </p>
                    )}
                  </div>
                  <Input
                    id="job-section"
                    label="Section"
                    value={section}
                    maxLength={100}
                    onChange={setSection}
                    placeholder="e.g. Metrology Section"
                    classNames={{ field: "bg-white" }}
                  />
                </div>

                {/* Interior white tile — inversion, not shadow stacking
                    (2026-11-24b: the drop shadow retired; the white surface
                    alone separates it from the cloud FormPanel tint). */}
                <div className="space-y-4 rounded-xl bg-white p-4">
                  <p className="eyebrow">Qualification vitals (write-through to the position master)</p>
                  <Combobox
                    id="job-education"
                    label="Education (CSC standard)"
                    value={education}
                    onValueChange={(next) => setEducation(next)}
                    options={educationOptions}
                    placeholder="Select from CSC MC 07 options or type"
                    triggerClassName="h-11 bg-white"
                    onAddOption={(raw) => addChoice("cscEducation", raw)}
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      id="job-experience"
                      label="Experience"
                      value={experience}
                      maxLength={500}
                      onChange={(next) => setExperience(next)}
                      placeholder='e.g. 1 year of relevant experience'
                      classNames={{ field: "bg-white" }}
                      reserveErrorLine
                    />
                    <Input
                      id="job-training"
                      label="Training"
                      value={training}
                      maxLength={500}
                      onChange={(next) => setTraining(next)}
                      placeholder='e.g. 8 hours of relevant training'
                      classNames={{ field: "bg-white" }}
                      reserveErrorLine
                    />
                  </div>
                  <Combobox
                    id="job-eligibility"
                    label="Eligibility"
                    value={eligibility}
                    onValueChange={(next) => setEligibility(next)}
                    options={eligibilityOptions}
                    placeholder="CSC registry entry or custom"
                    triggerClassName="h-11 bg-white"
                    onAddOption={(raw) => addChoice("cscEligibility", raw)}
                  />
                  <Input
                    id="job-license"
                    label="License / special skill"
                    value={license}
                    maxLength={500}
                    onChange={(next) => setLicense(next)}
                    classNames={{ field: "bg-white" }}
                    reserveErrorLine
                  />
                </div>
              </div>
            </FormPanel>

            <FormPanel title="Compensation & Vacancy" icon={Banknote} chipTone="amber">
              <div className="space-y-4">
                {/* QA 2026-02 — the posting's pay identity: Salary Grade
                    (CSC schedule, free-typing allowed) and the Monthly Salary
                    it carries; both write through to the linked Position so
                    every board, detail pane, and the jobs table render them.
                    Task 10-d — Salary Step retired from the form per feedback
                    (the SG grade dropdown + monthly salary carry the pay
                    story); boards render "SG 19" when no step is stored, and
                    legacy step values keep rendering where present. */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Combobox
                    id="job-salary-grade"
                    label="Salary Grade"
                    value={salaryGrade}
                    onValueChange={(next) => setSalaryGrade(next)}
                    options={salaryGradeOptions}
                    placeholder="Select or type (e.g. 19)"
                    triggerClassName="h-11 bg-white"
                  />
                  <div className="space-y-1.5">
                    <Input
                      id="job-salary-amount"
                      type="number"
                      min={0}
                      step="0.01"
                      label="Monthly salary (PHP)"
                      value={salaryAmount}
                      onChange={setSalaryAmount}
                      onBlur={() => touch("salaryAmount")}
                      placeholder="e.g. 51367.00"
                      classNames={{ field: "bg-white" }}
                      error={shown("salaryAmount")}
                      reserveErrorLine
                    />
                    {!shown("salaryAmount") && (
                      <p className="px-1 text-xs text-stone">Shown as the posting's Monthly Salary everywhere.</p>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Input
                    id="job-vacancy"
                    type="number"
                    min={1}
                    max={99}
                    label={`Number of vacancies${isCos ? " *" : ""}`}
                    value={vacancy}
                    onChange={setVacancy}
                    onBlur={() => touch("vacancy")}
                    classNames={{ field: "bg-white" }}
                    error={shown("vacancy")}
                    reserveErrorLine
                  />
                  {!shown("vacancy") && (
                    <p className="px-1 text-xs text-stone">Required for Contract of Service / Job Order postings. Plantilla positions map 1:1 to a Plantilla Item No., so the count is optional.</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  {/* Task 26 — rich editor: the package carries formatting; the
                      plain column gets the tag-stripped text for the facts. */}
                  <RichEditor
                    id="job-compensation"
                    label="Compensation package"
                    value={compensation}
                    onChange={setCompensation}
                    placeholder="e.g. SG-22 Step 1 monthly salary plus statutory benefits."
                    classNames={{ field: "bg-white" }}
                  />
                  <p className="px-1 text-xs text-stone">Rendered as the Compensation section on the public posting page.</p>
                </div>
              </div>
            </FormPanel>
          </div>

          {/* Task 10 — each description field carries its front-page mapping
              so it's obvious what the applicant will see where. Task 26 — the
              fields are RICH EDITORS now (the plain columns carry the
              tag-stripped text); Duties & responsibilities is retired. */}
          <FormPanel title="Posting Description" icon={FileText} chipTone="plum">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <RichEditor
                  id="job-brief"
                  label="Brief description"
                  value={brief}
                  onChange={setBrief}
                  placeholder="One short pitch — this is the snippet applicants see on the job cards."
                  classNames={{ field: "bg-white", pane: "min-h-[120px]" }}
                />
                <p className="px-1 text-xs text-stone">The snippet applicants see on the public job cards and posting header.</p>
              </div>
              <div className="space-y-1.5">
                <RichEditor
                  id="job-quals"
                  label="Other qualifications"
                  value={otherQuals}
                  onChange={setOtherQuals}
                  placeholder="e.g. TESDA NC II holders encouraged to apply."
                  classNames={{ field: "bg-white", pane: "min-h-[120px]" }}
                />
                <p className="px-1 text-xs text-stone">Rendered as the Qualifications section on the public posting page.</p>
              </div>
            </div>
          </FormPanel>

          {/* Task 25 — Competency Requirements (field keyCompetency): a true
              rich-text field. The contents run
              a full page long, so the editor pane is a page-tall scrollable
              surface with bold/italic/underline/lists; the HTML is sanitized
              server-side (spec §12.4) before it reaches the Position master. */}
          {/* Task 66 — the panel title IS the visible label, so the field's own
              label is screen-reader-only: no duplicated "Competency Requirements" row
              between the header and the toolbar, while the <label htmlFor>
              → editor association (and the pane's accessible name) survive. */}
          <FormPanel title="Competency Requirements" icon={ListChecks} chipTone="emerald">
            <div className="space-y-1.5">
              <RichEditor
                id="job-key-competency"
                label="Competency Requirements"
                value={keyCompetency}
                onChange={setKeyCompetency}
                placeholder="Lay out the competency requirements for this position — use bold, italics, underline and lists as needed."
                classNames={{ field: "bg-white", label: "sr-only" }}
              />
              <p className="px-1 text-xs text-stone">
                Rendered as the Competency Requirements section on the public posting page.
              </p>
            </div>
          </FormPanel>

          <FormPanel title="Publishing" icon={CalendarClock} chipTone="gold">
            <div className="grid gap-4 sm:grid-cols-3">
              <Input id="job-publish" type="date" label="Publish date" value={publishDate} onChange={(next) => setPublishDate(next)} classNames={{ field: "bg-white" }} reserveErrorLine />
              <Input id="job-deadline" type="date" label="Deadline" value={deadlineDate} onChange={(next) => setDeadlineDate(next)} classNames={{ field: "bg-white" }} reserveErrorLine />
              <Input id="job-processing" type="date" label="Processing date" value={processingDate} onChange={(next) => setProcessingDate(next)} classNames={{ field: "bg-white" }} reserveErrorLine />
            </div>
          </FormPanel>
        </div>

        <DialogFooter className="shrink-0 flex-col-reverse items-stretch gap-3 border-t border-border/70 bg-white px-5 py-4 sm:flex-row sm:items-center sm:px-6">
          <p className="mr-auto hidden min-w-0 truncate text-xs text-stone sm:block">
            {editing
              ? "Changes save to the posting and its linked position."
              : "Create & publish goes live immediately — Save as later keeps it off the board."}
          </p>
          <button type="button" className={ghostBtn} disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          {/* Save-as-later batch — the secondary create action: the posting is
              stored as PENDING (hidden from the public board per §8.7) and
              surfaces in the Jobs table, whose per-row publication dropdown
              publishes it later. */}
          {!editing && (
            <button
              type="button"
              className={ghostBtn}
              disabled={busy}
              onClick={() => void submit("later")}
            >
              {busyMode === "later" ? "Saving…" : "Save as later"}
            </button>
          )}
          {/* Task 32 — official StatefulButton lifecycle; never disabled for
              validation gaps (busy/loading only). */}
          <StatefulButton
            type="button"
            size="md"
            state={busyMode === "publish" || busyMode === "edit" ? "loading" : "idle"}
            loadingText="Saving"
            className="min-h-[44px] px-5 py-2.5"
            onClick={() => void submit(editing ? "edit" : "publish")}
          >
            {editing ? "Save changes" : "Create & publish"}
          </StatefulButton>
        </DialogFooter>
        {/* The confirm gate (machine #57) — mounted over the form dialog so
            the public-facing outcomes speak their plan before writing. The
            write reports through toasts like every other mutation here. */}
        <ConfirmDialog
          request={confirmMode === "publish" ? {
            title: "Create & publish this posting?",
            tone: "ok",
            description: (
              <>
                The posting goes live on the public job board the instant this confirms — applicants can find it and
                submit applications while it stays open.
              </>
            ),
            facts: [
              { label: "Posting", value: title.trim() || "Untitled posting" },
              { label: "Visibility", value: "Live on the public job board immediately" },
              { label: "Undo", value: "Move it back to pending from the jobs table" },
            ],
            confirmLabel: "Publish now",
          } : confirmMode === "edit" ? {
            title: "Save changes to this live posting?",
            tone: "ok",
            description: (
              <>
                This posting is <span className="font-semibold text-ink">live on the public job board</span> — the
                edited content is what applicants read from their next page load.
              </>
            ),
            facts: [
              { label: "Posting", value: title.trim() || job?.title || "Untitled posting" },
              { label: "Visibility", value: "Stays live — changes are public immediately" },
            ],
            confirmLabel: "Save changes",
          } : null}
          onClose={() => setConfirmMode(null)}
          onConfirm={() => {
            const m = confirmMode;
            if (m) void runWrite(m);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

// ── Recruitment list ────────────────────────────────────────────────────────


export default function Recruitment() {
  // 2026-11-25 officers pass — view-only roles (no jobs.manage) read the
  // table: create/edit/publication/vacancy affordances hide and the status +
  // vacancy cells render read-only text (the server 403s those routes).
  const { user } = useSession();
  const canManageJobs = canUse(user?.capabilities, "jobs.manage");
  const [jobs, setJobs] = useState<JobWire[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Task 30 — c-spinner-3: any fetch in flight (poll, focus refresh, silent
  // re-assert after a publish/vacancy write) shows the ledger's Spinner badge.
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "open" | "closed" | "pending" | "published"
  >("all");
  // Task 29 (user) — page state retired with the pagination UI (the whole
  // registry loads in one fetch and the grid scrolls); the sortBy select is
  // retired with it — sorting now lives in the grid's headers (Position /
  // Applications / Deadline, the reui asc→desc→clear cycle) and the default
  // order stays "recently posted".
  const [formOpen, setFormOpen] = useState(false);
  const [editJob, setEditJob] = useState<JobWire | null>(null);
  const openCreate = () => {
    setEditJob(null);
    setFormOpen(true);
  };
  // 2026-11-25: the table's per-row Edit entry (the pencil column) is gone —
  // editForm opens CREATE-only from the header. Job editing lives in the job
  // workspace (the row click / title link is the view path there).

  const load = useCallback(async (silent = false) => {
    if (!silent) setError(null);
    setSyncing(true);
    try {
      const data = await apiFetch<JobWire[]>("/api/jobs?limit=200");
      setJobs(data);
      // BEUI Phase 7 — snapshot server truth per row so a failed inline
      // vacancy edit can revert precisely (see onVacancyEdit below).
      for (const j of data) vacancyServer.current.set(String(j.id), j.numberOfVacancy ?? null);
    } catch (e) {
      if (!silent) setError(errorMessage(e, "Failed to load job postings"));
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // BEUI Phase 7 — Editable contract (beui.dev/r/table-editable): the
  // Vacancies column is inline-editable via the official `editable` column
  // flag + the block's onCellEdit. The official EditableCell is a controlled
  // input fed from row data, so each keystroke optimistic-writes into state
  // and a settle timer PATCHes it through; the server response re-asserts
  // truth only if no newer draft arrived mid-flight, and failures revert to
  // the last server value. Pending timers are left to self-complete on
  // unmount (React 18 no-ops their state writes) so quick navigations never
  // silently drop an edit.
  const vacancySeq = useRef<Map<string, number>>(new Map());
  const vacancyTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const vacancyServer = useRef<Map<string, number | null>>(new Map());

  const onVacancyEdit = useCallback((rowId: string, columnKey: string, value: string) => {
    if (columnKey !== "numberOfVacancy") return;
    // Digits-only intermediate state; the API range is int 1..99, nullable
    // for plantilla posts.
    const cleaned = value.replace(/[^0-9]/g, "").slice(0, 2);
    const next: number | null = cleaned === "" ? null : Math.min(99, Number.parseInt(cleaned, 10));
    const job = jobs?.find((j) => String(j.id) === rowId);
    const typeUpper = (job?.positionType ?? "").toUpperCase();
    if (next == null && (typeUpper.includes("COS") || typeUpper.includes("CONTRACT"))) {
      // Mirrors the server's POST invariant + the JobFormDialog rule.
      toast.warning("COS postings must specify the number of vacancies");
      setJobs((cur) =>
        cur
          ? cur.map((j) => (String(j.id) === rowId ? { ...j, numberOfVacancy: vacancyServer.current.get(rowId) ?? null } : j))
          : cur,
      );
      return;
    }
    vacancySeq.current.set(rowId, (vacancySeq.current.get(rowId) ?? 0) + 1);
    setJobs((cur) =>
      cur ? cur.map((j) => (String(j.id) === rowId ? { ...j, numberOfVacancy: next } : j)) : cur,
    );
    const timers = vacancyTimers.current;
    const pending = timers.get(rowId);
    if (pending) clearTimeout(pending);
    const seq = vacancySeq.current.get(rowId) ?? 0;
    timers.set(
      rowId,
      setTimeout(() => {
        timers.delete(rowId);
        void (async () => {
          try {
            const updated = await apiFetch<JobWire>(`/api/jobs/${rowId}`, {
              method: "PATCH",
              body: { numberOfVacancy: next },
            });
            vacancyServer.current.set(rowId, updated.numberOfVacancy ?? null);
            if (vacancySeq.current.get(rowId) === seq) {
              // No newer keystroke raced the request — take server truth.
              vacancySeq.current.delete(rowId);
              setJobs((cur) =>
                cur
                  ? cur.map((j) => (String(j.id) === rowId ? { ...j, numberOfVacancy: updated.numberOfVacancy } : j))
                  : cur,
              );
              toast.success("Vacancies updated");
            }
          } catch (e) {
            vacancySeq.current.delete(rowId);
            toast.error(errorMessage(e, "Couldn't update vacancies"));
            setJobs((cur) =>
              cur
                ? cur.map((j) => (String(j.id) === rowId ? { ...j, numberOfVacancy: vacancyServer.current.get(rowId) ?? null } : j))
                : cur,
            );
          }
        })();
      }, 500),
    );
  }, [jobs]);

  // Machine #56 (confirm gate, 2026-11-28) — the publication dropdown's
  // onChange ARMS the gate instead of writing: the dialog speaks the plan
  // (what goes live / what leaves the board) and only its confirm fires
  // the optimistic flip below.
  const [pubConfirm, setPubConfirm] = useState<{ job: JobWire; status: "PENDING" | "PUBLISHED" } | null>(null);
  const requestPublicationChange = useCallback((job: JobWire, status: "PENDING" | "PUBLISHED") => {
    if (job.status === status) return;
    setPubConfirm({ job, status });
  }, []);

  // Save-as-later batch — the per-row publication dropdown's handler:
  // optimistic flip (same contract as the inline vacancy edit above),
  // server re-assert on success, revert + toast on failure.
  const onStatusChange = useCallback(
    async (job: JobWire, status: "PENDING" | "PUBLISHED") => {
      if (job.status === status) return;
      setJobs((cur) =>
        cur ? cur.map((j) => (j.id === job.id ? { ...j, status } : j)) : cur,
      );
      try {
        await apiFetch(`/api/jobs/${job.id}`, { method: "PATCH", body: { status } });
        toast.success(
          status === "PUBLISHED" ? "Job posting published" : "Job posting moved to pending",
          {
            description:
              status === "PUBLISHED"
                ? "It is now live on the public job board."
                : "It is now hidden from the public job board until published.",
          },
        );
        void load(true); // re-assert server truth silently
      } catch (e) {
        setJobs((cur) =>
          cur ? cur.map((j) => (j.id === job.id ? { ...j, status: job.status } : j)) : cur,
        );
        toast.error(errorMessage(e, "Couldn't update the publication status"));
      }
    },
    [load],
  );

  // 30 s silent poll + refetch-on-focus (spec §13) — the ONE shared polling hook.
  useSilentPoll({ intervalMs: 30_000, load });

  // Debounced search (350 ms). No page state to reset (Task 29).
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim().toLowerCase());
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const filtered = useMemo(() => {
    let rows = jobs ?? [];
    if (debouncedSearch) {
      rows = rows.filter((j) => {
        const hay = [
          j.title,
          j.position?.itemNumber,
          j.positionType,
          j.position?.division,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(debouncedSearch);
      });
    }
    if (statusFilter === "open") rows = rows.filter((j) => j.status === "PUBLISHED" && isOpenJob(j));
    else if (statusFilter === "closed") rows = rows.filter((j) => j.status === "PUBLISHED" && !isOpenJob(j));
    else if (statusFilter === "pending") rows = rows.filter((j) => j.status === "PENDING");
    else if (statusFilter === "published") rows = rows.filter((j) => j.status === "PUBLISHED");
    // Default order: recently posted (the retired sortBy select's default).
    // An active header sort re-orders this list inside the grid.
    const sorted = [...rows];
    sorted.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
    return sorted;
  }, [jobs, debouncedSearch, statusFilter]);

  // Task 29 — rail ledger rows: whole-registry counts plus the filtered
  // "in view" count, mirroring the Users page's live-updating compact card.
  const publishedCount = useMemo(() => (jobs ?? []).filter((j) => j.status === "PUBLISHED").length, [jobs]);
  const pendingCount = useMemo(() => (jobs ?? []).filter((j) => j.status === "PENDING").length, [jobs]);

  // Task 29 (user) — the postings grid joins the Users-page anatomy. One
  // column set for every width (the DataGridScrollArea contains the overflow
  // on phones — the audit-table pattern; the old beui mobile 3-column branch
  // is retired with the block). Contents preserved 1:1 from the beui mount:
  // logo + linked title + item/type/division subtitle, inline-editable
  // Vacancies (official EditableCell → onVacancyEdit), salary, applications,
  // deadline with the urgent clock, and the publication dropdown + deadline
  // ladder pill. Position, Applications and Deadline sort with the reui
  // header cycle; the retired sortBy select's default ("recently posted")
  // remains the no-sort order.
  // User direction 2026-11-25: the trailing quick-action column (the View
  // eye / Edit pencil stack) LEFT the table entirely — the row click and the
  // linked title ARE the view path, and Edit lives in the job workspace's
  // header. One less column of repeated icons; the publication control in
  // the Status cell keeps its per-row manage action.
  const jobColumns: ColumnDef<DataGridFeatures, JobWire>[] = [
    {
      accessorFn: (j) => j.title,
      id: "title",
      header: ({ column }) => <HeaderSortButton label="Position" column={column} />,
      cell: ({ row }) => {
        const j = row.original;
        return (
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="contents">
              <BrandLogo logoSize={20} />
            </span>
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => navigate("job", { id: String(j.id) })}
                className="focus-ring block max-w-full truncate rounded-sm text-sm font-medium text-ink transition-colors hover:text-metric-blue"
              >
                {j.title}
              </button>
              <p className="mt-0.5 truncate text-xs text-stone">
                {[j.position?.itemNumber, j.positionType, j.position?.division, j.position?.section].filter(Boolean).join(" · ") || "-"}
              </p>
            </div>
          </div>
        );
      },
      size: 148,
      enableSorting: true,
      enableHiding: false,
      meta: { skeleton: <Skeleton className="h-8 w-3/4" /> },
    },
    {
      accessorKey: "numberOfVacancy",
      header: "Vacancies",
      cell: ({ row }) => {
        const j = row.original;
        // The official EditableCell input from the beui table-editable
        // contract — same controlled value → onVacancyEdit settle-timer
        // PATCH flow; clicks stay inside the cell (no row navigation).
        return (
          <div onClick={(e) => e.stopPropagation()}>
            {/* 2026-11-25 officers pass — the inline edit is a jobs.manage
                write; view-only roles read the count. */}
            {canManageJobs ? (
              <EditableCell
                value={j.numberOfVacancy == null ? "" : String(j.numberOfVacancy)}
                label={`Vacancies for ${j.title}`}
                onChange={(next) => onVacancyEdit(String(j.id), "numberOfVacancy", next)}
              />
            ) : (
              <span className="text-sm num text-ink">{j.numberOfVacancy ?? "—"}</span>
            )}
          </div>
        );
      },
      size: 92,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="h-6 w-9" /> },
    },
    {
      accessorFn: (j) => j.position?.salaryAmount ?? null,
      id: "salary",
      header: "Salary",
      cell: ({ row }) => (
        <span className="num font-medium text-stone">
          {row.original.position?.salaryAmount != null ? formatCurrency(row.original.position.salaryAmount) : "-"}
        </span>
      ),
      size: 88,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="h-4 w-14" /> },
    },
    {
      accessorKey: "applicationCount",
      header: ({ column }) => <HeaderSortButton label="Applications" column={column} />,
      cell: ({ row }) => <span className="num text-stone">{row.original.applicationCount}</span>,
      size: 106,
      enableSorting: true,
      meta: { skeleton: <Skeleton className="h-4 w-8" /> },
    },
    {
      accessorFn: (j) => (j.deadlineDate ? new Date(j.deadlineDate).getTime() : Number.MAX_SAFE_INTEGER),
      id: "deadlineDate",
      header: ({ column }) => <HeaderSortButton label="Deadline" column={column} />,
      cell: ({ row }) => {
        const j = row.original;
        const dl = deadlineState(j.deadlineDate);
        const urgent = isOpenJob(j) && dl.closingSoon;
        return (
          <span className={`num inline-flex items-center gap-1.5 ${urgent ? "text-[var(--bad)]" : "text-stone"}`}>
            {urgent ? <Clock className="h-3 w-3" aria-hidden /> : null}
            {formatDate(j.deadlineDate)}
          </span>
        );
      },
      size: 136,
      enableSorting: true,
      meta: { skeleton: <Skeleton className="h-4 w-16" /> },
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => {
        const j = row.original;
        // Publication control + deadline ladder pill — clicks stay inside
        // the cell (the portal dropdown already clears the row's overflow
        // clipping; stopPropagation keeps the row-click navigation quiet).
        return (
          <div className="flex flex-col items-start gap-1" onClick={(e) => e.stopPropagation()}>
            {/* 2026-11-25 officers pass — without jobs.manage the publication
                control is a read-only label; the flip is an evaluator/admin
                action (the server 403s the PATCH). */}
            {canManageJobs ? (
              <PublicationDropdown job={j} onChange={requestPublicationChange} />
            ) : (
              <span className="text-[13px] font-medium text-ink">
                {j.status === "PENDING" ? "Pending draft" : "Published"}
              </span>
            )}
            {j.status === "PUBLISHED" ? <JobStatusPill job={j} /> : null}
          </div>
        );
      },
      size: 148,
      enableSorting: false,
      meta: { skeleton: <Skeleton className="h-10 w-28 rounded-lg" /> },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Enterprise page header (PageHeader) — shared anatomy across all views.
          Task 29 — the manual RefreshButton is retired with the Users-page
          anatomy (the 30 s silent poll + focus refresh keep the page live). */}
      <PageHeader
        eyebrow="Hiring"
        title="Recruitment"
        description={
          <>
            <span className="num">{filtered.length}</span> posting{filtered.length === 1 ? "" : "s"} in view — create openings, publish them to the public board, and track applications.
          </>
        }
        actions={
          canManageJobs ? (
            <button type="button" className={ctaBtn} onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden />
              Create Job
            </button>
          ) : undefined
        }
      />

      {/* 2026-11-25 officers pass — division-scoped officers see the narrower
          table explained, not a mysterious shorter list. */}
      <DivisionScopeBanner />

      {/* Task 29 (user) — the Users-page registry. Task 34 (user): the
          search and the status lens live in a toolbar directly above the
          table (the audit/email grammar — clickable filters at the top of
          the table, not beside it). Task 35 (user): the left stat rail is
          REMOVED — its four counts ride the ToolbarCounts pill next to the
          search bar, so the table spans the page's full width. On phones
          the pill takes its own full-width row between search and lens. */}
      <div className="space-y-3">
        {/* Task 34/35 — the postings toolbar: search stretches, the live
            counts sit right beside it (the rail's exact vocabulary, no
            left column spent), and the status lens anchors the right
            end. 2026-11-24b — the row joins the review queue's 40px step
            (search lens + status lens on one height) and grows the shared
            Clear chip, which resets both lenses while either is active. */}
        <Toolbar ariaLabel="Job postings filters">
          {/* The shared lens (ui/toolbar): the ONE scoped search primitive —
              40px field at the 8px control radius, leading glyph, inline ✕.
              State + filtering logic unchanged. */}
          <ToolbarSearch
            label="Search job postings"
            placeholder="Search title, item no., or division…"
            value={search}
            onChange={setSearch}
            widthClassName="w-full min-w-0 sm:max-w-xl sm:flex-1"
          />
          <ToolbarCounts
            ariaLabel="Postings summary"
            loading={jobs === null}
            className="w-full sm:w-auto"
            rows={[
              { label: "Total postings", value: jobs?.length ?? 0 },
              { label: "In view", value: filtered.length },
              { label: "Published", value: publishedCount },
              { label: "Pending drafts", value: pendingCount },
            ]}
          />
          <Select
            className="w-full shrink-0 sm:ml-auto sm:w-44"
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
          >
            {/* 2026-11-24b — 40px lens, the review-queue recipe: rounded-md
                carries the important suffix because the motion trigger holds
                its corner radii inline while animating (ONE 8px control
                radius — the capsule retired). */}
            <SelectTrigger className="min-h-[40px] rounded-md! border-border bg-white">
              <span className="sr-only">Status filter</span>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {/* Save-as-later batch — publication lenses alongside the
                  deadline lenses; pending rows are staff-only drafts. */}
              <SelectItem value="published">Published</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="closed">Closed</SelectItem>
            </SelectContent>
          </Select>
          {/* 2026-11-24b — the lens reset chip (the review-queue recipe, one
              quiet ToolbarChip — never the ink capsule: F5, a filter is a
              LENS, not a commitment). Visible only while a lens is active;
              one click resets BOTH the search and the status lens. */}
          {(search !== "" || statusFilter !== "all") && (
            <ToolbarChip
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
              }}
              title="Clear all filters"
              aria-label="Clear all filters"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
              Clear
            </ToolbarChip>
          )}
        </Toolbar>

        {error ? (
          <ErrorCard
            title="Couldn't load job postings"
            description={error}
            onRetry={() => void load()}
          />
        ) : (
          <DataLedger
            columns={jobColumns}
            data={filtered}
            recordCount={filtered.length}
            isLoading={jobs === null}
            syncing={syncing}
            getRowId={(j) => String(j.id)}
            onRowClick={(j) => navigate("job", { id: String(j.id) })}
            compactHiddenColumnIds={["numberOfVacancy", "salary", "deadlineDate"]}
            compactPinnedColumnId="title"
            compactColumnSizes={{ title: 136, status: 134 }}
            emptyMessage="No job postings match the current search or filters."
          />
        )}
      </div>

      <JobFormDialog open={formOpen} onOpenChange={setFormOpen} job={editJob} onSaved={() => void load(true)} />

      {/* The publication gate (machine #57) — armed by the per-row dropdown;
          the dialog speaks the plan and only its confirm fires the flip. */}
      <ConfirmDialog
        request={pubConfirm ? (pubConfirm.status === "PUBLISHED" ? {
          title: "Publish this posting?",
          tone: "ok",
          description: (
            <>
              The posting goes live on the public job board the instant this confirms — applicants can find it and
              submit applications while it stays open.
            </>
          ),
          facts: [
            { label: "Posting", value: pubConfirm.job.title },
            { label: "Visibility", value: "Live on the public job board immediately" },
            { label: "Deadline", value: pubConfirm.job.deadlineDate ? formatDate(pubConfirm.job.deadlineDate) : "Open until filled" },
          ],
          confirmLabel: "Publish now",
        } : {
          title: "Move this posting back to pending?",
          tone: "bad",
          description: (
            <>
              The posting leaves the public job board the instant this confirms — the listing disappears for applicants
              and the direct link stops working. Existing applications are kept and stay in the pipeline.
            </>
          ),
          facts: [
            { label: "Posting", value: pubConfirm.job.title },
            { label: "Visibility", value: "Hidden from the public board (staff-only)" },
            { label: "Applications", value: "Kept — no applicant data is deleted" },
          ],
          confirmLabel: "Move to pending",
        }) : null}
        onClose={() => setPubConfirm(null)}
        onConfirm={() => {
          const c = pubConfirm;
          if (c) void onStatusChange(c.job, c.status);
        }}
      />
    </div>
  );
}
