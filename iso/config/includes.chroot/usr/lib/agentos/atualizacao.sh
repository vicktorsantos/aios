#!/usr/bin/env bash
# =============================================================================
#  SOIA - atualizações sem reinstalar
#  As versões ficam nas Releases (tags soia-vX.Y.Z) do repositório privado do SOIA
#  e são baixadas com o login do GitHub de quem usa o computador (soia github).
#
#  Como usuário:  atualizacao.sh verificar [--notificar]   há versão nova?
#                 atualizacao.sh baixar                     baixa e confere; imprime a pasta
#  Como root:     atualizacao.sh aplicar <pasta>            backup + instala + reinicia serviços
#                 atualizacao.sh voltar                     desfaz a última atualização
# =============================================================================
set -euo pipefail
RAIZ="${SOIA_RAIZ:-/}"; RAIZ="${RAIZ%/}"
CONF="$RAIZ/etc/soia/atualizacao.conf"
REPO="vicktorsantos/aios"
# shellcheck disable=SC1090
[[ -f "$CONF" ]] && . "$CONF"
VERSAO_ARQ="$RAIZ/usr/lib/agentos/versao"
BACKUPS="$RAIZ/var/backups/soia"

verde="\e[32m"; amarelo="\e[33m"; vermelho="\e[31m"; fim="\e[0m"
ok(){ echo -e "${verde}✔${fim} $*"; }
aviso(){ echo -e "${amarelo}!${fim} $*" >&2; }
erro(){ echo -e "${vermelho}erro:${fim} $*" >&2; exit 1; }

versao_atual(){ cat "$VERSAO_ARQ" 2>/dev/null || echo "1.0.0"; }
mais_nova(){ [[ "$1" != "$2" && "$(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -1)" == "$1" ]]; }  # $1 > $2 ?

precisa_gh(){
  command -v gh >/dev/null || erro "GitHub CLI não instalado (sudo apt install gh)"
  gh auth status >/dev/null 2>&1 || erro "conecte sua conta do GitHub primeiro: soia github"
}

ultima_versao(){
  gh release list -R "$REPO" --limit 100 --exclude-drafts --json tagName --jq '.[].tagName' 2>/dev/null \
    | sed -n 's/^soia-v//p' | sort -V | tail -1
}

cmd_verificar(){
  local notificar="${1:-}"
  precisa_gh
  local atual nova; atual="$(versao_atual)"; nova="$(ultima_versao)"
  [[ -n "$nova" ]] || { echo "Nenhuma versão publicada em $REPO."; return 0; }
  if mais_nova "$nova" "$atual"; then
    echo "Nova versão do SOIA: $nova (instalada: $atual). Para atualizar: soia atualizar"
    if [[ "$notificar" == "--notificar" ]] && command -v notify-send >/dev/null; then
      notify-send -a SOIA -i soia "SOIA $nova disponível" "Abra o terminal e rode: soia atualizar"
    fi
  else
    echo "O SOIA está atualizado (versão $atual)."
  fi
}

cmd_baixar(){
  precisa_gh
  local atual nova pasta
  atual="$(versao_atual)"; nova="$(ultima_versao)"
  [[ -n "$nova" ]] || erro "nenhuma versão publicada em $REPO"
  if ! mais_nova "$nova" "$atual" && [[ "${FORCAR:-0}" != 1 ]]; then echo ""; return 0; fi
  pasta="$(mktemp -d /tmp/soia-atualizacao.XXXXXX)"
  echo "Baixando o SOIA $nova..." >&2
  gh release download "soia-v$nova" -R "$REPO" -p "soia-atualizacao-*" -D "$pasta" >&2
  ( cd "$pasta" && sha256sum -c --quiet "soia-atualizacao-$nova.tar.gz.sha256" >&2 ) || erro "o arquivo baixado está corrompido (soma de verificação não confere)"
  tar -xzf "$pasta/soia-atualizacao-$nova.tar.gz" -C "$pasta"
  [[ "$(cat "$pasta/soia-atualizacao-$nova/VERSAO")" == "$nova" ]] || erro "pacote inválido"
  echo "$pasta/soia-atualizacao-$nova"
}

cmd_aplicar(){
  local pkg="${1:?uso: atualizacao.sh aplicar <pasta>}"
  [[ $EUID -eq 0 || -n "${SOIA_RAIZ:-}" ]] || erro "aplicar precisa de root"
  [[ -f "$pkg/VERSAO" && -d "$pkg/arquivos" ]] || erro "pacote inválido: $pkg"
  local nova atual carimbo lista novos
  nova="$(cat "$pkg/VERSAO")"; atual="$(versao_atual)"; carimbo="$(date +%Y%m%d-%H%M%S)"
  install -d -m 700 "$BACKUPS"
  lista="$(mktemp)"; novos="$BACKUPS/soia-$atual-$carimbo.novos"
  ( cd "$pkg/arquivos" && find . -type f -o -type l | sed 's#^\./##' ) > "$lista"
  # 1. backup do que vai mudar (e lista do que é novo, para o "voltar" apagar)
  : > "$novos"
  local existentes; existentes="$(mktemp)"
  while IFS= read -r f; do
    if [[ -e "$RAIZ/$f" || -L "$RAIZ/$f" ]]; then echo "$f"; else echo "$f" >> "$novos"; fi
  done < "$lista" > "$existentes"
  [[ -d "$RAIZ/opt/agentos/dashboard/ui" ]] && echo "opt/agentos/dashboard/ui" >> "$existentes"
  tar -czf "$BACKUPS/soia-$atual-$carimbo.tar.gz" -C "$RAIZ/" -T "$existentes" 2>/dev/null || true
  ok "backup da versão $atual salvo"
  # 2. instala os arquivos (a interface é trocada inteira para não sobrar arquivo velho)
  [[ -d "$pkg/arquivos/opt/agentos/dashboard/ui" ]] && rm -rf "$RAIZ/opt/agentos/dashboard/ui"
  cp -a "$pkg/arquivos/." "$RAIZ/"
  echo "$nova" > "$VERSAO_ARQ"
  rm -f "$lista" "$existentes"
  # 3. pacotes novos, configuração e serviços (pulado em testes com SOIA_RAIZ)
  if [[ -z "${SOIA_RAIZ:-}" ]]; then
    if [[ -s "$pkg/pacotes.txt" ]]; then
      local faltando=()
      while IFS= read -r p; do dpkg -s "$p" >/dev/null 2>&1 || faltando+=("$p"); done < <(grep -v '^\s*#' "$pkg/pacotes.txt" | awk 'NF')
      if ((${#faltando[@]})); then
        apt-get update -qq || true
        for p in "${faltando[@]}"; do DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$p" >/dev/null 2>&1 && ok "instalado: $p" || aviso "pacote indisponível: $p"; done
      fi
    fi
    /usr/lib/agentos/configurar-sistema.sh >/dev/null
    systemctl daemon-reload
    sysctl --system >/dev/null 2>&1 || true
    systemctl try-restart tlp agentos-gateway agentos-painel >/dev/null 2>&1 || true
  fi
  # guarda só os 5 backups mais recentes
  ls -1t "$BACKUPS"/soia-*.tar.gz 2>/dev/null | tail -n +6 | while read -r b; do rm -f "$b" "${b%.tar.gz}.novos"; done
  ok "SOIA atualizado: $atual → $nova"
  [[ -f "$pkg/NOVIDADES.md" ]] && { echo; cat "$pkg/NOVIDADES.md"; }
  return 0
}

cmd_voltar(){
  [[ $EUID -eq 0 || -n "${SOIA_RAIZ:-}" ]] || erro "voltar precisa de root"
  local b; b="$(ls -1t "$BACKUPS"/soia-*.tar.gz 2>/dev/null | head -1 || true)"
  [[ -n "$b" ]] || erro "não há backup de atualização para restaurar"
  local anterior; anterior="$(basename "$b" | sed -E 's/^soia-(.+)-[0-9]{8}-[0-9]{6}\.tar\.gz$/\1/')"
  echo "Voltando para a versão $anterior (backup $(basename "$b"))"
  if [[ -f "${b%.tar.gz}.novos" ]]; then
    while IFS= read -r f; do [[ -n "$f" ]] && rm -f "$RAIZ/$f"; done < "${b%.tar.gz}.novos"
  fi
  rm -rf "$RAIZ/opt/agentos/dashboard/ui"
  tar -xzf "$b" -C "$RAIZ/"
  echo "$anterior" > "$VERSAO_ARQ"
  if [[ -z "${SOIA_RAIZ:-}" ]]; then
    /usr/lib/agentos/configurar-sistema.sh >/dev/null; systemctl daemon-reload
    systemctl try-restart tlp agentos-gateway agentos-painel >/dev/null 2>&1 || true
  fi
  rm -f "$b" "${b%.tar.gz}.novos"
  ok "SOIA restaurado para a versão $anterior"
}

case "${1:-}" in
  verificar) shift; cmd_verificar "$@";;
  baixar) cmd_baixar;;
  aplicar) shift; cmd_aplicar "$@";;
  voltar) cmd_voltar;;
  versao) versao_atual;;
  *) echo "uso: atualizacao.sh verificar [--notificar] | baixar | aplicar <pasta> | voltar | versao"; exit 2;;
esac
