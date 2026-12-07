#!/usr/bin/env bash
set -euo pipefail
echo "== SOIA: validação de ambiente =="
ok=0; warn=0
check(){ if "$@" >/dev/null 2>&1; then echo "OK   $1"; ok=$((ok+1)); else echo "WARN $1"; warn=$((warn+1)); fi; }
check command -v nmcli
check command -v ollama
check command -v ffmpeg
check command -v ffprobe
check systemctl is-enabled NetworkManager
check systemctl is-enabled agentos-gateway
if [[ -d /run/live/medium ]]; then
  grep -qw persistence /proc/cmdline && echo "OK   persistência Live habilitada" || { echo "WARN persistência Live não detectada"; warn=$((warn+1)); }
else echo "INFO execução fora do Live; testes de persistência serão feitos na ISO"; fi
if [[ -x /usr/sbin/live-installer-launcher || -d /usr/lib/finish-install.d ]]; then echo "OK   instalador Live presente"; ok=$((ok+1)); else echo "WARN instalador não detectado"; warn=$((warn+1)); fi
echo "Resultado: $ok verificações OK; $warn avisos."
[[ "$warn" -eq 0 ]]
