#!/usr/bin/env bash
# Verify play.frakma.io through the in-cluster origin.
#
# Ingress warbleoss/warble-demo (class gce) sends that host to Service
# play-frakma-proxy port 80, which targets the proxy container port 8080.
# warble-byok has no ingress-nginx controller Service. Port-forwarding
# svc/ingress-nginx-controller exits immediately, so a curl to the local
# port is connection refused and is not an application 403.
#
# Cloudflare still answers GitHub-hosted runner IPs with 403. That response
# is not this check.
set -euo pipefail

ns="${VERIFY_NAMESPACE:-warbleoss}"
svc="${VERIFY_SERVICE:-play-frakma-proxy}"
port="${VERIFY_PORT:-80}"
local_port="${VERIFY_LOCAL_PORT:-18080}"
host_header="${VERIFY_HOST:-play.frakma.io}"
marker="${VERIFY_MARKER:-play.frakma.io: FRAKMA demo stack}"
base="${VERIFY_URL:-}"
log=""
pf=""

cleanup() {
  if [ -n "${pf}" ]; then
    kill "$pf" 2>/dev/null || true
    wait "$pf" 2>/dev/null || true
  fi
}
trap cleanup EXIT

fail() {
  echo "$1" >&2
  if [ -n "${log}" ] && [ -f "${log}" ]; then
    echo "--- port-forward log ---" >&2
    cat "${log}" >&2
  fi
  if [ -z "${VERIFY_URL:-}" ]; then
    echo "--- service ${ns}/${svc} ---" >&2
    kubectl get svc "$svc" -n "$ns" -o wide >&2 || true
    echo "--- endpoints ${ns}/${svc} ---" >&2
    kubectl get endpoints "$svc" -n "$ns" -o wide >&2 || true
    image="$(kubectl get deploy play-frakma-web -n play-frakma -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null || true)"
    echo "play-frakma-web image=${image:-unknown}" >&2
  fi
  exit 1
}

if [ -z "$base" ]; then
  log="$(mktemp)"
  ready_ips="$(kubectl get endpoints "$svc" -n "$ns" -o jsonpath='{.subsets[*].addresses[*].ip}' 2>/dev/null || true)"
  if [ -z "$ready_ips" ]; then
    fail "Service ${ns}/${svc} has no ready endpoints"
  fi
  kubectl port-forward -n "$ns" "svc/${svc}" "${local_port}:${port}" >"$log" 2>&1 &
  pf=$!
  ready=0
  i=0
  while [ "$i" -lt 30 ]; do
    i=$((i + 1))
    if ! kill -0 "$pf" 2>/dev/null; then
      fail "port-forward to ${ns}/svc/${svc} port ${port} exited before it accepted connections"
    fi
    if curl -s -o /dev/null --max-time 1 -H "Host: ${host_header}" "http://127.0.0.1:${local_port}/"; then
      ready=1
      break
    fi
    sleep 1
  done
  if [ "$ready" != 1 ]; then
    fail "port-forward to ${ns}/svc/${svc} port ${port} did not accept connections within 30s"
  fi
  base="http://127.0.0.1:${local_port}"
fi
base="${base%/}"

html="$(curl -fsS --max-time 20 -H "Host: ${host_header}" "${base}/" || true)"
if ! printf '%s' "$html" | grep -F -q "$marker"; then
  title="$(printf '%s\n' "$html" | grep -o '<title>[^<]*</title>' | head -n 1 || true)"
  h1="$(printf '%s\n' "$html" | grep -o '<h1>[^<]*</h1>' | head -n 1 || true)"
  echo "live page is not the play-web build" >&2
  echo "title=${title:-<none>}" >&2
  echo "h1=${h1:-<none>}" >&2
  fail "marker not found: ${marker}"
fi

health="$(curl -fsS --max-time 20 -H "Host: ${host_header}" "${base}/healthz" || true)"
if ! printf '%s' "$health" | grep -F -q 'ok'; then
  echo "healthz body did not contain ok" >&2
  printf '%s\n' "$health" | head -c 200 >&2 || true
  echo >&2
  fail "healthz check failed"
fi

for path in /status/qdrant /status/reflexion-engine /status/phoenix; do
  body_file="$(mktemp)"
  code="$(curl -s -o "$body_file" -w '%{http_code}' --max-time 20 -H "Host: ${host_header}" "${base}${path}" || true)"
  if [ "$code" != "200" ]; then
    echo "${path} returned ${code}" >&2
    echo "body:" >&2
    head -c 200 "$body_file" >&2 || true
    echo >&2
    rm -f "$body_file"
    fail "status check failed"
  fi
  rm -f "$body_file"
done

echo "in-cluster verify ok: ${ns}/svc/${svc}:${port} host ${host_header}"
