#!/usr/bin/env bash
set -euo pipefail
echo "SOIA benchmark $(date -Is)"
command -v systemd-analyze >/dev/null && systemd-analyze time || true
command -v free >/dev/null && free -h || true
command -v lscpu >/dev/null && lscpu | grep -E 'Model name|CPU\(s\)|Thread' | head -5 || true
command -v lsblk >/dev/null && lsblk -o NAME,TYPE,SIZE,ROTA,MODEL || true
command -v nmcli >/dev/null && nmcli -t -f DEVICE,TYPE,STATE device || true
command -v ollama >/dev/null && ollama list || true
command -v ffmpeg >/dev/null && ffmpeg -version | head -1 || true
