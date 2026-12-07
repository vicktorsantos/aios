import * as React from "react";
import { CheckCircle2, CircleDashed, Download, Laptop, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { baixarModeloLocal, listarModelosRecomendados, removerModeloLocal, type Estado, type Modelo } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { numero } from "@/lib/utils";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { Comando, EstadoErro } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// variável de ambiente de cada provedor (o painel nunca vê a chave, só se ela existe)
const VARIAVEL: Record<string, string> = {
  anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", google: "GEMINI_API_KEY", xai: "XAI_API_KEY",
  deepseek: "DEEPSEEK_API_KEY", mistral: "MISTRAL_API_KEY", groq: "GROQ_API_KEY", openrouter: "OPENROUTER_API_KEY",
};
const COMO_USAR: Record<string, string> = {
  anthropic: "claude-*", openai: "gpt-*  o*", google: "gemini-*", xai: "grok-*", deepseek: "deepseek-*",
  mistral: "mistral-*", groq: "groq:<modelo>", openrouter: "openrouter:<empresa>/<modelo>",
};

export function IAs() {
  const { dados: e, erro, carregando, recarregar } = useConsulta<Estado>("/api/estado", 15000);
  const modelos = useConsulta<{ data: Modelo[] }>("/api/modelos");
  const locais = useConsulta<{ modelos: string[]; ativo: boolean }>("/api/modelos/local", 15000);
  const recomendados = useConsulta<Awaited<ReturnType<typeof listarModelosRecomendados>>>("/api/modelos/recomendados", 60000);
  const [novoModelo, setNovoModelo] = React.useState("");
  const [agindo, setAgindo] = React.useState(false);
  const contagem = (p: string) => modelos.dados?.data.filter((m) => m.provedor === p).length ?? 0;
  async function baixar() { if (!novoModelo.trim()) return; setAgindo(true); try { await baixarModeloLocal(novoModelo.trim()); toast.success("Download concluído"); setNovoModelo(""); await locais.recarregar(); } catch (er) { toast.error("Não consegui baixar o modelo", { description: (er as Error).message }); } finally { setAgindo(false); } }
  async function remover(nome: string) { if (!window.confirm(`Remover ${nome}?`)) return; try { await removerModeloLocal(nome); await locais.recarregar(); toast.success("Modelo removido"); } catch (er) { toast.error("Não consegui remover", { description: (er as Error).message }); } }

  if (carregando && !e) return <Pagina><Skeleton className="h-9 w-48" /><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-36 rounded-xl" />)}</div></Pagina>;
  if (!e) return <Pagina><EstadoErro mensagem={erro || "Erro desconhecido"} aoTentar={recarregar} /></Pagina>;

  const provs = Object.entries(e.gateway.provedores || {}).sort(([, a], [, b]) => Number(b.configurado) - Number(a.configurado));

  return (
    <Pagina>
      <Cabecalho
        titulo="IAs"
        descricao="Todas as IAs passam pelo mesmo gateway, com cache, orçamento e registro de custo. As chaves ficam só no notebook."
      />

      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-creme"><Laptop className="size-5" /></span>
            <div>
              <CardTitle>IA local</CardTitle>
              <CardDescription>Roda neste notebook: grátis, privada e funciona sem internet.</CardDescription>
            </div>
          </div>
          {e.ia_local.ativa ? <Badge tom="sucesso"><CheckCircle2 />Ativa</Badge> : <Badge tom="perigo">Parada</Badge>}
        </CardHeader>
        <CardContent className="text-sm text-texto-suave">
          {e.ia_local.modelos.length ? (
            <>Modelos baixados: <span className="text-texto">{e.ia_local.modelos.join(", ")}</span>. Para trocar: <Comando>soia modelo-local llama3.2:3b</Comando></>
          ) : (
            <>Nenhum modelo baixado. Rode <Comando>sudo soia modelo-local qwen2.5:3b</Comando></>
          )}
          <div className="mt-4 border-t pt-4"><p className="mb-2 font-medium text-texto">Gerenciar modelos locais</p><div className="flex gap-2"><input value={novoModelo} onChange={(e) => setNovoModelo(e.target.value)} placeholder="qwen2.5:3b" className="h-10 min-w-0 flex-1 rounded-lg border bg-superficie px-3 text-sm" /><button onClick={baixar} disabled={agindo || !novoModelo.trim()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-acao px-3 text-sm text-acao-texto"><Download className="size-4" />Baixar</button></div>{locais.dados?.modelos.map((m) => <div key={m} className="mt-2 flex items-center justify-between rounded-lg bg-superficie-2 px-3 py-2 text-sm"><span>{m}</span><button onClick={() => remover(m)} aria-label={`Remover ${m}`} className="text-perigo hover:opacity-80"><Trash2 className="size-4" /></button></div>)}</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Modelos nativos recomendados</CardTitle><CardDescription>Catálogo por função, licença e capacidade. A ISO não baixa pesos automaticamente.</CardDescription></CardHeader>
        <CardContent><div className="grid gap-3 sm:grid-cols-2"><>{recomendados.dados?.modelos.map((m) => <div key={m.id} className="rounded-lg border p-3"><div className="flex items-start justify-between gap-2"><p className="font-medium">{m.nome}</p><Badge tom={m.recomendado ? "sucesso" : "aviso"}>{m.recomendado ? "Compatível" : "Exige mais RAM"}</Badge></div><p className="mt-1 text-sm text-texto-suave">{m.categoria} · {m.runtime} · {m.licenca}</p><p className="mt-1 text-xs text-texto-suave">mínimo sugerido: {m.ram_gb} GB RAM / {m.vram_gb} GB VRAM</p><code className="mt-2 block rounded bg-superficie-2 px-2 py-1 text-[11px]">{m.comando}</code>{m.runtime === "ollama" && <button onClick={() => { setNovoModelo(m.id); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="mt-2 text-xs text-acao hover:underline">Preparar download no Ollama</button>}</div>)}</></div></CardContent>
      </Card>

      <section aria-labelledby="nuvem">
        <h2 id="nuvem" className="mb-3 text-[15px] font-semibold">Na nuvem</h2>
        {!e.gateway.ativo ? (
          <p className="rounded-lg bg-perigo/10 px-4 py-3 text-sm text-perigo">O gateway de IA está fora do ar. Rode <Comando>sudo systemctl restart agentos-gateway</Comando>.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {provs.map(([id, p]) => (
              <li key={id}>
                <Card className="h-full p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium">{p.nome}</p>
                    {p.configurado
                      ? <Badge tom="sucesso"><CheckCircle2 />Conectada</Badge>
                      : <Badge><CircleDashed />Sem chave</Badge>}
                  </div>
                  <p className="mt-2 text-sm text-texto-suave">
                    Como pedir: <code className="font-mono text-[13px] text-texto">{COMO_USAR[id] || id}</code>
                  </p>
                  <p className="mt-1 text-sm text-texto-suave">
                    {p.configurado
                      ? modelos.carregando ? "Contando modelos…" : contagem(id) === 1 ? "1 modelo disponível" : `${numero(contagem(id))} modelos disponíveis`
                      : <>Adicione <code className="font-mono text-[13px]">{VARIAVEL[id]}</code> com <Comando>soia chaves</Comando></>}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Usar em programas e agentes</CardTitle>
            <CardDescription>O gateway fala o formato da API da Anthropic. Qualquer modelo acima funciona com o SDK oficial.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <pre className="overflow-x-auto rounded-lg bg-tinta p-4 font-mono text-[13px] leading-6 text-[#e6edf5]">
{`import os, anthropic
ia = anthropic.Anthropic(base_url="http://127.0.0.1:8090",
                         api_key=os.environ["AGENTOS_TOKEN"])
r = ia.messages.create(model="auto", max_tokens=500,
        messages=[{"role": "user", "content": "Olá!"}])`}
          </pre>
          <p className="mt-3 text-sm text-texto-suave">Token de um agente: <Comando>soia token nome-do-agente</Comando></p>
        </CardContent>
      </Card>
    </Pagina>
  );
}
