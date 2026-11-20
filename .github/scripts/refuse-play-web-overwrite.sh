#!/usr/bin/env bash
# Stop deploy-play-web from replacing play-frakma-web once that Deployment
# is no longer running a play-web image.
#
#   refuse-play-web-overwrite.sh <live-image> <overwrite>
#
# overwrite must be the string true to replace any other image.
# The script does not call kubectl.
set -euo pipefail

live="${1:-}"
overwrite="${2:-false}"

if [ -z "$live" ]; then
  echo "REFUSED: live image is empty." >&2
  exit 1
fi

case "$live" in
  */play-web:*|*/play-web@sha256:*)
    exit 0
    ;;
esac

if [ "$overwrite" = "true" ]; then
  echo "overwrite=true, replacing live image ${live}"
  exit 0
fi

echo "REFUSED: live image is ${live}." >&2
echo "This workflow only updates an image named play-web." >&2
echo "Re-run workflow_dispatch with overwrite=true to replace it on purpose." >&2
exit 1
