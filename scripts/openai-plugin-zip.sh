#!/usr/bin/env bash
# Builds the ZIP uploaded to OpenAI's plugin portal (platform.openai.com/plugins) from
# integrations/openai plus the app icon. Output: dist/post-social-openai-plugin.zip
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/dist/post-social-openai-plugin.zip"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cp "$root/integrations/openai/plugin.json" "$root/integrations/openai/mcp.json" "$work/"
cp -R "$root/integrations/openai/skills" "$work/skills"
mkdir -p "$work/assets"
cp "$root/public/icons/icon-512.png" "$work/assets/logo.png"
cp "$root/public/icons/icon-512.png" "$work/assets/composer-icon.png"

mkdir -p "$root/dist"
rm -f "$out"
(cd "$work" && zip -qrX "$out" plugin.json mcp.json skills assets)
echo "Built $out"
unzip -l "$out"
