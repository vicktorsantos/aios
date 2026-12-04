#!/bin/sh
# AgentOS - roda uma única vez, no primeiro boot do sistema instalado.
# Gera tudo que precisa ser único em cada máquina.
set -e
umask 027
# segredo que assina os tokens dos agentes
if [ ! -s /etc/agentos/gateway.secret ]; then
  head -c 48 /dev/urandom | base64 | tr -d '\n=+/' > /etc/agentos/gateway.secret
  chown root:agentos /etc/agentos/gateway.secret
  chmod 640 /etc/agentos/gateway.secret
fi
# chaves do SSH exclusivas desta máquina
ls /etc/ssh/ssh_host_*_key >/dev/null 2>&1 || ssh-keygen -A
# firewall: bloqueia entradas, libera SSH
if command -v ufw >/dev/null 2>&1; then
  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  ufw allow OpenSSH >/dev/null 2>&1 || true
  ufw --force enable >/dev/null
fi
touch /etc/agentos/.primeiro-boot-ok
