# Arquitetura operacional do SOIA

## Fluxo principal

```text
Usuário → Painel/CIA (React) → API do painel (FastAPI) → Gateway SOIA →
  ├─ Ollama / modelo local
  └─ provedores externos (Claude, OpenAI, Gemini, Grok, DeepSeek, Mistral, Groq, OpenRouter)
```

O painel nunca recebe chaves de provedores. A sessão usa cookie `HttpOnly`/`SameSite=Strict`, ações mutáveis exigem `x-soia: 1` e os tokens dos agentes são assinados pelo segredo local do gateway.

## Módulos

| Módulo | Entrega atual | Dados persistentes |
|---|---|---|
| SOIA Core | roteamento automático, cache, compressão, orçamento, contabilidade e agentes systemd | gateway SQLite |
| CIA | chat em streaming, seleção de modelo e histórico | `/var/lib/agentos-dashboard/conversas.db` |
| DevLab | Git, Python, Node/npm e conexão GitHub disponíveis na imagem; catálogo de capacidades | projetos do usuário |
| TestLab | testes Python, build React e workflow CI | artefatos do GitHub Actions |
| Office AI | editor de rascunho, revisão, resumo e melhoria de texto | `localStorage` do perfil |
| Studio | FFmpeg instalado e módulo preparado para processamento de mídia | arquivos do usuário |
| Publisher | inventário e checklist; publicação externa depende da autenticação explícita | contas externas do usuário |

## Regras de segurança

- Nenhuma conta, chave, upload ou publicação é criada automaticamente.
- O modo local continua disponível sem internet ou sem chave de nuvem.
- Comandos administrativos passam pelo `agentos-ctl` e pelo `sudoers` mínimo.
- O serviço do painel grava apenas no diretório dedicado `/var/lib/agentos-dashboard`.
- Integrações de mídia e publicação devem ser adicionadas atrás de adaptadores explícitos, com confirmação antes do envio.

## Validação antes da ISO

1. `python -m unittest discover -s tests -v`
2. `npm ci && npm audit --audit-level=high && npm run build`
3. `shellcheck -S error` nos scripts do sistema
4. Construção da ISO no Debian 13/container
5. Boot Live e instalação em máquina virtual UEFI
6. Teste manual de Wi-Fi, Ollama, login, CIA, histórico, Office AI e atualização
