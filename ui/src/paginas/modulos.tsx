import { Boxes, CheckCircle2, CircleAlert, Code2, FileText, FlaskConical, Film, Globe2, LockKeyhole } from "lucide-react";
import type { Modulo, Modulos as ModulosDados } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { EstadoErro } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const ICONES: Record<string, typeof Boxes> = { core: LockKeyhole, cia: Globe2, devlab: Code2, testlab: FlaskConical, office: FileText, studio: Film, publisher: Boxes };

export function Modulos() {
  const { dados, erro, carregando, recarregar } = useConsulta<ModulosDados>("/api/modulos", 30000);
  if (carregando && !dados) return <Pagina><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-48 rounded-xl" />)}</div></Pagina>;
  if (!dados) return <Pagina><EstadoErro mensagem={erro || "Não consegui carregar os módulos."} aoTentar={recarregar} /></Pagina>;
  const prontos = dados.modulos.filter((m) => m.estado === "pronto").length;
  return (
    <Pagina larga>
      <Cabecalho titulo="Módulos do SOIA" descricao={`${prontos} de ${dados.modulos.length} módulos prontos nesta máquina. O estado é detectado pelas ferramentas instaladas.`} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {dados.modulos.map((modulo) => <ModuloCard key={modulo.id} modulo={modulo} />)}
      </div>
      <Card>
        <CardHeader><CardTitle>Princípios de operação</CardTitle></CardHeader>
        <CardContent className="grid gap-3 text-sm text-texto-suave md:grid-cols-3">
          <p><LockKeyhole className="mb-2 size-5 text-marca" />Chaves permanecem no gateway e ações administrativas exigem autenticação.</p>
          <p><CheckCircle2 className="mb-2 size-5 text-sucesso" />O modo local continua disponível quando a nuvem está sem chave ou sem conexão.</p>
          <p><Boxes className="mb-2 size-5 text-marca" />Cada módulo evolui de forma independente, com testes e validação antes da ISO.</p>
        </CardContent>
      </Card>
    </Pagina>
  );
}

function ModuloCard({ modulo }: { modulo: Modulo }) {
  const Icone = ICONES[modulo.id] || Boxes;
  const selo = modulo.estado === "pronto" ? <Badge tom="sucesso"><CheckCircle2 />Pronto</Badge> : modulo.estado === "parcial" ? <Badge tom="aviso"><CircleAlert />Parcial</Badge> : <Badge>Planejado</Badge>;
  return (
    <Card className="flex min-h-48 flex-col">
      <CardHeader><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-creme text-marca"><Icone className="size-5" /></span><CardTitle>{modulo.nome}</CardTitle></div>{selo}</CardHeader>
      <CardContent className="flex flex-1 flex-col"><CardDescription className="mt-0 leading-6">{modulo.descricao}</CardDescription><ul className="mt-auto space-y-1.5 pt-4 text-xs text-texto-suave">{modulo.recursos.map((recurso) => <li key={recurso} className="flex items-center gap-2"><span className="size-1.5 rounded-full bg-marca/60" />{recurso}</li>)}</ul>{modulo.id === "office" && <a href="#/office" className="mt-4 text-sm font-medium text-acao hover:underline">Abrir editor Office AI →</a>}{modulo.id === "devlab" && <a href="#/devlab" className="mt-4 text-sm font-medium text-acao hover:underline">Abrir workspace DevLab →</a>}{modulo.id === "testlab" && <a href="#/testlab" className="mt-4 text-sm font-medium text-acao hover:underline">Abrir TestLab →</a>}{modulo.id === "studio" && <a href="#/studio" className="mt-4 text-sm font-medium text-acao hover:underline">Abrir Studio →</a>}{modulo.id === "publisher" && <a href="#/publisher" className="mt-4 text-sm font-medium text-acao hover:underline">Abrir Publisher →</a>}</CardContent>
    </Card>
  );
}
