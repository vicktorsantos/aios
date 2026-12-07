# Diretrizes de desenvolvimento do SOIA

## Objetivo

O SOIA é uma distribuição Debian 13 dedicada ao uso e à operação de IAs. Preserve a instalação existente, a experiência em português e a compatibilidade com máquinas modestas (referência: Core i3 de 10ª geração, 8 GB de RAM e SSD).

## Estrutura

- `ui/`: fonte React/Vite do Painel SOIA (CIA).
- `iso/config/includes.chroot/opt/agentos/dashboard/app.py`: API do painel.
- `iso/config/includes.chroot/opt/agentos/gateway/gateway.py`: gateway multi-IA e SOIA Core.
- `iso/config/includes.chroot/opt/agentos/bin/agentos`: comando público `soia`.
- `iso/config/includes.chroot/`: arquivos instalados na imagem Debian.
- `tests/`: testes automatizados que não dependem de uma máquina SOIA instalada.

Os caminhos internos ainda usam `agentos` por compatibilidade. Não os renomeie sem migração explícita e retrocompatível.

## Regras de mudança

- Faça mudanças pequenas e verificáveis; não misture uma refatoração ampla com uma funcionalidade nova.
- Não edite diretamente os arquivos compilados em `iso/config/includes.chroot/opt/agentos/dashboard/ui/`. Altere `ui/` e execute `npm run build`.
- Nunca grave chaves, tokens, cookies, senhas ou arquivos `.env` reais no repositório.
- Preserve o funcionamento offline. Integrações em nuvem devem falhar de forma clara e manter o modelo local disponível.
- Ações administrativas precisam de validação de entrada, privilégio mínimo e registro de erro útil.
- Textos visíveis ao usuário devem ficar em português do Brasil.
- `main` representa a versão estável; o desenvolvimento integrado acontece em `develop`.

## Validação obrigatória

Antes de concluir uma mudança, execute:

```bash
python -m pip install -r tests/requirements.txt
python -m unittest discover -s tests -v
cd ui && npm ci && npm audit --audit-level=high && npm run build
shellcheck -S error iso/config/includes.chroot/usr/lib/agentos/*.sh iso/config/includes.chroot/opt/agentos/bin/agentos
scripts/validar-iso.sh saida/soia-<versao>-amd64.iso
```

Se o build da interface alterar arquivos compilados, inclua esses arquivos na mesma mudança.

## Versões e lançamentos

- Atualize `VERSION` e `docs/novidades/<versão>.md` somente ao preparar um lançamento.
- Preserve tags e artefatos publicados; correções novas devem gerar uma nova versão.
- Valide a ISO em máquina virtual antes de recomendar instalação em hardware real.
