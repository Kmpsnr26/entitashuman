# NARA Cloud — Render deployment runbook

**Status: PREPARATION ONLY.** The root `render.yaml` is an infrastructure blueprint. It does not create a Render project, provision a database, change DNS, incur charges, create an Owner, or deploy an application. Those actions require an account owner to review and explicitly approve the provider setup.

## Target topology

```text
HumanALE / browser
       |
       +---- https://auth.aleprinting.my.id
       |          |
       |       Render ingress + HTTPS
       |          |
       |       nara-auth (Node 22)
       |          |
       |          +------------------+
       |                             |
       +---- https://nara.aleprinting.my.id
                  |                  |
               Render ingress       |
                  |                  |
               nara-api (Node 22)    |
                  |                  |
                  +---- private -----+
                         PostgreSQL
```

- `nara-auth` runs `npm run start:auth` and listens on port 10000.
- `nara-api` runs `npm run start:nara` and listens on port 10000.
- Both use the same private PostgreSQL connection string.
- Only `nara-api` runs `npm run db:migrate` as its pre-deploy command, avoiding two concurrent migration processes.
- Auth and NARA share the same three independent session/SSO secrets through one Render environment group. They must not be generated separately for each service.
- PostgreSQL has no public IP allow-list entries in the Blueprint; both applications use the private service connection string.

## Platform binding security

The default NARA Cloud configuration remains loopback-only:

```env
BIND_HOST=127.0.0.1
PLATFORM_INGRESS=false
```

The Render Blueprint intentionally sets:

```env
BIND_HOST=0.0.0.0
PLATFORM_INGRESS=true
```

This is permitted only as an explicit managed-ingress opt-in: Render terminates public HTTPS and routes traffic to the service port. Keep the default loopback binding for a self-managed VPS behind your own reverse proxy. Do not set the opt-in on a server whose Node ports are directly exposed to the public Internet.

## Before creating the Blueprint

1. The repository owner signs in to Render and links the correct GitHub repository. Review the full resource list and current prices in the Render dashboard before accepting.
2. Confirm the Blueprint is reading the intended branch. For production, use the approved stable branch only after code review and explicit release approval. Do not use a draft feature branch as a production deployment source.
3. Confirm the project region is Singapore for both services and PostgreSQL. Render does not allow the region to be changed after resource creation.
4. Confirm the two web services use paid plans that support the configured pre-deploy migration command. The database starts at `0.5c-1g` (1 GB RAM, 100 maximum connections) rather than the 256 MB minimum because NARA stores PostgreSQL-backed sessions, memory, conversation metadata, audit records, and provider-vault data. Reassess capacity from measured memory, connection, and storage metrics before production traffic grows.
5. Do not put provider API keys, passwords, session secrets, or database credentials into Git. The Blueprint generates the session, SSO, and provider-vault encryption keys, and obtains `DATABASE_URL` from Render Postgres.
6. Preserve a secure offline recovery copy of `AI_PROVIDER_ENCRYPTION_KEY`. It encrypts provider keys saved in the Owner Provider Vault. Losing or casually replacing it can make existing encrypted provider credentials unreadable. A key rotation requires a planned re-encryption procedure.

## DNS and HTTPS

Do not change the root domain `aleprinting.my.id`, its nameservers, or the existing AlePrinting website.

After Render creates the services and displays their actual `onrender.com` targets:

- Add the Render-provided CNAME target for `auth.aleprinting.my.id` to the Auth service.
- Add the Render-provided CNAME target for `nara.aleprinting.my.id` to the NARA API service.
- The Blueprint disables the default public `onrender.com` aliases; use only the verified custom hostnames for acceptance testing.
- For Cloudflare, use **DNS only** while Render verifies the domains and issues certificates. Set SSL/TLS encryption mode to **Full**.
- Remove stale AAAA records for those two subdomains during setup; do not remove unrelated root-domain records.
- Only after Render shows both certificates as valid should Cloudflare proxying be considered. Keep the root website's DNS records unchanged.

The CNAME targets must be copied from the actual Render service settings. They are not knowable from the repository and must not be guessed.

## First-run order

1. Create the Blueprint only after approving the provider account and its recurring charges.
2. Confirm both services build with Node 22 and `npm ci --include=dev`.
3. Confirm the PostgreSQL service is healthy and private.
4. Confirm the NARA API pre-deploy migration completes successfully.
5. Complete the two custom-domain DNS records and verify HTTPS.
6. Check public health routes:
   - `GET https://auth.aleprinting.my.id/health` should return `{"ok":true,"service":"nara-auth"}`.
   - `GET https://nara.aleprinting.my.id/health` should return `{"ok":true,"service":"nara-app"}`.
7. Create the first Owner exactly once, after migration, using the supported `npm run create-owner` command in an authorized server shell. Keep the password private and do not paste it into chat, GitHub, logs, or source files.
8. Test Owner login at `https://auth.aleprinting.my.id/ownernara/login`, SSO callback, NARA session, CSRF, logout, and `GET /api/me`.
9. Configure the model provider from the authenticated Owner Provider Vault. API keys must remain server-side; never put them in the Android application or renderer.
10. Run non-destructive AI chat and SSE streaming tests. Verify provider fallback before the first emitted delta, and verify that streamed output is not mixed between providers.

## Acceptance checklist

- [ ] Both services report healthy.
- [ ] Domain verification and TLS certificate status are valid for both subdomains.
- [ ] Root AlePrinting website remains unchanged.
- [ ] Migrations complete and the PostgreSQL backup policy is configured.
- [ ] Owner login, SSO ticket, session, CSRF, and logout pass.
- [ ] Provider vault encryption key has a secured recovery copy.
- [ ] AI provider status and non-streaming chat pass.
- [ ] SSE stream emits valid request/provider/delta/done or error events.
- [ ] HumanALE can complete login and a NARA Live request without a PC dependency.
- [ ] A51 and A55 device acceptance tests pass.
- [ ] Logs and database contain no provider keys, cookies, passwords, prompts, or response bodies.

No production acceptance is implied by a successful build or by a healthy `/health` response alone.
