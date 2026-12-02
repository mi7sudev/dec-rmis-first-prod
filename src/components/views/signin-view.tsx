"use client";

// ============================================================================
// RMIS — Sign-in view (spec §3.3, §7.3): identifier (email or username) +
// password, welcome toast → session refresh → role home.
//
// Welcome-back edition (2026-11-26): the page reproduces the supplied
// reference composition — an electric-blue gradient canvas (the RMIS brand
// hue family replaces the reference's purple) with scattered rounded
// decorative shapes and a centered white card: "Hello, Welcome back" display
// heading, hairline underline fields, the Remember me / Forgot password row,
// the gradient Login submit and the account cross-link.
//
// RMIS tailoring pass (2026-11-26, user direction: "tailor it to our system
// which is the RMIS for job recruitment … the header and footer is not
// visible on that page … remove these [the store badges] … align with the
// system existing ui"):
//   · PUBLIC CHROME — the view now renders INSIDE PublicShell, so the sticky
//     site header (brand + Contact) and the site footer frame the blue
//     canvas on every breakpoint (the private lockup header is retired —
//     the public header already carries the official two-emblem lockup).
//   · RECRUITMENT TAILORING — the illustrated column is the shared
//     AuthWelcomePanel: gov.ph letterhead, the generated recruitment
//     artwork (applicant handing her resume to a hiring officer), the
//     agency motto, the charter/CSC fact ledger and the office address.
//     The form gains a recruitment subtitle and the cross-link speaks
//     applicant account creation.
//   · SYSTEM EDGES — the card drops rounded-3xl for the auth family's
//     rounded-2xl with a hairline border (the sign-up/reset card edge).
//   · STORE BADGES REMOVED — the App Store / Google Play tiles are gone.
//   · SESSION TRUST STRIP RETIRED (2026-11-27, user directive): the
//     "Official government information system…" AuthSecureStrip that rode
//     under the card is gone — the card + canvas close the page themselves.
//
// Function contract preserved exactly: identifier + password state, "reward
// early, punish late" touch semantics, password reveal, gate-aware Turnstile,
// the animated form-level error line, the 403 email-verification OTP gate
// (inline verify + resend), the live 429 lockout countdown, the forgot-
// password dialog, and the blocked-source Security Enforcement Notice (it
// swaps into the illustration column on lg+ and renders above the card on
// phones). Remember me is REAL: the identifier is remembered locally on a
// successful sign-in and prefilled on the next visit. All handlers, API
// calls, validation and copy are preserved exactly.
// ============================================================================

import { cancelBtn } from "@/components/ui/buttons";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Mail } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "@/lib/toast";
import { Input } from "@/components/motion/input";
import { StatefulButton } from "@/components/motion/button";
import type { ButtonState } from "@/components/motion/button";
import { IconChip } from "@/components/ui/shell";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Turnstile } from "@/components/turnstile";
import type { TurnstileHandle } from "@/components/turnstile";
import { OTPInput, type OTPStatus } from "@/components/motion/otp-input";
import { Checkbox } from "@/components/motion/checkbox";
import {
  BlockedSourceNotice,
  SecurityNoticeCard,
} from "@/components/views/security-enforcement-notice";
import { useBlockedSource } from "@/lib/use-blocked-source";
import { dialogScroll } from "@/components/ui/shell";
import {
  RevealButton,
  UnderlineField,
} from "@/components/auth-fields";
import { AuthWelcomePanel } from "@/components/auth-welcome-panel";
import { useSession } from "@/components/session-provider";
import { apiFetch, ApiClientError, errorMessage } from "@/lib/client";
import { isEmailShape, useAuthErrors } from "@/components/forms/field-errors";
import { navigate, homeViewFor } from "@/lib/router";

// Wait briefly for a fresh Turnstile token after the verify (the original
// login consumed the single-use one before the 403).
const waitForToken = (get: () => string | null, timeoutMs: number): Promise<string | null> =>
  new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      const token = get();
      if (token) return resolve(token);
      if (Date.now() - started >= timeoutMs) return resolve(null);
      setTimeout(tick, 150);
    };
    tick();
  });

// Remember-me storage — the identifier only (never the password).
const REMEMBER_KEY = "rmis.signin.remember";

type CaptchaConfig = { enabled: boolean; siteKey: string | null };

export default function SignInView() {
  const { refresh } = useSession();
  // The blocklist latch — TRUE the moment any request (including the boot
  // session probe) comes back "Access denied for this source." The left
  // column swaps to the Security Enforcement Notice; the form stays.
  const sourceBlocked = useBlockedSource();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [revealPassword, setRevealPassword] = useState(false);
  // Remember me — real persistence: the identifier is stored locally on a
  // successful sign-in and prefilled on the next visit (checked by default,
  // exactly like the reference).
  const [remember, setRemember] = useState(true);
  const reduce = useReducedMotion();
  const [status, setStatus] = useState<ButtonState>("idle");
  const [formError, setFormError] = useState<string | undefined>(undefined);
  // Verify gate — set from the login 403's STRUCTURED signal
  // (details.code === "EMAIL_NOT_VERIFIED"), message sniff only as fallback.
  const [verifyGate, setVerifyGate] = useState(false);
  // 429 lockout — enforced client-side with a LIVE countdown.
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [lockoutLeft, setLockoutLeft] = useState(0);
  useEffect(() => {
    if (lockoutUntil === null) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((lockoutUntil - Date.now()) / 1000));
      setLockoutLeft(left);
      if (left === 0) {
        setLockoutUntil(null);
        setStatus((current) => (current === "error" ? "idle" : current));
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [lockoutUntil]);
  // "Reward early, punish late" touch semantics.
  const [touched, setTouched] = useState<{ identifier: boolean; password: boolean }>({
    identifier: false,
    password: false,
  });
  const [captcha, setCaptcha] = useState<CaptchaConfig>({ enabled: false, siteKey: null });
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captchaTokenRef = useRef<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle | null>(null);
  const formErrorId = useId();

  // Prefill the remembered identifier once on mount.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(REMEMBER_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { identifier?: string };
      if (saved?.identifier) setIdentifier(saved.identifier);
    } catch {
      /* corrupt payload — start clean */
    }
  }, []);

  const handleToken = (token: string | null) => {
    captchaTokenRef.current = token;
    setCaptchaToken(token);
  };

  // Forgot password (applicants, evaluators, administrators).
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotBusy, setForgotBusy] = useState(false);
  const forgotRules = {
    email: !forgotEmail.trim()
      ? "Enter the email on your account"
      : !isEmailShape(forgotEmail.trim())
        ? "Enter a valid email address"
        : undefined,
  };
  const {
    shown: shownForgot,
    touch: touchForgot,
    touchAll: touchAllForgot,
    reset: resetForgot,
  } = useAuthErrors(forgotRules);

  // Resend the signup verification code from the 403 error.
  const [resendVerifyBusy, setResendVerifyBusy] = useState(false);
  const [otpValue, setOtpValue] = useState("");
  const [otpStatus, setOtpStatus] = useState<OTPStatus>("idle");
  const [otpError, setOtpError] = useState<string | undefined>(undefined);
  const [verifying, setVerifying] = useState(false);
  const verifyingRef = useRef(false);

  const submitForgot = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    touchAllForgot();
    if (Object.values(forgotRules).some(Boolean)) return;
    setForgotBusy(true);
    try {
      const res = await apiFetch<{ message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: { email: forgotEmail.trim() },
      });
      toast.success("Check your inbox", { description: res.message });
      setForgotOpen(false);
      setForgotEmail("");
      resetForgot();
    } catch (err) {
      toast.error(errorMessage(err, "Could not send the reset email"));
    } finally {
      setForgotBusy(false);
    }
  };

  // Gate-aware captcha: ask the server which door we are on. If the config
  // fetch fails the widget simply stays off — the login endpoint re-checks
  // the gate server-side and will 403 with a clear message if one is needed.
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

  const showVerifyGate = verifyGate;

  const handleResendVerification = async () => {
    if (resendVerifyBusy) return;
    setResendVerifyBusy(true);
    try {
      // Enumeration-safe: ok({ sent: true }) regardless of account state.
      await apiFetch("/api/auth/resend-otp", {
        method: "POST",
        body: { identifier: identifier.trim() },
      });
      toast.success("Verification code sent", {
        description: "A new 6-digit code is on its way to your inbox.",
      });
    } catch (err) {
      // The rate-limited 429 envelope is the only error path — surface it.
      toast.error(
        errorMessage(err, "Could not resend the verification code"),
      );
    } finally {
      setResendVerifyBusy(false);
    }
  };

  // Verification succeeded → finish the sign-in with the credentials already
  // on the form. The original login attempt consumed the single-use captcha
  // token, so on the public door we reset the widget and wait briefly for a
  // fresh one first.
  const autoLoginAfterVerification = async () => {
    try {
      let loginToken: string | null = captchaTokenRef.current;
      if (captcha.enabled) {
        handleToken(null);
        turnstileRef.current?.reset();
        loginToken = await waitForToken(() => captchaTokenRef.current, 6000);
      }
      await apiFetch("/api/auth/login", {
        method: "POST",
        body: { identifier: identifier.trim(), password, captchaToken: loginToken },
      });
      setStatus("success");
      setFormError(undefined);
      toast.success("Email verified — welcome to RMIS");
      const user = await refresh();
      navigate(user ? homeViewFor(user) : "jobs");
    } catch {
      // Verified but the re-login did not land (e.g., no fresh captcha token
      // in time) — the account IS confirmed now, so a normal sign-in works.
      setOtpStatus("idle");
      setStatus("idle");
      setFormError("Email verified. Please sign in again to continue.");
    }
  };

  // The block fires onComplete on the empty→full transition only — a rejected
  // code must be edited (or re-issued) before it can fire again.
  const completeVerify = async (code: string) => {
    if (verifyingRef.current) return; // duplicate-submission guard
    verifyingRef.current = true;
    setVerifying(true);
    try {
      await apiFetch("/api/auth/verify-otp", {
        method: "POST",
        body: { identifier: identifier.trim(), code },
      });
      setOtpStatus("success");
      await autoLoginAfterVerification();
    } catch (err) {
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

  // Field rules — computed on every change; shown only once touched.
  const identifierError = !identifier.trim() ? "Enter your email or username" : undefined;
  const passwordError = !password ? "Enter your password" : undefined;
  const shownIdentifierError = touched.identifier ? identifierError : undefined;
  const shownPasswordError = touched.password ? passwordError : undefined;

  /** Official SignUpForm reset semantics: an error/success button returns to
      idle the moment any value changes. */
  const resetStatus = () =>
    setStatus((current) => (current === "success" || current === "error" ? "idle" : current));

  const changeIdentifier = (next: string) => {
    setIdentifier(next);
    resetStatus();
    setFormError(undefined);
    setVerifyGate(false);
    // The lockout ladder is keyed IP+identifier — a different identifier is a
    // different bucket, so the countdown (armed for the previous one) lifts.
    setLockoutUntil(null);
    setLockoutLeft(0);
  };

  const changePassword = (next: string) => {
    setPassword(next);
    resetStatus();
    setFormError(undefined);
    setVerifyGate(false);
  };

  const isVerifyGateError = (err: unknown): boolean =>
    err instanceof ApiClientError &&
    ((err.details as { code?: string } | undefined)?.code === "EMAIL_NOT_VERIFIED" ||
      err.message.includes("verify your email"));

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched({ identifier: true, password: true });
    if (identifierError || passwordError) return;
    // Lockout law — the gated endpoint is never fired while the countdown
    // runs (the disabled button is the affordance; this is the invariant).
    if (lockoutLeft > 0) return;
    setStatus("loading");
    setFormError(undefined);
    try {
      await apiFetch("/api/auth/login", {
        method: "POST",
        body: { identifier: identifier.trim(), password, captchaToken },
      });
      // Remember me — persist the identifier only after a REAL sign-in.
      try {
        if (remember && identifier.trim()) {
          window.localStorage.setItem(
            REMEMBER_KEY,
            JSON.stringify({ identifier: identifier.trim() }),
          );
        } else {
          window.localStorage.removeItem(REMEMBER_KEY);
        }
      } catch {
        /* storage unavailable — the sign-in itself already succeeded */
      }
      setStatus("success");
      toast.success("Welcome to RMIS");
      const user = await refresh();
      navigate(user ? homeViewFor(user) : "jobs");
    } catch (err) {
      setStatus("error");
      setFormError(
        errorMessage(err, "Sign in failed. Please try again."),
      );
      setVerifyGate(isVerifyGateError(err));
      // The rate-limited 429 arms the lockout countdown — the submit goes
      // dark ("Try again in Ns") until the server's window releases.
      const details =
        err instanceof ApiClientError
          ? (err.details as { code?: string; retryAfterSeconds?: number } | undefined)
          : undefined;
      if (details?.code === "RATE_LIMITED") {
        const secs = Math.max(1, Math.min(details.retryAfterSeconds ?? 60, 3600));
        setLockoutLeft(secs);
        setLockoutUntil(Date.now() + secs * 1000);
      }
      // Tokens are single-use — mint a fresh one for the next attempt.
      handleToken(null);
      turnstileRef.current?.reset();
    }
  };

  return (
    // The blue canvas fills PublicShell's main — the sticky public header
    // (official two-emblem lockup + Contact) frames it above and the site
    // footer closes it below, on every breakpoint.
    <div className="relative flex w-full flex-1 flex-col bg-[linear-gradient(133deg,#38b2ec_0%,#1591dc_48%,#0a5f9e_100%)]">
      {/* Decorative shapes — the reference's scattered rounded tiles on the
          gradient, clipped to the canvas (content still scrolls freely). */}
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
          {/* Blocked source (mobile) — the same notice the illustration column
              carries, above the card so a phone-sized blocked visitor still
              gets the full warning. */}
          {sourceBlocked ? <BlockedSourceNotice className="mb-6 lg:hidden" /> : null}

          {/* The welcome-back card — the auth family's rounded-2xl edge with
              a hairline border (the sign-up/reset card edge), lifted softly
              off the blue canvas. */}
          <section
            aria-label="Sign in"
            className="relative grid w-full overflow-hidden rounded-2xl border border-white/60 bg-white shadow-[0_32px_90px_-28px_rgba(6,42,78,0.5)] lg:min-h-[560px] lg:grid-cols-[1.1fr_1fr] xl:min-h-[620px]"
          >
            {/* Welcome column (lg+) — the RMIS recruitment brand panel;
                swaps to the Security Enforcement Notice when this browser's
                source is blocked. */}
            {sourceBlocked ? (
              <div className="relative z-10 hidden items-center justify-center bg-[#050505] px-10 py-8 lg:flex">
                <div className="w-full max-w-[480px]">
                  <SecurityNoticeCard />
                </div>
              </div>
            ) : (
              <AuthWelcomePanel />
            )}

            {/* Form column — vertically centered like the reference. */}
            <div className="relative z-10 flex flex-col justify-center px-6 py-10 sm:px-12 lg:col-start-2 lg:px-10 lg:py-8 xl:px-14">
              <form onSubmit={submit} noValidate className="flex w-full max-w-[400px] flex-col self-center sm:min-w-[320px]">
                <h1 className="text-[34px] font-extrabold leading-[1.1] tracking-tight text-[#1e2f5e] sm:text-[40px] lg:text-[40px] xl:text-[46px]">
                  <span className="sr-only">Sign in to RMIS — </span>
                  Hello,
                  <br />
                  Welcome back
                </h1>
                <p className="mt-3 text-[15px] leading-relaxed text-[#667085]">
                  Sign in to apply for positions, track your applications, and
                  stay updated at every step of your DOST-MIRDC recruitment
                  journey.
                </p>

                <div className="mt-8 flex flex-col">
                  <UnderlineField
                    id="signin-identifier"
                    label="Username or email"
                    placeholder="Username or email"
                    autoComplete="username"
                    inputMode="email"
                    value={identifier}
                    onValueChange={changeIdentifier}
                    onBlur={() => setTouched((prev) => ({ ...prev, identifier: true }))}
                    error={shownIdentifierError}
                    disabled={status === "loading"}
                  />
                  <div className="mt-3">
                    <UnderlineField
                      id="signin-password"
                      label="Password"
                      type={revealPassword ? "text" : "password"}
                      placeholder="Password"
                      autoComplete="current-password"
                      value={password}
                      onValueChange={changePassword}
                      onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                      error={shownPasswordError}
                      disabled={status === "loading"}
                      trailing={
                        <RevealButton
                          revealed={revealPassword}
                          onToggle={() => setRevealPassword((prev) => !prev)}
                          labelReveal="Show password"
                          labelHide="Hide password"
                          disabled={status === "loading"}
                        />
                      }
                    />
                  </div>
                </div>

                {/* Remember me + Forgot password — the reference's row. */}
                <div className="mt-2 flex items-center justify-between gap-4">
                  <Checkbox
                    id="signin-remember"
                    checked={remember}
                    onCheckedChange={setRemember}
                    label="Remember me"
                    disabled={status === "loading"}
                    className="[&>button[data-state='unchecked']]:border-[#b6c3d8] [&>button[data-state='unchecked']]:bg-[#ffffff] [&>span>span]:text-[15px] [&>span>span]:text-[#5f6c85]"
                  />
                  <button
                    type="button"
                    onClick={() => setForgotOpen(true)}
                    className="rounded text-[15px] font-semibold text-[#1e2f5e] outline-none transition-colors hover:text-[#1591dc] focus-visible:ring-2 focus-visible:ring-[#1591dc]/50"
                  >
                    Forgot password?
                  </button>
                </div>

                {/* Gate-aware Turnstile — invisible (interaction-only) while it
                    auto-solves; occupies zero layout space on the staff door,
                    where it never mounts at all. */}
                {captcha.enabled && captcha.siteKey && (
                  <Turnstile
                    ref={turnstileRef}
                    siteKey={captcha.siteKey}
                    onToken={handleToken}
                    appearance="interaction-only"
                  />
                )}

                {/* Form-level failure — the animated error line, pinned colors
                    so it stays readable on the white card in dark mode too. */}
                <AnimatePresence initial={false}>
                  {formError ? (
                    <motion.p
                      id={formErrorId}
                      role="alert"
                      initial={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.2 }}
                      className="mt-3 rounded-md border border-[#c2553f]/30 bg-[#a8432f]/10 px-3 py-2 text-xs text-[#a8432f]"
                    >
                      {formError}
                    </motion.p>
                  ) : null}
                </AnimatePresence>

                {/* Unverified-applicant 403: the inline OTP verification panel
                    replaces the old resend-only dead end. */}
                {showVerifyGate ? (
                  <div className="mt-4 flex flex-col gap-3 rounded-lg border border-[#dfe7f2] bg-[#f4f8fd] px-4 py-4">
                    <p className="text-xs leading-relaxed text-[#5f6c85]">
                      Enter the 6-digit code we emailed to the address on your
                      account to finish signing in.
                    </p>
                    <OTPInput
                      label="Verification code"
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
                    />
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        disabled={resendVerifyBusy || verifying}
                        className="min-h-[44px] text-sm text-[#0b6fa8] underline underline-offset-2 transition-colors hover:text-[#101828] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Resend verification code
                      </button>
                    </div>
                  </div>
                ) : null}

                <StatefulButton
                  type="submit"
                  size="lg"
                  state={status}
                  loadingText="Signing in"
                  successText="Welcome"
                  errorText={lockoutLeft > 0 ? `Try again in ${lockoutLeft}s` : "Try again"}
                  disabled={lockoutLeft > 0}
                  aria-describedby={formError ? formErrorId : undefined}
                  className="mt-7 w-full bg-[linear-gradient(97deg,#31b0ea_0%,#1591dc_52%,#0d70ab_100%)] bg-no-repeat text-[17px] text-white hover:brightness-110 active:brightness-95"
                >
                  Login
                </StatefulButton>

                <p className="mt-6 text-[15px] text-[#667085]">
                  Don&apos;t have an account?{" "}
                  <button
                    type="button"
                    onClick={() => navigate("signup")}
                    className="rounded font-bold text-[#1e2f5e] outline-none transition-colors hover:text-[#1591dc] focus-visible:ring-2 focus-visible:ring-[#1591dc]/50"
                  >
                    Create your applicant account
                  </button>
                </p>
              </form>
            </div>
          </section>
        </div>
      </main>

      {/* Forgot password dialog (QA 2026-02) */}
      <Dialog
        open={forgotOpen}
        onOpenChange={(o) => {
          setForgotOpen(o);
          if (!o) resetForgot();
        }}
      >
        <DialogContent
          className={`${dialogScroll} rounded-2xl border border-border bg-white sm:max-w-md`}
          ariaLabel="Reset your password"
        >
          <DialogHeader>
            <div className="flex items-center gap-3">
              <IconChip icon={Mail} tone="blue" size={40} iconSize={18} />
              <p className="eyebrow">Account recovery</p>
            </div>
            <DialogTitle className="text-xl font-medium text-foreground">
              Reset your password
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Enter the email address associated with your account, and we&apos;ll send
              you a password reset link. The link expires in 30 minutes.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitForgot} className="flex flex-col gap-5" noValidate>
            <Input
              label="Email address"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.gov.ph"
              leftIcon={<Mail />}
              disabled={forgotBusy}
              value={forgotEmail}
              onChange={setForgotEmail}
              onBlur={() => touchForgot("email")}
              error={shownForgot("email")}
              reserveErrorLine
            />
            <DialogFooter className="gap-2">
              <button type="button" onClick={() => setForgotOpen(false)} className={cancelBtn}>
                Cancel
              </button>
              <StatefulButton
                type="submit"
                size="md"
                state={forgotBusy ? "loading" : "idle"}
                loadingText="Sending"
                className="min-h-[44px] px-5 py-2.5"
              >
                Send reset link
              </StatefulButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
