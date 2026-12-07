import * as React from "react";
import { CheckCircle2, FlaskConical, Play, XCircle } from "lucide-react";
import { toast } from "sonner";
import { executarTeste, type TesteLab } from "@/lib/api";
import { useConsulta } from "@/lib/hooks";
import { Cabecalho, Pagina } from "@/components/estrutura";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function TestLab() {
  const { dados, erro, recarregar } = useConsulta<{ testes: TesteLab[]; isolamento: string }>("/api/testlab");
  const [rodando, setRodando] = React.useState<string | null>(null);
  const [saida, setSaida] = React.useState("");
  async function executar(id: string) { setRodando(id); setSaida(""); try { const r = await executarTeste(id); setSaida(r.saida || "Sem saída"); toast[r.resultado === "ok" ? "success" : "error"](r.resultado === "ok" ? "Teste aprovado" : "Teste falhou"); } catch (e) { toast.error("Não consegui executar", { description: (e as Error).message }); } finally { setRodando(null); } }
  return <Pagina><Cabecalho titulo="TestLab" descricao="Validações controladas do sistema, sem shell arbitrário." /><Card><CardHeader><CardTitle className="flex items-center gap-2"><FlaskConical className="size-5 text-marca" />Testes disponíveis <Badge tom="marca">{dados?.isolamento || "allowlist"}</Badge></CardTitle></CardHeader><CardContent className="space-y-3">{erro && <p className="text-sm text-perigo">{erro} <button className="underline" onClick={recarregar}>Tentar novamente</button></p>}{dados?.testes.map((t) => <div key={t.id} className="flex items-center justify-between gap-4 rounded-lg border p-4"><div><p className="font-medium">{t.nome}</p><p className="text-sm text-texto-suave">{t.descricao}</p></div><Button onClick={() => executar(t.id)} disabled={!!rodando}><Play />{rodando === t.id ? "Executando…" : "Executar"}</Button></div>)}{saida && <pre className="max-h-80 overflow-auto rounded-lg bg-tinta p-4 font-mono text-xs text-[#e6edf5]" role="status">{saida}</pre>}{!rodando && saida && <p className="flex items-center gap-2 text-xs text-sucesso"><CheckCircle2 className="size-4" />Resultado registrado na auditoria do SOIA.</p>}{rodando && <p className="flex items-center gap-2 text-xs text-texto-suave"><XCircle className="size-4" />Aguarde a conclusão.</p>}</CardContent></Card></Pagina>;
}
