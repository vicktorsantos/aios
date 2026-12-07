# Validação final do SOIA

## Execução automática

Dentro do sistema instalado ou da ISO em execução:

```bash
sudo /usr/lib/agentos/diagnostico-hardware.sh
sudo /usr/lib/agentos/conexoes.sh
sudo /usr/local/bin/soia diagnostico
```

O script `scripts/validar-ambiente-soia.sh` verifica NetworkManager, Ollama, FFmpeg, serviços, instalador e persistência Live.

## Critérios de aceite

- Boot UEFI e menu de instalação funcionando.
- Wi-Fi detectado e conexão mantida após reinicialização.
- Partição `persistence` preserva documentos e preferências.
- Ollama inicia e mantém ao menos um modelo local.
- CIA, Office AI, DevLab, TestLab, Studio e Publisher abrem.
- Ações do SOIA Core aparecem na auditoria.
- Agente reinicia após falha e respeita limites de recursos.
- Atualização e rollback funcionam sem apagar dados do usuário.
