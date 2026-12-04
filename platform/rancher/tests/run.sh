#!/usr/bin/env bash
# Local checks for the #75 Rancher ↔ Dex OIDC GitOps template.
# No cluster access, no secret values, no apply.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
rancher="${root}/platform/rancher"
failed=0
pass() { echo "PASS  $*"; }
fail() { echo "FAIL  $*" >&2; failed=1; }

YAMLLINT_CFG="{extends: default, rules: {line-length: {max: 200}, truthy: disable, document-start: disable}}"

echo "== yamllint (platform/rancher + related Argo / Dex files)"
if ! command -v yamllint >/dev/null 2>&1; then
  fail "yamllint is not installed"
else
  yamllint -d "${YAMLLINT_CFG}" \
    "${rancher}/authconfig.yaml" \
    "${rancher}/rbac.yaml" \
    "${rancher}/certificate.yaml" \
    "${rancher}/external-secret.yaml" \
    "${root}/platform/argocd/apps/rancher.yaml" \
    "${root}/platform/argocd/apps/rancher-secrets.yaml" \
    "${root}/platform/argocd/apps/dex.yaml" \
    "${root}/platform/dex/external-secret.yaml"
  pass "yamllint"
fi

echo "== kubeconform (ignore-missing-schemas for Rancher/ESO/cert-manager CRDs)"
if ! command -v kubeconform >/dev/null 2>&1; then
  fail "kubeconform is not installed"
else
  kubeconform -strict -ignore-missing-schemas -kubernetes-version 1.30.0 -summary \
    "${rancher}/certificate.yaml" \
    "${rancher}/external-secret.yaml" \
    "${rancher}/authconfig.yaml" \
    "${rancher}/rbac.yaml"
  pass "kubeconform"
fi

echo "== structural guards"
python3 - "${root}" << 'PY' || exit 1
import pathlib, re, sys

root = pathlib.Path(sys.argv[1])
failed = 0

def fail(msg):
    global failed
    print("FAIL ", msg, file=sys.stderr)
    failed = 1

def pass_(msg):
    print("PASS ", msg)

auth = (root / "platform/rancher/authconfig.yaml").read_text(encoding="utf-8")
rbac = (root / "platform/rancher/rbac.yaml").read_text(encoding="utf-8")
secrets_app = (root / "platform/argocd/apps/rancher-secrets.yaml").read_text(encoding="utf-8")
dex = (root / "platform/argocd/apps/dex.yaml").read_text(encoding="utf-8")
dex_eso = (root / "platform/dex/external-secret.yaml").read_text(encoding="utf-8")

# --- authconfig: record only, no secret material ---
if "kind: AuthConfig" not in auth or "name: keycloakoidc" not in auth:
    fail("authconfig.yaml must be a keycloakoidc AuthConfig")
else:
    pass_("authconfig is keycloakoidc AuthConfig")

if not re.search(r'^clientId:\s*rancher\s*$', auth, re.M):
    fail("authconfig clientId must be rancher")
else:
    pass_("authconfig clientId=rancher")

if not re.search(r'^issuer:\s*https://dex\.frakma\.io\s*$', auth, re.M):
    fail("authconfig issuer must be https://dex.frakma.io")
else:
    pass_("authconfig issuer")

if not re.search(r'^rancherUrl:\s*https://rancher\.frakma\.io/verify-auth\s*$', auth, re.M):
    fail("authconfig rancherUrl must be https://rancher.frakma.io/verify-auth")
else:
    pass_("authconfig rancherUrl")

if not re.search(r'^groupsClaim:\s*groups\s*$', auth, re.M):
    fail("authconfig groupsClaim must be groups")
else:
    pass_("authconfig groupsClaim")

if not re.search(r'^scope:.*\bgroups\b', auth, re.M):
    fail("authconfig scope must include groups")
else:
    pass_("authconfig scope includes groups")

# clientSecret must be empty / quoted-empty — never a real value in git.
cs = re.findall(r'^clientSecret:\s*(.*)\s*$', auth, re.M)
if not cs or cs[0].strip() not in ('""', "''", '|', '>', ''):
    fail(f"authconfig clientSecret must be empty in git, got {cs!r}")
else:
    pass_("authconfig clientSecret is empty")

secretish = re.findall(r'(?i)(clientSecret|password|token):\s*["\']?(?!""|\'\'|$)[A-Za-z0-9+/=_-]{8,}', auth)
# The empty clientSecret already checked; flag any other inline credentials.
if re.search(r'(?i)clientSecret:\s*["\']?[A-Za-z0-9+/=]{8,}', auth):
    fail("authconfig looks like it contains a real clientSecret")
else:
    pass_("authconfig has no inline clientSecret value")

# --- rbac template uses placeholders, not invented group emails ---
placeholders = (
    "__DEX_GROUP_ADMINS__",
    "__DEX_GROUP_ENGINEERING__",
    "__DEX_GROUP_READONLY__",
)
for tok in placeholders:
    if tok not in rbac:
        fail(f"rbac.yaml missing placeholder {tok}")
    else:
        pass_(f"rbac.yaml has {tok}")

invented = re.findall(
    r'^\s*groupPrincipalName:\s*keycloakoidc_group://(?!__DEX_GROUP_[A-Z]+__)\S+',
    rbac,
    re.M,
)
if invented:
    fail(f"rbac.yaml has non-placeholder group principals: {invented}")
else:
    pass_("rbac.yaml group principals are placeholders only")

if "kind: RoleTemplate" not in rbac or "name: dex-cluster-read-only" not in rbac:
    fail("rbac.yaml must define RoleTemplate dex-cluster-read-only")
else:
    pass_("rbac.yaml defines dex-cluster-read-only RoleTemplate")

for name in (
    "dex-platform-admins-global-admin",
    "dex-platform-admins-cluster-owner",
    "dex-platform-engineering-user",
    "dex-platform-engineering-cluster-member",
    "dex-platform-readonly-user",
    "dex-platform-readonly-cluster-read-only",
):
    if f"name: {name}" not in rbac:
        fail(f"rbac.yaml missing binding {name}")
    else:
        pass_(f"rbac.yaml has {name}")

if "roleTemplateName: dex-cluster-read-only" not in rbac:
    fail("readonly group must bind dex-cluster-read-only")
else:
    pass_("readonly group binds dex-cluster-read-only")

# --- rancher-secrets must not auto-sync authconfig or rbac ---
include = re.search(r'include:\s*([^\n]+)', secrets_app)
inc = include.group(1) if include else ""
for forbidden in ("authconfig.yaml", "rbac.yaml", "groups.env", "tests/"):
    if forbidden in inc or (forbidden in secrets_app and "include:" in secrets_app and forbidden in inc):
        fail(f"rancher-secrets include must not list {forbidden} (got {inc})")
    else:
        pass_(f"rancher-secrets does not include {forbidden}")
if "certificate.yaml" not in inc or "external-secret.yaml" not in inc:
    fail(f"rancher-secrets include should keep certificate.yaml and external-secret.yaml, got {inc}")
else:
    pass_("rancher-secrets include is the pre-req secrets only")

# --- Dex static client + ExternalSecret reference (no values) ---
if not re.search(r'(?m)^\s+- id: rancher\s*$', dex):
    fail("dex.yaml is missing the rancher static client")
else:
    pass_("dex.yaml has rancher static client")

# Tight window around the rancher client block (until the next `- id:` or end of list).
m = re.search(r'(?ms)^\s+- id: rancher\n(.*?)(?=^\s+- id: |\Z)', dex)
block = m.group(0) if m else ""
if "https://rancher.frakma.io/verify-auth" not in block:
    fail("dex rancher client missing redirect https://rancher.frakma.io/verify-auth")
else:
    pass_("dex rancher redirectURI")
if "secretEnv: RANCHER_CLIENT_SECRET" not in block:
    fail("dex rancher client must use secretEnv: RANCHER_CLIENT_SECRET")
else:
    pass_("dex rancher secretEnv")
if re.search(r'(?i)secret:\s*["\']?[A-Za-z0-9+/=]{8,}', block):
    fail("dex rancher client must not hardcode a secret")
else:
    pass_("dex rancher client has no inline secret")

if "secretKey: RANCHER_CLIENT_SECRET" not in dex_eso:
    fail("platform/dex/external-secret.yaml missing RANCHER_CLIENT_SECRET")
else:
    pass_("dex ExternalSecret maps RANCHER_CLIENT_SECRET")
if "key: DEX-RANCHER-CLIENT-SECRET" not in dex_eso:
    fail("RANCHER_CLIENT_SECRET must reference AKV key DEX-RANCHER-CLIENT-SECRET")
else:
    pass_("AKV key is DEX-RANCHER-CLIENT-SECRET")
# No inline secret values in the ESO manifest (remoteRef keys are names, not values).
if re.search(r'(?i)^\s+(value|stringData):\s+\S+', dex_eso):
    fail("dex ExternalSecret must not embed secret values")
else:
    pass_("dex ExternalSecret has no embedded values")

sys.exit(failed)
PY

echo "== render-rbac.sh (positive + negative cases)"
tmp="$(mktemp -d)"
trap 'rm -rf "${tmp}"' EXIT

# Negative: missing env file
if "${rancher}/render-rbac.sh" "${tmp}/missing.env" >"${tmp}/out.yaml" 2>"${tmp}/err.txt"; then
  fail "render-rbac should fail when the env file is missing"
else
  pass "render-rbac fails without groups.env"
fi

# Negative: empty values
cp "${rancher}/groups.env.example" "${tmp}/empty.env"
if "${rancher}/render-rbac.sh" "${tmp}/empty.env" >"${tmp}/out.yaml" 2>"${tmp}/err.txt"; then
  fail "render-rbac should fail when DEX_GROUP_* values are empty"
else
  pass "render-rbac fails on empty values"
fi

# Negative: leftover placeholder as a value
cat > "${tmp}/placeholder.env" << 'ENV'
DEX_GROUP_ADMINS=__DEX_GROUP_ADMINS__
DEX_GROUP_ENGINEERING=eng@example.test
DEX_GROUP_READONLY=ro@example.test
ENV
if "${rancher}/render-rbac.sh" "${tmp}/placeholder.env" >"${tmp}/out.yaml" 2>"${tmp}/err.txt"; then
  fail "render-rbac should reject placeholder values"
else
  pass "render-rbac rejects placeholder values"
fi

# Negative: principal prefix included in the value
cat > "${tmp}/prefix.env" << 'ENV'
DEX_GROUP_ADMINS=keycloakoidc_group://admins@example.test
DEX_GROUP_ENGINEERING=eng@example.test
DEX_GROUP_READONLY=ro@example.test
ENV
if "${rancher}/render-rbac.sh" "${tmp}/prefix.env" >"${tmp}/out.yaml" 2>"${tmp}/err.txt"; then
  fail "render-rbac should reject a value that already has a principal prefix"
else
  pass "render-rbac rejects principal-prefixed values"
fi

# Positive: confirmed-looking (synthetic) groups render cleanly
cat > "${tmp}/ok.env" << 'ENV'
DEX_GROUP_ADMINS=admins@example.test
DEX_GROUP_ENGINEERING=eng@example.test
DEX_GROUP_READONLY=ro@example.test
ENV
if ! "${rancher}/render-rbac.sh" "${tmp}/ok.env" >"${tmp}/ok.yaml"; then
  fail "render-rbac should succeed with filled synthetic groups"
else
  if grep -q '__DEX_GROUP_' "${tmp}/ok.yaml"; then
    fail "rendered manifest still contains placeholders"
  elif ! grep -q 'keycloakoidc_group://admins@example.test' "${tmp}/ok.yaml"; then
    fail "rendered manifest missing substituted admin principal"
  elif ! grep -q 'keycloakoidc_group://eng@example.test' "${tmp}/ok.yaml"; then
    fail "rendered manifest missing substituted engineering principal"
  elif ! grep -q 'keycloakoidc_group://ro@example.test' "${tmp}/ok.yaml"; then
    fail "rendered manifest missing substituted readonly principal"
  elif ! grep -q 'name: dex-cluster-read-only' "${tmp}/ok.yaml"; then
    fail "rendered manifest missing RoleTemplate"
  else
    pass "render-rbac substitutes all three groups and keeps the RoleTemplate"
  fi
  if command -v kubeconform >/dev/null 2>&1; then
    kubeconform -strict -ignore-missing-schemas -kubernetes-version 1.30.0 -summary "${tmp}/ok.yaml"
    pass "kubeconform on rendered rbac"
  fi
fi

if [[ "${failed}" -ne 0 ]]; then
  echo "FAILED: one or more rancher OIDC template checks failed" >&2
  exit 1
fi
echo "OK: all rancher OIDC template checks passed"
