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
attempts="${VERIFY_ATTEMPTS:-30}"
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

# rollout status can return before kube-proxy programs the play-frakma-web
# ClusterIP. The proxy then answers GET / with connection refused / HTTP 502
# for a few seconds. Retry only that window. HTTP 200 with the wrong page
# is the old build and fails on the first response.
http_get() {
  local path="$1" outfile="$2" code
  code="$(curl -s -o "$outfile" -w '%{http_code}' --max-time 20 -H "Host: ${host_header}" "${base}${path}" || true)"
  if [ -z "$code" ]; then
    code="000"
  fi
  printf '%s' "$code"
}

transient() {
  case "$1" in
    000|502|503|504) return 0 ;;
    *) return 1 ;;
  esac
}

html_file="$(mktemp)"
page_code=""
i=0
while [ "$i" -lt "$attempts" ]; do
  i=$((i + 1))
  page_code="$(http_get "/" "$html_file")"
  if [ "$page_code" = "200" ] && grep -F -q "$marker" "$html_file"; then
    break
  fi
  if [ "$page_code" = "200" ] || ! transient "$page_code"; then
    break
  fi
  if [ "$i" -lt "$attempts" ]; then
    sleep 1
  fi
done
if ! grep -F -q "$marker" "$html_file"; then
  if [ "$page_code" = "200" ]; then
    title="$(grep -o '<title>[^<]*</title>' "$html_file" | head -n 1 || true)"
    h1="$(grep -o '<h1>[^<]*</h1>' "$html_file" | head -n 1 || true)"
    echo "live page is not the play-web build" >&2
    echo "title=${title:-<none>}" >&2
    echo "h1=${h1:-<none>}" >&2
  else
    echo "GET / returned ${page_code}" >&2
    echo "body:" >&2
    head -c 200 "$html_file" >&2 || true
    echo >&2
  fi
  rm -f "$html_file"
  fail "marker not found: ${marker}"
fi
rm -f "$html_file"

health_file="$(mktemp)"
health_code=""
i=0
while [ "$i" -lt "$attempts" ]; do
  i=$((i + 1))
  health_code="$(http_get "/healthz" "$health_file")"
  if [ "$health_code" = "200" ] && grep -F -q 'ok' "$health_file"; then
    break
  fi
  if [ "$health_code" = "200" ] || ! transient "$health_code"; then
    break
  fi
  if [ "$i" -lt "$attempts" ]; then
    sleep 1
  fi
done
if ! grep -F -q 'ok' "$health_file"; then
  echo "healthz returned ${health_code}" >&2
  echo "body:" >&2
  head -c 200 "$health_file" >&2 || true
  echo >&2
  rm -f "$health_file"
  fail "healthz check failed"
fi
rm -f "$health_file"

for path in /status/qdrant /status/reflexion-engine /status/phoenix; do
  body_file="$(mktemp)"
  code=""
  i=0
  while [ "$i" -lt "$attempts" ]; do
    i=$((i + 1))
    code="$(http_get "$path" "$body_file")"
    if [ "$code" = "200" ]; then
      break
    fi
    if ! transient "$code"; then
      break
    fi
    if [ "$i" -lt "$attempts" ]; then
      sleep 1
    fi
  done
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
