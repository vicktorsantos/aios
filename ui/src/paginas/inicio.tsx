import { ArrowRight, BatteryCharging, BatteryMedium, CheckCircle2, CircleAlert, Clock, Cpu, HardDrive, MemoryStick, Thermometer } from "lucide-react";
import type { Estado } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { dec, dolar, numero, pct, tokens } from "@/lib/utils";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { EstadoErro } from "@/components/estados";
import { Medidor } from "@/components/medidor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Dica } from "@/components/ui/tooltip";

export function Inicio() {
  const { dados: e, erro, carregando, recarregar } = useConsulta<Estado>("/api/estado", 5000);

  if (carregando && !e) return <Pagina><EsqueletoInicio /></Pagina>;
  if (!e) return <Pagina><EstadoErro mensagem={erro || "Erro desconhecido"} aoTentar={recarregar} /></Pagina>;

  const s = e.sistema;
  const rodando = e.agentes.filter((a) => a.estado === "active").length;
  const falhas = e.agentes.filter((a) => a.estado === "failed");
  const problemas = [
    !e.gateway.ativo && "o gateway de IA está fora do ar",
    !e.ia_local.ativa && "a IA local (Ollama) está parada",
    falhas.length > 0 && `${falhas.length} agente(s) com falha`,
    s.mem_pct >= 90 && "a memória está quase cheia",
  ].filter(Boolean) as string[];
  const t = e.uso.total_hoje;
  const semCusto = pct(t.local + t.cache, t.chamadas);
  const provs = Object.values(e.gateway.provedores || {});
  const conectadas = provs.filter((p) => p.configurado).length;

  return (
    <Pagina>
      <Cabecalho
        titulo={problemas.length ? "Atenção" : "Tudo funcionando"}
        descricao={
          problemas.length ? (
            <span className="inline-flex items-center gap-1.5 text-aviso"><CircleAlert className="size-4" /> Verifique: {problemas.join("; ")}.</span>
          ) : (
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-4 text-sucesso" />
              {rodando} de {e.agentes.length} agentes rodando · IA local {e.ia_local.ativa ? "ativa" : "parada"} · {conectadas} IA(s) na nuvem conectada(s)
            </span>
          )
        }
        acoes={<Button onClick={() => (location.hash = "#/conversar")}>Conversar com uma IA <ArrowRight /></Button>}
      />

      <section aria-labelledby="hoje">
        <Card>
          <CardHeader>
            <div>
              <CardTitle id="hoje">Uso de IA hoje</CardTitle>
              <CardDescription>Cada chamada passa pelo gateway do SOIA, que escolhe o caminho mais barato.</CardDescription>
            </div>
            <a href="#/economia" className="shrink-0 text-sm font-medium text-acao hover:underline">Ver economia</a>
          </CardHeader>
          <CardContent>
            {t.chamadas === 0 ? (
              <p className="rounded-lg bg-superficie-2 px-4 py-3 text-sm text-texto-suave">
                Nenhuma chamada de IA hoje. <a href="#/conversar" className="font-medium text-acao hover:underline">Faça a primeira pergunta</a>.
              </p>
            ) : (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
                <Numero rotulo="Gasto" valor={dolar(t.custo)} />
                <Numero rotulo="Economizado" valor={dolar(t.economia)} destaque />
                <Numero
                  rotulo="Chamadas sem custo"
                  valor={`${semCusto}%`}
                  dica={`${numero(t.local)} pela IA local e ${numero(t.cache)} pelo cache, de ${numero(t.chamadas)} chamadas`}
                />
                <Numero rotulo="Tokens" valor={`${tokens(t.tok_entrada)} → ${tokens(t.tok_saida)}`} dica="Tokens de entrada → tokens de saída" />
              </dl>
            )}
          </CardContent>
        </Card>
      </section>

      <section aria-label="Notebook" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metrica icone={<Cpu />} rotulo="Processador" valor={`${Math.round(s.cpu)}%`} medidor={s.cpu} />
        <Metrica icone={<MemoryStick />} rotulo="Memória" valor={`${dec(s.mem_usada_gb)} de ${dec(s.mem_total_gb)} GB`} medidor={s.mem_pct} />
        <Metrica icone={<HardDrive />} rotulo="Disco" valor={`${dec(s.disco_usado_gb, 0)} de ${dec(s.disco_total_gb, 0)} GB`} medidor={s.disco_pct} />
        {s.bateria !== null ? (
          <Metrica
            icone={s.na_tomada ? <BatteryCharging /> : <BatteryMedium />}
            rotulo={s.na_tomada ? "Bateria (na tomada)" : "Bateria"}
            valor={`${s.bateria}%`}
            extra={s.temperatura !== null ? `${s.temperatura} °C` : undefined}
          />
        ) : (
          <Metrica icone={<Thermometer />} rotulo="Temperatura" valor={s.temperatura !== null ? `${s.temperatura} °C` : "—"} extra={`ligado há ${dec(s.ligado_ha_h)} h`} />
        )}
      </section>

      <section aria-labelledby="servicos" className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle id="servicos">Serviços</CardTitle></CardHeader>
          <CardContent className="divide-y p-0">
            <Servico nome="Gateway de IA" ok={e.gateway.ativo} detalhe="economia de tokens e acesso a todas as IAs" />
            <Servico nome="IA local" ok={e.ia_local.ativa} detalhe={e.ia_local.modelos.join(", ") || "nenhum modelo baixado"} />
            <Servico nome="IAs na nuvem" ok={conectadas > 0} detalhe={conectadas ? `${conectadas} conectada(s)` : "nenhuma chave configurada"} aviso />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Agentes</CardTitle>
            <a href="#/agentes" className="text-sm font-medium text-acao hover:underline">Gerenciar</a>
          </CardHeader>
          <CardContent className="divide-y p-0">
            {e.agentes.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-texto-suave">Nenhum agente criado ainda.</p>
            ) : (
              e.agentes.slice(0, 5).map((a) => (
                <div key={a.nome} className="flex items-center justify-between px-5 py-3 text-sm">
                  <span className="font-medium">{a.nome}</span>
                  <EstadoAgente estado={a.estado} />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>
      <p className="flex items-center gap-1.5 text-xs text-texto-suave"><Clock className="size-3.5" /> Atualiza a cada 5 segundos · ligado há {dec(s.ligado_ha_h)} h</p>
    </Pagina>
  );
}

export function EstadoAgente({ estado }: { estado: string }) {
  if (estado === "active") return <Badge tom="sucesso"><span className="size-1.5 rounded-full bg-current" />Rodando</Badge>;
  if (estado === "failed") return <Badge tom="perigo"><CircleAlert />Com falha</Badge>;
  if (estado === "activating") return <Badge tom="aviso">Iniciando</Badge>;
  return <Badge>Parado</Badge>;
}

function Numero({ rotulo, valor, destaque, dica }: { rotulo: string; valor: string; destaque?: boolean; dica?: string }) {
  const r = <dt className="text-sm text-texto-suave">{rotulo}</dt>;
  return (
    <div>
      {dica ? <Dica texto={dica}><dt tabIndex={0} className="w-fit cursor-help text-sm text-texto-suave underline decoration-dotted underline-offset-4">{rotulo}</dt></Dica> : r}
      <dd className={`mt-1 font-display text-xl font-extrabold sm:text-2xl tabular-nums tracking-tight ${destaque ? "text-[var(--serie-economia)]" : ""}`}>{valor}</dd>
    </div>
  );
}

function Metrica({ icone, rotulo, valor, medidor, extra }: { icone: React.ReactNode; rotulo: string; valor: string; medidor?: number; extra?: string }) {
  return (
    <Card className="p-4">
      <p className="flex items-center gap-2 text-sm text-texto-suave [&_svg]:size-4">{icone}{rotulo}</p>
      <p className="mt-2 text-lg font-semibold tabular-nums">{valor}</p>
      {medidor !== undefined ? <Medidor valor={medidor} rotulo={rotulo} /> : extra ? <p className="mt-1 text-xs text-texto-suave">{extra}</p> : null}
    </Card>
  );
}

function Servico({ nome, ok, detalhe, aviso }: { nome: string; ok: boolean; detalhe: string; aviso?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
      <div className="min-w-0">
        <p className="font-medium">{nome}</p>
        <p className="truncate text-texto-suave">{detalhe}</p>
      </div>
      {ok ? <Badge tom="sucesso"><CheckCircle2 />Ok</Badge> : <Badge tom={aviso ? "aviso" : "perigo"}><CircleAlert />{aviso ? "Opcional" : "Parado"}</Badge>}
    </div>
  );
}

function EsqueletoInicio() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-36 w-full rounded-xl" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
      <div className="grid gap-3 lg:grid-cols-2"><Skeleton className="h-48 rounded-xl" /><Skeleton className="h-48 rounded-xl" /></div>
    </div>
  );
}
