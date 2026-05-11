#!/usr/bin/env bash
# run-scenarios.sh — Fire all 6 demo-rl incident scenarios against the Reflexion Engine
# and print a summary table.
#
# Usage:
#   ./run-scenarios.sh                              # uses default endpoint
#   ENGINE_URL=http://localhost:8091 ./run-scenarios.sh
#   ./run-scenarios.sh --port-forward               # auto port-forward before running

set -euo pipefail

ENGINE_URL="${ENGINE_URL:-http://reflexion-engine-ollama.warble-system.svc.cluster.local:8080}"
TENANT="00000000-0000-0000-0000-000000000001"
TIMEOUT=400
PF_PID=""

# ── helpers ───────────────────────────────────────────────────────────────────

log()  { echo "[$(date +%H:%M:%S)] $*"; }
pass() { echo "  ✓ $*"; }
fail() { echo "  ✗ $*" >&2; }

cleanup() {
  [[ -n "$PF_PID" ]] && kill "$PF_PID" 2>/dev/null && log "Port-forward stopped"
}
trap cleanup EXIT

# ── optional port-forward ─────────────────────────────────────────────────────

if [[ "${1:-}" == "--port-forward" ]]; then
  LOCAL_PORT=18080
  ENGINE_URL="http://localhost:$LOCAL_PORT"
  log "Starting port-forward on :$LOCAL_PORT ..."
  kubectl port-forward -n warble-system svc/reflexion-engine-ollama "$LOCAL_PORT:8080" &
  PF_PID=$!
  sleep 3
fi

# ── health check ──────────────────────────────────────────────────────────────

log "Health check: $ENGINE_URL/health"
HEALTH=$(curl -sf "$ENGINE_URL/health" --max-time 10) || { fail "Engine unreachable. Pass --port-forward or set ENGINE_URL."; exit 1; }
log "Engine status: $HEALTH"

# ── scenario runner ───────────────────────────────────────────────────────────

PASS=0
FAIL=0
declare -a RESULTS

run_scenario() {
  local num="$1" name="$2" payload="$3"
  log "Scenario $num: $name"
  local resp
  resp=$(curl -sf -X POST "$ENGINE_URL/v1/incidents" \
    -H "Content-Type: application/json" \
    -d "$payload" \
    --max-time "$TIMEOUT" 2>&1) || { fail "$name — curl failed"; FAIL=$((FAIL+1)); RESULTS+=("$num | $name | CURL_ERROR | - | - | -"); return; }

  local status confidence approved action iters
  status=$(echo "$resp"    | jq -r '.Status // "unknown"')
  confidence=$(echo "$resp" | jq -r '.confidence_score // 0')
  approved=$(echo "$resp"  | jq -r '.CriticApproved // false')
  action=$(echo "$resp"    | jq -r '.ProposedAction.type // "none"')
  iters=$(echo "$resp"     | jq -r '.IterationCount // 0')

  if [[ "$status" == "approved" || "$status" == "completed" ]]; then
    pass "$name → $action (confidence=$confidence, iters=$iters)"
    PASS=$((PASS+1))
  else
    fail "$name → status=$status (confidence=$confidence)"
    FAIL=$((FAIL+1))
  fi
  RESULTS+=("$num | $name | $status | $confidence | $approved | $iters")
}

# ── scenarios ─────────────────────────────────────────────────────────────────

run_scenario 1 "KubePodCrashLooping" "$(jq -cn \
  --arg t "$TENANT" '{
    id: "rl-001-crashloop", tenant_id: $t,
    severity: "warning", namespace: "demo-rl",
    alert_name: "KubePodCrashLooping",
    labels: {pod: "crashloop-flapper-7d75d54c8b-md6qc", container: "main", namespace: "demo-rl"},
    annotations: {summary: "Pod has restarted 7 times in the last 10 minutes"}
  }')"

run_scenario 2 "KubeContainerOOMKilled" "$(jq -cn \
  --arg t "$TENANT" '{
    id: "rl-002-oom", tenant_id: $t,
    severity: "warning", namespace: "demo-rl",
    alert_name: "KubeContainerOOMKilled",
    labels: {pod: "oom-eater-6c8f4d9b7-xk2pz", container: "oom-eater", namespace: "demo-rl"},
    annotations: {summary: "Container oom-eater was OOMKilled; limit 64MiB exceeded by 80MiB allocation"}
  }')"

run_scenario 3 "KubePodImagePullBackOff" "$(jq -cn \
  --arg t "$TENANT" '{
    id: "rl-003-imagepull", tenant_id: $t,
    severity: "warning", namespace: "demo-rl",
    alert_name: "KubePodImagePullBackOff",
    labels: {pod: "bad-image-5b9f4c8d6-vr7jx", container: "bad-image", namespace: "demo-rl"},
    annotations: {summary: "Pod bad-image cannot pull image: warbleoss.azurecr.io/nonexistent:v9.9.9 not found"}
  }')"

run_scenario 4 "KubeDeploymentReplicasMismatch" "$(jq -cn \
  --arg t "$TENANT" '{
    id: "rl-004-readiness", tenant_id: $t,
    severity: "warning", namespace: "demo-rl",
    alert_name: "KubeDeploymentReplicasMismatch",
    labels: {deployment: "never-ready", namespace: "demo-rl"},
    annotations: {summary: "Deployment never-ready has 0/3 ready replicas; readiness probe failing on /healthz path (404)"}
  }')"

run_scenario 5 "CPUThrottlingHigh" "$(jq -cn \
  --arg t "$TENANT" '{
    id: "rl-005-cpu", tenant_id: $t,
    severity: "warning", namespace: "demo-rl",
    alert_name: "CPUThrottlingHigh",
    labels: {pod: "cpu-saturator-8c7b6f5d4-nq9yw", container: "cpu-saturator", namespace: "demo-rl", service: "cpu-saturator"},
    annotations: {summary: "cpu-saturator is CPU-throttled >50%; container hitting 100m CPU limit with two busy-loop processes"}
  }')"

run_scenario 6 "HighHTTPErrorRate" "$(jq -cn \
  --arg t "$TENANT" '{
    id: "rl-006-http5xx", tenant_id: $t,
    severity: "warning", namespace: "demo-rl",
    alert_name: "HighHTTPErrorRate",
    labels: {pod: "flaky-api-9d8c7b6f5-tz4mw", container: "nginx", namespace: "demo-rl", service: "flaky-api"},
    annotations: {summary: "flaky-api is returning ~70% HTTP 500 responses; synthetic RL training workload"}
  }')"

# ── summary ───────────────────────────────────────────────────────────────────

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
printf "%-4s %-35s %-12s %-12s %-10s %s\n" "#" "Alert" "Status" "Confidence" "Approved" "Iters"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
for r in "${RESULTS[@]}"; do
  IFS='|' read -r num name status conf approved iters <<< "$r"
  printf "%-4s %-35s %-12s %-12s %-10s %s\n" \
    "$(echo "$num"|xargs)" "$(echo "$name"|xargs)" "$(echo "$status"|xargs)" \
    "$(echo "$conf"|xargs)" "$(echo "$approved"|xargs)" "$(echo "$iters"|xargs)"
done
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Passed: $PASS / $((PASS+FAIL))"
echo ""

[[ $FAIL -eq 0 ]] && log "All scenarios passed." || { log "$FAIL scenario(s) failed."; exit 1; }
