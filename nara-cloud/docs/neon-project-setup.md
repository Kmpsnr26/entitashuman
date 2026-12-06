# NARA Cloud — Neon project preparation

Status: **CONFIGURATION PREPARED — NOT DEPLOYED**

This document records the confirmed target and the safe provisioning sequence. Committing this file or `neon.ts` does not change the Neon project.

## Confirmed target

| Setting | Value |
| --- | --- |
| Organization ID | `org-dry-voice-89342778` |
| Project ID | `dark-base-91328628` |
| Branch | `production` |
| Working directory | `nara-cloud` |

The IDs were supplied/confirmed by the project owner. The Neon API has not yet been queried from an authenticated CLI session, so project existence, branch existence, region, and current service state remain **unverified**.

## Service decisions

| Neon service | Configuration | Reason / status |
| --- | --- | --- |
| PostgreSQL | Built in | Existing NARA app already uses `pg` and `DATABASE_URL`; retain pooled connection for app traffic |
| AI Gateway | Enabled in `neon.ts` | NARA has a server-side OpenAI-compatible provider adapter using Neon branch credentials |
| Object Storage | Two private buckets | `nara-uploads` and `nara-backups`; S3 client and application routes still need implementation |
| Functions | `narahealth` handler | Minimal non-sensitive runtime health endpoint; does not replace the Express servers |
| Realtime | Declared under `preview.realtime` | Neon Realtime remains preview; NARA conversation subscription integration is still pending |
| Managed Better Auth | **Not enabled** | NARA already has Owner Auth, Argon2id, CSRF, PostgreSQL-backed sessions, and one-time SSO tickets. Do not create a second identity system or migrate accounts implicitly |
| Data API | **Not enabled** | NARA uses its existing authenticated Express API and does not currently use PostgREST |

The buckets are private by default. Do not make user uploads or backups public. Before implementing browser uploads, add an authenticated server-side presigned-URL flow, ownership metadata, size/type limits, malware/content checks appropriate to the file types, and retention/deletion policy.

## Local setup — no deployment

Use Node.js 22.x in this project. The app's `package.json` currently requires `>=22 <23`.

From PowerShell, after confirming the local checkout is the intended repository:

```powershell
Set-Location "$HOME\Documents\entitashuman\nara-cloud"
node -v
npx neon@latest --version
npx neon@latest login
```

Complete Neon sign-in in the browser if prompted. Then link the confirmed target:

```powershell
npx neon@latest link --org-id org-dry-voice-89342778 --project-id dark-base-91328628 --branch production
```

The CLI writes local project context and pulls available environment values. The repository root `.gitignore` excludes `.env` and `.env.*`; verify that before any local setup and never commit generated credentials.

Install the config package required to load `neon.ts` (the CLI may install it as part of `neon init`; check before adding a second copy):

```powershell
npm install --save-dev @neon/config@1.14.17
```

This command updates `package.json` and `package-lock.json`. Review and commit both together only after verifying the resulting lockfile. Do not copy secrets into either file.

## Mandatory read-only review gate

Run these commands from `nara-cloud`:

```powershell
npx neon@latest status
npx neon@latest config plan
```

Review the plan and confirm that it targets only project `dark-base-91328628`, branch `production`, and the services declared in `neon.ts`. Check for destructive changes, existing bucket/function conflicts, branch protection, or unexpected Auth/Data API changes.

**Do not run `neon deploy`, `neon config apply`, `neon realtime enable`, or any migration against the production branch until the plan and existing branch state have been reviewed and separately approved.**

## Application integration still required

1. **Object Storage:** add a server-only S3-compatible storage adapter, presigned upload/download operations, ownership checks, content limits, and integration tests. Do not put AWS credentials in HumanALE clients.
2. **Realtime:** choose and document the exact read-only SQL queries for conversation/message updates, validate authorization boundaries, then integrate the official client in the NARA UI. Do not stream data across Owner boundaries.
3. **Functions:** keep the `narahealth` handler limited to a deployment smoke check. Move business operations to Functions only after request authentication, session/identity verification, timeout, idempotency, and error handling are designed.
4. **AI Gateway:** verify live model availability from the target branch's `/v1/models` endpoint; model names and access are branch/account dependent. Keep the token server-side and retain existing provider fallback behavior.
5. **PostgreSQL:** compare the existing migration schema with the selected Neon branch before applying migrations. Back up first; use the direct connection for migrations and pooled connection for application traffic where appropriate.

## Verification checklist

- [ ] Neon CLI authenticated as the intended account
- [ ] Project and `production` branch IDs verified from Neon
- [ ] Existing branch service state captured
- [ ] `neon config plan` reviewed; no unexpected changes
- [ ] `nara-cloud` build and unit tests pass with Node 22
- [ ] AI Gateway model-list and chat smoke tests pass
- [ ] Private Object Storage upload/download and ownership tests pass
- [ ] Function health handler returns 200 and rejects unsupported methods
- [ ] Realtime subscription tests prove Owner isolation
- [ ] Database migration plan reviewed and backed up
- [ ] Separate approval received before provisioning or deployment
