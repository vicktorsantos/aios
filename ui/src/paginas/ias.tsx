import { CheckCircle2, CircleDashed, Laptop } from "lucide-react";
import type { Estado, Modelo } from "@/lib/api";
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
  const contagem = (p: string) => modelos.dados?.data.filter((m) => m.provedor === p).length ?? 0;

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
        </CardContent>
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
