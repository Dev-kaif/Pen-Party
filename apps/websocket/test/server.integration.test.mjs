import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import WebSocket from "ws";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { auth } from "@repo/auth";
import { createWebSocketServer } from "../dist/server.js";
import { client } from "@repo/db/access";
import { listChatMessages } from "@repo/db/chat";

// The server runs in this process, so its questions to the database can be
// counted. That tells when it is done, however slow the database is.
const adapter = createRequire(import.meta.resolve("@repo/db/client")).resolve(
  "@prisma/adapter-pg",
);
const { Client } = createRequire(adapter)("pg");
const ask = Client.prototype.query;
let asking = 0;
let lastAnswer = 0;
Client.prototype.query = function (...args) {
  asking++;
  const done = () => {
    asking--;
    lastAnswer = performance.now();
  };
  const callback = args.at(-1);
  if (typeof callback === "function")
    args[args.length - 1] = (...answer) => {
      done();
      callback(...answer);
    };
  const result = ask.apply(this, args);
  if (typeof callback !== "function") result.then(done, done);
  return result;
};

/** Waits until the server is done with everything it was sent. */
async function settle(ms = 80) {
  await sleep(ms);
  const end = performance.now() + 15_000;
  while (asking || performance.now() - lastAnswer < 50) {
    assert.ok(performance.now() < end, "the server is still busy");
    await sleep(5);
  }
}

/** Waits for something that can come while the server is still busy. */
async function until(find) {
  const end = performance.now() + 10_000;
  for (;;) {
    const found = find();
    if (found) return found;
    assert.ok(performance.now() < end, "it never came");
    await sleep(5);
  }
}

let user;
let outsider;
const rooms = [];
let wss;
const sockets = [];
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
          name: `WS room ${randomUUID()}`,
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
    await client.room.delete({ where: { id: room.id } }).catch(() => {});
  }
  if (user)
    await client.user.delete({ where: { id: user.id } }).catch(() => {});
  if (outsider)
    await client.user.delete({ where: { id: outsider.id } }).catch(() => {});
  await client.$disconnect();
});

const saveMessage = (roomId, operation) =>
  JSON.stringify({ type: "canvas:batch", roomId, operations: [operation] });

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
  await settle();

  const broadcast = nextMessage(sameRoom);
  sender.send(
    saveMessage(rooms[0].id, {
      kind: "create",
      operationId: `draw-${rooms[0].id}-first`,
      element: { id: "shape-shared", type: "line", x1: 0, y1: 0, x2: 3, y2: 4 },
    }),
  );
  assert.match((await broadcast).type, /^canvas:/);
  const otherRoomMessage = nextMessage(otherRoom, 150);
  await assert.rejects(otherRoomMessage, /timeout/);

  sameRoom.send("{");
  await settle();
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
      saveMessage(rooms[0].id, {
        kind: "update",
        operationId: `draw-${rooms[0].id}-${i}`,
        element: {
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
});

test("a signed-in nonmember cannot join a private room or inject drawing events", async () => {
  const token = outsider.cookie;
  const socket = await connect(token);
  const canvas = await client.canvas.findUnique({
    where: { roomId: rooms[0].id },
  });
  const operationsBefore = await client.canvasOperation.count({
    where: { canvasId: canvas.id },
  });
  socket.send(JSON.stringify({ type: "join_room", roomId: rooms[0].id }));
  await settle();
  socket.send(
    saveMessage(rooms[0].id, {
      kind: "update",
      operationId: `draw-${rooms[0].id}-nonmember`,
      element: {
        id: "unauthorized-shape",
        type: "line",
        x1: 0,
        y1: 0,
        x2: 1,
        y2: 1,
      },
    }),
  );
  await settle();
  assert.equal(
    await client.canvasOperation.count({ where: { canvasId: canvas.id } }),
    operationsBefore,
  );

  await client.roomMember.create({
    data: { roomId: rooms[0].id, userId: outsider.id, role: "VIEWER" },
  });
  socket.send(JSON.stringify({ type: "join_room", roomId: rooms[0].id }));
  await settle();
  socket.send(
    saveMessage(rooms[0].id, {
      kind: "update",
      operationId: `draw-${rooms[0].id}-viewer`,
      element: { id: "viewer-shape", type: "line", x1: 0, y1: 0, x2: 1, y2: 1 },
    }),
  );
  await settle();
  assert.equal(
    await client.canvasOperation.count({ where: { canvasId: canvas.id } }),
    operationsBefore,
  );
  await client.roomMember.delete({
    where: { roomId_userId: { roomId: rooms[0].id, userId: outsider.id } },
  });
  const ownerSocket = await connect(user.cookie);
  ownerSocket.send(JSON.stringify({ type: "join_room", roomId: rooms[0].id }));
  await settle();
  const noRevokedMemberLeak = nextMessage(socket, 150);
  ownerSocket.send(
    saveMessage(rooms[0].id, {
      kind: "update",
      operationId: `draw-${rooms[0].id}-removed`,
      element: {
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
    saveMessage(roomId, {
      kind: "create",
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

test("chat reaches everyone once, is saved, and obeys roles and limits", async () => {
  const roomId = rooms[0].id;
  const viewer = await person("WS viewer");
  const editor = await person("WS editor");
  try {
    await client.roomMember.createMany({
      data: [
        { roomId, userId: viewer.id, role: "VIEWER" },
        { roomId, userId: editor.id, role: "EDITOR" },
      ],
    });
    const [a, b] = [await connect(viewer.cookie), await connect(editor.cookie)];
    const [inboxA, inboxB] = [collect(a), collect(b)];
    const send = (socket, body) =>
      socket.send(JSON.stringify({ roomId, ...body }));
    const say = (socket, text, clientId = randomUUID()) => {
      send(socket, { type: "chat:send", clientId, text });
      return clientId;
    };
    const of = (inbox, type) => inbox.filter((m) => m.type === type);

    // Before joining, the sender is told instead of left waiting.
    say(a, "too early");
    await settle();
    assert.equal(of(inboxA, "chat:rejected")[0].reason, "not_in_room");

    send(a, { type: "join_room" });
    send(b, { type: "join_room" });
    await settle();
    const text = "<img src=x onerror=alert(1)>";
    const id = say(a, text);
    await settle();
    say(a, text, id);
    await settle();
    assert.equal(of(inboxA, "chat:message").length, 2);
    assert.equal(of(inboxB, "chat:message").length, 1);
    const { message } = of(inboxB, "chat:message")[0];
    assert.deepEqual(
      [message.text, message.name, message.userId, message.command],
      [text, "WS viewer", viewer.id, null],
    );
    assert.equal(await client.chatMessage.count({ where: { roomId } }), 1);

    send(a, { type: "chat:typing", typing: true });
    await settle();
    assert.equal(of(inboxB, "chat:typing")[0].name, "WS viewer");
    assert.equal(of(inboxA, "chat:typing").length, 0);

    // Viewers cannot run commands, however they are written.
    say(a, "  /draw a cat");
    await settle();
    assert.equal(of(inboxA, "chat:rejected").at(-1).reason, "forbidden");
    say(b, "/draw a cat");
    await settle();
    // What people ask the AI is theirs until they keep the result.
    assert.equal(of(inboxA, "chat:message").length, 2);
    const command = of(inboxB, "chat:message").at(-1).message;
    assert.deepEqual([command.command, command.isPrivate], ["draw", true]);
    // Only the sender can link a result to it.
    send(a, { type: "chat:result", id: command.id, elementIds: ["x"] });
    await settle();
    assert.equal(of(inboxB, "chat:result").length, 0);
    send(b, { type: "chat:result", id: command.id, elementIds: ["x"] });
    await settle();
    assert.deepEqual(of(inboxA, "chat:result")[0].elementIds, ["x"]);
    const kept = of(inboxA, "chat:message").at(-1).message;
    assert.deepEqual([kept.id, kept.isPrivate], [command.id, false]);

    // Reading only moves forward.
    const read = async () =>
      (
        await client.roomMember.findUnique({
          where: { roomId_userId: { roomId, userId: viewer.id } },
        })
      ).chatReadId;
    send(a, { type: "chat:read", id: command.id });
    send(a, { type: "chat:read", id: message.id });
    await settle();
    assert.equal(await read(), command.id);

    say(b, "x".repeat(1001));
    say(b, "   ");
    say(b, "null\0character");
    await settle();
    assert.equal(await client.chatMessage.count({ where: { roomId } }), 2);

    for (let i = 0; i < 12; i++) say(b, `message ${i}`);
    await settle(600);
    const rejected = of(inboxB, "chat:rejected");
    assert.equal(rejected.length, 3);
    assert.ok(rejected.every(({ reason }) => reason === "rate"));
    assert.equal(b.readyState, WebSocket.OPEN);

    // Someone removed from the room can no longer write.
    await client.roomMember.delete({
      where: { roomId_userId: { roomId, userId: viewer.id } },
    });
    const count = await client.chatMessage.count({ where: { roomId } });
    say(a, "still here?");
    await settle();
    assert.equal(await client.chatMessage.count({ where: { roomId } }), count);
  } finally {
    await client.user.deleteMany({
      where: { id: { in: [viewer.id, editor.id] } },
    });
  }
});

test("AI answers are saved once, for the person who asked", async () => {
  const roomId = rooms[0].id;
  const viewer = await person("WS viewer 2");
  const editor = await person("WS editor 2");
  try {
    await client.roomMember.createMany({
      data: [
        { roomId, userId: viewer.id, role: "VIEWER" },
        { roomId, userId: editor.id, role: "EDITOR" },
      ],
    });
    const [a, b] = [await connect(viewer.cookie), await connect(editor.cookie)];
    const [inboxA, inboxB] = [collect(a), collect(b)];
    const send = (socket, body) =>
      socket.send(JSON.stringify({ roomId, ...body }));
    const messages = (inbox) =>
      inbox.filter((m) => m.type === "chat:message").map((m) => m.message);
    /** Waits for the answer itself, as a busy computer can take a while. */
    const say = async (socket, text, about) => {
      const clientId = randomUUID();
      const inbox = socket === a ? inboxA : inboxB;
      send(socket, { type: "chat:send", clientId, text, about });
      const isAnswered = () =>
        inbox.some((m) => (m.message ?? m).clientId === clientId);
      for (let i = 0; i < 100 && !isAnswered(); i++) await settle(50);
      await settle();
    };
    const answer = async (socket, id, reply) => {
      send(socket, { type: "chat:reply", id, reply });
      await settle();
    };
    send(a, { type: "join_room" });
    send(b, { type: "join_room" });
    await settle();
    const solution = {
      kind: "solution",
      problems: [{ problem: "1 + 1", steps: ["Add"], answer: "2" }],
    };
    const { unread: unreadBefore } = await listChatMessages(roomId, viewer.id);
    await say(b, "/solve");
    const asked = messages(inboxB).at(-1);
    await answer(a, asked.id, solution);
    await answer(b, asked.id, { kind: "text", text: "not a solution" });
    await answer(b, asked.id, { ...solution, problems: [{ problem: "x" }] });
    assert.equal(messages(inboxB).length, 1);
    await answer(b, asked.id, solution);
    await answer(b, asked.id, solution);
    const reply = messages(inboxB)[1];
    // Not even after removing it, nor to someone who guesses its number.
    send(b, { type: "chat:result", id: reply.id, elementIds: ["not-kept"] });
    await settle();
    assert.equal(messages(inboxA).length, 0);
    assert.ok(!inboxA.some((m) => m.type === "chat:result"));
    const visible = await listChatMessages(roomId, viewer.id);
    assert.ok(!visible.messages.some(({ id }) => id === reply.id));
    assert.equal(visible.unread, unreadBefore);
    await say(b, "Is this right?", reply.id);
    const early = messages(inboxB).at(-1);
    await answer(b, early.id, { kind: "text", text: "Yes." });
    assert.equal(messages(inboxA).length, 0);
    assert.deepEqual(reply.reply, solution);
    assert.deepEqual(
      [reply.name, reply.replyToId, reply.userId],
      ["AI", asked.id, editor.id],
    );
    // The answer, rather than the command, links to the canvas.
    send(b, { type: "chat:result", id: reply.id, elementIds: ["x"] });
    await settle();
    assert.ok(
      inboxA.some((m) => m.type === "chat:result" && m.id === reply.id),
    );
    // Now everything that led to it is there, in order.
    assert.deepEqual(
      messages(inboxA).map(({ id }) => id),
      [asked.id, reply.id, early.id, early.id + 1],
    );

    await say(a, "Why?", reply.id);
    assert.equal(
      inboxA.filter((m) => m.type === "chat:rejected")[0].reason,
      "forbidden",
    );
    await say(b, "Why?", reply.id);
    const question = messages(inboxA).at(-1);
    assert.equal(question.replyToId, reply.id);
    await answer(b, question.id, { kind: "text", text: "Because." });
    assert.equal(messages(inboxA).at(-1).reply.text, "Because.");
    // Drawings answer /draw and /improve, and nothing else.
    const drawing = {
      kind: "drawing",
      title: "House",
      elements: [{ id: "l", type: "line", x1: 0, y1: 0, x2: 9, y2: 9 }],
    };
    await answer(b, asked.id, drawing);
    await say(b, "/draw a house");
    const wanted = messages(inboxB).at(-1);
    await answer(b, wanted.id, { ...drawing, elements: [{ id: "l" }] });
    await answer(b, wanted.id, { ...drawing, title: "x".repeat(200) });
    await answer(b, wanted.id, {
      ...drawing,
      elements: [{ ...drawing.elements[0], note: "x".repeat(210_000) }],
    });
    assert.equal(messages(inboxB).at(-1).id, wanted.id);
    await answer(b, wanted.id, drawing);
    assert.deepEqual(messages(inboxB).at(-1).reply, drawing);
    assert.ok(!messages(inboxA).some(({ id }) => id >= wanted.id));
    // The AI has nothing to say to other messages.
    await say(b, "Thanks");
    const count = messages(inboxA).length;
    await answer(b, messages(inboxA).at(-1).id, { kind: "text", text: "Hi" });
    assert.equal(messages(inboxA).length, count);
  } finally {
    await client.user.deleteMany({
      where: { id: { in: [viewer.id, editor.id] } },
    });
  }
});

/** A room of its own with an owner and an editor, who both joined it. */
async function pair() {
  const editor = await person("WS pair");
  const room = await client.room.create({
    data: {
      name: `WS room ${randomUUID()}`,
      adminId: user.id,
      members: {
        create: [
          { userId: user.id, role: "OWNER" },
          { userId: editor.id, role: "EDITOR" },
        ],
      },
      canvas: { create: {} },
    },
  });
  rooms.push(room);
  const open = async (who, join = true) => {
    const socket = await connect(who.cookie);
    const inbox = collect(socket);
    const send = (body) =>
      socket.send(
        JSON.stringify({ type: body.type, roomId: room.id, ...body }),
      );
    const save = (...operations) => {
      const all = operations.map((operation) => ({
        operationId: randomUUID(),
        ...operation,
      }));
      send({ type: "canvas:batch", operations: all });
      return all.map(({ operationId }) => operationId);
    };
    const answer = (operationId) =>
      inbox.find(
        (m) =>
          m.type === "canvas:ack" &&
          m.operationIds.some((each) => each.operationId === operationId),
      );
    if (join) {
      send({ type: "join_room" });
      send({ type: "canvas:sync" });
      await settle();
    }
    return { socket, inbox, send, save, answer };
  };
  const elements = async () =>
    (
      await client.canvasElement.findMany({
        where: { canvas: { roomId: room.id } },
      })
    ).map(({ properties }) => properties);
  /** Keeps every save waiting until the function it returns is called. */
  const holdSaves = async () => {
    const locked = Promise.withResolvers();
    const free = Promise.withResolvers();
    const held = client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Canvas" WHERE "roomId" = ${room.id} FOR UPDATE`;
        locked.resolve();
        await free.promise;
      },
      { timeout: 30_000 },
    );
    await Promise.race([locked.promise, held]);
    return () => {
      free.resolve();
      return held;
    };
  };
  return { room, editor, open, elements, holdSaves };
}
const box = (change = {}) => ({
  id: "box",
  type: "rect",
  x: 0,
  y: 0,
  strokeColor: "#111111",
  ...change,
});

test("people can change one element at the same time, and deleting it wins", async () => {
  const { editor, open, elements } = await pair();
  const [a, b] = [await open(user), await open(editor)];
  a.save({ kind: "create", element: box({ fillColor: "#ffffff" }) });
  await settle();
  a.save({ kind: "update", element: box({ x: 300 }), changed: ["x"] });
  b.save({
    kind: "update",
    element: box({ strokeColor: "#ff0000" }),
    changed: ["strokeColor", "fillColor"],
  });
  await settle(150);
  const both = box({ x: 300, strokeColor: "#ff0000" });
  assert.deepEqual(await elements(), [both]);
  // The later of the two was sent on as the whole element.
  const sent = [...a.inbox, ...b.inbox]
    .filter((m) => m.type === "canvas:batch")
    .flatMap((m) => m.operations);
  assert.deepEqual(sent.find(({ revision }) => revision === 3).element, both);

  a.save({ kind: "delete", elementId: "box" });
  await settle();
  const [late] = b.save({ kind: "update", element: box({ x: 5 }) });
  await settle();
  assert.equal(b.answer(late).operationIds[0].unchanged, true);
  assert.deepEqual(await elements(), []);
});

test("many elements can change at once", async () => {
  const { room, open, elements } = await pair();
  const a = await open(user);
  const all = Array.from({ length: 100 }, (_, i) =>
    box({ id: `box-${i}`, content: `It's "${i}" \\ 😀` }),
  );
  a.save(...all.map((element) => ({ kind: "create", element })));
  await settle(300);
  const rows = () =>
    client.canvasElement.findMany({ where: { canvas: { roomId: room.id } } });
  const before = await rows();
  const filled = all.map((element) => ({ ...element, fillColor: "#ffeb3b" }));
  const ids = a.save(
    ...filled.map((element) => ({
      kind: "update",
      element,
      changed: ["fillColor"],
    })),
  );
  await settle(300);
  const byId = (list) => list.toSorted((x, y) => x.id.localeCompare(y.id));
  assert.deepEqual(byId(await elements()), byId(filled));
  const after = await rows();
  assert.equal(new Set(after.map(({ revision }) => revision)).size, 100);
  for (const old of before) {
    const now = after.find(({ id }) => id === old.id);
    assert.ok(now.revision > old.revision);
    assert.ok(now.updatedAt > old.updatedAt);
    assert.ok(Math.abs(now.updatedAt - Date.now()) < 60_000);
  }
  assert.ok(ids.every((id) => a.answer(id) && !a.answer(id).error));

  // One that cannot be stored: none of them change, and it is said.
  const [bad] = a.save(
    { kind: "update", element: { ...all[0], content: "\ud83d" } },
    { kind: "update", element: { ...all[1], x: 9 } },
  );
  await settle(150);
  assert.equal(a.answer(bad).error, "operation_rejected");
  assert.deepEqual(byId(await elements()), byId(filled));
});

test("whoever joins while something is being saved gets it", async () => {
  const { editor, open, holdSaves } = await pair();
  const a = await open(user);
  const release = await holdSaves();
  a.save({ kind: "create", element: box() });
  await sleep(100);
  const b = await open(editor, false);
  b.send({ type: "join_room" });
  b.send({ type: "canvas:sync" });
  const sync = await until(() => b.inbox.find((m) => m.type === "canvas:sync"));
  assert.equal(sync.revision, 0);
  await release();
  await settle(150);
  assert.equal(
    b.inbox.find((m) => m.type === "canvas:batch").operations[0].element.id,
    "box",
  );
});

test("a save always gets an answer, or a new connection", async () => {
  const { room, open, elements, holdSaves } = await pair();
  const a = await open(user);
  // Text the database cannot store, and a change that is not valid.
  const [half] = a.save({
    kind: "create",
    element: { ...box(), type: "text", content: "\ud83d" },
  });
  const [zero] = a.save({
    kind: "create",
    element: { ...box(), type: "text", content: "a\0b" },
  });
  const [invalid] = a.save({ kind: "create", element: { id: "no type" } });
  await settle(150);
  for (const id of [half, zero, invalid])
    assert.equal(a.answer(id).error, "operation_rejected");
  assert.equal(a.socket.readyState, WebSocket.OPEN);

  // Longer than a transaction may take.
  const closed = once(a.socket, "close");
  const release = await holdSaves();
  const change = { operationId: randomUUID(), kind: "create", element: box() };
  a.save(change);
  await sleep(6000);
  await release();
  assert.equal((await closed)[0], 1011);
  assert.deepEqual(await elements(), []);
  const again = await open(user);
  again.save(change);
  again.save(change);
  await settle(150);
  assert.deepEqual(await elements(), [box()]);
  assert.equal(
    await client.canvasOperation.count({
      where: { canvas: { roomId: room.id } },
    }),
    1,
  );
});

test("the others see that someone was removed, even when nothing happens", async () => {
  const { room, editor, open } = await pair();
  const [a, b] = [await open(user), await open(editor)];
  await client.roomMember.delete({
    where: { roomId_userId: { roomId: room.id, userId: editor.id } },
  });
  await settle(10_500);
  assert.ok(b.inbox.some((m) => m.type === "room:access-denied"));
  assert.ok(
    a.inbox.some((m) => m.type === "presence:leave" && m.userId === editor.id),
  );
});

test("only pages of the web app can connect", async () => {
  const from = async (origin) => {
    const socket = new WebSocket(endpoint, {
      headers: { cookie: user.cookie, origin },
    });
    return new Promise((resolve) => {
      socket.on("open", () => {
        socket.close();
        resolve("open");
      });
      socket.on("error", ({ message }) => resolve(message));
    });
  };
  assert.match(await from("https://elsewhere.example"), /401/);
  assert.equal(await from("http://localhost:3000"), "open");
});

test("a huge cursor or preview reaches nobody", async () => {
  const { editor, open } = await pair();
  const [a, b] = [await open(user), await open(editor)];
  const junk = "x".repeat(3_000_000);
  b.send({ type: "presence:update", presence: { x: 1, y: 2, junk } });
  b.send({ type: "canvas:preview", preview: { active: true, junk } });
  await settle(300);
  const cursor = a.inbox.findLast((m) => m.type === "presence:update");
  assert.deepEqual(
    [cursor.presence.x, cursor.presence.y, cursor.presence.junk],
    [1, 2, undefined],
  );
  assert.ok(!a.inbox.some((m) => m.type === "canvas:preview"));
  assert.equal(a.socket.readyState, WebSocket.OPEN);
});

test("a drag that loses its connection does not stay on other screens", async () => {
  const { editor, open } = await pair();
  const [a, b] = [await open(user), await open(editor)];
  b.send({ type: "canvas:preview", preview: { active: true, elements: [] } });
  await settle();
  // Connected again before the server noticed that the old one is gone.
  await open(editor);
  b.socket.terminate();
  await settle();
  const last = a.inbox.findLast((m) => m.type === "canvas:preview");
  assert.equal(last.preview.active, false);
  assert.ok(!a.inbox.some((m) => m.type === "presence:leave"));
});

test("people are told whether a room is gone or they are", async () => {
  const [gone, left] = [await pair(), await pair()];
  const inGone = await gone.open(gone.editor);
  const inLeft = await left.open(left.editor);
  await client.room.delete({ where: { id: gone.room.id } });
  await client.roomMember.delete({
    where: {
      roomId_userId: { roomId: left.room.id, userId: left.editor.id },
    },
  });
  await settle(10_500);
  const reason = ({ inbox }) =>
    inbox.find((m) => m.type === "room:access-denied")?.reason;
  assert.equal(reason(inGone), "deleted");
  assert.equal(reason(inLeft), "removed");
  // Someone who was never in it does not learn whether there is such a room.
  inGone.send({ type: "join_room", roomId: gone.room.id });
  await settle(300);
  assert.equal(
    inGone.inbox.findLast((m) => m.type === "room:access-denied").reason,
    undefined,
  );
});

test("only an owner can ask who is in a room", async () => {
  const { editor, open } = await pair();
  const [a, b] = [await open(user), await open(editor)];
  await open(editor);
  a.send({ type: "room:people" });
  b.send({ type: "room:people" });
  await settle(300);
  const answer = a.inbox.find((m) => m.type === "room:people");
  assert.equal(answer.names.length, 1);
  assert.ok(!b.inbox.some((m) => m.type === "room:people"));
});
