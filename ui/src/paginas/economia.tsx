import * as React from "react";
import { Archive, Database, Laptop, Scissors, Wallet } from "lucide-react";
import type { Dia } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { cn, diaCurto, dolar, numero, pct, tokens } from "@/lib/utils";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { EstadoErro, EstadoVazio } from "@/components/estados";
import { GraficoUso, LegendaUso } from "@/components/grafico-uso";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const PERIODOS = [7, 14, 30] as const;

export function Economia() {
  const [periodo, setPeriodo] = React.useState<(typeof PERIODOS)[number]>(14);
  const [vista, setVista] = React.useState<"grafico" | "tabela">("grafico");
  const { dados, erro, carregando, recarregar } = useConsulta<{ dias: Dia[] }>(`/api/uso/dias?dias=${periodo}`, 30000);

  const dias = dados?.dias ?? [];
  const t = dias.reduce(
    (a, d) => ({
      custo: a.custo + d.custo, economia: a.economia + d.economia, chamadas: a.chamadas + d.chamadas,
      local: a.local + d.local, cache: a.cache + d.cache, nuvem: a.nuvem + d.nuvem,
      ent: a.ent + d.tok_entrada, sai: a.sai + d.tok_saida,
    }),
    { custo: 0, economia: 0, chamadas: 0, local: 0, cache: 0, nuvem: 0, ent: 0, sai: 0 },
  );
  const semSoia = t.custo + t.economia;

  return (
    <Pagina>
      <Cabecalho
        titulo="Economia"
        descricao="Quanto as suas IAs custaram e quanto o SOIA evitou gastar."
        acoes={
          <div role="group" aria-label="Período" className="inline-flex rounded-[10px] border bg-superficie p-1">
            {PERIODOS.map((p) => (
              <button
                key={p}
                onClick={() => setPeriodo(p)}
                aria-pressed={periodo === p}
                className={cn("h-8 rounded-md px-3 text-sm", periodo === p ? "bg-superficie-2 font-medium" : "text-texto-suave hover:text-texto")}
              >
                {p} dias
              </button>
            ))}
          </div>
        }
      />

      {carregando && !dados ? (
        <div className="space-y-4" aria-busy="true"><Skeleton className="h-24 rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div>
      ) : !dados ? (
        <EstadoErro mensagem={erro || "Erro desconhecido"} aoTentar={recarregar} />
      ) : t.chamadas === 0 ? (
        <Card><EstadoVazio titulo={`Sem consumo nos últimos ${periodo} dias`}>Quando você ou os agentes usarem uma IA, o gasto e a economia aparecem aqui.</EstadoVazio></Card>
      ) : (
        <>
          <Card>
            <CardContent className="pt-5">
              {/* o resumo em texto vem primeiro: é a leitura principal e funciona para leitor de tela */}
              <p className="text-[15px] leading-7">
                Em {periodo} dias, as IAs custaram <strong className="font-semibold">{dolar(t.custo)}</strong>. Sem o SOIA, teriam custado{" "}
                <strong className="font-semibold">{dolar(semSoia)}</strong>: você economizou{" "}
                <strong className="font-semibold text-[var(--serie-economia)]">{dolar(t.economia)} ({pct(t.economia, semSoia)}%)</strong>.
              </p>
              <dl className="mt-5 grid grid-cols-2 gap-4 border-t pt-5 sm:grid-cols-4">
                <Mini rotulo="Chamadas" valor={numero(t.chamadas)} />
                <Mini rotulo="Sem custo" valor={`${pct(t.local + t.cache, t.chamadas)}%`} />
                <Mini rotulo="Tokens de entrada" valor={tokens(t.ent)} />
                <Mini rotulo="Tokens de saída" valor={tokens(t.sai)} />
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Por dia</CardTitle>
                <div className="mt-2"><LegendaUso /></div>
              </div>
              <div role="group" aria-label="Forma de exibição" className="inline-flex rounded-lg border p-0.5 text-sm">
                {(["grafico", "tabela"] as const).map((v) => (
                  <button key={v} onClick={() => setVista(v)} aria-pressed={vista === v}
                    className={cn("h-7 rounded-md px-2.5", vista === v ? "bg-superficie-2 font-medium" : "text-texto-suave")}>
                    {v === "grafico" ? "Gráfico" : "Tabela"}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              {vista === "grafico" ? <GraficoUso dias={dias} /> : <TabelaDias dias={dias} />}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>De onde veio a economia</CardTitle>
                <CardDescription>As técnicas do gateway, aplicadas automaticamente em todas as chamadas.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tecnica icone={<Laptop />} titulo="IA local" texto={`${numero(t.local)} perguntas simples respondidas no próprio notebook, de graça.`} />
              <Tecnica icone={<Archive />} titulo="Cache de respostas" texto={`${numero(t.cache)} perguntas repetidas saíram do cache, na hora e sem custo.`} />
              <Tecnica icone={<Database />} titulo="Cache de prompt" texto="Instruções e históricos repetidos pagam cerca de 10% do preço na nuvem." />
              <Tecnica icone={<Scissors />} titulo="Resumo de conversas" texto="Conversas longas têm o começo resumido pela IA local, o que reduz os tokens enviados." />
            </CardContent>
          </Card>
          <p className="flex items-center gap-1.5 text-xs text-texto-suave"><Wallet className="size-3.5" /> Limites diários e regras: <code className="font-mono">soia economia</code> no terminal.</p>
        </>
      )}
    </Pagina>
  );
}

function Mini({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-texto-suave">{rotulo}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

function Tecnica({ icone, titulo, texto }: { icone: React.ReactNode; titulo: string; texto: string }) {
  return (
    <div className="rounded-lg bg-superficie-2/70 p-4">
      <p className="flex items-center gap-2 text-sm font-medium [&_svg]:size-4 [&_svg]:text-marca">{icone}{titulo}</p>
      <p className="mt-1.5 text-sm leading-6 text-texto-suave">{texto}</p>
    </div>
  );
}

function TabelaDias({ dias }: { dias: Dia[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <caption className="sr-only">Gasto e economia por dia</caption>
        <thead>
          <tr className="border-b text-left text-xs uppercase tracking-wide text-texto-suave">
            <th className="py-2 pr-4 font-medium">Dia</th>
            <th className="py-2 pr-4 text-right font-medium">Chamadas</th>
            <th className="py-2 pr-4 text-right font-medium">Sem custo</th>
            <th className="py-2 pr-4 text-right font-medium">Gasto</th>
            <th className="py-2 text-right font-medium">Economizado</th>
          </tr>
        </thead>
        <tbody className="divide-y tabular-nums">
          {[...dias].reverse().map((d) => (
            <tr key={d.dia}>
              <td className="py-2 pr-4">{diaCurto(d.dia)}</td>
              <td className="py-2 pr-4 text-right">{numero(d.chamadas)}</td>
              <td className="py-2 pr-4 text-right">{numero(d.local + d.cache)}</td>
              <td className="py-2 pr-4 text-right">{dolar(d.custo)}</td>
              <td className="py-2 text-right">{dolar(d.economia)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
