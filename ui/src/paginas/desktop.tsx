import * as React from "react";
import { AppWindow, BatteryCharging, Files, Globe, MessageSquare, Monitor, Settings, Terminal, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";

const ATALHOS = [
  { id: "arquivos", nome: "Arquivos", icone: Files, rota: "#/devlab", cor: "bg-blue-500/20 text-blue-300" },
  { id: "conversar", nome: "CIA", icone: MessageSquare, rota: "#/conversar", cor: "bg-emerald-500/20 text-emerald-300" },
  { id: "navegador", nome: "Navegador", icone: Globe, rota: "#/apps", cor: "bg-violet-500/20 text-violet-300" },
  { id: "terminal", nome: "Terminal", icone: Terminal, rota: "#/testlab", cor: "bg-slate-500/40 text-slate-200" },
  { id: "configuracoes", nome: "Configurações", icone: Settings, rota: "#/configuracoes", cor: "bg-orange-500/20 text-orange-300" },
];

export function Desktop() {
  const [agora, setAgora] = React.useState(new Date());
  React.useEffect(() => { const id = window.setInterval(() => setAgora(new Date()), 1000); return () => window.clearInterval(id); }, []);
  return <div className="relative min-h-dvh overflow-hidden bg-[#101b31] text-white">
    <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_20%,#29486b_0,transparent_38%),radial-gradient(circle_at_90%_80%,#493147_0,transparent_35%),linear-gradient(135deg,#0d172a,#17263f)]" />
    <header className="relative z-10 flex h-11 items-center justify-between border-b border-white/10 bg-black/20 px-5 text-xs backdrop-blur-xl">
      <div className="flex items-center gap-4"><span className="font-semibold tracking-wide">SOIA</span><span className="text-white/60">Área de trabalho</span></div>
      <div className="flex items-center gap-4 text-white/80"><span className="hidden sm:inline">{agora.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" })}</span><span>{agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span><Wifi className="size-4" /><BatteryCharging className="size-4" /></div>
    </header>
    <main className="relative z-10 mx-auto flex min-h-[calc(100dvh-44px)] max-w-6xl flex-col px-8 pb-28 pt-10">
      <div className="flex items-center gap-3"><div className="grid size-12 place-items-center rounded-2xl bg-orange-300/20 text-orange-200"><Monitor /></div><div><h1 className="font-display text-3xl font-extrabold">Bem-vindo ao SOIA</h1><p className="text-sm text-white/65">Seu ambiente de trabalho inteligente e local.</p></div></div>
      <div className="mt-12 grid max-w-2xl grid-cols-2 gap-7 sm:grid-cols-3 md:grid-cols-5">
        {ATALHOS.map((a) => <a key={a.id} href={a.rota} className="group flex flex-col items-center gap-2 rounded-2xl p-3 transition hover:bg-white/10"><span className={cn("grid size-16 place-items-center rounded-2xl shadow-lg ring-1 ring-white/10 transition group-hover:scale-105", a.cor)}><a.icone className="size-8" /></span><span className="text-sm text-white/90">{a.nome}</span></a>)}
      </div>
      <div className="mt-auto flex justify-center"><nav className="flex items-center gap-2 rounded-3xl border border-white/15 bg-black/25 px-3 py-2 shadow-2xl backdrop-blur-2xl">{ATALHOS.map((a) => <a key={a.id} href={a.rota} title={a.nome} className="grid size-12 place-items-center rounded-2xl text-white/80 transition hover:-translate-y-1 hover:bg-white/15"><a.icone className="size-6" /></a>)}<span className="mx-1 h-8 w-px bg-white/20" /><a href="#/apps" title="Todos os aplicativos" className="grid size-12 place-items-center rounded-2xl text-white/80 transition hover:-translate-y-1 hover:bg-white/15"><AppWindow className="size-6" /></a></nav></div>
    </main>
  </div>;
}
