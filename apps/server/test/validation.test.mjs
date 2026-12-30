import test from "node:test";
import assert from "node:assert/strict";
import { RoomSchema } from "@repo/common/schemas";
import { errorHandler } from "../dist/middleware/errors.js";
import { AppError } from "../dist/errors.js";
import { FixedWindowLimiter } from "@repo/backend/config";

test("shared request schemas accept valid rooms", () => {
  assert.equal(RoomSchema.safeParse({ name: "my-room" }).success, true);
});

test("shared request schemas reject invalid rooms", () => {
  assert.equal(RoomSchema.safeParse({ name: "  " }).success, false);
});

test("HTTP error middleware returns safe application and internal error responses", () => {
  const response = {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  errorHandler(
    new AppError(404, "Room not found", "ROOM_NOT_FOUND"),
    {},
    response,
    () => {},
  );
  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.body, {
    message: "Room not found",
    code: "ROOM_NOT_FOUND",
  });
  errorHandler(
    new Error("private stack detail"),
    { method: "GET", originalUrl: "/api/rooms" },
    response,
    () => {},
  );
  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.body, { message: "Internal server error" });
});

test("fixed-window limiter expires counters and limits key growth", () => {
  const limiter = new FixedWindowLimiter(2, 100, 1);
  assert.equal(limiter.consume("first", 1000).allowed, true);
  assert.equal(limiter.consume("first", 1001).allowed, true);
  assert.equal(limiter.consume("first", 1002).allowed, false);
  assert.equal(limiter.consume("second", 1003).allowed, true);
  assert.equal(limiter.consume("second", 1104).allowed, true);
});
