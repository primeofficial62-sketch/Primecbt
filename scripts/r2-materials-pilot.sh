#!/usr/bin/env bash
set -euo pipefail

SOURCE="${SUPABASE_REMOTE:-supabase}:materials"
DEST="${R2_REMOTE:-r2}:${R2_BUCKET:-primecbt-materials-pilot}"
MODE="${1:---dry-run}"

command -v rclone >/dev/null 2>&1 || {
  echo "ERROR: rclone is required (version 1.59+)." >&2
  exit 1
}

case "$MODE" in
  --dry-run)
    echo "DRY RUN: copying $SOURCE -> $DEST"
    echo "No objects will be written or deleted."
    rclone copy "$SOURCE" "$DEST" \
      --dry-run --metadata --transfers 4 --checkers 8 \
      --progress --stats 15s
    ;;
  --copy)
    if [[ "${CONFIRM_R2_COPY:-}" != "YES" ]]; then
      echo "Refusing to copy. Review the dry-run, then set CONFIRM_R2_COPY=YES." >&2
      exit 2
    fi
    echo "Copying $SOURCE -> $DEST (source remains untouched)."
    rclone copy "$SOURCE" "$DEST" \
      --metadata --transfers 4 --checkers 8 \
      --progress --stats 15s
    ;;
  --verify)
    echo "Verifying source and destination content: $SOURCE -> $DEST"
    rclone check "$SOURCE" "$DEST" --one-way --download \
      --checkers 8 --progress --combined -
    ;;
  --sizes)
    echo "SOURCE"
    rclone size "$SOURCE"
    echo "DESTINATION"
    rclone size "$DEST"
    ;;
  *)
    echo "Usage: $0 [--dry-run|--copy|--verify|--sizes]" >&2
    exit 2
    ;;
esac
