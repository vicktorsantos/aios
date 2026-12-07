#!/usr/bin/env bash
set -euo pipefail
ok(){ printf '  %-24s OK\n' "$1"; }
aviso(){ printf '  %-24s AVISO: %s\n' "$1" "$2"; }
echo "SOIA — diagnóstico de hardware e serviços"
echo "Data: $(date --iso-8601=seconds)"
echo "Kernel: $(uname -srmo)"
echo
if command -v lscpu >/dev/null; then lscpu | awk -F: '/Model name|CPU\(s\)/{gsub(/^ +/,"",$2); print "  " $1 ": " $2}'; fi
free -h | awk '/^Mem:/{print "  Memória: " $3 " usados de " $2} /^Swap:/{print "  Swap: " $3 " usados de " $2}'
df -h / | awk 'NR==2{print "  Disco: " $3 " usados de " $2 " (" $5 ")"}'
if command -v nmcli >/dev/null && nmcli radio wifi | grep -qi enabled; then ok "Wi-Fi habilitado"; else aviso "Wi-Fi" "rádio desligado ou NetworkManager ausente"; fi
if command -v rfkill >/dev/null && rfkill list wifi 2>/dev/null | grep -q 'Soft blocked: yes'; then aviso "Wi-Fi desbloqueio" "use rfkill unblock wifi"; else ok "Wi-Fi não bloqueado"; fi
for s in NetworkManager ollama agentos-gateway agentos-painel; do
  if systemctl is-active --quiet "$s" 2>/dev/null; then ok "$s"; else aviso "$s" "serviço parado"; fi
done
if command -v ollama >/dev/null && curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then ok "API Ollama"; else aviso "API Ollama" "sem resposta local"; fi
for ferramenta in git python3 node npm ffmpeg; do command -v "$ferramenta" >/dev/null && ok "$ferramenta" || aviso "$ferramenta" "não instalado"; done
if [ -e /sys/class/power_supply/BAT0/capacity ]; then echo "  Bateria: $(cat /sys/class/power_supply/BAT0/capacity)% ($(cat /sys/class/power_supply/BAT0/status))"; fi
echo
echo "Diagnóstico concluído sem alterar configurações."
