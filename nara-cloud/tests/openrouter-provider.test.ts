import test from "node:test";
import assert from "node:assert/strict";

import {
  OpenRouterProvider
} from "../src/ai/providers/openrouter.provider.js";

import {
  AiProviderError
} from "../src/ai/types.js";

test(
  "OpenRouter uses the fixed Chat Completions endpoint and server-side bearer key",
  async () => {
    let url = "";
    let init: RequestInit | undefined;

    const fakeFetch =
      (async (input, options) => {
        url = String(input);
        init = options;

        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: "Halo dari OpenRouter"
                }
              }
            ],
            usage: {
              prompt_tokens: 9,
              completion_tokens: 4,
              total_tokens: 13
            }
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json"
            }
          }
        );
      }) as typeof fetch;

    const provider = new OpenRouterProvider({
      apiKey: "test-openrouter-key-not-real-123456",
      model: "openai/gpt-4o",
      fetchImpl: fakeFetch
    });

    assert.equal(provider.id, "openrouter");
    assert.equal(provider.configured(), true);

    const result = await provider.generate(
      {
        message: "Apa kabar?",
        history: [
          {
            role: "assistant",
            content: "Saya siap membantu."
          }
        ]
      },
      new AbortController().signal
    );

    assert.equal(
      url,
      "https://openrouter.ai/api/v1/chat/completions"
    );

    const headers = init?.headers as Record<string, string>;
    assert.equal(
      headers.Authorization,
      "Bearer test-openrouter-key-not-real-123456"
    );

    const body = JSON.parse(String(init?.body)) as {
      model: string;
      messages: Array<{ role: string; content: string }>;
      stream: boolean;
    };

    assert.equal(body.model, "openai/gpt-4o");
    assert.equal(body.stream, false);
    assert.equal(body.messages[0]?.role, "system");
    assert.equal(body.messages.at(-1)?.content, "Apa kabar?");
    assert.equal(result.provider, "openrouter");
    assert.equal(result.model, "openai/gpt-4o");
    assert.equal(result.text, "Halo dari OpenRouter");
    assert.equal(result.usage.totalTokens, 13);
    assert.equal(
      JSON.stringify(result).includes("test-openrouter-key"),
      false
    );
  }
);

test(
  "OpenRouter remains unconfigured without its own key",
  () => {
    const provider = new OpenRouterProvider({
      apiKey: "",
      model: "openai/gpt-4o"
    });

    assert.equal(provider.configured(), false);
  }
);

test(
  "OpenRouter stream classifies documented provider overload errors as retryable",
  async () => {
    const sse = [
      'data: {"error":{"code":500,"message":"busy","metadata":{"error_type":"server"}}}',
      "",
      ""
    ].join("\n");

    const provider = new OpenRouterProvider({
      apiKey: "test-openrouter-key-not-real-123456",
      model: "openai/gpt-4o",
      fetchImpl: (async () =>
        new Response(sse, {
          status: 200,
          headers: {
            "content-type": "text/event-stream"
          }
        })) as typeof fetch
    });

    await assert.rejects(
      () =>
        provider.stream(
          {
            message: "halo",
            history: []
          },
          new AbortController().signal,
          () => {}
        ),
      (error: unknown) => {
        assert.ok(error instanceof AiProviderError);
        assert.equal(error.retryable, true);
        assert.equal(error.code, "COMPAT_STREAM_ERROR");
        return true;
      }
    );
  }
);

test(
  "OpenRouter insufficient-credit response is not retryable",
  async () => {
    const provider = new OpenRouterProvider({
      apiKey: "test-openrouter-key-not-real-123456",
      model: "openai/gpt-4o",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 402,
              message: "Insufficient credits"
            }
          }),
          {
            status: 402,
            headers: {
              "content-type": "application/json"
            }
          }
        )) as typeof fetch
    });

    await assert.rejects(
      () =>
        provider.generate(
          {
            message: "halo",
            history: []
          },
          new AbortController().signal
        ),
      (error: unknown) => {
        assert.ok(error instanceof AiProviderError);
        assert.equal(error.httpStatus, 402);
        assert.equal(error.retryable, false);
        return true;
      }
    );
  }
);


test(
  "OpenRouter non-streaming top-level HTTP 200 server errors are retryable",
  async () => {
    const provider = new OpenRouterProvider({
      apiKey: "test-openrouter-key-not-real-123456",
      model: "openai/gpt-4o",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 500,
              message: "Internal server error",
              metadata: {
                error_type: "server"
              }
            }
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json"
            }
          }
        )) as typeof fetch
    });

    await assert.rejects(
      () =>
        provider.generate(
          {
            message: "halo",
            history: []
          },
          new AbortController().signal
        ),
      (error: unknown) => {
        assert.ok(error instanceof AiProviderError);
        assert.equal(error.code, "COMPAT_UPSTREAM_ERROR");
        assert.equal(error.retryable, true);
        return true;
      }
    );
  }
);

test(
  "OpenRouter non-streaming choice-level errors override partial content",
  async () => {
    const provider = new OpenRouterProvider({
      apiKey: "test-openrouter-key-not-real-123456",
      model: "openai/gpt-4o",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: "partial output"
                },
                error: {
                  code: 502,
                  message: "Provider disconnected",
                  metadata: {
                    error_type: "provider_unavailable"
                  }
                }
              }
            ]
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json"
            }
          }
        )) as typeof fetch
    });

    await assert.rejects(
      () =>
        provider.generate(
          {
            message: "halo",
            history: []
          },
          new AbortController().signal
        ),
      (error: unknown) => {
        assert.ok(error instanceof AiProviderError);
        assert.equal(error.code, "COMPAT_UPSTREAM_ERROR");
        assert.equal(error.retryable, true);
        return true;
      }
    );
  }
);

test(
  "OpenRouter non-streaming payment errors are not retryable",
  async () => {
    const provider = new OpenRouterProvider({
      apiKey: "test-openrouter-key-not-real-123456",
      model: "openai/gpt-4o",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 402,
              message: "Insufficient credits",
              metadata: {
                error_type: "payment_required"
              }
            }
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json"
            }
          }
        )) as typeof fetch
    });

    await assert.rejects(
      () =>
        provider.generate(
          {
            message: "halo",
            history: []
          },
          new AbortController().signal
        ),
      (error: unknown) => {
        assert.ok(error instanceof AiProviderError);
        assert.equal(error.code, "COMPAT_UPSTREAM_ERROR");
        assert.equal(error.retryable, false);
        return true;
      }
    );
  }
);
