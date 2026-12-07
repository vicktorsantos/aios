"""SOIA - painel web (backend).

Serve a interface (pasta ui/, gerada pelo build em React) e a API usada por ela:
estado do sistema, agentes, consumo de tokens, lista de modelos e chat com qualquer IA
pelo gateway. Login por sessão (cookie HttpOnly), sem expor chaves de API.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import shutil
import subprocess
import time
import urllib.request
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import httpx
import psutil
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from starlette.background import BackgroundTask

AGENTES_DIR = Path(os.environ.get("AGENTOS_AGENTES", "/opt/agentos/agents"))
CTL = os.environ.get("AGENTOS_CTL", "/opt/agentos/bin/agentos-ctl")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
GATEWAY_URL = os.environ.get("AGENTOS_GATEWAY", "http://127.0.0.1:8090")
DB_GATEWAY = os.environ.get("AGENTOS_GATEWAY_DB", "/var/lib/agentos-gateway/gateway.db")
DB_CONVERSAS = os.environ.get("AGENTOS_CONVERSAS_DB", "/var/lib/agentos-dashboard/conversas.db")
SEGREDO_ARQ = Path(os.environ.get("AGENTOS_SEGREDO", "/etc/agentos/gateway.secret"))
UI_DIR = Path(os.environ.get("SOIA_UI", Path(__file__).parent / "ui"))
USUARIO = os.environ.get("PAINEL_USUARIO", "admin")
SENHA_HASH = os.environ.get("PAINEL_SENHA_HASH", "")  # salt_hex:hash_hex (pbkdf2-sha256)
SESSAO_HORAS = 12
COOKIE = "soia_sessao"
NOME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
ACOES = {"iniciar", "parar", "reiniciar"}

app = FastAPI(title="SOIA", docs_url=None, redoc_url=None, openapi_url=None)
_sessoes: dict[str, float] = {}
_cliente: httpx.AsyncClient | None = None


@contextmanager
def _db_conversas() -> Iterator[sqlite3.Connection]:
    Path(DB_CONVERSAS).parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_CONVERSAS, timeout=10)
    try:
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA journal_mode=WAL")
        con.execute("""
            CREATE TABLE IF NOT EXISTS conversas(
              id TEXT PRIMARY KEY,
              titulo TEXT NOT NULL,
              modelo TEXT NOT NULL,
              mensagens TEXT NOT NULL,
              criada REAL NOT NULL,
              atualizada REAL NOT NULL
            )
        """)
        con.commit()
        yield con
        con.commit()
    finally:
        con.close()


def _id_conversa(valor: object) -> str:
    try:
        return str(uuid.UUID(str(valor)))
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(400, "Identificador de conversa inválido")


def _mensagens_validas(valor: object) -> list[dict]:
    if not isinstance(valor, list) or len(valor) > 200:
        raise HTTPException(400, "Mensagens inválidas")
    saida: list[dict] = []
    for m in valor:
        if not isinstance(m, dict) or m.get("role") not in {"user", "assistant"}:
            raise HTTPException(400, "Mensagens inválidas")
        conteudo = str(m.get("content") or "")
        if len(conteudo) > 100_000:
            raise HTTPException(400, "Mensagem excede o limite permitido")
        item = {"role": m["role"], "content": conteudo}
        if m.get("meta") and m["role"] == "assistant":
            item["meta"] = m["meta"]
        saida.append(item)
    return saida


def _titulo_conversa(mensagens: list[dict], titulo: object) -> str:
    t = str(titulo or "").strip()
    if not t:
        t = next((m["content"].strip() for m in mensagens if m["role"] == "user" and m["content"].strip()), "Nova conversa")
    return t[:80]


with _db_conversas():
    pass


def cliente() -> httpx.AsyncClient:
    global _cliente
    if _cliente is None:
        _cliente = httpx.AsyncClient(timeout=httpx.Timeout(900, connect=5))
    return _cliente


# ---------------------------------------------------------------- sessão ---
def _senha_ok(usuario: str, senha: str) -> bool:
    try:
        salt_hex, hash_hex = SENHA_HASH.split(":", 1)
        calc = hashlib.pbkdf2_hmac("sha256", senha.encode(), bytes.fromhex(salt_hex), 200_000).hex()
    except ValueError:
        return False
    return hmac.compare_digest(usuario, USUARIO) & hmac.compare_digest(calc, hash_hex)


def sessao(req: Request) -> str:
    tok = req.cookies.get(COOKIE, "")
    exp = _sessoes.get(tok)
    if not exp or exp < time.time():
        _sessoes.pop(tok, None)
        raise HTTPException(401, "Sessão expirada. Entre de novo.")
    # proteção contra CSRF: ações exigem um cabeçalho que outro site não consegue enviar
    if req.method != "GET" and req.headers.get("x-soia") != "1":
        raise HTTPException(403, "Requisição recusada")
    return tok


@app.post("/api/login")
async def login(req: Request):
    try:
        d = await req.json()
    except ValueError:
        d = {}
    if not _senha_ok(str(d.get("usuario", "")), str(d.get("senha", ""))):
        await asyncio.sleep(1.5)  # dificulta tentativas de adivinhar a senha
        raise HTTPException(401, "Usuário ou senha incorretos.")
    tok = secrets.token_urlsafe(32)
    agora = time.time()
    for t, e in list(_sessoes.items()):
        if e < agora:
            _sessoes.pop(t, None)
    _sessoes[tok] = agora + SESSAO_HORAS * 3600
    r = JSONResponse({"ok": True, "usuario": USUARIO})
    r.set_cookie(COOKIE, tok, max_age=SESSAO_HORAS * 3600, httponly=True, samesite="strict", path="/")
    return r


@app.post("/api/logout")
def logout(req: Request, _: str = Depends(sessao)):
    _sessoes.pop(req.cookies.get(COOKIE, ""), None)
    r = JSONResponse({"ok": True})
    r.delete_cookie(COOKIE, path="/")
    return r


@app.get("/api/eu")
def eu(_: str = Depends(sessao)):
    return {"usuario": USUARIO}


@app.get("/api/modulos")
def modulos(_: str = Depends(sessao)):
    """Inventário das áreas do SOIA e das dependências detectadas nesta máquina."""
    ferramentas = {nome: shutil.which(nome) is not None for nome in ("git", "python3", "node", "npm", "ffmpeg", "gh", "yt-dlp")}
    return {
        "modulos": [
            {"id": "core", "nome": "SOIA Core", "descricao": "Roteamento local/nuvem, economia, segurança e agentes.", "estado": "pronto", "recursos": ["Gateway multi-IA", "Ollama", "Agentes isolados"]},
            {"id": "cia", "nome": "CIA", "descricao": "Central de Inteligência Artificial com histórico persistente.", "estado": "pronto", "recursos": ["Chat em streaming", "Histórico SQLite", "Modelos locais e externos"]},
            {"id": "devlab", "nome": "DevLab", "descricao": "Ambiente para projetos, código e integração com GitHub.", "estado": "pronto" if ferramentas["git"] and ferramentas["python3"] else "parcial", "recursos": [f"Git {'disponível' if ferramentas['git'] else 'ausente'}", f"Python {'disponível' if ferramentas['python3'] else 'ausente'}", f"Node {'disponível' if ferramentas['node'] else 'ausente'}"]},
            {"id": "testlab", "nome": "TestLab", "descricao": "Validação automatizada e diagnóstico seguro de projetos.", "estado": "pronto" if ferramentas["python3"] and ferramentas["npm"] else "parcial", "recursos": ["Testes Python", "Build do painel", "CI no GitHub Actions"]},
            {"id": "office", "nome": "Office AI", "descricao": "Espaço para rascunhos, revisão e geração de documentos com IA.", "estado": "parcial", "recursos": ["CIA para redação", "Histórico persistente", "Exportação planejada"]},
            {"id": "studio", "nome": "Studio", "descricao": "Preparação de áudio, vídeo e cortes para publicação.", "estado": "pronto" if ferramentas["ffmpeg"] else "parcial", "recursos": [f"FFmpeg {'disponível' if ferramentas['ffmpeg'] else 'instalação pendente'}", "Fila de produção", "Metadados de mídia"]},
            {"id": "publisher", "nome": "Publisher", "descricao": "Checklist e integrações para publicar em plataformas externas.", "estado": "parcial" if ferramentas["gh"] else "planejado", "recursos": [f"GitHub CLI {'disponível' if ferramentas['gh'] else 'ausente'}", f"yt-dlp {'disponível' if ferramentas['yt-dlp'] else 'ausente'}", "Publicação exige autenticação do usuário"]},
        ],
        "ferramentas": ferramentas,
    }


@app.get("/api/conversas")
def lista_conversas(limite: int = 50, _: str = Depends(sessao)):
    limite = max(1, min(limite, 100))
    with _db_conversas() as con:
        rows = con.execute(
            "SELECT id, titulo, modelo, criada, atualizada, json_array_length(mensagens) AS mensagens "
            "FROM conversas ORDER BY atualizada DESC LIMIT ?", (limite,)
        ).fetchall()
    return {"conversas": [dict(r) for r in rows]}


@app.get("/api/conversas/{conversa_id}")
def obter_conversa(conversa_id: str, _: str = Depends(sessao)):
    cid = _id_conversa(conversa_id)
    with _db_conversas() as con:
        row = con.execute("SELECT * FROM conversas WHERE id=?", (cid,)).fetchone()
    if not row:
        raise HTTPException(404, "Conversa não encontrada")
    d = dict(row)
    d["mensagens"] = json.loads(d["mensagens"])
    return d


@app.post("/api/conversas")
async def salvar_conversa(req: Request, _: str = Depends(sessao)):
    try:
        d = await req.json()
    except ValueError:
        raise HTTPException(400, "JSON inválido")
    cid = _id_conversa(d.get("id") or uuid.uuid4())
    mensagens = _mensagens_validas(d.get("mensagens"))
    if not mensagens:
        raise HTTPException(400, "A conversa está vazia")
    agora = time.time()
    titulo = _titulo_conversa(mensagens, d.get("titulo"))
    modelo = str(d.get("modelo") or "auto")[:120]
    with _db_conversas() as con:
        con.execute(
            "INSERT INTO conversas(id,titulo,modelo,mensagens,criada,atualizada) VALUES(?,?,?,?,?,?) "
            "ON CONFLICT(id) DO UPDATE SET titulo=excluded.titulo, modelo=excluded.modelo, mensagens=excluded.mensagens, atualizada=excluded.atualizada",
            (cid, titulo, modelo, json.dumps(mensagens, ensure_ascii=False), agora, agora),
        )
    return {"id": cid, "titulo": titulo, "modelo": modelo, "atualizada": agora}


@app.delete("/api/conversas/{conversa_id}")
def apagar_conversa(conversa_id: str, _: str = Depends(sessao)):
    cid = _id_conversa(conversa_id)
    with _db_conversas() as con:
        cur = con.execute("DELETE FROM conversas WHERE id=?", (cid,))
    if cur.rowcount == 0:
        raise HTTPException(404, "Conversa não encontrada")
    return {"ok": True}


# ---------------------------------------------------------------- sistema ---
def _run(cmd: list[str], timeout: int = 15) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def _valida(nome: str) -> str:
    if not NOME_RE.match(nome) or not (AGENTES_DIR / nome).is_dir():
        raise HTTPException(404, "Agente não encontrado")
    return nome


def _estado_agente(nome: str) -> dict:
    props: dict[str, str] = {}
    try:
        r = _run(["systemctl", "show", f"agentos-agent@{nome}.service", "-p", "ActiveState", "-p", "SubState",
                  "-p", "MemoryCurrent", "-p", "UnitFileState", "-p", "ActiveEnterTimestamp", "-p", "NRestarts"])
        for linha in r.stdout.splitlines():
            if "=" in linha:
                k, v = linha.split("=", 1)
                props[k] = v
    except (OSError, subprocess.SubprocessError):
        pass
    mem = props.get("MemoryCurrent", "")
    return {
        "nome": nome,
        "estado": props.get("ActiveState", "desconhecido"),
        "no_boot": props.get("UnitFileState") == "enabled",
        "memoria_mb": round(int(mem) / 1048576, 1) if mem.isdigit() else None,
        "desde": props.get("ActiveEnterTimestamp", ""),
        "reinicios": int(props.get("NRestarts", "0") or 0),
    }


def _json_url(url: str, timeout: float = 1.5):
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return json.load(r)
    except Exception:
        return None


def _temperatura():
    try:
        vals = [t.current for lst in psutil.sensors_temperatures().values() for t in lst if t.current]
        return round(max(vals)) if vals else None
    except Exception:
        return None


def _db():
    if not os.path.exists(DB_GATEWAY):
        return None
    try:
        return sqlite3.connect(f"file:{DB_GATEWAY}?mode=ro", uri=True, timeout=2)
    except sqlite3.Error:
        return None


_SQL_USO = ("SELECT {g}, COUNT(*), SUM(origem='local'), SUM(origem='cache'), SUM(origem='nuvem'), "
            "SUM(entrada+cache_lido+cache_escrito), SUM(saida), SUM(custo), SUM(economia) FROM uso WHERE dia >= ? GROUP BY {g}")


def _linha_uso(r) -> dict:
    v = [x or 0 for x in r[1:]]
    return {"chamadas": v[0], "local": v[1], "cache": v[2], "nuvem": v[3], "tok_entrada": v[4],
            "tok_saida": v[5], "custo": round(v[6], 6), "economia": round(v[7], 6)}


def _dia(offset: int) -> str:
    return time.strftime("%Y-%m-%d", time.localtime(time.time() - offset * 86400))


def _uso() -> dict:
    vazio = {"hoje": {}, "total_hoje": _linha_uso([None] * 9), "mes": _linha_uso([None] * 9)}
    con = _db()
    if not con:
        return vazio
    try:
        hoje = {r[0]: _linha_uso(r) for r in con.execute(_SQL_USO.format(g="agente"), (_dia(0),))}
        tot_h = con.execute(_SQL_USO.format(g="'t'"), (_dia(0),)).fetchone()
        tot_m = con.execute(_SQL_USO.format(g="'t'"), (_dia(29),)).fetchone()
        return {"hoje": hoje, "total_hoje": _linha_uso(tot_h) if tot_h else vazio["total_hoje"],
                "mes": _linha_uso(tot_m) if tot_m else vazio["mes"]}
    except sqlite3.Error:
        return vazio
    finally:
        con.close()


@app.get("/api/estado")
def estado(_: str = Depends(sessao)):
    mem, swap, disco = psutil.virtual_memory(), psutil.swap_memory(), psutil.disk_usage("/")
    bat = psutil.sensors_battery() if hasattr(psutil, "sensors_battery") else None
    agentes = sorted(p.name for p in AGENTES_DIR.iterdir() if p.is_dir()) if AGENTES_DIR.exists() else []
    tags = _json_url(f"{OLLAMA_URL}/api/tags")
    gw = _json_url(f"{GATEWAY_URL}/saude")
    return {
        "sistema": {
            "cpu": psutil.cpu_percent(interval=0.2),
            "mem_usada_gb": round((mem.total - mem.available) / 1e9, 1), "mem_total_gb": round(mem.total / 1e9, 1),
            "mem_pct": mem.percent, "swap_pct": swap.percent,
            "disco_usado_gb": round(disco.used / 1e9, 1), "disco_total_gb": round(disco.total / 1e9, 1),
            "disco_pct": disco.percent, "temperatura": _temperatura(),
            "bateria": round(bat.percent) if bat else None, "na_tomada": bat.power_plugged if bat else None,
            "ligado_ha_h": round((time.time() - psutil.boot_time()) / 3600, 1),
        },
        "ia_local": {"ativa": tags is not None, "modelos": [m.get("name") for m in (tags or {}).get("models", [])]},
        "gateway": {"ativo": gw is not None, **(gw or {})},
        "uso": _uso(),
        "agentes": [_estado_agente(n) for n in agentes],
    }


@app.get("/api/uso/dias")
def uso_por_dia(dias: int = 14, _: str = Depends(sessao)):
    dias = max(1, min(dias, 90))
    serie = {_dia(i): _linha_uso([None] * 9) for i in range(dias - 1, -1, -1)}
    con = _db()
    if con:
        try:
            for r in con.execute(_SQL_USO.format(g="dia"), (_dia(dias - 1),)):
                if r[0] in serie:
                    serie[r[0]] = _linha_uso(r)
        except sqlite3.Error:
            pass
        finally:
            con.close()
    return {"dias": [{"dia": d, **v} for d, v in serie.items()]}


@app.post("/api/agentes/{nome}/{acao}")
def controla(nome: str, acao: str, _: str = Depends(sessao)):
    _valida(nome)
    if acao not in ACOES:
        raise HTTPException(400, "Ação inválida")
    r = _run(["sudo", "-n", CTL, acao, nome], timeout=60)
    if r.returncode != 0:
        raise HTTPException(500, (r.stderr or r.stdout or "falhou").strip()[-300:])
    return {"ok": True}


@app.get("/api/agentes/{nome}/logs")
def logs(nome: str, linhas: int = 200, _: str = Depends(sessao)):
    _valida(nome)
    linhas = max(10, min(linhas, 1000))
    r = _run(["journalctl", "-u", f"agentos-agent@{nome}.service", "-n", str(linhas), "--no-pager", "-o", "short-iso"])
    return {"logs": r.stdout or r.stderr}


# ------------------------------------------------------ IA (via gateway) ---
def _token_painel() -> str:
    try:
        s = SEGREDO_ARQ.read_bytes().strip()
    except OSError:
        raise HTTPException(503, "O SOIA ainda não foi configurado. Rode: sudo soia setup")
    return "ag-painel-" + hmac.new(s, b"painel", hashlib.sha256).hexdigest()[:32]


@app.get("/api/modelos")
async def modelos(_: str = Depends(sessao)):
    try:
        r = await cliente().get(f"{GATEWAY_URL}/v1/models", headers={"x-api-key": _token_painel()}, timeout=15)
        return r.json()
    except httpx.HTTPError:
        raise HTTPException(503, "O gateway de IA não está respondendo")


@app.post("/api/chat")
async def chat(req: Request, _: str = Depends(sessao)):
    """Repassa a conversa ao gateway em streaming (SSE no formato da API Anthropic)."""
    d = await req.json()
    corpo = {"model": str(d.get("model") or "auto"), "max_tokens": int(d.get("max_tokens") or 1500),
             "messages": d.get("messages") or [], "stream": True}
    if d.get("system"):
        corpo["system"] = str(d["system"])
    c = cliente()
    try:
        r = await c.send(c.build_request("POST", f"{GATEWAY_URL}/v1/messages", json=corpo,
                                         headers={"x-api-key": _token_painel(), "anthropic-version": "2023-06-01"}),
                         stream=True)
    except httpx.HTTPError:
        raise HTTPException(503, "O gateway de IA não está respondendo")
    if r.status_code != 200:
        texto = await r.aread()
        await r.aclose()
        try:
            msg = json.loads(texto)["error"]["message"]
        except (ValueError, KeyError, TypeError):
            msg = f"Erro {r.status_code} no gateway"
        raise HTTPException(r.status_code, msg)
    return StreamingResponse(r.aiter_raw(), media_type="text/event-stream",
                             headers={"x-agentos-origem": r.headers.get("x-agentos-origem", ""),
                                      "x-agentos-aviso": r.headers.get("x-agentos-aviso", ""),
                                      "cache-control": "no-store"},
                             background=BackgroundTask(r.aclose))


@app.exception_handler(HTTPException)
async def _erro(_req: Request, exc: HTTPException):
    return JSONResponse({"erro": str(exc.detail)}, status_code=exc.status_code)


# ------------------------------------------------------------- interface ---
@app.get("/{caminho:path}")
def interface(caminho: str):
    """Arquivos da interface; rotas desconhecidas devolvem o index.html (aplicação de página única)."""
    if caminho.startswith("api/"):
        raise HTTPException(404, "Não encontrado")
    base = UI_DIR.resolve()
    alvo = (base / caminho).resolve()
    if caminho and alvo.is_file() and base in alvo.parents:
        cache = "public, max-age=31536000, immutable" if "/assets/" in f"/{caminho}" else "no-cache"
        return FileResponse(alvo, headers={"cache-control": cache})
    indice = base / "index.html"
    if not indice.exists():
        return Response("Interface não encontrada. Rode o build em ui/ (npm run build).", status_code=503)
    return FileResponse(indice, headers={"cache-control": "no-cache"})
