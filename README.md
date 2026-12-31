# 🎨 SketchWiz – AI-Powered Collaborative Canvas

SketchWiz is a real-time, AI-enhanced collaborative canvas built using cutting-edge technologies. It allows users to **draw**, **write math/physics problems**, and get **instant AI assistance** — whether it's solving equations or generating editable vector content. It combines an Excalidraw-style canvas, Google Gemini, OpenRouter or Cloudflare Workers AI, WebSockets, and room-based collaboration.

---

# 📽️ Demo

[![Watch the demo](https://img.youtube.com/vi/UU-s-GS0FT8/hqdefault.jpg)](https://youtu.be/UU-s-GS0FT8)

---

## 🚀 Features

- 🔁 **Real-Time Collaboration**
  Create a room, share its code or invite link, and collaborate with others. All drawings and interactions are **instantly synced** across all clients in the room using WebSockets.

- ✏️ **Infinite Canvas**
  A seamless, Excalidraw-style infinite canvas for freehand drawing, writing, and more.

- 🧠 **AI Assistance (Google Gemini, OpenRouter or Cloudflare Workers AI)**

  - Solve **math** and **physics** problems drawn or written on the canvas.
  - Generate and improve editable vector sketches with AI.

- 🏠 **Room-Based Architecture**

  - Create, rename, or delete rooms. Only people with the room's code can join.
  - Each room stores its own canvas state and persists data, allowing users to pick up where they left off.

- 💾 **Persistent Drawing Storage**
  All drawings within a room are saved using PostgreSQL + Prisma, ensuring no data is lost when users leave or refresh.

---

## 🛠️ Tech Stack

### 🧩 Monorepo

- **Turborepo** – For organizing frontend, backend, and shared modules efficiently.

### 🎨 Frontend

- **Next.js** – React framework for SSR and performance
- **Tailwind CSS** – Utility-first styling
- **Framer Motion** – Smooth animations and transitions
- **WebSocket Client** – Real-time updates
- **Google Gemini**, **OpenRouter** or **Cloudflare Workers AI** – AI assistance and drawing understanding

### 🧠 Backend

- **Node.js** + **Express** – Scalable backend with REST & WebSocket handling
- **WebSockets (Socket.IO)** – Real-time room-based communication
- **Prisma ORM** – Type-safe database queries
- **PostgreSQL** – Persistent storage for canvas and room data

---

## 🔗 How It Works

1. **Create/Join Room:**
   Create a room with any name, or join one with the code or invite link someone shared with you.

2. **Collaborate in Real-Time:**
   All participants see the canvas updates live.

3. **Draw or Write Equations:**
   Write problems directly on the canvas — AI can solve them or generate editable vector content.

4. **Enhance Drawings:**
   Rough sketches? Let AI enhance them with a single click.

5. **Data Persistence:**
   Drawings remain saved in the room, accessible anytime.

---

## 📂 Folder Structure (Turborepo)

```
/apps
  /web        - Next.js frontend
  /server     - Node.js + Express backend

/packages
  /ui         - Shared UI components
  /config     - Shared config & types
```

---

## 🧪 Setup & Development

### Prerequisites

- Node.js (18+)
- PostgreSQL instance
- A Gemini API key, an OpenRouter API key, or a Cloudflare Workers AI API token, account ID, and model

### 1. Clone the Repo

```bash
git clone https://github.com/your-username/sketchwiz.git
cd sketchwiz
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Setup Environment Variables

Create `.env` files in `apps/server` and `apps/web` with:

```env
# Common
DATABASE_URL=postgresql://<username>:<password>@<host>:<port>/<db>

# Server and WebSocket service: the same value in both
BETTER_AUTH_SECRET=at-least-32-random-characters

# Server
PORT=5000
CORS_ORIGINS=http://localhost:3000
# google, openrouter or cloudflare; only that one needs its key
AI_PROVIDER=google
GEMINI_API_KEY=your_gemini_key
GEMINI_MODEL=gemini-3.5-flash-lite
OPENROUTER_API_KEY=your_openrouter_key
OPENROUTER_MODEL=deepseek/deepseek-v4.1-flash
AI_DAILY_LIMIT=30
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_AI_MODEL=@cf/meta/llama-3.2-11b-vision-instruct

# Web
NEXT_PUBLIC_API_URL=http://localhost:5000
```

### 4. Start Development

```bash
# In root
npm run dev
```

---

## 📸 Screenshots (Optional)

_Add visuals of canvas, AI solutions, and real-time collab here_

---

## 📌 Roadmap

- ✅ Drawing & writing on infinite canvas
- ✅ Real-time WebSocket sync
- ✅ AI-powered equation solving
- ✅ AI-powered sketch enhancement
- ✅ Persistent room data storage
- ⏳ Authentication & private rooms
- ✅ Export canvas to PNG and SVG
- ⏳ Export canvas to PDF
- ⏳ Voice-to-math input

---

## Using the canvas

- **Draw:** pen, rectangle, ellipse, triangle, line, arrow and text. Hold Shift for squares, circles and snapped angles, or Alt to draw from the center. Arrows attach to the shapes at their ends and follow them; hold Command or Control to prevent that. Drag the middle of a selected line or arrow to bend it, and double-click it to make it straight again.
- **One drawing at a time:** after each drawing the canvas goes back to the select tool. Press `Q`, or the lock in the toolbar, to keep a tool active, for example to write by hand.
- **Move around:** scroll or use two fingers to pan; pinch or Cmd/Ctrl + scroll to zoom; hold Space and drag to pan with a mouse. Once a stylus is used, fingers only move the canvas.
- **Edit:** select, move, resize, rotate, group, reorder, duplicate (or Alt + drag) and restyle. Double-click text to edit it. Changes made while disconnected are sent after reconnecting, as long as the page stays open.
- **Bring things in:** paste or drop images, SVG files and text. Images are scaled down to at most 1400 px before they are saved.
- **Plot:** the equation shows as a dotted preview that you can drag into place. **Plot** then draws the curve live for everyone in the room; click or press Esc to skip, and pick a drawing speed from 0.25× to 4×. Click a plot to edit its equation or replay the drawing.
- **Erase:** the eraser removes whole elements; the scissors cut parts out of strokes and outlines.
- **Background:** pick dots, a grid or no pattern, and a color, from the menu. It is saved in the browser and only changes your own view and exports.

Press `?` on the canvas for every keyboard shortcut. Viewers can look around, copy and export, but not edit.

**Chat and AI commands:** the Chat button opens the conversation of the canvas. Type `/` there, or press `/` on the canvas, for `/draw`, `/improve` and `/solve`. When a value is missing, `/solve` says which one instead of guessing. The last two work on what is selected, and the message box shows a picture of it. For `/improve`, the AI only decides what to add and to which part it belongs; `placeAdditions` in `packages/canvas-engine/src/additions.ts` works out where texts, arrows, angle marks and labels with pointers go. **Ask AI**, beside or on the menu of a selection, opens the chat with the likeliest of the two chosen. `/improve` changes the drawing in place: only what you ask for, or all of it when a rough sketch is to be cleaned up. It first works out what you want, in any words or language. Asked to add or complete something, it fills in what is missing and names what it made up. The result is a preview only you see until you choose Keep, and one you did not keep can be brought back from the chat. Press `C` for a quick message beside your cursor. Viewers can chat, but not use AI commands.

## Backend and API Reference

This section documents the backend implemented in `apps/server` and the realtime service in `apps/websocket`. Both are separate Node.js processes. They use Railway's `PORT` when set; local defaults are `5000` for HTTP and `8000` for WebSockets.

### Services and shared packages

- `apps/server/src/app.ts` creates the independently testable Express application. `src/index.ts` validates environment variables, connects to PostgreSQL, starts listening, and handles shutdown.
- `apps/server/src/modules/` contains authentication, room, and AI routes; shared error handling is in `src/middleware/`.
- `apps/websocket/src/server.ts` creates the WebSocket listener. Authentication, room membership, message parsing, persistence, and broadcasting are in separate modules.
- `packages/db` owns the canonical Prisma schema and migrations and exports one Prisma client singleton per service process. Prisma 7 uses the PostgreSQL driver adapter.
- `packages/common` provides Zod request and message schemas shared by both backend services.
- `packages/backend` validates service-specific environment variables and provides the structured logger.

### Environment variables

Set these on the service that uses them:

| Variable                                                     | Used by                           | Purpose                                                                                                                                                                                    |
| ------------------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                               | HTTP server and WebSocket service | PostgreSQL connection string used by Prisma.                                                                                                                                               |
| `BETTER_AUTH_SECRET`                                         | HTTP server and WebSocket service | Signs the session cookie. At least 32 random characters, the same in both services. `JWT_SECRET`, its old name, still works.                                                               |
| `BETTER_AUTH_URL`                                            | HTTP server                       | Public address of the HTTP server, such as `https://api.example.com`. Defaults to `http://localhost:<PORT>`; set it in production.                                                         |
| `COOKIE_DOMAIN`                                              | HTTP server and WebSocket service | Parent domain of the web app and both services, such as `example.com`. Needed when they are on different subdomains.                                                                       |
| `AI_PROVIDER`                                                | HTTP server                       | `google`, `openrouter` or `cloudflare`. Add backups after a comma, such as `google,openrouter`. Without it, every provider with a key is used in the order OpenRouter, Google, Cloudflare. |
| `GEMINI_API_KEY` / `GEMINI_MODEL`                            | HTTP server                       | Key and model for `google`, used through the `@google/genai` SDK; the model defaults to `gemini-3.5-flash-lite`.                                                                           |
| `GEMINI_MAX_COMPLETION_TOKENS` / `GEMINI_TIMEOUT_MS`         | HTTP server                       | Longest answer (including thinking) and wait; default to 16384 tokens and 120 seconds.                                                                                                      |
| `OPENROUTER_API_KEY`                                         | HTTP server                       | Key for `openrouter`. Give the key a daily spending limit on OpenRouter.                                                                                                                   |
| `OPENROUTER_MODEL`                                           | HTTP server                       | Model id; defaults to `deepseek/deepseek-v4.1-flash`. Solve requires a model that reads images.                                                                                            |
| `OPENROUTER_MAX_COMPLETION_TOKENS` / `OPENROUTER_TIMEOUT_MS` | HTTP server                       | Longest answer and wait; default to 16384 tokens and 120 seconds.                                                                                                                           |
| `AI_DAILY_LIMIT`                                             | HTTP server                       | AI requests per user and UTC day, stored in PostgreSQL; defaults to 30.                                                                                                                    |
| `CLOUDFLARE_API_TOKEN`                                       | HTTP server                       | Key for `cloudflare`.                                                                                                                                                                      |
| `CLOUDFLARE_ACCOUNT_ID`                                      | HTTP server                       | Selects the Cloudflare account that runs the configured model.                                                                                                                             |
| `CLOUDFLARE_AI_MODEL`                                        | HTTP server                       | Workers AI model identifier used for Solve and vector generation. Solve requires a vision-capable model.                                                                                   |
| `PORT`                                                       | Each deployed service             | Railway-provided port; defaults to `5000` (HTTP) or `8000` (WebSocket).                                                                                                                    |
| `HOST`                                                       | Each service                      | Listen host; defaults to `0.0.0.0`.                                                                                                                                                        |
| `CORS_ORIGINS`                                               | HTTP server                       | Comma-separated addresses of the web app that may use the API. Defaults to `http://localhost:3000`. `*` is refused, as login cookies do not work with it.                                  |
| `AI_RATE_LIMIT` / `AI_RATE_WINDOW_MS`                        | HTTP server                       | Per-user AI request limit; defaults to 10 requests per 60 seconds.                                                                                                                         |
| `AI_MAX_CONCURRENT_PER_USER`                                 | HTTP server                       | Maximum simultaneous AI requests per user; defaults to 2.                                                                                                                                  |
| `WS_MAX_PAYLOAD_BYTES`                                       | WebSocket service                 | Maximum WebSocket message size; defaults to 20 MiB.                                                                                                                                        |
| `WS_MESSAGE_RATE_LIMIT` / `WS_MESSAGE_RATE_WINDOW_MS`        | WebSocket service                 | Per-user message ceiling; defaults to 500 messages per 10 seconds.                                                                                                                         |
| `NODE_ENV`                                                   | Each service                      | `development`, `test`, or `production`; defaults to `development`.                                                                                                                         |

The web app also needs `NEXT_PUBLIC_BACKEND_URL` and `NEXT_PUBLIC_WS_URL` at build time; those are frontend settings, not server secrets. Set `CORS_ORIGINS` to the deployed frontend origin in production.

### Authentication

[Better Auth](https://www.better-auth.com) handles accounts and sessions. `packages/auth` configures it once for both services. Sessions are rows in the `Session` table, and the browser holds a signed `HttpOnly`, `SameSite=Lax` cookie that scripts cannot read. Browser requests need `credentials: "include"`.

Sessions last seven days and are extended while someone uses the web app. Logging out ends the session on the server. The WebSocket service reads the same cookie when connecting and checks the session again every minute. Without a valid session it closes the connection with code `4401`, and the web app opens the login page.

**When deploying,** the web app, the HTTP server and the WebSocket service must share a parent domain, such as `app.example.com`, `api.example.com` and `ws.example.com`, with `COOKIE_DOMAIN=example.com` on both services. Browsers do not send the login cookie between unrelated domains.

Email verification and password resets are not set up, as they need a service that sends emails.

### HTTP endpoints

All routes are mounted at the root path shown below. JSON routes expect `Content-Type: application/json` unless otherwise noted.

#### `GET /api/ping`

Health check; no authentication or body required.

- `200`: plain text `pong`.

#### `/api/auth/*`

Better Auth's own endpoints. The web app uses:

- `POST /api/auth/sign-up/email` with `{ "name", "email", "password" }`. Names have 1–50 characters and passwords 8–128. Also logs in.
- `POST /api/auth/sign-in/email` with `{ "email", "password" }`
- `GET /api/auth/get-session`
- `POST /api/auth/sign-out`

Errors have a `code`, such as `INVALID_EMAIL_OR_PASSWORD`. Signing in and signing up share a limit of 20 attempts per minute and IP address. Passwords are hashed with bcrypt (12 rounds).

#### `POST /api/room` (protected)

Creates a room owned by the authenticated user. The request body is `{ "name": "Physics" }`; names have 1–50 characters and do not have to be unique. An OWNER membership, an empty canvas, and a random join code are created with the room.

- `201`: `{ "room": { "id", "name", "createdAt", "role" } }`
- `400`: invalid room name.
- `401`: not logged in, or the session has ended.

#### `GET /api/rooms` (protected)

Lists the rooms the authenticated user is a member of, with their role in each, as `{ "rooms": [ ... ] }`.

#### Joining a room (protected)

Knowing a room's name or address gives no access. Each room has two codes, one for editing and one for viewing, and people join with either. A code has eight characters without I, L, O and U. Case, spaces and dashes are ignored.

- `POST /api/room/join` with `{ "code": "K7PM-4XQD" }` returns `{ "room": { "id", "name", "role" } }`. The code for editing turns a viewer into an editor; no code takes access away. Unknown codes return `404`, and each user has 10 attempts a minute before `429`.
- The web page `/join/:code` does the same for invite links, after logging in.

#### Room access and membership (protected)

Rooms have `OWNER`, `EDITOR`, and `VIEWER` memberships. Editors can read and draw. Viewers can read and receive room updates but cannot submit drawing mutations. Lookups return `404` for nonmembers so room existence is not revealed.

| Route                                      | Who            | What it does                                                                                  |
| ------------------------------------------ | -------------- | --------------------------------------------------------------------------------------------- |
| `GET /api/room/:roomId/details`            | Members        | The room's name and the caller's role                                                         |
| `PATCH /api/room/:roomId`                  | Owner          | Changes the `name`                                                                            |
| `GET /api/room/:roomId/invite`             | Owner, editor  | `{ "codes": { "EDITOR", "VIEWER" } }`                                                         |
| `POST /api/room/:roomId/invite/reset`      | Owner          | Replaces the code for `{ "role" }`, or both without one. Old links stop working; members stay |
| `GET /api/room/:roomId/members`            | Owner          | Lists members and their roles                                                                 |
| `POST /api/room/:roomId/members`           | Owner          | Adds a user or changes a role: `{ "userId": 123, "role": "VIEWER" }`                          |
| `DELETE /api/room/:roomId/members/:userId` | Owner, or self | Removes someone, or leaves the room. The owner cannot leave                                   |

#### `GET /api/room/:roomId/chat` (protected)

Returns `{ "messages": [...], "hasMore": true, "unread": 2 }`: the newest 50 chat messages, oldest first, or the 50 before message `?before=ID`. Members of the room can read all of them, also those from before they joined. Clearing the canvas keeps the chat; deleting the canvas deletes it.

#### AI routes (protected)

`POST /api/analyze/ai` returns `{ "problems": [...] }`. It requires a `roomId` the user can edit. Generate, improve and solve are refused with `403` for viewers. Calls have a per-user request limit, concurrency ceiling, and 60-second provider timeout.

#### `GET /api/room/:roomId` (protected)

Returns up to 2,000 persisted chat rows in ID order for the numeric room ID as `{ "messages": [ ... ] }`. The caller must be an owner, editor, or viewer member.

- `200`: `{ "messages": [ ... ] }`
- `500`: database errors return a safe generic error response.
- `401`: not logged in, or the session has ended.

#### `DELETE /api/room/delete/:roomId` (protected)

Deletes all chat rows for a room and then deletes the room in a Prisma transaction. Only an owner can delete it.

- `200`: success message and deleted `room` object.
- `500`: deletion or database error.
- `401`: not logged in, or the session has ended.
- `403` or `404`: caller is not the room owner or not a member.

#### `DELETE /api/room/delete/content/:roomId` (protected)

Deletes chat, canvas element, operation, and snapshot rows for the specified room, leaving the room in place and incrementing its revision. Only an owner can clear it.

- `200`: `{ "message": "Content deleted successfully.", "response": { ...deleteMany count... } }`
- `500`: deletion or database error.
- `401`: not logged in, or the session has ended.
- `403` or `404`: caller is not the room owner or not a member.

#### `POST /api/analyze/ai` (protected multipart image upload)

Accepts `multipart/form-data` with `roomId` and an `image` file (PNG, JPEG or WebP, maximum 10 MiB), a typed `question`, or both. Returns `{ "problems": [{ "problem", "steps", "answer", "box" }] }` in reading order. `answer` is `null` for a problem that could not be read, and the list is empty when none could. `box` is where the problem is in the picture, from 0 to 1. Output that does not have this form is asked for once more and never passed on. Solving a drawing needs a vision-capable model.

The canvas gets only the answer, placed by `packages/canvas-engine/src/answers.ts`. Problem, steps and answer are saved as a chat message from the AI.

#### `POST /api/ask/ai` (protected)

Answers a question about a solution. Takes `roomId`, `problems`, up to 6 `earlier` questions with their answers, and `question`; returns `{ "reply": "..." }`. Counts as one AI request.

- `200`: `{ "problems": [...] }`.
- `400`: `{ "message": "No image provided", "code": "IMAGE_REQUIRED" }`.
- `401`: not logged in, or the session has ended.
- `429`: per-minute, simultaneous or daily (`AI_DAILY_LIMIT`) request limit exceeded.
- `502`: sanitized provider failure.

#### `POST /api/generate/vector` and `POST /api/improve/vector` (protected)

The model first decides whether a request is a diagram, an illustration or a plot, unless the wording leaves no doubt. For diagrams it returns only boxes and connections (`kind: "diagram"`); `layoutDiagram` in `packages/canvas-engine/src/diagram.ts` works out the positions in the browser. Illustrations become validated native elements and plots become mathematical definitions. An unusable answer is sent back to the model once with the reason. Improve receives selected element context and may include an ephemeral screenshot. Generated content remains a local preview until accepted in the canvas.

Improving takes up to 300 selected elements as `context`. For drawings the AI returns only what is different, as `{ "kind": "edit", "shapes": [...] }`, where `{ "keep": 0 }` stands for an element that stays exactly as it was sent.

#### `GET /api/ai/quota` (protected)

Returns `{ "limit": 30, "remaining": 12, "resetsAt": "..." }`. Generate, improve and solve each use one request. A failed request is given back, a cancelled one is not.

#### Personal AI keys

People can use their own Google Gemini or OpenRouter key, from the end of the AI command list in the chat. The browser keeps it (until logout, or until the tab closes) and calls Google or OpenRouter directly, so the key never reaches the API server and those requests do not count against `AI_DAILY_LIMIT`. When the daily limit or the budget of the app runs out, the canvas offers to add one. Prompts, answer checks and provider code are shared by the browser and the server in `packages/ai`. The Content Security Policy in `apps/web/next.config.js` limits which sites pages can load from and connect to: add any new API, provider or image host there, and set `NEXT_PUBLIC_BACKEND_URL` and `NEXT_PUBLIC_WS_URL` when building.

### WebSocket protocol

Connect to `ws://<host>:8000` locally, or `wss://...` in production. The browser sends the session cookie along, and the server closes connections without a valid session. Messages are JSON objects validated against the shared schema.

Client message types:

| Type          | Required fields                                                                    | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `join_room`   | `roomId` number                                                                    | Adds this connection to the in-memory room only after database membership is confirmed.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `leave_room`  | `roomId` number                                                                    | Removes this connection from that room.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `chat`        | `roomId`, `message`                                                                | Owner/editor role is checked and locked in the persistence transaction. It stores the legacy chat row and, for supported shapes, updates canvas state and creates an operation record; then it broadcasts to current members.                                                                                                                                                                                                                                                                                   |
| `chat:send`   | `roomId`, `clientId` (UUID), `text` (1–1000 characters), optional `at` and `about` | Saves a chat message and broadcasts `chat:message` to everyone in the room, including the sender. The same `clientId` is only saved once, so a retry is safe. `at` (canvas coordinates) also shows it beside the sender's cursor. `about` is the id of a solution the message asks the AI about. Limited to 10 messages per 10 seconds. A message that cannot be saved is answered with `chat:rejected` (`rate`, `forbidden` or `not_in_room`). Viewers can chat, but not send `/draw`, `/improve` or `/solve`. |
| `chat:reply`  | `roomId`, `id`, `reply`                                                            | Saves what the AI answered to the sender's own `/solve` or question as a message from the AI, once per message, and broadcasts it as `chat:message`. `reply` is `{ kind: "solution", problems }`, `{ kind: "text", text }` or `{ kind: "drawing", title, elements, before }`. Not for viewers.                                                                                                                                                                                                                  |
| `chat:result` | `roomId`, `id`, `elementIds`                                                       | Links the sender's own command to the elements it added, and broadcasts that.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `chat:typing` | `roomId`, `typing`                                                                 | Shown to the others. Not saved.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `chat:read`   | `roomId`, `id`                                                                     | Remembers how far this member has read, for the unread count.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Room connection sets exist in process memory; authorization is stored in PostgreSQL. Each event checks the sender and active recipients in one database membership query; drawing authorization is row-locked in the same transaction as its durable writes. Fan-out uses one serialized frame for all recipients. Per-connection events run in order; excess queued input closes that socket with code `1013`. Native ping/pong checks run every 30 seconds, and a slow recipient is closed when its outgoing buffer exceeds 1 MiB. There is no acknowledgement/error protocol, so rejected joins and unauthorized writes are silently ignored to preserve the wire contract. Malformed messages and asynchronous handler errors do not crash the process. Drawing payloads are not logged.

### Backend functions and middleware

#### HTTP and WebSocket modules

- `apps/server/src/app.ts` creates the Express app without listening, allowing API tests to attach a temporary HTTP server.
- `packages/auth` configures Better Auth and looks up sessions for both services.
- `apps/server/src/modules/rooms/` implements room creation/list/read/delete and compatibility history retrieval.
- `apps/server/src/modules/ai/` handles validated image uploads, AI providers, request routing and the daily limit.
- `apps/websocket/src/server.ts` owns connection lifecycle. `auth.ts`, `rooms.ts`, `messages.ts`, and `broadcast.ts` handle session checks, membership, validated messages and room broadcasts.
- `packages/db/src/index.ts` creates the per-process Prisma singleton through Prisma's PostgreSQL adapter; `disconnectDatabase` closes its pool during shutdown.
- The obsolete scheduled pinger was removed. Deployment health checks should use service health endpoints or platform health checks.

### Current implementation notes

Remaining concerns:

- The per-minute and simultaneous AI limits are in-memory and per process. The daily limit is shared through PostgreSQL.
- The limit on join attempts is in-memory and per process.
- Cloudflare model capabilities vary. Image analysis and screenshot context require a vision-capable configured model; JSON-mode constraints are enabled only for models documented to support them, with server validation always applied.

### Batch 01 architecture update

The backend is being organized into small modules. These are implemented now:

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

packages/backend/src/
  env.ts                   Zod validation for service settings
  logger.ts                Small JSON structured logger
packages/common/src/
  schemas.ts               Shared HTTP and WebSocket input schemas
packages/db/
  prisma/schema.prisma     Canonical database schema
  prisma/migrations/       Canonical migration history
  scripts/                 Repeatable legacy canvas import
```

#### Database entities

```mermaid
erDiagram
  User ||--o{ Room : owns
  User ||--o{ RoomMember : joins
  Room ||--o{ RoomMember : contains
  Room ||--o| Canvas : has
  Canvas ||--o{ CanvasElement : contains
  Canvas ||--o{ CanvasOperation : records
  Canvas ||--o{ CanvasSnapshot : snapshots
  User ||--o{ Asset : owns
  Room ||--o{ Chat : legacy_compatibility
```

- `Room.adminId` remains the existing owner identifier, preserving existing room ownership and IDs. `RoomMember` adds unique per-room membership and owner/editor/viewer roles; existing owners are inserted as `OWNER` by the additive migration. Newly created rooms create their owner membership and empty canvas in the same database write.
- `Canvas` is the current canvas record for a room and carries the latest monotonically increasing revision.
- `CanvasElement` is the materialized current state. `CanvasOperation` stores durable, ordered changes with client operation IDs; both are updated in one transaction. `CanvasSnapshot` remains available for future compaction, but snapshots and operation pruning are not implemented.
- New clients use `GET /api/room/:roomId/canvas` for current state and can request missed operations with `afterRevision`. The historical `GET /api/room/:roomId` response remains backed by Chat for compatibility.
- New WebSocket clients send `canvas:create`, `canvas:update`, `canvas:delete`, or `canvas:batch`. The server commits these before acknowledging or broadcasting them. `canvas:sync` returns missed operations or a state snapshot. `canvas:preview` and `presence:update` are ephemeral: they are limited to one per 25 ms, dropped rather than queued when a client sends too many, and may rely on a room role that was checked up to two seconds ago. `presence:update` with `active: false` hides a cursor; only `presence:leave` means the person has left. Legacy `chat` messages still write Chat and project supported shapes into canvas state during the compatibility period.
- Inline image data sent by the existing AI flow is still carried in element JSONB and operation payloads. This can make rows and messages large; moving image bytes to object storage is a follow-up.
- `Chat` remains the compatibility/history table. No legacy rows are deleted by the new migration or backfill.

#### Persistence and synchronization strategy

`CanvasElement` is authoritative for current state and `CanvasOperation` is the ordered recovery log. Chat remains historical data and is written only for legacy `chat` clients; new protocol events do not dual-write it. If no canvas operations exist yet, the state reader can project the most recent 2,000 legacy Chat rows for compatibility. Run and verify the repeatable backfill before relying on complete state for rooms with larger histories. There is no automatic operation compaction yet, so the operation log grows with persistent edits.

Snapshots, compaction, incremental reconnect, and authoritative operation replay are intentionally deferred until the canvas protocol has stable operation IDs and explicit update/delete semantics. This avoids claiming recovery guarantees the existing protocol cannot provide.

#### Migration and rollback

All three original migration directories were byte-for-byte aligned. Their history is now retained once under `packages/db`; service-local Prisma copies have been removed. The new migration only adds membership/canvas/asset tables, indexes, enums and a `Room.visibility` column with a `PRIVATE` default. It also creates owner memberships and empty canvas rows for existing rooms. It does not change or delete existing users, passwords, room IDs, chat rows or room ownership.

After applying the additive migration to a **backup or local development database**, run `pnpm --filter @repo/db backfill:legacy-canvas`. The script uses deterministic element and operation IDs, skips existing imports, increases revisions transactionally, and prints migrated/skipped/unsupported/failed counts. Malformed, unsupported, and inline base64 image rows are retained in `Chat` and counted as unsupported; the script does not invent a canvas representation for them. Review the counts and sample canvas contents before switching readers. Do not run the backfill before the schema migration.

Rollback: stop the new app version and restore the pre-migration database backup if rollback is required. Do not roll back by dropping the new tables: live writes to those tables would be lost. Existing API reads continue using `Chat`, so an application rollback remains compatible with preserved legacy rows. The migration is additive, but removal of its schema objects requires a separately reviewed recovery plan.

#### Query and performance notes

- Room listing goes through memberships, which use a unique `(roomId,userId)` constraint and `(userId,roomId)` index.
- Join codes have a unique index; chat history lookup uses `roomId`, and now requests rows in ID order with a bounded page of 2,000 rows. The legacy API does not yet expose a cursor, so very large history needs a follow-up compatible paging contract.
- Canvas state has a unique room key; element, operation, and snapshot access are indexed by canvas and revision/time. Operation IDs are unique for duplicate prevention.
- Image uploads are held in memory and limited to 10 MiB. AI requests are synchronous from the HTTP caller's perspective and can consume substantial memory/latency. Large-scale jobs/queues are not introduced.
- WebSocket connection membership uses room-indexed sets. Each drawing event performs one indexed membership query for the sender and current recipients, down from separate sender and fan-out queries. The fan-out query is not repeated per recipient. This still adds one database membership query to each event; no performance gain is claimed or measured here.
- HTTP AI limits and WebSocket message limits use bounded in-memory fixed-window counters. They protect one service process; replicas have independent counters.

#### Batch 02 security implementation

- HTTP and WebSocket services check the same Better Auth session. Logging out ends it for both.
- HTTP room history, clearing, deletion, invites, and membership changes enforce room access and role checks. Rooms hide their existence from nonmembers.
- WebSocket joins verify a room membership. People who are removed while connected are told so at the next event in the room. Membership is rechecked before room events are processed; viewers cannot write drawings. Unauthorized messages are discarded without persistence or broadcast.
- AI routes require authentication, cap and inspect image uploads, enforce per-user request/concurrency limits, use a provider timeout, and return sanitized provider errors. Optional `roomId` requests require membership.
- HTTP adds security headers, production-only HSTS, a 1 MiB JSON limit, and a sign-up/sign-in rate limit. Startup rejects wildcard CORS configuration.

The `room_codes` migration turns `Room.slug` into a plain `name`, gives every existing room a code, and removes `Room.visibility`. Members keep their access; links with a room name stop working.

The `better_auth` migration adds `Session`, `Account` and `Verification`, and moves password hashes from `User` to `Account`. Everyone keeps their password but has to log in once more. It stops without changing anything if two accounts have the same email in different case.

### Running backend packages locally

Use Node.js 26 and the pinned pnpm version from the repository root. The service `.env.example` files show local settings; Docker Compose exposes `postgres:latest` on `localhost:55432` with disposable storage. Prisma schema and migrations live only in `packages/db`.

```bash
pnpm install
pnpm build:server
pnpm build:websocket
```

Before running either service, configure its `.env` with `DATABASE_URL` and `BETTER_AUTH_SECRET`; the HTTP server also needs `AI_PROVIDER` and the settings of that provider. Run `prisma migrate deploy` in `packages/db` when the schema changes. `@repo/db` generates its shared Prisma client as part of its build. Each service starts from its compiled `dist/index.js`.

### Batch 01.1 verification and performance baseline

Local checks completed on Node `v26.5.0`, macOS ARM64, with the disposable PostgreSQL container:

- Fresh database: all three migrations applied successfully; Prisma reports the schema up to date.
- Legacy fixture: additive migration remains up to date and existing fixture data is present (users, room, three Chat rows, owner membership, and canvas). The migration does not update passwords or delete legacy data.
- Backend integration tests: HTTP signup/signin/room/history/clear, WebSocket auth/room isolation/malformed message/concurrent drawing persistence, and repeatable legacy backfill all passed. Backfill imported 6 supported rows, counted 3 unsupported, and failed 0; a second run imported 0 and skipped 6.
- Backend TypeScript project build passed using the installed TypeScript 6 compiler. Server and WebSocket ESLint completed with no errors.
- Prisma 7 emits an explicit install warning that Node 26 is not among its listed supported Node versions (20.19+, 22.12+, 24+). The generated client and integration tests ran successfully under Node 26.5 here; deploy compatibility remains a separate check.
- `pnpm install` succeeds with the lockfile and approved native build scripts. The Turbo package-script build did not complete in this environment because pnpm repeatedly started dependency verification/install subprocesses; direct Prisma generation and the affected TypeScript project build succeeded.

The following measurements are a single local baseline, not a before/after comparison. They include application, Node, and local Docker overhead. Room API reads are capped at 2,000 rows, including the 10,000-row fixture. Percentiles for 15 or 20 samples are coarse; p99 often equals the maximum sample.

| Scenario                                | Samples |      p50 |      p95 |      p99 |     Throughput |
| --------------------------------------- | ------: | -------: | -------: | -------: | -------------: |
| HTTP `/api/ping`                        |     100 |  1.47 ms |  1.74 ms |  2.29 ms |      642 req/s |
| Chat insert                             |      30 |  0.61 ms |  1.51 ms |  3.28 ms | 1,275 writes/s |
| Full canvas persistence transaction     |      30 |  3.66 ms |  4.71 ms | 13.75 ms |      254 ops/s |
| Room read, 100 stored rows              |      15 |  2.85 ms | 11.33 ms | 11.33 ms |      295 req/s |
| Room read, 1,000 stored rows            |      15 |  4.19 ms |  6.40 ms |  6.40 ms |      224 req/s |
| Room read, 10,000 stored rows           |      15 |  5.40 ms |  7.34 ms |  7.34 ms |      178 req/s |
| WS connection setup, 1 client           |       1 |  3.11 ms |  3.11 ms |  3.11 ms |              — |
| WS connection setup, 10 clients         |      10 |  3.58 ms |  4.89 ms |  4.89 ms |              — |
| WS connection setup, 50 clients         |      50 | 16.66 ms | 23.16 ms | 23.62 ms |              — |
| WS broadcast, 1 client                  |      30 |  0.09 ms |  0.22 ms |  0.61 ms |    7,245 msg/s |
| WS broadcast, 10 clients                |      30 |  0.27 ms |  0.31 ms |  0.32 ms |    3,667 msg/s |
| WS broadcast, 50 clients                |      30 |  0.85 ms |  1.04 ms |  1.22 ms |    1,172 msg/s |
| Persisted chat to broadcast, 10 clients |      20 |  4.65 ms | 12.96 ms | 17.76 ms |              — |
| Persisted chat to broadcast, 50 clients |      20 |  4.62 ms |  6.36 ms |  7.66 ms |              — |

`EXPLAIN (ANALYZE, BUFFERS)` for the 10,000-row chat room returned 2,000 rows through `Chat_roomId_id_idx`; measured execution was 0.338 ms with 35 shared-buffer hits and no reads. The Node process peaked at about 254 MiB RSS during the benchmark, versus about 95 MiB at the start. It used about 1.21 CPU-seconds in user space and 0.10 CPU-seconds in system time during the run. These are local observations, not a production capacity claim. No equivalent pre-refactor benchmark was retained, so this does not prove a speedup.

Known bottlenecks and deferred work: legacy chat remains unbounded even though each response is limited to 2,000 rows; the endpoint has no cursor pagination. The backfill is row-transactional and may be slow for very large histories. Canvas operations grow without compaction; snapshots have no writer. Inline base64 image history remains in `Chat`, and there is no object storage integration. No load test with concurrent drawing workload across multiple simultaneously active rooms was run.

Latest frontend dependency upgrades also surfaced existing source/API compatibility errors in the web app (`lucide-react` social icon exports, Motion transition typing, and Tailwind 4 `darkMode` typing). Frontend source and canvas code are outside this batch and were not changed; the backend-focused checks above do not imply the web app type-checks.

---
