#!/usr/bin/env bash
# =============================================================================
#  AgentOS - instala por cima de um Debian 13 já instalado (alternativa à ISO)
#  Uso:  sudo bash instalar-em-debian.sh [--sem-desktop]
# =============================================================================
set -euo pipefail
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[[ $EUID -eq 0 ]] || exec sudo bash "$0" "$@"
SEM_DESKTOP=0; [[ "${1:-}" == "--sem-desktop" ]] && SEM_DESKTOP=1
LISTA="$RAIZ/iso/config/package-lists/agentos.list.chroot"
INC="$RAIZ/iso/config/includes.chroot"
secao(){ awk -v s="# @$1" 'index($0,s)==1{on=1;next} /^# @/{on=0} on && !/^#/ && NF' "$LISTA"; }

echo "==> Corrigindo finais de linha"
find "$RAIZ" -type f -not -name '*.png' -exec sed -i 's/\r$//' {} +

export DEBIAN_FRONTEND=noninteractive
echo "==> Instalando pacotes"
apt-get update
# shellcheck disable=SC2046
apt-get install -y $(secao base)
# shellcheck disable=SC2046
apt-get install -y $(secao firmware) || echo "AVISO: firmware não instalado (repositório non-free-firmware desativado?)"
if [[ $SEM_DESKTOP -eq 0 ]]; then
  # shellcheck disable=SC2046
  apt-get install -y $(secao desktop)
fi

echo "==> Copiando arquivos do AgentOS"
cp -a "$INC/." /
chmod +x /usr/lib/agentos/*.sh /opt/agentos/bin/*

/usr/lib/agentos/instalar-ollama.sh
/usr/lib/agentos/configurar-sistema.sh
/usr/lib/agentos/primeiro-boot.sh
systemctl daemon-reload
sysctl --system >/dev/null || true
systemctl restart systemd-journald || true
command -v update-grub >/dev/null && update-grub || true
systemctl start zramswap tlp earlyoom ollama agentos-gateway 2>/dev/null || true

echo "==> Configuração inicial"
/opt/agentos/bin/agentos setup
echo "Reinicie para aplicar tudo:  sudo reboot"
