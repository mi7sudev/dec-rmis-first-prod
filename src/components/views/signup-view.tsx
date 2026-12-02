"use client";

// ============================================================================
// RMIS — Registration view (spec §3.4, §7.2).
//
// Welcome-back alignment pass (2026-11-26, user direction: "update the sign
// up page to align with the login page new ui"): the registration door now
// wears the EXACT welcome-back composition — the electric-blue gradient
// canvas inside PublicShell (site header + footer visible), the auth
// family's rounded-2xl white card with a hairline border, the shared
// AuthWelcomePanel as the illustrated column (gov.ph letterhead, the
// recruitment artwork, the agency motto, the charter/CSC ledger and the
// office address), and the SAME hairline underline field kit
// (components/auth-fields.tsx) as the sign-in form. The RA 10173 consent
// rides the same Checkbox anatomy as the sign-in's "Remember me" row, with
// the Act linked as the official MIRDC Privacy Policy Statement (mandatory
// consent, spec §3.4).
// The previous BEUI SignUpForm block (vendored at
// components/motion/signup-form.tsx) is no longer rendered here — its
// capsule fields could not align with the underline family — but the block
// remains untouched in the codebase and its TYPES remain the canonical
// values shape. The OTP verification card is restyled to the same display
// anatomy ("Check your inbox" over the official OTPInput).
//
// Function contract preserved EXACTLY from the previous view:
//   · validate       → RMIS rules (spec §3.4): first+last name, password ≥ 6,
//                      password-vs-email identity law, RA 10173 consent —
//                      the same validateRmis, now with "reward early, punish
//                      late" touch semantics matching the sign-in form
//   · onSubmit       → register → OTP verification → auto-login →
//                      profile-builder flow (register splits the official
//                      single Name field into firstName/lastName for
//                      registerSchema)
//   · errorMessage   → server failure rendered by the animated form-level
//                      error line (docs example pattern: set + throw)
//   · footer         → "Sign in" cross-link back to the welcome-back door
// Gate-aware Turnstile still wraps the flow: on the public applicant door
// the widget mounts invisibly (interaction-only) and its token rides along
// with the register call. Tokens are single-use, so after a successful
// registration the widget is reset and we briefly wait for a fresh token
// before the auto-login — if one doesn't arrive in time we fall back to the
// sign-in page (existing path). On the employee door the form is captcha-
// free. Task 30-b's email-verification gate is preserved: registration no
// longer auto-logs in — after register succeeds the form swaps to the OTP
// step and the auto-login sequence runs only after verification.
// ============================================================================

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { StatefulButton } from "@/components/motion/button";
import type { ButtonState } from "@/components/motion/button";
import { OTPInput, type OTPStatus } from "@/components/motion/otp-input";
import { Checkbox } from "@/components/motion/checkbox";
import { Turnstile } from "@/components/turnstile";
import type { TurnstileHandle } from "@/components/turnstile";
import { AuthWelcomePanel } from "@/components/auth-welcome-panel";
import {
  RevealButton,
  UnderlineField,
} from "@/components/auth-fields";
import { useSession } from "@/components/session-provider";
import { apiFetch, errorMessage } from "@/lib/client";
import { passwordIdentityViolation } from "@/lib/validation";
import { navigate } from "@/lib/router";
import { toast } from "@/lib/toast";

type CaptchaConfig = { enabled: boolean; siteKey: string | null };

/** The canonical registration values shape (the vendored block's types —
    the contract the register endpoint's schema expects). */
type SignUpValues = {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  terms: boolean;
};

/** Wait up to `timeoutMs` for the widget to mint a fresh single-use token. */
function waitForToken(get: () => string | null, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = setInterval(() => {
      const token = get();
      if (token) {
        clearInterval(timer);
        resolve(token);
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        resolve(null);
      }
    }, 150);
  });
}

/** "juan.delacruz@example.com" → "j•••@example.com" — masks the local part,
    keeps the domain (OTP step hint). Non-email shapes pass through as-is. */
function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return email;
  return `${email.slice(0, 1)}•••@${email.slice(at + 1)}`;
}

/** RMIS validation rules (spec §3.4) — the same law the previous view ran
    through the block's `validate` hook, now applied per field with the
    sign-in's touch semantics. */
function validateRmis(values: SignUpValues): Partial<Record<keyof SignUpValues, string>> {
  const errors: Partial<Record<keyof SignUpValues, string>> = {};

  const name = values.name.trim();
  if (!name) {
    errors.name = "Enter your full name";
  } else if (name.split(/\s+/).length < 2) {
    // registerSchema requires non-empty firstName AND lastName.
    errors.name = "Enter your first and last name";
  } else if (name.length > 160) {
    errors.name = "Name is too long";
  }

  if (!values.email.trim() || !/^\S+@\S+\.\S+$/.test(values.email.trim())) {
    errors.email = "Enter a valid email address";
  }

  if (values.password.length < 6) {
    errors.password = "Password must be at least 6 characters";
  } else {
    // Same law the server enforces (registration derives the username from
    // the email local part — one identity input covers both).
    const identityHit = passwordIdentityViolation(values.password, {
      email: values.email,
    });
    if (identityHit) errors.password = identityHit;
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = "Confirm your password";
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = "Passwords do not match";
  }

  if (!values.terms) {
    errors.terms = "Please accept the Data Privacy Act of 2012 (RA 10173) to continue";
  }

  return errors;
}

export default function SignUpView() {
  const { refresh } = useSession();

  // Controlled values — the auto-login step reuses email/password, and the
  // Turnstile wiring stays in this view.
  const [values, setValues] = useState<SignUpValues>({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    terms: false,
  });
  const [formError, setFormError] = useState<string | undefined>(undefined);

  // "Reward early, punish late" touch semantics (the sign-in form's law).
  const [touched, setTouched] = useState({
    name: false,
    email: false,
    password: false,
    confirmPassword: false,
    terms: false,
  });
  const [revealPassword, setRevealPassword] = useState(false);
  const [revealConfirm, setRevealConfirm] = useState(false);
  const [status, setStatus] = useState<ButtonState>("idle");

  // Task 30-b — email verification step. After register succeeds the form
  // card unmounts and the OTP card takes over; the credentials are parked
  // here so the post-verification auto-login (the pre-existing sequence) can
  // reuse them without a second form pass.
  const [step, setStep] = useState<"form" | "otp">("form");
  const pendingCredsRef = useRef<{ email: string; password: string } | null>(null);
  const [otpEmail, setOtpEmail] = useState("");
  const [otpValue, setOtpValue] = useState("");
  const [otpStatus, setOtpStatus] = useState<OTPStatus>("idle");
  const [otpError, setOtpError] = useState<string | undefined>(undefined);
  const [verifying, setVerifying] = useState(false);
  const verifyingRef = useRef(false); // synchronous duplicate-submit guard
  const [resending, setResending] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const counting = resendIn > 0;

  const [captcha, setCaptcha] = useState<CaptchaConfig>({ enabled: false, siteKey: null });
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle | null>(null);
  const captchaTokenRef = useRef<string | null>(null);

  const handleToken = (token: string | null) => {
    captchaTokenRef.current = token;
    setCaptchaToken(token);
  };

  // Gate-aware captcha: ask the server which door we are on. If the config
  // fetch fails the widget simply stays off — the register/login endpoints
  // re-check the gate server-side and will 403 with a clear message.
  useEffect(() => {
    let cancelled = false;
    apiFetch<CaptchaConfig>("/api/auth/captcha")
      .then((cfg) => {
        if (!cancelled) setCaptcha(cfg);
      })
      .catch(() => {
        /* widget stays off; server-side chokepoint still applies */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 60s resend cooldown ticker — ticks only while counting.
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setResendIn((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(timer);
  }, [counting]);

  // Field rules — computed on every change; shown only once touched.
  const errors = validateRmis(values);
  const shownError = (field: keyof SignUpValues) =>
    touched[field] ? errors[field] : undefined;

  /** Official reset semantics: an error/success button returns to idle the
      moment any value changes (and the form-level error line clears with
      it — the sign-in form's behavior). */
  const setField = <K extends keyof SignUpValues>(field: K, next: SignUpValues[K]) => {
    setValues((prev) => ({ ...prev, [field]: next }));
    setStatus((current) =>
      current === "success" || current === "error" ? "idle" : current,
    );
    setFormError(undefined);
  };

  // Called with valid values only — handleSubmit ran validateRmis first.
  const submit = async (v: SignUpValues) => {
    setFormError(undefined);

    // Official single Name field → registerSchema's firstName/lastName.
    const [firstName, ...rest] = v.name.trim().split(/\s+/);
    const lastName = rest.join(" ");

    try {
      await apiFetch("/api/auth/register", {
        method: "POST",
        body: {
          email: v.email.trim(),
          firstName,
          lastName,
          password: v.password,
          captchaToken,
        },
      });
    } catch (err) {
      setFormError(
        errorMessage(err, "Registration failed. Please try again."),
      );
      // Tokens are single-use — mint a fresh one for the next attempt.
      handleToken(null);
      turnstileRef.current?.reset();
      throw err; // the StatefulButton flips to the error state
    }

    // Task 30-b — the account was created CONFIRMED FALSE and the register
    // endpoint already emailed the first 6-digit code (fire-and-forget
    // server-side). Instead of the old immediate auto-login, hand over to
    // the OTP step: the auto-login sequence runs only after verification.
    pendingCredsRef.current = { email: v.email.trim(), password: v.password };
    setOtpEmail(v.email.trim());
    setOtpValue("");
    setOtpStatus("idle");
    setOtpError(undefined);
    setResendIn(60);
    setStep("otp");
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched({ name: true, email: true, password: true, confirmPassword: true, terms: true });
    if (Object.values(errors).some(Boolean)) return;
    setStatus("loading");
    setFormError(undefined);
    try {
      await submit(values);
      setStatus("success");
    } catch {
      setStatus("error");
    }
  };

  // Auto-login after verification (spec §3.4) — the exact sequence the
  // registration flow ran before Task 30-b. The register call consumed the
  // single-use captcha token, so on the public door we reset the widget and
  // wait for a fresh one first; if one doesn't arrive in time we fall back
  // to the sign-in page (existing path).
  const autoLoginAfterVerification = async () => {
    const creds = pendingCredsRef.current;
    try {
      let loginToken: string | null = captchaToken;
      if (captcha.enabled) {
        handleToken(null);
        turnstileRef.current?.reset();
        loginToken = await waitForToken(() => captchaTokenRef.current, 6000);
      }
      await apiFetch("/api/auth/login", {
        method: "POST",
        body: {
          identifier: creds?.email ?? "",
          password: creds?.password ?? "",
          captchaToken: loginToken,
        },
      });
      toast.success("Welcome to RMIS");
      // Route to the profile builder BEFORE the session refresh commits:
      // the Router bounces signed-in users off auth views, and the auto-
      // login above already set the session cookie while we are still on
      // #/signup — refreshing first would let that redirect win the race
      // and re-route to the applicant home instead of the builder.
      navigate("profile");
      await refresh();
    } catch {
      toast.success("Account created", {
        description: "Sign in with your new account to continue.",
      });
      navigate("signin");
    }
  };

  // The OTP block fires onComplete on the empty→full transition only — a
  // rejected code must be edited (or re-issued) before it can fire again.
  const completeVerify = async (code: string) => {
    if (verifyingRef.current) return; // duplicate-submission guard
    verifyingRef.current = true;
    setVerifying(true);
    try {
      await apiFetch("/api/auth/verify-otp", {
        method: "POST",
        body: { email: otpEmail, code },
      });
      setOtpStatus("success");
      await autoLoginAfterVerification();
    } catch (err) {
      // Server message ("not valid or has expired…", lockout, 429) renders
      // through the block's error line — the slots shake on status "error".
      setOtpStatus("error");
      setOtpError(
        err instanceof Error
          ? err.message
          : "That code is not valid or has expired. Request a new one if it keeps failing.",
      );
    } finally {
      verifyingRef.current = false;
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (counting || resending || verifying || otpStatus === "success") return;
    setResending(true);
    try {
      await apiFetch("/api/auth/resend-otp", {
        method: "POST",
        body: { email: otpEmail },
      });
      // Fresh code — clear the slots so the official onComplete can fire on
      // the next complete entry. The new code rides in the (re-)sent email.
      setOtpValue("");
      setOtpStatus("idle");
      setOtpError(undefined);
      setResendIn(60);
    } catch (err) {
      // Enumeration-safe endpoint; the 429 envelope is the only error path.
      toast.error(
        errorMessage(err, "Could not resend the code. Please try again."),
      );
    } finally {
      setResending(false);
    }
  };

  const busy = status === "loading";

  return (
    // The blue canvas fills PublicShell's main — the sticky public header
    // and the site footer frame it above/below (the sign-in door's chrome).
    <div className="relative flex w-full flex-1 flex-col bg-[linear-gradient(133deg,#38b2ec_0%,#1591dc_48%,#0a5f9e_100%)]">
      {/* Decorative shapes — the welcome-back canvas's scattered tiles. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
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
          {/* The registration card — the sign-in door's exact composition. */}
          <section
            aria-label="Create your account"
            className="relative grid w-full overflow-hidden rounded-2xl border border-white/60 bg-white shadow-[0_32px_90px_-28px_rgba(6,42,78,0.5)] lg:min-h-[560px] lg:grid-cols-[1.1fr_1fr] xl:min-h-[620px]"
          >
            {/* Welcome column (lg+) — the RMIS recruitment brand panel. */}
            <AuthWelcomePanel />

            {/* Form column — vertically centered like the reference. */}
            <div className="relative z-10 flex flex-col justify-center px-6 py-10 sm:px-12 lg:col-start-2 lg:px-10 lg:py-8 xl:px-14">
              {step === "form" ? (
                <form
                  onSubmit={handleSubmit}
                  noValidate
                  className="flex w-full max-w-[400px] flex-col self-center sm:min-w-[320px]"
                >
                  <h1 className="text-[34px] font-extrabold leading-[1.1] tracking-tight text-[#1e2f5e] sm:text-[40px] lg:text-[36px] xl:text-[42px]">
                    Create your
                    <br />
                    account
                  </h1>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#667085]">
                    Register to apply for positions at DOST-MIRDC — build your
                    profile once and track every application in one place.
                  </p>

                  <div className="mt-6 flex flex-col">
                    <UnderlineField
                      id="signup-name"
                      label="Full name"
                      placeholder="Full name"
                      autoComplete="name"
                      value={values.name}
                      onValueChange={(next) => setField("name", next)}
                      onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
                      error={shownError("name")}
                      disabled={busy}
                    />
                    <div className="mt-3">
                      <UnderlineField
                        id="signup-email"
                        label="Email address"
                        type="email"
                        placeholder="Email address"
                        autoComplete="email"
                        inputMode="email"
                        value={values.email}
                        onValueChange={(next) => setField("email", next)}
                        onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                        error={shownError("email")}
                        disabled={busy}
                      />
                    </div>
                    <div className="mt-3">
                      <UnderlineField
                        id="signup-password"
                        label="Password"
                        type={revealPassword ? "text" : "password"}
                        placeholder="Password"
                        autoComplete="new-password"
                        value={values.password}
                        onValueChange={(next) => setField("password", next)}
                        onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                        error={shownError("password")}
                        disabled={busy}
                        trailing={
                          <RevealButton
                            revealed={revealPassword}
                            onToggle={() => setRevealPassword((prev) => !prev)}
                            labelReveal="Show password"
                            labelHide="Hide password"
                            disabled={busy}
                          />
                        }
                      />
                    </div>
                    <div className="mt-3">
                      <UnderlineField
                        id="signup-confirm"
                        label="Confirm password"
                        type={revealConfirm ? "text" : "password"}
                        placeholder="Confirm password"
                        autoComplete="new-password"
                        value={values.confirmPassword}
                        onValueChange={(next) => setField("confirmPassword", next)}
                        onBlur={() =>
                          setTouched((prev) => ({ ...prev, confirmPassword: true }))
                        }
                        error={shownError("confirmPassword")}
                        disabled={busy}
                        trailing={
                          <RevealButton
                            revealed={revealConfirm}
                            onToggle={() => setRevealConfirm((prev) => !prev)}
                            labelReveal="Show confirm password"
                            labelHide="Hide confirm password"
                            disabled={busy}
                          />
                        }
                      />
                    </div>
                  </div>

                  {/* RA 10173 consent — the sign-in "Remember me" anatomy: the
                      same Checkbox control with the Act linked as the
                      official MIRDC Privacy Policy Statement (mandatory
                      consent, spec §3.4). Clicking the statement toggles the
                      consent; the Act link itself only opens the PDF. */}
                  <div className="mt-2 flex items-start gap-3">
                    <Checkbox
                      id="signup-terms"
                      checked={values.terms}
                      onCheckedChange={(checked) => setField("terms", checked)}
                      aria-label="Accept the Data Privacy Act of 2012 consent"
                      aria-describedby={shownError("terms") ? "signup-terms-error" : undefined}
                      disabled={busy}
                      className="mt-0.5 [&>button[data-state='unchecked']]:border-[#b6c3d8] [&>button[data-state='unchecked']]:bg-[#ffffff]"
                    />
                    <div className="min-w-0">
                      <p
                        onClick={(e) => {
                          // The Act link opens the PDF without toggling.
                          if ((e.target as HTMLElement).closest("a")) return;
                          if (!busy) setField("terms", !values.terms);
                        }}
                        className="cursor-pointer text-[13px] leading-relaxed text-[#5f6c85] select-none"
                      >
                        I have read and accept the{" "}
                        <a
                          href="https://mirdc.dost.gov.ph/wp-content/uploads/2024/09/MIRDC_Privacy_Policy_Statement_rev_2.pdf"
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="rounded font-semibold text-[#1e2f5e] underline underline-offset-2 outline-none transition-colors hover:text-[#1591dc] focus-visible:ring-2 focus-visible:ring-[#1591dc]/50"
                        >
                          Data Privacy Act of 2012 (RA 10173)
                        </a>
                        .
                      </p>
                      {/* Reserved message line — validation never shifts the
                          rows below (the underline-field law). */}
                      <div className="min-h-[18px] pt-0.5">
                        <AnimatePresence initial={false}>
                          {shownError("terms") ? (
                            <motion.p
                              id="signup-terms-error"
                              role="alert"
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              transition={{ duration: 0.2 }}
                              className="text-xs text-[#a8432f]"
                            >
                              {shownError("terms")}
                            </motion.p>
                          ) : null}
                        </AnimatePresence>
                      </div>
                    </div>
                  </div>

                  {/* Form-level failure — the animated error line, pinned
                      colors so it stays readable on the white card. */}
                  <AnimatePresence initial={false}>
                    {formError ? (
                      <motion.p
                        role="alert"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className="mt-3 rounded-md border border-[#c2553f]/30 bg-[#a8432f]/10 px-3 py-2 text-xs text-[#a8432f]"
                      >
                        {formError}
                      </motion.p>
                    ) : null}
                  </AnimatePresence>

                  <StatefulButton
                    type="submit"
                    size="lg"
                    state={status}
                    loadingText="Creating account"
                    successText="Account created"
                    errorText="Try again"
                    disabled={busy}
                    className="mt-5 w-full bg-[linear-gradient(97deg,#31b0ea_0%,#1591dc_52%,#0d70ab_100%)] bg-no-repeat text-[17px] text-white hover:brightness-110 active:brightness-95"
                  >
                    Create account
                  </StatefulButton>

                  <p className="mt-5 text-[15px] text-[#667085]">
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => navigate("signin")}
                      className="rounded font-bold text-[#1e2f5e] outline-none transition-colors hover:text-[#1591dc] focus-visible:ring-2 focus-visible:ring-[#1591dc]/50"
                    >
                      Sign in
                    </button>
                  </p>
                </form>
              ) : (
                /* OTP verification step — the welcome-back display anatomy
                    over the OFFICIAL OTPInput (used unmodified). */
                <div className="flex w-full max-w-[400px] flex-col self-center sm:min-w-[320px]">
                  <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5f6c85]">
                    Email verification
                  </p>
                  <h1 className="mt-1.5 text-[34px] font-extrabold leading-[1.1] tracking-tight text-[#1e2f5e] sm:text-[40px] lg:text-[36px] xl:text-[42px]">
                    Check your
                    <br />
                    inbox
                  </h1>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#667085]">
                    We sent a 6-digit code to{" "}
                    <span className="font-semibold text-[#1e2f5e]">
                      {maskEmail(otpEmail)}
                    </span>
                    . Enter it below to finish creating your account and start
                    your application.
                  </p>

                  <div className="mt-8">
                    <OTPInput
                      value={otpValue}
                      onChange={(next) => {
                        setOtpValue(next);
                        // Editing the code returns the block to its idle look.
                        if (otpStatus !== "idle") setOtpStatus("idle");
                      }}
                      onComplete={completeVerify}
                      status={otpStatus}
                      successMessage="Email verified."
                      errorMessage={otpError}
                      disabled={verifying || otpStatus === "success"}
                      autoFocus
                      className="[&_[data-active]]:bg-snow"
                    />
                  </div>

                  {/* Resend — 60s cooldown; disabled while counting, sending,
                      verifying or verified. The endpoint is enumeration-safe
                      and rate-limited; a 429 surfaces via toast. */}
                  <div className="mt-4 flex justify-center">
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={resendIn > 0 || resending || verifying || otpStatus === "success"}
                      className="min-h-[44px] text-sm font-semibold text-[#1e2f5e] outline-none transition-colors hover:text-[#1591dc] focus-visible:ring-2 focus-visible:ring-[#1591dc]/50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {resendIn > 0 ? `Resend code (${resendIn}s)` : "Resend code"}
                    </button>
                  </div>

                  <p className="mt-6 text-[15px] text-[#667085]">
                    Already verified?{" "}
                    <button
                      type="button"
                      onClick={() => navigate("signin")}
                      className="rounded font-bold text-[#1e2f5e] outline-none transition-colors hover:text-[#1591dc] focus-visible:ring-2 focus-visible:ring-[#1591dc]/50"
                    >
                      Sign in
                    </button>
                  </p>
                </div>
              )}

              {/* Gate-aware Turnstile — invisible (interaction-only) while it
                  auto-solves; mounted on BOTH steps (the post-verification
                  auto-login still needs a fresh single-use token). */}
              {captcha.enabled && captcha.siteKey && (
                <Turnstile
                  ref={turnstileRef}
                  siteKey={captcha.siteKey}
                  onToken={handleToken}
                  appearance="interaction-only"
                />
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
