#!/usr/bin/env bash
set -euo pipefail
ISO="${1:?Uso: $0 caminho/soia.iso}"
command -v qemu-system-x86_64 >/dev/null || { echo "qemu-system-x86_64 não instalado" >&2; exit 2; }
[[ -f "$ISO" ]] || { echo "ISO não encontrada: $ISO" >&2; exit 2; }
exec qemu-system-x86_64 -enable-kvm -m 4096 -smp 2 -cdrom "$ISO" -boot d -serial mon:stdio
