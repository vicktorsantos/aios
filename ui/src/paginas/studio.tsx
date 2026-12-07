import * as React from "react";
import { Film, Info } from "lucide-react";
import { studioInfo, studioStatus } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function Studio() {
  const { dados } = useConsulta<Awaited<ReturnType<typeof studioStatus>>>("/api/studio", 30000);
  const [metadados, setMetadados] = React.useState<Record<string, unknown> | null>(null);
  async function info(arquivo: string) { try { setMetadados(await studioInfo(arquivo)); } catch { setMetadados({ erro: "Não consegui ler os metadados" }); } }
  return <Pagina><Cabecalho titulo="Studio" descricao="Inventário de mídia e preparação para processamento com FFmpeg." /><Card><CardHeader><CardTitle className="flex items-center gap-2"><Film className="size-5 text-marca" />Ferramentas <Badge tom={dados?.ffmpeg ? "sucesso" : "aviso"}>FFmpeg {dados?.ffmpeg ? "disponível" : "ausente"}</Badge></CardTitle></CardHeader><CardContent><p className="mb-4 text-sm text-texto-suave">Coloque arquivos na pasta de mídia do SOIA para inspecionar duração, streams e formato.</p>{dados?.arquivos.length ? <div className="divide-y">{dados.arquivos.map((a) => <div key={a.nome} className="flex items-center justify-between py-3 text-sm"><span>{a.nome}</span><button className="flex items-center gap-1 text-acao hover:underline" onClick={() => info(a.nome)}><Info className="size-4" />Metadados</button></div>)}</div> : <p className="rounded-lg bg-superficie-2 p-4 text-sm text-texto-suave">Nenhuma mídia encontrada ainda.</p>}{metadados && <pre className="mt-4 max-h-80 overflow-auto rounded-lg bg-tinta p-4 text-xs text-[#e6edf5]">{JSON.stringify(metadados, null, 2)}</pre>}</CardContent></Card></Pagina>;
}
