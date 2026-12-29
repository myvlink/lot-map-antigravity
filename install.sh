#!/usr/bin/env bash
set -euo pipefail

REPO_URL="https://github.com/myvlink/lot-map-antigravity.git"
PLUGIN_DIR="${HOME}/.gemini/config/plugins/lot-map"

for cmd in git node npm; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: '$cmd' is required but not installed." >&2
    exit 1
  fi
done

mkdir -p "$(dirname "$PLUGIN_DIR")"

if [ -d "${PLUGIN_DIR}/.git" ]; then
  echo "Updating Lot Map in ${PLUGIN_DIR}..."
  git -C "$PLUGIN_DIR" pull --ff-only
elif [ -d "$PLUGIN_DIR" ]; then
  echo "Error: ${PLUGIN_DIR} already exists and is not a git repository." >&2
  echo "Move or remove it first, then re-run this installer." >&2
  exit 1
else
  echo "Cloning Lot Map into ${PLUGIN_DIR}..."
  git clone --depth 1 "$REPO_URL" "$PLUGIN_DIR"
fi

echo "Installing runtime dependencies..."
(cd "$PLUGIN_DIR" && npm ci --omit=dev)

echo ""
echo "Done! Lot Map is installed at ${PLUGIN_DIR}."
echo "Open Antigravity -> Side pane '+' -> Lot Map (or restart Antigravity if it does not appear immediately)."
