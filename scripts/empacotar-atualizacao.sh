#!/usr/bin/env bash
# Gera o pacote de atualização do SOIA: saida/soia-atualizacao-<versão>.tar.gz (+ .sha256)
# Uso: scripts/empacotar-atualizacao.sh [versão]   (padrão: arquivo VERSION)
set -euo pipefail
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
V="${1:-$(tr -d '[:space:]' < "$RAIZ/VERSION")}"
[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "versão inválida: $V"; exit 1; }
SAIDA="$RAIZ/saida"; NOME="soia-atualizacao-$V"; TMP="$(mktemp -d)"
P="$TMP/$NOME"; mkdir -p "$P"
cp -a "$RAIZ/iso/config/includes.chroot" "$P/arquivos"
echo "$V" > "$P/arquivos/usr/lib/agentos/versao"
echo "$V" > "$P/VERSAO"
L="$RAIZ/iso/config/package-lists/agentos.list.chroot"
{ grep -v '^\s*#' "$L" | awk 'NF'; grep -v '^\s*#' "$P/arquivos/usr/share/agentos/pacotes-extras.txt" | awk 'NF'; } > "$P/pacotes.txt"
[[ -f "$RAIZ/docs/novidades/$V.md" ]] && cp "$RAIZ/docs/novidades/$V.md" "$P/NOVIDADES.md"
# finais de linha Unix e permissões de execução garantidos
find "$P/arquivos" -type f \( -name '*.sh' -o -name 'agentos' -o -name 'agentos-ctl' \) -exec sed -i 's/\r$//' {} + -exec chmod 755 {} +
mkdir -p "$SAIDA"
tar --owner=0 --group=0 -czf "$SAIDA/$NOME.tar.gz" -C "$TMP" "$NOME"
( cd "$SAIDA" && sha256sum "$NOME.tar.gz" > "$NOME.tar.gz.sha256" )
rm -rf "$TMP"
echo "$SAIDA/$NOME.tar.gz ($(du -h "$SAIDA/$NOME.tar.gz" | cut -f1))"
