#!/bin/sh
# AgentOS - instala/atualiza o Ollama (motor de IA local), só a versão para CPU.
# Uso: instalar-ollama.sh          (instala se não existir)
#      FORCAR=1 instalar-ollama.sh (atualiza)
set -e
if command -v ollama >/dev/null 2>&1 && [ "${FORCAR:-0}" != "1" ]; then
  echo "[agentos] Ollama já instalado"; exit 0
fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
echo "[agentos] baixando Ollama"
if curl -fL --retry 3 --progress-bar -o "$tmp/ollama.tar.zst" https://ollama.com/download/ollama-linux-amd64.tar.zst; then
  rm -rf /usr/lib/ollama
  tar --zstd -xf "$tmp/ollama.tar.zst" -C /usr
else
  curl -fL --retry 3 --progress-bar -o "$tmp/ollama.tgz" https://ollama.com/download/ollama-linux-amd64.tgz
  rm -rf /usr/lib/ollama
  tar -xzf "$tmp/ollama.tgz" -C /usr
fi
# Sem placa NVIDIA/AMD: as bibliotecas CUDA/ROCm só ocupariam espaço (1 GB ou mais)
find /usr/lib/ollama -mindepth 1 -maxdepth 1 -type d \( -name 'cuda*' -o -name 'rocm*' -o -name 'mlx*' \) -exec rm -rf {} + 2>/dev/null || true
echo "[agentos] Ollama $(/usr/bin/ollama --version 2>/dev/null | tail -1 || echo instalado)"
