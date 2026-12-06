import { env } from "../../config/env.js";

import {
  OpenAiCompatibleProvider
} from "./openai-compatible.provider.js";

interface OpenRouterProviderOptions {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}

/**
 * OpenRouter uses the OpenAI-compatible Chat Completions protocol.
 * Its endpoint is intentionally fixed so callers cannot turn NARA
 * into an arbitrary server-side HTTP proxy.
 */
export class OpenRouterProvider
  extends OpenAiCompatibleProvider {
  constructor(
    options: OpenRouterProviderOptions = {}
  ) {
    super({
      id: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      // Empty string deliberately prevents the parent adapter from
      // falling back to COMPAT_API_KEY when OpenRouter is not configured.
      apiKey:
        options.apiKey ??
        env.OPENROUTER_API_KEY ??
        "",
      model:
        options.model ??
        env.OPENROUTER_MODEL,
      fetchImpl:
        options.fetchImpl
    });
  }
}
