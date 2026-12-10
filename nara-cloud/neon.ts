import { defineConfig } from "@neon/config/v1";

/**
 * NARA Cloud Neon infrastructure policy.
 *
 * Target is linked separately through the Neon CLI:
 *   org: org-dry-voice-89342778
 *   project: dark-base-91328628
 *   branch: production
 *
 * This file is declarative only. It does not provision anything until an
 * operator reviews `neon config plan` and explicitly runs `neon deploy`.
 */
export default defineConfig({
  // Postgres is included by every Neon project. NARA continues using pg and
  // the existing DATABASE_URL connection pool.
  aiGateway: true,

  // Keep uploads and backups private. Never expose these buckets publicly.
  buckets: {
    "nara-uploads": {},
    "nara-backups": {}
  },

  // Small non-sensitive endpoint to verify the Functions runtime. The
  // existing Express Auth and NARA servers remain the primary application.
  functions: {
    narahealth: {
      name: "NARA Cloud health check",
      source: "./functions/narahealth.ts"
    }
  },

  // Neon Realtime is currently declared under preview in the config schema.
  // Application subscriptions still need a separate integration and tests.
  preview: {
    realtime: true
  }
});
