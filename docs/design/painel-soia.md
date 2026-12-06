# Painel SOIA: análise de design

Documento de referência da interface web do SOIA (Sistema Operacional de IA).
Escrito antes da implementação. Toda decisão visual da tela deve ser rastreável até aqui.

---

## Camada 1: referência visual

**Fonte:** logotipo oficial do SOIA com o mascote Caramelo (vira-lata caramelo em um ícone de cantos arredondados).

| Aspecto | O que a referência mostra | Como vira regra na interface |
|---|---|---|
| **Paleta** | Azul-ardósia `#344864` (fundo do ícone), azul-tinta `#13223A` (contornos e letreiro), caramelo `#C3784C`, creme `#F6DEC6` | Tinta = texto e superfícies escuras; caramelo = cor de marca e ação; creme = destaques suaves; ardósia = superfícies secundárias no tema escuro |
| **Forma** | Ícone tipo *squircle*, raio de ~20% do lado; contornos grossos e uniformes | Raio de 12 px nos cards, 10 px nos botões e campos, 999 px nos chips; bordas de 1 px, sem sombras pesadas |
| **Tipografia** | Letreiro geométrico extra-negrito em caixa alta; subtítulo geométrico negrito espaçado | Montserrat ExtraBold só para títulos de página e números de destaque; Inter para todo o resto (legível em tamanhos pequenos e em telas de baixa densidade) |
| **Hierarquia** | Uma figura forte (mascote) e uma palavra forte (SOIA) | Uma informação principal por card; título curto e número grande; detalhes em texto suave |
| **Densidade** | Muito ar ao redor do ícone | Grade de 4 px; espaçamento interno de 20–24 px nos cards; 24–32 px entre seções |
| **Tom** | Amigável, brasileiro, confiável | Microcopy em português direto, sem jargão; o Caramelo aparece onde há espera, vazio ou erro (com função), nunca como enfeite solto |

### Paleta de interface (derivada e validada)

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `--fundo` | `#FBF8F4` (creme quase branco) | `#0E1726` | página |
| `--superficie` | `#FFFFFF` | `#152238` | cards, menus |
| `--superficie-2` | `#F4EEE6` | `#1B2B45` | linhas alternadas, campos |
| `--borda` | `#E7DED2` | `#24344D` | divisórias |
| `--texto` | `#13223A` | `#EEF2F7` | texto principal |
| `--texto-suave` | `#5B6B80` | `#93A3B8` | rótulos, descrições |
| `--marca` | `#C3784C` | `#C3784C` | indicadores, foco, gráfico (sem texto por cima) |
| `--acao` | `#A35A2E` | `#E0976A` | botão principal |
| `--acao-texto` | `#FFFFFF` | `#0E1726` | texto do botão principal |
| `--creme` | `#F6DEC6` | `#3A2A20` | chips de destaque |

Contrastes medidos (WCAG): texto 15,1:1 · texto suave 5,1:1 · botão principal 5,2:1 (claro) / 7,5:1 (escuro). **Todos passam AA.**

Gráfico, validado com o `validate_palette.js` da skill de dataviz: gasto = caramelo `#C3784C`; economizado = `#3F6DB3` (claro) / `#6F94D6` (escuro). Passa nas seis verificações, incluindo daltonismo, nos dois temas.

---

## Camada 2: critério de UI/UX e riscos (antes de codar)

| # | Risco | Decisão |
|---|---|---|
| 1 | **Caramelo da marca com texto branco tem contraste 3,4:1** (reprova AA) | Botões usam o caramelo escuro `#A35A2E`; o caramelo original fica só em elementos sem texto |
| 2 | **Login atual usa a janela nativa de senha do navegador** (feia, sem "sair", ruim no celular) | Tela de login própria; sessão em cookie `HttpOnly` + `SameSite=Strict`; botão Sair |
| 3 | **IA local é lenta (10–60 s por resposta)** e parece travada | Resposta em streaming; indicador "pensando" com o tempo decorrido; botão **Parar**; mostra de onde veio a resposta (local/cache/nuvem) e o custo |
| 4 | **Painel acessado pelo celular** na mesma rede | Layout responsivo: barra lateral no desktop, barra de abas inferior no celular; tabelas viram listas de cards abaixo de 640 px; alvos de toque ≥ 44 px |
| 5 | **Sistema pode ficar offline** | Fontes e ícones embutidos no build, sem CDN; erros de rede explicam o que fazer |
| 6 | **Polling a cada 5 s gasta CPU** num i3 | Pausa quando a aba está oculta; intervalo de 5 s só na visão geral |
| 7 | **Chaves de API são segredos** | O painel nunca mostra nem recebe chaves; mostra só "configurada / não configurada" e o comando `soia chaves` |
| 8 | **Ações de parar agente** | Reversíveis (basta iniciar de novo), então não pedem confirmação; o toast confirma a ação |
| 9 | **Gráfico inacessível para leitor de tela** | Alternância "Gráfico / Tabela" e resumo em texto acima do gráfico |
| 10 | **Movimento** em ferramenta de uso diário | Pressão de botão 160 ms (`scale .97`), painel lateral 250 ms, toasts do Sonner; nada anima ao trocar de página; `prefers-reduced-motion` respeitado |

### Estados obrigatórios por tela

| Tela | Carregando | Vazio | Erro |
|---|---|---|---|
| Visão geral | esqueleto dos cards | "Nenhuma chamada de IA hoje", com atalho para Conversar | Caramelo + "Não consegui falar com o sistema" + Tentar de novo |
| Conversar | pensando + tempo + Parar | sugestões de primeira pergunta | mensagem de erro na própria conversa, com a ação sugerida (ex.: `soia chaves`) |
| Agentes | esqueleto das linhas | Caramelo + "Nenhum agente ainda" + comando para criar | toast com o motivo |
| IAs | esqueleto | (sempre há a IA local) | aviso se o gateway estiver fora |
| Economia | esqueleto do gráfico | "Sem consumo nos últimos 14 dias" | aviso |

---

## Camada 3: componentes

O projeto não tinha componentes React: o painel anterior era um HTML único. Não há componentes a reaproveitar além dos padrões visuais do HTML anterior (cards de métrica, tabela de agentes, visor de logs), que foram mantidos como estrutura.

O registro do shadcn/ui está inacessível no ambiente de build. Por isso os componentes foram escritos **no mesmo padrão do shadcn/ui**: primitivos Radix acessíveis + `cva` para variantes + `tailwind-merge`, cada um num arquivo em `src/components/ui/`.

| Componente | Base | Por quê |
|---|---|---|
| Button, Badge, Card, Input, Textarea, Skeleton | padrão shadcn/ui (cva) | variantes tipadas, estados de foco/disabled consistentes |
| Select (modelo de IA) | Radix Select | teclado, leitor de tela e rolagem em listas grandes de modelos |
| Sheet (logs do agente) | Radix Dialog | foco preso, Esc fecha, desliza da direita |
| Tooltip | Radix Tooltip | explicação de métricas sem poluir a tela |
| Toast | Sonner | recomendado pela skill `pick-ui-library` |
| Gráfico de barras empilhadas | SVG próprio (~120 linhas) | 2 séries e 14 barras não justificam ~100 kB do recharts; segue as especificações de marca da skill de dataviz |

**Não usados de propósito:** Magic UI e Aceternity (efeitos decorativos como partículas, holofotes e brilhos não têm função num painel operacional); contadores animados (os números mudam a cada 5 s, e animar isso seria ruído).

**Ferramentas de desenvolvimento:** `agentation` (anotações visuais para agentes) e `retune` (ajuste visual ao vivo) carregam só em `npm run dev` e ficam fora do build que vai para a ISO.
