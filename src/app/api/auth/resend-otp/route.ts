// ============================================================================
// RMIS — POST /api/auth/resend-otp (public, Task 30-b; QA 2026-10-22 widen).
// Body { identifier } or the legacy { email } — the identifier is an email OR
// a username (username sign-ins must be able to resend too; the address is
// resolved server-side). Enumeration-safe: a malformed body, an unknown
// identifier, a confirmed account and a blocked account ALL answer the same
// ok({ sent: true }) envelope — only an existing, unconfirmed, unblocked
// APPLICANT actually gets a fresh 6-digit code (issueOtp invalidates the
// previous unconsumed one) emailed via the notification subsystem fire-and-
// forget. Rate limited 3 / IP+identifier / 10 min → 429 ApiError — the ONLY
// error path this route can produce.
// ============================================================================

import { z } from "zod";
import { db } from "@/lib/db";
import { handleApi, ok, getClientIp } from "@/lib/api";
import { enforceRateLimit } from "@/lib/rate-limit";
import { issueOtp } from "@/lib/otp";
import { sendEmail, emailOtpCode } from "@/lib/notify";

const bodySchema = z
  .object({
    identifier: z.string().trim().min(3).max(200).optional(),
    email: z.string().trim().toLowerCase().email().max(200).optional(),
  })
  .refine((v) => Boolean(v.identifier || v.email), {
    message: "identifier or email is required",
  });

export const POST = handleApi(async (req: Request) => {
  const ip = getClientIp(req);
  const body = (await req.json().catch(() => ({}))) as unknown;
  const parsed = bodySchema.safeParse(body);

  // Malformed → the success envelope, no enumeration and no rate-limit spend.
  if (!parsed.success) {
    return ok({ sent: true });
  }
  const id = (parsed.data.identifier ?? parsed.data.email ?? "").trim();

  enforceRateLimit(`otp-resend:${ip}:${id.toLowerCase()}`, 3, 10 * 60 * 1000, "Too many resend requests.", 10);

  const user = await db.user.findFirst({
    where: {
      OR: [{ email: id.toLowerCase() }, { username: id }],
      role: "APPLICANT",
      blocked: false,
      confirmed: false,
    },
    select: { email: true, firstName: true },
  });
  if (user) {
    const { code } = await issueOtp(user.email, "SIGNUP");
    void sendEmail({
      to: user.email,
      ...emailOtpCode(user.firstName?.trim() || "there", code, 10),
      relatedType: "otp_signup",
    });
  }

  // Constant envelope regardless of account existence/state — no enumeration.
  return ok({ sent: true });
});
