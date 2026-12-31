import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Never the real services, whatever the .env file holds.
const settings = {
  DATABASE_URL: "postgresql://unused:unused@localhost:1/unused",
  JWT_SECRET: "test-secret",
  AI_PROVIDER: "google,openrouter",
  GEMINI_API_KEY: "gemini-key",
  GEMINI_MODEL: "gemini-3.5-flash-lite",
  OPENROUTER_API_KEY: "openrouter-key",
  OPENROUTER_BASE_URL: "https://openrouter.test/api/v1",
  CLOUDFLARE_API_TOKEN: "",
  CLOUDFLARE_ACCOUNT_ID: "",
  CLOUDFLARE_AI_MODEL: "",
};
Object.assign(process.env, settings);
const { serverEnv } = await import("@repo/backend/env");
const { completeAI } = await import("../dist/modules/ai/providers.js");

const realFetch = globalThis.fetch;
let calls = [];
let gemini;
const answer = (text, finishReason = "STOP") =>
  Response.json({
    candidates: [
      { finishReason, content: { role: "model", parts: [{ text }] } },
    ],
    usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 },
  });
globalThis.fetch = async (url, options) => {
  const request = new Request(url, options);
  const call = {
    url: request.url,
    key: request.headers.get("x-goog-api-key"),
    body: await request.json(),
  };
  calls.push(call);
  return new URL(call.url).host === "openrouter.test"
    ? Response.json({ choices: [{ message: { content: "from openrouter" } }] })
    : gemini(call);
};
beforeEach(() => {
  calls = [];
  gemini = () => answer("from gemini");
});
after(() => (globalThis.fetch = realFetch));

const ask = (extra = {}) =>
  completeAI({
    messages: [
      { role: "system", content: "Rules" },
      { role: "user", content: "Question" },
      { role: "assistant", content: "Wrong" },
      { role: "user", content: "Fix it" },
    ],
    size: "drawing",
    temperature: 0.2,
    reasoning: "none",
    ...extra,
  });

test("Google gets the conversation, picture and JSON setting", async () => {
  const text = await ask({
    json: true,
    image: { base64: "cG5n", mimeType: "image/png" },
  });
  assert.equal(text, "from gemini");
  assert.equal(calls.length, 1);
  const [{ url, key, body }] = calls;
  assert.match(
    url,
    /generativelanguage\.googleapis\.com.*gemini-3\.5-flash-lite:generateContent/,
  );
  assert.equal(key, "gemini-key");
  assert.deepEqual(
    body.contents.map(({ role }) => role),
    ["user", "model", "user"],
  );
  assert.equal(body.contents[0].parts[1].inlineData.data, "cG5n");
  assert.equal(body.contents[2].parts.length, 1);
  assert.equal(body.systemInstruction.parts[0].text, "Rules");
  assert.equal(body.generationConfig.responseMimeType, "application/json");
  assert.equal(body.generationConfig.maxOutputTokens, 16384);
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, "MINIMAL");
});

test("a Google answer that was cut off is reported as such", async () => {
  gemini = () => answer("half", "MAX_TOKENS");
  await assert.rejects(ask(), { code: "AI_TRUNCATED_COMPLETION" });
});

test("the next provider in the list takes over", async () => {
  gemini = () =>
    Response.json(
      { error: { code: 403, message: "no", status: "PERMISSION_DENIED" } },
      { status: 403 },
    );
  assert.equal(await ask(), "from openrouter");
});

test("cancelling stops without asking a backup", async () => {
  const abort = new AbortController();
  gemini = () => {
    abort.abort();
    throw new DOMException("Aborted", "AbortError");
  };
  await assert.rejects(ask({ signal: abort.signal }), {
    code: "AI_CANCELLED",
  });
  assert.equal(calls.length, 1);
});

test("AI_PROVIDER picks providers and explains mistakes", () => {
  const order = (extra) => {
    Object.assign(process.env, settings, extra);
    try {
      return serverEnv().AI_PROVIDERS_IN_ORDER;
    } finally {
      Object.assign(process.env, settings);
    }
  };
  assert.deepEqual(order({ AI_PROVIDER: "google" }), ["google"]);
  assert.deepEqual(order({ AI_PROVIDER: " Gemini , openrouter" }), [
    "google",
    "openrouter",
  ]);
  assert.deepEqual(order({ AI_PROVIDER: "" }), ["openrouter", "google"]);
  assert.throws(() => order({ AI_PROVIDER: "cf" }), /CLOUDFLARE_API_TOKEN/);
  assert.throws(() => order({ AI_PROVIDER: "chatgpt" }), /is not one of/);
  assert.throws(
    () =>
      order({ AI_PROVIDER: "", GEMINI_API_KEY: "", OPENROUTER_API_KEY: "" }),
    /set AI_PROVIDER/,
  );
});
