"use client";

// ============================================================================
// RMIS — Account Settings (Task 35). The dedicated personal-settings page
// reached from the mobile Settings tab (HOME · JOBS · PROFILE · SETTINGS)
// and the desktop rail's account menu.
// Task 36 — the Change password and Help & support cards became collapsible.
// Task 37 — the PROFILE PHOTO card joined the top of this page for APPLICANT
//           accounts (optional furniture, not a PDS form field — the profile
//           page no longer mounts it). The upload is the official ReUI avatar
//           block (views/profile/profile-photo-card.tsx on @reui/c-file-upload-2),
//           applying instantly through the same document pipeline (POST
//           /api/applicant/documents, category=PROFILE_PICTURE). Hidden from
//           ADMIN/EVALUATOR: staff identities carry no applicant profile.
// Task 38 (per user) — the page now wears the official ReUI accordion block
//           (@reui/c-accordion-6): stacked rounded items, each trigger an icon
//           chip in a muted square + semibold title, single-open behavior
//           (radix `type="single" collapsible` — the canonical form of the
//           pattern's `multiple={false}`), content indented under the title
//           (pl-11 at sm+, full-width on phones). Items:
//             1. Profile photo (APPLICANT only)
//             2. Appearance — dark/light segmented control
//             3. Security — change password (login-grade re-verification)
//             4. Help & support — the frontpage Contact inquiry flow + the
//                official MIRDC HR channel rows
// Task 40 (user QA) — enterprise copy pass: the conversational card
//           subtitles ("Optional" badge, headshot one-liner, HR-queue
//           phrasing, business-hours note) were replaced with formal,
//           institutional language across every section.
//           Sign out stays a standalone card BELOW the accordion: a destructive
//           action belongs in plain sight, not behind a disclosure.
// Task 43 (per user) — the block re-skins onto the ReUI accordion-7 pattern
//           (@reui/c-accordion-7): the four sections live as borderless
//           accordion items inside ONE Frame › stacked FramePanels rung — the
//           muted frame container supplies the chrome and the panels merge
//           into a single card stack (shared radii, no inter-panel gaps).
//           The trigger keeps the pattern's tight px-1 py-1 with the icon
//           chip + semibold title; the controlled single-open radix root and
//           the role-dependent default section survive from Task 38. The
//           responsive content indent (ps-11 at sm+, full width on phones)
//           also survives — these sections carry real forms, and phones need
//           the width — while the Sign out card stays a standalone block
//           below the frame.
// 2026-11-24 — enterprise-minimal alignment pass (icon-chip triggers, token type steps, shared ghost buttons, mobile error-line collapse).
// 2026-11-24 (batch 2-e) — presentation-consistency pass: the Sign out block
//           sits on the sanctioned borderless cloud card (dlg-card — the
//           surface IS the elevation), the HR channel rows are quiet hairline
//           ledger rows inside their panel (no card-in-card, no shadow), the
//           business-hours note uses the shared NoteBanner, and the
//           destructive confirm wears the shared alertBadAction recipe. Zero
//           handler/state changes.
// ============================================================================

import { useCallback, useEffect, useRef, useState, type ComponentType, type FormEvent } from "react";
import {
  Camera,
  LifeBuoy,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Moon,
  Phone,
  Sun,
  Tag,
  User,
} from "lucide-react";
import { EmptyState, NoteBanner, PageHeader, IconChip, SegmentedControl } from "@/components/ui/shell";
import { alertBadAction, ghostBadBtn, ghostBtn } from "@/components/ui/buttons";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Input } from "@/components/motion/input";
import { StatefulButton } from "@/components/motion/button/stateful";
import { Textarea } from "@/components/forms/textarea";
import { isEmailShape, useAuthErrors } from "@/components/forms/field-errors";
import { useSession } from "@/components/session-provider";
import { useTheme } from "@/lib/theme";
import { apiFetch, errorMessage } from "@/lib/client";
import { passwordIdentityViolation } from "@/lib/validation";
import { toast } from "@/lib/toast";
import { displayNameOf, performSignOut } from "@/components/shell/nav-rail";
import { ProfilePhotoCard } from "@/components/views/profile/profile-photo-card";
import type { ApplicantProfile } from "@/components/views/profile/section-types";
import {
  BEUI_FIELD_FILL,
  BEUI_FORM_FOOTER,
  BEUI_MOBILE_ERROR_LINE,
} from "./profile/beui-form";

type Status = "idle" | "busy" | "success";

/**
 * Task 43 — one ReUI accordion-7 section: a FramePanel card inside the page's
 * Frame stacked container (the frame supplies the muted chrome and merges the
 * rungs), holding a borderless accordion item whose trigger is the icon chip
 * (muted rounded square, size-8) + semibold title at the pattern's tight
 * px-1 py-1. The description is optional (Task 40: the photo section renders
 * none). Content sits indented to the title's text edge at sm+ (ps-11 = 32px
 * chip + 12px gap) and full-width on phones — the sections carry real forms;
 * `indent={false}` lets centered bodies (the photo card) center within the
 * panel instead.
 */
function SettingsSection({
  value,
  icon,
  title,
  description,
  indent = true,
  children,
}: {
  value: string;
  icon: ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  indent?: boolean;
  children: React.ReactNode;
}) {
  return (
    <FramePanel>
      <AccordionItem
        value={value}
        className="border-none bg-transparent **:data-[slot=accordion-content]:p-0!"
      >
        <AccordionTrigger className="items-center px-1 py-1 font-semibold hover:no-underline">
          <div className="flex items-center gap-3">
            <IconChip icon={icon} tone="slate" size={32} />
            <span>{title}</span>
          </div>
        </AccordionTrigger>
        <AccordionContent className="text-stone p-0 ps-1!">
          <div className={indent ? "pe-2 ps-0 sm:ps-11" : undefined}>
            {description && <p className="pt-1.5 text-sm leading-relaxed">{description}</p>}
            {children}
          </div>
        </AccordionContent>
      </AccordionItem>
    </FramePanel>
  );
}

// MOM 2026-10-13 — approved contact details.
const SUPPORT_CHANNELS = [
  {
    icon: Phone,
    label: "Call us",
    value: "8837-0431 loc. 440/441",
    href: "tel:+63288370431,440",
  },
  {
    icon: Mail,
    label: "Email us",
    value: "recruitment@mirdc.dost.gov.ph",
    href: "mailto:recruitment@mirdc.dost.gov.ph",
  },
  {
    icon: MapPin,
    label: "Visit us",
    value: "MIRDC Compound, Gen. Santos Ave. Bicutan 1631, City of Taguig, Metro Manila 1631, Philippines",
  },
];

export default function AccountSettings() {
  const { user, refresh } = useSession();
  const { theme, setTheme } = useTheme();

  // ── Accordion state (Task 38) ──────────────────────────────────────────────
  // Radix single accordion, controlled so the DEFAULT open section can depend
  // on the role once the session resolves (applicants open on their photo,
  // staff on appearance) while clicks behave uncontrolled after that.
  const [openSection, setOpenSection] = useState<string>("");
  const bootstrapped = useRef(false);
  const isApplicant = user?.role === "APPLICANT";
  useEffect(() => {
    if (!user || bootstrapped.current) return;
    bootstrapped.current = true;
    setOpenSection(isApplicant ? "photo" : "appearance");
  }, [user, isApplicant]);

  // ── Profile photo (Task 37 — applicant accounts only) ───────────────────
  // The card reads server truth (avatarUrl/avatarDocId off the profile GET)
  // and reconciles every surface through this reload: profile refetch + a
  // silent session refresh (the nav-rail/mobile-bar avatar reads the
  // session). A failed load renders the card's empty state — the photo is
  // optional, so the page never blocks on it.
  const [applicantProfile, setApplicantProfile] = useState<ApplicantProfile | null>(null);
  useEffect(() => {
    if (!isApplicant) return;
    let cancelled = false;
    void (async () => {
      try {
        const p = await apiFetch<ApplicantProfile>("/api/applicant/profile");
        if (!cancelled) setApplicantProfile(p);
      } catch {
        // Optional furniture — the empty upload state is a fine fallback.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isApplicant]);
  const reloadPhoto = useCallback(async () => {
    try {
      setApplicantProfile(await apiFetch<ApplicantProfile>("/api/applicant/profile"));
    } catch {
      // keep the last known profile; the card surfaces its own errors
    }
    void refresh();
  }, [refresh]);

  // ── Change password (official auth-exact lifecycle) ──────────────────────
  const [status, setStatus] = useState<Status>("idle");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  // Server verdict for the current-password check (login-grade, server side);
  // rendered on the current field and cleared the moment it is edited.
  const [serverError, setServerError] = useState<string | undefined>(undefined);

  const rules = {
    current: !currentPassword
      ? "Enter your current password."
      : undefined,
    next: !newPassword
      ? "Enter a new password."
      : newPassword.length < 6
        ? "Password must be at least 6 characters."
        : newPassword === currentPassword
          ? "New password must be different from your current password."
          : // Same law the server enforces on the write — surface it early
            // with the session's own identity (username + email).
            (passwordIdentityViolation(newPassword, {
              username: user?.username,
              email: user?.email,
            }) ?? undefined),
    confirm: !confirmPassword
      ? "Confirm your new password."
      : confirmPassword !== newPassword
        ? "Passwords do not match."
        : undefined,
  };
  const { shown, touch, touchAll, reset, hasGaps } = useAuthErrors(rules);

  const submitPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setServerError(undefined);
    touchAll();
    if (hasGaps || status === "busy") return;
    setStatus("busy");
    try {
      await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: { currentPassword, newPassword },
      });
      setStatus("success");
      toast.success("Password updated", {
        description: "Use your new password on your next sign-in.",
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      reset();
      setTimeout(() => setStatus("idle"), 2400);
    } catch (err) {
      setStatus("idle");
      const message = errorMessage(err, "Could not update the password.");
      // The failed current-password check lands on its own field (reward
      // early: editing it clears the verdict) — other failures toast.
      if (/current password/i.test(message)) {
        setServerError(message);
        touch("current");
      } else {
        toast.error("Password not updated", { description: message });
      }
    }
  };

  // ── Help & support — inquiry form (the frontpage Contact page flow) ──────
  // Signed in, so the identity fields start prefilled from the session; the
  // submission goes to the SAME public endpoint the Contact page uses, so
  // the message lands in Settings → Contact Requests for BOTH the HR team
  // (EVALUATOR) and administrators (ADMIN).
  const [inqStatus, setInqStatus] = useState<"idle" | "busy" | "sent">("idle");
  const [inqName, setInqName] = useState(() => (user ? displayNameOf(user) : ""));
  const [inqEmail, setInqEmail] = useState(() => user?.email ?? "");
  const [inqSubject, setInqSubject] = useState("");
  const [inqMessage, setInqMessage] = useState("");
  // Sign-out confirm gate — the destructive door (see the Sign out section below).
  const [signOutOpen, setSignOutOpen] = useState(false);

  const inquiryRules = {
    name: !inqName.trim() ? "Enter your full name." : undefined,
    email: !inqEmail.trim()
      ? "Enter your email address."
      : !isEmailShape(inqEmail.trim())
        ? "Enter a valid email address."
        : undefined,
    subject: !inqSubject.trim() ? "Enter a subject." : undefined,
    message: !inqMessage.trim() ? "Enter your message." : undefined,
  };
  const inquiry = useAuthErrors(inquiryRules);

  const submitInquiry = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    inquiry.touchAll();
    if (Object.values(inquiryRules).some(Boolean) || inqStatus === "busy") return;
    setInqStatus("busy");
    try {
      const res = await apiFetch<{ submitted: boolean; message: string }>("/api/contact", {
        method: "POST",
        body: {
          name: inqName.trim(),
          email: inqEmail.trim(),
          subject: inqSubject.trim(),
          message: inqMessage.trim(),
        },
      });
      if (res.submitted) {
        setInqStatus("sent");
        toast.success("Inquiry sent", { description: res.message });
      } else {
        setInqStatus("idle");
        toast.error(res.message || "Could not send your inquiry");
      }
    } catch (err) {
      setInqStatus("idle");
      toast.error(errorMessage(err, "Could not send your inquiry"));
    }
  };

  // "Send another inquiry" — reset subject/message (identity keeps its
  // prefill), reveal the form again.
  const resetInquiry = () => {
    setInqStatus("idle");
    setInqSubject("");
    setInqMessage("");
    inquiry.reset();
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        eyebrow="Settings"
        title="Account Settings"
        description={
          isApplicant
            ? "Manage your profile photo, display preferences, account security, and support options."
            : "Manage your display preferences, account security, and support options."
        }
      />

      {/* Task 43 — the ReUI accordion-7 block (@reui/c-accordion-7): ONE
          Frame (muted container) whose stacked FramePanels each carry a
          borderless accordion section — the panels merge into a single card
          rung (shared radii, no inter-panel gaps). The single-open controlled
          radix root survives from Task 38 (role-dependent default: applicants
          open on their photo, staff on appearance) even though the panels now
          nest the items. Content unmounts while closed (radix default), so
          the forms mount fresh on expand — same lifecycle as before. */}
      <Accordion
        type="single"
        collapsible
        value={openSection}
        onValueChange={setOpenSection}
        className="border-none"
      >
        <Frame stacked spacing="sm">
          {isApplicant && (
            <SettingsSection
              value="photo"
              icon={Camera}
              title="Profile photo"
              indent={false}
            >
              <div className="flex justify-center pt-4">
                <ProfilePhotoCard
                  profile={applicantProfile}
                  displayName={user ? displayNameOf(user) : ""}
                  onUpdated={reloadPhoto}
                />
              </div>
            </SettingsSection>
          )}

          {/* Appearance — dark/light segmented control */}
          <SettingsSection
            value="appearance"
            icon={Sun}
            title="Appearance"
            description="Select the display theme applied to RMIS on this device."
          >
            <div className="flex items-center justify-between gap-4 pt-4">
              <SegmentedControl
                ariaLabel="Color theme"
                value={theme}
                onChange={(next) => setTheme(next)}
                options={[
                  { value: "light", label: "Light", icon: Sun },
                  { value: "dark", label: "Dark", icon: Moon },
                ]}
              />
              <p className="hidden text-xs text-stone sm:block" aria-live="polite">
                {theme === "dark" ? "Dark theme enabled" : "Light theme enabled"}
              </p>
            </div>
          </SettingsSection>

          {/* Security — change password (login-grade re-verification) */}
          <SettingsSection
            value="security"
            icon={Lock}
            title="Security"
            description={
              user
                ? `Updating the password for ${user.email}. Your current password is required.`
                : "Change your password. Your current password is required."
            }
          >
            <form onSubmit={submitPassword} className="flex flex-col gap-1 pt-4" noValidate>
              <Input
                id="current-password"
                label="Current password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(v) => {
                  setCurrentPassword(v);
                  setServerError(undefined);
                }}
                onBlur={() => touch("current")}
                placeholder="Enter your current password"
                error={serverError ?? shown("current")}
                reserveErrorLine
                classNames={{ field: BEUI_FIELD_FILL, errorLine: BEUI_MOBILE_ERROR_LINE }}
              />
              <Input
                id="new-password"
                label="New password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={setNewPassword}
                onBlur={() => touch("next")}
                placeholder="At least 6 characters"
                error={shown("next")}
                reserveErrorLine
                classNames={{ field: BEUI_FIELD_FILL, errorLine: BEUI_MOBILE_ERROR_LINE }}
              />
              <Input
                id="confirm-password"
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                onBlur={() => touch("confirm")}
                placeholder="Re-enter your new password"
                error={shown("confirm")}
                reserveErrorLine
                classNames={{ field: BEUI_FIELD_FILL, errorLine: BEUI_MOBILE_ERROR_LINE }}
              />
              <StatefulButton
                type="submit"
                size="lg"
                state={status === "busy" ? "loading" : status === "success" ? "success" : "idle"}
                loadingText="Updating"
                successText="Password updated"
                className="mt-4 w-full"
              >
                Update password
              </StatefulButton>
              <p className={BEUI_FORM_FOOTER}>
                Changed passwords apply on your next sign-in.
              </p>
            </form>
          </SettingsSection>

          {/* Help & support — the functional inquiry form mirrors the frontpage
              Contact page: same fields, same official error timing, same
              endpoint. HR (EVALUATOR) and ADMIN both read the submission in
              Settings → Contact Requests. */}
          <SettingsSection
            value="support"
            icon={LifeBuoy}
            title="Help & support"
            description="Direct inquiries to the MIRDC Human Resources team or reach the office through the official channels listed below."
          >
            <div className="pt-4">
              {inqStatus === "sent" ? (
                // The shared success state — the ONE recipe instead of a
                // hand-rolled confirmation block.
                <EmptyState
                  icon={LifeBuoy}
                  tone="blue"
                  title="Inquiry received"
                  description="Your inquiry has been submitted. The Human Resources team will respond to the email address you provided."
                  action={
                    <button type="button" onClick={resetInquiry} className={ghostBtn}>
                      Send another inquiry
                    </button>
                  }
                />
              ) : (
                <form onSubmit={submitInquiry} className="flex w-full flex-col gap-4" noValidate>
                  <Input
                    id="support-name"
                    label="Full name"
                    autoComplete="name"
                    value={inqName}
                    onChange={setInqName}
                    onBlur={() => inquiry.touch("name")}
                    placeholder="Your full name"
                    leftIcon={<User />}
                    maxLength={120}
                    error={inquiry.shown("name")}
                    reserveErrorLine
                    classNames={{ field: BEUI_FIELD_FILL, errorLine: BEUI_MOBILE_ERROR_LINE }}
                  />
                  <Input
                    id="support-email"
                    label="Email address"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={inqEmail}
                    onChange={setInqEmail}
                    onBlur={() => inquiry.touch("email")}
                    placeholder="you@example.gov.ph"
                    leftIcon={<Mail />}
                    maxLength={200}
                    error={inquiry.shown("email")}
                    reserveErrorLine
                    classNames={{ field: BEUI_FIELD_FILL, errorLine: BEUI_MOBILE_ERROR_LINE }}
                  />
                  <Input
                    id="support-subject"
                    label="Subject"
                    value={inqSubject}
                    onChange={setInqSubject}
                    onBlur={() => inquiry.touch("subject")}
                    placeholder="e.g. Clarification on my application status"
                    leftIcon={<Tag />}
                    maxLength={200}
                    error={inquiry.shown("subject")}
                    reserveErrorLine
                    classNames={{ field: BEUI_FIELD_FILL, errorLine: BEUI_MOBILE_ERROR_LINE }}
                  />
                  <Textarea
                    id="support-message"
                    label="Message"
                    value={inqMessage}
                    onChange={setInqMessage}
                    onBlur={() => inquiry.touch("message")}
                    placeholder="Type your message here"
                    maxLength={4000}
                    error={inquiry.shown("message")}
                    reserveErrorLine
                    classNames={{ field: BEUI_FIELD_FILL, errorLine: BEUI_MOBILE_ERROR_LINE, textarea: "min-h-[120px]" }}
                  >
                    <p className="px-1 text-xs text-stone">Up to 4,000 characters.</p>
                  </Textarea>
                  <StatefulButton
                    type="submit"
                    size="lg"
                    state={inqStatus === "busy" ? "loading" : "idle"}
                    loadingText="Sending"
                    className="w-full"
                  >
                    Send inquiry
                  </StatefulButton>
                  <p className={BEUI_FORM_FOOTER}>
                    Inquiries are routed to the Human Resources office. Responses are
                    sent to the email address provided.
                  </p>
                </form>
              )}

              {/* Official MIRDC HR channels — quiet hairline ledger rows
                  inside their panel (border-b dividers, last row clean): no
                  card-in-card nesting, no shadow — the FramePanel is the only
                  surface. Chips, texts and link targets are unchanged. */}
              <ul className="flex flex-col">
                {SUPPORT_CHANNELS.map((c) => {
                  const Icon = c.icon;
                  const body = (
                    <>
                      <IconChip icon={Icon} tone="blue" size={40} iconSize={18} />
                      <span className="min-w-0 flex-1">
                        <span className="eyebrow block">{c.label}</span>
                        <span className="mt-0.5 block text-sm font-medium text-foreground">
                          {c.value}
                        </span>
                      </span>
                    </>
                  );
                  return (
                    <li
                      key={c.label}
                      className="flex items-center gap-3.5 border-b border-divider py-3 last:border-0"
                    >
                      {c.href ? (
                        <a
                          href={c.href}
                          className="flex min-w-0 flex-1 items-center gap-3.5 focus-ring"
                        >
                          {body}
                        </a>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-center gap-3.5">
                          {body}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {/* The one quiet-note recipe (NoteBanner) — replaces the
                  hand-rolled icon + paragraph; the LifeBuoy glyph carried no
                  meaning beyond "support", which the label now states. */}
              <NoteBanner label="Support hours">
                For account access concerns, please contact the Human Resources
                office during official business hours, Monday to Friday, 8:00 AM –
                5:00 PM.
              </NoteBanner>
            </div>
          </SettingsSection>
        </Frame>
      </Accordion>

      {/* Session — Sign out: a destructive action stays in plain sight BELOW
          the accordion, never hidden behind a disclosure. The block is the
          sanctioned cloud-card section (dlg-card p-6 — borderless, shadowless;
          the surface IS the elevation), replacing the former bordered
          cloud/60 hybrid card. */}
      <section className="dlg-card p-6" aria-label="Sign out">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-display text-card-heading text-ink">
              Sign out
            </h2>
            <p className="mt-1 text-sm text-stone">
              Ends the current RMIS session on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSignOutOpen(true)}
            className={ghostBadBtn}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </section>

      {/* Sign-out confirm — the one destructive recipe (AlertDialog + the
          shared alertBadAction composite); a session-ending click never fires
          without its door. */}
      <AlertDialog open={signOutOpen} onOpenChange={setSignOutOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out of RMIS?</AlertDialogTitle>
            <AlertDialogDescription>
              This ends the current session on this device.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay signed in</AlertDialogCancel>
            <AlertDialogAction
              className={alertBadAction}
              onClick={(e) => {
                e.preventDefault();
                performSignOut();
              }}
            >
              Sign out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Screen-reader anchor so the security section is findable from the nav. */}
      <span id="account-security" className="sr-only">
        <Lock aria-hidden="true" /> Security settings
      </span>
    </div>
  );
}
