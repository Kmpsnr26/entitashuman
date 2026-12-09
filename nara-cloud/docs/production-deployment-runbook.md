# NARA Cloud — Production Deployment Runbook

Status: **PRE-DEPLOYMENT PLAN**. This document does not mean that a VPS exists, DNS has been changed, or NARA Cloud is publicly deployed.

## 1. Target topology

Keep the existing AlePrinting website on `aleprinting.my.id`. Do not repoint its root A/AAAA record or change nameservers as part of this deployment.

Use one Linux VPS for the two NARA services and PostgreSQL:

| Public hostname | Service | Internal listener |
| --- | --- | --- |
| `auth.aleprinting.my.id` | NARA Auth / Owner SSO | `127.0.0.1:4100` |
| `nara.aleprinting.my.id` | NARA application / AI / API | `127.0.0.1:4200` |
| — | PostgreSQL | `127.0.0.1:5432` |

Caddy is the proposed HTTPS reverse proxy. PostgreSQL and both Node listeners must remain private; only the reverse proxy accepts public web traffic. Do not expose ports 4100, 4200, or 5432 to the Internet.

## 2. DNS change gate

Do not create or edit DNS records until a VPS has been provisioned and its public IPv4 address is known.

At the authoritative DNS provider, add only the required host records:

- `auth` A → actual VPS IPv4 address.
- `nara` A → actual VPS IPv4 address.

Add AAAA records only if the VPS has working public IPv6. Leave existing root (`@`) and `www` records untouched. If DNS is hosted outside Domainesia, make the changes at the authoritative DNS provider, not blindly at the registrar.

Before changing records, export or record the current DNS zone. Verify the current root website still resolves to its existing hosting after the two subdomain records are added.

## 3. Reverse proxy

Proposed Caddyfile after DNS points to the VPS and inbound TCP ports 80/443 are reachable:

```caddy
auth.aleprinting.my.id {
    reverse_proxy 127.0.0.1:4100
}

nara.aleprinting.my.id {
    reverse_proxy 127.0.0.1:4200
}
```

Do not add `aleprinting.my.id` or `www.aleprinting.my.id` to this Caddyfile. Caddy can provision and renew public HTTPS certificates when the hostname resolves to the server and ports 80/443 reach Caddy. See the official Caddy HTTPS and reverse-proxy guides.

## 4. NARA environment

Create the production environment file outside the Git checkout, readable only by the NARA service account and administrators. Never commit it or paste its values into chat.

Required shape (placeholders only):

```env
NODE_ENV=production
BIND_HOST=127.0.0.1
AUTH_PORT=4100
NARA_PORT=4200

PUBLIC_AUTH_ORIGIN=https://auth.aleprinting.my.id
PUBLIC_NARA_ORIGIN=https://nara.aleprinting.my.id

DATABASE_URL=postgresql://nara_app:REPLACE_WITH_URL_ENCODED_PASSWORD@127.0.0.1:5432/nara

AUTH_SESSION_SECRET=GENERATE_UNIQUE_SECRET_A
NARA_SESSION_SECRET=GENERATE_UNIQUE_SECRET_B
TICKET_PEPPER=GENERATE_UNIQUE_SECRET_C
AI_PROVIDER_ENCRYPTION_KEY=GENERATE_UNIQUE_32_BYTE_BASE64_MASTER_KEY
```

The three secrets must be independently generated, at least 32 characters, and different. Replace every placeholder. If an AI provider is enabled, add its key only to the server environment. Do not place provider keys in HumanALE desktop or Android configuration.

For the Owner-managed AI Provider Vault, generate `AI_PROVIDER_ENCRYPTION_KEY` as 32 random bytes encoded in base64 (for example, run `openssl rand -base64 32` on the server). The application accepts exactly 32 decoded bytes. Keep this master key only in the NARA server environment and in a separate secured recovery backup; never reuse a session secret or commit/paste the key. The Owner panel remains locked until this key is valid.

The current environment validator requires HTTPS public origins in production and rejects wildcard bind addresses. Keep `BIND_HOST=127.0.0.1`.

## 5. Runtime and build gate

The current `nara-cloud/package.json` declares `node >=22 <23`. Do not silently install Node 24 or edit the engine constraint without a compatibility run. Node 22 reaches scheduled end-of-life on 2027-04-30; plan and test an upgrade to a supported LTS line before that date.

Pre-deployment checks on the candidate host:

1. Confirm the selected Node version satisfies the repository engine.
2. Run `npm ci` from `nara-cloud`.
3. Run `npm run verify`.
4. Run `npm run test:e2e` with the required test database and test environment.
5. Build the production output with `npm run build`.
6. Confirm `dist/apps/authServer.js` and `dist/apps/naraServer.js` exist.
7. Do not proceed if any build, test, migration, or security check fails.

The existing scripts use `tsx` for migration and Owner creation. Run those administrative commands before removing development dependencies. The long-running services start from compiled JavaScript using `npm run start:auth` and `npm run start:nara`.

## 6. Database and first Owner

- Install PostgreSQL on the VPS and bind it to loopback only.
- Create a dedicated database and least-privilege application role.
- Keep PostgreSQL port 5432 closed to public traffic.
- Take a verified empty-database backup/snapshot before the first migration.
- Run `npm run db:migrate` once against the production database.
- Verify the expected tables exist, including Owner, SSO tickets, both session tables, audit logs, and AI usage logs.
- Create the first Owner interactively with `npm run create-owner` only after the Auth and NARA services pass health checks.
- Store Owner credentials in an approved password manager. Never put the password in source code, logs, screenshots, or chat.

The Owner creation script refuses a second active Owner and reads the password without echoing it.

## 7. Service and network controls

Use separate systemd services for Auth and NARA, running as an unprivileged dedicated account. Set restart-on-failure, a startup dependency on PostgreSQL, and restricted filesystem privileges. Send service logs to journald; do not log cookies, passwords, API keys, SSO tickets, prompts, or response bodies.

Public firewall exposure should be limited to the required SSH administration path and TCP 80/443. Keep 4100, 4200, and 5432 private. Apply OS security updates and schedule automated PostgreSQL backups with periodic restore tests.

## 8. Smoke-test and rollback gates

After DNS and HTTPS are configured:

- `https://auth.aleprinting.my.id/health` returns the Auth health response.
- `https://nara.aleprinting.my.id/health` returns the NARA health response.
- Owner login and one-time SSO callback succeed.
- Auth and NARA cookies remain host-only, Secure, HttpOnly, and SameSite=Lax.
- `/api/ai/providers` requires an authenticated NARA session.
- The Owner AI Provider panel reports the vault ready after `AI_PROVIDER_ENCRYPTION_KEY` is configured.
- A provider can be saved and explicitly tested from the Owner panel; provider credentials are never returned to browser or Android clients.
- A controlled AI chat/stream request succeeds without exposing provider credentials.
- HumanALE can open the configured Auth origin and then call the NARA origin.
- Local avatar commands still work with cloud origin unset or cloud unreachable.
- The root AlePrinting website remains unchanged and reachable.

Keep the previous application build and database backup until the new version passes these checks. If a deployment check fails, restore the previous service build and investigate; do not delete data or run an unreviewed destructive migration.

## 9. Troubleshoot Owner login "Invalid request origin"

Do not weaken the Origin or CSRF checks to bypass this response. The Auth service compares the browser's Origin (or, when Origin is absent, Referer) with the canonical origin in `PUBLIC_AUTH_ORIGIN`.

1. Confirm the login page was opened on the public Auth host, not the NARA application host.
2. Confirm `PUBLIC_AUTH_ORIGIN` is only the scheme, host, and optional port for the Auth service (no path, query, or fragment).
3. Compare the browser's request Origin with the server's `[AUTH_ORIGIN_REJECTED]` log. The log records only the rejection reason and origin values; it does not record cookies, credentials, query strings, or request bodies.
4. Interpret `origin-mismatch` as a host/scheme/port configuration mismatch, `cross-site` as a browser cross-site request, and `missing-origin-evidence` as a request with neither trusted Origin nor Referer evidence. Correct the public URL or reverse-proxy routing; do not allow arbitrary origins.
5. In Android NARA Live, set "Alamat server NARA" to `PUBLIC_NARA_ORIGIN` and, when different, set "Alamat Auth Owner" to `PUBLIC_AUTH_ORIGIN`. Enter origins only, without the login path.
6. In HumanALE Desktop, configure `NARA_CLOUD_ORIGIN` as `PUBLIC_NARA_ORIGIN` and `NARA_AUTH_ORIGIN` as `PUBLIC_AUTH_ORIGIN`. Both values must use the deployed HTTPS origins.
7. Retry login only after the two public health endpoints and the Auth-to-NARA callback route are reachable. A successful page load alone does not prove Owner authentication.

The message does not indicate that an arbitrary email address is a valid Owner. The first Owner must be provisioned by an administrator with `npm run create-owner` after database migration and service health checks; use that Owner email and password.

## 10. Explicitly not done

This plan does not provision or pay for hosting, change DNS, issue production secrets, create the Owner account, run a public deployment, or claim that NARA Cloud is live. Those steps require a real VPS address and an authorized adult account holder to handle any hosting purchase or billing.
