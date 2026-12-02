"use client";

// ============================================================================
// RMIS — Evaluator AI Summary card + dialog (2026-11-21 v3, user direction:
// "minimal and enterprise looking … further enhance it to match our system
// and review queue ui ux"). v3 retires the generic white-card rendering and
// wears the review workspace's own design vocabulary:
//   · hero band (Cloud wash + MERMS eyebrow) with run-meta pills;
//   · section cards with tone-washed headers using the exact .chip tint
//     system (light + dark pairs), so every section reads like the rail's
//     dlg-cards;
//   · the Fit section renders as MatchingPanel-style dimension tiles —
//     status chip on the left, dimension icon + on-file line under the
//     13px ink title, exactly like the standards checklist;
//   · flags paragraphs split on the grounding contract's "possible mismatch"
//     phrase into warn banners (the Decision card's banner anatomy);
//   · snapshot / strengths / documents prose becomes sentence-level evidence
//     bullet lists (the checklist's bg-fog evidence list with brand dots);
//   · the Bottom line wears the verdict-recap white tiles inside the
//     brand-tinted card.
// Parsing is tolerant of model drift (headings with or without ##, bold,
// case / punctuation variants, comma-packed tags) and anything unknown falls
// through to clean blocks — never raw Markdown. Honesty contract unchanged:
// server-side lib/ai-summary + coverage footer state exactly what the AI saw.
// v4 (2026-11-23, user direction: "typography is not much visible … hard to
// read … minimalist enterprise grade"): readability pass on the same reui
// Alert anatomy — body prose lifts to 13.5px stone (6.3:1 on white) with
// relaxed leading, section titles to 14px semibold ink, evidence tags to
// 11px, dimension-tile bodies to 13px; the nested bg-fog wells inside the
// tinted alerts retire in favor of open dot-led evidence lists; the count
// pill pins to the title row instead of floating mid-card.
// v6 (2026-11-23, user direction: "increase the width of the Candidate
// analysis modal like landscape"): the dialog widens to a landscape canvas
// (2xl:max-w-6xl) and the section cards flow into a two-column grid on lg+,
// with the Analysis-inputs ledger stretching to four-up — so the extra width
// is spent on side-by-side reading, not on over-long prose lines.
// Wire shapes are declared locally (client seam) — the server module behind
// POST /api/evaluator/applications/[id]/summary is not client-importable.
// ============================================================================

import { useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  BookOpen,
  BriefcaseBusiness,
  CheckCircle2,
  Clock3,
  Database,
  FileText,
  FileX2,
  Files,
  GraduationCap,
  History,
  Landmark,
  ListChecks,
  RotateCcw,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Type,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
// reui alert patterns (c-alert-5/6/7/8 — info/success/warning/destructive):
// the vendored Alert carries all four variants; the section cards below wear it.
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { IconChip, MonogramAvatar, dialogScroll, EmptyNote } from "@/components/ui/shell";
import { ghostBtn } from "@/components/ui/buttons";
import { apiFetch, errorMessage } from "@/lib/client";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

type AiSummaryScope = {
  documentsTotal: number;
  documentsWithStructuredData: number;
  documentsReadFromDisk: number;
  documentsUnreadable: number;
  textChars: number;
  notes: string[];
};

type AiSummaryPayload = {
  summary: string;
  generatedAt: string;
  cached: boolean;
  scope: AiSummaryScope;
  model?: string | null;
  stale?: boolean;
};

// ── Summary parser ───────────────────────────────────────────────────────────
// The server prompt fixes exactly six H2 sections in order; the parser matches
// them case- and punctuation-insensitively so model drift still lands in the
// right card. Anything before the first heading is kept as a preamble block.

type Block = { kind: "p" | "ul"; text?: string; items?: string[] };
type SectionKey = "snapshot" | "fit" | "strengths" | "flags" | "docs" | "bottom";
type ParsedSection = { key: SectionKey; blocks: Block[] };
type Parsed = { preamble: Block[]; sections: ParsedSection[] };

const SECTION_DEFS: Array<{ key: SectionKey; norm: string }> = [
  { key: "snapshot", norm: "candidate snapshot" },
  { key: "fit", norm: "fit against the posting s standards" },
  { key: "strengths", norm: "strengths evidence backed" },
  { key: "flags", norm: "discrepancies and red flags" },
  { key: "docs", norm: "documents audit" },
  { key: "bottom", norm: "bottom line" },
];

function normHeading(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function parseSummary(text: string): Parsed {
  const preamble: Block[] = [];
  const sections: ParsedSection[] = [];
  let target: Block[] = preamble;
  let para: string[] = [];

  const flushPara = () => {
    if (para.length) {
      // A paragraph that exists only to introduce the bullets below it loses
      // its dangling colon — the card header already announces the list.
      const joined = para.join(" ").trim().replace(/:$/, "");
      if (joined) target.push({ kind: "p", text: joined });
      para = [];
    }
  };
  const pushBullet = (item: string) => {
    const last = target[target.length - 1];
    if (last && last.kind === "ul") last.items?.push(item);
    else target.push({ kind: "ul", items: [item] });
  };

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      continue;
    }
    // Heading? — strip ##/### wrappers, bold markers and a trailing colon,
    // then compare against the six contracted titles.
    const bare = line.replace(/^#{1,6}\s*/, "").replace(/\*\*/g, "").replace(/[:：]\s*$/, "").trim();
    const def = SECTION_DEFS.find((d) => d.norm === normHeading(bare));
    if (def) {
      flushPara();
      const sec: ParsedSection = { key: def.key, blocks: [] };
      sections.push(sec);
      target = sec.blocks;
      continue;
    }
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flushPara();
      continue;
    }
    // Content line — a stray leading heading marker is stripped, list
    // markers (both dashes and "1.") become bullets, everything else joins
    // the running paragraph (soft wraps collapse with a space).
    const content = line.replace(/^#{1,6}\s+/, "");
    const bullet = content.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      flushPara();
      pushBullet(bullet[1].trim());
    } else {
      para.push(content);
    }
  }
  flushPara();
  return { preamble, sections };
}

// ── Inline tokenizer — evidence tags + bold ──────────────────────────────────
// Source tags are pulled OUT of the prose and rendered as chips: raw brackets
// like [snapshot: work experience] never reach the screen. Comma-packed tags
// ([snapshot: education, work experience]) expand into one chip per source.
// Unknown brackets (or markdown links [x](y)) pass through untouched.

type TagKind = "snapshot" | "standards" | "doc" | "documents" | "posting" | "history";
type TagSeg = { t: "tags"; tags: Array<{ kind: TagKind; label: string }> };
type TextSeg = { t: "text"; v: string };
type Seg = TagSeg | TextSeg;

function classifyTag(raw: string): Array<{ kind: TagKind; label: string }> | null {
  const c = raw.trim();
  let m = c.match(/^snapshot\s*[:：]\s*(.+)$/i);
  if (m) {
    return m[1]
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean)
      .map((label) => ({ kind: "snapshot" as const, label }));
  }
  m = c.match(/^standards(?:\s+engine)?\s*$/i);
  if (m) return [{ kind: "standards", label: "standards engine" }];
  m = c.match(/^docs?\s*[:：]\s*(.+)$/i);
  if (m) return [{ kind: "doc", label: m[1].trim() }];
  if (/^documents?$/i.test(c)) return [{ kind: "documents", label: "documents on file" }];
  if (/^posting$/i.test(c)) return [{ kind: "posting", label: "posting" }];
  if (/^history$/i.test(c)) return [{ kind: "history", label: "history" }];
  return null;
}

function tokenizeInline(s: string): Seg[] {
  const segs: Seg[] = [];
  const re = /\[([^\[\]\n]+)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    // A bracket immediately followed by "(" is a markdown link — leave it raw.
    if (s[m.index + m[0].length] === "(") continue;
    if (m.index > last) segs.push({ t: "text", v: s.slice(last, m.index) });
    const tags = classifyTag(m[1]);
    if (tags) segs.push({ t: "tags", tags });
    else segs.push({ t: "text", v: m[0] });
    last = m.index + m[0].length;
  }
  if (last < s.length) segs.push({ t: "text", v: s.slice(last) });
  return segs;
}

const TAG_STYLE: Record<TagKind, { icon: LucideIcon; iconCls: string; source: string }> = {
  snapshot: { icon: Database, iconCls: "text-stone", source: "snapshot" },
  standards: { icon: ShieldCheck, iconCls: "text-[var(--ok)]", source: "standards engine" },
  doc: { icon: FileText, iconCls: "text-[var(--warn)]", source: "document on file" },
  documents: { icon: Files, iconCls: "text-[var(--warn)]", source: "documents on file" },
  posting: { icon: Landmark, iconCls: "text-[var(--brand-600)]", source: "job posting" },
  history: { icon: History, iconCls: "text-[var(--brand-600)]", source: "application history" },
};

function EvidenceTag({ kind, label }: { kind: TagKind; label: string }) {
  const st = TAG_STYLE[kind];
  const Icon = st.icon;
  return (
    <span
      title={`Source: ${st.source}${kind === "snapshot" || kind === "doc" ? ` — ${label}` : ""}`}
      className="inline-flex max-w-[15rem] items-center gap-1 whitespace-nowrap rounded-full bg-fog px-2 py-0.5 align-middle text-[11px] font-medium leading-[18px] text-stone ring-1 ring-inset ring-border"
    >
      <Icon className={cn("h-3 w-3 shrink-0", st.iconCls)} aria-hidden />
      <span className="truncate">{label}</span>
    </span>
  );
}

/** `**bold**` runs inside a text segment → emphasized spans. */
function BoldText({ text }: { text: string }) {
  const parts = text.split("**");
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-semibold text-ink">
            {p}
          </strong>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** Short label-style lead-in ("Education: …") is bolded so each bullet
    scans as a labeled row; long sentences keep their natural flow. */
function splitLeadIn(text: string): [string, string] | null {
  const i = text.indexOf(":");
  if (i < 3 || i > 48) return null;
  const lead = text.slice(0, i);
  const rest = text.slice(i + 1).trim();
  if (!rest || lead.includes("**") || lead.split(/\s+/).length > 7) return null;
  return [lead, rest];
}

function InlineText({ text }: { text: string }) {
  const segs = useMemo(() => tokenizeInline(text), [text]);
  return (
    <>
      {segs.map((seg, i) =>
        seg.t === "tags" ? (
          <span key={i} className="mx-0.5 inline-flex flex-wrap items-baseline gap-1 align-middle">
            {seg.tags.map((tg, j) => (
              <EvidenceTag key={j} kind={tg.kind} label={tg.label} />
            ))}
          </span>
        ) : (
          <BoldText key={i} text={seg.v} />
        ),
      )}
    </>
  );
}

function LabeledText({ text }: { text: string }) {
  const lead = splitLeadIn(text);
  return (
    <>
      {lead ? <strong className="font-semibold text-ink">{lead[0]}: </strong> : null}
      <InlineText text={lead ? lead[1] : text} />
    </>
  );
}

// ── Section-content renderers ────────────────────────────────────────────────
// Each section wears the review workspace's own tile vocabulary: prose facts
// become the checklist's evidence list, fit bullets become MatchingPanel
// dimension tiles, mismatch sentences become the Decision card's warn banner.

/** Sentence-level fact split — a paragraph becomes one bullet per claim.
    The split keeps initials (B.S., M.I.T.) intact by requiring a lowercase
    letter or a closing bracket right before the period. */
function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[a-z)\]][.!?])\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const DOT: Record<SectionKey, string> = {
  snapshot: "bg-[var(--primary)]/60",
  fit: "bg-[var(--warn)]/60",
  strengths: "bg-[var(--ok)]/60",
  flags: "bg-[var(--bad)]/60",
  docs: "bg-[var(--brand-600)]/60",
  bottom: "bg-[var(--brand-600)]/60",
};

/** Sentence-level fact ledger — one row per claim with its source chips
    inline. The review modal's ledger vocabulary (white surface, hairline
    dividers between rows) gives the tinted reui alert a structured interior
    instead of loose bullets; 13.5px stone keeps evaluator legibility. */
function EvidenceList({ items, dot }: { items: string[]; dot: string }) {
  return (
    <ul className="divide-y divide-divider overflow-hidden rounded-xl bg-white shadow-sm">
      {items.map((s, i) => (
        <li key={i} className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-stone">
          <span aria-hidden className={cn("mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full", dot)} />
          <span className="min-w-0">
            <LabeledText text={s} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Requirement dimension → the same icon vocabulary as the MatchingPanel
    checklist and the Credentials on file grid. */
const DIMENSION_ICONS: Record<string, LucideIcon> = {
  education: GraduationCap,
  experience: BriefcaseBusiness,
  training: BookOpen,
  eligibility: BadgeCheck,
};

function dimensionOf(lead: string): string | null {
  const l = lead.toLowerCase();
  for (const key of Object.keys(DIMENSION_ICONS)) {
    if (l.startsWith(key)) return key;
  }
  return null;
}

/** Met / shortfall verdict from the line's own wording (warn checked first —
    "not met" must never read as met). */
function fitStatusOf(item: string): "met" | "warn" {
  if (/(shortfall|not met|missing|below|does not|did not|lacks?\b|insufficient|unverified|mismatch|no .{0,32}on file)/i.test(item)) {
    return "warn";
  }
  return "met";
}

/** Fit dimension → a MatchingPanel checklist tile: status chip on the left,
    dimension title, on-file line with the dimension icon — the exact anatomy
    the evaluator already verifies against in the standards panel. */
function DimensionTile({ dim, status, text }: { dim: string; status: "met" | "warn"; text: string }) {
  const DimIcon = DIMENSION_ICONS[dim] ?? ListChecks;
  const lead = splitLeadIn(text);
  const body = lead ? lead[1] : text;
  return (
    <div className="rounded-xl bg-white shadow-sm">
      <div className="flex items-start gap-2.5 px-3.5 py-3">
        <span aria-hidden className={cn("chip mt-0.5 h-7 w-7 shrink-0", status === "met" ? "chip-emerald" : "chip-gold")}>
          {status === "met" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-medium capitalize text-ink">{dim}</p>
          <p className="mt-1 inline-flex items-start gap-1.5 text-[13px] leading-[1.5] text-stone">
            <DimIcon className="mt-[3px] h-3.5 w-3.5 shrink-0 text-pebble" aria-hidden />
            <span className="min-w-0">
              <InlineText text={body} />
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

/** The Decision card's warn banner — each "possible mismatch — needs human
    verification" sentence the contract mandates becomes its own banner. */
function WarnTile({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-[color-mix(in_srgb,var(--warn)_35%,transparent)] bg-[var(--warn-bg)] px-3.5 py-2.5">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warn)]" aria-hidden />
      <p className="min-w-0 text-[13px] leading-relaxed text-ink">
        <InlineText text={text} />
      </p>
    </div>
  );
}

function BulletList({ items, tone }: { items: string[]; tone: SectionKey }) {
  return (
    <ul className="divide-y divide-divider overflow-hidden rounded-xl bg-white shadow-sm">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2.5 px-3.5 py-2.5">
          <span className={cn("mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full", DOT[tone])} aria-hidden />
          <span className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-stone">
            <LabeledText text={item} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Flags paragraphs: the grounding contract makes every cross-check a
    "possible mismatch — needs human verification" sentence, so those split
    into warn banners while the remaining facts keep the evidence list. */
function FlagsContent({ text }: { text: string }) {
  const parts = text
    .split(/(?=possible\s+mismatch)/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length <= 1) {
    return <EvidenceList items={splitSentences(text)} dot={DOT.flags} />;
  }
  const nodes: ReactNode[] = [];
  const head = splitSentences(parts[0]);
  if (head.length) nodes.push(<EvidenceList key="head" items={head} dot={DOT.flags} />);
  for (let i = 1; i < parts.length; i++) {
    // Each mismatch segment may carry trailing non-mismatch sentences (the
    // model does not always start one) — banner the mismatch sentence(s) and
    // return the tail to the evidence list.
    const sents = splitSentences(parts[i]);
    const mismatch: string[] = [];
    const tail: string[] = [];
    for (const s of sents) {
      if (tail.length === 0 && /^possible\s+mismatch/i.test(s)) mismatch.push(s);
      else tail.push(s);
    }
    if (mismatch.length) nodes.push(<WarnTile key={`m${i}`} text={mismatch.join(" ")} />);
    if (tail.length) nodes.push(<EvidenceList key={`t${i}`} items={tail} dot={DOT.flags} />);
  }
  return <div className="space-y-2">{nodes}</div>;
}

/** A red-flags section that explicitly reports nothing gets a calm green
    note instead of an ominous-looking card. Only explicit phrases match —
    "No documents on file to verify…" stays a real flag. */
function isCalmFlags(blocks: Block[]): boolean {
  if (blocks.length !== 1 || blocks[0].kind !== "p") return false;
  const t = blocks[0].text ?? "";
  return (
    t.length <= 160 &&
    /^(none\b|no discrepancies|no red flags|no significant|nothing notable|no issues|no material|no concerns|nothing of note)/i.test(t)
  );
}

function CalmNote({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-[color-mix(in_srgb,var(--ok)_30%,transparent)] bg-[var(--ok-bg)] px-3.5 py-2.5">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ok)]" aria-hidden />
      <p className="text-[13px] leading-relaxed text-ink">
        <span className="font-semibold">No red flags reported. </span>
        <InlineText text={text} />
      </p>
    </div>
  );
}

/** One block of the section body, wearing the section's tile vocabulary. */
function SectionBody({ sectionKey, blocks }: { sectionKey: SectionKey; blocks: Block[] }) {
  return (
    <div className="space-y-2.5">
      {blocks.map((b, i) => {
        if (b.kind === "ul") {
          const items = b.items ?? [];
          if (sectionKey === "fit") {
            // Dimension lead-ins become checklist tiles; everything else
            // groups into ordinary bullet runs.
            const runs: Array<
              | { kind: "tile"; dim: string; status: "met" | "warn"; text: string }
              | { kind: "bullets"; items: string[] }
            > = [];
            for (const item of items) {
              const lead = splitLeadIn(item);
              const dim = lead ? dimensionOf(lead[0]) : null;
              if (dim) runs.push({ kind: "tile", dim, status: fitStatusOf(item), text: item });
              else {
                const last = runs[runs.length - 1];
                if (last && last.kind === "bullets") last.items.push(item);
                else runs.push({ kind: "bullets", items: [item] });
              }
            }
            return (
              <div key={i} className="space-y-2">
                {runs.map((run, j) =>
                  run.kind === "tile" ? (
                    <DimensionTile key={j} dim={run.dim} status={run.status} text={run.text} />
                  ) : (
                    <BulletList key={j} items={run.items} tone={sectionKey} />
                  ),
                )}
              </div>
            );
          }
          return <BulletList key={i} items={items} tone={sectionKey} />;
        }
        const text = b.text ?? "";
        if (sectionKey === "flags") return <FlagsContent key={i} text={text} />;
        if (sectionKey === "bottom") {
          return (
            <p key={i} className="rounded-xl bg-white px-3.5 py-3 text-[13.5px] leading-relaxed text-ink shadow-sm">
              <LabeledText text={text} />
            </p>
          );
        }
        // snapshot / strengths / docs — prose becomes one fact per line.
        return <EvidenceList key={i} items={splitSentences(text)} dot={DOT[sectionKey]} />;
      })}
    </div>
  );
}

// ── Section card ─────────────────────────────────────────────────────────────

const SECTION_META: Record<SectionKey, { title: string; icon: LucideIcon; unit: string }> = {
  snapshot: { title: "Candidate snapshot", icon: UserRound, unit: "point" },
  fit: { title: "Fit against the posting's standards", icon: ListChecks, unit: "dimension" },
  strengths: { title: "Strengths (evidence-backed)", icon: TrendingUp, unit: "strength" },
  flags: { title: "Discrepancies and red flags", icon: AlertTriangle, unit: "flag" },
  docs: { title: "Documents audit", icon: ScanSearch, unit: "note" },
  bottom: { title: "Bottom line", icon: BadgeCheck, unit: "point" },
};

// reui alert patterns (c-alert-5/6/7/8) per section — the tone-washed custom
// cards wear the official info / warning / success / destructive alerts now.
// A flags section that explicitly reports nothing renders as success instead.
const SECTION_VARIANT: Record<SectionKey, "info" | "warning" | "success" | "destructive"> = {
  snapshot: "info",
  fit: "warning",
  strengths: "success",
  flags: "destructive",
  docs: "warning",
  bottom: "info",
};

function SectionCardView({
  sectionKey,
  title,
  icon,
  unit,
  blocks,
}: {
  sectionKey: SectionKey;
  title: string;
  icon: LucideIcon;
  unit: string;
  blocks: Block[];
}) {
  // Point count: bullets are the substance of a section — count them when
  // present. Paragraph sections render as sentence-level evidence lists, so
  // count the rendered facts; flags count their mismatch banners (the
  // grounding contract's one-flag-per-mismatch shape).
  const bullets = blocks.reduce((n, b) => n + (b.kind === "ul" ? (b.items?.length ?? 0) : 0), 0);
  const paras = blocks.filter((b) => b.kind === "p").length;
  const facts = blocks.reduce(
    (n, b) => (b.kind === "p" ? n + Math.max(1, splitSentences(b.text ?? "").length) : n),
    0,
  );
  let count = bullets > 0 ? bullets : Math.max(facts, paras);
  if (sectionKey === "flags") {
    const flagCount = blocks.reduce((n, b) => {
      if (b.kind === "ul") return n + (b.items?.length ?? 0);
      const mismatches = (b.text?.match(/possible mismatch/gi) ?? []).length;
      return n + (mismatches > 0 ? mismatches : 1);
    }, 0);
    count = flagCount;
  }
  const calm = sectionKey === "flags" && isCalmFlags(blocks);
  const Icon = icon;
  return (
    <Alert
      variant={calm ? "success" : SECTION_VARIANT[sectionKey]}
      className="rounded-2xl px-4 py-4 shadow-sm sm:px-5"
    >
      <Icon className="mt-0.5" aria-hidden />
      {/* Title row owns the count pill and closes with a hairline rule — the
          review modal's card-header anatomy (title · meta · divider) instead
          of a pill floating mid-card. */}
      <AlertTitle className="line-clamp-none flex items-center justify-between gap-3 border-b border-divider/70 pb-2.5 text-sm font-semibold tracking-tight text-ink">
        <span className="min-w-0 truncate">{title}</span>
        <span className="dlg-pill num shrink-0 bg-white/80 px-2 py-0.5 text-[11px] font-medium text-stone ring-1 ring-inset ring-border dark:bg-white/10">
          {count} {unit}
          {count === 1 ? "" : "s"}
        </span>
      </AlertTitle>
      <AlertDescription className="pt-3 [&>*]:w-full">
        {calm ? <CalmNote text={blocks[0]?.text ?? ""} /> : <SectionBody sectionKey={sectionKey} blocks={blocks} />}
      </AlertDescription>
    </Alert>
  );
}

/** Run-meta / coverage pill — the verdict-recap tile anatomy (white capsule,
    icon, tabular label). Lives at module scope: components are never created
    during render. */
function MetaPill({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="dlg-pill num inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-stone shadow-sm">
      <Icon className="h-3 w-3 shrink-0 text-pebble" aria-hidden />
      {children}
    </span>
  );
}

// ── Component ────────────────────────────────────────────────────────────────

export function AiSummaryCard({
  applicationId,
  applicantName,
  className,
}: {
  applicationId: number;
  applicantName: string;
  /** Call-site chrome adjustments (e.g. the Screening rail adds the hairline
   *  border + whisper shadow its PANEL siblings wear). Review Workspace's
   *  cloud-surface rail keeps the borderless default. */
  className?: string;
}) {
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [payload, setPayload] = useState<AiSummaryPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const run = async (refresh: boolean) => {
    setStatus("loading");
    setError(null);
    setOpen(true);
    try {
      const res = await apiFetch<AiSummaryPayload>(`/api/evaluator/applications/${applicationId}/summary`, {
        method: "POST",
        body: refresh ? { refresh: true } : {},
      });
      setPayload(res);
      setStatus("ready");
      if (refresh) toast.success("AI Summary re-run");
    } catch (e) {
      const msg = errorMessage(e, "The AI analysis could not be generated.");
      setError(msg);
      setStatus("error");
    }
  };

  const parsed = useMemo(() => (payload ? parseSummary(payload.summary) : null), [payload]);

  const readable = payload ? payload.scope.documentsWithStructuredData + payload.scope.documentsReadFromDisk : 0;
  const seenLine = payload
    ? payload.scope.documentsTotal === 0
      ? "No documents on file — the analysis covers the dossier and standards report only."
      : `Documents the AI could read: ${readable} of ${payload.scope.documentsTotal}` +
        (payload.scope.documentsUnreadable > 0 ? ` · ${payload.scope.documentsUnreadable} unreadable` : "")
    : null;

  const generatedAtLabel = payload
    ? new Date(payload.generatedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : "";
  const wordCount = payload ? payload.summary.trim().split(/\s+/).filter(Boolean).length : 0;
  const isEmptyAnalysis = !!parsed && parsed.preamble.length === 0 && parsed.sections.length === 0;

  return (
    <>
      <div className={cn("dlg-card space-y-3 p-4", className)}>
        <div className="flex items-center gap-2.5">
          <IconChip icon={Sparkles} tone="plum" size={28} iconSize={13} />
          <h3 className="text-[15px] font-medium leading-6 text-ink">AI Summary</h3>
          {status === "ready" && (
            <span className="dlg-pill num ml-auto bg-white px-2 py-0.5 text-[10.5px] font-medium text-stone">ready</span>
          )}
        </div>
        <p className="text-xs leading-5 text-stone">
          A structured analysis of the applicant's credentials, standards fit and documents on file.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={ghostBtn + " flex-1"}
            disabled={status === "loading"}
            onClick={() => {
              // Already analyzed — open the stored analysis instantly; only a
              // fresh run (or a retry after an error) hits the endpoint again.
              if (status === "ready" && payload) {
                setOpen(true);
                return;
              }
              void run(false);
            }}
          >
            <Sparkles className="h-4 w-4 text-[var(--brand-600)]" aria-hidden />
            {status === "ready" ? "View AI Summary" : "Run AI Summary"}
          </button>
          {status === "ready" && (
            <button
              type="button"
              className={ghostBtn + " shrink-0 px-3"}
              title="Re-run the analysis from the current records"
              aria-label="Re-run AI Summary"
              onClick={() => void run(true)}
            >
              <RotateCcw className="h-4 w-4 text-stone" aria-hidden />
            </button>
          )}
        </div>
        {seenLine && <p className="text-xs leading-5 text-stone">{seenLine}</p>}
      </div>

      <Dialog open={open} onOpenChange={(v) => { if (!v && status !== "loading") setOpen(false); }}>
        <DialogContent
          className={cn(dialogScroll, "rounded-3xl border border-border bg-white", "sm:max-w-2xl lg:max-w-3xl xl:max-w-5xl 2xl:max-w-6xl")}
          ariaLabel="AI Summary analysis"
        >
          {/* Hero band — the review modal's header anatomy: neutral eyebrow,
              the applicant's monogram on a white ring beside the display
              title, and run-meta pills on the wash→cloud gradient. */}
          <DialogHeader
            className="gap-0 rounded-2xl px-4 py-4 text-left sm:px-5"
            style={{ background: "linear-gradient(135deg, var(--wash) 0%, var(--cloud) 60%, var(--cloud) 100%)" }}
          >
            <p className="text-[11px] font-medium uppercase tracking-wider text-inst-ink-2">
              Candidate analysis
            </p>
            <div className="mt-2.5 flex items-center gap-3">
              <span className="rounded-full bg-card p-1 shadow-sm">
                <MonogramAvatar name={applicantName} size={44} warm />
              </span>
              <div className="min-w-0 flex-1">
                <DialogTitle className="font-display min-w-0 text-[19px] leading-tight tracking-[0.01em] text-ink">
                  AI Summary — {applicantName}
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-[13px] leading-relaxed text-stone">
                  A structured review of the applicant's credentials against the posting's standards.
                </DialogDescription>
              </div>
            </div>
            {status === "ready" && payload && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <MetaPill icon={Clock3}>Generated {generatedAtLabel}</MetaPill>
                <MetaPill icon={Type}>{wordCount} words</MetaPill>
                {payload.stale && (
                  <span className="dlg-pill num inline-flex items-center gap-1.5 rounded-full bg-[var(--warn-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--warn)]">
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
                    Records changed since this run
                  </span>
                )}
              </div>
            )}
          </DialogHeader>

          {status === "loading" && (
            <div className="space-y-3" role="status" aria-label="Generating AI analysis">
              <p className="flex items-center gap-2 text-[13px] text-stone">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-[var(--brand-600)] border-t-transparent" aria-hidden />
                Reading the dossier, the standards report and the document extracts… this can take up to a minute.
              </p>
              <div className="space-y-2">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-11/12" />
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="mt-4 h-4 w-1/4" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          )}

          {status === "error" && (
            <div className="rounded-xl border border-[color-mix(in_srgb,var(--bad)_30%,transparent)] bg-[var(--bad-bg)] px-4 py-3">
              <p className="text-sm font-medium text-ink">The analysis could not be generated</p>
              <p className="mt-1 text-[13px] leading-relaxed text-stone">{error}</p>
              <button type="button" className={ghostBtn + " mt-3"} onClick={() => void run(false)}>
                <RotateCcw className="h-4 w-4 text-stone" aria-hidden />
                Try again
              </button>
            </div>
          )}

          {status === "ready" && payload && parsed && (
            <>
              {isEmptyAnalysis ? (
                <EmptyNote>
                  The analysis returned no readable content — try re-running it.
                </EmptyNote>
              ) : (
                <div className="grid grid-cols-1 items-start gap-3.5 lg:grid-cols-2">
                  {/* v6 landscape: sections flow two-up on lg+ (items-start
                      so cards keep their natural height instead of stretching). */}
                  {parsed.preamble.length > 0 && (
                    <SectionCardView
                      sectionKey="snapshot"
                      title="Analysis"
                      icon={Sparkles}
                      unit="note"
                      blocks={parsed.preamble}
                    />
                  )}
                  {parsed.sections.map((sec) => {
                    const meta = SECTION_META[sec.key];
                    return (
                      <SectionCardView
                        key={sec.key}
                        sectionKey={sec.key}
                        title={meta.title}
                        icon={meta.icon}
                        unit={meta.unit}
                        blocks={sec.blocks}
                      />
                    );
                  })}
                </div>
              )}

              {/* Coverage — the run's factual inputs as the review modal's
                  stat-ledger: a hairline grid of white cells with eyebrow
                  labels and tabular numerals (the hero tiles' anatomy). */}
              <div className="dlg-card p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-pebble">
                  <ScanSearch className="h-3 w-3" aria-hidden />
                  Analysis inputs
                </p>
                <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-divider lg:grid-cols-4">
                  {[
                    { label: "Documents on file", value: String(payload.scope.documentsTotal) },
                    { label: "Structured extraction", value: String(payload.scope.documentsWithStructuredData) },
                    { label: "Read from file text", value: String(payload.scope.documentsReadFromDisk) },
                    { label: "Extracted text", value: `${payload.scope.textChars.toLocaleString()} chars` },
                  ].map((c) => (
                    <div key={c.label} className="bg-white px-3.5 py-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-pebble">{c.label}</p>
                      <p className="num mt-1 truncate text-lg font-semibold leading-6 text-ink">{c.value}</p>
                    </div>
                  ))}
                </div>
                {payload.scope.documentsUnreadable > 0 && (
                  <p className="mt-2.5 flex items-center gap-1.5 text-xs leading-5 text-[var(--warn)]">
                    <FileX2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {payload.scope.documentsUnreadable} document{payload.scope.documentsUnreadable === 1 ? "" : "s"} unreadable — skipped during extraction.
                  </p>
                )}
                {payload.scope.notes.map((n, i) => (
                  <p key={i} className="mt-2.5 text-xs leading-5 text-[var(--warn)]">{n}</p>
                ))}
              </div>
            </>
          )}

          <DialogFooter>
            {status === "ready" && (
              <button type="button" className={ghostBtn} onClick={() => void run(true)}>
                <RotateCcw className="h-4 w-4 text-stone" aria-hidden />
                Re-run
              </button>
            )}
            <button
              type="button"
              className={ghostBtn}
              onClick={() => {
                if (status !== "loading") setOpen(false);
              }}
            >
              Close
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
