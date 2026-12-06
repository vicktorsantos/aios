#!/usr/bin/env bash
# =============================================================================
#  SOIA - constrói a ISO
#  Precisa de: Docker (Linux, WSL2 ou Docker Desktop no Windows)
#              ou um Debian 13 com acesso root.
#  Uso:   sudo ./build.sh
#  Opções (variáveis):  AGENTOS_VERSAO=1.0   INCLUIR_MODELO=1 (embute a IA local, ISO +2 GB)
#  Resultado: saida/agentos-<versão>-amd64.iso
# =============================================================================
set -euo pipefail
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VERSAO="${AGENTOS_VERSAO:-$(tr -d '[:space:]' < "$RAIZ/VERSION" 2>/dev/null || echo 1.0.0)}"
INCLUIR_MODELO="${INCLUIR_MODELO:-0}"

if [[ "${1:-}" != "--dentro" ]]; then
  if grep -qs '^13' /etc/debian_version && [[ $EUID -eq 0 ]]; then
    exec bash "$RAIZ/build.sh" --dentro
  fi
  command -v docker >/dev/null || { echo "Instale o Docker ou rode num Debian 13."; exit 1; }
  echo "==> Construindo dentro de um container Debian 13 (leva 20-40 minutos)"
  exec docker run --rm --privileged \
    -v "$RAIZ":/agentos -e AGENTOS_VERSAO="$VERSAO" -e INCLUIR_MODELO="$INCLUIR_MODELO" \
    debian:trixie bash /agentos/build.sh --dentro
fi

# ---------------- daqui para baixo roda como root num Debian 13 -----------------
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends live-build debootstrap xorriso squashfs-tools \
  zstd curl ca-certificates cpio mtools dosfstools grub-efi-amd64-bin grub-pc-bin syslinux-common isolinux

TRAB=/var/tmp/agentos-build
rm -rf "$TRAB"
cp -a "$RAIZ/iso" "$TRAB"
# corrige finais de linha caso o projeto tenha passado pelo Windows
find "$TRAB" -type f \( -name '*.sh' -o -name '*.py' -o -name '*.service' -o -name '*.conf' -o -name '*.cfg' \
  -o -name '*.chroot' -o -name '*.binary' -o -name '*.desktop' -o -name '*.padrao' -o -name '*.env' -o -name '*.toml' \
  -o -name 'agentos' -o -name 'agentos-ctl' -o -name 'config' -o -name 'clean' \) -exec sed -i 's/\r$//' {} +
chmod +x "$TRAB"/auto/* "$TRAB"/config/hooks/normal/* "$TRAB"/config/includes.chroot/usr/lib/agentos/*.sh \
  "$TRAB"/config/includes.chroot/opt/agentos/bin/*
printf 'AGENTOS_VERSAO=%s\nINCLUIR_MODELO=%s\nAGENTOS_CONSTRUIDO=%s\n' "$VERSAO" "$INCLUIR_MODELO" "$(date +%Y-%m-%d)" \
  > "$TRAB/config/includes.chroot/usr/lib/agentos/build-info"
echo "$VERSAO" > "$TRAB/config/includes.chroot/usr/lib/agentos/versao"

cd "$TRAB"
lb clean --purge >/dev/null 2>&1 || true
lb config
lb build 2>&1 | tee build.log

ISO="$(ls -1 "$TRAB"/*.iso 2>/dev/null | head -1 || true)"
mkdir -p "$RAIZ/saida"
cp build.log "$RAIZ/saida/build.log"
[[ -n "$ISO" ]] || { echo "ERRO: a ISO não foi gerada. Veja saida/build.log"; exit 1; }
cp "$ISO" "$RAIZ/saida/soia-$VERSAO-amd64.iso"
( cd "$RAIZ/saida" && sha256sum "soia-$VERSAO-amd64.iso" > "soia-$VERSAO-amd64.iso.sha256" )
echo "==> Pronto: saida/soia-$VERSAO-amd64.iso ($(du -h "$RAIZ/saida/soia-$VERSAO-amd64.iso" | cut -f1))"
