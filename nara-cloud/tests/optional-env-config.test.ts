import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test(
  "empty optional provider and backup environment values are accepted as unconfigured",
  () => {
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    const env = {
      ...process.env,
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://nara:test@127.0.0.1:5432/nara",
      PUBLIC_AUTH_ORIGIN: "http://127.0.0.1:4100",
      PUBLIC_NARA_ORIGIN: "http://127.0.0.1:4200",
      AUTH_SESSION_SECRET: "auth-session-secret-for-tests-only-0001",
      NARA_SESSION_SECRET: "nara-session-secret-for-tests-only-0002",
      TICKET_PEPPER: "ticket-pepper-for-tests-only-00000003",
      OPENAI_API_KEY: "",
      OPENROUTER_API_KEY: "",
      GEMINI_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      COMPAT_API_BASE_URL: "",
      COMPAT_API_KEY: "",
      COMPAT_MODEL: "",
      GOOGLE_DRIVE_CLIENT_ID: "",
      GOOGLE_DRIVE_CLIENT_SECRET: "",
      GOOGLE_DRIVE_REFRESH_TOKEN: "",
      GOOGLE_DRIVE_BACKUP_FOLDER_ID: ""
    };

    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "-e",
        'const { env } = await import("./src/config/env.js"); if (env.OPENROUTER_API_KEY) process.exit(2); console.log("optional provider settings accepted");'
      ],
      {
        cwd,
        env,
        encoding: "utf8"
      }
    );

    assert.equal(
      result.status,
      0,
      result.stderr || result.stdout
    );
    assert.match(result.stdout, /optional provider settings accepted/);
  }
);


test("public auth and NARA origins are canonicalized after bare-origin validation", () => {
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  const env = {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://nara:test@127.0.0.1:5432/nara",
    PUBLIC_AUTH_ORIGIN: "http://127.0.0.1:4100/",
    PUBLIC_NARA_ORIGIN: "http://127.0.0.1:4200/",
    AUTH_SESSION_SECRET: "auth-session-secret-for-tests-only-0001",
    NARA_SESSION_SECRET: "nara-session-secret-for-tests-only-0002",
    TICKET_PEPPER: "ticket-pepper-for-tests-only-00000003"
  };

  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      'const { env } = await import("./src/config/env.js"); console.log(JSON.stringify({ auth: env.PUBLIC_AUTH_ORIGIN, nara: env.PUBLIC_NARA_ORIGIN }));'
    ],
    {
      cwd,
      env,
      encoding: "utf8"
    }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.deepEqual(JSON.parse(result.stdout.trim()), {
    auth: "http://127.0.0.1:4100",
    nara: "http://127.0.0.1:4200"
  });
});

test("public origins with non-root paths remain rejected", () => {
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  const env = {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://nara:test@127.0.0.1:5432/nara",
    PUBLIC_AUTH_ORIGIN: "http://127.0.0.1:4100/ownernara/login",
    PUBLIC_NARA_ORIGIN: "http://127.0.0.1:4200",
    AUTH_SESSION_SECRET: "auth-session-secret-for-tests-only-0001",
    NARA_SESSION_SECRET: "nara-session-secret-for-tests-only-0002",
    TICKET_PEPPER: "ticket-pepper-for-tests-only-00000003"
  };

  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", 'await import("./src/config/env.js");'],
    { cwd, env, encoding: "utf8" }
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /PUBLIC_AUTH_ORIGIN harus berupa origin tanpa path\/query\/hash/);
});


test(
  "production permits all-interface binding only behind explicit managed-platform ingress",
  () => {
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    const baseEnv = {
      ...process.env,
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://nara:strong-test-password@db.internal:5432/nara",
      BIND_HOST: "0.0.0.0",
      AUTH_PORT: "4100",
      NARA_PORT: "4200",
      PUBLIC_AUTH_ORIGIN: "https://auth.example.invalid",
      PUBLIC_NARA_ORIGIN: "https://nara.example.invalid",
      AUTH_SESSION_SECRET: "auth-session-secret-for-production-tests-00001",
      NARA_SESSION_SECRET: "nara-session-secret-for-production-tests-00002",
      TICKET_PEPPER: "ticket-pepper-for-production-tests-00000003",
      OPENAI_API_KEY: "",
      OPENROUTER_API_KEY: "",
      GEMINI_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      COMPAT_API_BASE_URL: "",
      COMPAT_API_KEY: "",
      COMPAT_MODEL: "",
      GOOGLE_DRIVE_CLIENT_ID: "",
      GOOGLE_DRIVE_CLIENT_SECRET: "",
      GOOGLE_DRIVE_REFRESH_TOKEN: "",
      GOOGLE_DRIVE_BACKUP_FOLDER_ID: ""
    };
    const probe = (platformIngress: string) => spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "-e",
        'const { env } = await import("./src/config/env.js"); console.log("PLATFORM_INGRESS=" + env.PLATFORM_INGRESS);'
      ],
      {
        cwd,
        env: { ...baseEnv, PLATFORM_INGRESS: platformIngress },
        encoding: "utf8"
      }
    );

    const denied = probe("false");
    assert.notEqual(denied.status, 0);
    assert.match(denied.stderr + denied.stdout, /PLATFORM_INGRESS=true/);

    const allowed = probe("true");
    assert.equal(allowed.status, 0, allowed.stderr || allowed.stdout);
    assert.match(allowed.stdout, /PLATFORM_INGRESS=true/);
  }
);
