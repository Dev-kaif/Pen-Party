import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { askWithKey, checkKey, generateVector, solve } from "@repo/ai";

const secret = "sk-personal-secret-12345";
const diagram = JSON.stringify({
  kind: "diagram",
  nodes: [
    { id: "a", label: "Start" },
    { id: "b", label: "End" },
  ],
  edges: [{ from: "a", to: "b" }],
});
const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

function fake(answer) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const call = {
      url: String(url),
      headers: new Headers(init.headers),
      body: JSON.parse(init.body),
    };
    calls.push(call);
    return answer(call);
  };
  return calls;
}
const openRouter = (content) =>
  Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
const google = (text) =>
  Response.json({
    candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }],
  });

test("OpenRouter is asked directly with the key and model", async () => {
  const calls = fake(({ body }) =>
    openRouter(body.max_tokens === 16 ? "diagram" : diagram),
  );
  const own = { provider: "openrouter", key: secret, model: "own/model" };
  const drawing = await generateVector(askWithKey(own), {
    prompt: "how a user logs in",
  });
  assert.equal(drawing.kind, "diagram");
  assert.equal(calls.length, 2);
  for (const { url, headers, body } of calls) {
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(headers.get("authorization"), `Bearer ${secret}`);
    assert.equal(body.model, "own/model");
  }
});

test("Google is asked directly, with the picture", async () => {
  const calls = fake(() =>
    google(
      '{"problems":[{"problem":"1 + 1","steps":[],"answer":"2","box":[0,0,500,500]}]}',
    ),
  );
  const [solution] = await solve(
    askWithKey({ provider: "google", key: secret }),
    { image: { base64: "AAAA", mimeType: "image/png" } },
  );
  assert.equal(solution.answer, "2");
  assert.equal(calls.length, 1);
  assert.match(
    calls[0].url,
    /^https:\/\/generativelanguage\.googleapis\.com\//,
  );
  assert.ok(!calls[0].url.includes(secret));
  assert.equal(calls[0].headers.get("x-goog-api-key"), secret);
  assert.equal(calls[0].body.contents[0].parts[1].inlineData.data, "AAAA");
});

test("a refused key is explained without repeating it", async () => {
  const calls = fake(() =>
    Response.json(
      { error: { code: 401, message: `Bad key ${secret}` } },
      { status: 401 },
    ),
  );
  const own = { provider: "openrouter", key: secret };
  for (const run of [
    () => checkKey(own),
    () => generateVector(askWithKey(own), { prompt: "a cat" }),
  ])
    await assert.rejects(run, (error) => {
      assert.equal(error.code, "AI_KEY_REJECTED");
      assert.ok(!error.message.includes(secret));
      return true;
    });
  assert.equal(calls.length, 2);
  fake(() => openRouter("ok"));
  await checkKey(own);
});
