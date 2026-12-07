#!/bin/sh
# SOIA - configuração do sistema (sem perguntas, pode rodar várias vezes).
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
install -d -m 750 -o agentos -g agentos /var/lib/agentos-dashboard
chown -R root:root /opt/agentos/bin /opt/agentos/dashboard /opt/agentos/gateway /opt/agentos/templates
chmod 755 /opt/agentos/bin/* /usr/lib/agentos/*.sh
ln -sf /opt/agentos/bin/agentos /usr/local/bin/agentos
ln -sf /opt/agentos/bin/agentos /usr/local/bin/soia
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
PRETTY_NAME="SOIA ${AGENTOS_VERSAO:-1.0} (base Debian 13)"
NAME="SOIA"
VERSION_ID="${AGENTOS_VERSAO:-1.0}"
VERSION="${AGENTOS_VERSAO:-1.0} (trixie)"
VERSION_CODENAME=trixie
ID=debian
LOGO=soia
HOME_URL="https://github.com/vicktorsantos/aios"
ANSI_COLOR="38;2;195;120;76"
EOF

# --- ícone do sistema ----------------------------------------------------------
install -d /usr/share/icons/hicolor/256x256/apps /usr/share/pixmaps
cp /usr/share/agentos/icone.png /usr/share/icons/hicolor/256x256/apps/soia.png
cp /usr/share/agentos/icone.png /usr/share/pixmaps/soia.png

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
# área de trabalho limpa, como no macOS: atalhos ficam no dock
rm -f "/etc/skel/Desktop/agentos-painel.desktop" "/etc/skel/Área de Trabalho/agentos-painel.desktop"
chmod +x /etc/skel/.config/xfce4/panel/launcher-*/*.desktop 2>/dev/null || true

# Super+Espaço abre o menu do Caramelo com busca (como o Spotlight); Super+E arquivos; Super+T terminal
python3 - <<'PY' || true
import re
p = "/etc/xdg/xfce4/xfconf/xfce-perchannel-xml/xfce4-keyboard-shortcuts.xml"
try:
    s = open(p).read()
except OSError:
    raise SystemExit
extra = ('<property name="&lt;Super&gt;space" type="string" value="xfce4-popup-whiskermenu"/>'
         '<property name="&lt;Super&gt;e" type="string" value="thunar"/>'
         '<property name="&lt;Super&gt;t" type="string" value="xfce4-terminal"/>')
if "xfce4-popup-whiskermenu" not in s:
    # vale para a seção "custom" (se existir) e para a "default" de comandos (Debian 13 só tem esta)
    for secao in ("custom", "default"):
        s = re.sub(r'(<property name="commands" type="empty">(?:(?!</property>\s*</property>).)*?<property name="' + secao + r'" type="empty">)',
                   lambda m: m.group(1) + extra, s, count=1, flags=re.S)
    open(p, "w").write(s)
PY

# tela de login no mesmo visual
if [ -f /etc/lightdm/lightdm-gtk-greeter.conf ]; then
  sed -i 's/^theme-name=.*/theme-name=Arc-Dark/; s/^icon-theme-name=.*/icon-theme-name=Papirus-Dark/; s/^font-name=.*/font-name=Inter 11/' /etc/lightdm/lightdm-gtk-greeter.conf
fi
gtk-update-icon-cache -f /usr/share/icons/hicolor >/dev/null 2>&1 || true

# --- atualizações: aviso diário na área de trabalho ---------------------------------
install -d -m 755 /etc/soia
[ -f /etc/soia/atualizacao.conf ] || printf '# Repositório de onde vêm as atualizações do SOIA (baixadas com o seu login: soia github)\nREPO=vicktorsantos/aios\n' > /etc/soia/atualizacao.conf
systemctl --global enable soia-verificar-atualizacao.timer >/dev/null 2>&1 || true
[ -f /usr/lib/agentos/versao ] || echo "${AGENTOS_VERSAO:-1.0.0}" > /usr/lib/agentos/versao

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
