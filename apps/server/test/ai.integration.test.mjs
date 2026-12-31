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
const { auth } = await import("@repo/auth");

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
    headers: { cookie: token, ...headers },
    body: form,
  });
};
const generate = (prompt) => post("generate/vector", { prompt });
const quota = async () =>
  (
    await realFetch(`${baseUrl}/api/ai/quota`, {
      headers: { cookie: token },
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
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const send = async (path, body) =>
    (
      await realFetch(`${baseUrl}/api/${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { cookie: token } : {}),
        },
        body: JSON.stringify(body),
      })
    ).json();
  const email = `ai-${Date.now()}@example.test`;
  const password = "password123";
  const { headers, response } = await auth.api.signUpEmail({
    body: { email, password, name: "Tester" },
    returnHeaders: true,
  });
  token = headers.getSetCookie()[0].split(";")[0];
  userId = Number(response.user.id);
  roomId = (await send("room", { name: `ai-${Date.now()}` })).room.id;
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

const solved = (...problems) =>
  JSON.stringify({ problems: problems.map((p) => ({ steps: [], ...p })) });

const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0])], {
  type: "image/png",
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
  answer = () => solved({ problem: "1 + 1", answer: "2" });
  const response = await post("analyze/ai", { image: png });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).problems[0].answer, "2");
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

test("a typed question is solved without a picture", async () => {
  await client.aiUsage.deleteMany({ where: { userId } });
  answer = () => solved({ problem: "3 × 240 + 90", answer: "810" });
  const response = await post("analyze/ai", { question: "3 × 240 + 90" });
  assert.equal(response.status, 200);
  assert.match(JSON.stringify(calls[0].body.messages), /3 × 240 \+ 90/);
  assert.equal((await post("analyze/ai", {})).status, 400);
});

test("people who can only view cannot use AI, and lose no request", async () => {
  await client.aiUsage.deleteMany({ where: { userId } });
  const role = (value) =>
    client.roomMember.update({
      where: { roomId_userId: { roomId, userId } },
      data: { role: value },
    });
  await role("VIEWER");
  try {
    for (const [path, fields] of [
      ["generate/vector", { prompt: "a cat" }],
      ["improve/vector", { prompt: "tidy", context: "[]" }],
      ["analyze/ai", { question: "1 + 1" }],
    ])
      assert.equal((await post(path, fields)).status, 403, path);
    assert.equal(calls.length, 0);
    assert.equal((await quota()).remaining, 3);
  } finally {
    await role("OWNER");
  }
});

test("small slips in a plot do not cost a second request", async () => {
  answer = () =>
    JSON.stringify({
      kind: "math",
      mode: "cartesian",
      expressions: ["sin(x)"],
      domain: ["-6.28", "6.28"],
      settings: { samples: 200, scale: 40 },
      summary: "Sine wave",
    });
  const plot = await (await generate("y = sin(x)")).json();
  assert.equal(calls.length, 1);
  assert.equal(plot.summary, "Sine wave");
  assert.deepEqual(plot.definition.domain, [-6.28, 6.28]);
});

test("improving returns only what changes, for up to 300 shapes", async () => {
  const context = (count) =>
    JSON.stringify(
      Array.from({ length: count }, (_, i) => ({
        element: { type: "circle", x: i * 9, y: 0, radiusX: 4, radiusY: 4 },
      })),
    );
  answer = () =>
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9" data-remove="s2"><title>Label added</title><text x="5" y="5">Hi</text></svg>';
  const improve = (count) =>
    post("improve/vector", { prompt: "add a label", context: context(count) });
  const response = await improve(300);
  assert.equal(response.status, 200);
  const { kind, shapes, summary } = await response.json();
  assert.deepEqual(
    [kind, summary, shapes.length],
    ["edit", "Label added", 300],
  );
  assert.deepEqual(shapes.slice(0, 2), [{ keep: 0 }, { keep: 2 }]);
  assert.equal(shapes.at(-1).element.content, "Hi");
  const asked = calls.length;
  const refused = await improve(301);
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).message, /up to 300/);
  assert.equal(
    (await post("improve/vector", { prompt: "x", context: "[7]" })).status,
    400,
  );
  assert.equal(calls.length, asked);
});

test("solutions are data, with math signs and without notes of the model", async () => {
  answer = () =>
    `Let me think...\n${solved(
      {
        problem: "3 * 240 + 90",
        steps: ["1. 3 * 240 = 720", "Step 2: 720/6 at 5 km/h", ""],
        answer: 810,
        box: [100, 200, 300, 400],
      },
      { problem: "smudge", steps: ["A guess"], answer: null, box: [1, 2] },
      { problem: "$\\\\frac{1}{2} \\\\times 3$", answer: "3/2" },
      { problem: "F = ?", answer: null, missing: "the angle." },
    )}`;
  const response = await post("analyze/ai", { image: png });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).problems, [
    {
      problem: "3 × 240 + 90",
      steps: ["3 × 240 = 720", "720 ÷ 6 at 5 km/h"],
      answer: "810",
      box: { left: 0.2, top: 0.1, right: 0.4, bottom: 0.3 },
    },
    { problem: "smudge", steps: [], answer: null, box: null },
    { problem: "(1) ÷ (2) × 3", steps: [], answer: "3\u20442", box: null },
    {
      problem: "F = ?",
      steps: [],
      answer: null,
      missing: "the angle",
      box: null,
    },
  ]);
});

test("nothing readable is an answer, plain talk is not", async () => {
  answer = () => '{"problems":[]}';
  const empty = await post("analyze/ai", { image: png });
  assert.deepEqual((await empty.json()).problems, []);
  answer = () => solved({ problem: "??", answer: null });
  assert.deepEqual(
    (await (await post("analyze/ai", { image: png })).json()).problems,
    [],
  );
  calls = [];
  const before = (await quota()).remaining;
  answer = () => "Hmm, first I should look at the digits";
  const talk = await post("analyze/ai", { image: png });
  assert.equal(talk.status, 502);
  assert.equal(calls.length, 2);
  assert.doesNotMatch(await talk.text(), /digits/);
  assert.equal((await quota()).remaining, before);
});

test("a question about a solution brings the solution along", async () => {
  const ask = (body) =>
    realFetch(`${baseUrl}/api/ask/ai`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: token },
      body: JSON.stringify({ roomId, ...body }),
    });
  answer = () => '{"reply":"Because 3 * 240 comes first."}';
  const body = {
    problems: [
      { problem: "3 × 240 + 90", steps: ["3 × 240 = 720"], answer: "810" },
    ],
    earlier: [{ question: "Sure?", answer: "Yes." }],
    question: "Why?",
  };
  const response = await ask(body);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reply, "Because 3 × 240 comes first.");
  assert.match(JSON.stringify(calls[0].body.messages), /720.*Sure\?.*Why\?/);
  assert.equal((await ask({ ...body, problems: [] })).status, 400);
  assert.equal((await ask({ ...body, question: " " })).status, 400);
  assert.equal((await ask({ ...body, roomId: 999999999 })).status, 404);
});

/** Someone of their own, as refunds are counted for a whole day. */
async function newPerson(run) {
  const mine = { token, userId, roomId };
  const { headers, response } = await auth.api.signUpEmail({
    body: {
      name: "Other",
      email: `other-${Date.now()}@example.test`,
      password: "Correct-Horse-9!",
    },
    returnHeaders: true,
  });
  token = headers.getSetCookie()[0].split(";")[0];
  userId = Number(response.user.id);
  const room = await client.room.create({
    data: {
      name: "Other",
      adminId: userId,
      members: { create: { userId, role: "OWNER" } },
    },
  });
  roomId = room.id;
  try {
    await run();
  } finally {
    await client.room.delete({ where: { id: roomId } });
    await client.user.delete({ where: { id: userId } });
    ({ token, userId, roomId } = mine);
  }
}

test("answers that cannot be used are not free forever", () =>
  newPerson(async () => {
    answer = () => "sorry, no";
    const statuses = [];
    for (let i = 0; i < 10; i++)
      statuses.push((await generate("flowchart of login")).status);
    // Five are given back, and three are the limit of the day.
    assert.deepEqual(statuses, [...Array(8).fill(502), 429, 429]);
    assert.equal(calls.length, 16);
    // A provider that is down never costs anyone a request.
    await client.aiUsage.deleteMany({ where: { userId } });
    answer = () => new Response("{}", { status: 503 });
    for (let i = 0; i < 4; i++)
      assert.equal((await generate("flowchart of login")).status, 502);
    assert.equal((await quota()).remaining, 3);
  }));

test("solving stops when the person is gone", () =>
  newPerson(async () => {
    const mocked = globalThis.fetch;
    let started, signal;
    const asked = new Promise((resolve) => (started = resolve));
    globalThis.fetch = (_url, options) => {
      signal = options.signal;
      started();
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason)),
      );
    };
    try {
      const controller = new AbortController();
      const form = new FormData();
      form.append("roomId", roomId);
      form.append("question", "1 + 1");
      const request = realFetch(`${baseUrl}/api/analyze/ai`, {
        method: "POST",
        headers: { cookie: token },
        body: form,
        signal: controller.signal,
      });
      await asked;
      controller.abort();
      await assert.rejects(request);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(signal.aborted, true);
    } finally {
      globalThis.fetch = mocked;
    }
  }));
