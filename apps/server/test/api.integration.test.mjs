import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../dist/app.js";
import { client } from "@repo/db/client";
import jwt from "jsonwebtoken";

let httpServer;
let baseUrl;
let email;
let userId;
let roomId;
let token;
let outsider;

before(async () => {
  await client.$connect();
  email = `batch011-${Date.now()}@example.test`;
  httpServer = createApp("*").listen(0, "127.0.0.1");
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
  const signup = await fetch(`${baseUrl}/api/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      username: `u${Date.now()}`,
      name: "Test User",
      password: "local-test-password",
    }),
  });
  assert.equal(signup.status, 201);
  assert.equal((await signup.json()).message, "User created successfully");
  const user = await client.user.findUnique({ where: { email } });
  userId = user.id;

  const signin = await fetch(`${baseUrl}/api/signin`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "local-test-password" }),
  });
  assert.equal(signin.status, 200);
  token = (await signin.json()).token;
  const headers = {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  };

  const unauthenticatedAi = await fetch(`${baseUrl}/api/analyze/ai`, {
    method: "POST",
  });
  assert.equal(unauthenticatedAi.status, 401);
  for (let attempt = 0; attempt < 10; attempt++) {
    const missingImage = await fetch(`${baseUrl}/api/analyze/ai`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(missingImage.status, 400);
  }
  const limitedAi = await fetch(`${baseUrl}/api/analyze/ai`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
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
  assert.equal("joinCode" in detailed, false);
  const history = await fetch(`${baseUrl}/api/room/${roomId}`, { headers });
  assert.deepEqual((await history.json()).messages, []);

  await client.chat.create({
    data: {
      roomId,
      userId,
      message: JSON.stringify({
        id: "clear-shape",
        type: "text",
        content: "cleanup",
      }),
    },
  });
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
  assert.equal((await cleared.json()).response.count, 1);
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

  outsider = await client.user.create({
    data: {
      email: `outsider-${Date.now()}@example.test`,
      username: `outsider${Date.now()}`,
      name: "Room outsider",
      password: "test-hash",
    },
  });
  const outsiderHeaders = {
    authorization: `Bearer ${jwt.sign({ id: outsider.id }, process.env.JWT_SECRET)}`,
  };
  const deniedHistory = await fetch(`${baseUrl}/api/room/${roomId}`, {
    headers: outsiderHeaders,
  });
  assert.equal(deniedHistory.status, 404);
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

  const addedViewer = await fetch(`${baseUrl}/api/room/${roomId}/members`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ userId: outsider.id, role: "VIEWER" }),
  });
  assert.equal(addedViewer.status, 200);
  assert.equal((await addedViewer.json()).member.role, "VIEWER");
  const viewerClear = await fetch(
    `${baseUrl}/api/room/delete/content/${roomId}`,
    { method: "DELETE", headers: outsiderHeaders },
  );
  assert.equal(viewerClear.status, 403);
  const allowedHistory = await fetch(`${baseUrl}/api/room/${roomId}`, {
    headers: outsiderHeaders,
  });
  assert.equal(allowedHistory.status, 200);
  const leave = await fetch(
    `${baseUrl}/api/room/${roomId}/members/${outsider.id}`,
    { method: "DELETE", headers: outsiderHeaders },
  );
  assert.equal(leave.status, 204);
});

test("only the code lets people into a room, and only while it is valid", async () => {
  const makeUser = async (label) => {
    const user = await client.user.create({
      data: {
        email: `${label}-${Date.now()}@example.test`,
        username: `${label}${Date.now()}`,
        name: label,
        password: "test-hash",
      },
    });
    const authorization = `Bearer ${jwt.sign({ id: user.id }, process.env.JWT_SECRET)}`;
    const call = async (method, path, body) => {
      const response = await fetch(`${baseUrl}/api${path}`, {
        method,
        headers: { authorization, "content-type": "application/json" },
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

    // The same name twice, for the same person.
    for (let i = 0; i < 2; i++) {
      const created = await owner.call("POST", "/room", { name: " Physics " });
      assert.equal(created.status, 201);
      assert.equal(created.room.name, "Physics");
      ids.push(created.room.id);
    }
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

    const { code } = await owner.call("GET", `/room/${id}/invite`);
    assert.match(code, /^[0-9A-HJKMNP-TV-Z]{8}$/);
    const typed = ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `;
    const joined = await editor.call("POST", "/room/join", { code: typed });
    assert.equal(joined.status, 200);
    assert.deepEqual(joined.room, { id, name: "Physics", role: "EDITOR" });
    assert.equal((await editor.call("GET", `/room/${id}/invite`)).code, code);

    // The owner decides what new people may do. Others keep their role.
    assert.equal(
      (await editor.call("PATCH", `/room/${id}`, { joinRole: "VIEWER" }))
        .status,
      403,
    );
    assert.equal(
      (await owner.call("PATCH", `/room/${id}`, { joinRole: "OWNER" })).status,
      400,
    );
    await owner.call("PATCH", `/room/${id}`, { joinRole: "VIEWER" });
    // Three times at once, as a double click can do.
    const joins = await Promise.all(
      [1, 2, 3].map(() => viewer.call("POST", "/room/join", { code })),
    );
    assert.deepEqual(
      joins.map(({ status, room }) => [status, room?.role]),
      Array(3).fill([200, "VIEWER"]),
    );
    assert.equal(
      (await editor.call("POST", "/room/join", { code })).room.role,
      "EDITOR",
    );
    assert.equal(
      (await owner.call("POST", "/room/join", { code })).room.role,
      "OWNER",
    );
    assert.equal((await viewer.call("GET", `/room/${id}/invite`)).status, 403);
    const listed = (await viewer.call("GET", "/rooms")).rooms;
    assert.equal(listed.length, 1);
    assert.equal(listed[0].role, "VIEWER");
    assert.equal("joinCode" in listed[0], false);

    // A new code replaces the old one, and members stay.
    assert.equal(
      (await editor.call("POST", `/room/${id}/invite/reset`)).status,
      403,
    );
    const reset = await owner.call("POST", `/room/${id}/invite/reset`);
    assert.notEqual(reset.code, code);
    assert.equal(
      (await guesser.call("POST", "/room/join", { code })).status,
      404,
    );
    assert.equal((await editor.call("GET", `/room/${id}/details`)).status, 200);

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
