#!/usr/bin/env bash
set -euo pipefail
ARQ="${1:-}"
[[ -n "$ARQ" && -f "$ARQ" ]] || { echo "uso: $0 saida/soia-<versao>-amd64.iso" >&2; exit 2; }
command -v file >/dev/null || { echo "file não está instalado" >&2; exit 1; }
tipo="$(file -b "$ARQ")"
[[ "$tipo" == *"ISO 9660"* ]] || { echo "ERRO: não parece uma imagem ISO: $tipo" >&2; exit 1; }
[[ -s "$ARQ" ]] || { echo "ERRO: ISO vazia" >&2; exit 1; }
sha256sum "$ARQ"
echo "ISO válida estruturalmente: $ARQ"
echo "Próximos testes: boot UEFI em VM, Wi-Fi, instalação SSD e persistência."
