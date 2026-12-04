#!/bin/sh
# AgentOS - configuração do sistema (sem perguntas, pode rodar várias vezes).
# Usado pela construção da ISO (dentro do chroot) e pelo instalar-em-debian.sh.
set -e
log(){ echo "[agentos] $*"; }

# --- usuários ---------------------------------------------------------------
id agentos >/dev/null 2>&1 || useradd --system --home-dir /var/lib/agentos-painel --create-home --shell /usr/sbin/nologin agentos
usermod -aG systemd-journal agentos
id ollama >/dev/null 2>&1 || useradd --system --user-group --create-home --home-dir /usr/share/ollama --shell /bin/false ollama

# --- pastas e permissões ----------------------------------------------------
install -d -m 755 /opt/agentos /opt/agentos/lixeira
install -d -m 2775 -o root -g agentos /opt/agentos/agents
install -d -m 750 -o root -g agentos /etc/agentos
install -d -m 750 -o agentos -g agentos /var/lib/agentos-gateway
chown -R root:root /opt/agentos/bin /opt/agentos/dashboard /opt/agentos/gateway /opt/agentos/templates
chmod 755 /opt/agentos/bin/* /usr/lib/agentos/*.sh
ln -sf /opt/agentos/bin/agentos /usr/local/bin/agentos
chmod 440 /etc/sudoers.d/agentos
chown -R ollama:ollama /usr/share/ollama

# --- configurações padrão (não sobrescreve as existentes) ---------------------
[ -f /etc/agentos/gateway.toml ] || install -m 640 -o root -g agentos /usr/share/agentos/gateway.toml.padrao /etc/agentos/gateway.toml
[ -f /etc/agentos/gateway.env ]  || install -m 640 -o root -g agentos /dev/null /etc/agentos/gateway.env
[ -f /etc/agentos/agentes.env ]  || install -m 600 -o root -g root /usr/share/agentos/agentes.env.padrao /etc/agentos/agentes.env

# --- identidade do sistema ----------------------------------------------------
if ! dpkg-divert --list /usr/lib/os-release | grep -q agentos 2>/dev/null; then
  dpkg-divert --package agentos --local --rename --add /usr/lib/os-release >/dev/null 2>&1 || true
fi
. /usr/lib/agentos/build-info 2>/dev/null || true
cat > /usr/lib/os-release <<EOF
PRETTY_NAME="AgentOS ${AGENTOS_VERSAO:-1.0} (base Debian 13)"
NAME="AgentOS"
VERSION_ID="${AGENTOS_VERSAO:-1.0}"
VERSION="${AGENTOS_VERSAO:-1.0} (trixie)"
VERSION_CODENAME=trixie
ID=debian
HOME_URL="https://github.com/vicktorsantos/agentos"
EOF

# --- idioma ------------------------------------------------------------------
if [ -f /etc/locale.gen ]; then
  sed -i 's/^# *pt_BR.UTF-8 UTF-8/pt_BR.UTF-8 UTF-8/' /etc/locale.gen
  locale-gen >/dev/null 2>&1 || true
fi
[ -f /etc/default/locale ] || echo 'LANG=pt_BR.UTF-8' > /etc/default/locale

# --- área de trabalho XFCE: evita a pergunta do painel no primeiro login ----------
if [ -f /etc/xdg/xfce4/panel/default.xml ]; then
  install -d /etc/skel/.config/xfce4/xfconf/xfce-perchannel-xml
  cp /etc/xdg/xfce4/panel/default.xml /etc/skel/.config/xfce4/xfconf/xfce-perchannel-xml/xfce4-panel.xml
fi
install -d /etc/skel/Desktop /etc/skel/"Área de Trabalho"
for d in /etc/skel/Desktop "/etc/skel/Área de Trabalho"; do
  cp /usr/share/applications/agentos-painel.desktop "$d/" 2>/dev/null || true
  chmod +x "$d/agentos-painel.desktop" 2>/dev/null || true
done

# --- serviços ----------------------------------------------------------------
for s in ollama agentos-gateway agentos-painel agentos-primeiro-boot zramswap tlp earlyoom fstrim.timer NetworkManager; do
  systemctl enable "$s" >/dev/null 2>&1 || log "não consegui habilitar $s (ok se o pacote não estiver instalado)"
done
# serviços que só gastam memória nesta máquina
for s in ModemManager cups cups-browsed avahi-daemon; do
  systemctl disable "$s" >/dev/null 2>&1 || true
done
systemctl mask systemd-networkd-wait-online.service >/dev/null 2>&1 || true

log "sistema configurado"
