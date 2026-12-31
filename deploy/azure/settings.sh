#!/usr/bin/env bash
# Puts settings.env on the server. Run it in Azure Cloud Shell, and again after
# a change. The app restarts with the new settings.
set -euo pipefail
cd "$(dirname "$0")"

for name in DATABASE_URL BETTER_AUTH_SECRET; do
  if ! grep -q "^$name=." settings.env; then
    echo "$name is empty in settings.env" >&2
    exit 1
  fi
done

# Docker takes every line as it is, so these would keep the app from starting.
problem() {
  if cut -d= -f1 <(grep -E "$1" settings.env) | grep .; then
    echo "^ $2" >&2
    exit 1
  fi
}
problem '^[^#=]*[[:space:]]+=|^[^#=]+=[[:space:]]' "Remove the spaces around ="
problem "^[^#=]+=[\"']|^[^#=]+=.*[\"'][[:space:]]*$" "Remove the quotes"
problem '^DATABASE_URL=.*-pooler' "Use the direct address of Neon, without -pooler"
if grep '^EMAIL_FROM=.' settings.env |
  grep -qvE '^EMAIL_FROM=([^<>@]+<[^<>@[:space:]]+@[^<>@[:space:]]+\.[^<>@[:space:]]+>|[^<>@[:space:]]+@[^<>@[:space:]]+\.[^<>@[:space:]]+)$'; then
  echo "EMAIL_FROM has to look like: Pen Party <hello@example.com>" >&2
  exit 1
fi

script=$(mktemp)
trap 'rm -f "$script"' EXIT
cat >"$script" <<REMOTE
set -e
cloud-init status --wait >/dev/null || true
umask 077
mkdir -p /opt/pen-party
echo $(base64 <settings.env | tr -d '\n') | base64 -d >/opt/pen-party/.env
# Azure keeps a copy of every command, and this one holds secrets.
rm -f /var/lib/waagent/run-command/download/*/script.sh
cd /opt/pen-party
if [ -f versions.env ]; then
  docker compose --env-file versions.env up --detach --wait --force-recreate api
fi
echo SETTINGS SAVED
REMOTE

output=$(az vm run-command invoke --resource-group pen-party --name pen-party \
  --command-id RunShellScript --scripts @"$script" \
  --query "value[0].message" --output tsv)
echo "$output"
grep -q "^SETTINGS SAVED" <<<"$output"
