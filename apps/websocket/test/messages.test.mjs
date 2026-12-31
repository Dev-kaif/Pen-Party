import test from "node:test";
import assert from "node:assert/strict";
import { parseSocketMessage } from "../dist/messages.js";

test("rejects invalid JSON, unknown event types, and malformed room IDs", () => {
  assert.equal(parseSocketMessage("{"), null);
  assert.equal(
    parseSocketMessage(JSON.stringify({ type: "erase_everything", roomId: 7 }))
      .success,
    false,
  );
  assert.equal(
    parseSocketMessage(JSON.stringify({ type: "join_room", roomId: -1 }))
      .success,
    false,
  );
});
