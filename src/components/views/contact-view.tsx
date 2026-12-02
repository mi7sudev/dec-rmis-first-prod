"use client";

// ============================================================================
// RMIS — Public contact view (QA 2026-02, ADMIN/EVALUATOR "Contact Requests —
// management of inquiries or requests submitted through the system").
// Submissions land in Settings → Contact Requests for the HR team. Rendered
// inside PublicShell.
//
// WELCOME-BACK REPLICA (2026-11-28, user direction: "enhance the contact page
// to have the exact same replica of the login page but with different vector
// or SVG on the left side with a little revision to align with the contact
// page"): the view now wears the sign-in page's EXACT composition —
//
//   · CANVAS — the electric-blue gradient canvas (133deg #38b2ec → #1591dc →
//     #0a5f9e) with the same scattered rounded decorative shapes, framed by
//     the public header above and the site footer below.
//   · CARD — the same rounded-2xl white welcome card (white/60 hairline edge,
//     the deep-blue lift shadow, 1.1fr/1fr columns, 560/620px lg+ height).
//   · LEFT COLUMN — the shared AuthWelcomePanel with the CONTACT tailoring:
//     the support-agent artwork (contactpagebg.png — USER DIRECTIVE
//     2026-11-30: "ON THE CONTACT USE THIS FOR BOTH DESKTOP AND MOBILE
//     VIEW": the operator's original transparent PNG replaces the recolored
//     vector2-bg.png, its baked transparency needs no feather mask), the
//     "We're here to help." lead line, and the Visit/Call/Email channel
//     ledger where the sign-in panel carries its charter/CSC anchors. The
//     letterhead rows and the office address foot stay identical.
//   · RIGHT COLUMN — the inquiry form in the sign-in field anatomy: hairline
//     UnderlineFields (name / email / subject) + the UnderlineTextarea
//     message field, the same error timing (flag on leave, clear on fix,
//     reveal-all on submit) and the gradient Send button (the Login button's
//     exact gradient). The success state renders inside the card.
//
// CONTACT MOBILE REPLICA (2026-11-29, user direction: "NOW THIS IS FOR THE
// CONTACT PAGE IN MOBILE VIEW I WANT THE EXACT SAME REPLICA" + mock): below
// lg the view swaps to the operator's phone mock, keeping the lg+ welcome
// card untouched:
//
//   · CANVAS — a light periwinkle gradient (#E9EEF7 → #CFDEF0) with soft
//     white wave bands (inline SVG), replacing the electric-blue canvas and
//     its tiles below lg (SiteHeader melts into it with the matching pass).
//   · CARD — the white rounded-[28px] sheet with the soft lift shadow.
//   · FORM — the mock's boxed field anatomy: white inputs, hairline
//     #D8E0EC borders, rounded-[14px], leading Lucide glyphs (User / Mail /
//     BriefcaseBusiness / MessageSquare) and the mock placeholders. The
//     UnderlineField behavior contract carries over whole: shake on error,
//     animated inline message, flag-on-leave / clear-on-fix timing — the
//     error line renders ABSOLUTELY under the box so validation never
//     shifts the rows (the mock's uniform rhythm is preserved with zero
//     reserved lines).
//   · CTA — the mock's gradient Send pill (90deg #3FB2EC → #0F79CE, h-14,
//     rounded-[14px], bold 18px) with the paper-plane glyph ahead of the
//     "Send Inquiry" label.
//   · NOTE — the mock's info box: blue disc "i" · vertical hairline · the
//     bold-lead advisory line on the #EDF1FA tint.
//
// HANDLERS, ENDPOINT AND LIMITS PRESERVED (POST /api/contact, same payloads,
// same maxLengths, same toasts). The blocked-source contract mirrors
// sign-in. Task 31 error contract applies (no disabled-for-gaps).
// ============================================================================

import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  BriefcaseBusiness,
  LifeBuoy,
  Mail,
  MessageSquare,
  Send,
  User,
} from "lucide-react";
import { AnimatePresence, animate, motion, useReducedMotion } from "motion/react";
import { toast } from "@/lib/toast";
import { StatefulButton } from "@/components/motion/button";
import {
  UnderlineField,
  UnderlineTextarea,
} from "@/components/auth-fields";
import { AuthWelcomePanel } from "@/components/auth-welcome-panel";
import {
  BlockedSourceNotice,
  SecurityNoticeCard,
} from "@/components/views/security-enforcement-notice";
import { useBlockedSource } from "@/lib/use-blocked-source";
import { apiFetch, errorMessage } from "@/lib/client";
import { isEmailShape, useAuthErrors } from "@/components/forms/field-errors";
import { cn } from "@/lib/utils";

type Status = "idle" | "busy" | "sent";

// MOM 2026-10-13 — approved contact details for the Homepage contact panel.
const CHANNELS = [
  { label: "Visit", text: "MIRDC Compound, Gen. Santos Ave., Bicutan, Taguig City" },
  { label: "Call", text: "8837-0431 loc. 440 / 441" },
  { label: "Email", text: "recruitment@mirdc.dost.gov.ph" },
];

// ── The mock's boxed field kit (below-lg only) ──────────────────────────────
// The UnderlineField behavior contract in the mock's boxed anatomy: same
// error timing (computed every render, flagged on leave, cleared on fix),
// same shake, same animated message — the message parks itself ABSOLUTELY
// under the box so the mock's uniform field rhythm never shifts.

/** The animated error line — absolutely positioned so validation never
    shifts the rows below (it lives inside the flex gap). */
function BoxedFieldError({
  id,
  error,
  offset = 1,
}: {
  id: string;
  error?: string;
  offset?: number;
}) {
  return (
    <AnimatePresence initial={false}>
      {error ? (
        <motion.p
          id={id}
          role="alert"
          initial={{ opacity: 0, y: -4, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -4, filter: "blur(4px)" }}
          transition={{ duration: 0.2 }}
          className="absolute left-4 text-[12px] leading-[14px] text-[#a8432f]"
          style={{ top: `calc(100% + ${offset}px)` }}
        >
          {error}
        </motion.p>
      ) : null}
    </AnimatePresence>
  );
}

function BoxedField({
  id,
  label,
  icon,
  type = "text",
  value,
  onValueChange,
  onBlur,
  placeholder,
  error,
  disabled,
  autoComplete,
  inputMode,
}: {
  id: string;
  label: string;
  icon: ReactNode;
  type?: string;
  value: string;
  onValueChange: (next: string) => void;
  onBlur?: () => void;
  placeholder: string;
  error?: string;
  disabled?: boolean;
  autoComplete?: string;
  inputMode?: "email" | "text";
}) {
  const [focused, setFocused] = useState(false);
  const reduce = useReducedMotion();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!boxRef.current || reduce || !error) return;
    animate(boxRef.current, { x: [0, -6, 6, -4, 4, -2, 0] }, { duration: 0.45 });
  }, [error, reduce]);

  const errorId = `${id}-error`;

  return (
    <div className="relative flex flex-col">
      <div
        ref={boxRef}
        className={cn(
          "relative flex h-[52px] items-center gap-3 rounded-[14px] border bg-white px-4 transition-colors duration-200",
          error ? "border-[#c2553f]" : focused ? "border-[#1591dc]" : "border-[#D8E0EC]",
        )}
      >
        <span aria-hidden="true" className="shrink-0 text-[#1D2939]">
          {icon}
        </span>
        <input
          id={id}
          type={type}
          value={value}
          disabled={disabled}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          autoComplete={autoComplete}
          inputMode={inputMode}
          placeholder={placeholder}
          onChange={(e) => onValueChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent text-[16px] leading-6 text-[#101828] caret-[#1591dc] outline-none",
            "placeholder:text-[#98A6BC]",
            "disabled:cursor-not-allowed disabled:opacity-60",
          )}
        />
      </div>
      <BoxedFieldError id={errorId} error={error} />
    </div>
  );
}

function BoxedTextarea({
  id,
  label,
  icon,
  value,
  onValueChange,
  onBlur,
  placeholder,
  error,
  disabled,
  maxLength,
  rows = 3,
}: {
  id: string;
  label: string;
  icon: ReactNode;
  value: string;
  onValueChange: (next: string) => void;
  onBlur?: () => void;
  placeholder: string;
  error?: string;
  disabled?: boolean;
  maxLength?: number;
  rows?: number;
}) {
  const [focused, setFocused] = useState(false);
  const reduce = useReducedMotion();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!boxRef.current || reduce || !error) return;
    animate(boxRef.current, { x: [0, -6, 6, -4, 4, -2, 0] }, { duration: 0.45 });
  }, [error, reduce]);

  const errorId = `${id}-error`;

  return (
    <div className="relative flex flex-col">
      <div
        ref={boxRef}
        className={cn(
          "relative flex items-start gap-3 rounded-[14px] border bg-white px-4 py-2.5 transition-colors duration-200",
          error ? "border-[#c2553f]" : focused ? "border-[#1591dc]" : "border-[#D8E0EC]",
        )}
      >
        <span aria-hidden="true" className="mt-[5px] shrink-0 text-[#1D2939]">
          {icon}
        </span>
        <textarea
          id={id}
          value={value}
          disabled={disabled}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          placeholder={placeholder}
          maxLength={maxLength}
          rows={rows}
          onChange={(e) => onValueChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          className={cn(
            "min-w-0 flex-1 resize-y bg-transparent py-0.5 text-[16px] leading-6 text-[#101828] caret-[#1591dc] outline-none",
            "placeholder:text-[#98A6BC]",
            "disabled:cursor-not-allowed disabled:opacity-60",
          )}
        />
      </div>
      <BoxedFieldError id={errorId} error={error} offset={2} />
    </div>
  );
}

export default function ContactView() {
  // The blocklist latch — TRUE the moment any request comes back "Access
  // denied for this source." Same contract as the sign-in door.
  const sourceBlocked = useBlockedSource();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  // Official SignUpForm timing: rules are computed on EVERY render (an error
  // clears the moment its field is fixed); `shown` reveals a field's rule
  // only once it has been left (onBlur) or the form submitted.
  const rules = {
    name: !name.trim() ? "Enter your full name." : undefined,
    email: !email.trim()
      ? "Enter your email address."
      : !isEmailShape(email.trim())
        ? "Enter a valid email address."
        : undefined,
    subject: !subject.trim() ? "Enter a subject." : undefined,
    message: !message.trim() ? "Enter your message." : undefined,
  };
  const { shown, touch, touchAll, reset } = useAuthErrors(rules);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    touchAll();
    if (Object.values(rules).some(Boolean)) return;
    setStatus("busy");
    try {
      const res = await apiFetch<{ submitted: boolean; message: string }>("/api/contact", {
        method: "POST",
        body: { name: name.trim(), email: email.trim(), subject: subject.trim(), message: message.trim() },
      });
      if (res.submitted) {
        setStatus("sent");
        toast.success("Inquiry sent", { description: res.message });
      } else {
        setStatus("idle");
        toast.error(res.message || "Could not send your inquiry");
      }
    } catch (err) {
      setStatus("idle");
      toast.error(errorMessage(err, "Could not send your inquiry"));
    }
  };

  const clearForm = () => {
    setStatus("idle");
    setName("");
    setEmail("");
    setSubject("");
    setMessage("");
    reset();
  };

  return (
    // The canvas: below lg it is the mock's light periwinkle wash with the
    // soft white wave bands; lg+ keeps the electric-blue sign-in canvas.
    // The sticky public header frames it above and the site footer closes it
    // below, on every breakpoint (the sign-in composition).
    <div className="relative flex w-full flex-1 flex-col bg-[linear-gradient(180deg,#E9EEF7_0%,#DCE6F4_55%,#CFDEF0_100%)] dark:bg-[linear-gradient(180deg,#0C1526_0%,#0E1C33_60%,#0A182B_100%)] lg:bg-[linear-gradient(133deg,#38b2ec_0%,#1591dc_48%,#0a5f9e_100%)] dark:lg:bg-[linear-gradient(133deg,#38b2ec_0%,#1591dc_48%,#0a5f9e_100%)]">
      {/* Mock wave bands — below lg only (the electric canvas owns lg+). */}
      <svg
        aria-hidden="true"
        preserveAspectRatio="none"
        viewBox="0 0 390 880"
        className="pointer-events-none absolute inset-0 h-full w-full lg:hidden"
      >
        <path
          d="M0 300 C 120 168, 252 132, 390 196 L 390 332 C 250 252, 128 296, 0 448 Z"
          className="fill-white/65 dark:fill-white/[0.04]"
        />
        <path
          d="M0 620 C 140 544, 252 576, 390 690 L 390 880 L 0 880 Z"
          className="fill-white/50 dark:fill-white/[0.03]"
        />
        <path
          d="M0 44 C 96 12, 190 8, 272 30 L 272 0 L 0 0 Z"
          className="fill-white/40 dark:fill-white/[0.02]"
        />
      </svg>

      {/* Decorative shapes — the sign-in canvas's scattered rounded tiles;
          lg+ only (the light mock canvas carries the waves instead). */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block">
        <div className="absolute -left-8 bottom-[5%] h-40 w-60 rotate-6 rounded-[28px] bg-[#04314f]/40" />
        <div className="absolute -left-6 top-[16%] h-20 w-32 rotate-3 rounded-[20px] bg-white/10" />
        <div className="absolute -right-10 top-[13%] h-40 w-72 rotate-12 rounded-[28px] bg-white/10" />
        <div className="absolute -right-8 bottom-[8%] h-32 w-52 -rotate-6 rounded-[26px] bg-[#05355a]/35" />
        <div className="absolute -top-7 right-[38%] h-16 w-28 rounded-[18px] bg-white/[0.07]" />
        <div className="absolute -left-6 top-[46%] h-14 w-24 rounded-[16px] bg-white/[0.08]" />
        <div className="absolute -bottom-6 right-[30%] h-14 w-24 rounded-[16px] bg-white/[0.06]" />
      </div>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 py-6 sm:px-8 lg:px-12 lg:py-8">
        <div className="w-full max-w-[1180px]">
          {/* Blocked source (mobile) — the same notice the illustration column
              carries, above the card so a phone-sized blocked visitor still
              gets the full warning. */}
          {sourceBlocked ? <BlockedSourceNotice className="mb-6 lg:hidden" /> : null}

          {/* The contact card — lg+ keeps the welcome-back card's exact
              geometry (rounded-2xl, white/60 hairline edge, deep-blue lift
              shadow, 1.1fr/1fr columns, 560/620px height); below lg it is
              the mock's rounded-[28px] white sheet with the soft shadow. */}
          <section
            aria-label="Contact the recruitment team"
            className="relative grid w-full overflow-hidden rounded-2xl border border-white/60 bg-white shadow-[0_32px_90px_-28px_rgba(6,42,78,0.5)] max-lg:rounded-[28px] max-lg:border-0 max-lg:shadow-[0_28px_70px_-28px_rgba(28,48,91,0.28)] lg:min-h-[560px] lg:grid-cols-[1.1fr_1fr] xl:min-h-[620px]"
          >
            {/* Support column (lg+) — the shared AuthWelcomePanel wearing the
                CONTACT tailoring (support artwork, lead line, channel
                ledger); swaps to the Security Enforcement Notice when this
                browser's source is blocked. */}
            {sourceBlocked ? (
              <div className="relative z-10 hidden items-center justify-center bg-[#050505] px-10 py-8 lg:flex">
                <div className="w-full max-w-[480px]">
                  <SecurityNoticeCard />
                </div>
              </div>
            ) : (
              <AuthWelcomePanel
                art={
                  <img
                    src="/contactpagebg.png"
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none relative z-10 max-h-[300px] w-auto max-w-full select-none object-contain"
                  />
                }
                heading="We're here to help."
                ledger={CHANNELS}
              />
            )}

            {/* Form column — vertically centered like the sign-in card; the
                mock's p-6 rhythm below lg (px-6 py-8), the lg+ gutters kept. */}
            <div className="relative z-10 flex flex-col justify-center px-6 py-8 sm:px-10 lg:col-start-2 lg:py-8 xl:px-14">
              {status === "sent" ? (
                <div className="flex w-full max-w-[420px] flex-col items-center self-center text-center sm:min-w-[320px]">
                  <span className="grid size-14 place-items-center rounded-full bg-[#e9f3fb]">
                    <LifeBuoy className="size-6 text-[#0b6fa8]" aria-hidden="true" />
                  </span>
                  <h1 className="mt-5 text-[28px] font-extrabold leading-[1.1] tracking-tight text-[#1e2f5e]">
                    Inquiry received
                  </h1>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#667085]">
                    Your inquiry has been received. A response will be sent to
                    the email address you provided.
                  </p>
                  <StatefulButton
                    type="button"
                    size="lg"
                    state="idle"
                    onClick={clearForm}
                    className="mt-7 w-full bg-[linear-gradient(97deg,#31b0ea_0%,#1591dc_52%,#0d70ab_100%)] bg-no-repeat text-[17px] text-white hover:brightness-110 active:brightness-95"
                  >
                    Send another inquiry
                  </StatefulButton>
                </div>
              ) : (
                <div className="flex w-full max-w-[420px] flex-col self-center sm:min-w-[320px]">
                  {/* Shared display copy — the same heading and lead line on
                      every breakpoint (the mock carries them verbatim). */}
                  <h1 className="text-[34px] font-extrabold leading-[1.1] tracking-tight text-[#1e2f5e] sm:text-[40px] lg:text-[34px] xl:text-[40px]">
                    <span className="sr-only">Contact the RMIS recruitment team — </span>
                    Hello,
                    <br />
                    How can we help?
                  </h1>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#667085] max-lg:mt-4">
                    Send your inquiry to the DOST-MIRDC Human Resources team —
                    we&apos;ll respond through the email address you provide.
                  </p>

                  {/* Compact support vector — the phone twin of the left
                      column's artwork (the SAME operator-original
                      contactpagebg.png, per the both-views directive); its
                      own transparency needs no feather mask. */}
                  <img
                    src="/contactpagebg.png"
                    alt=""
                    aria-hidden="true"
                    className="mx-auto mt-4 h-40 w-auto select-none lg:hidden"
                  />

                  {/* MOBILE (<lg) — the mock's boxed-field replica. */}
                  <form onSubmit={submit} noValidate className="flex w-full flex-col lg:hidden">
                    <div className="mt-3 flex flex-col gap-4">
                      <BoxedField
                        id="contact-name-m"
                        label="Full name"
                        icon={<User className="size-[18px]" strokeWidth={1.8} />}
                        placeholder="Your full name"
                        autoComplete="name"
                        value={name}
                        onValueChange={setName}
                        onBlur={() => touch("name")}
                        error={shown("name")}
                        disabled={status === "busy"}
                      />
                      <BoxedField
                        id="contact-email-m"
                        label="Email address"
                        icon={<Mail className="size-[18px]" strokeWidth={1.8} />}
                        type="email"
                        inputMode="email"
                        placeholder="you@example.gov.ph"
                        autoComplete="email"
                        value={email}
                        onValueChange={setEmail}
                        onBlur={() => touch("email")}
                        error={shown("email")}
                        disabled={status === "busy"}
                      />
                      <BoxedField
                        id="contact-subject-m"
                        label="Subject"
                        icon={<BriefcaseBusiness className="size-[18px]" strokeWidth={1.8} />}
                        placeholder="e.g. Certification on job posting"
                        value={subject}
                        onValueChange={setSubject}
                        onBlur={() => touch("subject")}
                        error={shown("subject")}
                        disabled={status === "busy"}
                      />
                      <BoxedTextarea
                        id="contact-message-m"
                        label="Message"
                        icon={<MessageSquare className="size-[18px]" strokeWidth={1.8} />}
                        placeholder="Type your message here"
                        maxLength={4000}
                        rows={3}
                        value={message}
                        onValueChange={setMessage}
                        onBlur={() => touch("message")}
                        error={shown("message")}
                        disabled={status === "busy"}
                      />
                    </div>

                    {/* The mock's Send pill — gradient left→right, the
                        paper-plane glyph AHEAD of the label, bold 18px. */}
                    <StatefulButton
                      type="submit"
                      size="lg"
                      state={status === "busy" ? "loading" : "idle"}
                      loadingText="Sending"
                      className="mt-7 h-14 w-full rounded-[14px] bg-[linear-gradient(90deg,#3FB2EC_0%,#0F79CE_100%)] bg-no-repeat text-[18px] font-bold text-white hover:brightness-110 active:brightness-95"
                    >
                      {/* The glyph rides in its own inline-flex row: the
                          vendored TextSlot measures plain inline children,
                          and preflight turns bare SVGs into blocks (they
                          would stack and clip) — the row keeps the plane
                          glued ahead of the label on ONE line. */}
                      <span className="inline-flex items-center gap-2.5">
                        <Send aria-hidden="true" className="size-5 shrink-0" strokeWidth={2} />
                        <span>Send Inquiry</span>
                      </span>
                    </StatefulButton>

                    {/* The mock's advisory box — blue disc "i" · vertical
                        hairline · the bold-lead note on the #EDF1FA tint. */}
                    <div className="mt-6 flex items-center gap-4 rounded-[14px] bg-[#EDF1FA] p-4">
                      <span
                        aria-hidden="true"
                        className="grid size-[18px] shrink-0 place-items-center rounded-full bg-[#1273CF]"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="white"
                          strokeWidth={3.2}
                          strokeLinecap="round"
                          className="size-[10px]"
                        >
                          <line x1="12" y1="16.6" x2="12" y2="10.4" />
                          <line x1="12" y1="7" x2="12" y2="7.01" />
                        </svg>
                      </span>
                      <span aria-hidden="true" className="w-px shrink-0 self-stretch bg-[#C9D3E4]" />
                      <p className="min-w-0 text-[13px] leading-relaxed text-[#64748B]">
                        <strong className="font-bold text-[#4A5568]">Responses</strong> are{" "}
                        <strong className="font-bold text-[#4A5568]">typically</strong> sent
                        within 2–3 working days for account access issues. Use the
                        &ldquo;Forgot password?&rdquo; option if needed.
                      </p>
                    </div>
                  </form>

                  {/* DESKTOP (lg+) — the welcome-card replica, untouched. */}
                  <form onSubmit={submit} noValidate className="hidden w-full flex-col lg:flex">
                    <div className="mt-2 flex flex-col">
                      <UnderlineField
                        id="contact-name"
                        label="Full name"
                        placeholder="Your full name"
                        autoComplete="name"
                        value={name}
                        onValueChange={setName}
                        onBlur={() => touch("name")}
                        error={shown("name")}
                        disabled={status === "busy"}
                      />
                      <div className="mt-3">
                        <UnderlineField
                          id="contact-email"
                          label="Email address"
                          type="email"
                          inputMode="email"
                          placeholder="you@example.gov.ph"
                          autoComplete="email"
                          value={email}
                          onValueChange={setEmail}
                          onBlur={() => touch("email")}
                          error={shown("email")}
                          disabled={status === "busy"}
                        />
                      </div>
                      <div className="mt-3">
                        <UnderlineField
                          id="contact-subject"
                          label="Subject"
                          placeholder="e.g. Clarification on a job posting"
                          value={subject}
                          onValueChange={setSubject}
                          onBlur={() => touch("subject")}
                          error={shown("subject")}
                          disabled={status === "busy"}
                        />
                      </div>
                      <div className="mt-3">
                        <UnderlineTextarea
                          id="contact-message"
                          label="Message"
                          placeholder="Type your message here"
                          maxLength={4000}
                          minRows={4}
                          value={message}
                          onValueChange={setMessage}
                          onBlur={() => touch("message")}
                          error={shown("message")}
                          disabled={status === "busy"}
                        />
                      </div>
                    </div>

                    <StatefulButton
                      type="submit"
                      size="lg"
                      state={status === "busy" ? "loading" : "idle"}
                      loadingText="Sending"
                      className="mt-5 w-full bg-[linear-gradient(97deg,#31b0ea_0%,#1591dc_52%,#0d70ab_100%)] bg-no-repeat text-[17px] text-white hover:brightness-110 active:brightness-95"
                    >
                      Send inquiry
                    </StatefulButton>

                    <p className="mt-6 text-[13px] leading-relaxed text-[#667085]">
                      Responses are typically sent within 2–3 working days. For
                      account access issues, use the “Forgot password?” option
                      on the sign-in page.
                    </p>
                  </form>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
