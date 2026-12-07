"""SOIA - painel web (backend).

Serve a interface (pasta ui/, gerada pelo build em React) e a API usada por ela:
estado do sistema, agentes, consumo de tokens, lista de modelos e chat com qualquer IA
pelo gateway. Login por sessão (cookie HttpOnly), sem expor chaves de API.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import io
import json
import os
import re
import secrets
import sqlite3
import shutil
import subprocess
import time
import urllib.request
from urllib.parse import urlencode
import uuid
import zipfile
from xml.sax.saxutils import escape as xml_escape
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
DEVLAB_DIR = Path(os.environ.get("AGENTOS_DEVLAB_DIR", "/var/lib/agentos-dashboard/projetos"))
MEDIA_DIR = Path(os.environ.get("AGENTOS_MEDIA_DIR", "/var/lib/agentos-dashboard/midia"))
SEGREDO_ARQ = Path(os.environ.get("AGENTOS_SEGREDO", "/etc/agentos/gateway.secret"))
UI_DIR = Path(os.environ.get("SOIA_UI", Path(__file__).parent / "ui"))
USUARIO = os.environ.get("PAINEL_USUARIO", "admin")
SENHA_HASH = os.environ.get("PAINEL_SENHA_HASH", "")  # salt_hex:hash_hex (pbkdf2-sha256)
SESSAO_HORAS = 12
COOKIE = "soia_sessao"
NOME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
ACOES = {"iniciar", "parar", "reiniciar"}
MODELOS_RECOMENDADOS = [
    {"id": "qwen2.5-coder:7b", "nome": "Qwen2.5-Coder 7B", "categoria": "programacao", "licenca": "Apache-2.0", "vram_gb": 8, "ram_gb": 12, "runtime": "ollama", "comando": "ollama pull qwen2.5-coder:7b"},
    {"id": "qwen2.5-coder:14b", "nome": "Qwen2.5-Coder 14B", "categoria": "programacao", "licenca": "Apache-2.0", "vram_gb": 12, "ram_gb": 20, "runtime": "ollama", "comando": "ollama pull qwen2.5-coder:14b"},
    {"id": "whisper-large-v3", "nome": "Whisper large-v3", "categoria": "dublagem", "licenca": "MIT", "vram_gb": 4, "ram_gb": 8, "runtime": "whisper", "comando": "pip install faster-whisper"},
    {"id": "cosyvoice3-0.5b", "nome": "CosyVoice 3 0.5B", "categoria": "dublagem", "licenca": "Apache-2.0", "vram_gb": 6, "ram_gb": 12, "runtime": "cosyvoice", "comando": "pip install cosyvoice"},
    {"id": "flux.1-schnell", "nome": "FLUX.1 Schnell", "categoria": "imagem", "licenca": "Apache-2.0", "vram_gb": 8, "ram_gb": 16, "runtime": "comfyui", "comando": "ComfyUI + FLUX.1-schnell"},
    {"id": "wan2.1-1.3b", "nome": "Wan2.1 1.3B", "categoria": "video", "licenca": "Apache-2.0", "vram_gb": 8, "ram_gb": 16, "runtime": "comfyui", "comando": "ComfyUI + Wan2.1 1.3B"},
]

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
        con.executescript("""
            CREATE TABLE IF NOT EXISTS conversas(
              id TEXT PRIMARY KEY,
              titulo TEXT NOT NULL,
              modelo TEXT NOT NULL,
              mensagens TEXT NOT NULL,
              criada REAL NOT NULL,
              atualizada REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS documentos(
              id TEXT PRIMARY KEY, titulo TEXT NOT NULL, texto TEXT NOT NULL,
              criada REAL NOT NULL, atualizada REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS publisher_drafts(
              id TEXT PRIMARY KEY, plataforma TEXT NOT NULL, titulo TEXT NOT NULL,
              descricao TEXT NOT NULL, arquivo TEXT NOT NULL, estado TEXT NOT NULL,
              criada REAL NOT NULL, atualizada REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS auditoria(
              id INTEGER PRIMARY KEY, ts REAL NOT NULL, acao TEXT NOT NULL,
              resultado TEXT NOT NULL, detalhes TEXT NOT NULL
            );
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
DEVLAB_DIR.mkdir(parents=True, exist_ok=True)
MEDIA_DIR.mkdir(parents=True, exist_ok=True)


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
            {"id": "office", "nome": "Office AI", "descricao": "Editor persistente, revisão, resumo e exportação de documentos.", "estado": "pronto", "recursos": ["CIA para redação", "Documentos SQLite", "TXT, Markdown, DOCX e PDF"]},
            {"id": "studio", "nome": "Studio", "descricao": "Inventário de mídia e leitura de metadados com FFmpeg.", "estado": "pronto" if ferramentas["ffmpeg"] else "parcial", "recursos": [f"FFmpeg {'disponível' if ferramentas['ffmpeg'] else 'instalação pendente'}", "Workspace de mídia", "Metadados via ffprobe"]},
            {"id": "publisher", "nome": "Publisher", "descricao": "Rascunhos e checklist para publicação em plataformas externas.", "estado": "parcial", "recursos": ["Drafts persistentes", "YouTube, TikTok e Kwai", "Publicação exige autenticação do usuário"]},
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


def _texto_documento(d: dict) -> tuple[str, str]:
    titulo = str(d.get("titulo") or "Documento SOIA")[:120]
    texto = str(d.get("texto") or "")
    if len(texto) > 500_000:
        raise HTTPException(413, "Documento excede o limite de 500 KB")
    return titulo, texto


def _docx_bytes(titulo: str, texto: str) -> bytes:
    paragrafos = "".join(f"<w:p><w:r><w:t xml:space=\"preserve\">{xml_escape(linha)}</w:t></w:r></w:p>" for linha in (titulo, "", *texto.splitlines()))
    arquivos = {
        "[Content_Types].xml": "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>",
        "_rels/.rels": "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>",
        "word/document.xml": f"<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body>{paragrafos}<w:sectPr/></w:body></w:document>",
    }
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for nome, conteudo in arquivos.items(): z.writestr(nome, conteudo)
    return out.getvalue()


def _pdf_bytes(titulo: str, texto: str) -> bytes:
    linhas = [titulo, "", *texto.splitlines()]
    linhas = [linha.encode("latin-1", "replace")[:110] for linha in linhas]
    comandos = [b"BT", b"/F1 12 Tf", b"50 790 Td"]
    for i, linha in enumerate(linhas[:48]):
        if i: comandos.append(b"0 -16 Td")
        comandos.append(b"(" + linha.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)") + b") Tj")
    comandos.append(b"ET")
    stream = b"\n".join(comandos)
    objetos = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>", b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>", b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream"]
    pdf = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, obj in enumerate(objetos, 1): offsets.append(len(pdf)); pdf.extend(f"{i} 0 obj\n".encode() + obj + b"\nendobj\n")
    xref = len(pdf); pdf.extend(f"xref\n0 {len(objetos)+1}\n0000000000 65535 f \n".encode()); pdf.extend(b"".join(f"{o:010d} 00000 n \n".encode() for o in offsets)); pdf.extend(f"trailer\n<< /Size {len(objetos)+1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    return bytes(pdf)


@app.post("/api/documentos/exportar")
async def exportar_documento(req: Request, _: str = Depends(sessao)):
    try: d = await req.json()
    except ValueError: raise HTTPException(400, "JSON inválido")
    titulo, texto = _texto_documento(d)
    formato = str(d.get("formato") or "txt").lower()
    if formato == "docx": dados, media, extensao = _docx_bytes(titulo, texto), "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"
    elif formato == "pdf": dados, media, extensao = _pdf_bytes(titulo, texto), "application/pdf", "pdf"
    elif formato == "md": dados, media, extensao = f"# {titulo}\n\n{texto}\n".encode(), "text/markdown; charset=utf-8", "md"
    else: dados, media, extensao = texto.encode(), "text/plain; charset=utf-8", "txt"
    nome = re.sub(r"[^a-zA-Z0-9_-]+", "-", titulo).strip("-")[:60] or "documento-soia"
    return Response(dados, media_type=media, headers={"content-disposition": f'attachment; filename="{nome}.{extensao}"'})


PROJETO_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,47}$")


def _projeto(nome: str) -> Path:
    if not PROJETO_RE.fullmatch(nome): raise HTTPException(400, "Nome de projeto inválido")
    alvo = (DEVLAB_DIR / nome).resolve()
    if DEVLAB_DIR.resolve() not in alvo.parents: raise HTTPException(400, "Caminho inválido")
    if not alvo.is_dir(): raise HTTPException(404, "Projeto não encontrado")
    return alvo


@app.get("/api/devlab/projetos")
def devlab_projetos(_: str = Depends(sessao)):
    return {"projetos": [{"nome": p.name, "atualizado": p.stat().st_mtime} for p in sorted(DEVLAB_DIR.iterdir()) if p.is_dir()]}


@app.post("/api/devlab/projetos")
async def devlab_criar(req: Request, _: str = Depends(sessao)):
    try: nome = str((await req.json()).get("nome") or "").strip().lower()
    except ValueError: raise HTTPException(400, "JSON inválido")
    if not PROJETO_RE.fullmatch(nome): raise HTTPException(400, "Use letras minúsculas, números, hífen ou sublinhado")
    alvo = DEVLAB_DIR / nome
    if alvo.exists(): raise HTTPException(409, "Projeto já existe")
    alvo.mkdir(parents=True)
    (alvo / "README.md").write_text(f"# {nome}\n\nProjeto criado no DevLab do SOIA.\n", encoding="utf-8")
    return {"nome": nome}


@app.get("/api/devlab/projetos/{nome}/arquivos")
def devlab_arquivos(nome: str, _: str = Depends(sessao)):
    raiz = _projeto(nome)
    arquivos = [str(p.relative_to(raiz)).replace("\\", "/") for p in raiz.rglob("*") if p.is_file() and not p.is_symlink()]
    return {"arquivos": sorted(arquivos)[:500]}


def _arquivo_de_projeto(nome: str, caminho: str) -> Path:
    raiz = _projeto(nome)
    alvo = (raiz / caminho).resolve()
    if raiz not in alvo.parents or alvo.is_symlink(): raise HTTPException(400, "Caminho inválido")
    if len(str(alvo.relative_to(raiz))) > 240: raise HTTPException(400, "Caminho longo demais")
    return alvo


@app.get("/api/devlab/projetos/{nome}/arquivo/{caminho:path}")
def devlab_ler(nome: str, caminho: str, _: str = Depends(sessao)):
    alvo = _arquivo_de_projeto(nome, caminho)
    if not alvo.is_file(): raise HTTPException(404, "Arquivo não encontrado")
    try: conteudo = alvo.read_text(encoding="utf-8")
    except UnicodeDecodeError: raise HTTPException(415, "Arquivo não textual")
    if len(conteudo) > 500_000: raise HTTPException(413, "Arquivo excede 500 KB")
    return {"caminho": caminho, "conteudo": conteudo}


@app.put("/api/devlab/projetos/{nome}/arquivo/{caminho:path}")
async def devlab_gravar(nome: str, caminho: str, req: Request, _: str = Depends(sessao)):
    alvo = _arquivo_de_projeto(nome, caminho)
    try: d = await req.json(); conteudo = str(d.get("conteudo") or "")
    except ValueError: raise HTTPException(400, "JSON inválido")
    if len(conteudo) > 500_000: raise HTTPException(413, "Arquivo excede 500 KB")
    alvo.parent.mkdir(parents=True, exist_ok=True)
    alvo.write_text(conteudo, encoding="utf-8")
    return {"ok": True, "caminho": caminho}


def _auditar(acao: str, resultado: str, detalhes: str = "") -> None:
    with _db_conversas() as con:
        con.execute("INSERT INTO auditoria(ts,acao,resultado,detalhes) VALUES(?,?,?,?)", (time.time(), acao, resultado, detalhes[-2000:]))


@app.get("/api/core/acoes")
def core_acoes(_: str = Depends(sessao)):
    return {"acoes": [{"id": "diagnostico", "nome": "Executar diagnóstico", "descricao": "Hardware, rede e serviços"}, {"id": "gateway", "nome": "Verificar gateway", "descricao": "Saúde do gateway local"}, {"id": "modelos", "nome": "Listar modelos locais", "descricao": "Modelos instalados no Ollama"}]}


@app.post("/api/core/acoes")
async def core_executar(req: Request, _: str = Depends(sessao)):
    try: acao = str((await req.json()).get("acao") or "")
    except ValueError: raise HTTPException(400, "JSON inválido")
    comandos = {"diagnostico": ["/usr/lib/agentos/diagnostico-hardware.sh"], "gateway": ["curl", "-fsS", "http://127.0.0.1:8090/saude"], "modelos": ["ollama", "list"]}
    if acao not in comandos: raise HTTPException(400, "Ação não permitida")
    try: r = subprocess.run(comandos[acao], capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired) as e: _auditar(acao, "erro", str(e)); raise HTTPException(503, "Ação indisponível")
    resultado = "ok" if r.returncode == 0 else "erro"; saida = (r.stdout or r.stderr).strip()[-12000:]
    _auditar(acao, resultado, saida)
    return {"acao": acao, "resultado": resultado, "saida": saida}


@app.post("/api/core/intencao")
async def core_intencao(req: Request, _: str = Depends(sessao)):
    """Converte linguagem natural em uma ação allowlist; nunca executa ações implicitamente."""
    try: texto = str((await req.json()).get("texto") or "").strip().lower()
    except ValueError: raise HTTPException(400, "JSON inválido")
    regras = [("diagnostico", ("diagnóstico", "diagnostico", "hardware", "saúde do sistema")), ("gateway", ("gateway", "serviço de ia", "saude")), ("modelos", ("modelo local", "modelos locais", "ollama"))]
    for acao, termos in regras:
        if any(t in texto for t in termos):
            return {"intencao": acao, "confirmacao_necessaria": False, "mensagem": f"Intenção reconhecida: {acao}. Confirme a execução no painel."}
    return {"intencao": None, "confirmacao_necessaria": True, "mensagem": "Não encontrei uma ação segura correspondente. Nenhum comando foi executado."}


@app.post("/api/agentes/orquestrar")
async def agentes_orquestrar(req: Request, _: str = Depends(sessao)):
    """Planeja uma tarefa multiagente sem executar código arbitrário."""
    try: d = await req.json(); tarefa = str(d.get("tarefa") or "").strip()[:500]
    except ValueError: raise HTTPException(400, "JSON inválido")
    if not tarefa: raise HTTPException(400, "Tarefa obrigatória")
    agentes = sorted(p.name for p in AGENTES_DIR.iterdir() if p.is_dir()) if AGENTES_DIR.exists() else []
    plano = [{"papel": "planejador", "agente": agentes[0] if agentes else None, "acao": "decompor tarefa e solicitar confirmação"}, {"papel": "validador", "agente": agentes[1] if len(agentes) > 1 else None, "acao": "revisar resultado e registrar auditoria"}]
    _auditar("multiagente:planejar", "ok", tarefa)
    return {"tarefa": tarefa, "estado": "planejado", "execucao_automatica": False, "plano": plano}


@app.get("/api/seguranca/permissoes")
def seguranca_permissoes(_: str = Depends(sessao)):
    return {"modo": "deny-by-default", "confirmacao_acoes_sensiveis": True, "allowlist_core": True, "auditoria": True, "sandbox_agentes": True, "permissoes": ["estado", "diagnostico", "modelos", "testes"]}


@app.get("/api/diagnostico/ambiente")
def diagnostico_ambiente(_: str = Depends(sessao)):
    rede = shutil.which("nmcli") is not None
    persistencia = Path("/run/live/medium").exists() and any(Path("/live").glob("*.cfg")) if Path("/live").exists() else False
    return {"wifi_ferramenta": rede, "ollama": shutil.which("ollama") is not None, "ffmpeg": shutil.which("ffmpeg") is not None, "persistencia_live": persistencia, "instalador": Path("/usr/lib/finish-install.d").exists() or Path("/usr/sbin/live-installer-launcher").exists(), "observacao": "Validação de hardware ainda requer execução na ISO."}


@app.post("/api/diagnostico/benchmark")
def diagnostico_benchmark(_: str = Depends(sessao)):
    inicio = time.perf_counter(); dados = {"cpu_percent": psutil.cpu_percent(interval=0.2), "memoria_percent": psutil.virtual_memory().percent, "disco_percent": psutil.disk_usage("/").percent}; dados["duracao_ms"] = round((time.perf_counter() - inicio) * 1000, 2)
    _auditar("benchmark:recursos", "ok", json.dumps(dados)); return dados


@app.get("/api/core/auditoria")
def core_auditoria(limite: int = 100, _: str = Depends(sessao)):
    with _db_conversas() as con:
        rows = con.execute("SELECT ts, acao, resultado, detalhes FROM auditoria ORDER BY id DESC LIMIT ?", (max(1, min(limite, 200)),)).fetchall()
    return {"eventos": [dict(r) for r in rows]}


@app.get("/api/testlab")
def testlab(_: str = Depends(sessao)):
    return {"testes": [{"id": "python-sintaxe", "nome": "Sintaxe Python", "descricao": "Compila os serviços Python do SOIA"}, {"id": "shell-sintaxe", "nome": "Sintaxe Shell", "descricao": "Valida os scripts instalados"}], "isolamento": "allowlist"}


@app.post("/api/testlab/executar")
async def testlab_executar(req: Request, _: str = Depends(sessao)):
    try: alvo = str((await req.json()).get("teste") or "")
    except ValueError: raise HTTPException(400, "JSON inválido")
    base = Path("/opt/agentos")
    comandos = {"python-sintaxe": ["python3", "-m", "py_compile", str(base / "gateway/gateway.py"), str(base / "dashboard/app.py")], "shell-sintaxe": ["bash", "-n", str(base / "bin/agentos")]}
    if alvo not in comandos: raise HTTPException(400, "Teste não permitido")
    try: r = subprocess.run(comandos[alvo], capture_output=True, text=True, timeout=120, env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"})
    except (OSError, subprocess.TimeoutExpired) as e: _auditar(f"testlab:{alvo}", "erro", str(e)); raise HTTPException(503, "Teste indisponível")
    resultado = "ok" if r.returncode == 0 else "erro"; saida = (r.stdout or r.stderr).strip()[-12000:]
    _auditar(f"testlab:{alvo}", resultado, saida)
    return {"teste": alvo, "resultado": resultado, "saida": saida}


@app.get("/api/studio")
def studio(_: str = Depends(sessao)):
    arquivos = [{"nome": str(p.relative_to(MEDIA_DIR)), "tamanho": p.stat().st_size} for p in MEDIA_DIR.rglob("*") if p.is_file() and not p.is_symlink()]
    return {"ffmpeg": shutil.which("ffmpeg") is not None, "ffprobe": shutil.which("ffprobe") is not None, "arquivos": arquivos[:500]}


@app.post("/api/studio/info")
async def studio_info(req: Request, _: str = Depends(sessao)):
    try: caminho = str((await req.json()).get("arquivo") or "")
    except ValueError: raise HTTPException(400, "JSON inválido")
    alvo = (MEDIA_DIR / caminho).resolve()
    if MEDIA_DIR.resolve() not in alvo.parents or not alvo.is_file(): raise HTTPException(404, "Mídia não encontrada")
    if not shutil.which("ffprobe"): raise HTTPException(503, "ffprobe não está instalado")
    r = subprocess.run(["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", str(alvo)], capture_output=True, text=True, timeout=60)
    if r.returncode != 0: raise HTTPException(422, "Não consegui ler os metadados")
    return json.loads(r.stdout)


@app.post("/api/studio/operar")
async def studio_operar(req: Request, _: str = Depends(sessao)):
    try: d = await req.json(); operacao = str(d.get("operacao") or ""); arquivo = str(d.get("arquivo") or "")
    except ValueError: raise HTTPException(400, "JSON inválido")
    if operacao not in {"thumbnail", "normalizar-audio"}: raise HTTPException(400, "Operação não permitida")
    alvo = (MEDIA_DIR / arquivo).resolve()
    if MEDIA_DIR.resolve() not in alvo.parents or not alvo.is_file(): raise HTTPException(404, "Mídia não encontrada")
    if not shutil.which("ffmpeg"): raise HTTPException(503, "ffmpeg não está instalado")
    saida = alvo.with_name(f"{alvo.stem}-soia-{operacao}.png" if operacao == "thumbnail" else f"{alvo.stem}-soia-normalizado.mp4")
    comando = ["ffmpeg", "-y", "-i", str(alvo)] + (["-frames:v", "1", str(saida)] if operacao == "thumbnail" else ["-af", "loudnorm", str(saida)])
    r = subprocess.run(comando, capture_output=True, text=True, timeout=300); _auditar(f"studio:{operacao}", "ok" if r.returncode == 0 else "erro", r.stderr)
    if r.returncode != 0: raise HTTPException(422, "Falha no processamento de mídia")
    return {"operacao": operacao, "arquivo": str(saida.relative_to(MEDIA_DIR))}


@app.get("/api/publisher")
def publisher(_: str = Depends(sessao)):
    with _db_conversas() as con: rows = con.execute("SELECT * FROM publisher_drafts ORDER BY atualizada DESC LIMIT 100").fetchall()
    return {"plataformas": [{"id": "youtube", "nome": "YouTube", "autenticado": False}, {"id": "tiktok", "nome": "TikTok", "autenticado": False}, {"id": "kwai", "nome": "Kwai", "autenticado": False}], "rascunhos": [dict(r) for r in rows]}


@app.get("/api/publisher/oauth/{plataforma}")
def publisher_oauth(plataforma: str, _: str = Depends(sessao)):
    plataforma = plataforma.lower(); bases = {"youtube": ("SOIA_YOUTUBE_CLIENT_ID", "https://accounts.google.com/o/oauth2/v2/auth", "https://www.googleapis.com/auth/youtube.upload"), "tiktok": ("SOIA_TIKTOK_CLIENT_ID", "https://www.tiktok.com/v2/auth/authorize/", "video.upload"), "kwai": ("SOIA_KWAI_CLIENT_ID", "https://open.kuaishou.com/oauth2/authorize", "video.upload")}
    if plataforma not in bases: raise HTTPException(404, "Plataforma não suportada")
    env, base, scope = bases[plataforma]; client = os.environ.get(env, "")
    if not client: return {"autenticado": False, "configurado": False, "mensagem": f"Configure {env} no serviço do painel."}
    callback = f"http://127.0.0.1:8080/api/publisher/oauth/callback/{plataforma}"
    return {"autenticado": False, "configurado": True, "url": base + "?" + urlencode({"client_id": client, "redirect_uri": callback, "response_type": "code", "scope": scope, "state": secrets.token_urlsafe(18)})}


@app.get("/api/publisher/oauth/callback/{plataforma}")
def publisher_oauth_callback(plataforma: str, code: str = "", _: str = Depends(sessao)):
    if not code: raise HTTPException(400, "Código OAuth ausente")
    _auditar(f"publisher:oauth:{plataforma}", "pendente", "Código recebido; troca de token exige client secret configurado")
    return {"ok": False, "estado": "pendente_configuracao", "mensagem": "Configure o client secret e conclua a troca de token no serviço do Publisher."}


@app.post("/api/publisher/drafts")
async def publisher_draft(req: Request, _: str = Depends(sessao)):
    try: d = await req.json()
    except ValueError: raise HTTPException(400, "JSON inválido")
    plataforma = str(d.get("plataforma") or "").lower(); titulo = str(d.get("titulo") or "")[:200]; descricao = str(d.get("descricao") or "")[:5000]; arquivo = str(d.get("arquivo") or "")[:500]
    if plataforma not in {"youtube", "tiktok", "kwai"} or not titulo: raise HTTPException(400, "Plataforma ou título inválido")
    ident = str(uuid.uuid4()); agora = time.time()
    with _db_conversas() as con: con.execute("INSERT INTO publisher_drafts VALUES(?,?,?,?,?,?,?,?)", (ident, plataforma, titulo, descricao, arquivo, "rascunho", agora, agora))
    return {"id": ident, "estado": "rascunho"}


@app.get("/api/modelos/local")
def modelos_locais(_: str = Depends(sessao)):
    if not shutil.which("ollama"): return {"modelos": [], "ativo": False}
    r = subprocess.run(["ollama", "list"], capture_output=True, text=True, timeout=30)
    linhas = [x.split()[0] for x in r.stdout.splitlines()[1:] if x.split()]
    return {"modelos": linhas, "ativo": r.returncode == 0}


MODELO_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$")


@app.post("/api/modelos/local/baixar")
async def modelo_baixar(req: Request, _: str = Depends(sessao)):
    try: nome = str((await req.json()).get("modelo") or "")
    except ValueError: raise HTTPException(400, "JSON inválido")
    if not MODELO_RE.fullmatch(nome) or not shutil.which("ollama"): raise HTTPException(400, "Modelo inválido ou Ollama ausente")
    r = subprocess.run(["ollama", "pull", nome], capture_output=True, text=True, timeout=1800); _auditar("modelo:baixar", "ok" if r.returncode == 0 else "erro", r.stdout or r.stderr)
    return {"resultado": "ok" if r.returncode == 0 else "erro", "saida": (r.stdout or r.stderr)[-4000:]}


@app.delete("/api/modelos/local/{modelo:path}")
def modelo_remover(modelo: str, _: str = Depends(sessao)):
    if not MODELO_RE.fullmatch(modelo) or not shutil.which("ollama"): raise HTTPException(400, "Modelo inválido ou Ollama ausente")
    r = subprocess.run(["ollama", "rm", modelo], capture_output=True, text=True, timeout=120); _auditar("modelo:remover", "ok" if r.returncode == 0 else "erro", r.stdout or r.stderr)
    if r.returncode != 0: raise HTTPException(422, (r.stderr or r.stdout)[-500:])
    return {"ok": True}


@app.get("/api/documentos")
def documentos(_: str = Depends(sessao)):
    with _db_conversas() as con: rows = con.execute("SELECT id,titulo,criada,atualizada,length(texto) AS caracteres FROM documentos ORDER BY atualizada DESC LIMIT 100").fetchall()
    return {"documentos": [dict(r) for r in rows]}


@app.post("/api/documentos")
async def salvar_documento(req: Request, _: str = Depends(sessao)):
    try: d = await req.json()
    except ValueError: raise HTTPException(400, "JSON inválido")
    titulo, texto = _texto_documento(d); ident = str(d.get("id") or uuid.uuid4()); agora = time.time()
    with _db_conversas() as con: con.execute("INSERT INTO documentos VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET titulo=excluded.titulo,texto=excluded.texto,atualizada=excluded.atualizada", (ident, titulo, texto, agora, agora))
    return {"id": ident, "titulo": titulo, "atualizada": agora}


@app.get("/api/documentos/{documento_id}")
def obter_documento(documento_id: str, _: str = Depends(sessao)):
    try: ident = str(uuid.UUID(documento_id))
    except ValueError: raise HTTPException(400, "Documento inválido")
    with _db_conversas() as con: row = con.execute("SELECT * FROM documentos WHERE id=?", (ident,)).fetchone()
    if not row: raise HTTPException(404, "Documento não encontrado")
    return dict(row)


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


@app.get("/api/modelos/recomendados")
def modelos_recomendados(_: str = Depends(sessao)):
    ram = round(psutil.virtual_memory().total / (1024 ** 3))
    return {"ram_gb": ram, "modelos": [{**m, "recomendado": ram >= m["ram_gb"]} for m in MODELOS_RECOMENDADOS]}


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
