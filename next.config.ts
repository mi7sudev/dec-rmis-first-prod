import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  // Review fix (2026-11-28): the type-check bypass is GONE. The 27 documented
  // pre-existing errors were fixed at their sources (DataLedger compact props
  // typed, CenterMorphModal children optional, PDS extraction/validation union
  // widenings, missing type imports) and non-app directories (scripts/,
  // examples/, skills/, mini-services/, tests/, deploy/) now sit outside the
  // app's tsconfig program, where they always belonged — bun runs them
  // directly. `bunx tsc --noEmit` exits 0.
  reactStrictMode: false,
  // Dev-only: the sandbox gateway and agent-browser reach the dev server via
  // loopback hosts; Next 16 blocks "cross-origin" dev resources otherwise.
  // 10.10.120.102 — the office VM (rmis-mirdc) runs dev/test instances there
  // and workstations browse them by IP; same-origin in practice, allowlisted
  // so a proxied dev access still loads.
  // **.space-z.ai (2026-11-30 "stuck on the loader" pass) — the sandbox
  // PREVIEW panel's origin (preview-chat-<chat-id>.space-z.ai). Without it,
  // next dev 403s the preview's internal dev resources: the next/font
  // endpoint (/__nextjs_font/…, so the Geist faces never load in preview)
  // and the HMR websocket (so edited code never hot-pushes to an open
  // preview). The dev-origin matcher supports ** wildcards (same semantics
  // as image remotePatterns) — the chat id rotates per session, so the
  // wildcard is the stable allowlist, not a per-session host.
  allowedDevOrigins: ["127.0.0.1", "localhost", "10.10.120.102", "**.space-z.ai"],
  // NOTE (2026-11-19 reload-loop incident): the "dev" pipeline used to tee
  // server output into ./dev.log INSIDE the project root. The file grew on
  // every request, Turbopack's watcher fired on each growth (✓ Compiled in
  // 1ms at ~0.7 Hz) and pushed a Fast Refresh update that performed a FULL
  // page reload — whose own requests grew the log again. Self-sustaining
  // loop: 46 full page loads in 30 s. Fixed by relocating the tee target
  // OUT of the watch tree (/tmp/rmis-dev.log) with ./dev.log as a symlink
  // for diagnostics. `turbopack.watchOptions.ignored` was tried first but
  // Next 16.4.6 does not recognize the key ("Unrecognized key(s) in object:
  // 'watchOptions'") — the relocation is the supported fix.
  // Keep native/node-only packages unbundled so they load via require() with
  // fs access intact (SheetJS readFile, mammoth, unpdf workers, bcrypt).
  serverExternalPackages: ["xlsx", "mammoth", "unpdf", "bcryptjs"],
  // Set by `next upgrade --agent=security` (16.4.0 → 16.4.3, published
  // security advisory) — records that this app was upgraded by the
  // security agent flow.
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;
