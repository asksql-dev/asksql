import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { AIClient } from "./client.js";
import type { AIConfig } from "./client.js";

const baseConfig: AIConfig = {
  baseUrl: "https://api.test.com/v1",
  apiKey: "test-key",
  model: "test-model",
  maxTokens: 100,
  temperature: 0.3,
  timeoutMs: 5000,
};

function mockFetchResponse(body: object, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  });
}

describe("AIClient", () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
  });

  // ── Successful calls ────────────────────────────────────────────

  it("returns raw text response when parseJson is false", async () => {
    globalThis.fetch = mockFetchResponse({
      choices: [{ message: { content: "Hello world" } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });

    const client = new AIClient(baseConfig);
    const result = await client.call([{ role: "user", content: "test" }]);

    expect(result.success).toBe(true);
    expect(result.rawResponse).toBe("Hello world");
    expect(result.tokenUsage).toBeDefined();
    expect(result.tokenUsage!.promptTokens).toBe(10);
    expect(result.tokenUsage!.completionTokens).toBe(5);
  });

  it("parses JSON response when parseJson is true", async () => {
    globalThis.fetch = mockFetchResponse({
      choices: [{ message: { content: '{"sql": "SELECT 1"}' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });

    const client = new AIClient(baseConfig);
    const result = await client.call<{ sql: string }>(
      [{ role: "user", content: "test" }],
      true,
    );

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ sql: "SELECT 1" });
  });

  it("extracts JSON from markdown fences", async () => {
    globalThis.fetch = mockFetchResponse({
      choices: [{ message: { content: '```json\n{"sql": "SELECT 1"}\n```' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });

    const client = new AIClient(baseConfig);
    const result = await client.call<{ sql: string }>(
      [{ role: "user", content: "test" }],
      true,
    );

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ sql: "SELECT 1" });
  });

  it("extracts raw JSON object from mixed content", async () => {
    globalThis.fetch = mockFetchResponse({
      choices: [{ message: { content: 'Here is the result: {"sql": "SELECT 1"} done.' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });

    const client = new AIClient(baseConfig);
    const result = await client.call<{ sql: string }>(
      [{ role: "user", content: "test" }],
      true,
    );

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ sql: "SELECT 1" });
  });

  it("returns error for unparseable JSON", async () => {
    globalThis.fetch = mockFetchResponse({
      choices: [{ message: { content: "not json at all" } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });

    const client = new AIClient(baseConfig);
    const result = await client.call(
      [{ role: "user", content: "test" }],
      true,
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain("Failed to parse JSON");
  });

  // ── Cost calculation ────────────────────────────────────────────

  it("calculates cost with default DeepSeek pricing", async () => {
    globalThis.fetch = mockFetchResponse({
      choices: [{ message: { content: "ok" } }],
      usage: { prompt_tokens: 1000000, completion_tokens: 1000000, total_tokens: 2000000 },
    });

    const client = new AIClient(baseConfig);
    const result = await client.call([{ role: "user", content: "test" }]);

    // Default: 0.07/1M prompt + 0.14/1M completion = 0.21
    expect(result.tokenUsage!.estimatedCost).toBeCloseTo(0.21, 2);
  });

  it("calculates cost with custom pricing", async () => {
    globalThis.fetch = mockFetchResponse({
      choices: [{ message: { content: "ok" } }],
      usage: { prompt_tokens: 1000000, completion_tokens: 1000000, total_tokens: 2000000 },
    });

    const client = new AIClient({
      ...baseConfig,
      promptPricePerMillion: 5.0,
      completionPricePerMillion: 15.0,
    });
    const result = await client.call([{ role: "user", content: "test" }]);

    expect(result.tokenUsage!.estimatedCost).toBeCloseTo(20.0, 2);
  });

  // ── Error handling ──────────────────────────────────────────────

  it("does not retry on 400 error", async () => {
    const mockFetch = mockFetchResponse({ error: "bad request" }, 400);
    globalThis.fetch = mockFetch;

    const client = new AIClient(baseConfig);
    const result = await client.call([{ role: "user", content: "test" }]);

    expect(result.success).toBe(false);
    expect(result.error).toContain("400");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("retries on 429 error", async () => {
    let callCount = 0;
    globalThis.fetch = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount < 3) {
        return Promise.resolve({
          ok: false,
          status: 429,
          text: () => Promise.resolve("rate limited"),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          choices: [{ message: { content: "ok" } }],
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
        }),
      });
    });

    const client = new AIClient(baseConfig);
    const result = await client.call([{ role: "user", content: "test" }]);

    expect(result.success).toBe(true);
    expect(callCount).toBe(3);
  });

  it("retries on 500 error", async () => {
    let callCount = 0;
    globalThis.fetch = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount < 2) {
        return Promise.resolve({
          ok: false,
          status: 500,
          text: () => Promise.resolve("server error"),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          choices: [{ message: { content: "ok" } }],
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
        }),
      });
    });

    const client = new AIClient(baseConfig);
    const result = await client.call([{ role: "user", content: "test" }]);

    expect(result.success).toBe(true);
    expect(callCount).toBe(2);
  });

  it("returns error when all retries exhausted", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: () => Promise.resolve("server error"),
    });

    const client = new AIClient(baseConfig);
    const result = await client.call([{ role: "user", content: "test" }]);

    expect(result.success).toBe(false);
    expect(result.error).toContain("500");
  });

  it("handles abort/timeout error", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new DOMException("The operation was aborted", "AbortError"));

    const client = new AIClient({ ...baseConfig, timeoutMs: 1 });
    const result = await client.call([{ role: "user", content: "test" }]);

    expect(result.success).toBe(false);
    expect(result.error).toContain("timeout");
  });

  // ── Request format ──────────────────────────────────────────────

  it("sends correct request format", async () => {
    const mockFetch = mockFetchResponse({
      choices: [{ message: { content: "ok" } }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    });
    globalThis.fetch = mockFetch;

    const client = new AIClient(baseConfig);
    await client.call([{ role: "user", content: "test" }]);

    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.test.com/v1/chat/completions",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
          Authorization: "Bearer test-key",
        }),
      }),
    );

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.model).toBe("test-model");
    expect(body.temperature).toBe(0.3);
    expect(body.max_tokens).toBe(100);
  });

  // ── Missing usage ───────────────────────────────────────────────

  it("handles response without usage field", async () => {
    globalThis.fetch = mockFetchResponse({
      choices: [{ message: { content: "ok" } }],
    });

    const client = new AIClient(baseConfig);
    const result = await client.call([{ role: "user", content: "test" }]);

    expect(result.success).toBe(true);
    expect(result.tokenUsage!.promptTokens).toBe(0);
    expect(result.tokenUsage!.completionTokens).toBe(0);
  });
});
