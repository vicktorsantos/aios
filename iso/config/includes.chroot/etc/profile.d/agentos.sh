# shellcheck shell=sh
# SOIA: lembra de configurar no primeiro login
if [ -n "${PS1:-}" ] && [ ! -f /etc/agentos/painel.conf ] && [ ! -d /run/live/medium ]; then
  printf '\n  \033[1;36mSOIA\033[0m ainda não foi configurado. Rode:  \033[1msudo soia setup\033[0m\n\n'
fi
