import * as React from "react";
import { Copy, Play, RotateCw, ScrollText, Square } from "lucide-react";
import { toast } from "sonner";
import { api, type Estado } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { dolar, numero } from "@/lib/utils";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { Comando, EstadoErro, EstadoVazio } from "@/components/estados";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { EstadoAgente } from "./inicio";

const ROTULO = { iniciar: "ligado", parar: "desligado", reiniciar: "reiniciado" } as const;

export function Agentes() {
  const { dados: e, erro, carregando, recarregar } = useConsulta<Estado>("/api/estado", 5000);
  const [agindo, setAgindo] = React.useState<string | null>(null);
  const [logsDe, setLogsDe] = React.useState<string | null>(null);

  async function agir(nome: string, acao: keyof typeof ROTULO) {
    setAgindo(nome + acao);
    try {
      await api(`/api/agentes/${nome}/${acao}`, { method: "POST" });
      toast.success(`Agente “${nome}” ${ROTULO[acao]}`);
      await recarregar();
    } catch (er) {
      toast.error(`Não consegui ${acao} “${nome}”`, { description: (er as Error).message });
    } finally {
      setAgindo(null);
    }
  }

  return (
    <Pagina>
      <Cabecalho
        titulo="Agentes"
        descricao="Cada agente roda isolado, com limite de memória, e reinicia sozinho se travar."
      />
      {carregando && !e ? (
        <div className="space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[72px] rounded-xl" />)}</div>
      ) : !e ? (
        <EstadoErro mensagem={erro || "Erro desconhecido"} aoTentar={recarregar} />
      ) : e.agentes.length === 0 ? (
        <Card>
          <EstadoVazio titulo="Nenhum agente ainda">
            Crie o primeiro no terminal do notebook com <Comando>soia novo meu-agente</Comando>. Ele já vem com um token próprio
            para usar todas as IAs pelo gateway.
          </EstadoVazio>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {/* cabeçalho de tabela só a partir de 768px; no celular cada agente vira um bloco */}
          <div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.7fr)_minmax(0,1.3fr)_300px] gap-4 border-b bg-superficie-2/60 px-5 py-2.5 text-xs font-medium uppercase tracking-wide text-texto-suave md:grid">
            <span>Agente</span><span>Estado</span><span>Memória</span><span>IA hoje</span><span className="text-right">Ações</span>
          </div>
          <ul className="divide-y">
            {e.agentes.map((a) => {
              const u = e.uso.hoje[a.nome];
              const ativo = a.estado === "active";
              return (
                <li key={a.nome} className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.7fr)_minmax(0,1.3fr)_300px] md:items-center md:gap-4">
                  <div className="flex items-center justify-between gap-3 md:block">
                    <p className="font-medium">{a.nome}</p>
                    <p className="text-xs text-texto-suave">{a.no_boot ? "liga no boot" : "não liga no boot"}{a.reinicios ? ` · ${a.reinicios} reinício(s)` : ""}</p>
                  </div>
                  <div><EstadoAgente estado={a.estado} /></div>
                  <p className="text-sm tabular-nums text-texto-suave md:text-texto">
                    <span className="md:hidden">Memória: </span>{a.memoria_mb !== null ? `${numero(a.memoria_mb)} MB` : "—"}
                  </p>
                  <p className="text-sm tabular-nums text-texto-suave">
                    {u ? <>{numero(u.chamadas)} chamadas · <span className="text-texto">{dolar(u.custo)}</span></> : "sem chamadas hoje"}
                  </p>
                  <div className="flex flex-wrap gap-2 md:flex-nowrap md:justify-end">
                    {ativo ? (
                      <>
                        <Button variante="secundario" tamanho="pequeno" disabled={!!agindo} onClick={() => agir(a.nome, "reiniciar")}>
                          <RotateCw className={agindo === a.nome + "reiniciar" ? "animate-spin" : ""} /> Reiniciar
                        </Button>
                        <Button variante="secundario" tamanho="pequeno" disabled={!!agindo} onClick={() => agir(a.nome, "parar")}>
                          <Square /> Parar
                        </Button>
                      </>
                    ) : (
                      <Button tamanho="pequeno" disabled={!!agindo} onClick={() => agir(a.nome, "iniciar")}>
                        <Play /> Iniciar
                      </Button>
                    )}
                    <Button variante="fantasma" tamanho="pequeno" onClick={() => setLogsDe(a.nome)}>
                      <ScrollText /> Logs
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <p className="text-sm text-texto-suave">
        Para criar, configurar ou editar um agente use o terminal: <Comando>soia novo nome</Comando> · <Comando>soia config nome</Comando> · <Comando>soia editar nome</Comando>
      </p>
      <Sheet open={!!logsDe} onOpenChange={(v) => !v && setLogsDe(null)}>
        {logsDe && <PainelLogs nome={logsDe} />}
      </Sheet>
    </Pagina>
  );
}

function PainelLogs({ nome }: { nome: string }) {
  const { dados, erro, carregando } = useConsulta<{ logs: string }>(`/api/agentes/${nome}/logs?linhas=300`, 5000);
  const ref = React.useRef<HTMLPreElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight;
  }, [dados]);
  return (
    <SheetContent titulo={`Logs: ${nome}`} descricao="Últimas 300 linhas · atualiza a cada 5 segundos">
      <div className="flex justify-end border-b px-5 py-2">
        <Button
          variante="fantasma"
          tamanho="pequeno"
          disabled={!dados?.logs}
          onClick={() => navigator.clipboard?.writeText(dados?.logs || "").then(() => toast.success("Logs copiados"))}
        >
          <Copy /> Copiar
        </Button>
      </div>
      <pre ref={ref} className="flex-1 overflow-auto whitespace-pre-wrap break-words bg-fundo p-5 font-mono text-xs leading-5 text-texto">
        {carregando ? "Carregando…" : erro ? `Erro: ${erro}` : dados?.logs?.trim() || "Sem mensagens ainda."}
      </pre>
    </SheetContent>
  );
}
