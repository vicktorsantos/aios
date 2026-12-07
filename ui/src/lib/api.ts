// Cliente da API do painel. Toda ação envia o cabeçalho x-soia (proteção contra CSRF).

export type Uso = {
  chamadas: number; local: number; cache: number; nuvem: number;
  tok_entrada: number; tok_saida: number; custo: number; economia: number;
};
export type Agente = {
  nome: string; estado: string; no_boot: boolean; memoria_mb: number | null; desde: string; reinicios: number;
};
export type Provedor = { nome: string; configurado: boolean };
export type Estado = {
  sistema: {
    cpu: number; mem_usada_gb: number; mem_total_gb: number; mem_pct: number; swap_pct: number;
    disco_usado_gb: number; disco_total_gb: number; disco_pct: number; temperatura: number | null;
    bateria: number | null; na_tomada: boolean | null; ligado_ha_h: number;
  };
  ia_local: { ativa: boolean; modelos: string[] };
  gateway: { ativo: boolean; ia_local?: boolean; chave_nuvem?: boolean; provedores?: Record<string, Provedor> };
  uso: { hoje: Record<string, Uso>; total_hoje: Uso; mes: Uso };
  agentes: Agente[];
};
export type Dia = Uso & { dia: string };
export type Modelo = { id: string; provedor: string; nome: string };
export type Modulo = { id: string; nome: string; descricao: string; estado: "pronto" | "parcial" | "planejado"; recursos: string[] };
export type Modulos = { modulos: Modulo[]; ferramentas: Record<string, boolean> };
export type ConversaResumo = { id: string; titulo: string; modelo: string; criada: number; atualizada: number; mensagens: number };
export type Conversa = ConversaResumo & { mensagens: Array<MensagemChat & { meta?: MetaResposta }> };

export class ErroApi extends Error {
  status: number;
  constructor(status: number, msg: string) {
    super(msg);
    this.status = status;
  }
}

export async function api<T>(caminho: string, opcoes: RequestInit = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(caminho, {
      ...opcoes,
      credentials: "same-origin",
      headers: { "content-type": "application/json", "x-soia": "1", ...(opcoes.headers || {}) },
    });
  } catch {
    throw new ErroApi(0, "Sem conexão com o SOIA. Verifique se o notebook está ligado e na mesma rede.");
  }
  if (r.status === 401 && caminho !== "/api/login") window.dispatchEvent(new Event("soia:sessao-expirada"));
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(r.status, dados.erro || `Erro ${r.status}`);
  return dados as T;
}

// ----- chat em streaming (eventos SSE no formato da API Anthropic, repassados pelo gateway) -----
export type MensagemChat = { role: "user" | "assistant"; content: string };
export type MetaResposta = { origem: string; aviso: string; modelo: string; entrada: number; saida: number; ms: number };

export async function conversar(
  corpo: { model: string; messages: MensagemChat[]; system?: string },
  aoTexto: (pedaco: string) => void,
  sinal: AbortSignal,
): Promise<MetaResposta> {
  const t0 = performance.now();
  let r: Response;
  try {
    r = await fetch("/api/chat", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", "x-soia": "1" },
      body: JSON.stringify(corpo),
      signal: sinal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ErroApi(0, "Sem conexão com o SOIA.");
  }
  if (r.status === 401) window.dispatchEvent(new Event("soia:sessao-expirada"));
  if (!r.ok || !r.body) {
    const d = await r.json().catch(() => ({}));
    throw new ErroApi(r.status, d.erro || `Erro ${r.status}`);
  }
  const meta: MetaResposta = {
    origem: r.headers.get("x-agentos-origem") || "", aviso: r.headers.get("x-agentos-aviso") || "",
    modelo: "", entrada: 0, saida: 0, ms: 0,
  };
  const leitor = r.body.getReader();
  const dec = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) break;
    buffer += dec.decode(value, { stream: true });
    let fim: number;
    while ((fim = buffer.indexOf("\n\n")) >= 0) {
      const bloco = buffer.slice(0, fim);
      buffer = buffer.slice(fim + 2);
      const linha = bloco.split("\n").find((l) => l.startsWith("data: "));
      if (!linha) continue;
      let ev: any;
      try {
        ev = JSON.parse(linha.slice(6));
      } catch {
        continue;
      }
      if (ev.type === "message_start") {
        meta.modelo = ev.message?.model || "";
        const u = ev.message?.usage || {};
        meta.entrada = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
      } else if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") {
        aoTexto(ev.delta.text);
      } else if (ev.type === "message_delta") {
        meta.saida = ev.usage?.output_tokens ?? meta.saida;
      } else if (ev.type === "error") {
        throw new ErroApi(500, ev.error?.message || "Erro durante a resposta");
      }
    }
  }
  meta.ms = Math.round(performance.now() - t0);
  return meta;
}

export function listarConversas() {
  return api<{ conversas: ConversaResumo[] }>("/api/conversas");
}

export function obterConversa(id: string) {
  return api<Conversa>(`/api/conversas/${encodeURIComponent(id)}`);
}

export function salvarConversa(conversa: { id: string; modelo: string; mensagens: Array<MensagemChat & { meta?: MetaResposta }> }) {
  return api<{ id: string; titulo: string; modelo: string; atualizada: number }>("/api/conversas", {
    method: "POST", body: JSON.stringify(conversa),
  });
}

export function apagarConversa(id: string) {
  return api<{ ok: boolean }>(`/api/conversas/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function exportarDocumento(dados: { titulo: string; texto: string; formato: "txt" | "md" | "docx" | "pdf" }) {
  return fetch("/api/documentos/exportar", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-soia": "1" }, body: JSON.stringify(dados) }).then(async (r) => {
    if (!r.ok) throw new ErroApi(r.status, (await r.json().catch(() => ({}))).erro || `Erro ${r.status}`);
    return r.blob();
  });
}

export type Projeto = { nome: string; atualizado: number };
export function listarProjetos() { return api<{ projetos: Projeto[] }>("/api/devlab/projetos"); }
export function criarProjeto(nome: string) { return api<{ nome: string }>("/api/devlab/projetos", { method: "POST", body: JSON.stringify({ nome }) }); }
export function listarArquivosProjeto(nome: string) { return api<{ arquivos: string[] }>(`/api/devlab/projetos/${encodeURIComponent(nome)}/arquivos`); }
export function lerArquivoProjeto(nome: string, caminho: string) { return api<{ caminho: string; conteudo: string }>(`/api/devlab/projetos/${encodeURIComponent(nome)}/arquivo/${caminho.split("/").map(encodeURIComponent).join("/")}`); }
export function gravarArquivoProjeto(nome: string, caminho: string, conteudo: string) { return api<{ ok: boolean }>(`/api/devlab/projetos/${encodeURIComponent(nome)}/arquivo/${caminho.split("/").map(encodeURIComponent).join("/")}`, { method: "PUT", body: JSON.stringify({ conteudo }) }); }
export type TesteLab = { id: string; nome: string; descricao: string };
export function listarTestes() { return api<{ testes: TesteLab[]; isolamento: string }>("/api/testlab"); }
export function executarTeste(teste: string) { return api<{ teste: string; resultado: string; saida: string }>("/api/testlab/executar", { method: "POST", body: JSON.stringify({ teste }) }); }
export function studioStatus() { return api<{ ffmpeg: boolean; ffprobe: boolean; arquivos: Array<{ nome: string; tamanho: number }> }>("/api/studio"); }
export function studioInfo(arquivo: string) { return api<Record<string, unknown>>("/api/studio/info", { method: "POST", body: JSON.stringify({ arquivo }) }); }
export function studioOperar(operacao: string, arquivo: string) { return api<{ operacao: string; arquivo: string }>("/api/studio/operar", { method: "POST", body: JSON.stringify({ operacao, arquivo }) }); }
export type PublisherDraft = { id: string; plataforma: string; titulo: string; descricao: string; arquivo: string; estado: string; criada: number; atualizada: number };
export function publisherStatus() { return api<{ plataformas: Array<{ id: string; nome: string; autenticado: boolean }>; rascunhos: PublisherDraft[] }>("/api/publisher"); }
export function criarDraftPublisher(dados: { plataforma: string; titulo: string; descricao: string; arquivo?: string }) { return api<{ id: string; estado: string }>("/api/publisher/drafts", { method: "POST", body: JSON.stringify(dados) }); }
export function listarModelosLocais() { return api<{ modelos: string[]; ativo: boolean }>("/api/modelos/local"); }
export function baixarModeloLocal(modelo: string) { return api<{ resultado: string; saida: string }>("/api/modelos/local/baixar", { method: "POST", body: JSON.stringify({ modelo }) }); }
export function removerModeloLocal(modelo: string) { return api<{ ok: boolean }>(`/api/modelos/local/${modelo.split("/").map(encodeURIComponent).join("/")}`, { method: "DELETE" }); }
export type ModeloRecomendado = { id: string; nome: string; categoria: string; licenca: string; vram_gb: number; ram_gb: number; runtime: string; comando: string; recomendado: boolean };
export function listarModelosRecomendados() { return api<{ ram_gb: number; modelos: ModeloRecomendado[] }>("/api/modelos/recomendados"); }
export function salvarDocumento(dados: { id?: string; titulo: string; texto: string }) { return api<{ id: string; titulo: string; atualizada: number }>("/api/documentos", { method: "POST", body: JSON.stringify(dados) }); }
export type CoreAcao = { id: string; nome: string; descricao: string };
export type CoreEvento = { ts: number; acao: string; resultado: string; detalhes: string };
export function listarAcoesCore() { return api<{ acoes: CoreAcao[] }>("/api/core/acoes"); }
export function executarAcaoCore(acao: string) { return api<{ acao: string; resultado: string; saida: string }>("/api/core/acoes", { method: "POST", body: JSON.stringify({ acao }) }); }
export function listarAuditoriaCore() { return api<{ eventos: CoreEvento[] }>("/api/core/auditoria"); }
export function listarPermissoes() { return api<{ modo: string; confirmacao_acoes_sensiveis: boolean; allowlist_core: boolean; sandbox_agentes: boolean; permissoes: string[] }>("/api/seguranca/permissoes"); }
