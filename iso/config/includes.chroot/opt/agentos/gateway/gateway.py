"""SOIA Gateway de IA - todas as IAs num só endereço, com economia de tokens.

Todos os agentes falam com a IA por aqui (formato da API Anthropic /v1/messages),
nunca direto com a nuvem. Provedores: IA local (Ollama), Anthropic, OpenAI, Google Gemini,
xAI, DeepSeek, Mistral, Groq e OpenRouter. Escolha pelo nome do modelo
("gpt-...", "gemini-...") ou explicitamente ("openrouter:meta-llama/...", "groq:llama-3.3-70b").
O gateway:

  1. Cache de respostas   pergunta idêntica = resposta do cache, custo zero
  2. Roteamento automático modelo "auto": tarefas simples vão para a IA local (grátis),
                           complexas vão para a nuvem
  3. Cache de prompt       marca automaticamente o prompt para cache da Anthropic
                           (a parte repetida custa ~10% do preço normal)
  4. Compressão            conversas longas têm o início resumido pela IA local
                           (o resumo fica guardado e é reaproveitado)
  5. Orçamento             limite diário em US$ por agente e total; ao estourar,
                           passa para a IA local ou bloqueia
  6. Contabilidade         registra tokens, custo e economia de cada chamada

A chave da API fica só aqui: os agentes recebem um token próprio (AGENTOS_TOKEN).
Compatível com o SDK oficial: anthropic.Anthropic(base_url="http://127.0.0.1:8090", api_key=AGENTOS_TOKEN)
"""
from __future__ import annotations

import asyncio
import copy
import hashlib
import hmac
import json
import os
import sqlite3
import time
import tomllib
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.background import BackgroundTask

CONF_ARQ = Path(os.environ.get("AGENTOS_GATEWAY_CONF", "/etc/agentos/gateway.toml"))
SEGREDO_ARQ = Path(os.environ.get("AGENTOS_SEGREDO", "/etc/agentos/gateway.secret"))
DB_ARQ = Path(os.environ.get("AGENTOS_GATEWAY_DB", "/var/lib/agentos-gateway/gateway.db"))
ANTHROPIC_URL = os.environ.get("ANTHROPIC_URL", "https://api.anthropic.com").rstrip("/")
ANTHROPIC_KEY = os.environ.get("ANTHROPIC_API_KEY", "").strip()
VERSAO_API = "2023-06-01"
EPH = {"type": "ephemeral"}

PADRAO: dict = {
    "geral": {
        "modelo_local": "soia-local",
        "modelo_nuvem_padrao": "claude-haiku-5-5",
        "ollama_url": "http://127.0.0.1:11434",
        "local_num_ctx": 4096,
    },
    "economia": {
        "cache_respostas": True,
        "cache_horas": 24,
        "cache_prompt_anthropic": True,
        "roteamento_auto": True,
        "auto_max_tokens_local": 2500,
        "auto_max_caracteres_pergunta": 1200,
        "palavras_nuvem": ["código", "codigo", "programa", "planilha", "relatório", "relatorio",
                           "análise", "analise", "analisar", "contrato", "laudo", "norma", "nr-",
                           "calcule", "cálculo", "calculo", "traduza", "revise", "estratégia"],
        "compressao_historico": True,
        "compressao_acima_tokens": 6000,
        "compressao_manter_turnos": 6,
        "max_tokens_saida": 2048,
    },
    "orcamento": {
        "diario_usd": 1.00,
        "total_diario_usd": 3.00,
        "ao_estourar": "local",
    },
    "precos": {  # USD por milhão de tokens: [entrada, saída, leitura de cache, escrita de cache]
        "claude-haiku-5-5": [0.10, 0.50, 0.01, 0.125],
        "claude-sonnet-5-5": [2.00, 10.00, 0.10, 2.50],
        "claude-opus-5-5": [4.00, 20.00, 0.20, 5.00],
    },
    "agentes": {},
    # Provedores compatíveis com a API da OpenAI. A chave de cada um vem da variável
    # indicada em "chave" (arquivo /etc/agentos/gateway.env, comando: soia chaves).
    "provedores": {
        "openai": {"nome": "OpenAI", "url": "https://api.openai.com/v1", "chave": "OPENAI_API_KEY",
                   "prefixos": ["gpt-", "o1", "o3", "o4", "chatgpt-", "codex-"], "campo_max": "max_completion_tokens"},
        "google": {"nome": "Google Gemini", "url": "https://generativelanguage.googleapis.com/v1beta/openai",
                   "chave": "GEMINI_API_KEY", "prefixos": ["gemini-", "gemma-"]},
        "xai": {"nome": "xAI Grok", "url": "https://api.x.ai/v1", "chave": "XAI_API_KEY", "prefixos": ["grok-"]},
        "deepseek": {"nome": "DeepSeek", "url": "https://api.deepseek.com/v1", "chave": "DEEPSEEK_API_KEY",
                     "prefixos": ["deepseek-"]},
        "mistral": {"nome": "Mistral", "url": "https://api.mistral.ai/v1", "chave": "MISTRAL_API_KEY",
                    "prefixos": ["mistral-", "codestral", "magistral", "devstral", "pixtral", "ministral"]},
        "groq": {"nome": "Groq", "url": "https://api.groq.com/openai/v1", "chave": "GROQ_API_KEY", "prefixos": []},
        "openrouter": {"nome": "OpenRouter", "url": "https://openrouter.ai/api/v1", "chave": "OPENROUTER_API_KEY",
                       "prefixos": []},
    },
}

app = FastAPI(title="SOIA Gateway", docs_url=None, redoc_url=None, openapi_url=None)
_cliente: httpx.AsyncClient | None = None
_conf_cache: tuple[float, dict] = (-1.0, PADRAO)


# ------------------------------------------------------------------ util ---
def cliente() -> httpx.AsyncClient:
    global _cliente
    if _cliente is None:
        _cliente = httpx.AsyncClient(timeout=httpx.Timeout(900, connect=10))
    return _cliente


def _mesclar(base: dict, extra: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in extra.items():
        out[k] = _mesclar(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else v
    return out


def conf() -> dict:
    """Lê o gateway.toml (recarrega sozinho quando o arquivo muda)."""
    global _conf_cache
    try:
        mtime = CONF_ARQ.stat().st_mtime
    except OSError:
        return PADRAO
    if mtime != _conf_cache[0]:
        try:
            with CONF_ARQ.open("rb") as f:
                _conf_cache = (mtime, _mesclar(PADRAO, tomllib.load(f)))
        except (OSError, tomllib.TOMLDecodeError) as e:
            print(f"AVISO: gateway.toml inválido ({e}); usando configuração anterior", flush=True)
            _conf_cache = (mtime, _conf_cache[1])
    return _conf_cache[1]


def conf_agente(nome: str) -> dict:
    c = conf()
    cfg = {**c["geral"], **c["economia"], **c["orcamento"]}
    cfg.update(c.get("agentes", {}).get(nome, {}))
    return cfg


def chave_de(provedor: str) -> str:
    if provedor == "anthropic":
        return ANTHROPIC_KEY
    p = conf()["provedores"].get(provedor) or {}
    return os.environ.get(p.get("chave", ""), "").strip() if p.get("chave") else ""


def provedor_do_modelo(modelo: str) -> tuple[str, str]:
    """Devolve (provedor, modelo_real). Aceita "provedor:modelo" ou reconhece pelo prefixo."""
    provs = conf()["provedores"]
    if ":" in modelo:
        p, m = modelo.split(":", 1)
        if p == "anthropic" or p in provs:
            return p, m
    if modelo.startswith("claude"):
        return "anthropic", modelo
    for nome, p in provs.items():
        if any(modelo.startswith(x) for x in p.get("prefixos", [])):
            return nome, modelo
    return "anthropic", modelo


def erro(status: int, tipo: str, msg: str) -> HTTPException:
    return HTTPException(status, detail={"type": tipo, "message": msg})


@app.exception_handler(HTTPException)
async def _trata_erro(_req: Request, exc: HTTPException):
    d = exc.detail if isinstance(exc.detail, dict) else {"type": "api_error", "message": str(exc.detail)}
    return JSONResponse({"type": "error", "error": d}, status_code=exc.status_code)


def texto_de(conteudo) -> str:
    """Extrai o texto de um campo content/system (string ou lista de blocos)."""
    if conteudo is None:
        return ""
    if isinstance(conteudo, str):
        return conteudo
    partes = []
    for b in conteudo:
        if isinstance(b, dict):
            if b.get("type") == "text":
                partes.append(b.get("text", ""))
            elif b.get("type") == "tool_result":
                partes.append(texto_de(b.get("content")))
            elif b.get("type") == "tool_use":
                partes.append(json.dumps(b.get("input", {}), ensure_ascii=False))
    return "\n".join(partes)


def estimar(obj) -> int:
    """Estimativa rápida de tokens (~3,5 caracteres por token em português)."""
    if obj is None:
        return 0
    s = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False)
    return int(len(s) / 3.5) + 1


def estimar_corpo(corpo: dict) -> int:
    return estimar(texto_de(corpo.get("system"))) + estimar(corpo.get("tools")) + sum(
        estimar(texto_de(m.get("content"))) + 4 for m in corpo.get("messages", []))


def so_texto(msgs: list) -> bool:
    for m in msgs:
        c = m.get("content")
        if isinstance(c, list) and any(isinstance(b, dict) and b.get("type") != "text" for b in c):
            return False
    return True


def preco(modelo: str) -> list[float] | None:
    tabela = conf()["precos"]
    if modelo in tabela:
        return tabela[modelo]
    for k in sorted(tabela, key=len, reverse=True):
        if modelo.startswith(k):
            return tabela[k]
    return None


def custo(modelo: str, u: dict) -> float:
    p = preco(modelo)
    if not p:
        return 0.0
    return (u.get("input_tokens", 0) * p[0] + u.get("output_tokens", 0) * p[1]
            + (u.get("cache_read_input_tokens") or 0) * p[2]
            + (u.get("cache_creation_input_tokens") or 0) * p[3]) / 1e6


# -------------------------------------------------------------- banco ---
@contextmanager
def db() -> Iterator[sqlite3.Connection]:
    con = sqlite3.connect(DB_ARQ, timeout=10, isolation_level=None)
    try:
        con.execute("PRAGMA journal_mode=WAL")
        yield con
    finally:
        con.close()


def iniciar_db() -> None:
    DB_ARQ.parent.mkdir(parents=True, exist_ok=True)
    with db() as con:
        con.executescript("""
        CREATE TABLE IF NOT EXISTS uso(
          id INTEGER PRIMARY KEY, ts REAL, dia TEXT, agente TEXT, modelo TEXT, origem TEXT,
          entrada INT, saida INT, cache_lido INT, cache_escrito INT, custo REAL, economia REAL, ms INT);
        CREATE INDEX IF NOT EXISTS uso_dia ON uso(dia, agente);
        CREATE TABLE IF NOT EXISTS cache(chave TEXT PRIMARY KEY, criado REAL, resposta TEXT, custo REAL);
        CREATE TABLE IF NOT EXISTS resumos(chave TEXT PRIMARY KEY, criado REAL, texto TEXT);
        """)


iniciar_db()


def hoje() -> str:
    return time.strftime("%Y-%m-%d")


def registrar(agente, modelo, origem, u: dict, custo_usd: float, economia_usd: float, t0: float) -> None:
    with db() as con:
        con.execute(
            "INSERT INTO uso(ts,dia,agente,modelo,origem,entrada,saida,cache_lido,cache_escrito,custo,economia,ms)"
            " VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
            (time.time(), hoje(), agente, modelo, origem, u.get("input_tokens", 0), u.get("output_tokens", 0),
             u.get("cache_read_input_tokens") or 0, u.get("cache_creation_input_tokens") or 0,
             round(custo_usd, 8), round(economia_usd, 8), int((time.time() - t0) * 1000)))


def gasto_hoje(agente: str | None = None) -> float:
    with db() as con:
        if agente:
            r = con.execute("SELECT COALESCE(SUM(custo),0) FROM uso WHERE dia=? AND agente=?", (hoje(), agente))
        else:
            r = con.execute("SELECT COALESCE(SUM(custo),0) FROM uso WHERE dia=?", (hoje(),))
        return float(r.fetchone()[0])


def cache_get(chave: str, horas: float):
    with db() as con:
        r = con.execute("SELECT resposta, custo, criado FROM cache WHERE chave=?", (chave,)).fetchone()
    if r and time.time() - r[2] <= horas * 3600:
        return json.loads(r[0]), r[1]
    return None


def cache_put(chave: str, msg: dict, custo_usd: float) -> None:
    with db() as con:
        con.execute("INSERT OR REPLACE INTO cache VALUES(?,?,?,?)",
                    (chave, time.time(), json.dumps(msg, ensure_ascii=False), custo_usd))
        if uuid.uuid4().int % 50 == 0:  # limpeza ocasional
            con.execute("DELETE FROM cache WHERE criado < ?", (time.time() - 7 * 86400,))


def resumo_get(chave: str):
    with db() as con:
        r = con.execute("SELECT texto FROM resumos WHERE chave=?", (chave,)).fetchone()
    return r[0] if r else None


def resumo_put(chave: str, texto: str) -> None:
    with db() as con:
        con.execute("INSERT OR REPLACE INTO resumos VALUES(?,?,?)", (chave, time.time(), texto))


# ------------------------------------------------------------ autenticação ---
def segredo() -> bytes:
    try:
        return SEGREDO_ARQ.read_bytes().strip()
    except OSError:
        raise erro(503, "api_error", "Gateway sem segredo. Rode: sudo soia setup")


def token_para(nome: str) -> str:
    return f"ag-{nome}-" + hmac.new(segredo(), nome.encode(), hashlib.sha256).hexdigest()[:32]


def autenticar(req: Request) -> str:
    tok = req.headers.get("x-api-key") or ""
    if not tok and req.headers.get("authorization", "").lower().startswith("bearer "):
        tok = req.headers["authorization"][7:].strip()
    if tok.startswith("ag-") and tok.count("-") >= 2:
        nome = tok[3:].rsplit("-", 1)[0]
        if hmac.compare_digest(tok, token_para(nome)):
            return nome
    raise erro(401, "authentication_error", "Token do agente inválido (veja AGENTOS_TOKEN no .env do agente)")


# ----------------------------------------------------------------- roteamento ---
def compativel_local(corpo: dict) -> bool:
    return not corpo.get("tools") and so_texto(corpo.get("messages", []))


def eh_simples(corpo: dict, cfg: dict) -> bool:
    if estimar_corpo(corpo) > cfg["auto_max_tokens_local"]:
        return False
    ultima = next((m for m in reversed(corpo.get("messages", [])) if m.get("role") == "user"), None)
    t = texto_de(ultima.get("content")) if ultima else ""
    if len(t) > cfg["auto_max_caracteres_pergunta"]:
        return False
    tl = t.lower()
    return not any(p.lower() in tl for p in cfg["palavras_nuvem"])


def escolher(corpo: dict, cfg: dict) -> tuple[str, str]:
    m = str(corpo.get("model") or "auto").strip()
    if m in ("local", cfg["modelo_local"]):
        return "local", cfg["modelo_local"]
    if m.startswith("ollama:"):
        return "local", m[7:]
    if m == "auto":
        if cfg["roteamento_auto"] and compativel_local(corpo) and eh_simples(corpo, cfg):
            return "local", cfg["modelo_local"]
        return "nuvem", cfg["modelo_nuvem_padrao"]
    return "nuvem", m


# ------------------------------------------------------------------ compressão ---
def _hashes_prefixo(msgs: list) -> list[str]:
    h, out = hashlib.sha256(), []
    for m in msgs:
        h.update(json.dumps(m, sort_keys=True, ensure_ascii=False).encode())
        out.append(h.copy().hexdigest())
    return out


def _montar(resumo: str | None, resto: list) -> list:
    if not resumo:
        return resto
    return [{"role": "user", "content": f"[Resumo automático da conversa anterior]\n{resumo}"},
            {"role": "assistant", "content": "Entendido, vou considerar esse contexto."}] + resto


async def _resumir(texto_anterior: str | None, msgs: list, cfg: dict) -> str | None:
    transcricao = "\n".join(
        f"{'Usuário' if m['role'] == 'user' else 'Assistente'}: {texto_de(m['content'])}" for m in msgs)
    if texto_anterior:
        transcricao = f"[Resumo anterior]\n{texto_anterior}\n\n[Continuação]\n{transcricao}"
    prompt = ("Resuma a conversa abaixo em português, em no máximo 200 palavras. Mantenha fatos, nomes, "
              "números, decisões tomadas e pendências. Não invente nada.\n\n" + transcricao)
    try:
        r = await cliente().post(f"{cfg['ollama_url']}/api/chat", json={
            "model": cfg["modelo_local"], "stream": False,
            "messages": [{"role": "user", "content": prompt}],
            "options": {"num_ctx": max(cfg["local_num_ctx"], 8192), "num_predict": 400, "temperature": 0.2}},
            timeout=600)
        r.raise_for_status()
        return r.json()["message"]["content"].strip() or None
    except Exception as e:  # noqa: BLE001
        print(f"AVISO: compressão indisponível ({type(e).__name__})", flush=True)
        return None


async def comprimir(corpo: dict, cfg: dict) -> tuple[dict, int]:
    """Resume o início de conversas longas. Devolve (corpo, tokens_economizados)."""
    msgs = corpo.get("messages") or []
    manter = int(cfg["compressao_manter_turnos"]) * 2
    if len(msgs) <= manter + 2 or not so_texto(msgs):
        return corpo, 0
    hashes = _hashes_prefixo(msgs)
    inicio, resumo = 0, None
    for i in range(len(msgs) - 1, 1, -1):  # maior prefixo já resumido
        r = resumo_get(hashes[i - 1])
        if r:
            inicio, resumo = i, r
            break
    extra = estimar(texto_de(corpo.get("system"))) + estimar(corpo.get("tools"))
    novas = _montar(resumo, msgs[inicio:])
    if extra + estimar_corpo({"messages": novas}) > cfg["compressao_acima_tokens"]:
        corte = len(msgs) - manter
        while corte < len(msgs) and msgs[corte].get("role") != "user":
            corte += 1
        if inicio < corte < len(msgs):
            novo = await _resumir(resumo, msgs[inicio:corte], cfg)
            if novo:
                resumo_put(hashes[corte - 1], novo)
                inicio, resumo = corte, novo
                novas = _montar(resumo, msgs[corte:])
    if inicio == 0:
        return corpo, 0
    economizado = max(0, estimar_corpo({"messages": msgs}) - estimar_corpo({"messages": novas}))
    return {**corpo, "messages": novas}, economizado


# ---------------------------------------------------------------- chamadas ---
def aplicar_cache_prompt(corpo: dict) -> None:
    """Coloca marcações de cache (cache_control) nos pontos certos, até 4."""
    def tem_cc(x) -> bool:
        return "cache_control" in json.dumps(x) if x else False
    n = sum(json.dumps(corpo.get(k)).count('"cache_control"') for k in ("system", "tools", "messages"))
    sistema = corpo.get("system")
    if sistema and n < 4 and estimar(texto_de(sistema)) >= 1024 and not tem_cc(sistema):
        if isinstance(sistema, str):
            corpo["system"] = [{"type": "text", "text": sistema, "cache_control": EPH}]
        else:
            sistema[-1]["cache_control"] = EPH
        n += 1
    tools = corpo.get("tools")
    if tools and n < 4 and estimar(tools) >= 1024 and not tem_cc(tools):
        tools[-1]["cache_control"] = EPH
        n += 1
    msgs = corpo.get("messages") or []
    if msgs and n < 4 and estimar_corpo(corpo) >= 1500:
        ult = msgs[-1]
        c = ult.get("content")
        if isinstance(c, str) and c:
            ult["content"] = [{"type": "text", "text": c, "cache_control": EPH}]
        elif isinstance(c, list) and c and isinstance(c[-1], dict) and "cache_control" not in c[-1] \
                and c[-1].get("type") in ("text", "tool_result", "image", "document"):
            c[-1]["cache_control"] = EPH


def _cabecalhos(req: Request) -> dict:
    h = {"x-api-key": ANTHROPIC_KEY, "anthropic-version": req.headers.get("anthropic-version", VERSAO_API),
         "content-type": "application/json"}
    if req.headers.get("anthropic-beta"):
        h["anthropic-beta"] = req.headers["anthropic-beta"]
    return h


async def chamar_local(corpo: dict, modelo: str, cfg: dict) -> dict:
    msgs = [{"role": m["role"], "content": texto_de(m.get("content"))} for m in corpo.get("messages", [])]
    sistema = texto_de(corpo.get("system"))
    if sistema:
        msgs.insert(0, {"role": "system", "content": sistema})
    opcoes = {"num_ctx": cfg["local_num_ctx"], "num_predict": corpo["max_tokens"]}
    if corpo.get("temperature") is not None:
        opcoes["temperature"] = corpo["temperature"]
    if corpo.get("stop_sequences"):
        opcoes["stop"] = corpo["stop_sequences"]
    try:
        r = await cliente().post(f"{cfg['ollama_url']}/api/chat",
                                 json={"model": modelo, "messages": msgs, "stream": False, "options": opcoes})
    except httpx.HTTPError:
        raise erro(503, "overloaded_error", "IA local (Ollama) não está respondendo")
    if r.status_code == 404:
        raise erro(503, "api_error", f"Modelo local '{modelo}' não encontrado. Rode: sudo soia setup")
    if r.status_code != 200:
        raise erro(502, "api_error", f"Ollama respondeu {r.status_code}: {r.text[:200]}")
    d = r.json()
    return {
        "id": "msg_local_" + uuid.uuid4().hex[:20], "type": "message", "role": "assistant", "model": modelo,
        "content": [{"type": "text", "text": d.get("message", {}).get("content", "")}],
        "stop_reason": "max_tokens" if d.get("done_reason") == "length" else "end_turn", "stop_sequence": None,
        "usage": {"input_tokens": d.get("prompt_eval_count", 0), "output_tokens": d.get("eval_count", 0),
                  "cache_read_input_tokens": 0, "cache_creation_input_tokens": 0},
    }


def _preparar_nuvem(corpo: dict, modelo: str, cfg: dict) -> dict:
    envio = copy.deepcopy(corpo)
    envio["model"] = modelo
    if cfg["cache_prompt_anthropic"]:
        aplicar_cache_prompt(envio)
    return envio


async def chamar_nuvem(req: Request, corpo: dict, modelo: str, cfg: dict) -> dict:
    envio = _preparar_nuvem(corpo, modelo, cfg)
    try:
        r = await cliente().post(f"{ANTHROPIC_URL}/v1/messages", headers=_cabecalhos(req), json=envio)
    except httpx.HTTPError as e:
        raise erro(503, "overloaded_error", f"Sem conexão com a Anthropic ({type(e).__name__})")
    if r.status_code != 200:
        try:
            d = r.json().get("error", {})
        except ValueError:
            d = {}
        raise erro(r.status_code, d.get("type", "api_error"), d.get("message", r.text[:300]))
    return r.json()


def economia_prompt_cache(modelo: str, u: dict) -> float:
    p = preco(modelo)
    if not p:
        return 0.0
    return ((u.get("cache_read_input_tokens") or 0) * (p[0] - p[2])
            - (u.get("cache_creation_input_tokens") or 0) * (p[3] - p[0])) / 1e6


def custo_equivalente_nuvem(u: dict, cfg: dict) -> float:
    return custo(cfg["modelo_nuvem_padrao"], {"input_tokens": u.get("input_tokens", 0),
                                              "output_tokens": u.get("output_tokens", 0)})


# ------------------------------------------------- provedores estilo OpenAI ---
def _bloco_openai(b: dict):
    if b.get("type") == "text":
        return {"type": "text", "text": b.get("text", "")}
    if b.get("type") == "image":
        src = b.get("source", {})
        url = src.get("url") if src.get("type") == "url" else f"data:{src.get('media_type')};base64,{src.get('data')}"
        return {"type": "image_url", "image_url": {"url": url}}
    return None


def para_openai(corpo: dict, modelo: str, campo_max: str) -> dict:
    """Converte uma requisição no formato Anthropic para o formato Chat Completions."""
    msgs: list[dict] = []
    sistema = texto_de(corpo.get("system"))
    if sistema:
        msgs.append({"role": "system", "content": sistema})
    for m in corpo.get("messages", []):
        c = m.get("content")
        if isinstance(c, str):
            msgs.append({"role": m["role"], "content": c})
            continue
        if m["role"] == "assistant":
            texto = "".join(b.get("text", "") for b in c if b.get("type") == "text")
            chamadas = [{"id": b["id"], "type": "function", "function": {
                "name": b["name"], "arguments": json.dumps(b.get("input", {}), ensure_ascii=False)}}
                for b in c if b.get("type") == "tool_use"]
            d: dict = {"role": "assistant", "content": texto or None}
            if chamadas:
                d["tool_calls"] = chamadas
            msgs.append(d)
            continue
        partes = []
        for b in c:
            if b.get("type") == "tool_result":
                msgs.append({"role": "tool", "tool_call_id": b.get("tool_use_id"), "content": texto_de(b.get("content"))})
            else:
                x = _bloco_openai(b)
                if x:
                    partes.append(x)
        if partes:
            so_txt = all(p["type"] == "text" for p in partes)
            msgs.append({"role": "user", "content": "\n".join(p["text"] for p in partes) if so_txt else partes})
    out: dict = {"model": modelo, "messages": msgs, campo_max: corpo["max_tokens"]}
    for k_a, k_o in (("temperature", "temperature"), ("top_p", "top_p"), ("stop_sequences", "stop")):
        if corpo.get(k_a) is not None:
            out[k_o] = corpo[k_a]
    if corpo.get("tools"):
        out["tools"] = [{"type": "function", "function": {"name": t["name"], "description": t.get("description", ""),
                                                          "parameters": t.get("input_schema", {"type": "object"})}}
                        for t in corpo["tools"] if t.get("name")]
        tc = corpo.get("tool_choice") or {}
        mapa = {"auto": "auto", "any": "required", "none": "none"}
        if tc.get("type") == "tool":
            out["tool_choice"] = {"type": "function", "function": {"name": tc.get("name")}}
        elif tc.get("type") in mapa:
            out["tool_choice"] = mapa[tc["type"]]
    return out


def de_openai(d: dict, modelo: str) -> dict:
    """Converte a resposta Chat Completions para o formato de mensagem Anthropic."""
    escolha = (d.get("choices") or [{}])[0]
    m = escolha.get("message") or {}
    conteudo = []
    if m.get("content"):
        conteudo.append({"type": "text", "text": m["content"]})
    for tc in m.get("tool_calls") or []:
        try:
            entrada = json.loads(tc.get("function", {}).get("arguments") or "{}")
        except ValueError:
            entrada = {"_bruto": tc.get("function", {}).get("arguments")}
        conteudo.append({"type": "tool_use", "id": tc.get("id") or "call_" + uuid.uuid4().hex[:12],
                         "name": tc.get("function", {}).get("name", ""), "input": entrada})
    if not conteudo:
        conteudo.append({"type": "text", "text": ""})
    fim = {"stop": "end_turn", "length": "max_tokens", "tool_calls": "tool_use", "function_call": "tool_use"}
    u = d.get("usage") or {}
    em_cache = (u.get("prompt_tokens_details") or {}).get("cached_tokens") or 0
    return {
        "id": d.get("id") or "msg_" + uuid.uuid4().hex[:20], "type": "message", "role": "assistant", "model": modelo,
        "content": conteudo, "stop_reason": fim.get(escolha.get("finish_reason"), "end_turn"), "stop_sequence": None,
        "usage": {"input_tokens": max(0, (u.get("prompt_tokens") or 0) - em_cache),
                  "output_tokens": u.get("completion_tokens") or 0,
                  "cache_read_input_tokens": em_cache, "cache_creation_input_tokens": 0},
    }


async def chamar_openai(corpo: dict, provedor: str, modelo: str) -> dict:
    p = conf()["provedores"][provedor]
    envio = para_openai(corpo, modelo, p.get("campo_max", "max_tokens"))
    cab = {"authorization": f"Bearer {chave_de(provedor)}", "content-type": "application/json"}
    if provedor == "openrouter":
        cab.update({"HTTP-Referer": "https://github.com/vicktorsantos/aios", "X-Title": "SOIA"})
    try:
        r = await cliente().post(f"{p['url'].rstrip('/')}/chat/completions", headers=cab, json=envio)
    except httpx.HTTPError as e:
        raise erro(503, "overloaded_error", f"Sem conexão com {p.get('nome', provedor)} ({type(e).__name__})")
    if r.status_code != 200:
        try:
            det = r.json().get("error", {})
            det = det if isinstance(det, dict) else {"message": str(det)}
        except ValueError:
            det = {}
        tipo = {401: "authentication_error", 403: "permission_error", 404: "not_found_error",
                429: "rate_limit_error"}.get(r.status_code, "api_error")
        raise erro(r.status_code, tipo, f"{p.get('nome', provedor)}: {det.get('message') or r.text[:300]}")
    return de_openai(r.json(), modelo)


_modelos_cache: dict = {"ts": 0.0, "dados": []}


@app.get("/v1/models")
async def listar_modelos(req: Request):
    """Modelos disponíveis: IA local + cada provedor com chave configurada (cache de 10 min)."""
    autenticar(req)
    if time.time() - _modelos_cache["ts"] < 600 and _modelos_cache["dados"]:
        return {"data": _modelos_cache["dados"]}
    cfg = conf()
    dados: list[dict] = [{"id": "auto", "provedor": "soia", "nome": "Automático (o SOIA escolhe)"},
                         {"id": "local", "provedor": "local", "nome": f"IA local ({cfg['geral']['modelo_local']})"}]
    c = cliente()

    async def buscar(nome: str, url: str, cab: dict, prefixo: str = ""):
        try:
            r = await c.get(url, headers=cab, timeout=6)
            if r.status_code == 200:
                for m in (r.json().get("data") or r.json().get("models") or [])[:300]:
                    mid = m.get("id") or m.get("name")
                    if mid:
                        dados.append({"id": f"{prefixo}{mid}", "provedor": nome, "nome": m.get("display_name") or mid})
        except (httpx.HTTPError, ValueError):
            pass

    tarefas = []
    if ANTHROPIC_KEY:
        tarefas.append(buscar("anthropic", f"{ANTHROPIC_URL}/v1/models?limit=100",
                              {"x-api-key": ANTHROPIC_KEY, "anthropic-version": VERSAO_API}))
    for nome, p in cfg["provedores"].items():
        if chave_de(nome):
            prefixo = "" if p.get("prefixos") else f"{nome}:"
            tarefas.append(buscar(nome, f"{p['url'].rstrip('/')}/models",
                                  {"authorization": f"Bearer {chave_de(nome)}"}, prefixo))
    await asyncio.gather(*tarefas)
    _modelos_cache.update(ts=time.time(), dados=dados)
    return {"data": dados}


# ---------------------------------------------------------------- SSE ---
def _sse(tipo: str, dados: dict) -> str:
    return f"event: {tipo}\ndata: {json.dumps(dados, ensure_ascii=False)}\n\n"


def sse_de_mensagem(msg: dict):
    """Converte uma mensagem completa em eventos de streaming (para cache/local)."""
    inicio = {**msg, "content": [], "stop_reason": None,
              "usage": {**msg.get("usage", {}), "output_tokens": 1}}
    yield _sse("message_start", {"type": "message_start", "message": inicio})
    for i, b in enumerate(msg.get("content", [])):
        if b.get("type") == "tool_use":
            yield _sse("content_block_start", {"type": "content_block_start", "index": i,
                                               "content_block": {**b, "input": {}}})
            yield _sse("content_block_delta", {"type": "content_block_delta", "index": i, "delta": {
                "type": "input_json_delta", "partial_json": json.dumps(b.get("input", {}), ensure_ascii=False)}})
        else:
            yield _sse("content_block_start", {"type": "content_block_start", "index": i,
                                               "content_block": {"type": "text", "text": ""}})
            yield _sse("content_block_delta", {"type": "content_block_delta", "index": i,
                                               "delta": {"type": "text_delta", "text": b.get("text", "")}})
        yield _sse("content_block_stop", {"type": "content_block_stop", "index": i})
    yield _sse("message_delta", {"type": "message_delta",
                                 "delta": {"stop_reason": msg.get("stop_reason"), "stop_sequence": msg.get("stop_sequence")},
                                 "usage": {"output_tokens": msg.get("usage", {}).get("output_tokens", 0)}})
    yield _sse("message_stop", {"type": "message_stop"})


def responder(msg: dict, stream: bool, origem: str) -> JSONResponse | StreamingResponse:
    h = {"x-agentos-origem": origem}
    if stream:
        return StreamingResponse(sse_de_mensagem(msg), media_type="text/event-stream", headers=h)
    return JSONResponse(msg, headers=h)


# --------------------------------------------------------------- endpoints ---
@app.get("/saude")
async def saude():
    ok_local = False
    try:
        r = await cliente().get(f"{conf()['geral']['ollama_url']}/api/tags", timeout=2)
        ok_local = r.status_code == 200
    except httpx.HTTPError:
        pass
    provs = {"anthropic": {"nome": "Anthropic Claude", "configurado": bool(ANTHROPIC_KEY)}}
    for n, p in conf()["provedores"].items():
        provs[n] = {"nome": p.get("nome", n), "configurado": bool(chave_de(n))}
    return {"ok": True, "ia_local": ok_local, "chave_nuvem": any(p["configurado"] for p in provs.values()),
            "provedores": provs, "gasto_hoje_usd": round(gasto_hoje(), 6)}


@app.post("/v1/messages")
async def mensagens(req: Request):
    t0 = time.time()
    agente = autenticar(req)
    cfg = conf_agente(agente)
    try:
        corpo = await req.json()
    except ValueError:
        raise erro(400, "invalid_request_error", "JSON inválido")
    if not isinstance(corpo, dict) or not corpo.get("messages"):
        raise erro(400, "invalid_request_error", "Campo 'messages' é obrigatório")
    stream = bool(corpo.pop("stream", False))
    corpo["max_tokens"] = max(1, min(int(corpo.get("max_tokens") or cfg["max_tokens_saida"]),
                                     int(cfg["max_tokens_saida"])))
    usar_cache = cfg["cache_respostas"] and req.headers.get("x-agentos-cache", "").lower() != "off"

    # 1. compressão de histórico
    tokens_comprimidos = 0
    if cfg["compressao_historico"]:
        corpo, tokens_comprimidos = await comprimir(corpo, cfg)

    # 2. roteamento
    destino, modelo = escolher(corpo, cfg)
    aviso = ""
    provedor = provedor_do_modelo(modelo)[0] if destino == "nuvem" else "local"
    if destino == "nuvem" and not chave_de(provedor):
        if compativel_local(corpo) and str(corpo.get("model") or "auto") == "auto":
            destino, modelo, provedor, aviso = "local", cfg["modelo_local"], "local", "sem-chave-nuvem"
        else:
            nome = "Anthropic" if provedor == "anthropic" else conf()["provedores"][provedor]["nome"]
            raise erro(503, "api_error", f"Chave da {nome} não configurada. Rode: soia chaves")

    # 3. orçamento
    if destino == "nuvem":
        estourou = gasto_hoje(agente) >= float(cfg["diario_usd"]) or gasto_hoje() >= float(cfg["total_diario_usd"])
        if estourou:
            if cfg["ao_estourar"] == "local" and compativel_local(corpo):
                destino, modelo, provedor, aviso = "local", cfg["modelo_local"], "local", "orcamento-estourado"
            else:
                raise erro(429, "rate_limit_error",
                           f"Orçamento diário do agente '{agente}' atingido (US$ {cfg['diario_usd']}).")

    # 4. cache de respostas
    chave = hashlib.sha256(json.dumps({"d": destino, "m": modelo, **{k: corpo.get(k) for k in (
        "system", "messages", "tools", "tool_choice", "max_tokens", "temperature", "top_p", "top_k",
        "stop_sequences", "thinking")}}, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    if usar_cache:
        achado = cache_get(chave, float(cfg["cache_horas"]))
        if achado:
            msg, custo_orig = achado
            registrar(agente, modelo, "cache", {}, 0.0, custo_orig, t0)
            return responder(msg, stream, "cache")

    # 5. chamada
    if destino == "nuvem" and stream and provedor == "anthropic":
        return await stream_nuvem(req, corpo, provedor_do_modelo(modelo)[1], cfg, agente, t0, tokens_comprimidos)
    if destino == "local":
        msg = await chamar_local(corpo, modelo, cfg)
        u = msg["usage"]
        c, econ = 0.0, custo_equivalente_nuvem(u, cfg)
        custo_ref = econ
    else:
        if provedor == "anthropic":
            msg = await chamar_nuvem(req, corpo, provedor_do_modelo(modelo)[1], cfg)
        else:
            msg = await chamar_openai(corpo, provedor, provedor_do_modelo(modelo)[1])
        u = msg.get("usage", {})
        c = custo(modelo, u)
        p = preco(modelo) or [0, 0, 0, 0]
        econ = economia_prompt_cache(modelo, u) + tokens_comprimidos * p[0] / 1e6
        custo_ref = c
    registrar(agente, modelo, destino, u, c, econ, t0)
    if usar_cache and msg.get("stop_reason") != "pause_turn":
        cache_put(chave, msg, custo_ref)
    resp = responder(msg, stream, destino)
    if aviso:
        resp.headers["x-agentos-aviso"] = aviso
    return resp


async def stream_nuvem(req, corpo, modelo, cfg, agente, t0, tokens_comprimidos):
    envio = _preparar_nuvem(corpo, modelo, cfg)
    envio["stream"] = True
    c = cliente()
    try:
        r = await c.send(c.build_request("POST", f"{ANTHROPIC_URL}/v1/messages",
                                         headers=_cabecalhos(req), json=envio), stream=True)
    except httpx.HTTPError as e:
        raise erro(503, "overloaded_error", f"Sem conexão com a Anthropic ({type(e).__name__})")
    if r.status_code != 200:
        corpo_erro = await r.aread()
        await r.aclose()
        try:
            d = json.loads(corpo_erro).get("error", {})
        except ValueError:
            d = {}
        raise erro(r.status_code, d.get("type", "api_error"), d.get("message", "erro na Anthropic"))
    uso: dict = {}

    async def repassar():
        async for linha in r.aiter_lines():
            if linha.startswith("data: "):
                try:
                    ev = json.loads(linha[6:])
                    if ev.get("type") == "message_start":
                        uso.update(ev["message"].get("usage", {}))
                    elif ev.get("type") == "message_delta":
                        uso.update({k: v for k, v in (ev.get("usage") or {}).items() if v is not None})
                except (ValueError, KeyError):
                    pass
            yield linha + "\n"

    async def finalizar():
        await r.aclose()
        p = preco(modelo) or [0, 0, 0, 0]
        registrar(agente, modelo, "nuvem", uso, custo(modelo, uso),
                  economia_prompt_cache(modelo, uso) + tokens_comprimidos * p[0] / 1e6, t0)

    return StreamingResponse(repassar(), media_type="text/event-stream",
                             headers={"x-agentos-origem": "nuvem"}, background=BackgroundTask(finalizar))
