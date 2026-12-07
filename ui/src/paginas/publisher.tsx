import * as React from "react";
import { CheckCircle2, Send } from "lucide-react";
import { toast } from "sonner";
import { criarDraftPublisher, publisherStatus, type PublisherDraft } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";

export function Publisher() {
  const { dados, recarregar } = useConsulta<Awaited<ReturnType<typeof publisherStatus>>>("/api/publisher");
  const [plataforma, setPlataforma] = React.useState("youtube"); const [titulo, setTitulo] = React.useState(""); const [descricao, setDescricao] = React.useState("");
  async function criar() { try { await criarDraftPublisher({ plataforma, titulo, descricao }); setTitulo(""); setDescricao(""); await recarregar(); toast.success("Rascunho salvo"); } catch (e) { toast.error("Não consegui salvar", { description: (e as Error).message }); } }
  return <Pagina><Cabecalho titulo="Publisher" descricao="Prepare publicações sem enviar nada até autenticar e confirmar a plataforma." /><Card><CardHeader><CardTitle className="flex items-center gap-2"><Send className="size-5 text-marca" />Novo rascunho</CardTitle></CardHeader><CardContent className="space-y-3"><select value={plataforma} onChange={(e) => setPlataforma(e.target.value)} className="h-11 w-full rounded-lg border bg-superficie px-3 text-sm"><option value="youtube">YouTube</option><option value="tiktok">TikTok</option><option value="kwai">Kwai</option></select><Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título da publicação" /><Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Descrição, tags e instruções…" /><Button onClick={criar} disabled={!titulo.trim()}>Salvar rascunho</Button><p className="text-xs text-texto-suave">As plataformas estão sem autenticação neste SOIA. O rascunho é local e não é publicado automaticamente.</p></CardContent></Card><Card className="mt-4"><CardHeader><CardTitle>Rascunhos</CardTitle></CardHeader><CardContent className="divide-y">{(dados?.rascunhos as PublisherDraft[] | undefined)?.map((d) => <div key={d.id} className="flex items-center justify-between py-3 text-sm"><span>{d.titulo}</span><Badge><CheckCircle2 />{d.plataforma} · {d.estado}</Badge></div>)}</CardContent></Card></Pagina>;
}
