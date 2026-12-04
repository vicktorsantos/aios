"""Agente modelo do AgentOS: assistente no Telegram.

Toda chamada de IA passa pelo gateway do AgentOS (http://127.0.0.1:8090), que
economiza tokens sozinho: cache, IA local para perguntas simples, cache de prompt,
resumo de conversas longas e limite de gasto diário.

MODELO no .env:
  auto               o gateway decide (local para o simples, nuvem para o complexo)  <- recomendado
  local              sempre a IA local (grátis)
  claude-haiku-5-5   sempre a nuvem (ou outro modelo Claude)

Configuração:  agentos config <nome>
Este arquivo é o ponto de partida: adapte a função `responder` para outras tarefas.
Também dá para usar o SDK oficial:
  anthropic.Anthropic(base_url=os.environ["AGENTOS_GATEWAY"], api_key=os.environ["AGENTOS_TOKEN"])
"""
import json
import logging
import os
import time
from pathlib import Path

import requests

NOME = os.environ.get("AGENT_NAME", "agente")
GATEWAY = os.environ.get("AGENTOS_GATEWAY", "http://127.0.0.1:8090").rstrip("/")
TOKEN = os.environ.get("AGENTOS_TOKEN", "")
MODELO = os.environ.get("MODELO", "auto").strip() or "auto"
MAX_TOKENS = int(os.environ.get("MAX_TOKENS", "800"))
INSTRUCOES = os.environ.get(
    "INSTRUCOES",
    "Você é um assistente prestativo. Responda em português do Brasil, de forma clara e objetiva.",
)
TG_TOKEN = os.environ.get("TELEGRAM_TOKEN", "").strip()
TG_IDS = {int(x) for x in os.environ.get("TELEGRAM_IDS_PERMITIDOS", "").replace(" ", "").split(",") if x.lstrip("-").isdigit()}
MAX_TURNOS = int(os.environ.get("MEMORIA_TURNOS", "10"))
DADOS = Path(os.environ.get("STATE_DIRECTORY", "./dados"))
DADOS.mkdir(parents=True, exist_ok=True)
ARQ_HIST = DADOS / "historico.json"

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
log = logging.getLogger(NOME)
sessao = requests.Session()


# ----------------------------------------------------------------- memória --
def carrega_hist() -> dict:
    try:
        return json.loads(ARQ_HIST.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def salva_hist(h: dict) -> None:
    tmp = ARQ_HIST.with_suffix(".tmp")
    tmp.write_text(json.dumps(h, ensure_ascii=False), encoding="utf-8")
    tmp.replace(ARQ_HIST)


historico = carrega_hist()


# --------------------------------------------------------------------- IA ---
def ia(mensagens: list[dict], sistema: str = INSTRUCOES, modelo: str = MODELO, max_tokens: int = MAX_TOKENS) -> str:
    """Chama a IA pelo gateway do AgentOS (formato da API Anthropic)."""
    r = sessao.post(
        f"{GATEWAY}/v1/messages",
        headers={"x-api-key": TOKEN, "anthropic-version": "2023-06-01"},
        json={"model": modelo, "max_tokens": max_tokens, "system": sistema, "messages": mensagens},
        timeout=900,
    )
    if r.status_code != 200:
        try:
            msg = r.json()["error"]["message"]
        except (ValueError, KeyError):
            msg = r.text[:200]
        raise RuntimeError(msg)
    d = r.json()
    log.info("IA: %s | %s | entrada %s, saída %s tokens", r.headers.get("x-agentos-origem"), d.get("model"),
             d["usage"].get("input_tokens"), d["usage"].get("output_tokens"))
    return "".join(b.get("text", "") for b in d.get("content", []) if b.get("type") == "text").strip()


def responder(chat_id: str, texto: str) -> str:
    """Recebe a mensagem do usuário e devolve a resposta do agente."""
    hist = historico.setdefault(chat_id, [])
    hist.append({"role": "user", "content": texto})
    del hist[:-MAX_TURNOS * 2]
    while hist and hist[0]["role"] != "user":
        hist.pop(0)
    try:
        resposta = ia(hist) or "(sem resposta)"
    except Exception as e:  # noqa: BLE001
        log.error("falha na IA: %s", e)
        hist.pop()
        return f"Não consegui falar com a IA agora: {e}"
    hist.append({"role": "assistant", "content": resposta})
    salva_hist(historico)
    return resposta


# --------------------------------------------------------------- Telegram ---
API = f"https://api.telegram.org/bot{TG_TOKEN}"


def tg(metodo: str, **dados):
    r = sessao.post(f"{API}/{metodo}", json=dados, timeout=70)
    r.raise_for_status()
    return r.json().get("result")


def envia(chat_id: int, texto: str) -> None:
    for i in range(0, len(texto), 4000):  # limite do Telegram: 4096 caracteres
        tg("sendMessage", chat_id=chat_id, text=texto[i:i + 4000])


def trata(msg: dict) -> None:
    chat_id = msg["chat"]["id"]
    usuario = msg.get("from", {}).get("id")
    texto = (msg.get("text") or "").strip()
    if not texto:
        return
    if texto == "/id" or not TG_IDS:
        envia(chat_id, f"Seu ID do Telegram é {usuario}.\nPara liberar o acesso, coloque em "
                       f"TELEGRAM_IDS_PERMITIDOS no .env do agente '{NOME}' e reinicie.")
        return
    if usuario not in TG_IDS:
        log.warning("mensagem ignorada de usuário não autorizado %s", usuario)
        return
    if texto == "/start":
        envia(chat_id, f"Olá! Sou o agente '{NOME}'. Pode mandar sua pergunta. /limpar apaga a conversa.")
        return
    if texto == "/limpar":
        historico.pop(str(chat_id), None)
        salva_hist(historico)
        envia(chat_id, "Conversa apagada.")
        return
    tg("sendChatAction", chat_id=chat_id, action="typing")
    envia(chat_id, responder(str(chat_id), texto))


def loop_telegram() -> None:
    eu = tg("getMe")
    log.info("conectado ao Telegram como @%s | modelo: %s", eu.get("username"), MODELO)
    offset = None
    while True:
        try:
            atualizacoes = tg("getUpdates", timeout=50, offset=offset, allowed_updates=["message"]) or []
            for u in atualizacoes:
                offset = u["update_id"] + 1
                if "message" in u:
                    try:
                        trata(u["message"])
                    except Exception:  # noqa: BLE001
                        log.exception("erro ao tratar mensagem")
        except requests.RequestException as e:
            log.warning("sem conexão com o Telegram (%s); tentando de novo em 10s", type(e).__name__)
            time.sleep(10)


def main() -> None:
    log.info("agente '%s' iniciado", NOME)
    if TG_TOKEN:
        loop_telegram()
        return
    log.warning("TELEGRAM_TOKEN não configurado. Rode 'agentos config %s' e preencha. Aguardando...", NOME)
    while True:
        time.sleep(600)
        log.info("ainda aguardando configuração (TELEGRAM_TOKEN vazio)")


if __name__ == "__main__":
    main()
