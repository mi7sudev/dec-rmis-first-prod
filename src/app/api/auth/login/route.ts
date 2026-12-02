// ============================================================================
// RMIS — POST /api/auth/login (public, spec §3.3)
// Body { identifier, password, captchaToken? }. Rate limit keyed IP+identifier
// (5 fails / rolling 15 min → progressive lockout ladder). Turnstile choke-
// point: on the public applicant door the request must carry a fresh captcha
// token (403 otherwise — distinct from 401 invalid credentials). Find user by
// email (case-insensitive) OR username → bcrypt verify. 401 "Invalid
// credentials" + audit LOGIN_FAILED. Blocked → 403 "Account is blocked".
// Task 30-b email-verification gate: an APPLICANT whose account is still
// unconfirmed (registered but the emailed 6-digit OTP never verified) gets
// 403 "Please verify your email first…" + audit LOGIN_UNVERIFIED — the
// password WAS correct, so this is deliberately NOT a recordLoginFailure and
// the lockout ladder is untouched. The sign-in view surfaces a resend
// affordance for this message. Staff from a non-intranet network → 403
// (intranet message) + audit LOGIN_BLOCKED_EXTERNAL. Maintenance lock
// (2026-11-25, door model 2026-11-26): a non-ADMIN credential from the
// PUBLIC door while the gate is closed → 503 MAINTENANCE + audit
// LOGIN_BLOCKED_MAINTENANCE (the employee door and admins pass so the
// operator can always reopen). Success → audit LOGIN_SUCCESS, set session
// cookie.
// ============================================================================

import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { handleApi, ok, ApiError, getClientIp } from "@/lib/api";
import { loginSchema } from "@/lib/validation";
import {
  checkLoginAllowed,
  recordLoginFailure,
  clearLoginFailures,
} from "@/lib/rate-limit";
import { auditLog, userLabelOf } from "@/lib/audit";
import { signSession, setSessionCookie } from "@/lib/jwt";
import { isIntranetRequest, isStaffRole, roleMaySignRemote, STAFF_INTRANET_MESSAGE } from "@/lib/auth";
import { isEmployeeDoor } from "@/lib/net-classify";
import { enforceCaptcha } from "@/lib/turnstile";
import { isMaintenanceOn, MAINTENANCE_LOCKED_MESSAGE } from "@/lib/maintenance";

export const POST = handleApi(async (req: Request) => {
  const body = (await req.json().catch(() => null)) as unknown;
  const { identifier, password, captchaToken } = loginSchema.parse(body);
  const ip = getClientIp(req);
const ua = req.headers.get("user-agent")?.slice(0, 300) || null;

  // 1. Lockout gate (progressive ladder, remembered until a success clears it)
  const gate = checkLoginAllowed(ip, identifier);
  if (!gate.allowed) {
    // Structured signal (machine pass): the sign-in view reads details.code —
    // RATE_LIMITED + the exact remaining seconds — and disables its submit
    // behind a live countdown (user QA 2026-11-25: the error-state "Try
    // again" button was still clickable, so a locked user could spam it).
    throw new ApiError(
      `Too many failed sign-in attempts. Try again in ${gate.retryAfterMinutes ?? 1} minute(s).`,
      429,
      { code: "RATE_LIMITED", retryAfterSeconds: gate.retryAfterSeconds ?? 60 }
    );
  }

  // 1.5 Turnstile chokepoint — public applicant door only (staff gate exempt)
  await enforceCaptcha(req, captchaToken);

  // 2. Find user by email (case-insensitive) OR username
  const id = identifier.trim();
  const user = await db.user.findFirst({
    where: { OR: [{ email: id.toLowerCase() }, { username: id }] },
  });

  // 3. bcrypt verify
  const valid = user ? await bcrypt.compare(password, user.password) : false;
  if (!user || !valid) {
    recordLoginFailure(ip, identifier);
    auditLog({
      userId: user?.id ?? null,
      userLabel: user ? userLabelOf(user) : null,
      userRole: user?.role ?? null,
      action: "LOGIN_FAILED",
      entityType: "user",
      entityId: user?.id ?? null,
      description: `Failed sign-in attempt for "${identifier}"`,
      ipAddress: ip,
      userAgent: ua,
    });
    throw new ApiError("Invalid credentials", 401);
  }

  // 4. Blocked account — checked BEFORE the verification gate so a blocked
  //    account can never masquerade as "please verify your email" (an
  //    unverified+blocked user gets the truthful message, not a verify loop
  //    whose resend silently no-ops). Audited since the state-registry pass —
  //    this was the only silent login refusal (every other failure mode had
  //    a row; the audit trend read the absence as a quiet success).
  if (user.blocked) {
    auditLog({
      userId: user.id,
      userLabel: userLabelOf(user),
      userRole: user.role,
      action: "LOGIN_FAILED",
      entityType: "user",
      entityId: user.id,
      description: "Sign-in blocked: account is disabled",
      ipAddress: ip,
      userAgent: ua,
    });
    throw new ApiError("Account is blocked", 403);
  }

  // 5. Email-verification gate (Task 30-b) — unconfirmed APPLICANT. The
  //    password was CORRECT, so recordLoginFailure is deliberately NOT called
  //    (the lockout ladder is untouched); the sign-in view opens its inline
  //    OTP entry + resend affordance from the STRUCTURED signal —
  //    details.code === "EMAIL_NOT_VERIFIED" (machine pass 2026-11-18) —
  //    with the 403 message kept as the human-readable twin. Works for
  //    username sign-ins too — the verify/resend endpoints resolve the
  //    identifier to the account's address server-side.
  const role = user.role;
  if (role === "APPLICANT" && !user.confirmed) {
    auditLog({
      userId: user.id,
      userLabel: userLabelOf(user),
      userRole: role,
      action: "LOGIN_UNVERIFIED",
      entityType: "user",
      entityId: user.id,
      description: "Sign-in blocked: email not yet verified",
      ipAddress: ip,
      userAgent: ua,
    });
    throw new ApiError(
      "Please verify your email first — we sent a 6-digit code to your inbox.",
      403,
      { code: "EMAIL_NOT_VERIFIED" }
    );
  }

  // 6. Staff intranet tier (chokepoint 1 of 3) — ADMIN, EVALUATOR and every
  //    dynamic officer role (Task 62); only APPLICANT rides the public door.
  //    The remote door (2026-11-25): a dynamic role whose checklist carries
  //    access.remote may sign in from a public network — the flag is read
  //    from the live Role row; the built-in tiers never carry it.
  const offIntranet = isStaffRole(role) && !isIntranetRequest(req);
  if (offIntranet && !(await roleMaySignRemote(role))) {
    auditLog({
      userId: user.id,
      userLabel: userLabelOf(user),
      userRole: role,
      action: "LOGIN_BLOCKED_EXTERNAL",
      entityType: "user",
      entityId: user.id,
      description: "Staff sign-in blocked from a non-intranet network",
      ipAddress: ip,
      userAgent: ua,
    });
    throw new ApiError(STAFF_INTRANET_MESSAGE, 403);
  }

  // 6.5 Maintenance lock (2026-11-25; door model 2026-11-26) — while the
  //     admin's gate is closed, every non-ADMIN credential from the PUBLIC
  //     door stops here. The EMPLOYEE door (intranet / loopback) is exempt:
  //     administrators and evaluators keep signing in there and the operator
  //     can always reach the switch that reopens (user direction: "the admin
  //     and evaluator are on the intranet … so the admin can still login").
  //     Positioned AFTER bcrypt verification so the audit row is truthful (a
  //     correct password was presented) and the lockout ladder stays
  //     untouched — the same semantics as the verification gate above;
  //     recordLoginFailure is deliberately NOT called. The ADMIN tier passes
  //     everywhere: the operator who closed the doors must always be able to
  //     reopen them. The rest of the API surface is already 503ing behind
  //     the handleApi chokepoint (lib/maintenance.ts).
  if (role !== "ADMIN" && !isEmployeeDoor(req) && (await isMaintenanceOn())) {
    auditLog({
      userId: user.id,
      userLabel: userLabelOf(user),
      userRole: role,
      action: "LOGIN_BLOCKED_MAINTENANCE",
      entityType: "user",
      entityId: user.id,
      description: "Sign-in blocked: system under maintenance (public door)",
      ipAddress: ip,
      userAgent: ua,
    });
    throw new ApiError(MAINTENANCE_LOCKED_MESSAGE, 503, { code: "MAINTENANCE" });
  }

  // 7. Success
  clearLoginFailures(ip, identifier);
  const name =
    [user.firstName, user.lastName].filter((v): v is string => !!v).join(" ") ||
    user.username;
  const token = await signSession({ id: user.id, email: user.email, name, role });
  await setSessionCookie(req, token);
  auditLog({
    userId: user.id,
    userLabel: userLabelOf(user),
    userRole: role,
    action: "LOGIN_SUCCESS",
    entityType: "user",
    entityId: user.id,
    // Remote door visibility (2026-11-25): a public-network sign-in through
    // the access.remote exception says so on the immutable trail — the owner
    // monitoring from home sees their own door-openings next to everyone
    // else's, and anything UNEXPECTED wearing the same shape stands out.
    description: offIntranet
      ? `Signed in — remote access from a public network (${ip})`
      : "Signed in",
    ipAddress: ip,
    userAgent: ua,
  });

  return ok({
    id: user.id,
    email: user.email,
    username: user.username,
    role,
    firstName: user.firstName,
    lastName: user.lastName,
  });
});
