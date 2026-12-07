# SOIA: Sistema Operacional de IA

<p align="center"><img src="ui/public/icone-192.png" width="120" alt="Caramelo, o mascote do SOIA"></p>

Um sistema operacional próprio para PC, feito para **trabalhar com IA**: acessar todas as IAs de forma rápida, segura e econômica, rodar agentes 24 horas por dia e servir de base para desenvolvimento, estudos e trabalho.
É uma distribuição Linux derivada do Debian 13, com ISO instalável, área de trabalho no estilo macOS e o **Caramelo** como mascote.

Otimizado inicialmente para notebook Intel Core i3 (10ª geração) com 8 GB de RAM e SSD.

---

## O que vem nele

| | |
|---|---|
| **Área de trabalho estilo macOS** | Barra superior translúcida (menu do Caramelo, rede, som, bateria, relógio), dock inferior centralizado, botões das janelas à esquerda, busca rápida com **Super+Espaço**, tema Arc, ícones Papirus, fonte Inter |
| **Todas as IAs num lugar** | IA local (grátis, offline) + Anthropic Claude, OpenAI, Google Gemini, xAI Grok, DeepSeek, Mistral, Groq e OpenRouter (centenas de modelos), pelo mesmo endereço |
| **Economia de tokens** | Cache de respostas, roteamento automático local/nuvem, cache de prompt, resumo de conversas longas, orçamento diário por agente, limite de resposta |
| **Painel SOIA** | Conversar com qualquer IA, gerenciar agentes, ver IAs conectadas, gasto e economia. Funciona no PC e no celular, tem tema claro e escuro e o Caramelo animado |
| **Agentes** | Cada um isolado, com limite de memória, reinício automático e token próprio; modelo pronto para Telegram |
| **Conexões** | Wi-Fi, VPN (OpenVPN, WireGuard, Tailscale), nuvem de arquivos (OneDrive, Google Drive, Dropbox e +70) como pastas, GitHub (login pelo navegador) |
| **Desempenho** | RAM comprimida (zram), proteção contra travamento por falta de memória, IA local ajustada para 2 núcleos, energia inteligente, carga da bateria limitada a 80% |
| **Segurança** | Chaves de API só no gateway, painel com login, firewall ativo, segredos únicos gerados no primeiro boot |

## Módulos do SOIA

O painel em **Módulos** apresenta o estado detectado de cada área:

- **SOIA Core**: gateway multi-IA, Ollama, roteamento, economia e agentes isolados;
- **CIA**: conversa em streaming, múltiplos provedores e histórico persistente;
- **DevLab**: Git, Python, Node/npm e integração com GitHub;
- **TestLab**: testes Python, build do painel e validação contínua no GitHub Actions;
- **Office AI**: rascunho e revisão de documentos pelo histórico da CIA;
- **Studio**: preparação de mídia com FFmpeg;
- **Publisher**: checklist e integrações de publicação, sempre exigindo autenticação explícita do usuário.

Dependências ausentes aparecem como **Parcial** no painel; nenhuma chave ou conta externa é criada automaticamente.

## Instalar

1. Baixe a ISO em **[Releases](../../releases)** (`soia-1.0-amd64.iso`).
2. Grave num pendrive com o [Rufus](https://rufus.ie) ou o balenaEtcher.
3. Dê boot pelo pendrive (tecla F12, F9, F2 ou Esc, depende do PC) e escolha:
   - **Experimentar o SOIA**: roda do pendrive sem instalar nada (usuário `usuario`, senha `live`);
   - **Instalar o SOIA**: instalação definitiva. ⚠️ Apaga o disco escolhido.
4. No primeiro login, a **configuração do SOIA** abre sozinha: senha do painel, chaves das IAs (todas opcionais), orçamento e modelo local.

Teste antes numa máquina virtual (VirtualBox): tipo *Linux / Debian 64-bit*, 4 GB de RAM, 2 processadores, 40 GB de disco, e **desmarque a instalação desassistida**.

## Usar

| Para… | Faça |
|---|---|
| Conversar com uma IA | Dock → **Conversar com IA**, ou o painel em `http://127.0.0.1:8080` |
| Conectar OneDrive / Google Drive / Dropbox | Configurações → **Nuvem de arquivos**, ou `soia nuvem` |
| Conectar o GitHub | Configurações → **GitHub**, ou `soia github` |
| VPN | Configurações → **VPN**, ou `soia vpn` |
| Wi-Fi e redes | ícone de rede na barra superior, ou `soia rede` |
| Diagnosticar hardware e serviços | `soia diagnostico` |
| Adicionar chaves de IA | `soia chaves` |
| Criar um agente | `soia novo meu-agente`, depois `soia config meu-agente` e `soia iniciar meu-agente` |
| Ver gasto e economia | Painel → **Economia**, ou `soia uso 30` |
| Mais RAM para a IA (sem interface gráfica) | `soia modo servidor` |
| Todos os comandos | `soia ajuda` |

### Usar as IAs em seus programas
O gateway fala o formato da API da Anthropic. Qualquer modelo de qualquer provedor funciona com o SDK oficial:
```python
import os, anthropic
ia = anthropic.Anthropic(base_url="http://127.0.0.1:8090", api_key=os.environ["AGENTOS_TOKEN"])
ia.messages.create(model="auto", max_tokens=500, messages=[{"role": "user", "content": "Olá!"}])
# model: "auto" | "local" | "claude-sonnet-5-5" | "gpt-…" | "gemini-…" | "groq:…" | "openrouter:empresa/modelo"
```

## Desenvolver

| Parte | Onde | Como |
|---|---|---|
| Painel (React + Vite + Tailwind, componentes no padrão shadcn/ui) | `ui/` | `npm install`, `npm run dev` (abre o *agentation* para anotações visuais), `npm run build` (gera em `iso/.../dashboard/ui`) |
| Release/ISO | `VERSION`, `build.sh`, `scripts/validar-iso.sh` | tag `v0.2.0` aciona a construção e publicação automatizadas; valide o arquivo com `scripts/validar-iso.sh` |
| Backend do painel | `iso/config/includes.chroot/opt/agentos/dashboard/app.py` | FastAPI |
| Gateway de IA | `iso/config/includes.chroot/opt/agentos/gateway/gateway.py` | FastAPI + httpx |
| Comando `soia` | `iso/config/includes.chroot/opt/agentos/bin/agentos` | Bash |
| Sistema (serviços, visual, desempenho) | `iso/config/includes.chroot/` e `iso/config/hooks/` | live-build |
| ISO | `build.sh` (Docker ou Debian 13) e `.github/workflows/construir-iso.yml` | Actions → **Construir ISO do SOIA** → Run workflow |

Decisões de design: [`docs/design/painel-soia.md`](docs/design/painel-soia.md) e [`docs/design/caramelo.md`](docs/design/caramelo.md).
Arquitetura e limites dos módulos: [`docs/arquitetura-soia.md`](docs/arquitetura-soia.md).

## Problemas comuns
| Problema | Solução |
|---|---|
| "Modelo local não encontrado" | `sudo soia modelo-local qwen2.5:3b` |
| Esqueci a senha do painel | `sudo soia setup` |
| Agente com falha | Painel → Agentes → Logs, ou `soia logs nome` |
| A nuvem não montou | `systemctl --user status soia-nuvem@nome` |
| Notebook suspende ao fechar a tampa | Configurações → Gerenciador de energia → "Ao fechar a tampa: nenhuma ação" |
