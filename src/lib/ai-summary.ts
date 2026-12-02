// ============================================================================
// RMIS — Evaluator AI Summary engine (2026-11-21, user direction: bring back
// the retired Task-25 summary as an evaluator-triggered button on the review
// workspace — "let the AI do its job analyzing all the applicant details,
// infos, documents… including the wrong thing that he upload").
// SERVER-SIDE ONLY (z-ai-web-dev-sdk + document bytes on disk).
//
// HONESTY CONTRACT — this is a government system where truth is mandatory:
//   · The model reads ONLY machine-readable evidence we hand it: the frozen
//     snapshot dossier (§8.8), the live standards-engine report (§8.2), and
//     per-document extracts (stored structured extraction when the PDS intake
//     pipeline already ran, otherwise on-demand text extraction from the
//     bytes actually on disk). Every claim must carry a source tag; missing
//     data is "Not on file"; no verdicts — the standards engine + the human
//     evaluator decide (the summary is a READING AID, advisory only).
//   · Storage reality (Task 73 incident): many Document rows exist whose
//     bytes no longer resolve on disk. Those documents are reported as
//     UNREADABLE — never described from imagination. `scope` exposes the
//     coverage counts so the UI can state exactly what the AI saw.
//   · No PII leaves the dossier boundary; no writes anywhere; the result is
//     cached in-process keyed by a dossier+documents fingerprint so re-opening
//     the modal never re-bills the analysis.
// ============================================================================

import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import { resolveStoredFile } from "@/lib/upload-root";
import { extractDocxText, extractExcelText, extractPdfText } from "@/lib/pds-extract";
import type { ReviewDossier, ReviewSnapshotRow } from "@/lib/review-dossier-types";
import type { RequirementsReport } from "@/lib/requirements";
import type { ExtractionResult, ExtractionSection } from "@/lib/pds-extract";

// ── Wire shapes ─────────────────────────────────────────────────────────────

/** What the analysis actually saw — the UI states this verbatim so the
    evaluator never over-trusts a summary built on partial evidence. */
export type AiSummaryScope = {
  documentsTotal: number;
  documentsWithStructuredData: number;
  documentsReadFromDisk: number;
  documentsUnreadable: number;
  textChars: number;
  notes: string[];
};

export type AiSummaryPayload = {
  summary: string;
  generatedAt: string;
  cached: boolean;
  scope: AiSummaryScope;
  /** Provider model that produced this analysis (null = the built-in service). */
  model?: string | null;
  /** True when the stored analysis predates a change to the dossier or its
   *  documents — the UI surfaces a re-run hint instead of re-billing silently. */
  stale?: boolean;
};

/** The document fields the digest builder needs (a superset of the dossier's
    ReviewDocumentRow — the route passes full Document rows). */
export type SummaryDocRow = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  filePath: string;
  category: string;
  status: string;
  extractedJson: string | null;
  qualityScore: number | null;
  createdAt: Date;
};

// ── Digest helpers ──────────────────────────────────────────────────────────

function str(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v).trim();
}

/** Confidence-wrapped cell → readable value (none-confidence cells drop). */
function cv(section: Record<string, unknown> | undefined, key: string): string {
  if (!section) return "";
  const cell = section[key] as { value?: unknown; confidence?: string } | undefined;
  if (!cell || cell.confidence === "none") return "";
  return str(cell.value);
}

/** A frozen snapshot row's plain-text line for the digest (best-effort —
    snapshots are schemaless; missing fields collapse to empty). */
function snapshotLine(row: ReviewSnapshotRow, fields: string[]): string {
  const parts = fields
    .map((f) => str(row[f]))
    .filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "—";
}

const EDU_FIELDS = ["educationLevel", "degree", "course", "schoolName", "yearFrom", "yearTo", "yearGraduated", "awards"];
const EXP_FIELDS = ["positionTitle", "employerName", "dateFrom", "dateTo", "isPresentWork", "statusOfEmployment", "yearDecimal"];
const TRN_FIELDS = ["title", "typeOfTraining", "numberHours", "hourDecimal", "dateFrom", "dateTo"];
const ELG_FIELDS = ["title", "eligibilityTitle", "rating", "examDate", "licenseNumber"];
const AWR_FIELDS = ["details", "recognitionType", "scope", "provider", "dateGranted"];

/** Structured PDS extraction → compact digest (the intake pipeline's
    quality-graded data; far more trustworthy than re-OCR-ing the file). */
function digestExtractedJson(json: string | null): { digest: string; quality: number | null } | null {
  if (!json) return null;
  let parsed: ExtractionResult | null = null;
  try {
    parsed = JSON.parse(json) as ExtractionResult;
  } catch {
    return null;
  }
  if (!parsed) return null;
  const lines: string[] = [];
  const pi = parsed.personalInfo as Record<string, unknown> | undefined;
  const nameLine = [cv(pi, "name"), cv(pi, "firstName") && `${cv(pi, "firstName")} ${cv(pi, "lastName")}`]
    .filter(Boolean)
    .join("");
  const piBits = [nameLine && `Name: ${nameLine}`, cv(pi, "birthDate") && `Born: ${cv(pi, "birthDate")}`, cv(pi, "emailAddress") && `Email: ${cv(pi, "emailAddress")}`, cv(pi, "mobileNumber") && `Mobile: ${cv(pi, "mobileNumber")}`].filter(Boolean);
  if (piBits.length) lines.push(...piBits);
  const section = (title: string, rows: ExtractionSection[] | undefined, fields: string[], cap = 12) => {
    if (!rows?.length) return;
    lines.push(`${title} (${rows.length}):`);
    for (const r of rows.slice(0, cap)) {
      const bits = fields.map((f) => cv(r, f)).filter(Boolean);
      if (bits.length) lines.push(`  - ${bits.join(" · ")}`);
    }
    if (rows.length > cap) lines.push(`  - … ${rows.length - cap} more entries not shown`);
  };
  section("Education", parsed.educations, ["educationLevel", "degree", "course", "schoolName", "yearFrom", "yearTo", "yearGraduated"]);
  section("Work experience", parsed.workExperiences, ["positionTitle", "employerName", "dateFrom", "dateTo", "statusOfEmployment"]);
  section("Training", parsed.trainings, ["title", "typeOfTraining", "numberHours", "dateFrom", "dateTo"]);
  section("Eligibility", parsed.eligibilities, ["title", "rating", "examDate", "licenseNumber"]);
  section("Awards", parsed.awards, ["details", "recognitionType", "dateGranted"]);
  if (parsed.warnings?.length) lines.push(`Parser warnings: ${parsed.warnings.slice(0, 6).join("; ")}`);
  return { digest: lines.join("\n").slice(0, 6000), quality: parsed.quality?.score ?? null };
}

// ── Document digest ─────────────────────────────────────────────────────────

const MAX_TEXT_DOCS = 10;
const MAX_DOC_CHARS = 10_000;
const MAX_TOTAL_CHARS = 55_000;

type DocDigest = { line: string; textChars: number };

/** Resolve ONE document to evidence: structured extraction > on-disk text >
    honest unreadable marker. Disk reads are capped; the budget stops the
    fan-out so a 48-document applicant cannot balloon the prompt. */
async function digestDocument(doc: SummaryDocRow, budgetLeft: number): Promise<DocDigest> {
  const sizeKb = Math.max(1, Math.round(doc.size / 1024));
  const head = `[doc ${doc.originalName} · ${doc.category} · ${sizeKb} KB]`;

  // 1) Structured extraction already persisted by the intake pipeline.
  const structured = digestExtractedJson(doc.extractedJson);
  if (structured) {
    const q = structured.quality !== null ? ` · quality ${structured.quality}/100` : "";
    return { line: `${head} STRUCTURED EXTRACTION (intake pipeline${q}):\n${structured.digest}`, textChars: 0 };
  }

  // 2) On-disk text extraction, budget-guarded.
  if (budgetLeft <= 0) {
    return { line: `${head} NOT READ — document text budget exhausted (metadata only).`, textChars: 0 };
  }
  const abs = resolveStoredFile(doc.filePath);
  if (!abs) {
    return { line: `${head} NOT READ — file bytes are missing from server storage (row exists, file gone).`, textChars: 0 };
  }
  const cap = Math.min(MAX_DOC_CHARS, budgetLeft);
  try {
    const mime = doc.mimeType.toLowerCase();
    let text = "";
    if (mime.includes("pdf")) {
      text = await extractPdfText(abs);
    } else if (mime.includes("word") || /\.docx?$/i.test(doc.originalName)) {
      text = await extractDocxText(abs);
    } else if (mime.includes("sheet") || mime.includes("excel") || /\.xlsx?$/i.test(doc.originalName)) {
      text = extractExcelText(abs);
    } else if (mime.startsWith("image/")) {
      return { line: `${head} IMAGE FILE — content not machine-readable in this pass (metadata only).`, textChars: 0 };
    }
    text = text.trim().slice(0, cap);
    if (text.length > 40) {
      return { line: `${head} TEXT EXTRACTED FROM FILE ON SERVER (${text.length} chars):\n${text}`, textChars: text.length };
    }
    return { line: `${head} FILE PRESENT ON SERVER but no readable text could be extracted (likely a scan or blank form) — content NOT read.`, textChars: 0 };
  } catch {
    return { line: `${head} NOT READ — file extraction failed on the server.`, textChars: 0 };
  }
}

// ── Prompt assembly ─────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are the RMIS Recruitment Intelligence Assistant for MIRDC (Metals Industry Research and Development Center), a Philippine government agency under DOST. You produce a factual pre-screening analysis of ONE job applicant for ONE posting, for the human evaluator.

GROUNDING CONTRACT (non-negotiable — this is a government system where truth is mandatory):
1. Use ONLY the data provided below. NEVER invent, assume, extrapolate, or embellish.
2. End EVERY factual claim with a source tag in square brackets: [snapshot: section], [standards engine], [doc: file name], [posting], [history]. Claims about how the system itself judged things cite [standards engine]; your own cross-checks are phrased "possible mismatch — needs human verification" and cite both sources you compared.
3. If something is not in the data, write "Not on file." Do not fill gaps or guess.
4. You read MACHINE-EXTRACTED text. Parsing/OCR can be imperfect: for anything ambiguous or garbled say "the extract appears to say" instead of asserting.
5. Clearly separate FACT (source-tagged) from OBSERVATION (your comparison, explicitly provisional).
6. NEVER declare the applicant qualified or unqualified, and never recommend hiring or rejecting. The standards engine's output and the human evaluator decide; you are a reading aid.
7. A document marked "NOT READ" / "bytes missing" was NOT seen — never describe or guess its content.
8. Keep under 800 words. Neutral, precise, professional. No praise inflation, no filler, no repetition of the same fact across sections.

OUTPUT FORMAT — Markdown, EXACTLY these H2 sections, in this order:
## Candidate snapshot
## Fit against the posting's standards
## Strengths (evidence-backed)
## Discrepancies and red flags
## Documents audit
## Bottom line`;

function requirementsDigest(report: RequirementsReport): string {
  const lines = [
    `Verdict: ${report.verdict} · ${report.metCount} of ${report.requiredCount} standards met (the engine's own computation — cite as [standards engine]).`,
  ];
  for (const c of report.checks) {
    const bits = [
      `dimension=${c.dimension}`,
      `status=${c.status}`,
      c.standard ? `standard="${c.standard}"` : "",
      c.applicantSummary ? `on file: ${c.applicantSummary}` : "",
      c.shortfall ? `shortfall: ${c.shortfall}` : "",
    ].filter(Boolean);
    lines.push(`- ${bits.join(" | ")}`);
  }
  return lines.join("\n");
}

function dossierDigest(dossier: ReviewDossier): string {
  const s = dossier.snapshots;
  const p = s.profile ?? {};
  const name = [dossier.applicant.firstName, dossier.applicant.lastName].filter(Boolean).join(" ") || "Applicant";
  const position = dossier.job.position?.positionTitle || dossier.job.title;
  const lines: string[] = [];
  lines.push(`Applicant: ${name} · email: ${dossier.applicant.emailAddress || "Not on file"} · applied ${dossier.dateApplied} · current status ${dossier.status}`);
  lines.push(`Posting: ${position}${dossier.job.position?.division ? ` · division ${dossier.job.position.division}` : ""} [posting]`);
  const profileBits = [
    str(p.gender) && `gender ${str(p.gender)}`,
    snapshotDisplayDate(p.birthDate) && `born ${snapshotDisplayDate(p.birthDate)}`,
    str(p.civilStatus) && `civil status ${str(p.civilStatus)}`,
    str(p.presentAddress) && `address ${str(p.presentAddress)}`,
    str(p.educationalAttainment) && `attainment ${str(p.educationalAttainment)}`,
  ].filter(Boolean);
  if (profileBits.length) lines.push(`Profile: ${profileBits.join(" · ")} [snapshot: profile]`);
  if (s.educations.length) {
    lines.push(`Education (${s.educations.length}):`);
    for (const r of s.educations) lines.push(`  - ${snapshotLine(r, EDU_FIELDS)} [snapshot: education]`);
  } else lines.push("Education: none on file [snapshot: education]");
  if (s.experiences.length) {
    lines.push(`Work experience (${s.experiences.length}):`);
    for (const r of s.experiences) lines.push(`  - ${snapshotLine(r, EXP_FIELDS)} [snapshot: work experience]`);
  } else lines.push("Work experience: none on file [snapshot: work experience]");
  if (s.trainings.length) {
    lines.push(`Training (${s.trainings.length}) — first 15:`);
    for (const r of s.trainings.slice(0, 15)) lines.push(`  - ${snapshotLine(r, TRN_FIELDS)} [snapshot: training]`);
    if (s.trainings.length > 15) lines.push(`  - … ${s.trainings.length - 15} more entries on file`);
  } else lines.push("Training: none on file [snapshot: training]");
  if (s.eligibilities.length) {
    lines.push(`Civil-service eligibility (${s.eligibilities.length}):`);
    for (const r of s.eligibilities) lines.push(`  - ${snapshotLine(r, ELG_FIELDS)} [snapshot: eligibility]`);
  } else lines.push("Civil-service eligibility: none on file [snapshot: eligibility]");
  if (s.awards.length) {
    lines.push(`Awards (${s.awards.length}) — first 8:`);
    for (const r of s.awards.slice(0, 8)) lines.push(`  - ${snapshotLine(r, AWR_FIELDS)} [snapshot: awards]`);
  }
  if (dossier.priorRejections && dossier.priorRejections.count > 0) {
    const pr = dossier.priorRejections;
    lines.push(`Prior applications for THIS posting: ${pr.count} earlier rejected/declined attempt(s)${pr.lastDate ? `, last ${pr.lastDate}` : ""}${pr.lastReason ? `, recorded reason "${pr.lastReason}"` : ""} [history]`);
  }
  if (dossier.reason) lines.push(`Decision reason on record: "${dossier.reason}" [history]`);
  return lines.join("\n");
}

function snapshotDisplayDate(v: unknown): string {
  const s = str(v);
  if (!s) return "";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toISOString().slice(0, 10);
}

// ── AI provider (admin-configurable, 2026-11-23) ─────────────────────────

/** The admin-configured provider row (Settings → AI Provider). mode
 *  "built-in" keeps the platform's managed service; "custom" drives ANY
 *  OpenAI-compatible endpoint — an expired key or a provider switch is a
 *  Settings edit, never a code change. Missing row/columns fail soft to the
 *  built-in service so the summary never breaks because of a bad save. */
export type AiProviderSettings = {
  mode: "built-in" | "custom";
  baseUrl: string | null;
  apiKeySet: boolean;
  model: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

export async function getAiProviderSettings(): Promise<AiProviderSettings> {
  try {
    const row = await db.aiProviderConfig.findUnique({ where: { id: 1 } });
    if (!row) return { mode: "built-in", baseUrl: null, apiKeySet: false, model: null, updatedAt: null, updatedBy: null };
    return {
      mode: row.mode === "custom" ? "custom" : "built-in",
      baseUrl: row.baseUrl,
      apiKeySet: !!row.apiKey,
      model: row.model,
      updatedAt: row.updatedAt,
      updatedBy: row.updatedBy,
    };
  } catch {
    return { mode: "built-in", baseUrl: null, apiKeySet: false, model: null, updatedAt: null, updatedBy: null };
  }
}

/** One chat completion against ANY OpenAI-compatible endpoint
 *  (POST {baseUrl}/chat/completions, Bearer key, choices[0].message.content). */
async function openAiCompatibleChat(opts: {
  baseUrl: string;
  apiKey: string;
  model: string;
  system: string;
  user: string;
  timeoutMs: number;
}): Promise<string> {
  const url = `${opts.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify({
        model: opts.model,
        messages: [
          { role: "system", content: opts.system },
          { role: "user", content: opts.user },
        ],
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
  } catch (e) {
    const msg = e instanceof Error && e.name === "TimeoutError" ? "the endpoint did not respond in time" : e instanceof Error ? e.message : "network error";
    throw new ApiError(`The configured AI endpoint could not be reached (${msg}).`, 502);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    const snippet = detail.replace(/\s+/g, " ").slice(0, 220);
    throw new ApiError(`The configured AI endpoint rejected the request (HTTP ${res.status}${snippet ? `: ${snippet}` : ""}).`, 502);
  }
  const data = (await res.json().catch(() => null)) as { choices?: Array<{ message?: { content?: string } }> } | null;
  const text = data?.choices?.[0]?.message?.content?.trim() ?? "";
  if (!text) throw new ApiError("The configured AI endpoint returned an empty response. Please try again.", 502);
  return text;
}

/** Settings → AI Provider connection test: a minimal completion against the
 *  given credentials (blank fields fall back to the stored configuration).
 *  Short 25 s guard so the Settings button never hangs. */
export async function testAiProvider(input: {
  baseUrl?: string | null;
  apiKey?: string | null;
  model?: string | null;
}): Promise<{ model: string; latencyMs: number; reply: string }> {
  const stored = await getAiProviderSettings();
  const baseUrl = input.baseUrl?.trim() || stored.baseUrl || "";
  const model = input.model?.trim() || stored.model || "";
  let apiKey = input.apiKey?.trim() || "";
  if (!apiKey && stored.apiKeySet) {
    // Blank key on the form means "test with the key already on file".
    const row = await db.aiProviderConfig.findUnique({ where: { id: 1 } });
    apiKey = row?.apiKey ?? "";
  }
  if (!baseUrl || !model || !apiKey) {
    throw new ApiError("Base URL, API key and a model are all required to test the connection.", 400);
  }
  const started = Date.now();
  const reply = await openAiCompatibleChat({
    baseUrl,
    apiKey,
    model,
    system: "You are a connection test. Reply with exactly: OK",
    user: "Reply with exactly: OK",
    timeoutMs: 25_000,
  });
  return { model, latencyMs: Date.now() - started, reply: reply.slice(0, 120) };
}

// ── Cache ───────────────────────────────────────────────────────────────────

/** In-process cache keyed by the dossier+documents fingerprint (status,
    application updatedAt, per-document status/size/extraction time). Reopening
    the modal re-serves the analysis without re-billing; any change to the
    dossier or its documents invalidates the entry. */
const CACHE = new Map<string, AiSummaryPayload>();
const CACHE_MAX = 40;

// ── Engine ──────────────────────────────────────────────────────────────────

export async function buildAiSummary({
  dossier,
  docs,
  fingerprint,
  refresh = false,
}: {
  dossier: ReviewDossier;
  docs: SummaryDocRow[];
  fingerprint: string;
  refresh?: boolean;
}): Promise<AiSummaryPayload> {
  if (!refresh) {
    const hit = CACHE.get(fingerprint);
    if (hit) return { ...hit, cached: true };
  }

  // Order: structured extractions first (already machine-readable), then the
  // rest newest-first; text extraction stops at the budget.
  const order = [...docs].sort((a, b) => {
    const aS = a.extractedJson ? 0 : 1;
    const bS = b.extractedJson ? 0 : 1;
    if (aS !== bS) return aS - bS;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  const scope: AiSummaryScope = {
    documentsTotal: docs.length,
    documentsWithStructuredData: 0,
    documentsReadFromDisk: 0,
    documentsUnreadable: 0,
    textChars: 0,
    notes: [],
  };

  let budget = MAX_TOTAL_CHARS;
  const docLines: string[] = [];
  for (const doc of order) {
    const d = await digestDocument(doc, budget);
    budget -= d.textChars;
    scope.textChars += d.textChars;
    if (doc.extractedJson) scope.documentsWithStructuredData += 1;
    else if (d.textChars > 0) scope.documentsReadFromDisk += 1;
    else scope.documentsUnreadable += 1;
    docLines.push(d.line);
    if (scope.textChars >= MAX_TOTAL_CHARS) {
      const rest = docs.length - (docLines.length);
      if (rest > 0) docLines.push(`(document text budget exhausted — ${rest} further documents passed as metadata only)`);
      break;
    }
  }
  if (scope.documentsUnreadable > 0) {
    scope.notes.push(
      `${scope.documentsUnreadable} of ${docs.length} document(s) could not be read — no readable text was available for them on the server.`
    );
  }

  const position = dossier.job.position?.positionTitle || dossier.job.title;
  const userContent = [
    "=== THE TASK ===",
    `Analyze ONE applicant against ONE posting (${position}). Follow the grounding contract and the output format exactly.`,
    "",
    "=== STANDARDS ENGINE RESULTS (MQR — cite as [standards engine]) ===",
    requirementsDigest(dossier.requirements),
    "",
    "=== APPLICANT DOSSIER (frozen snapshot at application time — cite as [snapshot: …]) ===",
    dossierDigest(dossier),
    "",
    `=== DOCUMENTS (${docs.length}) — the only file evidence you have ===`,
    docs.length === 0 ? "No documents on file for this applicant." : docLines.join("\n\n"),
    "",
    "=== CROSS-CHECK INSTRUCTIONS ===",
    "Compare the snapshot claims against the document extracts and the standards engine: employment date overlaps or contradictions; education/eligibility claims without document backing; documents whose extracted text does NOT match what their file name or category claims (possible wrong upload); required standard dimensions with nothing on file; prior rejection history for this posting. Report each as an OBSERVATION with both source tags, phrased provisionally.",
  ].join("\n");

  // The call is race-guarded so a hung provider can never wedge the modal
  // open. Admin-configured OpenAI-compatible endpoint first; the built-in
  // service is the fallback when no custom provider is active.
  const provider = await getAiProviderSettings();
  let text = "";
  let usedModel: string | null = null;
  try {
    if (provider.mode === "custom" && provider.baseUrl && provider.model && provider.apiKeySet) {
      const row = await db.aiProviderConfig.findUnique({ where: { id: 1 } });
      text = await Promise.race([
        openAiCompatibleChat({
          baseUrl: provider.baseUrl,
          apiKey: row?.apiKey ?? "",
          model: provider.model,
          system: SYSTEM_PROMPT,
          user: userContent,
          timeoutMs: 180_000,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("The AI service took too long to respond (180 s guard).")), 180_000)
        ),
      ]);
      usedModel = provider.model;
    } else {
      const { default: ZAI } = await import("z-ai-web-dev-sdk");
      const zai = await ZAI.create();
      const completion = (await Promise.race([
        zai.chat.completions.create({
          messages: [
            { role: "assistant", content: SYSTEM_PROMPT },
            { role: "user", content: userContent },
          ],
          thinking: { type: "disabled" },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("The AI service took too long to respond (180 s guard).")), 180_000)
        ),
      ])) as { choices?: Array<{ message?: { content?: string } }> };
      text = completion.choices?.[0]?.message?.content?.trim() ?? "";
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const msg = e instanceof Error ? e.message : "unknown error";
    throw new ApiError(`The AI analysis could not be generated (${msg}). You can try again — nothing was changed by this attempt.`, 502);
  }
  if (!text) {
    throw new ApiError("The AI service returned an empty analysis. Please try again.", 502);
  }

  // The model is told to emit raw Markdown; strip stray code fences if any.
  const summary = text.replace(/^```(?:markdown)?\s*\n?/, "").replace(/\n?```\s*$/, "").trim();

  const payload: AiSummaryPayload = {
    summary,
    generatedAt: new Date().toISOString(),
    cached: false,
    scope,
    model: usedModel,
    stale: false,
  };
  CACHE.set(fingerprint, payload);
  if (CACHE.size > CACHE_MAX) {
    const first = CACHE.keys().next().value;
    if (first) CACHE.delete(first);
  }
  return payload;
}
