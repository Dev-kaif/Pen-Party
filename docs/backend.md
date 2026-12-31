# Backend and API reference

This section documents the backend implemented in `apps/server` and the realtime service in `apps/websocket`. They are separate Node.js processes, or one that serves both on a single port (`apps/server/src/together.ts`), as in production. They use `PORT` when set; local defaults are `5000` for HTTP and `8000` for WebSockets.

## Services and shared packages

- `apps/server/src/app.ts` creates the independently testable Express application. `src/index.ts` validates environment variables, connects to PostgreSQL, starts listening, and handles shutdown.
- `apps/server/src/modules/` contains authentication, room, and AI routes; shared error handling is in `src/middleware/`.
- `apps/websocket/src/server.ts` creates the WebSocket listener. Authentication, room membership, message parsing, persistence, and broadcasting are in separate modules.
- `packages/db` owns the canonical Prisma schema and migrations and exports one Prisma client singleton per service process. Prisma 7 uses the PostgreSQL driver adapter.
- `packages/common` provides Zod request and message schemas shared by both backend services.
- `packages/backend` validates service-specific environment variables and provides the structured logger.

## Environment variables

Set these on the service that uses them:

| Variable                                                     | Used by                           | Purpose                                                                                                                                                                                                          |
| ------------------------------------------------------------ | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                               | HTTP server and WebSocket service | PostgreSQL connection string used by Prisma.                                                                                                                                                                     |
| `BETTER_AUTH_SECRET`                                         | HTTP server and WebSocket service | Signs the session cookie. At least 32 random characters, the same in both services.                                                                                                                              |
| `BETTER_AUTH_URL`                                            | HTTP server                       | Public address of the HTTP server, such as `https://api.example.com`. Defaults to `http://localhost:<PORT>`; set it in production.                                                                               |
| `COOKIE_DOMAIN`                                              | HTTP server and WebSocket service | Parent domain of the web app and both services, such as `example.com`. Needed when they are on different subdomains.                                                                                             |
| `RESEND_API_KEY` / `EMAIL_FROM`                              | HTTP server                       | Sends emails through [Resend](https://resend.com), from an address such as `Pen Party <hello@example.com>`. Set both or neither. Without them addresses are not confirmed and passwords cannot be reset.         |
| `EMAIL_DAILY_LIMIT`                                          | HTTP server                       | Emails per day for everyone together; defaults to 100, which is what Resend's free plan allows.                                                                                                                  |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`                  | HTTP server                       | Turns on Google login. The redirect URI is `<BETTER_AUTH_URL>/api/auth/callback/google`. Set both or neither.                                                                                                    |
| `AI_PROVIDER`                                                | HTTP server                       | `google`, `openrouter` or `cloudflare`. Add backups after a comma, such as `google,openrouter`. Without it, every provider with a key is used in the order OpenRouter, Google, Cloudflare.                       |
| `GEMINI_API_KEY` / `GEMINI_MODEL`                            | HTTP server                       | Key and model for `google`, used through the `@google/genai` SDK; the model defaults to `gemini-3.5-flash-lite`.                                                                                                 |
| `GEMINI_MAX_COMPLETION_TOKENS` / `GEMINI_TIMEOUT_MS`         | HTTP server                       | Longest answer (including thinking) and wait; default to 16384 tokens and 120 seconds.                                                                                                                           |
| `OPENROUTER_API_KEY`                                         | HTTP server                       | Key for `openrouter`. Give the key a daily spending limit on OpenRouter.                                                                                                                                         |
| `OPENROUTER_MODEL`                                           | HTTP server                       | Model id; defaults to `deepseek/deepseek-v4.1-flash`. Solve requires a model that reads images.                                                                                                                  |
| `OPENROUTER_MAX_COMPLETION_TOKENS` / `OPENROUTER_TIMEOUT_MS` | HTTP server                       | Longest answer and wait; default to 16384 tokens and 120 seconds.                                                                                                                                                |
| `AI_DAILY_LIMIT`                                             | HTTP server                       | AI requests per user and UTC day, stored in PostgreSQL; defaults to 30.                                                                                                                                          |
| `CLOUDFLARE_API_TOKEN`                                       | HTTP server                       | Key for `cloudflare`.                                                                                                                                                                                            |
| `CLOUDFLARE_ACCOUNT_ID`                                      | HTTP server                       | Selects the Cloudflare account that runs the configured model.                                                                                                                                                   |
| `CLOUDFLARE_AI_MODEL`                                        | HTTP server                       | Workers AI model identifier used for Solve and vector generation. Solve requires a vision-capable model.                                                                                                         |
| `PORT`                                                       | Each deployed service             | Port to listen on; defaults to `5000` (HTTP) or `8000` (WebSocket).                                                                                                                                              |
| `HOST`                                                       | Each service                      | Listen host; defaults to `0.0.0.0`.                                                                                                                                                                              |
| `CORS_ORIGINS`                                               | Both services                     | Comma-separated addresses of the web app that may use the API and open WebSocket connections. Required in production. Defaults to `http://localhost:3000`. `*` is refused, as login cookies do not work with it. |
| `AI_RATE_LIMIT` / `AI_RATE_WINDOW_MS`                        | HTTP server                       | Per-user AI request limit; defaults to 10 requests per 60 seconds.                                                                                                                                               |
| `AI_MAX_CONCURRENT_PER_USER`                                 | HTTP server                       | Maximum simultaneous AI requests per user; defaults to 2.                                                                                                                                                        |
| `WS_MAX_PAYLOAD_BYTES`                                       | WebSocket service                 | Maximum WebSocket message size; defaults to 20 MiB.                                                                                                                                                              |
| `WS_MESSAGE_RATE_LIMIT` / `WS_MESSAGE_RATE_WINDOW_MS`        | WebSocket service                 | Per-user message ceiling; defaults to 500 messages per 10 seconds.                                                                                                                                               |
| `NODE_ENV`                                                   | Each service                      | `development`, `test`, or `production`; defaults to `development`.                                                                                                                                               |

The web app also needs `NEXT_PUBLIC_BACKEND_URL` and `NEXT_PUBLIC_WS_URL` at build time; those are frontend settings, not server secrets. `NEXT_PUBLIC_SITE_URL` is the address used in search results and link previews; it defaults to `https://penparty.app`, so set it when you host your own copy. Set `CORS_ORIGINS` to the deployed frontend origin in production.

## Authentication

[Better Auth](https://www.better-auth.com) handles accounts and sessions. `packages/auth` configures it once for both services. Sessions are rows in the `Session` table, and the browser holds a signed `HttpOnly`, `SameSite=Lax` cookie that scripts cannot read. Browser requests need `credentials: "include"`.

Sessions last seven days and are extended while someone uses the web app. Logging out ends the session on the server. The WebSocket service reads the same cookie when connecting and checks the session again every minute. Without a valid session it closes the connection with code `4401`, and the web app opens the login page.

**When deploying,** the web app, the HTTP server and the WebSocket service must share a parent domain, such as `app.example.com`, `api.example.com` and `ws.example.com`, with `COOKIE_DOMAIN=example.com` on both services. Browsers do not send the login cookie between unrelated domains.

### Emails

`packages/auth/src/emails.ts` holds every email. **Nothing a visitor typed is ever part of one**, not even their name, so nobody can send their own words or links through this server. Links lead to `/auth/verify` and `/auth/reset` on the first address in `CORS_ORIGINS`. Those pages wait for a click, because mail scanners open every link.

Every request that can lead to an email is counted first, in the `EmailRequest` table, as keyed hashes that are deleted after a day:

| Limit               | Amount                                                      |
| ------------------- | ----------------------------------------------------------- |
| One inbox           | 1 a minute and 6 a day. `name+anything@` counts as `name@`. |
| One network address | 40 an hour                                                  |
| Everyone together   | `EMAIL_DAILY_LIMIT` a day                                   |

Requests count whether or not the address has an account, and get the same answer. Too many are refused with `429`, the code `TOO_MANY_EMAILS` and `seconds` to wait. On top of that, all login and email routes together allow 20 attempts a minute per network address.

### Who an account belongs to

Anyone can sign up with an address that is not theirs, so:

- With email turned on, an account cannot be used until its address is confirmed.
- Google only joins an existing account if that address was confirmed before. Otherwise login ends with `account_not_linked`, and resetting the password makes the account theirs.
- Signing up again with an address that was never confirmed sends a link to choose a new password, not one that confirms the first password.
- Resetting a password confirms the address and ends every session.

Names have 1–50 characters, without web addresses, control characters or marks that reorder text. Google's access tokens and photos are not stored.

## HTTP endpoints

All routes are mounted at the root path shown below. JSON routes expect `Content-Type: application/json` unless otherwise noted.

### `GET /api/ping`

Health check; no authentication or body required.

- `200`: plain text `pong`.

### `GET /api/auth-features`

Returns `{ "email": true, "google": true }`: what the login page can offer. No login needed.

### `/api/auth/*`

Better Auth's own endpoints. The web app uses:

- `POST /api/auth/sign-up/email` with `{ "name", "email", "password" }`. Names have 1–50 characters and passwords 8–128. Logs in, or sends an email to confirm the address when emails are on.
- `POST /api/auth/sign-in/email` with `{ "email", "password" }`
- `POST /api/auth/sign-in/social` with `{ "provider": "google", "callbackURL", "errorCallbackURL" }` returns the `url` to go to
- `POST /api/auth/send-verification-email` with `{ "email" }`, and `GET /api/auth/verify-email?token=`
- `POST /api/auth/request-password-reset` with `{ "email" }`, and `POST /api/auth/reset-password` with `{ "token", "newPassword" }`
- `POST /api/auth/update-user` with `{ "name" }`, `POST /api/auth/change-password` with `{ "currentPassword", "newPassword", "revokeOtherSessions" }`, and `POST /api/auth/link-social`, all on the profile page
- `GET /api/auth/get-session`
- `POST /api/auth/sign-out`

Errors have a `code`, such as `INVALID_EMAIL_OR_PASSWORD`. Signing in and signing up share a limit of 20 attempts per minute and IP address. Passwords are hashed with bcrypt (12 rounds).

### `/api/account` (protected)

What the profile page needs and Better Auth does not offer. Everything but the `GET` counts towards the limit of 20 attempts per minute and IP address.

- `GET /api/account`: name, email, `hasPassword`, `google`, and `sessions` with their browser and login time. Session tokens are never part of it.
- `POST /api/account/password` with `{ "newPassword" }`: a first password for an account that only has Google. `409` if there is one already.
- `POST /api/account/google/disconnect` with an optional `{ "newPassword" }`. Without a password it answers `409` and `PASSWORD_REQUIRED`. The new password is saved in the same transaction, so nobody is ever left without a way to log in.
- `DELETE /api/account/sessions/:id` logs out one other device, and `DELETE /api/account/sessions` all of them.
- `POST /api/account/delete` with `{ "password" }`, or `{ "email" }` for accounts without one. Deletes the person's canvases and messages. What they drew in the canvases of others stays, without their name.

### `POST /api/room` (protected)

Creates a room owned by the authenticated user. The request body is `{ "name": "Physics" }`; names have 1–50 characters. One person cannot own two rooms with the same name, whatever the case or spacing; rooms of different people can share one. An OWNER membership, an empty canvas, and a random join code are created with the room.

- `201`: `{ "room": { "id", "name", "createdAt", "role" } }`
- `400`: invalid room name.
- `409` `ROOM_NAME_TAKEN`: the user already owns a room with this name. Renaming answers the same.
- `401`: not logged in, or the session has ended.

### `GET /api/rooms` (protected)

Lists the rooms the authenticated user is a member of, with their role in each, as `{ "rooms": [ ... ] }`.

### Joining a room (protected)

Knowing a room's name or address gives no access. Each room has two codes, one for editing and one for viewing, and people join with either. A code has eight characters without I, L, O and U. Case, spaces and dashes are ignored.

- `POST /api/room/join` with `{ "code": "K7PM-4XQD" }` returns `{ "room": { "id", "name", "role" } }`. The code for editing turns a viewer into an editor; no code takes access away. Unknown codes return `404`, and each user has 10 attempts a minute before `429`.
- The web page `/join/:code` does the same for invite links, after logging in.

### Room access and membership (protected)

Rooms have `OWNER`, `EDITOR`, and `VIEWER` memberships. Editors can read and draw. Viewers can read and receive room updates but cannot submit drawing mutations. Lookups return `404` for nonmembers so room existence is not revealed.

| Route                                      | Who            | What it does                                                                                                            |
| ------------------------------------------ | -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `GET /api/room/:roomId/details`            | Members        | The room's name and the caller's role                                                                                   |
| `PATCH /api/room/:roomId`                  | Owner          | Changes the `name`                                                                                                      |
| `GET /api/room/:roomId/invite`             | Owner, editor  | `{ "codes": { "EDITOR", "VIEWER" } }`                                                                                   |
| `POST /api/room/:roomId/invite/reset`      | Owner          | Replaces the code for `{ "role" }`, or both without one. Old links stop working; members stay                           |
| `GET /api/room/:roomId/members`            | Owner          | Lists members and their roles                                                                                           |
| `PATCH /api/room/:roomId/members/:userId`  | Owner          | Changes the role of a member: `{ "role": "VIEWER" }`. `404` when they are not in the room; people only join with a code |
| `DELETE /api/room/:roomId/members/:userId` | Owner, or self | Removes someone, or leaves the room. The owner cannot leave                                                             |

### `GET /api/room/:roomId/chat` (protected)

Returns `{ "messages": [...], "hasMore": true, "unread": 2 }`: the newest 50 chat messages, oldest first, or the 50 before message `?before=ID`. Members of the room can read all of them, also those from before they joined. Clearing the canvas keeps the chat; deleting the canvas deletes it.

### AI routes (protected)

`POST /api/analyze/ai` returns `{ "problems": [...] }`. It requires a `roomId` the user can edit. Generate, improve and solve are refused with `403` for viewers. Calls have a per-user request limit, concurrency ceiling, and a provider timeout (120 seconds by default for Google and OpenRouter).

### `DELETE /api/room/delete/:roomId` (protected)

Deletes the room with its canvas and chat. Only an owner can delete it.

- `200`: success message and deleted `room` object.
- `500`: deletion or database error.
- `401`: not logged in, or the session has ended.
- `403` or `404`: caller is not the room owner or not a member.

### `POST /api/analyze/ai` (protected multipart image upload)

Accepts `multipart/form-data` with `roomId` and an `image` file (PNG, JPEG or WebP, maximum 10 MiB), a typed `question`, or both. Returns `{ "problems": [{ "problem", "steps", "answer", "box" }] }` in reading order. `answer` is `null` for a problem that could not be read, and the list is empty when none could. `box` is where the problem is in the picture, from 0 to 1. Output that does not have this form is asked for once more and never passed on. Solving a drawing needs a vision-capable model.

- `200`: `{ "problems": [...] }`.
- `400`: `{ "message": "No image provided", "code": "IMAGE_REQUIRED" }`.
- `401`: not logged in, or the session has ended.
- `429`: per-minute, simultaneous or daily (`AI_DAILY_LIMIT`) request limit exceeded.
- `502`: sanitized provider failure.

The canvas gets only the answer, placed by `packages/canvas-engine/src/answers.ts`. Problem, steps and answer are saved as a chat message from the AI.

### `POST /api/ask/ai` (protected)

Answers a question about a solution. Takes `roomId`, `problems`, up to 6 `earlier` questions with their answers, and `question`; returns `{ "reply": "..." }`. Counts as one AI request.

### `POST /api/generate/vector` and `POST /api/improve/vector` (protected)

The model first decides whether a request is a diagram, an illustration or a plot, unless the wording leaves no doubt. For diagrams it returns only boxes and connections (`kind: "diagram"`); `layoutDiagram` in `packages/canvas-engine/src/diagram.ts` works out the positions in the browser. Illustrations become validated native elements and plots become mathematical definitions. An unusable answer is sent back to the model once with the reason. Improve receives selected element context and may include an ephemeral screenshot. Generated content remains a local preview until accepted in the canvas.

Improving takes up to 300 selected elements as `context`. For drawings the AI returns only what is different, as `{ "kind": "edit", "shapes": [...] }`, where `{ "keep": 0 }` stands for an element that stays exactly as it was sent.

### `GET /api/ai/quota` (protected)

Returns `{ "limit": 30, "remaining": 12, "resetsAt": "..." }`. Generate, improve and solve each use one request. A failed request is given back, a cancelled one is not. Providers also charge for answers that turn out to be unusable, so at most five of those a day are given back.

### Personal AI keys

People can use their own Google Gemini or OpenRouter key, from the end of the AI command list in the chat. The browser keeps it (until logout, or until the tab closes) and calls Google or OpenRouter directly, so the key never reaches the API server and those requests do not count against `AI_DAILY_LIMIT`. When the daily limit or the budget of the app runs out, the canvas offers to add one. Prompts, answer checks and provider code are shared by the browser and the server in `packages/ai`. The Content Security Policy in `apps/web/next.config.js` limits which sites pages can load from and connect to: add any new API, provider or image host there, and set `NEXT_PUBLIC_BACKEND_URL` and `NEXT_PUBLIC_WS_URL` when building.

## WebSocket protocol

Connect to `ws://<host>:8000` locally, or `wss://...` in production. The browser sends the session cookie along, and the server closes connections without a valid session. Messages are JSON objects validated against the shared schema.

Client message types:

| Type          | Required fields                                                                    | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `join_room`   | `roomId` number                                                                    | Adds this connection to the in-memory room only after database membership is confirmed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `room:people` | `roomId`                                                                           | Answers an owner with `room:people` and the `names` of the others who have the room open, for the warning before deleting it. Nobody else gets an answer.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `chat:send`   | `roomId`, `clientId` (UUID), `text` (1–1000 characters), optional `at` and `about` | Saves a chat message and broadcasts `chat:message` to everyone in the room, including the sender. AI commands are private: only the sender gets them, until they keep the result. The same `clientId` is only saved once, so a retry is safe. `at` (canvas coordinates) also shows it beside the sender's cursor. `about` is the id of a solution the message asks the AI about. Limited to 10 messages per 10 seconds. A message that cannot be saved is answered with `chat:rejected` (`rate`, `forbidden` or `not_in_room`). Viewers can chat, but not send `/draw`, `/improve` or `/solve`. |
| `chat:reply`  | `roomId`, `id`, `reply`                                                            | Saves what the AI answered to the sender's own `/solve` or question as a message from the AI, once per message, and sends it as `chat:message`. It is as private as the message it answers. `reply` is `{ kind: "solution", problems }`, `{ kind: "text", text }` or `{ kind: "drawing", title, elements, before }`. Not for viewers.                                                                                                                                                                                                                                                           |
| `chat:result` | `roomId`, `id`, `elementIds`                                                       | Links the sender's own command or answer to the elements it added. This is what keeping a result does: the command, its answer and the questions about it stop being private and are broadcast as `chat:message`, followed by `chat:result`. `["not-kept"]` says that the result was removed, and leaves all of it private.                                                                                                                                                                                                                                                                     |
| `chat:typing` | `roomId`, `typing`                                                                 | Shown to the others. Not saved.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `chat:read`   | `roomId`, `id`                                                                     | Remembers how far this member has read, for the unread count.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Room connection sets exist in process memory; authorization is stored in PostgreSQL. Each event checks the sender and active recipients in one database membership query; drawing authorization is row-locked in the same transaction as its durable writes. Fan-out uses one serialized frame for all recipients. Per-connection events run in order; excess queued input closes that socket with code `1013`. Native ping/pong checks run every 30 seconds, and a slow recipient is closed when its outgoing buffer exceeds 1 MiB. Every `canvas:batch` is answered with `canvas:ack`: the revision of each operation, or an `error` when it is refused (`operation_conflict`, `operation_rejected` or `room_access_denied`). If joining, loading or saving fails for another reason, such as a database timeout, the socket closes with `1011`; clients connect again and send what was not acknowledged once more, which is safe because an operation ID is only saved once. Deadlocks are tried again first. Malformed messages do not crash the process. Drawing payloads are not logged.

## Backend functions and middleware

### HTTP and WebSocket modules

- `apps/server/src/app.ts` creates the Express app without listening, allowing API tests to attach a temporary HTTP server.
- `packages/auth` configures Better Auth and looks up sessions for both services.
- `apps/server/src/modules/rooms/` implements room creation/list/read/delete, and the chat history.
- `apps/server/src/modules/ai/` handles validated image uploads, AI providers, request routing and the daily limit.
- `apps/websocket/src/server.ts` owns connection lifecycle. `auth.ts`, `rooms.ts`, `messages.ts`, and `broadcast.ts` handle session checks, membership, validated messages and room broadcasts.
- `packages/db/src/index.ts` creates the per-process Prisma singleton through Prisma's PostgreSQL adapter; `disconnectDatabase` closes its pool during shutdown.

## Current implementation notes

Remaining concerns:

- The per-minute and simultaneous AI limits are in-memory and per process. The daily limit is shared through PostgreSQL.
- The limit on join attempts is in-memory and per process.
- Cloudflare model capabilities vary. Image analysis and screenshot context require a vision-capable configured model; JSON-mode constraints are enabled only for models documented to support them, with server validation always applied.

## Backend layout

```text
apps/server/src/
  app.ts                  Express app factory; safe to import in tests
  index.ts                Environment loading, listen, and shutdown
  errors.ts               Typed application error
  middleware/             Authentication and final HTTP error handler
  modules/rooms/           Room API routes and database calls
  modules/ai/              AI upload routes

apps/websocket/src/
  server.ts                WebSocket listener and process lifecycle
  auth.ts                  Session checks
  rooms.ts                 In-memory room membership
  messages.ts              Safe message parsing, persistence, dispatch
  broadcast.ts             Room broadcasts

packages/auth/src/
  index.ts                 Better Auth setup, shared by both services
  account.ts               The account of one person: password, Google, devices, deletion

packages/backend/src/
  env.ts                   Zod validation for service settings
  logger.ts                Small JSON structured logger
packages/common/src/
  schemas.ts               Shared HTTP and WebSocket input schemas
packages/db/
  prisma/schema.prisma     Canonical database schema
  prisma/migrations/       Canonical migration history
```

### Database entities

```mermaid
erDiagram
  User ||--o{ Room : owns
  User ||--o{ RoomMember : joins
  Room ||--o{ RoomMember : contains
  Room ||--o| Canvas : has
  Canvas ||--o{ CanvasElement : contains
  Canvas ||--o{ CanvasOperation : records
  Room ||--o{ ChatMessage : discusses
```

- `Room.adminId` remains the existing owner identifier, preserving existing room ownership and IDs. `RoomMember` adds unique per-room membership and owner/editor/viewer roles; existing owners are inserted as `OWNER` by the additive migration. Newly created rooms create their owner membership and empty canvas in the same database write.
- `Canvas` is the current canvas record for a room and carries the latest monotonically increasing revision.
- `CanvasElement` is the materialized current state. `CanvasOperation` stores durable, ordered changes with client operation IDs; both are updated in one transaction.
- Clients use `GET /api/room/:roomId/canvas` for current state and can request missed operations with `afterRevision`.
- WebSocket clients send every change in a `canvas:batch`. The server commits it before acknowledging or broadcasting it. An update names the properties it changes in `changed`, and only those are replaced, so two people can change different things about one element; an update of a deleted element does nothing. The rule is `applyMutation` in `packages/common/src/mutations.ts`, shared with the web app, which shows the last known state of the server with its own unconfirmed changes on top. A batch has at most 100 operations and is saved as a whole; larger edits are sent as several batches. `canvas:sync` returns missed operations or a state snapshot. `canvas:preview` and `presence:update` are ephemeral: they are limited to one per 25 ms, dropped rather than queued when a client sends too many, and may rely on a room role that was checked up to two seconds ago. `presence:update` with `active: false` hides a cursor; only `presence:leave` means the person has left.
- Inline image data sent by the existing AI flow is still carried in element JSONB and operation payloads. This can make rows and messages large; moving image bytes to object storage is a follow-up.
- `ChatMessage` holds the conversation of a room, with the replies of the AI.

### Persistence and synchronization strategy

`CanvasElement` is authoritative for current state and `CanvasOperation` is the ordered recovery log. There is no automatic operation compaction yet, so the operation log grows with persistent edits.

### Migrations

The history is in `packages/db/prisma/migrations`. Back up the database before running `prisma migrate deploy`.

The `drop_legacy_chat` migration removes the `Chat` table, in which drawings were saved before `CanvasElement` existed. It stops without changing anything while that table still has rows, and says how to import them.

### Query and performance notes

- Room listing goes through memberships, which use a unique `(roomId,userId)` constraint and `(userId,roomId)` index.
- Join codes have a unique index. The chat history is read in pages of 50 messages.
- Canvas state has a unique room key; element and operation access are indexed by canvas and revision/time. Operation IDs are unique for duplicate prevention.
- Image uploads are held in memory and limited to 10 MiB. AI requests are synchronous from the HTTP caller's perspective and can consume substantial memory/latency. Large-scale jobs/queues are not introduced.
- WebSocket connection membership uses room-indexed sets. Each drawing event performs one indexed membership query for the sender and current recipients, down from separate sender and fan-out queries. The fan-out query is not repeated per recipient. This still adds one database membership query to each event; no performance gain is claimed or measured here.
- HTTP AI limits and WebSocket message limits use bounded in-memory fixed-window counters. They protect one service process; replicas have independent counters.

### Security

- HTTP and WebSocket services check the same Better Auth session. Logging out ends it for both.
- HTTP room reads, deletion, invites, and membership changes enforce room access and role checks. Rooms hide their existence from nonmembers.
- WebSocket joins verify a room membership. People who are removed while connected are taken out at the next event in the room, or within 10 seconds, and the others see them leave. They get `room:access-denied` with the `reason` `deleted` or `removed`. Someone who was not in the room gets no reason. Membership is rechecked before room events are processed; viewers cannot write drawings. Unauthorized messages are discarded without persistence or broadcast.
- AI routes require authentication, cap and inspect image uploads, enforce per-user request/concurrency limits, use a provider timeout, and return sanitized provider errors. Optional `roomId` requests require membership.
- HTTP adds security headers, production-only HSTS, a 1 MiB JSON limit, and a sign-up/sign-in rate limit. Startup rejects wildcard CORS configuration.

The `room_codes` migration turns `Room.slug` into a plain `name`, gives every existing room a code, and removes `Room.visibility`. Members keep their access; links with a room name stop working. `unique_room_names` then makes the names of each owner unique, renaming newer duplicates to "Physics (2)" and so on.

The `better_auth` migration adds `Session`, `Account` and `Verification`, and moves password hashes from `User` to `Account`. Everyone keeps their password but has to log in once more. It stops without changing anything if two accounts have the same email in different case.

## Running the tests

Set up the project as in the [README](../README.md#getting-started) first. The integration tests create and delete accounts and rooms, so point them at a disposable database such as the one from Docker Compose.

```bash
pnpm --filter @repo/ai --filter @repo/canvas-engine --filter server --filter websocket test
pnpm --filter server --filter websocket test:integration
```
