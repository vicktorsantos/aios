# Caramelo: mascote animado do SOIA

Componente: `ui/src/components/caramelo-animado.tsx` (SVG + CSS, sem bibliotecas de animação).
Desenhado a partir do logotipo oficial: pelo caramelo `#C3784C`, focinho creme `#F6DEC6`, contorno azul-tinta `#13223A`, orelhas caídas. Ganhou coleira azul-ardósia com a plaquinha creme do SOIA.

Cada parte do corpo (cabeça, orelhas, olhos, nariz, rabo, frente do corpo) é um grupo separado que gira em torno da própria articulação. O humor é só um atributo (`data-humor`), e o CSS cuida do resto.

## Humores e linguagem corporal

| Humor | Quando aparece | Corpo | Base |
|---|---|---|---|
| **calmo** | padrão | sentado, respirando, piscando; rabo balança devagar; uma orelha "tremelica" de vez em quando | estado *confiante e relaxado* (tudosobrecachorros.com.br) |
| **feliz** | a pessoa agradece ("obrigado", "valeu", "bom garoto"…), clica no Caramelo, login certo | rabo abanando rápido, pulinhos, língua de fora, olhos fechadinhos de alegria | pedido do usuário |
| **atento** | a pessoa chama ("Caramelo", "ei", "psiu", "oi"), foco no campo de senha | orelhas levantadas, cabeça erguida, olhos maiores, rabo parado e alto | pedido do usuário |
| **pensando** | a IA está respondendo | inclina a cabeça de um lado para o outro e fareja (nariz se mexe) | comportamento canino de curiosidade |
| **assustado** | erro na resposta ou senha errada | corpo abaixado, orelhas baixas, rabo encolhido, olhos arregalados (parte branca aparecendo), ofegante | estado *assustado ou ansioso* (tudosobrecachorros.com.br) |
| **brincando** | "vamos brincar", "bolinha" | reverência de brincadeira: abaixa a frente, rabo abanando, língua de fora | "convite para brincar" |
| **bocejando** | às vezes, depois de ~25 s sem uso | boca aberta, olhos fechados, cabeça inclinada | sinal de calma |
| **dormindo** | depois de 90 s sem uso | cabeça baixa, olhos fechados, respiração lenta, "zzz"; acorda atento ao receber mensagem | estado *relaxado, deitado* (tudosobrecachorros.com.br) |

O estado **agressivo** do artigo não é usado: não combina com um ajudante.

## Regras

- **Reações são curtas** (2,5 a 4,2 s) e voltam ao humor base (pensando, dormindo ou calmo). Erro tem prioridade.
- **Fala junto do gesto:** em telas largas, um balão curto diz o que ele está "sentindo" (`aria-live`), então o estado nunca depende só da animação.
- **Movimento reduzido:** com `prefers-reduced-motion`, as animações repetitivas param, mas as **poses** continuam (orelhas, rabo e olhos ainda mostram o humor).
- **Desempenho:** só `transform` e `opacity` animam (rodam na GPU); nada de JavaScript a cada quadro.
- **Acessibilidade:** `role="img"` com descrição do humor atual; clicar nele é opcional (carinho).

## Uso

```tsx
const caramelo = useCaramelo({ pensando: carregando });
caramelo.ouvir(textoDaPessoa);     // reage a "obrigado", "Caramelo", "vamos brincar"...
caramelo.reagir("assustado");      // reação manual (erros)
<CarameloAnimado humor={caramelo.humor} tamanho={120} aoCarinho={caramelo.carinho} />
```
