"use client";

// ============================================================================
// RMIS — Team & Access (Task 62 — the dynamic-role identity hub)
//
// The admin's ONE destination for people and power:
//   • ACCOUNTS — every staff/officer account: create (name, email, username,
//     password, role), edit (identity, role, password reset), enable/disable,
//     hard-delete. The role dropdown reads the LIVE role registry, so a role
//     invented two minutes ago is immediately assignable.
//   • ROLES — the dynamic-role registry: create a role, tick its capabilities
//     (the checklist is the CAPABILITY_CATALOG), rename, re-scope, delete.
//     The three built-in tiers (Administrator / Evaluator / Applicant) render
//     read-only with their platform-fixed checklists — their behavior is code,
//     so an editable checklist would silently mean nothing.
//
// What the admin does here takes effect SERVER-SIDE immediately (route
// capabilities in lib/capabilities.ts + the role-policy gates) and CLIENT-
// side on the member's next session fetch (nav + view registry). No
// programmer, no redeploy — the system stays scalable without code changes.
//
// Design language: the enterprise grammar the rest of the staff workspace
// speaks — reui Frame shell, DataLedger roster, dialog card anatomy, tinted
// pills, 44px touch targets, max-height scroll areas with the thin scrollbar.
// 2026-11-24: enterprise-minimal alignment pass — PageHeader chrome,
// StatefulButton async submits, NoteBanner notes, dlg-card-plain role cards.
// 2026-11-25 (UI-consistency batch): capability-checklist selection is INK
// (border-foreground/bg-fog — blue stays reserved for commit actions), the
// three destructive confirms share the alertBadAction constant, role-card
// titles take the font-display card-heading step, the two hand-typed meta
// pills consolidate into META_PILL, the accounts person cell rides the
// shared KanbanAvatar, the edit dialog's account-active tile is a white +
// hairline interior tile, and content hints moved to the sanctioned
// stone/ash tones (pebble stays KPI-hint only).
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldCheck, UsersRound } from "lucide-react";
import { toast } from "@/lib/toast";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/motion/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ToolbarSearch } from "@/components/ui/toolbar";
import { StatefulButton } from "@/components/motion/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/motion/select";
import {
  EmptyState, ErrorCard, NoteBanner, PageHeader, SegmentedControl,
  dialogScroll,
} from "@/components/ui/shell";
import { DataLedger, ToolbarCounts } from "@/components/ui/data-ledger";
import { KanbanAvatar } from "@/components/ui/kanban";
import { Skeleton } from "@/components/ui/skeleton";
import type { DataGridFeatures } from "@/components/reui/data-grid/data-grid";
import type { ColumnDef } from "@tanstack/react-table";
import { apiFetch, errorMessage } from "@/lib/client";
import { passwordIdentityViolation } from "@/lib/validation";
import { useSession } from "@/components/session-provider";
import { DIVISIONS, divisionName } from "@/lib/constants";
import { useAuthErrors, isEmailShape } from "@/components/forms/field-errors";
import { CAPABILITY_CATALOG, CAPABILITY_LABELS } from "@/lib/capabilities";
import { pillClass } from "@/lib/status-ui";
import { cn } from "@/lib/utils";
import { alertBadAction, ctaBtn, ghostBtn, iconBtn, iconBtnBad } from "@/components/ui/buttons";
import { Pencil, Trash2, KeyRound } from "lucide-react";

// The ONE meta pill for the roles panel — previously two drifted hand-typed
// recipes (px-2.5/font-medium vs px-2) for the same "Fixed"/"+N more" readout.
const META_PILL = "dlg-pill bg-fog px-2.5 py-0.5 text-[11px] font-medium text-graphite";

// ── Wire shapes ─────────────────────────────────────────────────────────────

export type RoleWire = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  capabilities: string[];
  isSystem: boolean;
  userCount: number;
  createdAt: string;
  updatedAt: string;
};

type UserRow = {
  id: string;
  username: string;
  email: string;
  firstName: string | null;
  middleName?: string | null;
  lastName: string | null;
  role: string;
  // Division-scoped officers (2026-11-25) — shown in the accounts table and
  // edited through the dialogs' division picker (dynamic roles only).
  division?: string | null;
  blocked: boolean;
  confirmed: boolean;
  createdAt: string;
  updatedAt: string;
  applicant?: { id: number; isProfileComplete: boolean } | null;
};

type TeamSection = "accounts" | "roles";

// Temporary password generator for the create-account dialog — 3 readable
// blocks, no ambiguous glyphs (0/O, 1/l/I).
function generatePassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const pick = (n: number) =>
    Array.from({ length: n }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  return `${pick(4)}-${pick(4)}-${pick(4)}`;
}

// ── Page shell ──────────────────────────────────────────────────────────────

export default function TeamAccess() {
  const { user: sessionUser } = useSession();
  const caps = useMemo(() => sessionUser?.capabilities ?? [], [sessionUser]);
  const canUsers = caps.includes("users.manage");
  const canRoles = caps.includes("roles.manage");

  const [section, setSection] = useState<TeamSection>(canUsers ? "accounts" : "roles");
  const [roles, setRoles] = useState<RoleWire[] | null>(null);
  const [rolesError, setRolesError] = useState<string | null>(null);

  const loadRoles = useCallback(async (silent = false) => {
    if (!silent) setRolesError(null);
    try {
      const res = await apiFetch<{ data: RoleWire[] }>("/api/admin/roles");
      setRoles(res.data);
    } catch (e) {
      if (!silent) setRolesError(errorMessage(e, "Failed to load roles"));
    }
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  const sectionOptions = [
    ...(canUsers ? [{ value: "accounts" as const, label: "Accounts", icon: UsersRound }] : []),
    { value: "roles" as const, label: "Roles", icon: ShieldCheck },
  ];

  return (
    <div className="space-y-6">
      {/* Enterprise page header (PageHeader) — shared anatomy across all views;
          the AppShell owns page padding/max-width, no Frame wrapper. */}
      <PageHeader
        eyebrow="Administration"
        title="Team & Access"
        description="Accounts, roles, and the capability checklist each role carries — the system's access control, managed here without code changes."
        actions={
          <SegmentedControl<TeamSection>
            ariaLabel="Team section"
            value={section}
            onChange={setSection}
            options={sectionOptions}
          />
        }
      />

      {!canUsers && !canRoles ? (
        <div className="dlg-card p-6 sm:p-8">
          <EmptyState
            icon={UsersRound}
            title="No directory permissions"
            description="Your role does not carry user or role management. Ask an administrator for the Directory & access capabilities."
          />
        </div>
      ) : (
        <div className="space-y-3">
          {rolesError ? (
            <ErrorCard title="Couldn't load the role registry" description={rolesError} onRetry={() => void loadRoles()} />
          ) : section === "accounts" ? (
            <AccountsPanel roles={roles} canUsers={canUsers} />
          ) : (
            <RolesPanel roles={roles} canRoles={canRoles} onChanged={() => void loadRoles(true)} />
          )}
        </div>
      )}
    </div>
  );
}

// ── Accounts panel ──────────────────────────────────────────────────────────

function AccountsPanel({ roles, canUsers }: { roles: RoleWire[] | null; canUsers: boolean }) {
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserRow | null>(null);
  const [disableTarget, setDisableTarget] = useState<UserRow | null>(null);
  const [hardTarget, setHardTarget] = useState<UserRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoadError(null);
    setSyncing(true);
    try {
      const data = await apiFetch<{ data: UserRow[]; total: number }>("/api/admin/users?page=1&pageSize=1000");
      setRows(data.data);
    } catch (e) {
      if (!silent) setLoadError(errorMessage(e, "Failed to load accounts"));
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const roleNameOf = useCallback(
    (key: string) => roles?.find((r) => r.key === key)?.name ?? key,
    [roles]
  );

  const toggleActive = async (u: UserRow) => {
    if (!u.blocked) {
      setDisableTarget(u); // confirm first
      return;
    }
    setBusyId(u.id);
    try {
      await apiFetch(`/api/admin/users/${u.id}`, { method: "PATCH", body: { isActive: true } });
      toast.success(`${u.username} re-enabled`);
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Action failed"));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDisable = async () => {
    if (!disableTarget) return;
    try {
      await apiFetch(`/api/admin/users/${disableTarget.id}`, { method: "DELETE" });
      toast.success(`${disableTarget.username} disabled`);
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Action failed"));
    }
    setDisableTarget(null);
  };

  const confirmHardDelete = async () => {
    if (!hardTarget) return;
    try {
      await apiFetch(`/api/admin/users/${hardTarget.id}?hard=1`, { method: "DELETE" });
      toast.success(`${hardTarget.username} permanently deleted`);
      await load(true);
    } catch (e) {
      toast.error(errorMessage(e, "Delete failed"));
    }
    setHardTarget(null);
  };

  const list = rows ?? [];
  const filtered = useMemo(() => {
    let out = list;
    const needle = q.trim().toLowerCase();
    if (needle) {
      out = out.filter((u) =>
        [u.username, u.email, u.firstName, u.lastName]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(needle)
      );
    }
    if (roleFilter !== "ALL") out = out.filter((u) => u.role === roleFilter);
    return out;
  }, [list, q, roleFilter]);

  const staffCount = list.filter((u) => u.role !== "APPLICANT").length;
  const activeCount = list.filter((u) => !u.blocked).length;

  const columns = useMemo<ColumnDef<DataGridFeatures, UserRow>[]>(
    () => [
      {
        id: "user",
        header: "Account",
        cell: ({ row }) => {
          const u = row.original;
          const name = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username;
          return (
            <div className="flex items-center gap-3">
              {/* The roster person cell rides the shared KanbanAvatar (the
                  review-queue/candidates ledger grammar) — the accounts wire
                  carries no avatar URL, so the deterministic monogram fill
                  speaks for the row. */}
              <KanbanAvatar name={name} size={32} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink">{name}</p>
                <p className="num truncate text-xs text-stone">
                  {u.email} · @{u.username}
                </p>
              </div>
            </div>
          );
        },
        size: 280,
        enableSorting: false,
        enableHiding: false,
        meta: { skeleton: <Skeleton className="h-8 w-3/4" /> },
      },
      {
        accessorKey: "role",
        header: "Role",
        cell: ({ row }) => (
          <div className="flex min-w-0 flex-col items-start gap-1">
            {/* CSS caps .status-pill at the cell box (globals.css) — the title
                keeps an arbitrary-length custom role name reachable on hover. */}
            <span className={pillClass("neutral")} title={roleNameOf(row.original.role)}>
              {roleNameOf(row.original.role)}
            </span>
            {/* 2026-11-25 officers pass — the account's division scope, so an
                admin can see WHY an officer's views are narrower. */}
            {row.original.division ? (
              <span className="text-xs text-stone">{divisionName(row.original.division)}</span>
            ) : null}
          </div>
        ),
        size: 170,
        enableSorting: false,
        meta: { skeleton: <Skeleton className="h-6 w-24 rounded-full" /> },
      },
      {
        accessorKey: "blocked",
        header: "Active",
        cell: ({ row }) => (
          <Switch
            checked={!row.original.blocked}
            disabled={busyId === row.original.id}
            onCheckedChange={() => void toggleActive(row.original)}
            aria-label={`Toggle ${row.original.username}`}
          />
        ),
        size: 90,
        enableSorting: false,
        meta: { skeleton: <Skeleton className="h-6 w-9 rounded-full" /> },
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => {
          const u = row.original;
          return (
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                className={iconBtn}
                aria-label={`Edit ${u.username}`}
                onClick={() => setEditUser(u)}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={iconBtnBad}
                aria-label={`Delete ${u.username}`}
                onClick={() => setHardTarget(u)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        },
        size: 100,
        enableSorting: false,
        enableHiding: false,
        meta: { skeleton: <Skeleton className="h-8 w-20" /> },
      },
    ],
    [roleNameOf, busyId]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <ToolbarSearch
          value={q}
          onChange={setQ}
          label="Search accounts"
          placeholder="Search name, email or username…"
          widthClassName="w-full sm:max-w-xl sm:flex-1"
        />
        <ToolbarCounts
          ariaLabel="Accounts summary"
          loading={rows === null}
          className="w-full sm:w-auto"
          rows={[
            { label: "Total accounts", value: list.length },
            { label: "Staff & officials", value: staffCount },
            { label: "Active", value: activeCount },
            { label: "Disabled", value: list.length - activeCount },
          ]}
        />
        <Select
          className="w-full shrink-0 sm:ml-auto sm:w-56"
          value={roleFilter}
          onValueChange={(v) => setRoleFilter(v)}
        >
          <SelectTrigger className="min-h-[44px]">
            <span className="sr-only">Role filter</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All roles</SelectItem>
            {(roles ?? []).map((r) => (
              <SelectItem key={r.key} value={r.key}>
                {r.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canUsers ? (
          <button type="button" className={ctaBtn} onClick={() => setCreateOpen(true)}>
            Add account
          </button>
        ) : null}
      </div>

      {loadError ? (
        <ErrorCard title="Couldn't load accounts" description={loadError} onRetry={() => void load()} />
      ) : (
        <DataLedger
          columns={columns}
          data={filtered}
          recordCount={filtered.length}
          isLoading={rows === null}
          syncing={syncing}
          getRowId={(u) => String(u.id)}
          compactHiddenColumnIds={["blocked"]}
          compactPinnedColumnId="user"
          compactColumnSizes={{ user: 210, role: 140 }}
          emptyMessage="No accounts match the current search or filters."
        />
      )}

      <CreateUserDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        roles={roles}
        onCreated={() => void load(true)}
      />
      <EditUserDialog
        user={editUser}
        onClose={() => setEditUser(null)}
        roles={roles}
        onSaved={() => void load(true)}
      />

      {/* Disable = the soft DELETE (blocked=true). Reversible from the switch. */}
      <AlertDialog
        open={disableTarget !== null}
        onOpenChange={(o) => {
          if (!o) setDisableTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disable {disableTarget?.username}?</AlertDialogTitle>
            <AlertDialogDescription>
              The account can no longer sign in until it is re-enabled. Nothing is deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={alertBadAction}
              onClick={(e) => {
                // Keep the dialog open while the mutation resolves (the
                // reference confirm anatomy) — Radix auto-closes otherwise,
                // stranding errors as post-close toasts.
                e.preventDefault();
                void confirmDisable();
              }}
            >
              Disable account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Hard delete — the destructive door, with its own explicit consent. */}
      <AlertDialog
        open={hardTarget !== null}
        onOpenChange={(o) => {
          if (!o) setHardTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently delete {hardTarget?.username}?</AlertDialogTitle>
            <AlertDialogDescription>
              Deleting removes the account and its applicant profile. Prefer disabling unless the
              record must be erased. Type-confirmation is not required — but this cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep account</AlertDialogCancel>
            <AlertDialogAction
              className={alertBadAction}
              onClick={(e) => {
                e.preventDefault(); // hold the dialog open until the delete resolves
                void confirmHardDelete();
              }}
            >
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ── Create account dialog ───────────────────────────────────────────────────

function CreateUserDialog({
  open,
  onOpenChange,
  roles,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  roles: RoleWire[] | null;
  onCreated: () => void;
}) {
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    username: "",
    password: "",
    role: "EVALUATOR",
    division: "",
  });
  const [busy, setBusy] = useState(false);
  // 2026-11-25 officers pass — the division picker shows ONLY for dynamic
  // (custom) roles: scoping honors User.division on non-system roles only
  // (lib/division-scope.ts), so the field would be inert noise otherwise.
  const selectedRole = (roles ?? []).find((r) => r.key === form.role);
  const isDynamicRole = selectedRole ? !selectedRole.isSystem : false;
  // Machine #56 (confirm gate, 2026-11-28) — account creation is an important
  // admin CRUD write: the form validates first, then the gate speaks the plan
  // (who, which role, which scope, temp-password handling) before the POST.
  const [confirmCreate, setConfirmCreate] = useState(false);

  const rules = {
    firstName: form.firstName.trim() ? undefined : "First name is required.",
    lastName: form.lastName.trim() ? undefined : "Last name is required.",
    email: !form.email.trim()
      ? "Email is required."
      : !isEmailShape(form.email.trim())
        ? "Enter a valid email address."
        : undefined,
    username: !form.username.trim()
      ? "Username is required."
      : form.username.trim().length < 3
        ? "Username must be at least 3 characters."
        : undefined,
    password: !form.password
      ? "A temporary password is required."
      : form.password.length < 6
        ? "Password must be at least 6 characters."
        : // The temp password must not be/contain/embed the username or email
          // it is minted for — same law the server enforces on the write.
          (passwordIdentityViolation(form.password, {
            username: form.username,
            email: form.email,
          }) ?? undefined),
    role: form.role ? undefined : "Pick a role.",
  };
  const { shown, touch, touchAll, reset } = useAuthErrors(rules);

  const submit = () => {
    touchAll();
    if (Object.values(rules).some(Boolean)) return;
    setConfirmCreate(true);
  };

  const runCreate = async () => {
    setBusy(true);
    try {
      await apiFetch("/api/admin/users", {
        method: "POST",
        // division "" = all divisions (server normalizes to null); a code
        // rides as-is. Honored only for dynamic roles.
        body: { ...form, division: form.division || undefined, isActive: true },
      });
      toast.success("Account created", {
        description: `${form.firstName} ${form.lastName} can sign in with the temporary password.`,
      });
      onOpenChange(false);
      setForm({ firstName: "", lastName: "", email: "", username: "", password: "", role: "EVALUATOR", division: "" });
      reset();
      onCreated();
    } catch (e) {
      toast.error(errorMessage(e, "Create failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      {/* 2026-11-25 (user): Team & Access dialogs widened to a landscape
          form — the review modal's width grammar, dialed down (2xl) — with
          paired field rows (identity | contact, role | division). */}
      <DialogContent className={`${dialogScroll} rounded-3xl border border-border bg-white sm:max-w-2xl`} ariaLabel="Add account">
        <DialogHeader className="text-left">
          <DialogTitle className="text-xl font-medium text-foreground">Add account</DialogTitle>
          <DialogDescription>
            Staff and officer accounts sign in from the MIRDC intranet. Share the temporary
            password securely — it can be reset any time.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="First name *"
              value={form.firstName}
              onChange={(next) => setForm({ ...form, firstName: next })}
              onBlur={() => touch("firstName")}
              error={shown("firstName")}
              reserveErrorLine
            />
            <Input
              label="Last name *"
              value={form.lastName}
              onChange={(next) => setForm({ ...form, lastName: next })}
              onBlur={() => touch("lastName")}
              error={shown("lastName")}
              reserveErrorLine
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Email *"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={form.email}
              onChange={(next) => setForm({ ...form, email: next })}
              onBlur={() => touch("email")}
              placeholder="name@mirdc.gov.ph"
              error={shown("email")}
              reserveErrorLine
            />
            <Input
              label="Username *"
              value={form.username}
              onChange={(next) => setForm({ ...form, username: next })}
              onBlur={() => touch("username")}
              placeholder="j.dela-cruz"
              error={shown("username")}
              reserveErrorLine
            />
          </div>
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            <div className={cn("space-y-1.5", !isDynamicRole && "sm:col-span-2")}>
              <Label id="create-user-role-label" className="px-1 text-sm font-medium text-foreground">Role *</Label>
            <Select
              value={form.role}
              onValueChange={(v) => setForm({ ...form, role: v })}
            >
              <SelectTrigger aria-labelledby="create-user-role-label" className="min-h-[44px] w-full">
                {/* Deterministic display label — the role's display name, never
                    the raw key (the vendored SelectValue renders raw values
                    when the trigger mounts before its items). */}
                <span className="min-w-0 flex-1 truncate">
                  {(roles ?? []).find((r) => r.key === form.role)?.name ?? form.role}
                </span>
              </SelectTrigger>
              <SelectContent>
                {(roles ?? []).map((r) => (
                  <SelectItem key={r.key} value={r.key}>
                    {r.name}
                    {r.isSystem ? " · built-in" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* Reserved error line — the role error never shifts the layout
                (the official field contract the rest of the dialog speaks). */}
            <p className="min-h-5 px-1 text-xs text-[var(--bad)]" role="alert">
              {shown("role") ?? ""}
            </p>
            <p className="px-1 text-xs text-stone">
              The role decides what this account can do — manage roles on the Roles tab.
            </p>
          </div>
          {isDynamicRole && (
            <div className="space-y-1.5">
              <Label id="create-user-division-label" className="px-1 text-sm font-medium text-foreground">
                Division
              </Label>
              <Select
                value={form.division}
                onValueChange={(v) => setForm({ ...form, division: v })}
              >
                <SelectTrigger aria-labelledby="create-user-division-label" className="min-h-[44px] w-full">
                  <span className="min-w-0 flex-1 truncate">{form.division ? divisionName(form.division) : "All divisions"}</span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All divisions</SelectItem>
                  {DIVISIONS.map((d) => (
                    <SelectItem key={d.code} value={d.code}>
                      {divisionName(d.code)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="px-1 text-xs text-stone">
                Officers in one division see only its postings and the applicants behind them.
                Leave on “All divisions” for agency-wide oversight.
              </p>
            </div>
          )}
          </div>
          <div className="space-y-1.5">
            <Input
              label="Temporary password *"
              value={form.password}
              onChange={(next) => setForm({ ...form, password: next })}
              onBlur={() => touch("password")}
              error={shown("password")}
              reserveErrorLine
              className="num"
            />
            <button
              type="button"
              className={ghostBtn}
              onClick={() => setForm({ ...form, password: generatePassword() })}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Generate
            </button>
          </div>
        </div>
        <DialogFooter>
          <button type="button" className={ghostBtn} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <StatefulButton
            type="button"
            size="md"
            state={busy ? "loading" : "idle"}
            loadingText="Creating"
            className="min-h-[44px] px-5 py-2.5"
            onClick={() => void submit()}
          >
            Create account
          </StatefulButton>
        </DialogFooter>
        {/* The confirm gate (machine #57) — speaks the plan (who, role,
            scope, temp-password handling) before the account POST fires. */}
        <ConfirmDialog
          request={confirmCreate ? {
            title: "Create this account?",
            tone: "ok",
            description: (
              <>
                The account is created immediately and can sign in from the MIRDC intranet with the temporary password.
                Share that password through a secure channel — it can be reset any time from this page.
              </>
            ),
            facts: [
              { label: "Name", value: `${form.firstName.trim()} ${form.lastName.trim()}`.trim() },
              { label: "Email", value: form.email.trim() },
              { label: "Username", value: <span className="num">@{form.username.trim()}</span> },
              { label: "Role", value: selectedRole?.name ?? form.role },
              { label: "Scope", value: isDynamicRole && form.division ? divisionName(form.division) : "All divisions" },
            ],
            confirmLabel: "Create account",
          } : null}
          onClose={() => setConfirmCreate(false)}
          onConfirm={() => void runCreate()}
        />
      </DialogContent>
    </Dialog>
  );
}

// ── Edit account dialog ─────────────────────────────────────────────────────

function EditUserDialog({
  user,
  onClose,
  roles,
  onSaved,
}: {
  user: UserRow | null;
  onClose: () => void;
  roles: RoleWire[] | null;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", username: "", role: "", isActive: true, password: "", division: "" });
  const [busy, setBusy] = useState(false);
  // 2026-11-25 officers pass — the division picker shows ONLY for dynamic
  // (custom) roles, same contract as the create dialog.
  const selectedRole = (roles ?? []).find((r) => r.key === form.role);
  const isDynamicRole = selectedRole ? !selectedRole.isSystem : false;
  // Machine #56 (confirm gate, 2026-11-28) — account edits and password
  // resets are important admin CRUD writes: validate first, then the gate
  // speaks the plan (role swaps and password-reset consequences included)
  // before the PATCH fires.
  const [confirmSave, setConfirmSave] = useState(false);
  const roleChanged = user != null && form.role !== "" && form.role !== user.role;
  const resettingPassword = form.password !== "";

  useEffect(() => {
    if (user) {
      setForm({
        firstName: user.firstName ?? "",
        lastName: user.lastName ?? "",
        email: user.email,
        username: user.username,
        role: user.role,
        isActive: !user.blocked,
        password: "",
        division: user.division ?? "",
      });
    }
  }, [user]);

  const rules = {
    firstName: form.firstName.trim() ? undefined : "First name is required.",
    lastName: form.lastName.trim() ? undefined : "Last name is required.",
    email: !form.email.trim()
      ? "Email is required."
      : !isEmailShape(form.email.trim())
        ? "Enter a valid email address."
        : undefined,
    username: !form.username.trim()
      ? "Username is required."
      : form.username.trim().length < 3
        ? "Username must be at least 3 characters."
        : undefined,
    password: form.password === ""
      ? undefined
      : form.password.length < 6
        ? "New password must be at least 6 characters."
        : // Optional reset still obeys the guessability law against the
          // identity this edit produces (form fields or the user's current).
          (passwordIdentityViolation(form.password, {
            username: form.username || user?.username,
            email: form.email || user?.email,
          }) ?? undefined),
  };
  const { shown, touch, touchAll, reset } = useAuthErrors(rules);

  const submit = () => {
    if (!user) return;
    touchAll();
    if (Object.values(rules).some(Boolean)) return;
    setConfirmSave(true);
  };

  const runEdit = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        username: form.username.trim(),
        role: form.role,
        isActive: form.isActive,
        // "" = all divisions (explicit null clears the column server-side).
        division: form.division || null,
      };
      if (form.password) body.password = form.password;
      await apiFetch(`/api/admin/users/${user.id}`, { method: "PATCH", body });
      toast.success("Account updated");
      onClose();
      reset();
      onSaved();
    } catch (e) {
      toast.error(errorMessage(e, "Update failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={user !== null}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
          reset();
        }
      }}
    >
      {/* 2026-11-25 (user): landscape form — same width grammar as Add account. */}
      <DialogContent className={`${dialogScroll} rounded-3xl border border-border bg-white sm:max-w-2xl`} ariaLabel={user ? `Edit @${user.username}` : "Edit account"}>
        <DialogHeader className="text-left">
          <DialogTitle className="text-xl font-medium text-foreground">
            {user ? `Edit @${user.username}` : "Edit account"}
          </DialogTitle>
          <DialogDescription>
            Changes take effect at the member&apos;s next sign-in or session refresh.
          </DialogDescription>
        </DialogHeader>
        {user ? (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="First name *"
                value={form.firstName}
                onChange={(next) => setForm({ ...form, firstName: next })}
                onBlur={() => touch("firstName")}
                error={shown("firstName")}
                reserveErrorLine
              />
              <Input
                label="Last name *"
                value={form.lastName}
                onChange={(next) => setForm({ ...form, lastName: next })}
                onBlur={() => touch("lastName")}
                error={shown("lastName")}
                reserveErrorLine
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Email *"
                type="email"
                inputMode="email"
                value={form.email}
                onChange={(next) => setForm({ ...form, email: next })}
                onBlur={() => touch("email")}
                error={shown("email")}
                reserveErrorLine
              />
              <Input
                label="Username *"
                value={form.username}
                onChange={(next) => setForm({ ...form, username: next })}
                onBlur={() => touch("username")}
                error={shown("username")}
                reserveErrorLine
              />
            </div>
            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
              <div className={cn("space-y-1.5", !isDynamicRole && "sm:col-span-2")}>
                <Label id="edit-user-role-label" className="px-1 text-sm font-medium text-foreground">Role *</Label>
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                <SelectTrigger aria-labelledby="edit-user-role-label" className="min-h-[44px] w-full">
                  <span className="min-w-0 flex-1 truncate">
                    {(roles ?? []).find((r) => r.key === form.role)?.name ?? form.role}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {(roles ?? []).map((r) => (
                    <SelectItem key={r.key} value={r.key}>
                      {r.name}
                      {r.isSystem ? " · built-in" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {isDynamicRole && (
              <div className="space-y-1.5">
                <Label id="edit-user-division-label" className="px-1 text-sm font-medium text-foreground">
                  Division
                </Label>
                <Select
                  value={form.division}
                  onValueChange={(v) => setForm({ ...form, division: v })}
                >
                  <SelectTrigger aria-labelledby="edit-user-division-label" className="min-h-[44px] w-full">
                    <span className="min-w-0 flex-1 truncate">{form.division ? divisionName(form.division) : "All divisions"}</span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">All divisions</SelectItem>
                    {DIVISIONS.map((d) => (
                      <SelectItem key={d.code} value={d.code}>
                        {divisionName(d.code)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="px-1 text-xs text-stone">
                  Officers in one division see only its postings and the applicants behind them.
                  Leave on “All divisions” for agency-wide oversight.
                </p>
              </div>
            )}
            </div>
            <div className="space-y-1.5">
              <Input
                label="Set a new password"
                type="text"
                value={form.password}
                onChange={(next) => setForm({ ...form, password: next })}
                onBlur={() => touch("password")}
                placeholder="Leave blank to keep the current password"
                error={shown("password")}
                reserveErrorLine
                className="num"
              />
              <button
                type="button"
                className={ghostBtn}
                onClick={() => setForm({ ...form, password: generatePassword() })}
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Generate
              </button>
            </div>
            {/* Interior tile on the white dialog — white + hairline (the
                contact-requests modal's tile recipe), not a cloud tint
                stacked on the dialog surface. */}
            <div className="flex items-center justify-between rounded-xl border border-border bg-white px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-ink">Account active</p>
                <p className="text-xs text-stone">Disabled accounts cannot sign in.</p>
              </div>
              <Switch
                checked={form.isActive}
                onCheckedChange={(v) => setForm({ ...form, isActive: v })}
                aria-label="Toggle account active"
              />
            </div>
          </div>
        ) : null}
        <DialogFooter>
          <button
            type="button"
            className={ghostBtn}
            onClick={() => {
              onClose();
              reset();
            }}
          >
            Cancel
          </button>
          <StatefulButton
            type="button"
            size="md"
            state={busy ? "loading" : "idle"}
            loadingText="Saving"
            disabled={!user}
            className="min-h-[44px] px-5 py-2.5"
            onClick={() => void submit()}
          >
            Save changes
          </StatefulButton>
        </DialogFooter>
        {/* The confirm gate (machine #57) — speaks the plan before the PATCH;
            a password reset or a role swap gets the loud consequence line. */}
        <ConfirmDialog
          request={confirmSave && user ? {
            title: "Save changes to this account?",
            tone: "ok",
            description: <>{"Changes take effect at the member's next sign-in or session refresh."}</>,
            facts: [
              { label: "Name", value: `${form.firstName.trim()} ${form.lastName.trim()}`.trim() },
              { label: "Email", value: form.email.trim() },
              { label: "Username", value: <span className="num">@{form.username.trim()}</span> },
              {
                label: "Role",
                value: roleChanged ? (
                  <>
                    <span className="num">{user.role}</span> → {selectedRole?.name ?? form.role}
                  </>
                ) : (
                  selectedRole?.name ?? form.role
                ),
              },
              { label: "Status", value: form.isActive ? "Active" : "Disabled" },
            ],
            warning: resettingPassword ? (
              <>
                A new temporary password rides this save — the current password stops working at once. Share the new
                one through a secure channel.
              </>
            ) : undefined,
            confirmLabel: "Save changes",
          } : null}
          onClose={() => setConfirmSave(false)}
          onConfirm={() => void runEdit()}
        />
      </DialogContent>
    </Dialog>
  );
}

// ── Roles panel ─────────────────────────────────────────────────────────────

function RolesPanel({
  roles,
  canRoles,
  onChanged,
}: {
  roles: RoleWire[] | null;
  canRoles: boolean;
  onChanged: () => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editRole, setEditRole] = useState<RoleWire | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RoleWire | null>(null);
  const [busy, setBusy] = useState(false);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/roles/${deleteTarget.id}`, { method: "DELETE" });
      toast.success(`Role "${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
      onChanged();
    } catch (e) {
      toast.error(errorMessage(e, "Delete failed"));
    } finally {
      setBusy(false);
    }
  };

  const list = roles ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-stone">
          A role is a named capability checklist — accounts carry it, the system enforces it.
        </p>
        {canRoles ? (
          <button type="button" className={cn(ctaBtn, "sm:ml-auto")} onClick={() => setCreateOpen(true)}>
            New role
          </button>
        ) : null}
      </div>

      {roles === null ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No roles yet"
          description="Create the first role — name it and tick what its members can do."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((r) => (
            <div
              key={r.id}
              className="dlg-card-plain flex flex-col gap-2.5 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-display text-card-heading text-ink">{r.name}</p>
                  <p className="num truncate text-xs text-stone">
                    {r.key}
                    {r.isSystem ? " · built-in tier" : ` · ${r.userCount} account${r.userCount === 1 ? "" : "s"}`}
                  </p>
                </div>
                <span className={cn("shrink-0", r.isSystem ? META_PILL : pillClass("info"))}>
                  {r.isSystem ? "Fixed" : `${r.capabilities.length} capability${r.capabilities.length === 1 ? "" : "s"}`}
                </span>
              </div>
              {r.description ? (
                <p className="line-clamp-2 text-xs leading-relaxed text-stone">{r.description}</p>
              ) : null}
              <CapabilityChips capabilities={r.capabilities} />
              {!r.isSystem && canRoles ? (
                <div className="mt-auto flex justify-end gap-1.5 pt-1">
                  <button type="button" className={iconBtn} aria-label={`Edit ${r.name}`} onClick={() => setEditRole(r)}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={iconBtnBad}
                    aria-label={`Delete ${r.name}`}
                    disabled={r.userCount > 0}
                    title={r.userCount > 0 ? "Reassign its accounts first" : undefined}
                    onClick={() => setDeleteTarget(r)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <RoleDialog
        open={createOpen || editRole !== null}
        role={editRole}
        canManage={canRoles}
        onClose={() => {
          setCreateOpen(false);
          setEditRole(null);
        }}
        onSaved={onChanged}
      />

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => {
          if (!o) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the “{deleteTarget?.name}” role?</AlertDialogTitle>
            <AlertDialogDescription>
              Accounts carrying this role keep their key but lose every permission (fail closed).
              Reassign them first if that is not intended.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className={alertBadAction}
              onClick={(e) => {
                e.preventDefault(); // hold the dialog open until the delete resolves
                void confirmDelete();
              }}
            >
              Delete role
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Compact tinted chips for a role's capabilities — the label vocabulary the
 *  checklist itself uses; unknown keys (a retired capability) collapse to
 *  their key. */
function CapabilityChips({ capabilities }: { capabilities: string[] }) {
  const shown = capabilities.slice(0, 4);
  const rest = capabilities.length - shown.length;
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((k) => (
        <span key={k} className={pillClass("neutral")}>
          {CAPABILITY_LABELS[k] ?? k}
        </span>
      ))}
      {rest > 0 ? (
        <span className={META_PILL}>+{rest} more</span>
      ) : null}
      {capabilities.length === 0 ? (
        <span className="text-xs text-stone">No capabilities — accounts can sign in only.</span>
      ) : null}
    </div>
  );
}

// ── Role dialog (create + edit, the capability checklist) ───────────────────

function RoleDialog({
  open,
  role,
  canManage,
  onClose,
  onSaved,
}: {
  open: boolean;
  role: RoleWire | null;
  canManage: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = role !== null;
  const locked = role?.isSystem ?? false;
  const editable = canManage && (!isEdit || !locked);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Machine #56 (confirm gate, 2026-11-28) — role writes are security-
  // consequential admin CRUD: the capability set decides what every account
  // on the role can do. The gate speaks the plan (capability count + effect
  // timing) before the write fires.
  const [confirmSave, setConfirmSave] = useState(false);

  // Seed the form from the target role on open (edit) or the previous dynamic
  // role as a starting template (create-after-edit keeps the last checklist —
  // the common "clone this role" flow), resetting on a fresh create.
  useEffect(() => {
    if (!open) return;
    setName(role?.name ?? "");
    setDescription(role?.description ?? "");
    setChecked(new Set(role?.capabilities ?? []));
  }, [open, role]);

  const rules = {
    name: name.trim().length >= 2 ? undefined : "Give the role a name (2+ characters).",
  };
  const { shown, touch, touchAll, reset } = useAuthErrors(rules);

  const submit = () => {
    touchAll();
    if (Object.values(rules).some(Boolean)) return;
    setConfirmSave(true);
  };

  const runSave = async () => {
    setBusy(true);
    try {
      if (isEdit && role) {
        await apiFetch(`/api/admin/roles/${role.id}`, {
          method: "PATCH",
          body: { name: name.trim(), description: description.trim() || null, capabilities: Array.from(checked) },
        });
        toast.success(`Role "${name.trim()}" updated`);
      } else {
        await apiFetch("/api/admin/roles", {
          method: "POST",
          body: { name: name.trim(), description: description.trim() || null, capabilities: Array.from(checked) },
        });
        toast.success(`Role "${name.trim()}" created`, {
          description: "Assign it to an account from the Accounts tab.",
        });
      }
      onClose();
      reset();
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : isEdit ? "Update failed" : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: string, on: boolean) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
          reset();
        }
      }}
    >
      <DialogContent
        className={`${dialogScroll} rounded-3xl border border-border bg-white sm:max-w-2xl`}
        ariaLabel={isEdit ? `Edit role ${role?.name ?? ""}` : "New role"}
      >
        <DialogHeader className="text-left">
          <DialogTitle className="text-xl font-medium text-foreground">
            {isEdit ? (locked ? `Built-in tier · ${role?.name}` : `Edit role · ${role?.name}`) : "New role"}
          </DialogTitle>
          <DialogDescription>
            {locked
              ? "Built-in tiers are fixed by the platform — their behavior lives in code. Create a dynamic role to customize a checklist."
              : "Name the role, then tick exactly what its members may do. The system enforces it on every surface, server and client."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {/* 2026-11-25 (user): landscape form — name and description pair on
              one row. */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Role name *"
              value={name}
              onChange={(next) => setName(next)}
              onBlur={() => touch("name")}
              placeholder="e.g. Human Resource Officer"
              disabled={!editable}
              error={shown("name")}
              reserveErrorLine
            />
            <Input
              label="Description"
              value={description}
              onChange={(next) => setDescription(next)}
              placeholder="One line on what this role is for"
              disabled={!editable}
            />
          </div>

          {/* THE CHECKLIST — grouped by the catalog. 2026-11-25 (user): the
              groups flow in a TWO-COLUMN grid so the landscape dialog reads
              one page of checklists, not a tall scroll. max-height scroll
              area stays so any catalog growth stays inside the dialog
              (scroll-thin). Selection is INK (border-foreground + fog fill) —
              the F5 rule reserves blue fill for actions that COMMIT, and
              ticking a checkbox is selection, not a commit. */}
          <div className="space-y-1.5">
            <Label className="px-1 text-sm font-medium text-foreground">
              Capabilities {locked ? "(fixed)" : ""}
            </Label>
            <div className="max-h-80 overflow-y-auto rounded-2xl border border-border bg-fog/50 p-3 scroll-thin">
              <div className="grid grid-cols-1 items-start gap-x-4 gap-y-4 lg:grid-cols-2">
                {CAPABILITY_CATALOG.map((group) => {
                const onCount = group.items.filter((i) => checked.has(i.key)).length;
                return (
                  <fieldset key={group.group} className="space-y-1.5">
                    <legend className="flex w-full items-center justify-between gap-2 px-1 pb-1">
                      <span className="eyebrow">
                        {group.group}
                      </span>
                      <span className="num text-[11px] text-ash">
                        {onCount}/{group.items.length}
                      </span>
                    </legend>
                    <p className="px-1 text-[11px] text-stone">{group.hint}</p>
                    <div className="space-y-1">
                      {group.items.map((item) => {
                        const on = checked.has(item.key);
                        return (
                          <label
                            key={item.key}
                            className={cn(
                              "flex cursor-pointer items-start gap-2.5 rounded-xl border bg-white px-3 py-2.5 transition-colors",
                              on ? "border-foreground bg-fog text-ink" : "border-border hover:bg-fog/60",
                              !editable && "cursor-default opacity-80"
                            )}
                          >
                            <Checkbox
                              className="mt-0.5"
                              checked={on}
                              disabled={!editable}
                              onCheckedChange={(v) => toggle(item.key, v === true)}
                              aria-label={item.label}
                            />
                            <span className="min-w-0">
                              <span className="block text-sm font-medium leading-tight text-ink">
                                {item.label}
                              </span>
                              <span className="mt-0.5 block text-xs leading-snug text-stone">
                                {item.description}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
              </div>
            </div>
          </div>

          {isEdit && !locked && role ? (
            <NoteBanner label="Machine key">
              <span className="num font-medium text-graphite">{role.key}</span> — derived
              from the original name and never edited, so existing accounts stay attached.
            </NoteBanner>
          ) : null}
          {!isEdit ? (
            <NoteBanner label="Machine key">
              The machine key is derived from the name automatically (e.g. “Deputy Executive
              Director” → <span className="num font-medium text-graphite">DEPUTY_EXECUTIVE_DIRECTOR</span>).
            </NoteBanner>
          ) : null}
        </div>

        <DialogFooter>
          <button
            type="button"
            className={ghostBtn}
            onClick={() => {
              onClose();
              reset();
            }}
          >
            Cancel
          </button>
          {editable ? (
            <StatefulButton
              type="button"
              size="md"
              state={busy ? "loading" : "idle"}
              loadingText="Saving"
              className="min-h-[44px] px-5 py-2.5"
              onClick={() => void submit()}
            >
              {isEdit ? "Save role" : "Create role"}
            </StatefulButton>
          ) : null}
        </DialogFooter>
        {/* The confirm gate (machine #57) — capability sets decide what every
            account on the role can do; the plan dialog makes that conscious. */}
        <ConfirmDialog
          request={confirmSave ? {
            title: isEdit ? "Save this role?" : "Create this role?",
            tone: "ok",
            description: (
              <>
                {isEdit
                  ? "Accounts on this role pick up the saved capability set at their next sign-in or session refresh."
                  : "The role is created immediately — assign it to an account from the Accounts tab."}
              </>
            ),
            facts: [
              { label: "Role", value: name.trim() },
              { label: "Capabilities", value: `${checked.size} of ${CAPABILITY_CATALOG.reduce((n, g) => n + g.items.length, 0)} granted` },
              { label: "Effect", value: isEdit ? "Applies to assigned accounts on next session refresh" : "No accounts attached yet" },
            ],
            confirmLabel: isEdit ? "Save role" : "Create role",
          } : null}
          onClose={() => setConfirmSave(false)}
          onConfirm={() => void runSave()}
        />
      </DialogContent>
    </Dialog>
  );
}
