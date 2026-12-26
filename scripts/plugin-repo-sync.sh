#!/usr/bin/env bash
# Copies the plugin files in integrations/plugin-repo (plus the logo) into a checkout of the
# public repo sirakinb/post-social-plugin, which marketplaces that read a Git repo point at
# (Grok Build, Cursor, the Gemini CLI gallery and the Hermes Marketplace today). It never
# commits or pushes: review the diff there, then push.
#   npm run plugin:repo -- /path/to/post-social-plugin
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
src="$root/integrations/plugin-repo"
target="${1:-}"
if [ -z "$target" ] || [ ! -d "$target/.git" ]; then
  echo "Give the path to a git checkout of sirakinb/post-social-plugin." >&2
  exit 1
fi
# The Claude plugin's repo is kept by hand and must not be overwritten: Claude's directory
# reads it, and it can't be swapped for another after submitting.
if [ -d "$target/.claude-plugin" ] || git -C "$target" remote -v | grep -q "post-social-claude-plugin"; then
  echo "That is the Claude plugin's repo. This script only writes to post-social-plugin." >&2
  exit 1
fi

# Everything the script owns is replaced, so a file removed here is removed there too.
rm -rf "$target/.cursor-plugin" "$target/skills" "$target/assets" "$target/plugin.json" "$target/mcp.json" "$target/gemini-extension.json" "$target/README.md" "$target/LICENSE"
cp -R "$src/.cursor-plugin" "$target/.cursor-plugin"
cp -R "$src/skills" "$target/skills"
cp "$src/plugin.json" "$src/mcp.json" "$src/gemini-extension.json" "$src/README.md" "$src/LICENSE" "$target/"
mkdir -p "$target/assets"
cp "$root/public/post-social-icon.svg" "$target/assets/logo.svg"

echo "Copied into $target. Nothing was committed or pushed:"
git -C "$target" status --short
