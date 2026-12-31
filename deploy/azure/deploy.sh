#!/usr/bin/env bash
# Runs on the server, sent there by .github/workflows/server.yml with IMAGE and
# DOMAIN set. Goes back to the version before if the new one does not start.
set -euo pipefail
: "${IMAGE:?}" "${DOMAIN:?}"
DIR=${DIR:-/opt/pen-party}

if [ ! -f "$DIR/.env" ]; then
  echo "There are no settings yet. Run settings.sh first."
  exit 1
fi
cd "$DIR"

cat >compose.yml <<'YAML'
name: pen-party

services:
  api:
    image: ${IMAGE}
    init: true
    restart: unless-stopped
    env_file:
      - path: .env
        format: raw
    environment:
      HOST: 0.0.0.0
      PORT: 5001
    logging: &logging
      driver: json-file
      options:
        max-size: 10m
        max-file: "3"
    healthcheck:
      test: [CMD, node, -e, "fetch('http://127.0.0.1:5001/api/ping').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
      interval: 5s
      timeout: 5s
      retries: 12

  # Gets the certificate for https, and renews it.
  caddy:
    image: caddy:2
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    environment:
      DOMAIN: ${DOMAIN}
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - certificates:/data
    logging: *logging

volumes:
  certificates:
YAML

cat >Caddyfile <<'CADDY'
{$DOMAIN} {
	reverse_proxy api:5001
}
CADDY

before=$(sed -n 's/^IMAGE=//p' versions.env 2>/dev/null || true)
use() { printf 'IMAGE=%s\nDOMAIN=%s\n' "$1" "$DOMAIN" >versions.env; }
# Without IMAGE, which would win over the file and make going back impossible.
compose() { env -u IMAGE docker compose --env-file versions.env "$@"; }
back() {
  if [ -n "$before" ]; then
    use "$before"
    if compose up --detach --wait api; then
      echo "Went back to $before"
    else
      echo "THE SITE IS DOWN: $before does not start either"
    fi
  else
    rm -f versions.env
  fi
  echo "DEPLOY FAILED"
  exit 1
}

use "$IMAGE"
compose pull --quiet || back
compose run --rm --no-deps -T api sh -c \
  "cd /app/packages/db && node_modules/.bin/prisma migrate deploy" || back
if ! compose up --detach --wait --remove-orphans; then
  compose logs --no-log-prefix --tail 15 api
  back
fi
# In case the Caddyfile changed.
compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile || true
docker image prune --all --force >/dev/null
echo "DEPLOYED $IMAGE"
