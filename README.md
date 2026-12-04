# AgentOS 1.0

**Sistema operacional próprio, dedicado a agentes de IA, focado em desempenho e economia de tokens.**
Distribuição Linux derivada do Debian 13 (como o Ubuntu e o Linux Mint), com ISO instalável própria.
Otimizado para notebook Intel Core i3-10110U · 8 GB RAM · vídeo Intel UHD · SSD 224 GB.

---

## O que tem dentro

| Camada | O que faz |
|---|---|
| **Gateway de IA** (porta 8090) | Todos os agentes falam com a IA por ele. Economiza tokens sozinho (veja abaixo) e guarda a chave da API num lugar só |
| **IA local** (Ollama + `agentos-local`) | Modelo rodando no próprio notebook, grátis e offline, ajustado para 2 núcleos / 8 GB |
| **Gerenciador de agentes** (`agentos`) | Cria, liga, desliga, mostra logs e o consumo de cada agente |
| **Painel web** (porta 8080) | CPU, memória, bateria, temperatura, agentes, tokens gastos e economizados, com senha |
| **Agente modelo** | Assistente no Telegram pronto para adaptar |
| **Isolamento** | Cada agente roda com usuário próprio e temporário, sem acesso aos seus arquivos, limitado a 1,5 GB de RAM e 1,5 núcleo |
| **Base enxuta** | Debian 13 sem documentação, manuais e idiomas extras; XFCE leve; serviços desnecessários desligados |

## Economia de tokens: como funciona

O agente pede `model: "auto"` e o gateway decide o caminho mais barato:

| # | Técnica | O que economiza |
|---|---|---|
| 1 | **Cache de respostas** | Pergunta idêntica nas últimas 24 h volta do cache: **custo zero**, resposta instantânea |
| 2 | **Roteamento local/nuvem** | Perguntas curtas e simples vão para a IA local (grátis). Só vai para a nuvem o que tem palavras como "análise", "laudo", "planilha", "código"... ou é longo |
| 3 | **Cache de prompt da Anthropic** | O gateway marca sozinho as instruções e o histórico para cache: a parte repetida custa **10% do preço** |
| 4 | **Compressão de histórico** | Conversa passou de ~6.000 tokens: o começo é resumido pela IA local (de graça) e o resumo é reaproveitado nas mensagens seguintes |
| 5 | **Orçamento diário** | Limite em US$ por agente e total. Ao estourar, continua só na IA local (ou bloqueia, você escolhe) |
| 6 | **Limite de resposta** | Corta respostas acima de 2.048 tokens (configurável) |

Tudo é registrado: `agentos uso` mostra por agente quantas chamadas foram locais, do cache ou da nuvem, os tokens, o custo e **quanto você teria gasto sem o AgentOS**. As regras ficam em `/etc/agentos/gateway.toml` (`agentos economia`).

Modelos aceitos pelo agente: `auto` (recomendado), `local`, `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`.

## Desempenho

- **zram**: metade da RAM vira swap comprimido (zstd), o que dá ~12 GB "efetivos"
- **earlyoom**: se a memória acabar, encerra o processo de IA mais pesado em vez de travar o notebook
- **Ollama ajustado**: um modelo por vez, flash attention, cache de contexto em 8 bits (metade da memória), modelo fica carregado 30 min
- **TLP**: desempenho na tomada, economia na bateria, e carga limitada a 80% para o notebook ligado 24 h (nos modelos compatíveis)
- **Modo servidor** (`agentos modo servidor`): desliga a interface gráfica e libera ~400 MB para a IA
- Logs limitados a 300 MB, boot com espera de 2 s, sem documentação e idiomas extras

> **Realismo:** sem placa de vídeo dedicada, a IA local (3B) gera ~5–10 palavras por segundo. Serve bem para respostas curtas, triagem, resumos e classificação. O pesado vai para a nuvem, já com todas as economias acima aplicadas.

---

## 1. Gerar a ISO

### Opção A — GitHub (recomendada, não precisa de nada instalado)
1. Repositório: <https://github.com/vicktorsantos/aios>
2. Aba **Actions** → **Construir ISO do AgentOS** → **Run workflow**.
3. Em ~20 minutos, a ISO aparece em **Releases** para download.
   Se ela vier em partes (`.parte00`, `.parte01`), junte no Prompt de Comando do Windows:
   `copy /b agentos-1.0-amd64.iso.parte00 + agentos-1.0-amd64.iso.parte01 agentos-1.0-amd64.iso`

### Opção B — no seu PC (Docker Desktop ou WSL2, ou Linux)
```bash
sudo ./build.sh                     # ISO em saida/agentos-1.0-amd64.iso
sudo INCLUIR_MODELO=1 ./build.sh    # já com a IA local dentro (funciona offline, ISO ~2 GB maior)
```

### Opção C — sem ISO, por cima de um Debian 13 já instalado
```bash
sudo bash instalar-em-debian.sh             # com área de trabalho
sudo bash instalar-em-debian.sh --sem-desktop
```

## 2. Instalar no notebook

⚠️ **A instalação apaga o SSD.** Faça backup antes.

1. Grave a ISO num pendrive (8 GB ou mais) com o **Rufus** (<https://rufus.ie>), modo GPT.
2. Ligue o notebook apertando a tecla do menu de boot (**F12**, **F9**, **F2** ou **Esc**, depende da marca) e escolha o pendrive.
3. No menu do AgentOS:
   - **Experimentar o AgentOS**: roda direto do pendrive, sem instalar (usuário `usuario`, senha `live`)
   - **Instalar o AgentOS**: instalação definitiva (as outras opções ficam em *Opções avançadas de instalação*)
4. O idioma, o teclado ABNT2 e o fuso já vêm preenchidos. Conecte ao Wi-Fi, crie seu usuário e senha e, no disco, escolha **"Assistido – usar o disco inteiro"**.
5. Reinicie e tire o pendrive.

## 3. Primeiro uso

Ao entrar pela primeira vez, a **configuração do AgentOS abre sozinha** (no modo texto, rode `sudo agentos setup`). Ela pede:
1. A senha do painel web
2. A chave da API da Anthropic (opcional: sem ela, tudo roda na IA local)
3. O orçamento diário em US$
4. O modelo local (recomendado: `qwen2.5:3b`), que é baixado na hora
5. Se o notebook continua ligado com a tampa fechada, e o modo desktop ou servidor

Depois disso:
- **Painel:** ícone "Painel AgentOS" na área de trabalho, ou <http://127.0.0.1:8080>
- **Agente de exemplo no Telegram:** `agentos config assistente` → cole o token do @BotFather → `agentos reiniciar assistente` → mande `/id` para o bot → coloque o seu ID em `TELEGRAM_IDS_PERMITIDOS` → `agentos reiniciar assistente`

## Comandos

```bash
agentos lista                 # agentes e estado
agentos novo meuagente        # cria um agente (já vem com token do gateway)
agentos config meuagente      # configura (.env)
agentos editar meuagente      # edita o código (agent.py)
agentos iniciar meuagente     # liga (e liga sozinho no boot)
agentos logs meuagente -f     # acompanha ao vivo
agentos uso 30                # consumo e economia dos últimos 30 dias
agentos economia              # regras de economia e orçamento
agentos chaves                # chave da API
agentos modelo-local llama3.2:3b   # troca o modelo local
agentos modo servidor         # sem interface gráfica, mais RAM para a IA
agentos sistema               # CPU, memória, disco, bateria, temperatura
agentos atualizar             # atualiza sistema e Ollama
```

## Criar seus agentes

Cada agente fica em `/opt/agentos/agents/<nome>/` (`agent.py`, `.env`, `requirements.txt`). Para chamar a IA, use a função `ia()` do modelo ou o SDK oficial apontando para o gateway:

```python
import os, anthropic
cliente = anthropic.Anthropic(base_url=os.environ["AGENTOS_GATEWAY"], api_key=os.environ["AGENTOS_TOKEN"])
r = cliente.messages.create(model="auto", max_tokens=500, messages=[{"role": "user", "content": "Oi!"}])
```
Cabeçalho opcional `x-agentos-cache: off` desliga o cache numa chamada. A resposta traz `x-agentos-origem: local | cache | nuvem`.

## Segurança
- A chave da API fica só no gateway (`/etc/agentos/gateway.env`). Os agentes usam tokens próprios, que valem apenas dentro do notebook.
- Painel com senha, aberto só no próprio notebook, a menos que você libere para a rede no setup.
- Firewall ativo (só o SSH entra); segredo do gateway, chaves SSH e ID da máquina são gerados no primeiro boot de cada instalação.
- Não exponha as portas 8080/8090 para a internet. Para acessar de fora, use uma VPN (ex.: Tailscale).

## Estrutura do projeto
```
build.sh                         gera a ISO (Docker ou Debian 13)
instalar-em-debian.sh            instala por cima de um Debian existente
.github/workflows/               build automático no GitHub Actions
iso/auto/config                  parâmetros da distribuição (live-build)
iso/config/package-lists/        pacotes do sistema
iso/config/hooks/                ajustes durante a construção e menu de boot
iso/config/includes.installer/   respostas automáticas do instalador (pt-BR)
iso/config/includes.chroot/      todos os arquivos do sistema:
  opt/agentos/gateway/           gateway de IA (economia de tokens)
  opt/agentos/dashboard/         painel web
  opt/agentos/bin/agentos        comando principal
  opt/agentos/templates/         modelos de agente
  usr/lib/agentos/               scripts de configuração e primeiro boot
  usr/share/agentos/             padrões, papel de parede, ícone
  etc/                           serviços, desempenho, energia, visual
```

## Problemas comuns
| Problema | Solução |
|---|---|
| Wi-Fi não conecta | ícone de rede no canto da tela, ou `sudo nmtui` |
| Agente "com falha" | `agentos logs <nome>` |
| "Modelo local não encontrado" | `sudo agentos modelo-local qwen2.5:3b` |
| Esqueci a senha do painel | `sudo agentos setup` |
| Notebook suspende ao fechar a tampa (XFCE) | Configurações → Gerenciador de energia → "Ao fechar a tampa: nenhuma ação" |
| A construção da ISO falhou | baixe o artefato `build-log` na execução do Actions e me envie |
