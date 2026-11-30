#!/usr/bin/env bash
# Substitute the immutable image into k8s/frakma-web/deployment.yaml.
# Usage: render-frakma-web-deploy.sh <image> [src] [dst]
# Prints the manifest to stdout when dst is omitted.
set -euo pipefail

image="${1:?usage: render-frakma-web-deploy.sh <image> [src] [dst]}"
src="${2:-k8s/frakma-web/deployment.yaml}"
dst="${3:-}"

if [[ ! "$image" =~ ^[a-z0-9._/-]+:[A-Za-z0-9._-]+$ ]]; then
  echo "refusing image ref: $image" >&2
  exit 1
fi
if [[ "$image" == *:latest ]]; then
  echo "refusing to render :latest; pass an immutable tag" >&2
  exit 1
fi

rendered="$(sed -E "s|^([[:space:]]*)image:[[:space:]]+us-central1-docker.pkg.dev/.+/frakma-web:.*$|\1image: ${image}|" "$src")"
if ! printf '%s\n' "$rendered" | grep -qF "image: ${image}"; then
  echo "image substitution failed for $image" >&2
  exit 1
fi
if [[ -n "$dst" ]]; then
  printf '%s\n' "$rendered" > "$dst"
else
  printf '%s\n' "$rendered"
fi
