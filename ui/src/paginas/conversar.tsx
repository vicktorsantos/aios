import * as React from "react";
import { ArrowUp, History, Plus, Square, Trash2, TriangleAlert } from "lucide-react";
import { apagarConversa, conversar, listarConversas, obterConversa, salvarConversa, type ConversaResumo, type MensagemChat, type MetaResposta, type Modelo } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { cn, numero } from "@/lib/utils";
import { CarameloAnimado, FALA, useCaramelo, type Humor } from "@/components/caramelo-animado";
import { Comando } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";

type Msg = { id: string; role: "user" | "assistant"; content: string; meta?: MetaResposta; erro?: string; pendente?: boolean; interrompida?: boolean };

const NOMES_PROVEDOR: Record<string, string> = {
  soia: "SOIA", local: "Neste notebook", anthropic: "Anthropic Claude", openai: "OpenAI", google: "Google Gemini",
  xai: "xAI Grok", deepseek: "DeepSeek", mistral: "Mistral", groq: "Groq", openrouter: "OpenRouter",
};
const SUGESTOES = [
  "Explique em 3 frases o que é o SOIA.",
  "Monte um checklist de inspeção de extintores conforme a NR-23.",
  "Escreva uma função em Python que leia um CSV e some uma coluna.",
];
const CHAVE_ARMAZ = "soia-conversa";

export function Conversar() {
  const lista = useConsulta<{ data: Modelo[] }>("/api/modelos");
  const [modelo, setModelo] = React.useState("auto");
  const [conversaId, setConversaId] = React.useState<string | null>(null);
  const [historico, setHistorico] = React.useState<ConversaResumo[]>([]);
  const [carregandoHistorico, setCarregandoHistorico] = React.useState(true);
  const [msgs, setMsgs] = React.useState<Msg[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(CHAVE_ARMAZ) || "[]");
    } catch {
      return [];
    }
  });
  const [texto, setTexto] = React.useState("");
  const [inicio, setInicio] = React.useState<number | null>(null);
  const controle = React.useRef<AbortController | null>(null);
  const rolagem = React.useRef<HTMLDivElement>(null);
  const campo = React.useRef<HTMLTextAreaElement>(null);
  const ocupado = inicio !== null;
  const caramelo = useCaramelo({ pensando: ocupado });

  React.useEffect(() => {
    let ativo = true;
    listarConversas().then(async ({ conversas }) => {
      if (!ativo) return;
      setHistorico(conversas);
      const ultima = conversas[0];
      if (ultima && msgs.length === 0) {
        try {
          const completa = await obterConversa(ultima.id);
          if (!ativo) return;
          setConversaId(completa.id);
          setModelo(completa.modelo || "auto");
          setMsgs(completa.mensagens.map((m, i) => ({ ...m, id: `${completa.id}-${i}` })));
        } catch {
          /* a lista continua utilizável mesmo se uma conversa for removida */
        }
      }
    }).catch(() => undefined).finally(() => {
      if (ativo) setCarregandoHistorico(false);
    });
    return () => { ativo = false; };
    // A conversa deve ser carregada apenas uma vez, no primeiro acesso à tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    try {
      sessionStorage.setItem(CHAVE_ARMAZ, JSON.stringify(msgs.filter((m) => !m.pendente)));
    } catch {
      /* sem armazenamento: a conversa vale até fechar a aba */
    }
  }, [msgs]);

  // rola para o fim só se a pessoa já estava perto do fim (não atrapalha quem está relendo)
  React.useLayoutEffect(() => {
    const el = rolagem.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const grupos = React.useMemo(() => {
    const dados = lista.dados?.data ?? [
      { id: "auto", provedor: "soia", nome: "Automático (o SOIA escolhe)" },
      { id: "local", provedor: "local", nome: "IA local" },
    ];
    const g = new Map<string, Modelo[]>();
    for (const m of dados) g.set(m.provedor, [...(g.get(m.provedor) || []), m]);
    return [...g.entries()];
  }, [lista.dados]);

  async function enviar(conteudo: string) {
    const pergunta = conteudo.trim();
    if (!pergunta || ocupado) return;
    caramelo.ouvir(pergunta);
    const historico: MensagemChat[] = [
      ...msgs.filter((m) => !m.erro && m.content).map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: pergunta },
    ];
    const idConversa = conversaId || crypto.randomUUID();
    if (!conversaId) setConversaId(idConversa);
    const idResp = crypto.randomUUID();
    let resposta = "";
    setMsgs((ms) => [...ms, { id: crypto.randomUUID(), role: "user", content: pergunta }, { id: idResp, role: "assistant", content: "", pendente: true }]);
    setTexto("");
    setInicio(Date.now());
    const ctl = new AbortController();
    controle.current = ctl;
    const atualizar = (f: (m: Msg) => Msg) => setMsgs((ms) => ms.map((m) => (m.id === idResp ? f(m) : m)));
    try {
      const meta = await conversar({ model: modelo, messages: historico }, (p) => {
        resposta += p;
        atualizar((m) => ({ ...m, content: m.content + p }));
      }, ctl.signal);
      atualizar((m) => ({ ...m, pendente: false, meta }));
      await salvarConversa({
        id: idConversa,
        modelo,
        mensagens: [...historico, { role: "assistant", content: resposta, meta }],
      }).then(({ titulo, atualizada }) => {
        setHistorico((hs) => [{ id: idConversa, titulo, modelo, criada: atualizada, atualizada, mensagens: historico.length + 1 }, ...hs.filter((h) => h.id !== idConversa)]);
      }).catch(() => undefined);
    } catch (e) {
      if ((e as Error).name === "AbortError") atualizar((m) => ({ ...m, pendente: false, interrompida: true }));
      else {
        atualizar((m) => ({ ...m, pendente: false, erro: (e as Error).message }));
        caramelo.reagir("assustado", 4000);
      }
    } finally {
      setInicio(null);
      controle.current = null;
      campo.current?.focus();
    }
  }

  function novaConversa() {
    controle.current?.abort();
    setMsgs([]);
    setConversaId(null);
    campo.current?.focus();
  }

  async function abrirConversa(id: string) {
    if (ocupado || id === conversaId) return;
    try {
      const conversa = await obterConversa(id);
      setConversaId(conversa.id);
      setModelo(conversa.modelo || "auto");
      setMsgs(conversa.mensagens.map((m, i) => ({ ...m, id: `${conversa.id}-${i}` })));
    } catch {
      /* mantém a conversa atual */
    }
  }

  async function excluirConversa() {
    if (!conversaId || !window.confirm("Excluir esta conversa do histórico?")) return;
    await apagarConversa(conversaId).catch(() => undefined);
    setHistorico((hs) => hs.filter((h) => h.id !== conversaId));
    novaConversa();
  }

  return (
    <div className="flex h-[calc(100dvh-3.5rem-4rem)] flex-col md:h-dvh">
      <div className="border-b bg-superficie/60 px-4 py-3 sm:px-6 lg:px-10">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <h1 className="sr-only">Conversar</h1>
          {msgs.length > 0 && (
            <CarameloAnimado humor={caramelo.humor} tamanho={40} aoCarinho={caramelo.carinho} className="-my-2 xl:hidden" />
          )}
          <label htmlFor="modelo" className="hidden text-sm text-texto-suave sm:block">Modelo</label>
          <Select value={modelo} onValueChange={setModelo} disabled={ocupado}>
            <SelectTrigger id="modelo" className="w-full max-w-sm" aria-label="Modelo de IA">
              <SelectValue placeholder={lista.carregando ? "Carregando modelos…" : "Escolha o modelo"} />
            </SelectTrigger>
            <SelectContent>
              {grupos.map(([prov, ms]) => (
                <SelectGroup key={prov}>
                  <SelectLabel>{NOMES_PROVEDOR[prov] || prov}</SelectLabel>
                  {ms.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <label htmlFor="historico" className="sr-only">Histórico de conversas</label>
          <select
            id="historico"
            value={conversaId || ""}
            onChange={(e) => abrirConversa(e.target.value)}
            disabled={ocupado || carregandoHistorico || historico.length === 0}
            className="hidden h-10 max-w-52 truncate rounded-lg border bg-superficie px-2 text-sm text-texto md:block"
            aria-label="Histórico de conversas"
          >
            <option value="">{carregandoHistorico ? "Carregando histórico…" : "Histórico"}</option>
            {historico.map((h) => <option key={h.id} value={h.id}>{h.titulo}</option>)}
          </select>
          {conversaId && <Button variante="secundario" tamanho="icone" onClick={excluirConversa} disabled={ocupado} aria-label="Excluir conversa"><Trash2 /></Button>}
          <Button variante="secundario" onClick={novaConversa} disabled={msgs.length === 0} className="ml-auto shrink-0">
            {historico.length > 0 ? <History className="sm:hidden" /> : <Plus />}
            <Plus className="hidden sm:block" /> <span className="hidden sm:inline">Nova conversa</span>
          </Button>
        </div>
        {lista.erro && (
          <p className="mx-auto mt-2 max-w-3xl text-xs text-aviso">Não consegui listar os modelos ({lista.erro}). Automático e IA local continuam disponíveis.</p>
        )}
      </div>

      {msgs.length > 0 && <Companheiro humor={caramelo.humor} aoCarinho={caramelo.carinho} />}
      <div ref={rolagem} className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-10" aria-live="polite" aria-busy={ocupado}>
        <div className="mx-auto max-w-3xl py-6">
          {msgs.length === 0 ? (
            <Boasvindas aoEscolher={enviar} humor={caramelo.humor} aoCarinho={caramelo.carinho} />
          ) : (
            <ol className="space-y-6">
              {msgs.map((m) => (
                <li key={m.id} className="entra">
                  {m.role === "user" ? <MsgUsuario texto={m.content} /> : <MsgIA m={m} inicio={inicio} modelo={modelo} />}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <form
        className="border-t bg-superficie/60 px-4 py-3 sm:px-6 lg:px-10"
        onSubmit={(e) => {
          e.preventDefault();
          enviar(texto);
        }}
      >
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <label htmlFor="pergunta" className="sr-only">Sua mensagem</label>
          <Textarea
            id="pergunta"
            ref={campo}
            rows={1}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = Math.min(e.target.scrollHeight, 200) + "px";
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                enviar(texto);
              }
            }}
            placeholder="Pergunte qualquer coisa…"
            title="Enter envia · Shift+Enter quebra a linha"
            className="max-h-[200px] min-h-11"
          />
          {ocupado ? (
            <Button type="button" variante="secundario" tamanho="icone" onClick={() => controle.current?.abort()} aria-label="Parar a resposta">
              <Square className="fill-current" />
            </Button>
          ) : (
            <Button type="submit" tamanho="icone" disabled={!texto.trim()} aria-label="Enviar">
              <ArrowUp />
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

function Boasvindas({ aoEscolher, humor, aoCarinho }: { aoEscolher: (t: string) => void; humor: Humor; aoCarinho: () => void }) {
  return (
    <div className="flex flex-col items-center pt-2 text-center sm:pt-6">
      <CarameloAnimado humor={humor} tamanho={132} aoCarinho={aoCarinho} />
      <p className="mt-1 h-5 text-sm text-texto-suave" aria-live="polite">{FALA[humor] ?? "Sou o Caramelo. Clique em mim!"}</p>
      <h2 className="mt-4 font-display text-2xl font-extrabold tracking-tight">Pergunte qualquer coisa</h2>
      <p className="mt-2 max-w-md text-[15px] leading-6 text-texto-suave">
        No modo <strong className="font-medium text-texto">Automático</strong>, o SOIA responde com a IA local quando a pergunta é simples e usa a nuvem quando precisa. Respostas repetidas saem do cache, sem custo.
      </p>
      <div className="mt-8 grid w-full gap-2 sm:grid-cols-3">
        {SUGESTOES.map((s) => (
          <button
            key={s}
            onClick={() => aoEscolher(s)}
            className="rounded-xl border bg-superficie p-3 text-left text-sm leading-5 text-texto-suave transition-[transform,border-color,color] duration-150 hover:border-marca/50 hover:text-texto active:scale-[0.98]"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function MsgUsuario({ texto }: { texto: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-creme px-4 py-2.5 text-[15px] leading-6">{texto}</div>
    </div>
  );
}

function MsgIA({ m, inicio, modelo }: { m: Msg; inicio: number | null; modelo: string }) {
  const segundos = useSegundos(m.pendente ? inicio : null);
  if (m.erro) {
    return (
      <div role="alert" className="flex gap-3 rounded-xl border border-perigo/30 bg-perigo/5 p-4 text-sm">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-perigo" />
        <div>
          <p className="font-medium">Não foi possível responder</p>
          <p className="mt-1 text-texto-suave">{m.erro}</p>
          {/chave/i.test(m.erro) && <p className="mt-2 text-texto-suave">Para configurar, rode <Comando>soia chaves</Comando> no notebook.</p>}
        </div>
      </div>
    );
  }
  if (m.pendente && !m.content) {
    const localProvavel = modelo === "auto" || modelo === "local";
    return (
      <div className="flex items-center gap-3 text-sm text-texto-suave" role="status">
        <span className="flex gap-1" aria-hidden>
          {[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-bounce rounded-full bg-marca motion-reduce:animate-none" style={{ animationDelay: `${i * 120}ms` }} />)}
        </span>
        <span>
          Pensando… <span className="tabular-nums">{segundos} s</span>
          {localProvavel && segundos >= 8 && <span className="block text-xs">A IA local pode levar até um minuto neste notebook.</span>}
        </span>
      </div>
    );
  }
  return (
    <div>
      <div className={cn("whitespace-pre-wrap text-[15px] leading-7", m.pendente && "cursor-ia")}>{m.content}</div>
      {m.interrompida && <p className="mt-2 text-xs text-texto-suave">Resposta interrompida.</p>}
      {m.meta && <Meta meta={m.meta} />}
    </div>
  );
}

function Meta({ meta }: { meta: MetaResposta }) {
  const origem =
    meta.origem === "local" ? <Badge tom="marca">IA local · grátis</Badge>
    : meta.origem === "cache" ? <Badge tom="sucesso">Cache · grátis</Badge>
    : <Badge>Nuvem</Badge>;
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-texto-suave">
      {origem}
      {meta.modelo && <span>{meta.modelo}</span>}
      {meta.origem !== "cache" && <span className="tabular-nums">{numero(meta.entrada)} → {numero(meta.saida)} tokens</span>}
      <span className="tabular-nums">{(meta.ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s</span>
      {meta.aviso === "orcamento-estourado" && <span className="text-aviso">orçamento do dia atingido, respondido pela IA local</span>}
      {meta.aviso === "sem-chave-nuvem" && <span className="text-aviso">sem chave da nuvem, respondido pela IA local</span>}
    </p>
  );
}

function useSegundos(inicio: number | null) {
  const [, forcar] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => {
    if (inicio === null) return;
    const id = window.setInterval(forcar, 1000);
    return () => window.clearInterval(id);
  }, [inicio]);
  return inicio === null ? 0 : Math.floor((Date.now() - inicio) / 1000);
}

/** Caramelo de corpo inteiro ao lado da conversa (telas largas), com balão de fala. */
function Companheiro({ humor, aoCarinho }: { humor: Humor; aoCarinho: () => void }) {
  const fala = FALA[humor];
  return (
    <div className="pointer-events-none fixed bottom-24 right-6 z-10 hidden flex-col items-end xl:flex">
      <p
        aria-live="polite"
        className={"mb-1 max-w-48 rounded-2xl rounded-br-md border bg-superficie px-3 py-2 text-xs leading-5 text-texto-suave shadow-sm transition-opacity duration-200 " + (fala ? "opacity-100" : "opacity-0")}
      >
        {fala ?? "\u00a0"}
      </p>
      <div className="pointer-events-auto">
        <CarameloAnimado humor={humor} tamanho={120} aoCarinho={aoCarinho} />
      </div>
    </div>
  );
}
