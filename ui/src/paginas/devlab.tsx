import * as React from "react";
import { Code2, FolderOpen, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { criarProjeto, gravarArquivoProjeto, listarArquivosProjeto, lerArquivoProjeto, type Projeto } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { EstadoErro, EstadoVazio } from "@/components/estados";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export function DevLab() {
  const projetos = useConsulta<{ projetos: Projeto[] }>("/api/devlab/projetos", 30000);
  const [nome, setNome] = React.useState("");
  const [projeto, setProjeto] = React.useState<string | null>(null);
  const [arquivos, setArquivos] = React.useState<string[]>([]);
  const [arquivo, setArquivo] = React.useState<string | null>(null);
  const [conteudo, setConteudo] = React.useState("");
  const [salvando, setSalvando] = React.useState(false);

  async function abrir(nomeProjeto: string) {
    setProjeto(nomeProjeto); setArquivo(null); setConteudo("");
    try { setArquivos((await listarArquivosProjeto(nomeProjeto)).arquivos); } catch (e) { toast.error("Não consegui listar os arquivos", { description: (e as Error).message }); }
  }
  async function abrirArquivo(caminho: string) {
    if (!projeto) return;
    try { const d = await lerArquivoProjeto(projeto, caminho); setArquivo(d.caminho); setConteudo(d.conteudo); } catch (e) { toast.error("Não consegui abrir o arquivo", { description: (e as Error).message }); }
  }
  async function criar() {
    if (!nome.trim()) return;
    try { const d = await criarProjeto(nome.trim().toLowerCase()); setNome(""); await projetos.recarregar(); await abrir(d.nome); toast.success("Projeto criado"); } catch (e) { toast.error("Não consegui criar o projeto", { description: (e as Error).message }); }
  }
  async function salvar() {
    if (!projeto || !arquivo) return;
    setSalvando(true); try { await gravarArquivoProjeto(projeto, arquivo, conteudo); toast.success("Arquivo salvo"); } catch (e) { toast.error("Não consegui salvar", { description: (e as Error).message }); } finally { setSalvando(false); }
  }

  return <Pagina larga>
    <Cabecalho titulo="DevLab" descricao="Workspace local para projetos e arquivos textuais do SOIA." />
    <div className="grid gap-4 lg:grid-cols-[240px_220px_minmax(0,1fr)]">
      <Card className="h-fit"><CardHeader><CardTitle>Projetos</CardTitle></CardHeader><CardContent className="space-y-2"><div className="flex gap-2"><Input value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => e.key === "Enter" && criar()} placeholder="novo-projeto" aria-label="Nome do projeto" /><Button tamanho="icone" onClick={criar} aria-label="Criar projeto"><Plus /></Button></div>{projetos.dados?.projetos.map((p) => <button key={p.nome} onClick={() => abrir(p.nome)} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${p.nome === projeto ? "bg-superficie-2 font-medium" : "text-texto-suave hover:bg-superficie-2"}`}><Code2 className="size-4" />{p.nome}</button>)}{!projetos.carregando && !projetos.dados?.projetos.length && <EstadoVazio titulo="Nenhum projeto">Crie o primeiro projeto acima.</EstadoVazio>}</CardContent></Card>
      <Card className="h-fit"><CardHeader><CardTitle>Arquivos</CardTitle></CardHeader><CardContent className="space-y-1">{projeto ? arquivos.map((c) => <button key={c} onClick={() => abrirArquivo(c)} className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs ${c === arquivo ? "bg-creme text-texto" : "text-texto-suave hover:bg-superficie-2"}`}><FolderOpen className="size-3.5" />{c}</button>) : <p className="text-sm text-texto-suave">Escolha um projeto.</p>}</CardContent></Card>
      <Card className="min-h-[520px]"><CardHeader><div className="flex w-full items-center justify-between gap-3"><CardTitle>{arquivo || "Editor de arquivo"}</CardTitle>{arquivo && <Button tamanho="pequeno" onClick={salvar} disabled={salvando}><Save />{salvando ? "Salvando…" : "Salvar"}</Button>}</div></CardHeader><CardContent>{arquivo ? <textarea value={conteudo} onChange={(e) => setConteudo(e.target.value)} className="min-h-[440px] w-full resize-y rounded-lg border bg-superficie-2/40 p-3 font-mono text-sm leading-6 outline-none focus-visible:border-marca focus-visible:ring-2 focus-visible:ring-marca/25" spellCheck={false} aria-label={`Editando ${arquivo}`} /> : <div className="grid min-h-[440px] place-items-center text-center text-sm text-texto-suave"><div><Code2 className="mx-auto mb-3 size-8 text-marca" /><p>Selecione um arquivo textual para editar.</p><p className="mt-1 text-xs">O DevLab bloqueia caminhos fora do projeto e arquivos binários.</p></div></div>}</CardContent></Card>
    </div>
    {projetos.erro && <EstadoErro mensagem={projetos.erro} aoTentar={projetos.recarregar} />}
  </Pagina>;
}
