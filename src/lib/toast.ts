// ============================================================================
// RMIS — imperative toast facade over the official BEUI AnimatedToastStack
// (beui.dev/components/motion/animated-toast-stack).
//
// The official stack is state-driven: `useAnimatedToastStack` owns the toast
// list + auto-dismiss timers inside the mounted <AnimatedToastHost>. This
// module is the application-wide command surface — views call `toast.success`
// etc. from anywhere (event handlers, effects, helpers) and the host, mounted
// once in the root layout, forwards every command into the official hook.
//
// 2026-11-26 gap audit — the BOOT-DROP fix: commands issued before the host
// effect has run (first-commit effects, non-React module paths during boot)
// used to be silently dropped (`host?.show() ?? ""`). They now buffer in a
// bounded FIFO queue and replay, in order, the moment the host registers —
// a toast can no longer vanish because it fired one commit too early.
//
// Status mapping (BEUI vocabulary has no "warning"):
//   success → success · error → error · info → info · warning → error
// ============================================================================

import type { ToastInput } from "@/components/motion/animated-toast-stack";

/** Commands the mounted host understands — the official hook's API surface. */
export type ToastHostApi = {
  show: (input: ToastInput) => string;
  update: (id: string, patch: Partial<ToastInput>) => void;
  dismiss: (id: string) => void;
  clear: () => void;
};

/** A command issued while the host is not mounted yet. */
type PendingCommand =
  | { op: "show"; input: ToastInput }
  | { op: "update"; id: string; patch: Partial<ToastInput> }
  | { op: "dismiss"; id: string }
  | { op: "clear" };

/** The pre-host buffer. Bounded: once full, the OLDEST queued show is
 *  dropped (the newest command is the one the user just caused). */
const PENDING_LIMIT = 25;
let pending: PendingCommand[] = [];

let host: ToastHostApi | null = null;

function replayPending(api: ToastHostApi): void {
  const commands = pending;
  pending = [];
  for (const command of commands) {
    switch (command.op) {
      case "show":
        api.show(command.input);
        break;
      case "update":
        api.update(command.id, command.patch);
        break;
      case "dismiss":
        api.dismiss(command.id);
        break;
      case "clear":
        api.clear();
        break;
    }
  }
}

/** Called by <AnimatedToastHost> on mount (and with null on unmount). */
export function registerToastHost(api: ToastHostApi | null) {
  host = api;
  if (api) replayPending(api);
}

function enqueue(command: PendingCommand): void {
  if (pending.length >= PENDING_LIMIT) {
    const oldestShow = pending.findIndex((c) => c.op === "show");
    if (oldestShow >= 0) pending.splice(oldestShow, 1);
    else pending.shift();
  }
  pending.push(command);
}

/** Options mirror the sonner call sites this facade replaced. */
export type ToastOptions = {
  description?: React.ReactNode;
  /** ms until auto-dismiss; 0 = sticky. */
  duration?: number;
  /** Pill button rendered under the description (official AnimatedToastAction). */
  action?: { label: React.ReactNode; onClick: () => void };
};

type Level = "neutral" | "info" | "loading" | "success" | "error";

function emit(status: Level, title: React.ReactNode, opts?: ToastOptions): string {
  const input: ToastInput = {
    status,
    title,
    description: opts?.description,
    duration: opts?.duration,
    action: opts?.action,
  };
  if (!host) {
    // Pre-host window — buffer instead of dropping (see the header note).
    enqueue({ op: "show", input });
    return "";
  }
  return host.show(input);
}

export const toast = {
  success: (title: React.ReactNode, opts?: ToastOptions) => emit("success", title, opts),
  error: (title: React.ReactNode, opts?: ToastOptions) => emit("error", title, opts),
  info: (title: React.ReactNode, opts?: ToastOptions) => emit("info", title, opts),
  /** BEUI has no warning status — cautions surface as the attention (error) tone. */
  warning: (title: React.ReactNode, opts?: ToastOptions) => emit("error", title, opts),
  loading: (title: React.ReactNode, opts?: ToastOptions) => emit("loading", title, opts),
  neutral: (title: React.ReactNode, opts?: ToastOptions) => emit("neutral", title, opts),
  dismiss: (id: string) => {
    if (!host) return enqueue({ op: "dismiss", id });
    host.dismiss(id);
  },
  clear: () => {
    if (!host) return enqueue({ op: "clear" });
    host.clear();
  },
};

export default toast;
