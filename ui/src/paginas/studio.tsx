import * as React from "react";
import { Film, Info } from "lucide-react";
import { studioInfo, studioOperar, studioStatus } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function Studio() {
  const { dados } = useConsulta<Awaited<ReturnType<typeof studioStatus>>>("/api/studio", 30000);
  const [metadados, setMetadados] = React.useState<Record<string, unknown> | null>(null);
  const [processando, setProcessando] = React.useState<string | null>(null);
  async function info(arquivo: string) { try { setMetadados(await studioInfo(arquivo)); } catch { setMetadados({ erro: "Não consegui ler os metadados" }); } }
  async function operar(operacao: string, arquivo: string) { setProcessando(`${operacao}:${arquivo}`); try { await studioOperar(operacao, arquivo); setMetadados({ ok: true, operacao, mensagem: "Arquivo gerado na pasta de mídia" }); } catch (e) { setMetadados({ erro: (e as Error).message }); } finally { setProcessando(null); } }
  return <Pagina><Cabecalho titulo="Studio" descricao="Inventário de mídia, dublagem e preparação para processamento com FFmpeg." /><Card><CardHeader><CardTitle className="flex items-center gap-2"><Film className="size-5 text-marca" />Ferramentas <Badge tom={dados?.ffmpeg ? "sucesso" : "aviso"}>FFmpeg {dados?.ffmpeg ? "disponível" : "ausente"}</Badge></CardTitle></CardHeader><CardContent><p className="mb-4 text-sm text-texto-suave">Coloque arquivos na pasta de mídia do SOIA para inspecionar e processar.</p>{dados?.arquivos.length ? <div className="divide-y">{dados.arquivos.map((a) => <div key={a.nome} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span>{a.nome}</span><div className="flex gap-3"><button className="text-acao hover:underline" onClick={() => info(a.nome)}><Info className="mr-1 inline size-4" />Metadados</button><button className="text-acao hover:underline disabled:opacity-50" disabled={!!processando} onClick={() => operar("thumbnail", a.nome)}>Thumbnail</button><button className="text-acao hover:underline disabled:opacity-50" disabled={!!processando} onClick={() => operar("normalizar-audio", a.nome)}>Normalizar áudio</button></div></div>)}</div> : <p className="rounded-lg bg-superficie-2 p-4 text-sm text-texto-suave">Nenhuma mídia encontrada ainda.</p>}{metadados && <pre className="mt-4 max-h-80 overflow-auto rounded-lg bg-tinta p-4 text-xs text-[#e6edf5]">{JSON.stringify(metadados, null, 2)}</pre>}</CardContent></Card></Pagina>;
}
