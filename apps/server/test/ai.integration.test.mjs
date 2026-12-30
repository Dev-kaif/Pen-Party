import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

// Never the real services, whatever the .env file holds.
Object.assign(process.env, {
  AI_PROVIDER: "openrouter,cloudflare",
  OPENROUTER_API_KEY: "test-key",
  OPENROUTER_MODEL: "test/model",
  OPENROUTER_BASE_URL: "https://openrouter.test/api/v1",
  CLOUDFLARE_API_TOKEN: "test-token",
  CLOUDFLARE_ACCOUNT_ID: "test-account",
  CLOUDFLARE_AI_MODEL: "@cf/test/model",
  AI_DAILY_LIMIT: "3",
  AI_RATE_LIMIT: "1000",
  AI_MAX_CONCURRENT_PER_USER: "20",
});
const { createApp } = await import("../dist/app.js");
const { obviousTask } = await import("@repo/ai");
const { client } = await import("@repo/db/client");

const diagram = (extra = {}) =>
  JSON.stringify({
    kind: "diagram",
    nodes: [
      { id: "a", label: "Start" },
      { id: "b", label: "End" },
    ],
    edges: [{ from: "a", to: "b", label: null }],
    ...extra,
  });
const realFetch = globalThis.fetch;
let server, baseUrl, token, userId, roomId;
let calls = [];
let answer = () => diagram();

const post = (path, fields, headers = {}) => {
  const form = new FormData();
  for (const [name, value] of Object.entries({ roomId, ...fields }))
    form.append(name, value);
  return realFetch(`${baseUrl}/api/${path}`, {
    method: "POST",
    headers: { authorization: token, ...headers },
    body: form,
  });
};
const generate = (prompt) => post("generate/vector", { prompt });
const quota = async () =>
  (
    await realFetch(`${baseUrl}/api/ai/quota`, {
      headers: { authorization: token },
    })
  ).json();

before(async () => {
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    const call = {
      key: new Headers(options.headers).get("authorization"),
      host: new URL(url).host,
      body,
      word: body.max_tokens === 16,
    };
    calls.push(call);
    const result = answer(call, calls.length);
    if (result instanceof Response) return result;
    const completion = {
      choices: [{ finish_reason: "stop", message: { content: result } }],
    };
    return Response.json(
      call.host === "openrouter.test"
        ? completion
        : { success: true, result: completion },
    );
  };
  server = createApp("*").listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const send = async (path, body) =>
    (
      await realFetch(`${baseUrl}/api/${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: token } : {}),
        },
        body: JSON.stringify(body),
      })
    ).json();
  const email = `ai-${Date.now()}@example.test`;
  const password = "password123";
  await send("signup", {
    email,
    password,
    name: "Tester",
    username: `ai${Date.now()}`,
  });
  const signin = await send("signin", { email, password });
  token = signin.token ?? signin.authorization;
  userId = (await client.user.findUnique({ where: { email } })).id;
  roomId = (await send("room", { roomName: `ai-${Date.now()}` })).room.id;
});

beforeEach(async () => {
  calls = [];
  answer = () => diagram();
  await client.aiUsage.deleteMany({ where: { userId } });
});

after(async () => {
  globalThis.fetch = realFetch;
  if (roomId) await client.room.delete({ where: { id: roomId } });
  if (userId) await client.user.delete({ where: { id: userId } });
  await new Promise((resolve) => server.close(resolve));
  await client.$disconnect();
});

test("only unmistakable requests skip the model", () => {
  for (const prompt of ["A flowchart of login", "mind map of biology"])
    assert.equal(obviousTask(prompt), "diagram");
  for (const prompt of ["y = x^2", "plot r = 2cos(3theta)", "f(x)=sin(x)"])
    assert.equal(obviousTask(prompt), "math");
  for (const prompt of [
    "spring flowers in a garden",
    "polar bear on ice",
    "spiral staircase",
    "how a user logs in, step by step",
  ])
    assert.equal(obviousTask(prompt), null, prompt);
});

test("the model chooses the kind of drawing", async () => {
  answer = ({ word }) =>
    word
      ? "illustration"
      : 'Here it is:\n```svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="#ff0000"/></svg>\n```';
  const response = await generate("spring flowers in a garden");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).kind, "elements");
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.reasoning.effort, "none");

  calls = [];
  answer = ({ word }) => (word ? "Diagram." : diagram());
  const plan = await (await generate("how a user logs in")).json();
  assert.equal(plan.kind, "diagram");
  assert.equal(plan.layout, "flow");
  assert.deepEqual(calls[1].body.response_format, { type: "json_object" });
  assert.equal(calls[1].body.reasoning.effort, "low");
});

test("a bad answer is sent back once with the reason", async () => {
  answer = (_call, count) =>
    count === 1 ? diagram({ edges: [{ from: "a", to: "ghost" }] }) : diagram();
  assert.equal((await generate("flowchart of login")).status, 200);
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.messages.at(-1).content, /ghost/);

  calls = [];
  answer = () => "sorry, no";
  const failed = await generate("flowchart of login");
  assert.equal(failed.status, 502);
  assert.match((await failed.json()).message, /could not draw/);
  assert.equal(calls.length, 2);
  // Only the one that worked was counted.
  assert.equal((await quota()).remaining, 2);
});

test("Cloudflare takes over when OpenRouter fails", async () => {
  answer = ({ host }) =>
    host === "openrouter.test"
      ? Response.json({ error: { code: 402, message: "x" } }, { status: 402 })
      : diagram();
  assert.equal((await generate("flowchart of login")).status, 200);
  assert.deepEqual(
    calls.map(({ host }) => host),
    ["openrouter.test", "api.cloudflare.com"],
  );

  answer = () => new Response("{}", { status: 402 });
  const failed = await generate("flowchart of login");
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).code, "AI_PROVIDER_LIMIT");
});

test("the daily limit holds for requests sent together", async () => {
  const statuses = await Promise.all(
    Array.from({ length: 8 }, () =>
      generate("flowchart of login").then(({ status }) => status),
    ),
  );
  assert.equal(statuses.filter((status) => status === 200).length, 3);
  assert.equal(statuses.filter((status) => status === 429).length, 5);
  const left = await quota();
  assert.equal(left.remaining, 0);
  assert.equal(left.limit, 3);
  assert.ok(new Date(left.resetsAt) > new Date());

  // Yesterday's requests do not count.
  await client.$executeRaw`UPDATE "AiUsage" SET "day" = "day" - 1 WHERE "userId" = ${userId}`;
  assert.equal((await quota()).remaining, 3);
});

test("solving sends the picture and counts too", async () => {
  answer = () => '{"analysisResult":[{"expr":"1+1","result":"2"}]}';
  const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0])], {
    type: "image/png",
  });
  const response = await post("analyze/ai", { image: png });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).analysisResult[0].result, "2");
  const [, picture] = calls[0].body.messages[1].content;
  assert.match(picture.image_url.url, /^data:image\/png;base64,/);
  assert.equal((await quota()).remaining, 2);
});

test("the server takes no personal keys", async () => {
  const own = {
    "x-ai-provider": "openrouter",
    "x-ai-key": "sk-personal-secret-12345",
  };
  answer = ({ word }) => (word ? "diagram" : diagram());
  const before = (await quota()).remaining;
  const sent = await post("generate/vector", { prompt: "a login" }, own);
  assert.equal(sent.status, 200);
  assert.ok(calls.length);
  for (const { key } of calls) assert.equal(key, "Bearer test-key");
  assert.equal((await quota()).remaining, before - 1);
  assert.equal((await post("ai/check-key", {}, own)).status, 404);
});
