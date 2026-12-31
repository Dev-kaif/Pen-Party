#!/usr/bin/env bash
# Creates the server on Azure, and lets GitHub deploy to it without a password.
# Run it once in Azure Cloud Shell:  bash create.sh [region]
set -euo pipefail

REPO=Dev-kaif/Pen-Party
GROUP=pen-party
VM=pen-party
IDENTITY=pen-party-github
SIZE=Standard_B2ats_v2 # 2 vCPU and 1 GB, one of the free sizes for students

step() { echo "[$(date +%H:%M:%S)] $*"; }
trap 'echo "STOPPED at line $LINENO. The error is above." >&2' ERR

step "1/6 Turning on the Azure services. The first time takes a few minutes."
for provider in Compute Network ManagedIdentity; do
  step "    $provider"
  az provider register --namespace "Microsoft.$provider" --wait
done

step "2/6 Finding a region. Each one can take a minute."
# Student accounts may only use some regions, and not the same ones for everyone.
regions=${1:-$(az policy assignment list \
  --query "[].parameters.listOfAllowedLocations.value[]" --output tsv)}
regions=${regions:-centralindia southindia southeastasia uaenorth}
region=
for candidate in $regions; do
  step "    $candidate"
  # Some zones of a region being full does not matter, only the whole region.
  found=$(az vm list-skus --location "$candidate" --size "$SIZE" \
    --query "[?name=='$SIZE' && length(restrictions[?type=='Location'])==\`0\`].name" --output tsv)
  if [ -n "$found" ]; then
    region=$candidate
    break
  fi
done
if [ -z "$region" ]; then
  echo "No region has $SIZE for you. Tried: $regions" >&2
  exit 1
fi
step "    Using $region."

step "3/6 Creating the group"
az group create --name "$GROUP" --location "$region" --output none

start=$(mktemp)
cat >"$start" <<'CLOUD'
#!/bin/bash
set -e
# Room for short peaks, as the server has little memory.
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >>/etc/fstab
curl -fsSL https://get.docker.com | sh
mkdir -p -m 700 /opt/pen-party
CLOUD

step "4/6 Creating the server. This takes a few minutes."
# No way in from outside but the website: commands go through Azure instead.
az vm create --resource-group "$GROUP" --name "$VM" --location "$region" \
  --size "$SIZE" --image Ubuntu2404 --custom-data "$start" \
  --admin-username penparty --generate-ssh-keys \
  --storage-sku Premium_LRS --os-disk-size-gb 64 \
  --public-ip-sku Standard --nsg-rule NONE --output none
step "5/6 Opening the website ports"
az vm open-port --resource-group "$GROUP" --name "$VM" --port 80,443 --output none

step "6/6 Letting GitHub deploy to it"
# GitHub gets in as this identity, and it can only manage this one server.
# GitHub names a repository with the numbers of its owner and itself, so that
# nobody can take over the name later.
subject=$(curl -fsSL "https://api.github.com/repos/$REPO" | python3 -c '
import json, sys
repo = json.load(sys.stdin)
owner = repo["owner"]
print("repo:%s@%s/%s@%s:environment:production"
      % (owner["login"], owner["id"], repo["name"], repo["id"]))')
az identity create --resource-group "$GROUP" --name "$IDENTITY" --output none
az identity federated-credential create --resource-group "$GROUP" \
  --identity-name "$IDENTITY" --name github \
  --issuer https://token.actions.githubusercontent.com \
  --subject "$subject" \
  --audiences api://AzureADTokenExchange --output none
principal=$(az identity show --resource-group "$GROUP" --name "$IDENTITY" \
  --query principalId --output tsv)
az role assignment create --assignee-object-id "$principal" \
  --assignee-principal-type ServicePrincipal \
  --role "Virtual Machine Contributor" \
  --scope "$(az vm show --resource-group "$GROUP" --name "$VM" --query id --output tsv)" \
  --output none

cat <<DONE

Done. The server is in $region.

DNS: add an A record for api.penparty.app with this address:
  $(az vm show --show-details --resource-group "$GROUP" --name "$VM" --query publicIps --output tsv)

GitHub: add these as secrets of the environment "production":
  AZURE_CLIENT_ID        $(az identity show --resource-group "$GROUP" --name "$IDENTITY" --query clientId --output tsv)
  AZURE_TENANT_ID        $(az account show --query tenantId --output tsv)
  AZURE_SUBSCRIPTION_ID  $(az account show --query id --output tsv)
DONE
