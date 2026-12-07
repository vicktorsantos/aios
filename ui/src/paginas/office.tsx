import * as React from "react";
import { Clipboard, Download, FileText, LoaderCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { conversar, exportarDocumento, salvarDocumento } from "@/lib/api";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";

const CHAVE = "soia-office-documento";
const INSTRUCAO = "Você é o editor Office AI do SOIA. Trabalhe exclusivamente sobre o texto enviado. Não invente fatos. Retorne apenas o texto revisado ou o resultado solicitado, em português do Brasil.";

export function Office() {
  const [titulo, setTitulo] = React.useState("Meu documento");
  const [texto, setTexto] = React.useState("");
  const [agindo, setAgindo] = React.useState(false);
  const [documentoId, setDocumentoId] = React.useState<string | undefined>();
  const controle = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE) || "null");
      if (salvo?.titulo) setTitulo(salvo.titulo);
      if (salvo?.texto) setTexto(salvo.texto);
    } catch { /* armazenamento opcional */ }
  }, []);

  React.useEffect(() => {
    try { localStorage.setItem(CHAVE, JSON.stringify({ titulo, texto })); } catch { /* armazenamento opcional */ }
  }, [titulo, texto]);

  async function acao(tipo: "revisar" | "resumir" | "melhorar") {
    if (!texto.trim() || agindo) return;
    const pedidos = {
      revisar: "Revise ortografia, gramática, clareza e pontuação. Preserve o sentido.",
      resumir: "Resuma o texto em tópicos objetivos, mantendo decisões, números e prazos.",
      melhorar: "Reescreva o texto para ficar mais claro, profissional e bem estruturado. Preserve os fatos.",
    };
    const ctl = new AbortController();
    controle.current = ctl;
    let saida = "";
    setAgindo(true);
    try {
      await conversar({ model: "auto", system: INSTRUCAO, messages: [{ role: "user", content: `${pedidos[tipo]}\n\nTEXTO:\n${texto}` }] }, (p) => { saida += p; setTexto(saida); }, ctl.signal);
      toast.success("Documento atualizado");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error("Não consegui editar o documento", { description: (e as Error).message });
    } finally {
      setAgindo(false);
      controle.current = null;
    }
  }

  async function copiar() {
    await navigator.clipboard?.writeText(texto);
    toast.success("Texto copiado");
  }

  async function exportar(formato: "txt" | "md" | "docx" | "pdf") {
    try {
      const blob = await exportarDocumento({ titulo, texto, formato });
      const url = URL.createObjectURL(blob); const a = document.createElement("a");
      a.href = url; a.download = `${titulo.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "") || "documento-soia"}.${formato}`; a.click(); URL.revokeObjectURL(url);
      toast.success(`Arquivo .${formato} exportado`);
    } catch (e) { toast.error("Não consegui exportar", { description: (e as Error).message }); }
  }

  async function salvar() {
    try { const d = await salvarDocumento({ id: documentoId, titulo, texto }); setDocumentoId(d.id); toast.success("Documento salvo no SOIA"); }
    catch (e) { toast.error("Não consegui salvar", { description: (e as Error).message }); }
  }

  return (
    <Pagina larga>
      <Cabecalho titulo="Office AI" descricao="Rascunhe, revise e estruture documentos usando o gateway do SOIA." acoes={<><Button variante="secundario" onClick={salvar} disabled={!texto}><FileText /> Salvar</Button><Button variante="secundario" onClick={copiar} disabled={!texto}><Clipboard /> Copiar</Button></>} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Card>
          <CardHeader><div className="flex w-full items-center gap-3"><FileText className="size-5 text-marca" /><input value={titulo} onChange={(e) => setTitulo(e.target.value)} className="min-w-0 flex-1 bg-transparent text-lg font-semibold outline-none" aria-label="Título do documento" /></div></CardHeader>
          <CardContent><Textarea value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Comece a escrever seu documento…" className="min-h-[55dvh] resize-y leading-7" aria-label="Texto do documento" /></CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader><CardTitle><span className="flex items-center gap-2"><Sparkles className="size-4 text-marca" />Ações com IA</span></CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <Button className="w-full justify-start" variante="secundario" onClick={() => acao("revisar")} disabled={agindo || !texto.trim()}>{agindo ? <LoaderCircle className="animate-spin" /> : <Sparkles />} Revisar texto</Button>
            <Button className="w-full justify-start" variante="secundario" onClick={() => acao("melhorar")} disabled={agindo || !texto.trim()}><Sparkles /> Melhorar clareza</Button>
            <Button className="w-full justify-start" variante="secundario" onClick={() => acao("resumir")} disabled={agindo || !texto.trim()}><Sparkles /> Resumir em tópicos</Button>
            {agindo && <Button className="w-full" variante="secundario" onClick={() => controle.current?.abort()}>Parar</Button>}
            <div className="border-t pt-3"><p className="mb-2 flex items-center gap-2 text-xs font-medium text-texto-suave"><Download className="size-3.5" />Exportar arquivo</p><div className="grid grid-cols-2 gap-2">{(["md", "txt", "docx", "pdf"] as const).map((formato) => <Button key={formato} tamanho="pequeno" variante="secundario" onClick={() => exportar(formato)} disabled={agindo || !texto.trim()}>.{formato}</Button>)}</div></div>
            <p className="pt-3 text-xs leading-5 text-texto-suave">O rascunho é salvo localmente neste perfil. O texto só é enviado ao gateway quando você aciona uma ação.</p>
          </CardContent>
        </Card>
      </div>
    </Pagina>
  );
}
