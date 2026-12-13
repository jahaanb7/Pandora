#!/usr/bin/env bash
# Run one scoped Codex task cheaply. Usage: tools/codex-task.sh <prompt-file> [log-file] [effort: low|medium]
# Savings: low reasoning effort by default; the unused Fusion MCP server is switched off for this call (it only produced connection errors);
# no git, no network; the prompt file should name the exact files Codex may edit and cap the final report at about 60 words.
set -euo pipefail
PROMPT="${1:?prompt file}"; LOG="${2:-/tmp/codex_$(date +%H%M%S).log}"; EFFORT="${3:-low}"
cd "$(dirname "$0")/.."
exec codex exec --sandbox workspace-write --skip-git-repo-check -C "$PWD" \
  -c "model_reasoning_effort=\"$EFFORT\"" -c 'mcp_servers.autodesk-fusion.enabled=false' \
  "$(cat "$PROMPT")" < /dev/null > "$LOG" 2>&1
