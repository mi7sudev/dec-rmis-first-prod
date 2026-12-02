"use client";

// ============================================================================
// RMIS — Security Enforcement Notice (2026-11-26, user directive).
//
// The blocked-source presentation. When the server's Phase 4 blocklist gate
// refuses a browser (lib/ip-blocklist → handleApi — "Access denied for this
// source."), the affected surfaces stop showing the bare refusal copy and
// render THIS notice instead:
//
//   · the sign-in door's LEFT brand panel (BlockedAuthPanel swaps in for
//     AuthBrandPanel — the visitor keeps the login form on the right, but the
//     bg-image column becomes the warning);
//   · the public frontpage / Job Opportunities board (BlockedSourceNotice
//     replaces the small destructive alert);
//   · the posting detail page (same swap in jobs/job-posting-detail.tsx).
//
// The look is the user-supplied screenshot verbatim: a near-black card on a
// black backdrop — red shield + "SECURITY ENFORCEMENT NOTICE" masthead, the
// red "UNAUTHORIZED ACCESS BLOCKED" display title, the advisory paragraphs,
// the BE ADVISED bullet ledger (with the RA 10175 citation emphasized), the
// "not an authorized testing environment" paragraph, and the ACCESS DENIED
// footer over a hairline rule.
//
// EVERY line resolves through the vendored @beui/text-scramble (components/
// motion/text-scramble.tsx — the same primitive the maintenance takeover
// scrambles its heading with, user directive 2026-11-26: "display it … with
// these text effect like it was typing very fast"): the lines start on a
// ~130 ms cascade and each scrambles its glyphs into place in ≤ 760 ms, so
// the whole notice materializes like a security terminal typing out. Layout
// stays stable while scrambling — each line reserves its exact final space
// with an invisible spacer and the scramble overlays it (whitespace-pre-wrap
// via tailwind-merge overrides the vendored whitespace-pre), then the
// spacer's rich markup (bold RA 10175 citation, bold lead) takes over the
// moment the scramble settles. Reduced motion skips both the cascade and the
// glyph noise entirely.
// ============================================================================

import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { ShieldAlert } from "lucide-react";
import { TextScramble } from "@/components/motion/text-scramble";
import { cn } from "@/lib/utils";

// ── The cascade ─────────────────────────────────────────────────────────────

/** Reveals one line every `stepMs` — the "typing very fast" cascade. The
 *  returned array indexes line-ready flags for the card below. Reduced
 *  motion reveals everything at once (and TextScramble itself then renders
 *  final text without glyph noise). */
function useScrambleCascade(steps: number, stepMs = 130): boolean[] {
  const reduce = useReducedMotion() ?? false;
  const [revealed, setRevealed] = useState(0);

  useEffect(() => {
    if (reduce) {
      setRevealed(steps);
      return;
    }
    if (revealed >= steps) return;
    const t = window.setTimeout(
      () => setRevealed((c) => Math.min(c + 1, steps)),
      stepMs
    );
    return () => window.clearTimeout(t);
  }, [revealed, steps, stepMs, reduce]);

  return Array.from({ length: steps }, (_, i) => i < revealed);
}

// ── The scrambled line primitive ────────────────────────────────────────────

/** One notice line. The invisible spacer carries the FINAL markup (exact
 *  space, bold spans and all); the @beui/text-scramble overlays it until the
 *  vendored component's own duration law (min(760, max(420, len·32)) ms)
 *  resolves the glyphs, then the spacer's rich text takes over seamlessly.
 *  `text` and `rich` MUST render the identical visible characters — the
 *  spacer is the layout truth, the overlay is the animation. */
function ScrambledLine({
  text,
  rich,
  ready,
  as = "p",
  className,
}: {
  text: string;
  rich?: React.ReactNode;
  ready: boolean;
  as?: "p" | "li" | "span";
  className?: string;
}) {
  const reduce = useReducedMotion() ?? false;
  const [settled, setSettled] = useState(false);

  // Settle just AFTER the vendored scramble's own duration so the swap to
  // the rich markup lands on fully-resolved text.
  useEffect(() => {
    if (!ready) return;
    if (reduce) {
      setSettled(true);
      return;
    }
    const duration = Math.min(760, Math.max(420, text.length * 32)) + 140;
    const t = window.setTimeout(() => setSettled(true), duration);
    return () => window.clearTimeout(t);
  }, [ready, reduce, text]);

  const Tag = as;
  return (
    <Tag className={cn("relative", className)}>
      <span aria-hidden={!settled || undefined} className={settled ? undefined : "invisible"}>
        {rich ?? text}
      </span>
      {!settled && (
        <span aria-hidden="true" className="absolute inset-0">
          <TextScramble className="whitespace-pre-wrap" text={ready ? text : ""} />
        </span>
      )}
    </Tag>
  );
}

// ── The notice card (the screenshot, line for line) ─────────────────────────

const NOTICE_STEPS = 11;

export function SecurityNoticeCard({ className }: { className?: string }) {
  const ready = useScrambleCascade(NOTICE_STEPS);

  return (
    <section
      aria-label="Security enforcement notice — unauthorized access blocked"
      className={cn(
        "rounded-xl border border-white/10 bg-[#0a0a0b] p-5 shadow-[0_24px_72px_-28px_rgba(0,0,0,0.95)] sm:p-7",
        className
      )}
    >
      {/* Masthead — red shield + the small-caps enforcement label */}
      <div className="flex items-center gap-2.5">
        <ShieldAlert
          className="h-[18px] w-[18px] shrink-0 text-red-400"
          aria-hidden="true"
        />
        <ScrambledLine
          text="SECURITY ENFORCEMENT NOTICE"
          ready={ready[0]}
          className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-zinc-100"
        />
      </div>

      {/* Display title — the red verdict */}
      <ScrambledLine
        text="UNAUTHORIZED ACCESS BLOCKED"
        ready={ready[1]}
        className="mt-5 text-[23px] font-bold leading-tight tracking-[0.01em] text-red-500 sm:text-[26px]"
      />

      {/* Verdict paragraph */}
      <ScrambledLine
        text="Your connection has been restricted due to detected activity that violates this system's security policy."
        ready={ready[2]}
        className="mt-4 text-[14px] font-semibold leading-relaxed text-zinc-100"
      />

      {/* Advisory body */}
      <ScrambledLine
        text="This system is protected by security monitoring and access-control measures. Attempts to access, interfere with, disrupt, or compromise systems, accounts, or data without authorization are strictly prohibited."
        ready={ready[3]}
        className="mt-3 text-[13.5px] leading-relaxed text-zinc-300"
      />

      <ScrambledLine
        text="BE ADVISED:"
        ready={ready[4]}
        className="mt-5 text-[13px] font-bold tracking-[0.02em] text-zinc-100"
      />

      <ul className="mt-3 list-disc space-y-2.5 pl-5 marker:text-zinc-500">
        <ScrambledLine
          as="li"
          text="Your connection and relevant security events may have been recorded and preserved for investigation."
          ready={ready[5]}
          className="text-[13.5px] leading-relaxed text-zinc-300"
        />
        <ScrambledLine
          as="li"
          text="Repeated or malicious activity may result in further access restrictions and referral to the appropriate authorities."
          ready={ready[6]}
          className="text-[13.5px] leading-relaxed text-zinc-300"
        />
        <ScrambledLine
          as="li"
          text="Unauthorized access and other forms of cybercrime may be punishable under applicable laws, including the Philippine Cybercrime Prevention Act of 2012 (Republic Act No. 10175)."
          rich={
            <>
              Unauthorized access and other forms of cybercrime may be
              punishable under applicable laws, including the Philippine{" "}
              <strong className="font-semibold text-zinc-100">
                Cybercrime Prevention Act of 2012 (Republic Act No. 10175)
              </strong>
              .
            </>
          }
          ready={ready[7]}
          className="text-[13.5px] leading-relaxed text-zinc-300"
        />
      </ul>

      {/* Not-a-test-environment warning — bold lead, plain continuation */}
      <ScrambledLine
        text="This system is not an authorized testing environment. Any further attempt to bypass security controls or interfere with its operations may result in additional action in accordance with applicable law."
        rich={
          <>
            <strong className="font-semibold text-zinc-100">
              This system is not an authorized testing environment.
            </strong>{" "}
            Any further attempt to bypass security controls or interfere with
            its operations may result in additional action in accordance with
            applicable law.
          </>
        }
        ready={ready[8]}
        className="mt-4 text-[13.5px] leading-relaxed text-zinc-300"
      />

      {/* Footer — the incident record line over a hairline rule */}
      <div className="mt-6 border-t border-white/10 pt-4">
        <ScrambledLine
          text="ACCESS DENIED · SECURITY INCIDENT RECORDED"
          ready={ready[9]}
          className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-zinc-200"
        />
        <ScrambledLine
          text="If you believe this restriction was applied in error, contact the system administrator through the official support channel."
          ready={ready[10]}
          className="mt-2 text-[12px] leading-relaxed text-zinc-400"
        />
      </div>
    </section>
  );
}

// ── Surface variants ────────────────────────────────────────────────────────

/** The sign-in door's LEFT panel (lg+) — swaps in for AuthBrandPanel when
 *  the visitor's source is blocked. Same layout contract as the brand panel
 *  (hidden below lg, the same 42%/46% split and padding rhythm), but the
 *  building photograph gives way to the black backdrop with the notice
 *  card — the screenshot's exact composition. The login form column on the
 *  right is untouched. */
export function BlockedAuthPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-[#050505] lg:flex lg:w-[42%] xl:w-[46%]">
      <div className="relative z-10 flex w-full max-w-[560px] flex-col justify-center px-12 py-10 xl:pl-16 xl:pr-14">
        <SecurityNoticeCard />
      </div>
    </aside>
  );
}

/** The frontpage / board variant — the black full-width band that replaces
 *  the small destructive alert (or the posting page's ErrorCard) when the
 *  source is blocked. `className` carries the mount-specific spacing and
 *  visibility (the sign-in door's mobile notice hides itself at lg). */
export function BlockedSourceNotice({ className }: { className?: string }) {
  return (
    <section
      role="alert"
      aria-label="Access denied — security enforcement notice"
      className={cn(
        "overflow-hidden rounded-2xl bg-[#050505] p-4 sm:p-6 lg:p-8",
        className
      )}
    >
      <div className="mx-auto w-full max-w-3xl">
        <SecurityNoticeCard />
      </div>
    </section>
  );
}
