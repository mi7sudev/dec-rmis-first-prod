# RMIS — TEST INSTANCE ON THE INTRANET VM (second instance, unique port)

> Purpose: run the NEW sandbox codebase on the office VM (`rmis-mirdc`,
> `10.10.120.102`) **alongside** the production RMIS (which stays on
> `:3000` / `https://recruitment.bakalmirdc.site`), reachable intranet-only
> at **`http://10.10.120.102:3100`**, so it can be evaluated before it
> replaces production. Production is never touched by this procedure —
> separate directory, separate DB snapshot, separate upload dir, separate
> pm2 processes.

---

## 0. Port map (the only thing "unique" about the test instance)

| Service | Test instance | Production (already live) | Override env |
|---|---|---|---|
| Next.js app (staff + applicant doors) | **3100** | 3000 | `PORT` |
| Audit-hub realtime socket (browsers) | **3103** | — | `AUDIT_HUB_SOCKET_PORT` |
| Audit-hub emit listener (Next → hub, loopback) | **3104** | — | `AUDIT_HUB_EMIT_PORT` |

Every port is env-driven with a safe default; if 3100/3103/3104 collide with
something already on the VM (`ss -tlnp | grep -E '3100|3103|3104'` to check),
pick any free ports and set the same three envs consistently.

Why the hub needs its own ports: the realtime Audit Log fan-out is a separate
socket.io service (`mini-services/audit-hub`). In the sandbox it is reached
through the preview gateway; on the VM it is reached **directly by port** —
the app ships `NEXT_PUBLIC_AUDIT_HUB_PORT` for exactly this.

## 1. One-time setup (on the VM, as `rmis-mirdc`)

```bash
# 1a. Copy the sandbox project to a NEW directory (never build inside RMISv4.1):
rsync -a --exclude node_modules --exclude .next --exclude upload \
      <sandbox-copy-source>/ /home/rmis-mirdc/Desktop/RMISv4.1-test/
cd /home/rmis-mirdc/Desktop/RMISv4.1-test

# 1b. Dependencies (Node 22 + npm — the VM has no bun):
npm install
npx prisma generate

# 1c. Database: a SNAPSHOT of production, not a live link — test writes stay
#     in the test DB and production keeps its own file:
mkdir -p db upload-test
cp /home/rmis-mirdc/Desktop/RMISv4.1/db/production-data.db db/production-data.db

# 1d. Audit-hub dependencies (self-contained package):
cd mini-services/audit-hub && npm install && cd ../..
```

## 2. The test instance `.env`

Two copies, same rule as production (`§0.2` of DEPLOYMENT.md): app-root `.env`
**and** `.next/standalone/.env` after the build (§3 below).

```ini
DATABASE_URL=file:/home/rmis-mirdc/Desktop/RMISv4.1-test/db/production-data.db
NEXTAUTH_SECRET=<SAME 64-hex as production — cookies are host-scoped, sharing is safe>
NEXTAUTH_URL=http://10.10.120.102:3100
UPLOAD_DIR=/home/rmis-mirdc/Desktop/RMISv4.1-test/upload-test
INTRANET_ENFORCEMENT=on
EMAIL_PROVIDER=middleware
EMAIL_MIDDLEWARE_URL=http://10.10.120.43:3232
EMAIL_MIDDLEWARE_API_KEY=<same shared relay token>
EMAIL_MIDDLEWARE_SYSTEM=DOST-MIRDC Recruitment
SMS_PROVIDER=mock
# ── Test-instance-only: the audit-hub wiring on custom ports ──
AUDIT_HUB_EMIT_URL=http://127.0.0.1:3104/emit
NEXT_PUBLIC_AUDIT_HUB_PORT=3103
```

> ⚠ `NEXT_PUBLIC_*` values are **baked at build time** — set it BEFORE
> `npm run build` (§3). Changing it later requires a rebuild.

Door behavior needs **no extra config**: `INTRANET_ENFORCEMENT=on` +
`isPrivateIp()` classifies every office workstation (10.x) as intranet, so
staff sign-ins work on `:3100` exactly as on `:3000`, the captcha gate skips
intranet-source traffic automatically, and password-reset emails minted from
the test box link back to `:3100` (links are built from the request's own
Host header — never to production).

## 3. Build + run

```bash
# Build (from /home/rmis-mirdc/Desktop/RMISv4.1-test, with the .env above in place):
npm run build
cp .env .next/standalone/.env          # the standalone server reads ITS OWN .env

# App — pm2, mirrored on production's pattern:
PORT=3100 pm2 start .next/standalone/server.js --name rmis-test && pm2 save

# Audit hub — plain Node via tsx (its own package.json carries tsx + socket.io):
cd mini-services/audit-hub
AUDIT_HUB_SOCKET_PORT=3103 AUDIT_HUB_EMIT_PORT=3104 \
  pm2 start npm --name rmis-test-hub -- run start --silent
cd ../.. && pm2 save
```

Firewall — open the two browser-facing ports (3104 stays loopback-only and
must NOT be opened):

```bash
sudo ufw allow 3100/tcp && sudo ufw allow 3103/tcp
```

## 4. Verify (5 minutes)

1. `pm2 ls` — `rmis-test` and `rmis-test-hub` both `online`;
   `pm2 logs rmis-test-hub --lines 3` shows
   `realtime fan-out running on port 3103` and `emit listener on 127.0.0.1:3104`.
2. From a workstation on the office Wi-Fi: `http://10.10.120.102:3100` —
   the public landing loads; `#/signin` accepts a staff account (intranet tier
   passes via the 10.x source IP).
3. Settings › Audit Log — the Live chip is **green** (socket connected to
   `:3103`). Trigger any audited action (open a second tab, sign in a second
   user, or hit a failing login) and watch the row arrive without refresh.
4. From OFF the office network: `http://10.10.120.102:3100` must NOT load
   (intranet-only by IP routing, not by app logic — the VM is not reachable
   from the internet; the public door stays at recruitment.bakalmirdc.site).
5. Production check: `http://10.10.120.102:3000` still loads and its Live
   features are unaffected (separate processes, separate DB, separate hub).

## 5. Swap-in (when the test instance passes) and rollback

- **Swap**: stop test traffic, `pm2 stop rmis` (production), re-point the
  production pm2 entry to the new build (`RMISv4.1-test/.next/standalone/`)
  with the production `.env` (WITHOUT the test-only audit envs unless the
  hub moves with it), `pm2 save`, `pm2 start rmis`. The data migration is
  deliberate and separate — decide whether to keep the test DB's accumulated
  rows or run production's file; do NOT silently overwrite either.
- **Rollback**: `pm2 delete rmis-test rmis-test-hub` and reopen the old build.
  Production was never modified by this procedure, so rollback is trivial.

## 6. What this codebase changed to make this possible

- `mini-services/audit-hub` — both ports env-driven
  (`AUDIT_HUB_SOCKET_PORT` / `AUDIT_HUB_EMIT_PORT`, defaults 3003/3004
  unchanged); `npm run start` via `tsx` for the no-bun VM.
- `src/lib/audit-hub.ts` — emit target env-driven
  (`AUDIT_HUB_EMIT_URL`, default loopback `:3004` unchanged).
- `src/lib/use-audit-live.ts` — socket URL env-driven
  (`NEXT_PUBLIC_AUDIT_HUB_PORT` → same-host direct connection; unset keeps
  the sandbox gateway contract `/?XTransformPort=3003`).
- `next.config.ts` — `allowedDevOrigins` includes `10.10.120.102` so dev-mode
  instances on the VM load from workstations.
