import assert from "node:assert/strict";
import test from "node:test";
import { summarize } from "../dist/modules/rooms/activity.js";

const op = (minute, actorId, kind, id, type) => ({
  actorId,
  actor: { name: actorId === 1 ? "Meera" : "Arjun" },
  kind: `${kind}_element`,
  payload: kind === "delete" ? { id } : { element: { id, type } },
  createdAt: new Date(Date.UTC(2026, 0, 1, 10, minute)),
});

test("one sitting is one entry, and arranging new shapes is not news", () => {
  const list = summarize([
    op(0, 1, "create", "a", "text"),
    op(1, 1, "create", "b", "text"),
    op(2, 1, "update", "a", "text"),
    op(3, 2, "update", "a", "text"),
    op(4, 2, "update", "a", "text"),
  ]);
  assert.deepEqual(
    list.map(({ name, verb, count, noun }) => [name, verb, count, noun]),
    [
      ["Arjun", "changed", 1, "text"],
      ["Meera", "added", 2, "text"],
    ],
  );
});

test("mixed kinds are called shapes, and old entries are dropped", () => {
  const list = summarize(
    [
      op(0, 1, "create", "a", "line"),
      op(30, 1, "create", "b", "text"),
      op(31, 1, "create", "c", "arrow"),
      op(32, 1, "delete", "c"),
    ],
    2,
  );
  assert.deepEqual(
    list.map(({ verb, count, noun }) => [verb, count, noun]),
    [
      ["removed", 1, "shape"],
      ["added", 2, "shape"],
    ],
  );
});
