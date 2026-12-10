import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const deploy = new URL("../deploy/", import.meta.url);

const [caddy, authUnit, appUnit, guide] = await Promise.all([
  readFile(new URL("Caddyfile.example", deploy), "utf8"),
  readFile(new URL("nara-auth.service.example", deploy), "utf8"),
  readFile(new URL("nara-app.service.example", deploy), "utf8"),
  readFile(new URL("README.md", deploy), "utf8")
]);

test("Caddy routes only the two NARA hostnames to private loopback listeners", () => {
  assert.match(caddy, /auth\.aleprinting\.my\.id\s*\{\s*reverse_proxy\s+127\.0\.0\.1:4100\s*\}/);
  assert.match(caddy, /nara\.aleprinting\.my\.id\s*\{\s*reverse_proxy\s+127\.0\.0\.1:4200\s*\}/);
  assert.doesNotMatch(caddy, /(?:^|\n)\s*(?:aleprinting\.my\.id|www\.aleprinting\.my\.id)\s*\{/m);
  assert.doesNotMatch(caddy, /^\s*log\s*\{/m, "default access logs could capture the short-lived SSO callback ticket");
});

test("Auth and NARA run as separate unprivileged systemd services", () => {
  assert.match(authUnit, /^Description=NARA Cloud Owner Auth service$/m);
  assert.match(appUnit, /^Description=NARA Cloud application and AI gateway$/m);
  assert.match(authUnit, /^User=nara$/m);
  assert.match(appUnit, /^User=nara$/m);
  assert.match(authUnit, /^Group=nara$/m);
  assert.match(appUnit, /^Group=nara$/m);
  assert.match(authUnit, /^ExecStart=\/usr\/bin\/node dist\/apps\/authServer\.js$/m);
  assert.match(appUnit, /^ExecStart=\/usr\/bin\/node dist\/apps\/naraServer\.js$/m);
});

test("systemd units share only the protected environment file and required private database dependency", () => {
  for (const unit of [authUnit, appUnit]) {
    assert.match(unit, /^WorkingDirectory=\/opt\/nara-cloud\/current\/nara-cloud$/m);
    assert.match(unit, /^EnvironmentFile=\/etc\/nara-cloud\/nara-cloud\.env$/m);
    assert.match(unit, /^Requires=postgresql\.service$/m);
    assert.match(unit, /^After=network-online\.target postgresql\.service$/m);
    assert.match(unit, /^NoNewPrivileges=true$/m);
    assert.match(unit, /^ProtectSystem=strict$/m);
    assert.match(unit, /^ProtectHome=true$/m);
    assert.match(unit, /^UMask=0077$/m);
    assert.match(unit, /^RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6$/m);
    assert.doesNotMatch(unit, /(?:OPENAI|GEMINI|ANTHROPIC|AUTH_SESSION_SECRET|NARA_SESSION_SECRET|TICKET_PEPPER)=/);
  }
});

test("operator guide preserves the production deployment and secret-handling gates", () => {
  assert.match(guide, /PRE-DEPLOYMENT|not an installer/i);
  assert.match(guide, /aleprinting\.my\.id.*root website/i);
  assert.match(guide, /\/etc\/nara-cloud\/nara-cloud\.env/);
  assert.match(guide, /root:nara.*0640/);
  assert.match(guide, /does not create infrastructure/i);
  assert.match(guide, /Do not enable public access to the Node or PostgreSQL ports/i);
});
