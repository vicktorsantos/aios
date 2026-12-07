import * as React from "react";
import { Toaster } from "sonner";
import { api, type Estado } from "./lib/api";
import { useRota, useTema } from "./lib/hooks";
import { Estrutura } from "./components/estrutura";
import { Caramelo } from "./components/caramelo";
import { TooltipProvider } from "./components/ui/tooltip";
import { Login } from "./paginas/login";
import { Inicio } from "./paginas/inicio";
import { Conversar } from "./paginas/conversar";
import { Agentes } from "./paginas/agentes";
import { IAs } from "./paginas/ias";
import { Economia } from "./paginas/economia";
import { Modulos } from "./paginas/modulos";
import { Office } from "./paginas/office";
import { DevLab } from "./paginas/devlab";
import { TestLab } from "./paginas/testlab";
import { Studio } from "./paginas/studio";
import { Publisher } from "./paginas/publisher";
import { Desktop } from "./paginas/desktop";
import { Apps } from "./paginas/apps";
import { Configuracoes } from "./paginas/configuracoes";
import { Core } from "./paginas/core";

// overlay de desenvolvimento (agentation): só existe no `npm run dev`
const FerramentasDev = import.meta.env.DEV ? React.lazy(() => import("./ferramentas-dev")) : () => null;

const TITULOS: Record<string, string> = { desktop: "Área de trabalho", inicio: "Início", conversar: "Conversar", agentes: "Agentes", ias: "IAs", economia: "Economia", modulos: "Módulos", apps: "Aplicativos", core: "SOIA Core", configuracoes: "Configurações", office: "Office AI", devlab: "DevLab", testlab: "TestLab", studio: "Studio", publisher: "Publisher" };

export default function App() {
  const rota = useRota();
  const tema = useTema();
  const [sessao, setSessao] = React.useState<"verificando" | "fora" | "dentro">("verificando");
  const [gateway, setGateway] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    api("/api/eu").then(() => setSessao("dentro")).catch(() => setSessao("fora"));
    const expirou = () => setSessao("fora");
    window.addEventListener("soia:sessao-expirada", expirou);
    return () => window.removeEventListener("soia:sessao-expirada", expirou);
  }, []);

  // estado do gateway para o indicador da barra lateral (leve, a cada 30 s)
  React.useEffect(() => {
    if (sessao !== "dentro") return;
    const f = () => api<Estado>("/api/estado").then((e) => setGateway(e.gateway.ativo)).catch(() => setGateway(null));
    f();
    const id = window.setInterval(f, 30000);
    return () => window.clearInterval(id);
  }, [sessao]);

  React.useEffect(() => {
    document.title = sessao === "dentro" ? `${TITULOS[rota] || "SOIA"} · SOIA` : "SOIA";
  }, [rota, sessao]);

  async function sair() {
    await api("/api/logout", { method: "POST" }).catch(() => undefined);
    setSessao("fora");
  }

  let conteudo: React.ReactNode;
  if (sessao === "verificando") {
    conteudo = (
      <div className="grid min-h-dvh place-items-center" role="status" aria-label="Carregando">
        <Caramelo tamanho={64} decorativo className="animate-pulse motion-reduce:animate-none" />
      </div>
    );
  } else if (sessao === "fora") {
    conteudo = <Login aoEntrar={() => setSessao("dentro")} />;
  } else {
    const Pagina = { desktop: Desktop, inicio: Inicio, conversar: Conversar, agentes: Agentes, ias: IAs, economia: Economia, modulos: Modulos, apps: Apps, core: Core, configuracoes: Configuracoes, office: Office, devlab: DevLab, testlab: TestLab, studio: Studio, publisher: Publisher }[rota] || Inicio;
    conteudo = rota === "desktop" ? <Desktop /> : (
      <Estrutura rota={rota in TITULOS ? rota : "inicio"} escuro={tema.escuro} aoTema={tema.alternar} aoSair={sair} gatewayAtivo={gateway}>
        <Pagina key={rota} />
      </Estrutura>
    );
  }

  return (
    <TooltipProvider>
      {conteudo}
      <Toaster position="bottom-right" theme={tema.escuro ? "dark" : "light"} richColors closeButton offset={{ bottom: 88, right: 16 }} mobileOffset={{ bottom: 84 }} />
      <React.Suspense fallback={null}><FerramentasDev /></React.Suspense>
    </TooltipProvider>
  );
}
