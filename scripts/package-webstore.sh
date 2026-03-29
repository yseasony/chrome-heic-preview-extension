#!/bin/sh
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
OUTPUT_DIR="$ROOT_DIR/dist"
OUTPUT_FILE="$OUTPUT_DIR/heic-live-preview-webstore.zip"

mkdir -p "$OUTPUT_DIR"
rm -f "$OUTPUT_FILE"

cd "$ROOT_DIR"

zip -r "$OUTPUT_FILE" \
  manifest.json \
  assets \
  src \
  vendor \
  README.md \
  PRIVACY_POLICY.md \
  STORE_LISTING.md \
  WEBSTORE_PRIVACY_ANSWERS.md \
  WEBSTORE_SUBMISSION_GUIDE_ZH.md \
  REVIEW_CHECKLIST.md \
  PUBLISHING.md \
  -x '*.DS_Store' \
  -x 'assets/store/*'

echo "Created $OUTPUT_FILE"
