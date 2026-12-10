# NARA Cloud VPS service templates

These files are **examples for review**, not an installer and not an indication that a VPS has been provisioned or deployed.

They implement the topology in [the production deployment runbook](../docs/production-deployment-runbook.md):

- Caddy terminates public HTTPS for `auth.aleprinting.my.id` and `nara.aleprinting.my.id`.
- NARA Auth listens only on `127.0.0.1:4100`.
- NARA App listens only on `127.0.0.1:4200`.
- PostgreSQL stays on loopback and is never published by these templates.

## Before using any template

1. Provision and secure the VPS separately. Confirm its OS, public IPv4 address, Node.js 22 binary path, PostgreSQL service name, and Caddy package/version.
2. Keep the existing `aleprinting.my.id` root website and `www` DNS records unchanged. Add only the two NARA subdomains after the host is ready and the owner authorizes the DNS change.
3. Review the runbook's DNS, firewall, TLS, database backup, migration, Owner-provisioning, and rollback gates.
4. Install the application at `/opt/nara-cloud/current/nara-cloud`. The deployed tree must be readable and traversable by the dedicated `nara` service account and not writable by that account.
5. Create `/etc/nara-cloud/nara-cloud.env` outside the checkout. It must contain the production variables documented in the runbook, including the two HTTPS public origins, loopback bind/ports, database URL and independently generated secrets. Set its owner to `root:nara` and mode to `0640`. Never commit it or place secret values in chat.
6. Replace `/usr/bin/node` in each service template with the absolute path to the verified Node.js 22 executable if it differs. systemd does not load interactive shell or nvm profiles.
7. Confirm the PostgreSQL unit name on the selected Linux distribution. The examples use `postgresql.service`; adjust `Requires=` and `After=` only after checking the actual unit.

## Template mapping

| File | Intended destination |
| --- | --- |
| `Caddyfile.example` | Reviewed Caddy site configuration |
| `nara-auth.service.example` | `/etc/systemd/system/nara-auth.service` |
| `nara-app.service.example` | `/etc/systemd/system/nara-app.service` |

The systemd examples use separate service processes but the same dedicated unprivileged account and environment file. The environment file is read by systemd; no secret is embedded in either unit.

## Operator validation after an explicitly approved deployment

- Validate the Caddy configuration before reloading Caddy.
- Inspect both unit files and run systemd's unit verification before enabling services.
- Check that ports 4100, 4200 and 5432 bind only to loopback.
- Check `https://auth.aleprinting.my.id/health` and `https://nara.aleprinting.my.id/health`.
- Complete Owner login, SSO callback, vault readiness and a controlled provider test only after the Owner has been provisioned.
- Confirm the root AlePrinting website is still served by its original host.
- Keep the previous application build and a verified database backup until acceptance is complete.

Do not enable public access to the Node or PostgreSQL ports. Do not add Caddy access logs without reviewing query-string handling: the SSO callback carries a short-lived ticket in its query string.

## Explicit scope boundary

Adding these examples does not create infrastructure, install packages, configure DNS, issue certificates, create secrets, migrate a database, create an Owner, enable a provider, deploy code, or publish a release. Those remain separate operator actions requiring the appropriate access and approval.
