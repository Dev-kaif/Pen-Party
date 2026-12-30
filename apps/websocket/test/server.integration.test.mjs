import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import WebSocket from "ws";
import { randomUUID } from "node:crypto";
import { auth } from "@repo/auth";
import { createWebSocketServer } from "../dist/server.js";
import { client, createJoinCode } from "@repo/db/access";

let user;
let outsider;
let rooms = [];
let wss;
let sockets = [];
let endpoint;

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

function connect(cookie) {
  const socket = new WebSocket(endpoint, { headers: { cookie } });
  sockets.push(socket);
  return once(socket, "open").then(() => socket);
}

function nextMessage(socket, timeout = 5000) {
  return Promise.race([
    once(socket, "message").then(([data]) => JSON.parse(data.toString())),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("WebSocket message timeout")), timeout),
    ),
  ]);
}

before(async () => {
  await client.$connect();
  user = await person("WS Test");
  for (let i = 0; i < 2; i++)
    rooms.push(
      await client.room.create({
        data: {
          name: "WS room",
          joinCode: createJoinCode(),
          adminId: user.id,
          members: { create: { userId: user.id, role: "OWNER" } },
          canvas: { create: {} },
        },
      }),
    );
  outsider = await person("WS outsider");
  wss = createWebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(wss, "listening");
  endpoint = `ws://127.0.0.1:${wss.address().port}`;
});

after(async () => {
  for (const socket of sockets) socket.terminate();
  if (wss) await new Promise((resolve) => wss.close(resolve));
  for (const room of rooms) {
    await client.chat.deleteMany({ where: { roomId: room.id } });
    await client.room.delete({ where: { id: room.id } }).catch(() => {});
  }
  if (user)
    await client.user.delete({ where: { id: user.id } }).catch(() => {});
  if (outsider)
    await client.user.delete({ where: { id: outsider.id } }).catch(() => {});
  await client.$disconnect();
});

test("auth, room isolation, safe parsing and serialized concurrent drawing writes", async () => {
  const token = user.cookie;
  const [sender, sameRoom, otherRoom] = await Promise.all([
    connect(token),
    connect(token),
    connect(token),
  ]);
  sender.send(JSON.stringify({ type: "join_room", roomId: rooms[0].id }));
  sameRoom.send(JSON.stringify({ type: "join_room", roomId: rooms[0].id }));
  otherRoom.send(JSON.stringify({ type: "join_room", roomId: rooms[1].id }));
  await new Promise((resolve) => setTimeout(resolve, 30));

  const broadcast = nextMessage(sameRoom);
  sender.send(
    JSON.stringify({
      type: "chat",
      roomId: rooms[0].id,
      message: { id: "shape-shared", type: "line", x1: 0, y1: 0, x2: 3, y2: 4 },
    }),
  );
  assert.equal((await broadcast).type, "chat");
  const otherRoomMessage = nextMessage(otherRoom, 150);
  await assert.rejects(otherRoomMessage, /timeout/);

  sameRoom.send("{");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(sameRoom.readyState, WebSocket.OPEN);

  const concurrentCount = 10;
  const received = new Promise((resolve, reject) => {
    let count = 0;
    const onMessage = () => {
      count++;
      if (count === concurrentCount) {
        clearTimeout(timeout);
        sameRoom.off("message", onMessage);
        resolve();
      }
    };
    const timeout = setTimeout(() => {
      sameRoom.off("message", onMessage);
      reject(
        new Error(`received ${count}/${concurrentCount} concurrent broadcasts`),
      );
    }, 5000);
    sameRoom.on("message", onMessage);
  });
  for (let i = 0; i < concurrentCount; i++) {
    sender.send(
      JSON.stringify({
        type: "chat",
        roomId: rooms[0].id,
        message: {
          id: "shape-shared",
          type: "line",
          // Starts at 1: repeating the first shape exactly is not a new revision.
          x1: i + 1,
          y1: 0,
          x2: 3,
          y2: 4,
        },
      }),
    );
  }
  await received;
  const canvas = await client.canvas.findUnique({
    where: { roomId: rooms[0].id },
    include: { elements: true, operations: true },
  });
  assert.equal(canvas.revision, BigInt(concurrentCount + 1));
  assert.equal(canvas.elements.length, 1);
  assert.equal(canvas.operations.length, concurrentCount + 1);
  assert.equal(
    await client.chat.count({ where: { roomId: rooms[0].id } }),
    concurrentCount + 1,
  );
});

test("a signed-in nonmember cannot join a private room or inject drawing events", async () => {
  const token = outsider.cookie;
  const socket = await connect(token);
  const before = await client.chat.count({ where: { roomId: rooms[0].id } });
  const canvas = await client.canvas.findUnique({
    where: { roomId: rooms[0].id },
  });
  const operationsBefore = await client.canvasOperation.count({
    where: { canvasId: canvas.id },
  });
  socket.send(JSON.stringify({ type: "join_room", roomId: rooms[0].id }));
  await new Promise((resolve) => setTimeout(resolve, 40));
  socket.send(
    JSON.stringify({
      type: "chat",
      roomId: rooms[0].id,
      message: {
        id: "unauthorized-shape",
        type: "line",
        x1: 0,
        y1: 0,
        x2: 1,
        y2: 1,
      },
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(
    await client.chat.count({ where: { roomId: rooms[0].id } }),
    before,
  );
  assert.equal(
    await client.canvasOperation.count({ where: { canvasId: canvas.id } }),
    operationsBefore,
  );

  await client.roomMember.create({
    data: { roomId: rooms[0].id, userId: outsider.id, role: "VIEWER" },
  });
  socket.send(JSON.stringify({ type: "join_room", roomId: rooms[0].id }));
  await new Promise((resolve) => setTimeout(resolve, 40));
  socket.send(
    JSON.stringify({
      type: "chat",
      roomId: rooms[0].id,
      message: { id: "viewer-shape", type: "line", x1: 0, y1: 0, x2: 1, y2: 1 },
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(
    await client.chat.count({ where: { roomId: rooms[0].id } }),
    before,
  );
  assert.equal(
    await client.canvasOperation.count({ where: { canvasId: canvas.id } }),
    operationsBefore,
  );
  await client.roomMember.delete({
    where: { roomId_userId: { roomId: rooms[0].id, userId: outsider.id } },
  });
  const ownerSocket = await connect(user.cookie);
  ownerSocket.send(JSON.stringify({ type: "join_room", roomId: rooms[0].id }));
  await new Promise((resolve) => setTimeout(resolve, 40));
  const noRevokedMemberLeak = nextMessage(socket, 150);
  ownerSocket.send(
    JSON.stringify({
      type: "chat",
      roomId: rooms[0].id,
      message: {
        id: "private-after-removal",
        type: "line",
        x1: 0,
        y1: 0,
        x2: 1,
        y2: 1,
      },
    }),
  );
  await assert.rejects(noRevokedMemberLeak, /timeout/);
});

function collect(socket) {
  const messages = [];
  socket.on("message", (data) => messages.push(JSON.parse(data.toString())));
  return messages;
}
const settle = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));

test("people see each other on joining, and cursors do not crowd out live previews", async () => {
  const roomId = rooms[1].id;
  await client.roomMember.create({
    data: { roomId, userId: outsider.id, role: "EDITOR" },
  });
  const first = await connect(user.cookie);
  const firstInbox = collect(first);
  first.send(JSON.stringify({ type: "join_room", roomId }));
  await settle();
  const second = await connect(outsider.cookie);
  const secondInbox = collect(second);
  second.send(JSON.stringify({ type: "join_room", roomId }));
  await settle();
  assert.equal(
    firstInbox.find((m) => m.type === "presence:update").presence.name,
    "WS outsider",
  );
  assert.equal(
    secondInbox.find((m) => m.type === "presence:update").presence.name,
    "WS Test",
  );

  firstInbox.length = 0;
  // The client sends both within the same pointer event.
  second.send(
    JSON.stringify({
      type: "presence:update",
      roomId,
      presence: { x: 1, y: 2 },
    }),
  );
  second.send(
    JSON.stringify({
      type: "canvas:preview",
      roomId,
      preview: { active: true, elements: [{ id: "p", type: "line" }] },
    }),
  );
  await settle();
  assert.deepEqual(firstInbox.map((m) => m.type).sort(), [
    "canvas:preview",
    "presence:update",
  ]);

  // A second tab keeps the person present until the last one closes.
  const secondTab = await connect(outsider.cookie);
  secondTab.send(JSON.stringify({ type: "join_room", roomId }));
  await settle();
  firstInbox.length = 0;
  secondTab.close();
  await settle();
  assert.equal(
    firstInbox.some((m) => m.type === "presence:leave"),
    false,
  );
  second.close();
  await settle();
  assert.equal(
    firstInbox.some((m) => m.type === "presence:leave"),
    true,
  );
});

test("a flood of cursor updates does not disconnect or block edits", async () => {
  const roomId = rooms[1].id;
  const socket = await connect(user.cookie);
  const inbox = collect(socket);
  socket.send(JSON.stringify({ type: "join_room", roomId }));
  for (let i = 0; i < 700; i++)
    socket.send(
      JSON.stringify({
        type: "presence:update",
        roomId,
        presence: { x: i, y: i },
      }),
    );
  socket.send(
    JSON.stringify({
      type: "canvas:create",
      roomId,
      operationId: `flood-${Date.now()}`,
      element: { id: "after-flood", type: "line", x1: 0, y1: 0, x2: 1, y2: 1 },
    }),
  );
  await settle(400);
  assert.equal(socket.readyState, WebSocket.OPEN);
  const ack = inbox.find((m) => m.type === "canvas:ack");
  assert.ok(ack && !ack.error);
});

test("ended sessions are refused and open connections end with them", async () => {
  const guest = await person("WS guest");
  try {
    const closeCode = async (socket) => (await once(socket, "close"))[0];
    assert.equal(await closeCode(await connect("")), 4401);
    assert.equal(
      await closeCode(await connect("better-auth.session_token=made.up")),
      4401,
    );
    const end = (expiresAt) =>
      client.session.updateMany({
        where: { userId: guest.id },
        data: { expiresAt },
      });
    const endsAt = Date.now() + 2000;
    await end(new Date(endsAt));
    assert.equal(await closeCode(await connect(guest.cookie)), 4401);
    assert.ok(Date.now() >= endsAt);
    // Now it has ended, connecting does not work either.
    assert.equal(await closeCode(await connect(guest.cookie)), 4401);
  } finally {
    await client.user.delete({ where: { id: guest.id } });
  }
});
