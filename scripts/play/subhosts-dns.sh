#!/usr/bin/env bash
# Refs #135: proxied A records for the single-level play hosts -> warble-demo LB.
# Single-level names are covered by Cloudflare free Universal SSL (*.frakma.io).
# Nested names like reflexion.play.frakma.io are intentionally not used.
#
# Usage: scripts/play/subhosts-dns.sh [plan|apply]   (default plan)
# plan prints the intended records and exits 0 without reading secrets or
# calling Cloudflare. apply is a live DNS change and needs explicit approval;
# it reads zone id + token from Secret Manager at runtime and never prints them.
set -euo pipefail
MODE="${1:-plan}"
PROJECT="${PROJECT:-green-device-505513-k4}"
ZONE_SECRET="${ZONE_SECRET:-cloudflare-zone-id-frakma}"
TOKEN_SECRET="${TOKEN_SECRET:-cloudflare-api-token}"
# Origin address behind Cloudflare orange-cloud for play.frakma.io
# (Ingress warbleoss/warble-demo, static IP warble-demo-ip).
IP="${IP:-8.233.78.16}"
HOSTS=(reflexion-play.frakma.io phoenix-play.frakma.io)

echo "mode=$MODE project=$PROJECT origin_ip=$IP proxied=true"
for h in "${HOSTS[@]}"; do
  echo "record: A $h $IP (proxied=true, ttl=auto; matches play.frakma.io)"
done

if [ "$MODE" != apply ]; then
  echo "plan only; nothing changed"
  exit 0
fi

echo "apply is a live Cloudflare DNS change; confirm approval before running" >&2
ZONE=$(gcloud secrets versions access latest --secret "$ZONE_SECRET" --project "$PROJECT")
TOKEN=$(gcloud secrets versions access latest --secret "$TOKEN_SECRET" --project "$PROJECT")
api() {
  local out
  out=$(curl -fsS -H "Authorization: Bearer ${TOKEN}" -H "Content-Type: application/json" "$@" 2>/dev/null) \
    || { echo "cloudflare api request failed" >&2; return 1; }
  printf '%s' "$out"
}
base="https://api.cloudflare.com/client/v4/zones/$ZONE/dns_records"
for h in "${HOSTS[@]}"; do
  id=$(api "$base?type=A&name=$h" | python3 -c 'import json,sys;r=json.load(sys.stdin)["result"];print(r[0]["id"] if r else "")')
  body=$(printf '{"type":"A","name":"%s","content":"%s","ttl":1,"proxied":true}' "$h" "$IP")
  if [ -n "$id" ]; then
    api -X PUT "$base/$id" -d "$body" >/dev/null
    echo "updated A $h"
  else
    api -X POST "$base" -d "$body" >/dev/null
    echo "created A $h"
  fi
done
