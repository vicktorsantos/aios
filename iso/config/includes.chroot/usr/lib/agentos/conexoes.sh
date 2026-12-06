#!/usr/bin/env bash
# SOIA - assistentes de conexão (nuvem, GitHub, VPN). Chamado por: soia nuvem | soia github | soia vpn
# Rodam como o usuário (não como root): as contas conectadas pertencem a quem está usando o computador.
set -euo pipefail
verde="\e[32m"; amarelo="\e[33m"; vermelho="\e[31m"; ciano="\e[36m"; negrito="\e[1m"; fim="\e[0m"
ok(){ echo -e "${verde}✔${fim} $*"; }
aviso(){ echo -e "${amarelo}!${fim} $*"; }
erro(){ echo -e "${vermelho}erro:${fim} $*" >&2; exit 1; }
titulo(){ echo; echo -e "${ciano}${negrito}── $* ──${fim}"; }
pergunta(){ local r=""; read -r -p "$1 [$2]: " r </dev/tty || true; echo "${r:-$2}"; }
sim(){ [[ "${1,,}" == s* || "${1,,}" == y* ]]; }
pausa(){ [[ -t 0 ]] && read -r -p "Aperte Enter para fechar..." _ </dev/tty || true; }
[[ $EUID -ne 0 ]] || erro "rode sem sudo: as conexões são da sua conta de usuário"

# ------------------------------------------------------------------ nuvem ---
nuvem(){
  command -v rclone >/dev/null || erro "rclone não instalado (sudo apt install rclone fuse3)"
  case "${1:-}" in
    lista)
      rclone listremotes | sed 's/:$//' | while read -r n; do
        estado=$(systemctl --user is-active "soia-nuvem@$n" 2>/dev/null || true)
        printf "  %-20s %-10s ~/Nuvem/%s\n" "$n" "$estado" "$n"
      done; return;;
    remover)
      local n="${2:-}"; [[ -n "$n" ]] || erro "uso: soia nuvem remover <nome>"
      systemctl --user disable --now "soia-nuvem@$n" 2>/dev/null || true
      rclone config delete "$n"; ok "nuvem '$n' desconectada (seus arquivos na nuvem não foram apagados)"; return;;
  esac
  titulo "Conectar uma nuvem de arquivos"
  echo "  1) OneDrive        2) Google Drive      3) Dropbox"
  echo "  4) Box             5) pCloud            6) Mega"
  echo "  7) Outra (assistente completo do rclone, mais de 70 serviços)"
  local op tipo nome
  op="$(pergunta 'Escolha' '1')"
  case "$op" in
    1) tipo=onedrive; nome=onedrive;; 2) tipo=drive; nome=google-drive;; 3) tipo=dropbox; nome=dropbox;;
    4) tipo=box; nome=box;; 5) tipo=pcloud; nome=pcloud;; 6) tipo=mega; nome=mega;;
    *) rclone config; echo "Depois, para montar como pasta: soia nuvem montar <nome>"; pausa; return;;
  esac
  nome="$(pergunta 'Nome da conexão' "$nome")"
  [[ "$nome" =~ ^[a-zA-Z0-9_-]+$ ]] || erro "use só letras, números, - e _"
  echo "O navegador vai abrir para você entrar na sua conta e autorizar o acesso."
  if [[ "$tipo" == mega ]]; then
    local u s; read -r -p "E-mail do Mega: " u </dev/tty; read -r -s -p "Senha do Mega: " s </dev/tty; echo
    rclone config create "$nome" mega user "$u" pass "$s" --obscure >/dev/null
  else
    rclone config create "$nome" "$tipo" >/dev/null || erro "não foi possível conectar (a autorização foi concluída no navegador?)"
  fi
  montar "$nome"
  pausa
}

montar(){
  local n="${1:?}"
  mkdir -p "$HOME/Nuvem/$n"
  systemctl --user daemon-reload
  systemctl --user enable --now "soia-nuvem@$n" >/dev/null 2>&1 || { aviso "não consegui montar agora; veja: journalctl --user -u soia-nuvem@$n"; return; }
  # atalho na barra lateral do gerenciador de arquivos
  local bm="$HOME/.config/gtk-3.0/bookmarks"; mkdir -p "$(dirname "$bm")"
  grep -q "Nuvem/$n" "$bm" 2>/dev/null || echo "file://$HOME/Nuvem/$n $n (nuvem)" >> "$bm"
  ok "pronto: seus arquivos aparecem em ~/Nuvem/$n e conectam sozinhos a cada login"
}

# ----------------------------------------------------------------- github ---
github(){
  command -v gh >/dev/null || erro "GitHub CLI não instalado (sudo apt install gh)"
  titulo "Conectar ao GitHub"
  if gh auth status >/dev/null 2>&1; then
    ok "já conectado:"; gh auth status 2>&1 | sed 's/^/   /'
    sim "$(pergunta 'Conectar outra conta? (s/n)' 'n')" || { pausa; return; }
  fi
  echo "Vai aparecer um código de 8 letras e o navegador vai abrir em github.com/login/device."
  echo "Cole o código lá e autorize. Nenhuma senha é digitada aqui."
  gh auth login --hostname github.com --git-protocol https --web --scopes "repo,read:org,workflow"
  gh auth setup-git
  local nome email
  nome="$(git config --global user.name || true)"; email="$(git config --global user.email || true)"
  if [[ -z "$nome" || -z "$email" ]]; then
    local login; login="$(gh api user --jq .login 2>/dev/null || true)"
    nome="$(pergunta 'Seu nome nos commits' "${nome:-$(gh api user --jq '.name // .login' 2>/dev/null || echo "$USER")}")"
    email="$(pergunta 'Seu e-mail nos commits' "${email:-${login}@users.noreply.github.com}")"
    git config --global user.name "$nome"; git config --global user.email "$email"
  fi
  git config --global init.defaultBranch main
  ok "GitHub conectado. Exemplos:  gh repo clone usuario/repositorio   |   gh repo create"
  pausa
}

# -------------------------------------------------------------------- vpn ---
vpn(){
  titulo "VPN"
  echo "  1) Importar arquivo de VPN (.ovpn do OpenVPN ou .conf do WireGuard)"
  echo "  2) Tailscale (rede privada entre seus aparelhos: acessar o SOIA de qualquer lugar)"
  echo "  3) Abrir as conexões de rede (configurar manualmente)"
  local op; op="$(pergunta 'Escolha' '1')"
  case "$op" in
    1)
      local arq; read -r -e -p "Caminho do arquivo: " arq </dev/tty
      arq="${arq/#\~/$HOME}"; [[ -f "$arq" ]] || erro "arquivo não encontrado: $arq"
      local tipo=openvpn; [[ "$arq" == *.conf ]] && tipo=wireguard
      nmcli connection import type "$tipo" file "$arq" && ok "VPN importada. Ligue e desligue pelo ícone de rede na barra superior.";;
    2)
      if ! command -v tailscale >/dev/null; then
        echo "O Tailscale não vem no Debian. Será instalado do repositório oficial (tailscale.com), com sudo."
        sim "$(pergunta 'Instalar agora? (s/n)' 's')" || return
        curl -fsSL https://tailscale.com/install.sh | sudo sh
      fi
      sudo tailscale up && ok "Tailscale ligado. Endereço deste computador: $(tailscale ip -4 2>/dev/null | head -1)";;
    *) nm-connection-editor >/dev/null 2>&1 & disown || nmtui;;
  esac
  pausa
}

case "${1:-}" in
  nuvem) shift; if [[ "${1:-}" == montar ]]; then montar "${2:?uso: soia nuvem montar <nome>}"; else nuvem "$@"; fi;;
  github) github;;
  vpn) vpn;;
  *) echo "uso: conexoes.sh nuvem|github|vpn"; exit 2;;
esac
