#!/usr/bin/env python3
"""Render-time checks for the warble-image-verify policy chart.

These tests do not contact a cluster, a registry, or KMS. They assert the
chart stays in Audit by default, is parameterised for keyless and KMS, is
scoped to first-party images, and excludes system namespaces.
"""
from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

CHART = Path(__file__).resolve().parents[1] / "policies"
KMS_URI = "gcpkms://projects/example/locations/us-central1/keyRings/ring/cryptoKeys/key"


def helm_template(*extra: str) -> str:
    cmd = ["helm", "template", "warble-image-verify", str(CHART), *extra]
    result = subprocess.run(cmd, check=True, capture_output=True, text=True)
    return result.stdout


def load_policy(rendered: str) -> dict:
    docs = [doc for doc in yaml.safe_load_all(rendered) if doc]
    assert len(docs) == 1, f"expected one document, got {len(docs)}"
    policy = docs[0]
    assert policy["kind"] == "ImageValidatingPolicy"
    assert policy["metadata"]["name"] == "verify-first-party-images"
    return policy


def test_default_is_audit_keyless() -> None:
    policy = load_policy(helm_template())
    spec = policy["spec"]
    assert spec["validationActions"] == ["Audit"]
    assert spec["failurePolicy"] == "Ignore"
    assert spec["validationConfigurations"]["mutateDigest"] is False
    attestor = spec["attestors"][0]["cosign"]
    assert "keyless" in attestor
    assert "key" not in attestor
    ident = attestor["keyless"]["identities"][0]
    assert ident["issuer"] == "https://token.actions.githubusercontent.com"
    assert "warbletech" in ident["subjectRegExp"]
    assert "warble-platform" in ident["subjectRegExp"]
    # ctlog is a sibling of keyless under cosign (Kyverno 1.20 schema).
    assert "ctlog" not in attestor["keyless"]
    assert attestor["ctlog"]["url"] == "https://rekor.sigstore.dev"
    globs = [item["glob"] for item in spec["matchImageReferences"]]
    assert "ghcr.io/warble-platform/*" in globs
    assert "ghcr.io/warbletech/*" in globs
    assert "us-central1-docker.pkg.dev/green-device-505513-k4/warble/*" in globs
    exprs = spec["matchConstraints"]["namespaceSelector"]["matchExpressions"]
    excluded = next(item for item in exprs if item["key"] == "kubernetes.io/metadata.name")
    assert excluded["operator"] == "NotIn"
    for ns in ("kube-system", "kyverno", "argocd", "cattle-system", "cert-manager"):
        assert ns in excluded["values"]
    exempt = next(item for item in exprs if item["key"] == "warble.io/admission-exempt")
    assert exempt["operator"] == "NotIn"
    assert exempt["values"] == ["true"]
    conditions = {item["name"] for item in spec["matchConditions"]}
    assert conditions == {"not-breakglass-pod"}
    messages = [item["message"] for item in spec["validations"]]
    assert any("signed" in message.lower() for message in messages)
    assert any("provenance" in message.lower() for message in messages)
    assert any("build type" in message.lower() for message in messages)
    assert "credentials" not in spec


def test_kms_mode_swaps_attestor() -> None:
    policy = load_policy(
        helm_template(
            "--set",
            "signing.method=kms",
            "--set",
            f"signing.kms.uri={KMS_URI}",
        )
    )
    attestor = policy["spec"]["attestors"][0]["cosign"]
    assert attestor["key"]["kms"] == KMS_URI
    assert "keyless" not in attestor
    assert attestor["ctlog"]["insecureIgnoreTlog"] is True
    messages = [item["message"] for item in policy["spec"]["validations"]]
    assert any("provenance" in message.lower() for message in messages)
    # GitHub Actions buildType is keyless-only.
    assert not any("build type" in message.lower() for message in messages)


def test_kms_without_uri_fails() -> None:
    result = subprocess.run(
        ["helm", "template", "warble-image-verify", str(CHART), "--set", "signing.method=kms"],
        capture_output=True,
        text=True,
    )
    assert result.returncode != 0, "kms mode must require signing.kms.uri"
    assert "signing.kms.uri is required" in result.stderr


def test_enforce_and_credentials_can_be_enabled() -> None:
    policy = load_policy(
        helm_template(
            "--set",
            "validationActions[0]=Deny",
            "--set",
            "mutateDigest=true",
            "--set",
            "failurePolicy=Fail",
            "--set",
            "credentials.providers[0]=github",
            "--set",
            "credentials.providers[1]=google",
            "--set",
            "credentials.secrets[0]=ghcr-pull",
        )
    )
    spec = policy["spec"]
    assert spec["validationActions"] == ["Deny"]
    assert spec["failurePolicy"] == "Fail"
    assert spec["validationConfigurations"]["mutateDigest"] is True
    assert spec["credentials"]["providers"] == ["github", "google"]
    assert spec["credentials"]["secrets"] == ["ghcr-pull"]


def test_unknown_method_fails() -> None:
    result = subprocess.run(
        [
            "helm",
            "template",
            "warble-image-verify",
            str(CHART),
            "--set",
            "signing.method=github-native",
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode != 0
    assert "keyless" in result.stderr and "kms" in result.stderr


def test_lint() -> None:
    subprocess.run(["helm", "lint", str(CHART)], check=True, capture_output=True, text=True)


def test_values_file_override(tmp_path: Path) -> None:
    values = tmp_path / "enforce.yaml"
    values.write_text("validationActions:\n  - Deny\n")
    policy = load_policy(helm_template("-f", str(values)))
    assert policy["spec"]["validationActions"] == ["Deny"]


def main() -> int:
    tests = [
        test_lint,
        test_default_is_audit_keyless,
        test_kms_mode_swaps_attestor,
        test_kms_without_uri_fails,
        test_enforce_and_credentials_can_be_enabled,
        test_unknown_method_fails,
    ]
    failed = 0
    for test in tests:
        try:
            test()
            print(f"PASS  {test.__name__}")
        except Exception as exc:  # noqa: BLE001 — report and continue
            failed += 1
            print(f"FAIL  {test.__name__}: {exc}", file=sys.stderr)
    with tempfile.TemporaryDirectory() as tmp:
        try:
            test_values_file_override(Path(tmp))
            print("PASS  test_values_file_override")
        except Exception as exc:  # noqa: BLE001
            failed += 1
            print(f"FAIL  test_values_file_override: {exc}", file=sys.stderr)
    if failed:
        print(f"{failed} test(s) failed", file=sys.stderr)
        return 1
    print("All render tests passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
