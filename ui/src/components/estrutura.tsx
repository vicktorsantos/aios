import * as React from "react";
import { AppWindow, Bot, Boxes, Cpu, LayoutDashboard, LogOut, MessageSquare, Moon, Monitor, PiggyBank, Settings, ShieldCheck, Sun } from "lucide-react";
import soiaTinta from "@/assets/soia-tinta.png";
import soiaCreme from "@/assets/soia-creme.png";
import { Caramelo } from "./caramelo";
import { Dica } from "./ui/tooltip";
import { cn } from "@/lib/utils";

export const PAGINAS = [
  { id: "desktop", rotulo: "Área de trabalho", icone: Monitor },
  { id: "inicio", rotulo: "Início", icone: LayoutDashboard },
  { id: "conversar", rotulo: "Conversar", icone: MessageSquare },
  { id: "agentes", rotulo: "Agentes", icone: Bot },
  { id: "ias", rotulo: "IAs", icone: Cpu },
  { id: "economia", rotulo: "Economia", icone: PiggyBank },
  { id: "modulos", rotulo: "Módulos", icone: Boxes },
  { id: "apps", rotulo: "Aplicativos", icone: AppWindow },
  { id: "core", rotulo: "SOIA Core", icone: ShieldCheck },
  { id: "configuracoes", rotulo: "Configurações", icone: Settings },
] as const;

export function Marca({ compacta = false }: { compacta?: boolean }) {
  return (
    <a href="#/" className="flex items-center gap-2.5 rounded-lg" aria-label="SOIA - início">
      <Caramelo tamanho={compacta ? 32 : 36} decorativo />
      <img src={soiaTinta} alt="" className="h-[18px] w-auto dark:hidden" />
      <img src={soiaCreme} alt="" className="hidden h-[18px] w-auto dark:block" />
    </a>
  );
}

export function Estrutura({
  rota, escuro, aoTema, aoSair, gatewayAtivo, children,
}: {
  rota: string; escuro: boolean; aoTema: () => void; aoSair: () => void; gatewayAtivo: boolean | null; children: React.ReactNode;
}) {
  const TemaIcone = escuro ? Sun : Moon;
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[240px_1fr]">
      {/* barra lateral (desktop) */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-superficie px-3 py-5 md:flex">
        <div className="px-2"><Marca /></div>
      <nav aria-label="Principal" className="mt-8 flex flex-col gap-0.5">
          {PAGINAS.map((p) => {
            const ativa = rota === p.id;
            return (
              <a
                key={p.id}
                href={`#/${p.id === "inicio" ? "" : p.id}`}
                aria-current={ativa ? "page" : undefined}
                className={cn(
                  "relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150",
                  ativa ? "bg-superficie-2 font-medium text-texto" : "text-texto-suave hover:bg-superficie-2/70 hover:text-texto",
                )}
              >
                {ativa && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-marca" />}
                <p.icone className="size-[18px]" aria-hidden />
                {p.rotulo}
              </a>
            );
          })}
        </nav>
        <div className="mt-auto space-y-1 border-t pt-4">
          <StatusGateway ativo={gatewayAtivo} />
          <button onClick={aoTema} className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-texto-suave hover:bg-superficie-2 hover:text-texto">
            <TemaIcone className="size-[18px]" aria-hidden /> {escuro ? "Tema claro" : "Tema escuro"}
          </button>
          <button onClick={aoSair} className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-texto-suave hover:bg-superficie-2 hover:text-texto">
            <LogOut className="size-[18px]" aria-hidden /> Sair
          </button>
        </div>
      </aside>

      {/* topo (celular) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-superficie/90 px-4 backdrop-blur md:hidden">
        <Marca compacta />
        <div className="flex items-center gap-1">
          <Dica texto={escuro ? "Tema claro" : "Tema escuro"}>
            <button onClick={aoTema} aria-label={escuro ? "Usar tema claro" : "Usar tema escuro"} className="grid size-10 place-items-center rounded-lg text-texto-suave hover:bg-superficie-2">
              <TemaIcone className="size-5" />
            </button>
          </Dica>
          <button onClick={aoSair} aria-label="Sair" className="grid size-10 place-items-center rounded-lg text-texto-suave hover:bg-superficie-2">
            <LogOut className="size-5" />
          </button>
        </div>
      </header>

      <main className="min-w-0 overflow-x-clip pb-24 md:pb-0">{children}</main>

      {/* abas inferiores (celular) */}
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {PAGINAS.map((p) => {
          const ativa = rota === p.id;
          return (
            <a
              key={p.id}
              href={`#/${p.id === "inicio" ? "" : p.id}`}
              aria-current={ativa ? "page" : undefined}
              className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px]", ativa ? "font-medium text-texto" : "text-texto-suave")}
            >
              <p.icone className={cn("size-5", ativa && "text-marca")} aria-hidden />
              {p.rotulo}
            </a>
          );
        })}
      </nav>
    </div>
  );
}

function StatusGateway({ ativo }: { ativo: boolean | null }) {
  if (ativo === null) return null;
  return (
    <p className="flex items-center gap-2 px-3 pb-2 text-xs text-texto-suave">
      <span className={cn("size-2 rounded-full", ativo ? "bg-sucesso" : "bg-perigo")} aria-hidden />
      {ativo ? "Gateway de IA ativo" : "Gateway de IA fora do ar"}
    </p>
  );
}

export function Cabecalho({ titulo, descricao, acoes }: { titulo: string; descricao?: React.ReactNode; acoes?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-[28px]">{titulo}</h1>
        {descricao ? <p className="mt-1.5 text-[15px] text-texto-suave">{descricao}</p> : null}
      </div>
      {acoes ? <div className="flex shrink-0 gap-2">{acoes}</div> : null}
    </div>
  );
}

export function Pagina({ children, larga = false }: { children: React.ReactNode; larga?: boolean }) {
  return <div className={cn("mx-auto w-full space-y-6 px-4 py-6 sm:px-6 md:py-8 lg:px-10", larga ? "max-w-[1400px]" : "max-w-6xl")}>{children}</div>;
}
