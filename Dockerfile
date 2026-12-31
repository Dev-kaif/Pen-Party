# One file for the whole repository. Each service is a target of its own:
# web, server and websocket, migrate, which only sets up the database, and
# together, which is server and websocket in one.

FROM node:26-slim AS base
WORKDIR /app
# Prisma needs openssl to change the database.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.18.0
# Downloads packages again only when the lockfile changes.
COPY pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile
# Generating the client needs an address, but does not connect to it.
RUN DATABASE_URL=postgresql://build@localhost/build \
  pnpm --filter "server..." --filter "websocket..." build

# Without the web app, and without what is only needed to build.
FROM build AS service-files
RUN rm -rf apps/web node_modules apps/*/node_modules packages/*/node_modules \
  && pnpm install --offline --frozen-lockfile --prod \
    --filter "server..." --filter "websocket..."

FROM build AS web-files
# These end up in the pages, so changing them needs a new build.
ARG NEXT_PUBLIC_BACKEND_URL=http://localhost:5001
ARG NEXT_PUBLIC_WS_URL=ws://localhost:8000
ARG NEXT_PUBLIC_SITE_URL=
ENV NEXT_PUBLIC_BACKEND_URL=$NEXT_PUBLIC_BACKEND_URL \
  NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL \
  NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN NEXT_OUTPUT=standalone pnpm --filter web build

FROM base AS services
COPY --from=service-files /app .
USER node

FROM services AS migrate
WORKDIR /app/packages/db
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM services AS server
WORKDIR /app/apps/server
EXPOSE 5001
CMD ["node", "dist/index.js"]

FROM services AS websocket
WORKDIR /app/apps/websocket
EXPOSE 8000
CMD ["node", "dist/index.js"]

FROM base AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=web-files --chown=node:node /app/apps/web/.next/standalone .
COPY --from=web-files --chown=node:node /app/apps/web/.next/static apps/web/.next/static
COPY --from=web-files --chown=node:node /app/apps/web/public apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

# The API and the WebSocket service on one port. This is what runs on Azure.
FROM services AS together
WORKDIR /app/apps/server
CMD ["node", "dist/together.js"]
