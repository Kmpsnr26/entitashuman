import {
  randomUUID
} from "node:crypto";

import express from "express";
import rateLimit from "express-rate-limit";

import {
  AiProviderError,
  type AiAttempt
} from "../ai/types.js";

import {
  AiChatSchema
} from "../ai/request.js";

import {
  AiGateway
} from "../ai/gateway.js";

import {
  OpenAiProvider
} from "../ai/providers/openai.provider.js";

import {
  GeminiProvider
} from "../ai/providers/gemini.provider.js";

import {
  AnthropicProvider
} from "../ai/providers/anthropic.provider.js";

import {
  OpenAiCompatibleProvider
} from "../ai/providers/openai-compatible.provider.js";

import {
  OpenRouterProvider
} from "../ai/providers/openrouter.provider.js";

import {
  requireApiAuth
} from "../middleware/requireAuth.js";

import {
  requireCsrf
} from "../middleware/requireCsrf.js";

import {
  requireTrustedOrigin
} from "../middleware/requireTrustedOrigin.js";

import {
  requireJsonContentType
} from "../middleware/requireJsonContentType.js";

import {
  recordAiUsage
} from "../services/ai-usage.service.js";

import { env } from "../config/env.js";
import { audit } from "../services/audit.service.js";
import {
  MANAGED_PROVIDER_IDS, listManagedProviders, readManagedProviderSecrets,
  saveManagedProvider, setManagedProviderEnabled, deleteManagedProvider,
  type ManagedProviderId, isProviderVaultReady
} from "../services/ai-provider-config.service.js";

const router =
  express.Router();

function createGateway(
  providers = [
    new OpenAiProvider(), new GeminiProvider(), new AnthropicProvider(), new OpenRouterProvider(), new OpenAiCompatibleProvider()
  ],
  excludedProviderIds: string[] = []
): AiGateway {
  const activeProviders = providers.filter(provider => !excludedProviderIds.includes(provider.id));
  const configuredIds = activeProviders.filter(provider => provider.configured()).map(provider => provider.id);
  const baseOrder = env.AI_PROVIDER_ORDER.split(",").map(value => value.trim()).filter(Boolean);
  return new AiGateway(activeProviders, [...new Set([...baseOrder, ...configuredIds])].join(","));
}

let activeGatewayProviders = [
  new OpenAiProvider(), new GeminiProvider(), new AnthropicProvider(), new OpenRouterProvider(), new OpenAiCompatibleProvider()
];
let gateway = createGateway(activeGatewayProviders);
let gatewayRevision = 0;

let managedRefreshFailures = 0;
let managedRefreshRetryAt = 0;
let managedRefreshInFlight: Promise<void> | null = null;
const MANAGED_REFRESH_SUCCESS_TTL_MS = 30_000;

function invalidateManagedGateway(providerId: ManagedProviderId): void {
  // Publish revocation immediately while retaining every unrelated working provider.
  gatewayRevision += 1;
  activeGatewayProviders = activeGatewayProviders.filter(provider => provider.id !== providerId);
  gateway = createGateway(activeGatewayProviders);
}

async function refreshGatewayAfterMutation(): Promise<void> {
  await refreshGateway();
  managedRefreshFailures = 0;
  managedRefreshRetryAt = Date.now() + MANAGED_REFRESH_SUCCESS_TTL_MS;
}

async function refreshGateway(): Promise<void> {
  const refreshRevision = gatewayRevision;
  const [secrets, states] = await Promise.all([readManagedProviderSecrets(), listManagedProviders()]);
  const managedIds = new Set(states.filter(item => item.configured).map(item => item.id));
  const defaults = [new OpenAiProvider(), new GeminiProvider(), new AnthropicProvider(), new OpenRouterProvider(), new OpenAiCompatibleProvider()]
    .filter(provider => !managedIds.has(provider.id as ManagedProviderId));
  const managed = secrets.map(item => {
    if (item.id === "openai") return new OpenAiProvider({ apiKey: item.key, model: item.model });
    if (item.id === "gemini") return new GeminiProvider({ apiKey: item.key, model: item.model });
    if (item.id === "anthropic") return new AnthropicProvider({ apiKey: item.key, model: item.model });
    if (item.id === "groq") return new OpenAiCompatibleProvider({ id: "groq", baseUrl: "https://api.groq.com/openai/v1", apiKey: item.key, model: item.model });
    return new OpenAiCompatibleProvider({ id: "openrouter", baseUrl: "https://openrouter.ai/api/v1", apiKey: item.key, model: item.model });
  });
  // A snapshot started before a provider mutation may never restore a revoked key.
  if (refreshRevision !== gatewayRevision) return;
  activeGatewayProviders = [...defaults, ...managed];
  gateway = createGateway(activeGatewayProviders);
}
async function recoverManagedGateway(): Promise<void> {
  if (managedRefreshInFlight) return managedRefreshInFlight;
  if (Date.now() < managedRefreshRetryAt) return;

  managedRefreshInFlight = (async () => {
    try {
      await refreshGateway();
      managedRefreshFailures = 0;
      // Keep the successful provider snapshot stable between requests. Mutations
      // bypass this cooldown through refreshGatewayAfterMutation().
      managedRefreshRetryAt = Date.now() + MANAGED_REFRESH_SUCCESS_TTL_MS;
    } catch {
      managedRefreshFailures = Math.min(managedRefreshFailures + 1, 5);
      managedRefreshRetryAt = Date.now() + Math.min(1000 * (2 ** (managedRefreshFailures - 1)), 30000);
      if (managedRefreshFailures === 5) {
        console.error("[AI CONFIG] Managed provider recovery remains unavailable; retrying at a 30-second maximum interval.");
      }
    } finally {
      managedRefreshInFlight = null;
    }
  })();
  return managedRefreshInFlight;
}

void recoverManagedGateway();

const aiLimiter =
  rateLimit({
    windowMs:
      60 * 1000,

    limit:
      30,

    standardHeaders:
      true,

    legacyHeaders:
      false,

    message: {
      error:
        "AI_RATE_LIMITED"
    }
  });

function publicError(
  error: unknown
): {
  code: string;
  status: number;
} {
  if (
    error instanceof
      AiProviderError
  ) {
    switch (
      error.code
    ) {
      case "AI_NO_PROVIDER":
        return {
          code:
            "AI_NO_PROVIDER",
          status:
            503
        };

      case "AI_PROVIDER_UNAVAILABLE":
        return {
          code:
            "AI_PROVIDER_UNAVAILABLE",
          status:
            503
        };

      case "AI_PROVIDER_CIRCUIT_OPEN":
        return {
          code:
            "AI_PROVIDER_CIRCUIT_OPEN",
          status:
            503
        };

      case "AI_NO_HEALTHY_PROVIDER":
        return {
          code:
            "AI_NO_HEALTHY_PROVIDER",
          status:
            503
        };

      case "AI_PROVIDER_TIMEOUT":
        return {
          code:
            "AI_PROVIDER_TIMEOUT",
          status:
            504
        };

      case "AI_GATEWAY_FAILED":
        return {
          code:
            "AI_GATEWAY_FAILED",
          status:
            502
        };

      default:
        break;
    }

    if (
      error.httpStatus ===
        408 ||
      error.httpStatus ===
        504
    ) {
      return {
        code:
          "AI_UPSTREAM_TIMEOUT",
        status:
          504
      };
    }

    if (
      error.httpStatus ===
        429
    ) {
      return {
        code:
          error.retryable
            ? "AI_UPSTREAM_RATE_LIMITED"
            : "AI_UPSTREAM_LIMIT_REACHED",
        status:
          503
      };
    }

    if (
      error.httpStatus ===
        401 ||
      error.httpStatus ===
        403
    ) {
      return {
        code:
          "AI_UPSTREAM_AUTH_ERROR",
        status:
          502
      };
    }

    if (
      typeof error.httpStatus ===
        "number" &&
      error.httpStatus >=
        500
    ) {
      return {
        code:
          "AI_UPSTREAM_UNAVAILABLE",
        status:
          503
      };
    }

    return {
      code:
        error.retryable
          ? "AI_UPSTREAM_ERROR"
          : "AI_UPSTREAM_REJECTED",
      status:
        502
    };
  }

  return {
    code:
      "AI_GATEWAY_ERROR",

    status:
      500
  };
}
function noStore(
  res:
    express.Response
): void {
  res.setHeader(
    "Cache-Control",
    "no-store, max-age=0"
  );

  res.setHeader(
    "Pragma",
    "no-cache"
  );
}

async function logAttempt(
  ownerId: string,
  requestId: string,
  attempt: AiAttempt
): Promise<void> {
  try {
    await recordAiUsage({
      ownerId,
      requestId,
      attempt
    });
  } catch (error) {
    console.error(
      "[AI USAGE LOG ERROR]",
      error
    );
  }
}

function writeSse(
  res: express.Response,
  event: string,
  data: unknown
): void {
  res.write(
    `event: ${event}\n`
  );

  res.write(
    `data: ${JSON.stringify(data)}\n\n`
  );
}

router.use(
  requireApiAuth
);

router.use(async (_req, _res, next) => {
  await recoverManagedGateway();
  next();
});

router.get("/providers/config", async (_req, res, next) => {
  noStore(res);
  try {
    return res.json({ providers: await listManagedProviders(), vaultReady: isProviderVaultReady() });
  } catch (error) { return next(error); }
});

router.put("/providers/config", requireTrustedOrigin, requireJsonContentType, requireCsrf, async (req, res, next) => {
  noStore(res);
  try {
    const id = String(req.body?.id ?? "").toLowerCase();
    const model = String(req.body?.model ?? "").trim();
    const apiKey = String(req.body?.apiKey ?? "");
    const enabled = req.body?.enabled !== false;
    if (!MANAGED_PROVIDER_IDS.includes(id as ManagedProviderId) || !apiKey || model.length < 1 || model.length > 120) {
      return res.status(400).json({ error: "INVALID_PROVIDER_CONFIGURATION" });
    }
    await saveManagedProvider(id as ManagedProviderId, model, apiKey, enabled);
    invalidateManagedGateway(id as ManagedProviderId);
    await audit({ userId: req.session.userId, eventType: "AI_PROVIDER_CONFIG_SAVED", request: req, metadata: { provider: id, enabled } });
    await refreshGatewayAfterMutation();
    return res.status(200).json({ ok: true, message: "Provider tersimpan. Kunci tidak akan dikirim kembali." });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("AI_PROVIDER_")) return res.status(400).json({ error: error.message });
    return next(error);
  }
});

router.post("/providers/:id/enable", requireTrustedOrigin, requireJsonContentType, requireCsrf, async (req, res, next) => {
  noStore(res);
  try {
    const id = String(req.params.id).toLowerCase();
    if (!MANAGED_PROVIDER_IDS.includes(id as ManagedProviderId)) return res.status(400).json({ error: "INVALID_PROVIDER" });
    await setManagedProviderEnabled(id as ManagedProviderId, req.body?.enabled === true);
    invalidateManagedGateway(id as ManagedProviderId);
    await audit({ userId: req.session.userId, eventType: "AI_PROVIDER_TOGGLED", request: req, metadata: { provider: id, enabled: req.body?.enabled === true } });
    await refreshGatewayAfterMutation();
    return res.json({ ok: true });
  } catch (error) { return next(error); }
});

router.post("/providers/:id/test", aiLimiter, requireTrustedOrigin, requireJsonContentType, requireCsrf, async (req, res) => {
  noStore(res);
  const id = String(req.params.id).toLowerCase();
  if (!MANAGED_PROVIDER_IDS.includes(id as ManagedProviderId)) return res.status(400).json({ error: "INVALID_PROVIDER" });
  try {
    const result = await gateway.generate({ message: "Reply with exactly: NARA_PROVIDER_TEST_OK", history: [] }, { provider: id });
    if (!result.text.trim()) return res.status(502).json({ error: "AI_PROVIDER_EMPTY_RESPONSE" });
    return res.json({ ok: true, provider: result.provider, model: result.model, responseReceived: true });
  } catch (error) {
    const failure = publicError(error);
    return res.status(failure.status).json({ error: failure.code });
  }
});

router.delete("/providers/:id", requireTrustedOrigin, requireCsrf, async (req, res, next) => {
  noStore(res);
  try {
    const id = String(req.params.id).toLowerCase();
    if (!MANAGED_PROVIDER_IDS.includes(id as ManagedProviderId)) return res.status(400).json({ error: "INVALID_PROVIDER" });
    await deleteManagedProvider(id as ManagedProviderId);
    invalidateManagedGateway(id as ManagedProviderId);
    await audit({ userId: req.session.userId, eventType: "AI_PROVIDER_REMOVED", request: req, metadata: { provider: id } });
    await refreshGatewayAfterMutation();
    return res.json({ ok: true });
  } catch (error) { return next(error); }
});

router.get(
  "/providers",
  (
    _req,
    res
  ) => {
    noStore(res);

    return res.json({
      providers:
        gateway.status()
    });
  }
);

router.post(
  "/chat",
  aiLimiter,
  requireTrustedOrigin,
  requireJsonContentType,
  requireCsrf,
  async (
    req,
    res,
    next
  ) => {
    try {
      noStore(res);

      const parsed =
        AiChatSchema.safeParse(
          req.body
        );

      if (!parsed.success) {
        return res
          .status(400)
          .json({
            error:
              "INVALID_AI_REQUEST"
          });
      }

      const requestId =
        randomUUID();

      const result =
        await gateway.generate(
          {
            message:
              parsed.data.message,

            history:
              parsed.data.history
          },
          {
            provider:
              parsed.data.provider,

            onAttempt:
              attempt =>
                logAttempt(
                  req.session
                    .userId!,
                  requestId,
                  attempt
                )
          }
        );

      return res.json({
        requestId,

        provider:
          result.provider,

        model:
          result.model,

        text:
          result.text,

        usage:
          result.usage,

        fallbackUsed:
          result.attempts.length >
          1
      });
    } catch (error) {
      const publicFailure =
        publicError(error);

      return res
        .status(
          publicFailure.status
        )
        .json({
          error:
            publicFailure.code
        });
    }
  }
);

router.post(
  "/stream",
  aiLimiter,
  requireTrustedOrigin,
  requireJsonContentType,
  requireCsrf,
  async (
    req,
    res
  ) => {
    noStore(res);

    const parsed =
      AiChatSchema.safeParse(
        req.body
      );

    if (!parsed.success) {
      return res
        .status(400)
        .json({
          error:
            "INVALID_AI_REQUEST"
        });
    }

    const requestId =
      randomUUID();

    const controller =
      new AbortController();

    const close =
      (): void => {
        controller.abort();
      };

    req.once(
      "aborted",
      close
    );

    res.once(
      "close",
      close
    );

    res.status(200);

    res.setHeader(
      "Content-Type",
      "text/event-stream; charset=utf-8"
    );

    res.setHeader(
      "Connection",
      "keep-alive"
    );

    res.setHeader(
      "X-Accel-Buffering",
      "no"
    );

    res.flushHeaders();

    writeSse(
      res,
      "request",
      {
        requestId
      }
    );

    try {
      const result =
        await gateway.stream(
          {
            message:
              parsed.data.message,

            history:
              parsed.data.history
          },
          {
            provider:
              parsed.data.provider,

            signal:
              controller.signal,

            onProvider:
              provider => {
                writeSse(
                  res,
                  "provider",
                  provider
                );
              },

            onDelta:
              delta => {
                writeSse(
                  res,
                  "delta",
                  {
                    text:
                      delta
                  }
                );
              },

            onAttempt:
              attempt =>
                logAttempt(
                  req.session
                    .userId!,
                  requestId,
                  attempt
                )
          }
        );

      writeSse(
        res,
        "done",
        {
          provider:
            result.completed
              .provider,

          model:
            result.completed
              .model,

          usage:
            result.completed
              .usage,

          fallbackUsed:
            result.attempts
              .length >
            1
        }
      );

      res.end();
    } catch (error) {
      if (
        controller.signal
          .aborted
      ) {
        return;
      }

      const publicFailure =
        publicError(error);

      writeSse(
        res,
        "error",
        {
          error:
            publicFailure.code
        }
      );

      res.end();
    } finally {
      req.off(
        "aborted",
        close
      );

      res.off(
        "close",
        close
      );
    }
  }
);

export {
  router as aiRouter
};
