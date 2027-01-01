# Pen Party

[![The Pen Party landing page: "Everyone on the same page"](docs/images/landing.jpeg)](https://www.penparty.app)

**[Try it at penparty.app](https://www.penparty.app)** · **[Watch the demo](https://youtu.be/7gk5XheAn1w)**

Pen Party is a shared whiteboard with an AI that works on the drawing itself. Sketch a physics problem and it writes the answer next to it. Describe a diagram and you get real boxes and arrows, which you can move, restyle and connect like the ones you draw yourself. Everyone in the room sees it happen live.

- **Solve:** select a handwritten or typed problem. The answer lands beside it on the canvas and the steps go in the chat. If a value is missing, Pen Party tells you which one.
- **Draw:** ask for a flowchart, mind map, illustration or plot and get editable shapes.
- **Improve:** clean up a rough sketch, or add labels and force arrows to it. Works on up to 300 selected shapes at a time.
- **Work together:** live cursors, previews while someone is still drawing, and a chat for each room.
- **Private rooms:** each room has two codes, one for editing and one for viewing.
- **Your choice of AI:** Google Gemini, OpenRouter or Cloudflare Workers AI. People can also add their own Gemini or OpenRouter key. It stays in their browser and never reaches the server.
- **Import and export:** paste images, text and SVG files. Export everything, or only what you selected, as PNG or SVG.

![A canvas with "3 × 240 + 90" solved in place, and the steps in the chat](docs/images/canvas.png)

```text
/solve                       (with "3 × 240 + 90" selected)
  on the canvas:  = 810
  in the chat:    Multiply first   3 × 240 = 720
                  Then add 90      720 + 90 = 810

/draw a login flow           → connected boxes you can edit
/improve add the forces      → arrows and labels on your sketch
```

**Contents:** [Getting started](#getting-started) · [Using it](#using-it) · [Architecture](#architecture) · [Project layout](#project-layout) · [Checking and formatting](#checking-and-formatting-code) · [Deploying](#deploying) · [Known limits](#known-limits)

---

## Getting started

There are two ways to run Pen Party. Both need [Docker](https://docs.docker.com/get-docker/) and an API key for one AI provider.

- **[With Docker](#run-everything-with-docker):** one command starts everything. Best for trying it out.
- **[From source](#run-it-from-source):** for changing the code.

### Run everything with Docker

**1. Get the code and create the settings files**

```bash
git clone https://github.com/Dev-kaif/Pen-Party.git
cd Pen-Party
cp apps/server/.env.example apps/server/.env
cp apps/websocket/.env.example apps/websocket/.env
```

**2. Add your AI key** to `apps/server/.env`, as in [the table below](#ai-keys).

**3. Start it**

```bash
docker compose up --build
```

The first build takes a few minutes. Then open <http://localhost:3000>, create an account and start a canvas.

This runs the web app, the API, the WebSocket service and PostgreSQL in a container each, and creates the database tables. `docker compose down` stops them and keeps your drawings. `docker compose down -v` also **deletes the database**.

### Run it from source

You need [Node.js](https://nodejs.org) 26 or newer and [pnpm](https://pnpm.io/installation) 12. Docker only runs the database here.

**1. Get the code**

```bash
git clone https://github.com/Dev-kaif/Pen-Party.git
cd Pen-Party
pnpm install
```

**2. Create the settings files**

```bash
cp apps/server/.env.example apps/server/.env
cp apps/websocket/.env.example apps/websocket/.env
cp apps/web/.env.example apps/web/.env
cp packages/db/.env.example packages/db/.env
```

**3. Add your AI key**

Open `apps/server/.env` and fill in the key for one provider, as in [the table below](#ai-keys). **The server does not start without it.**

**4. Start the database and create its tables**

```bash
docker compose up -d --wait postgres
pnpm --filter @repo/db exec prisma migrate deploy
```

> The database keeps its data when the container stops. To use your own PostgreSQL database instead, put its address in `DATABASE_URL` in `apps/server/.env`, `apps/websocket/.env` and `packages/db/.env`.

**5. Build and run**

```bash
pnpm build
pnpm dev
```

Open <http://localhost:3000>, create an account and start a canvas.

`pnpm dev` reloads the web app when you edit it. After changing the server, the WebSocket service or a package, run `pnpm build` and start `pnpm dev` again.

### AI keys

| `AI_PROVIDER`          | Fill in                                         | Get it from                                         |
| ---------------------- | ----------------------------------------------- | --------------------------------------------------- |
| `openrouter` (default) | `OPENROUTER_API_KEY`                            | [openrouter.ai](https://openrouter.ai/keys)         |
| `google`               | `GEMINI_API_KEY`                                | [Google AI Studio](https://aistudio.google.com)     |
| `cloudflare`           | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | [Cloudflare dashboard](https://dash.cloudflare.com) |

`/solve` on a drawing needs a model that can read images.

### Email and Google login

Both are optional. Add them to `apps/server/.env` and restart the API server.

- **Email** confirms new accounts and resets passwords. Create a key on [resend.com](https://resend.com), verify your domain there, then set `RESEND_API_KEY` and `EMAIL_FROM`. Without them no emails are sent, and new accounts work right away.
- **Google login** needs an OAuth client of type "Web application" from the [Google Cloud console](https://console.cloud.google.com/apis/credentials). Add `http://localhost:5001/api/auth/callback/google` as a redirect URI, then set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

> **Accounts that exist before you turn on email** have to confirm their address the next time they log in.

---

## Using it

Press `?` on the canvas for every shortcut, or `/` to give the AI a command.

| Command    | Select something first? | What it does                                                         |
| ---------- | ----------------------- | -------------------------------------------------------------------- |
| `/draw`    | No                      | Turns a description into shapes. You see a preview before keeping it |
| `/improve` | Yes                     | Changes what you ask for and leaves the rest as it was               |
| `/solve`   | Yes, or type a problem  | Puts the answer on the canvas and the steps in the chat              |

**AI results are private until you keep them.** Others see neither the preview nor the question or answer in the chat. Once you choose Keep, all of it appears for everyone. If you remove the result, it stays between you and the AI.

Arrows stay attached to the shapes they connect. You can plot an equation and watch the curve being drawn. Changes made while offline are sent once you reconnect, as long as the page stays open. The [canvas guide](docs/canvas.md) covers the rest.

---

## Architecture

The browser talks to two services. The API server handles accounts, rooms and AI. The WebSocket service handles everything live.

```mermaid
flowchart LR
  subgraph Browser
    Web["Web app<br/>Next.js, React"]
    Engine["Canvas engine<br/>shapes, layout, rendering"]
    Web --- Engine
  end
  subgraph Services
    API["API server<br/>Express"]
    WS["WebSocket service<br/>ws"]
  end
  DB[("PostgreSQL")]
  AI["AI provider<br/>Gemini, OpenRouter<br/>or Cloudflare"]

  Web -->|"accounts, rooms, AI requests"| API
  Web <-->|"drawing, cursors, chat"| WS
  API -->|Prisma| DB
  WS -->|Prisma| DB
  API -->|"app's key"| AI
  Web -.->|"your own key<br/>(Gemini or OpenRouter)"| AI
```

### When someone draws

The service saves a change before anyone else receives it as final. While you are still dragging, others see a preview that is not saved.

```mermaid
sequenceDiagram
  participant A as Your browser
  participant WS as WebSocket service
  participant DB as PostgreSQL
  participant B as Everyone else

  A->>WS: preview while dragging
  WS-->>B: preview (not saved)
  A->>WS: finished change
  WS->>DB: check role, save change
  DB-->>WS: new revision
  WS-->>A: confirmed
  WS-->>B: change
```

### When someone uses the AI

For diagrams the model only decides which boxes exist and how they connect. Pen Party works out where they go, so boxes do not land on top of each other.

```mermaid
sequenceDiagram
  participant W as Your browser
  participant API as API server
  participant AI as AI provider
  participant WS as WebSocket service

  W->>API: request and selected shapes
  API->>API: check role and daily limit
  API->>AI: prompt
  AI-->>API: structured answer
  API->>API: validate, ask once more if unusable
  API-->>W: shapes, plan or solution
  W->>W: lay out and show a preview
  W->>WS: save question and answer, only for you
  W->>WS: Keep: add to canvas, show everyone
```

With your own key, the browser calls the provider directly and skips the API server.

---

## Project layout

A pnpm workspace built with Turborepo, written in TypeScript.

| Folder                   | What is in it                                          |
| ------------------------ | ------------------------------------------------------ |
| `apps/web`               | Next.js 16 web app                                     |
| `apps/server`            | Express 5 API                                          |
| `apps/websocket`         | Live drawing, cursors and chat                         |
| `packages/canvas-engine` | Shapes, hit testing, rendering, diagram layout, export |
| `packages/ai`            | Prompts, providers and checks on what the AI returns   |
| `packages/math-engine`   | Reads and evaluates equations for plots                |
| `packages/auth`          | Better Auth setup, shared by both services             |
| `packages/backend`       | Settings and logging, shared by both services          |
| `packages/common`        | Message and request formats                            |
| `packages/db`            | Prisma schema, migrations and database access          |

API routes, the WebSocket protocol, the database and every setting are in the [backend reference](docs/backend.md).

---

## Checking and formatting code

[Biome](https://biomejs.dev) finds mistakes and [Prettier](https://prettier.io) takes care of the layout. Both cover the whole repository.

```sh
pnpm lint          # report problems
pnpm lint:fix      # fix the ones that are safe to fix
pnpm format        # format every file
pnpm format:check  # only report files that are not formatted
```

---

## Deploying

- Set `NEXT_PUBLIC_BACKEND_URL` and `NEXT_PUBLIC_WS_URL` **before building** the web app.
- Give both services the same `BETTER_AUTH_SECRET`. Make one with `openssl rand -base64 32`; do not use the one from the example file.
- Put the web app and both services under one parent domain and set `COOKIE_DOMAIN` to it, or logins will not work.
- Set `CORS_ORIGINS` to the address of the web app on both servers, and `BETTER_AUTH_URL` to the address of the API server.
- To log in with Google, add `<address of the API server>/api/auth/callback/google` as a redirect URI. For emails, use a sender on your own domain.
- Search results and link previews point to `https://penparty.app`. For your own copy, set `NEXT_PUBLIC_SITE_URL` before building.
- Back up the database, then run `pnpm --filter @repo/db exec prisma migrate deploy` before starting a new version.

For example, with the web app on `penparty.app`, and the API and the WebSocket service together on `api.penparty.app`:

| Setting                   | Value                      |
| ------------------------- | -------------------------- |
| `NEXT_PUBLIC_BACKEND_URL` | `https://api.penparty.app` |
| `NEXT_PUBLIC_WS_URL`      | `wss://api.penparty.app`   |
| `BETTER_AUTH_URL`         | `https://api.penparty.app` |
| `CORS_ORIGINS`            | `https://penparty.app`     |
| `COOKIE_DOMAIN`           | `penparty.app`             |
| `NODE_ENV`                | `production`               |

### On Vercel, Azure and Neon

The web app runs on Vercel, the database on Neon, and one small Azure server runs the API and the WebSocket service together. GitHub Actions checks every push to `main`, and updates that server when something it runs has changed. If a new version does not start, the server goes back to the one before.

**1. Azure.** Open [Azure Cloud Shell](https://shell.azure.com), choose Bash, and run:

```bash
git clone https://github.com/Dev-kaif/Pen-Party.git
cd Pen-Party/deploy/azure
bash create.sh
```

It creates a `Standard_B2ats_v2` server in the first region your account may use, and prints an address and three values for GitHub. Only the ports for the website are open.

**2. Neon.** Create a database in the region closest to that server. Copy its **direct** connection string, the one without `-pooler`.

**3. DNS.** Add an `A` record for `api.penparty.app` with the address from step 1. The server gets its https certificate by itself.

**4. Settings.** Back in Cloud Shell:

```bash
cp settings.example.env settings.env
openssl rand -base64 32   # for BETTER_AUTH_SECRET
code settings.env         # fill in the empty values
bash settings.sh
```

Run `bash settings.sh` again after every change.

**5. GitHub.** In the settings of the repository:

- **Environments:** create `production`, allow only the branch `main`, and add the three `AZURE_…` values as secrets.
- **Packages:** the first run of the workflow "Server" creates the package `pen-party-api`. Make it public, so that the server can download it. It holds only the code, no settings.
- **Actions variables:** add the repository variable `API_DOMAIN` with `api.penparty.app`. This turns deploying on.

Then open **Actions → Server → Run workflow**.

**6. Vercel.** Import the repository, set the root directory to `apps/web`, and add `NEXT_PUBLIC_BACKEND_URL`, `NEXT_PUBLIC_WS_URL` and `ENABLE_EXPERIMENTAL_COREPACK=1`, which makes Vercel use the pnpm version of this project. Then add the domain `penparty.app`.

**Use one server only:** it keeps track of who is in each room in its own memory.

## Known limits

- There is no password reset or email verification yet.
- Run one WebSocket process. Rooms are kept in its memory, so people on different processes would not see each other.
- The AI can misread handwriting or solve a problem wrongly. Check answers that matter.
- Each person gets 30 AI requests a day by default. Change it with `AI_DAILY_LIMIT`.
