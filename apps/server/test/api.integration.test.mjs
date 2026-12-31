import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../dist/app.js";
import { client, joinRoomWithCode } from "@repo/db/client";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { auth } from "@repo/auth";
import { authEnv } from "@repo/backend/env";

const bcrypt = createRequire(import.meta.resolve("@repo/auth"))("bcrypt");

const ORIGIN = authEnv().CORS_ORIGINS[0];
/** Signs someone up the way the app does and returns their session cookie. */
async function person(label) {
  const { headers, response } = await auth.api.signUpEmail({
    body: {
      name: label,
      email: `${label.replace(/\W/g, "")}-${randomUUID()}@example.test`,
      password: "local-test-password",
    },
    returnHeaders: true,
  });
  const cookie = headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return { id: Number(response.user.id), cookie };
}

let httpServer;
let baseUrl;
let email;
let userId;
let roomId;
let outsider;

before(async () => {
  await client.$connect();
  email = `batch011-${Date.now()}@example.test`;
  httpServer = createApp().listen(0, "127.0.0.1");
  await once(httpServer, "listening");
  baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
});

after(async () => {
  if (roomId)
    await client.room.delete({ where: { id: roomId } }).catch(() => {});
  if (userId)
    await client.user.delete({ where: { id: userId } }).catch(() => {});
  if (outsider)
    await client.user.delete({ where: { id: outsider.id } }).catch(() => {});
  if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
  await client.$disconnect();
});

test("signup, signin, protected room APIs and content clearing retain API contracts", async () => {
  const authRequest = (path, body, origin = ORIGIN) =>
    fetch(`${baseUrl}/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify(body),
    });
  const password = "local-test-password";
  const signup = await authRequest("sign-up/email", {
    email: email.toUpperCase(),
    name: "  Test User ",
    password,
  });
  assert.equal(signup.status, 200);
  assert.equal(signup.headers.get("access-control-allow-origin"), ORIGIN);
  assert.equal(signup.headers.get("access-control-allow-credentials"), "true");
  const user = await client.user.findUnique({ where: { email } });
  userId = user.id;
  assert.equal(user.name, "Test User");

  for (const [body, status] of [
    [{ email, name: "Again", password }, 422],
    [{ email: `short-${email}`, name: "Short", password: "short" }, 400],
    [{ email: `blank-${email}`, name: "  ", password }, 400],
    [{ email: `long-${email}`, name: "x".repeat(51), password }, 400],
  ])
    assert.equal((await authRequest("sign-up/email", body)).status, status);
  assert.equal(
    (await authRequest("sign-in/email", { email, password: "wrong-password" }))
      .status,
    401,
  );
  assert.equal(
    (
      await authRequest(
        "sign-in/email",
        { email, password },
        "https://evil.example",
      )
    ).status,
    403,
  );

  const signin = await authRequest("sign-in/email", { email, password });
  assert.equal(signin.status, 200);
  const setCookie = signin.headers.getSetCookie()[0];
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  const cookie = setCookie.split(";")[0];
  const headers = { cookie, "content-type": "application/json" };

  // Changing any part of the cookie makes it worthless.
  const forged = await fetch(`${baseUrl}/api/rooms`, {
    headers: {
      cookie: cookie.replace(/=(.)/, (_, c) => `=${c === "a" ? "b" : "a"}`),
    },
  });
  assert.equal(forged.status, 401);

  const unauthenticatedAi = await fetch(`${baseUrl}/api/analyze/ai`, {
    method: "POST",
  });
  assert.equal(unauthenticatedAi.status, 401);
  for (let attempt = 0; attempt < 10; attempt++) {
    const missingImage = await fetch(`${baseUrl}/api/analyze/ai`, {
      method: "POST",
      headers: { cookie },
    });
    assert.equal(missingImage.status, 400);
  }
  const limitedAi = await fetch(`${baseUrl}/api/analyze/ai`, {
    method: "POST",
    headers: { cookie },
  });
  assert.equal(limitedAi.status, 429);

  const created = await fetch(`${baseUrl}/api/room`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name: "Physics" }),
  });
  assert.equal(created.status, 201);
  const roomBody = await created.json();
  roomId = roomBody.room.id;
  assert.equal(
    (
      await client.roomMember.findUnique({
        where: { roomId_userId: { roomId, userId } },
      })
    ).role,
    "OWNER",
  );
  assert.ok(await client.canvas.findUnique({ where: { roomId } }));

  const rooms = await fetch(`${baseUrl}/api/rooms`, { headers });
  assert.equal(
    (await rooms.json()).rooms.some((room) => room.id === roomId),
    true,
  );
  const details = await fetch(`${baseUrl}/api/room/${roomId}/details`, {
    headers,
  });
  const { room: detailed } = await details.json();
  assert.equal(detailed.role, "OWNER");
  assert.equal("invites" in detailed, false);
  const canvas = await client.canvas.findUnique({ where: { roomId } });
  await client.canvasElement.create({
    data: {
      id: `${canvas.id}:clear-shape`,
      canvasId: canvas.id,
      revision: 1n,
      properties: { id: "clear-shape", type: "text" },
    },
  });
  await client.canvasOperation.create({
    data: {
      operationId: `clear-${Date.now()}`,
      canvasId: canvas.id,
      revision: 1n,
      actorId: userId,
      kind: "upsert_element",
      payload: { id: "clear-shape" },
    },
  });
  await client.canvas.update({
    where: { id: canvas.id },
    data: { revision: 1n },
  });
  await client.canvasSnapshot.create({
    data: { canvasId: canvas.id, revision: 1n, state: { shapes: [] } },
  });
  const cleared = await fetch(`${baseUrl}/api/room/delete/content/${roomId}`, {
    method: "DELETE",
    headers,
  });
  assert.equal(cleared.status, 200);
  assert.equal(
    await client.canvasElement.count({ where: { canvasId: canvas.id } }),
    0,
  );
  // The history stays, with the clearing as its latest entry.
  const operations = await client.canvasOperation.findMany({
    where: { canvasId: canvas.id },
    orderBy: { revision: "asc" },
  });
  assert.deepEqual(
    operations.map(({ kind }) => kind),
    ["upsert_element", "clear"],
  );
  assert.equal(
    await client.canvasSnapshot.count({ where: { canvasId: canvas.id } }),
    0,
  );
  const unauthorized = await fetch(`${baseUrl}/api/rooms`);
  assert.equal(unauthorized.status, 401);

  outsider = await person("Room outsider");
  const outsiderHeaders = { cookie: outsider.cookie };
  const deniedRoom = await fetch(`${baseUrl}/api/room/${roomId}/details`, {
    headers: outsiderHeaders,
  });
  assert.equal(deniedRoom.status, 404);
  const deniedClear = await fetch(
    `${baseUrl}/api/room/delete/content/${roomId}`,
    { method: "DELETE", headers: outsiderHeaders },
  );
  assert.equal(deniedClear.status, 404);
  const deniedDelete = await fetch(`${baseUrl}/api/room/delete/${roomId}`, {
    method: "DELETE",
    headers: outsiderHeaders,
  });
  assert.equal(deniedDelete.status, 404);

  await client.roomMember.create({
    data: { roomId, userId: outsider.id, role: "VIEWER" },
  });
  const viewerClear = await fetch(
    `${baseUrl}/api/room/delete/content/${roomId}`,
    { method: "DELETE", headers: outsiderHeaders },
  );
  assert.equal(viewerClear.status, 403);
  const allowedRoom = await fetch(`${baseUrl}/api/room/${roomId}/details`, {
    headers: outsiderHeaders,
  });
  assert.equal(allowedRoom.status, 200);
  const leave = await fetch(
    `${baseUrl}/api/room/${roomId}/members/${outsider.id}`,
    { method: "DELETE", headers: outsiderHeaders },
  );
  assert.equal(leave.status, 204);
});

test("only the code lets people into a room, and only while it is valid", async () => {
  const makeUser = async (label) => {
    const user = await person(label);
    const call = async (method, path, body) => {
      const response = await fetch(`${baseUrl}/api${path}`, {
        method,
        headers: { cookie: user.cookie, "content-type": "application/json" },
        body: body && JSON.stringify(body),
      });
      const text = await response.text();
      return { status: response.status, ...(text ? JSON.parse(text) : {}) };
    };
    return { id: user.id, call };
  };
  const people = [];
  const ids = [];
  try {
    for (const label of ["owner", "editor", "viewer", "guesser"])
      people.push(await makeUser(label));
    const [owner, editor, viewer, guesser] = people;

    // One name for one of their rooms, also when sent twice at once.
    const same = await Promise.all(
      ["Physics", "  physics "].map((name) =>
        owner.call("POST", "/room", { name }),
      ),
    );
    assert.deepEqual(same.map(({ status }) => status).sort(), [201, 409]);
    assert.equal(
      same.find(({ status }) => status === 409).code,
      "ROOM_NAME_TAKEN",
    );
    ids.push(same.find(({ status }) => status === 201).room.id);
    await owner.call("PATCH", `/room/${ids[0]}`, { name: "Physics" });
    const other = await owner.call("POST", "/room", { name: " Wave   lab " });
    assert.equal(other.room.name, "Wave lab");
    ids.push(other.room.id);
    assert.equal(
      (await owner.call("PATCH", `/room/${other.room.id}`, { name: "PHYSICS" }))
        .status,
      409,
    );
    // Someone else can have the same one.
    const theirs = await guesser.call("POST", "/room", { name: "Physics" });
    assert.equal(theirs.status, 201);
    ids.push(theirs.room.id);
    const [id] = ids;
    assert.equal(
      (await owner.call("POST", "/room", { name: "  " })).status,
      400,
    );

    // Knowing the name or the address gives nothing.
    assert.equal((await editor.call("GET", `/room/${id}/details`)).status, 404);
    assert.equal((await editor.call("GET", `/room/${id}/canvas`)).status, 404);
    assert.equal((await editor.call("GET", `/room/${id}/invite`)).status, 404);
    assert.equal(
      (await editor.call("POST", "/room/join", { code: "Physics" })).status,
      404,
    );

    const { codes } = await owner.call("GET", `/room/${id}/invite`);
    assert.deepEqual(Object.keys(codes).sort(), ["EDITOR", "VIEWER"]);
    for (const each of Object.values(codes))
      assert.match(each, /^[0-9A-HJKMNP-TV-Z]{8}$/);
    assert.notEqual(codes.EDITOR, codes.VIEWER);
    const code = codes.EDITOR;
    const typed = ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `;
    const joined = await editor.call("POST", "/room/join", { code: typed });
    assert.equal(joined.status, 200);
    assert.deepEqual(joined.room, { id, name: "Physics", role: "EDITOR" });
    assert.deepEqual(
      (await editor.call("GET", `/room/${id}/invite`)).codes,
      codes,
    );

    // The code decides what new people may do.
    // Three times at once, as a double click can do.
    const joins = await Promise.all(
      [1, 2, 3].map(() =>
        viewer.call("POST", "/room/join", { code: codes.VIEWER }),
      ),
    );
    assert.deepEqual(
      joins.map(({ status, room }) => [status, room?.role]),
      Array(3).fill([200, "VIEWER"]),
    );
    // No code takes access away.
    assert.equal(
      (await editor.call("POST", "/room/join", { code: codes.VIEWER })).room
        .role,
      "EDITOR",
    );
    for (const each of Object.values(codes))
      assert.equal(
        (await owner.call("POST", "/room/join", { code: each })).room.role,
        "OWNER",
      );
    assert.equal((await viewer.call("GET", `/room/${id}/invite`)).status, 403);
    const listed = (await viewer.call("GET", "/rooms")).rooms;
    assert.equal(listed.length, 1);
    assert.equal(listed[0].role, "VIEWER");
    assert.equal("invites" in listed[0], false);

    // The code for editing lifts a viewer.
    assert.equal(
      (await viewer.call("POST", "/room/join", { code })).room.role,
      "EDITOR",
    );
    const setRole = (person, role) =>
      owner.call("PATCH", `/room/${id}/members/${person.id}`, { role });
    assert.equal((await setRole(viewer, "VIEWER")).member.role, "VIEWER");
    assert.equal((await setRole(owner, "VIEWER")).code, "OWNER_REQUIRED");
    // Changing a role never lets anyone in.
    assert.equal((await setRole(guesser, "EDITOR")).code, "MEMBER_NOT_FOUND");
    assert.equal(
      (await guesser.call("GET", `/room/${id}/details`)).status,
      404,
    );

    // A new code replaces only the old one for that role, and members stay.
    assert.equal(
      (await editor.call("POST", `/room/${id}/invite/reset`)).status,
      403,
    );
    const resetPath = `/room/${id}/invite/reset`;
    assert.equal(
      (await owner.call("POST", resetPath, { role: "OWNER" })).status,
      400,
    );
    const reset = await owner.call("POST", resetPath, { role: "EDITOR" });
    assert.notEqual(reset.codes.EDITOR, code);
    assert.equal(reset.codes.VIEWER, codes.VIEWER);
    assert.equal(
      (await guesser.call("POST", "/room/join", { code })).status,
      404,
    );
    assert.equal((await editor.call("GET", `/room/${id}/details`)).status, 200);
    const both = await owner.call("POST", resetPath);
    assert.notEqual(both.codes.EDITOR, reset.codes.EDITOR);
    assert.notEqual(both.codes.VIEWER, reset.codes.VIEWER);

    // Removing and leaving.
    const { members } = await owner.call("GET", `/room/${id}/members`);
    assert.deepEqual(
      members.map(({ name, role }) => [name, role]),
      [
        ["owner", "OWNER"],
        ["editor", "EDITOR"],
        ["viewer", "VIEWER"],
      ],
    );
    assert.equal(
      (await editor.call("DELETE", `/room/${id}/members/${viewer.id}`)).status,
      403,
    );
    assert.equal(
      (await owner.call("DELETE", `/room/${id}/members/${editor.id}`)).status,
      204,
    );
    assert.equal((await editor.call("GET", `/room/${id}/details`)).status, 404);
    assert.equal(
      (await viewer.call("DELETE", `/room/${id}/members/${viewer.id}`)).status,
      204,
    );
    assert.equal(
      (await owner.call("DELETE", `/room/${id}/members/${owner.id}`)).status,
      400,
    );
    assert.equal(
      (await viewer.call("PATCH", `/room/${id}`, { name: "x" })).status,
      404,
    );
    assert.equal(
      (await owner.call("PATCH", `/room/${id}`, { name: "Maths" })).room.name,
      "Maths",
    );

    // Guessing stops quickly.
    const statuses = [];
    for (let i = 0; i < 11; i++)
      statuses.push(
        (await guesser.call("POST", "/room/join", { code: "00000000" })).status,
      );
    assert.equal(statuses.at(-1), 429);
    assert.equal(statuses.includes(200), false);
  } finally {
    await client.room.deleteMany({ where: { id: { in: ids } } });
    await client.user.deleteMany({
      where: { id: { in: people.map(({ id }) => id) } },
    });
  }
});

test("passwords from before Better Auth work, and logging out ends the session", async () => {
  const old = `old-${Date.now()}@example.test`;
  const user = await client.user.create({
    data: { email: old, username: `old${Date.now()}`, name: "Old account" },
  });
  try {
    await client.account.create({
      data: {
        userId: user.id,
        accountId: String(user.id),
        providerId: "credential",
        // What the previous sign-up stored for "password-from-before".
        password: await bcrypt.hash("password-from-before", 12),
      },
    });
    const signin = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email: old, password: "password-from-before" }),
    });
    assert.equal(signin.status, 200);
    const cookie = signin.headers.getSetCookie()[0].split(";")[0];
    const rooms = async () =>
      (await fetch(`${baseUrl}/api/rooms`, { headers: { cookie } })).status;
    assert.equal(await rooms(), 200);
    const signout = await fetch(`${baseUrl}/api/auth/sign-out`, {
      method: "POST",
      headers: { cookie, origin: ORIGIN },
    });
    assert.equal(signout.status, 200);
    // The cookie is refused even if someone kept a copy.
    assert.equal(await rooms(), 401);
  } finally {
    await client.user.delete({ where: { id: user.id } });
  }
});

test("chat history comes in pages, for members only, with an unread count", async () => {
  const [owner, late, stranger] = await Promise.all(
    ["Chat owner", "Chat late", "Chat stranger"].map(person),
  );
  const room = await client.room.create({
    data: {
      name: "Chat",
      adminId: owner.id,
      members: { create: { userId: owner.id, role: "OWNER" } },
      canvas: { create: {} },
      invites: { create: { role: "VIEWER", code: randomUUID().slice(0, 8) } },
    },
    include: { invites: true },
  });
  try {
    const page = async ({ cookie }, query = "") => {
      const response = await fetch(
        `${baseUrl}/api/room/${room.id}/chat${query}`,
        { headers: { cookie } },
      );
      return { status: response.status, ...(await response.json()) };
    };
    const write = (count, from = 0) =>
      client.chatMessage.createMany({
        data: Array.from({ length: count }, (_, i) => ({
          roomId: room.id,
          userId: owner.id,
          clientId: randomUUID(),
          text: `message ${from + i}`,
        })),
      });
    await write(120);
    const first = await page(owner);
    assert.equal(first.messages.length, 50);
    assert.equal(first.messages.at(-1).text, "message 119");
    assert.equal(first.hasMore, true);
    // Your own messages are never unread.
    assert.equal(first.unread, 0);
    const second = await page(owner, `?before=${first.messages[0].id}`);
    assert.equal(second.messages.at(-1).text, "message 69");
    const last = await page(owner, `?before=${second.messages[0].id}`);
    assert.equal(last.messages.length, 20);
    assert.equal(last.hasMore, false);
    assert.equal((await page(owner, "?before=nope")).status, 400);
    assert.equal((await page(stranger)).status, 404);

    // Someone new can read everything, but starts with nothing unread.
    await joinRoomWithCode(room.invites[0].code, late.id);
    assert.equal((await page(late)).messages.length, 50);
    assert.equal((await page(late)).unread, 0);
    await write(3, 120);
    assert.equal((await page(late)).unread, 3);

    // Clearing the drawing keeps the conversation.
    await fetch(`${baseUrl}/api/room/delete/content/${room.id}`, {
      method: "DELETE",
      headers: { cookie: owner.cookie, origin: ORIGIN },
    });
    assert.equal((await page(owner)).messages.at(-1).text, "message 122");
    await fetch(`${baseUrl}/api/room/delete/${room.id}`, {
      method: "DELETE",
      headers: { cookie: owner.cookie, origin: ORIGIN },
    });
    assert.equal(
      await client.chatMessage.count({ where: { roomId: room.id } }),
      0,
    );
  } finally {
    await client.room.deleteMany({ where: { id: room.id } });
    await client.user.deleteMany({
      where: { id: { in: [owner.id, late.id, stranger.id] } },
    });
  }
});

test("requests that make no sense are refused, not server errors", async () => {
  const { cookie } = await person("sense");
  const status = async (path, options = {}) =>
    (
      await fetch(`${baseUrl}/api${path}`, {
        ...options,
        headers: {
          cookie,
          origin: "http://localhost:3000",
          ...(typeof options.body === "string" && {
            "content-type": "application/json",
          }),
          ...options.headers,
        },
      })
    ).status;
  const post = (body, headers) => ({ method: "POST", body, headers });
  assert.equal(await status("/room/99999999999/details"), 404);
  assert.equal(await status("/room/%E0/details"), 400);
  assert.equal(await status("/room", post('{"name":"a\\u0000b"}')), 400);
  const form = new FormData();
  form.append("wrong", new Blob(["x"]), "x.png");
  assert.equal(await status("/generate/vector", post(form)), 400);
  // Nobody has to be logged in for this one.
  assert.equal(
    await status("/auth/get-access-token", post("x".repeat(100_000))),
    413,
  );
});
