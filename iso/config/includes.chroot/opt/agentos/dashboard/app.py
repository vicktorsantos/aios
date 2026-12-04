"""AgentOS - painel web.

Mostra o estado do notebook e dos agentes, e permite ligar, desligar,
reiniciar e ler os logs de cada agente. Protegido por usuário e senha.
"""
import hashlib
import hmac
import json
import os
import re
import sqlite3
import subprocess
import time
import urllib.request
from pathlib import Path

import psutil
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.responses import HTMLResponse
from fastapi.security import HTTPBasic, HTTPBasicCredentials

AGENTES_DIR = Path(os.environ.get("AGENTOS_AGENTES", "/opt/agentos/agents"))
CTL = os.environ.get("AGENTOS_CTL", "/opt/agentos/bin/agentos-ctl")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
GATEWAY_URL = os.environ.get("AGENTOS_GATEWAY", "http://127.0.0.1:8090")
DB_GATEWAY = os.environ.get("AGENTOS_GATEWAY_DB", "/var/lib/agentos-gateway/gateway.db")
USUARIO = os.environ.get("PAINEL_USUARIO", "admin")
SENHA_HASH = os.environ.get("PAINEL_SENHA_HASH", "")  # salt_hex:hash_hex (pbkdf2-sha256)
NOME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
ACOES = {"iniciar", "parar", "reiniciar"}

app = FastAPI(title="AgentOS", docs_url=None, redoc_url=None, openapi_url=None)
seguranca = HTTPBasic(realm="AgentOS")
_logins_ok: set[str] = set()


def autentica(cred: HTTPBasicCredentials = Depends(seguranca)) -> str:
    chave = hashlib.sha256(f"{cred.username}\0{cred.password}".encode()).hexdigest()
    if chave in _logins_ok:
        return cred.username
    ok = False
    try:
        salt_hex, hash_hex = SENHA_HASH.split(":", 1)
        calc = hashlib.pbkdf2_hmac("sha256", cred.password.encode(), bytes.fromhex(salt_hex), 200_000).hex()
        ok = hmac.compare_digest(cred.username, USUARIO) and hmac.compare_digest(calc, hash_hex)
    except ValueError:
        ok = False
    if not ok:
        time.sleep(1.5)  # dificulta tentativas de adivinhar a senha
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuário ou senha incorretos",
                            headers={"WWW-Authenticate": 'Basic realm="AgentOS"'})
    _logins_ok.add(chave)
    return cred.username


def _run(cmd: list[str], timeout: int = 15) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def _valida(nome: str) -> str:
    if not NOME_RE.match(nome) or not (AGENTES_DIR / nome).is_dir():
        raise HTTPException(404, "Agente não encontrado")
    return nome


def _estado_agente(nome: str) -> dict:
    unit = f"agentos-agent@{nome}.service"
    props = {}
    try:
        r = _run(["systemctl", "show", unit, "-p", "ActiveState", "-p", "SubState",
                  "-p", "MemoryCurrent", "-p", "UnitFileState", "-p", "ActiveEnterTimestamp", "-p", "NRestarts"])
        for linha in r.stdout.splitlines():
            if "=" in linha:
                k, v = linha.split("=", 1)
                props[k] = v
    except (OSError, subprocess.SubprocessError):
        pass
    mem = props.get("MemoryCurrent", "")
    env = AGENTES_DIR / nome / ".env"
    return {
        "nome": nome,
        "estado": props.get("ActiveState", "desconhecido"),
        "sub": props.get("SubState", ""),
        "no_boot": props.get("UnitFileState") == "enabled",
        "memoria_mb": round(int(mem) / 1048576, 1) if mem.isdigit() else None,
        "desde": props.get("ActiveEnterTimestamp", ""),
        "reinicios": props.get("NRestarts", "0"),
        "modificado": time.strftime("%d/%m %H:%M", time.localtime(env.stat().st_mtime)) if env.exists() else "",
    }


def _ollama() -> dict:
    try:
        with urllib.request.urlopen(f"{OLLAMA_URL}/api/tags", timeout=1.5) as r:
            dados = json.load(r)
        return {"ativo": True, "modelos": [m.get("name") for m in dados.get("models", [])]}
    except Exception:
        return {"ativo": False, "modelos": []}


def _gateway() -> dict:
    try:
        with urllib.request.urlopen(f"{GATEWAY_URL}/saude", timeout=1.5) as r:
            return {"ativo": True, **json.load(r)}
    except Exception:
        return {"ativo": False}


def _uso() -> dict:
    """Consumo de tokens registrado pelo gateway: hoje (por agente) e últimos 30 dias."""
    vazio = {"hoje": {}, "total_hoje": {}, "mes": {}}
    if not os.path.exists(DB_GATEWAY):
        return vazio
    try:
        con = sqlite3.connect(f"file:{DB_GATEWAY}?mode=ro", uri=True, timeout=2)
        hoje = time.strftime("%Y-%m-%d")
        mes = time.strftime("%Y-%m-%d", time.localtime(time.time() - 29 * 86400))
        sql = ("SELECT agente, COUNT(*), SUM(origem='local'), SUM(origem='cache'), SUM(origem='nuvem'), "
               "SUM(entrada+cache_lido+cache_escrito), SUM(saida), SUM(custo), SUM(economia) FROM uso WHERE dia >= ? GROUP BY agente")
        def linhas(desde):
            out = {}
            for r in con.execute(sql, (desde,)):
                v = [x or 0 for x in r[1:]]
                out[r[0]] = {"chamadas": v[0], "local": v[1], "cache": v[2], "nuvem": v[3], "tok_entrada": v[4],
                             "tok_saida": v[5], "custo": round(v[6], 4), "economia": round(v[7], 4)}
            return out
        def soma(d):
            t = {"chamadas": 0, "local": 0, "cache": 0, "nuvem": 0, "tok_entrada": 0, "tok_saida": 0, "custo": 0.0, "economia": 0.0}
            for v in d.values():
                for k in t:
                    t[k] += v[k]
            t["custo"], t["economia"] = round(t["custo"], 4), round(t["economia"], 4)
            return t
        h, m = linhas(hoje), linhas(mes)
        con.close()
        return {"hoje": h, "total_hoje": soma(h), "mes": soma(m)}
    except sqlite3.Error:
        return vazio


def _temperatura():
    try:
        temps = psutil.sensors_temperatures()
        valores = [t.current for lista in temps.values() for t in lista if t.current]
        return round(max(valores)) if valores else None
    except Exception:
        return None


@app.get("/api/estado")
def estado(_: str = Depends(autentica)):
    mem = psutil.virtual_memory()
    swap = psutil.swap_memory()
    disco = psutil.disk_usage("/")
    bat = psutil.sensors_battery() if hasattr(psutil, "sensors_battery") else None
    agentes = sorted(p.name for p in AGENTES_DIR.iterdir() if p.is_dir()) if AGENTES_DIR.exists() else []
    return {
        "sistema": {
            "cpu": psutil.cpu_percent(interval=0.3),
            "carga": [round(x, 2) for x in os.getloadavg()],
            "mem_usada_gb": round((mem.total - mem.available) / 1e9, 1),
            "mem_total_gb": round(mem.total / 1e9, 1),
            "mem_pct": mem.percent,
            "swap_pct": swap.percent,
            "disco_usado_gb": round(disco.used / 1e9, 1),
            "disco_total_gb": round(disco.total / 1e9, 1),
            "disco_pct": disco.percent,
            "temperatura": _temperatura(),
            "bateria": round(bat.percent) if bat else None,
            "na_tomada": bat.power_plugged if bat else None,
            "ligado_ha_h": round((time.time() - psutil.boot_time()) / 3600, 1),
        },
        "ollama": _ollama(),
        "gateway": _gateway(),
        "uso": _uso(),
        "agentes": [_estado_agente(n) for n in agentes],
    }


@app.post("/api/agentes/{nome}/{acao}")
def controla(nome: str, acao: str, _: str = Depends(autentica)):
    _valida(nome)
    if acao not in ACOES:
        raise HTTPException(400, "Ação inválida")
    r = _run(["sudo", "-n", CTL, acao, nome], timeout=60)
    if r.returncode != 0:
        raise HTTPException(500, (r.stderr or r.stdout or "falhou").strip()[-500:])
    return {"ok": True}


@app.get("/api/agentes/{nome}/logs")
def logs(nome: str, linhas: int = 150, _: str = Depends(autentica)):
    _valida(nome)
    linhas = max(10, min(linhas, 1000))
    r = _run(["journalctl", "-u", f"agentos-agent@{nome}.service", "-n", str(linhas), "--no-pager", "-o", "short-iso"])
    return {"logs": r.stdout or r.stderr}


@app.get("/", response_class=HTMLResponse)
def inicio(_: str = Depends(autentica)):
    return PAGINA


PAGINA = """<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>AgentOS</title>
<style>
:root{--bg:#0f1115;--card:#171a21;--borda:#262a33;--txt:#e6e8ec;--sub:#8b93a1;--ok:#3ecf8e;--err:#ef5b5b;--warn:#f5b84a;--ac:#6c8cff}
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--txt)}
header{display:flex;align-items:center;justify-content:space-between;padding:16px 22px;border-bottom:1px solid var(--borda)}
h1{font-size:18px;margin:0;letter-spacing:.3px}h1 span{color:var(--ac)}
main{max-width:1100px;margin:0 auto;padding:20px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:22px}
.card{background:var(--card);border:1px solid var(--borda);border-radius:10px;padding:14px}
.rot{color:var(--sub);font-size:12px;text-transform:uppercase;letter-spacing:.6px}.val{font-size:22px;font-weight:600;margin-top:4px}
.barra{height:5px;background:var(--borda);border-radius:3px;margin-top:8px;overflow:hidden}.barra i{display:block;height:100%;background:var(--ac)}
h2{font-size:15px;margin:0 0 10px}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--borda)}th{color:var(--sub);font-weight:500;font-size:12px}
.pill{display:inline-flex;align-items:center;gap:6px}.pill:before{content:"";width:8px;height:8px;border-radius:50%;background:var(--sub)}
.active:before{background:var(--ok)}.failed:before{background:var(--err)}.activating:before{background:var(--warn)}
button{background:#222733;color:var(--txt);border:1px solid var(--borda);border-radius:6px;padding:5px 10px;cursor:pointer;font:inherit;font-size:13px;margin-right:4px}
button:hover{border-color:var(--ac)}
pre{background:#0b0d10;border:1px solid var(--borda);border-radius:8px;padding:12px;max-height:420px;overflow:auto;font-size:12px;white-space:pre-wrap;word-break:break-word}
.sub{color:var(--sub);font-size:12px}
</style></head><body>
<header><h1><span>●</span> AgentOS</h1><div class="sub" id="ollama"></div></header>
<main>
<div class="grid" id="sis"></div>
<div class="card" style="margin-bottom:16px"><h2>Tokens e custo <span class="sub" id="gw"></span></h2><div class="grid" id="tok" style="margin:0"></div></div>
<div class="card"><h2>Agentes</h2>
<table><thead><tr><th>Agente</th><th>Estado</th><th>Memória</th><th>Hoje (IA)</th><th>Custo hoje</th><th></th></tr></thead><tbody id="ag"></tbody></table>
<p class="sub">Para criar um agente, no terminal do notebook: <code>agentos novo &lt;nome&gt;</code></p></div>
<div class="card" id="logbox" style="margin-top:16px;display:none"><h2 id="logtit"></h2><pre id="log"></pre></div>
</main>
<script>
const nomes={active:"rodando",inactive:"parado",failed:"com falha",activating:"iniciando",deactivating:"parando"};
function cartao(r,v,p){return `<div class="card"><div class="rot">${r}</div><div class="val">${v}</div>${p!=null?`<div class="barra"><i style="width:${p}%"></i></div>`:""}</div>`}
let u;
async function atualiza(){
  const r=await fetch("/api/estado");if(!r.ok)return;const d=await r.json();const s=d.sistema;
  document.getElementById("sis").innerHTML=
    cartao("CPU",s.cpu+"%",s.cpu)+cartao("Memória",s.mem_usada_gb+" / "+s.mem_total_gb+" GB",s.mem_pct)+
    cartao("Disco",s.disco_usado_gb+" / "+s.disco_total_gb+" GB",s.disco_pct)+
    cartao("Temperatura",s.temperatura!=null?s.temperatura+" °C":"-")+
    cartao("Bateria",s.bateria!=null?s.bateria+"%"+(s.na_tomada?" ⚡":""):"-",s.bateria)+
    cartao("Ligado há",s.ligado_ha_h+" h");
  document.getElementById("ollama").textContent=d.ollama.ativo?("IA local: "+(d.ollama.modelos.join(", ")||"sem modelos")):"IA local: Ollama parado";
  document.getElementById("ag").innerHTML=d.agentes.map(a=>`<tr><td><b>${a.nome}</b></td>
   <td><span class="pill ${a.estado}">${nomes[a.estado]||a.estado}</span></td>
   <td>${a.memoria_mb!=null?a.memoria_mb+" MB":"-"}</td><td class="sub">${(u=d.uso.hoje[a.nome])?`${u.chamadas} chamadas · ${u.local} local · ${u.cache} cache · ${u.nuvem} nuvem`:"-"}</td><td>${u?"US$ "+u.custo.toFixed(4):"-"}</td>
   <td style="white-space:nowrap">${a.estado==="active"?`<button onclick="acao('${a.nome}','reiniciar')">Reiniciar</button><button onclick="acao('${a.nome}','parar')">Parar</button>`:`<button onclick="acao('${a.nome}','iniciar')">Iniciar</button>`}
   <button onclick="verLogs('${a.nome}')">Logs</button></td></tr>`).join("")||`<tr><td colspan=6 class="sub">Nenhum agente ainda.</td></tr>`;
  const t=d.uso.total_hoje||{},m=d.uso.mes||{},semCusto=t.chamadas?Math.round(100*(t.local+t.cache)/t.chamadas):0;
  const pe=(x)=>x&&(x.custo+x.economia)>0?Math.round(100*x.economia/(x.custo+x.economia)):0;
  document.getElementById("tok").innerHTML=cartao("Gasto hoje","US$ "+(t.custo||0).toFixed(4))+cartao("Economizado hoje","US$ "+(t.economia||0).toFixed(4))+
    cartao("Economia hoje",pe(t)+"%",pe(t))+cartao("Chamadas sem custo",semCusto+"%",semCusto)+
    cartao("Gasto 30 dias","US$ "+(m.custo||0).toFixed(2))+cartao("Economia 30 dias","US$ "+(m.economia||0).toFixed(2));
  document.getElementById("gw").textContent=d.gateway.ativo?("· gateway ativo"+(d.gateway.chave_nuvem?" · nuvem configurada":" · só IA local")):"· gateway parado";
}
async function acao(n,a){const r=await fetch(`/api/agentes/${n}/${a}`,{method:"POST"});if(!r.ok)alert((await r.json()).detail);setTimeout(atualiza,800)}
let logAtual=null;
async function verLogs(n){logAtual=n;document.getElementById("logbox").style.display="block";document.getElementById("logtit").textContent="Logs: "+n;carregaLogs()}
async function carregaLogs(){if(!logAtual)return;const r=await fetch(`/api/agentes/${logAtual}/logs`);const d=await r.json();const el=document.getElementById("log");el.textContent=d.logs||"(sem mensagens)";el.scrollTop=el.scrollHeight}
atualiza();setInterval(atualiza,5000);setInterval(carregaLogs,5000);
</script></body></html>"""
