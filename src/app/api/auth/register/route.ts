// ============================================================================
// RMIS — POST /api/auth/register (public, spec §3.4)
// Rate limit 5/IP/hour → 429. Turnstile chokepoint: the public applicant door
// must present a fresh captcha token (403 otherwise). Body { email, firstName,
// lastName, password, captchaToken? }. Duplicate email → 409. ONE
// $transaction: user (bcrypt cost 10, role APPLICANT, auto-username = email
// local part with numeric-suffix dedupe) + applicant row (firstName/lastName/
// emailAddress copied, isProfileComplete false). 201 → { id, email, role,
// applicantId }.
// Task 30-b: the user is created CONFIRMED FALSE — the emailed 6-digit OTP
// gates the first sign-in (see login route). Once the $transaction commits,
// the first code is issued and emailed FIRE-AND-FORGET: the notification
// middleware can take up to 15s, so the 201 response must not block on it
// (sendEmail never throws; any failure lands in email_logs).
// ============================================================================

import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { handleApi, ok, ApiError, getClientIp } from "@/lib/api";
import { registerSchema, passwordIdentityViolation } from "@/lib/validation";
import { enforceRateLimit } from "@/lib/rate-limit";
import { enforceCaptcha } from "@/lib/turnstile";
import { issueOtp } from "@/lib/otp";
import { sendEmail, emailOtpCode } from "@/lib/notify";

export const POST = handleApi(async (req: Request) => {
  const ip = getClientIp(req);
  enforceRateLimit(`register:${ip}`, 5, 3600000, "Too many registration attempts.");

  const body = (await req.json().catch(() => null)) as unknown;
  const parsed = registerSchema.parse(body);
  await enforceCaptcha(req, parsed.captchaToken);
  const email = parsed.email.toLowerCase();

  // Guessability law — the auto-derived username IS the email local part, so
  // the email identity covers both sides of the password≈username mistake.
  const identityHit = passwordIdentityViolation(parsed.password, { email });
  if (identityHit) throw new ApiError(identityHit, 400);

  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    throw new ApiError("An account with this email already exists", 409);
  }

  // Auto-username from the email local part, numeric suffix when taken.
  const local = (email.split("@")[0] || "user").replace(/[^a-zA-Z0-9._-]/g, "") || "user";
  let username = local;
  let suffix = 1;
  while (await db.user.findUnique({ where: { username }, select: { id: true } })) {
    username = `${local}${suffix}`;
    suffix += 1;
  }

  const passwordHash = await bcrypt.hash(parsed.password, 10);

  const { user, applicant } = await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        username,
        email,
        password: passwordHash,
        role: "APPLICANT",
        firstName: parsed.firstName,
        lastName: parsed.lastName,
        blocked: false,
        // OTP gates first login (Task 30-b): unconfirmed until the emailed
        // 6-digit code verifies. Seed + admin-created accounts keep the
        // schema default confirmed:true.
        confirmed: false,
      },
    });
    const applicant = await tx.applicant.create({
      data: {
        userId: user.id,
        firstName: parsed.firstName,
        lastName: parsed.lastName,
        emailAddress: email,
        isProfileComplete: false,
      },
    });
    return { user, applicant };
  });

  // ── Email verification (Task 30-b) — after the transaction commits. Issue
  // the first 6-digit code, then dispatch the email fire-and-forget: the
  // middleware can take 15s and the 201/OTP step must not block on it
  // (sendEmail never throws — a provider outage cannot break registration).
  // relatedId deliberately omitted: EmailLog.relatedId is an Int (applicant
  // ids) while user ids are cuid strings — type-only tagging, like
  // forgot-password.
  const { code } = await issueOtp(email, "SIGNUP");
  void sendEmail({
    to: email,
    ...emailOtpCode(parsed.firstName, code, 10),
    relatedType: "otp_signup",
  });

  return ok(
    {
      id: user.id,
      email: user.email,
      role: "APPLICANT",
      applicantId: applicant.id,
    },
    201
  );
});
