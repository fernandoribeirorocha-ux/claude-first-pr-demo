"""Fila de saída e cliente da WhatsApp Cloud API.

As regras de negócio só gravam mensagens na fila, dentro da própria transação. O envio
acontece depois da confirmação, em `despachar`: se a Meta falhar, o pedido não se perde.
"""
import hashlib
import hmac
import json
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone

import httpx

from . import db
from .db import um

log = logging.getLogger("grafica.whatsapp")
JANELA = timedelta(hours=24)
MODELO_RETOMADA = "atualizacao_pedido"
EXTENSOES = {".pdf", ".jpg", ".jpeg", ".png", ".webp", ".ai", ".cdr", ".psd", ".eps", ".tif",
             ".tiff", ".zip", ".svg"}
TAMANHO_MAX = 40 * 1024 * 1024


def telefone(texto: str) -> str:
    num = re.sub(r"\D", "", texto)
    if len(num) in (10, 11):
        num = "55" + num
    if not 12 <= len(num) <= 15:
        raise ValueError("Telefone inválido; informe DDD e número.")
    return num


def variantes(num: str) -> list[str]:
    """A Meta pode identificar um celular brasileiro sem o nono dígito."""
    if num.startswith("55") and len(num) == 13 and num[4] == "9":
        return [num, num[:4] + num[5:]]
    if num.startswith("55") and len(num) == 12 and num[4] in "6789":
        return [num, num[:4] + "9" + num[4:]]
    return [num]


def contato(con, num: str, nome: str = "") -> int:
    for v in variantes(num):
        c = um(con, "SELECT id, nome FROM contatos WHERE telefone=?", v)
        if c:
            if nome and not c["nome"]:
                con.execute("UPDATE contatos SET nome=? WHERE id=?", (nome, c["id"]))
            return c["id"]
    return con.execute("INSERT INTO contatos(telefone,nome,criado_em) VALUES(?,?,?)",
                       (num, nome, db.agora())).lastrowid


def enfileirar(con, contato_id: int, texto: str, opcoes=(), *, arquivo_id=None, modelo=None,
               params=None, pedido_id=None, autor="robô") -> int:
    """opcoes: tuplas (id, título, descrição). Até 3 viram botões; acima disso, lista."""
    # O corpo de mensagem com botões aceita no máximo 1.024 caracteres.
    if opcoes and len(texto) > 1024 and not arquivo_id:
        enfileirar(con, contato_id, texto[:4096], pedido_id=pedido_id, autor=autor)
        texto = "Confira a mensagem acima e escolha uma opção:"
    opcoes = [(i, t[:24 if len(opcoes) > 3 else 20], d[:72]) for i, t, d in opcoes][:10]
    if opcoes:
        con.execute("UPDATE contatos SET opcoes=? WHERE id=?", (db.js(opcoes), contato_id))
    return con.execute(
        "INSERT INTO mensagens(contato_id,direcao,texto,opcoes,arquivo_id,modelo,modelo_params,"
        "pedido_id,status,autor,criado_em) VALUES(?,'saida',?,?,?,?,?,?,'fila',?,?)",
        (contato_id, texto, db.js(opcoes), arquivo_id, modelo, db.js(params or []), pedido_id,
         autor, db.agora())).lastrowid


def janela_aberta(ultima_entrada: str | None) -> bool:
    return bool(ultima_entrada) and (
        datetime.now(timezone.utc) - datetime.fromisoformat(ultima_entrada) < JANELA)


def liberar_pendentes(con, contato_id: int) -> int:
    """O cliente respondeu: o que esperava a janela de 24 horas volta para a fila."""
    return con.execute("UPDATE mensagens SET status='fila' WHERE contato_id=? "
                       "AND status='aguardando_janela'", (contato_id,)).rowcount


def assinatura_valida(segredo: str, corpo: bytes, cabecalho: str) -> bool:
    esperado = "sha256=" + hmac.new(segredo.encode(), corpo, hashlib.sha256).hexdigest()
    return hmac.compare_digest(esperado.encode(), (cabecalho or "").encode())


# ---------- montagem dos envios ----------
def corpo_livre(numero: str, texto: str, opcoes: list, midia: dict | None) -> dict:
    base = {"messaging_product": "whatsapp", "recipient_type": "individual", "to": numero}
    if not opcoes:
        if midia:
            tipo = midia["type"]
            return base | {"type": tipo, tipo: midia[tipo] | {"caption": texto}}
        return base | {"type": "text", "text": {"body": texto}}
    if len(opcoes) <= 3:
        inter = {"type": "button", "body": {"text": texto}, "action": {"buttons": [
            {"type": "reply", "reply": {"id": i, "title": t}} for i, t, _ in opcoes]}}
        if midia:
            inter["header"] = midia
    else:
        inter = {"type": "list", "body": {"text": texto}, "action": {
            "button": "Ver opções", "sections": [{"title": "Opções", "rows": [
                {"id": i, "title": t} | ({"description": d} if d else {}) for i, t, d in opcoes]}]}}
    return base | {"type": "interactive", "interactive": inter}


def corpo_modelo(numero: str, nome: str, params: list[str]) -> dict:
    return {"messaging_product": "whatsapp", "to": numero, "type": "template", "template": {
        "name": nome, "language": {"code": "pt_BR"}, "components": [
            {"type": "body", "parameters": [{"type": "text", "text": x} for x in params]}]}}


class Passageiro(RuntimeError):
    """Falha do lado da Meta que costuma se resolver sozinha."""


class Cloud:
    def __init__(self, cfg, transporte=None):
        self.cfg = cfg
        self.http = httpx.Client(
            base_url=f"https://graph.facebook.com/{cfg.versao}/", timeout=20, transport=transporte,
            headers={"Authorization": f"Bearer {cfg.token}"})

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.http.close()

    @staticmethod
    def _ok(r: httpx.Response) -> dict:
        if r.is_error:
            tipo = Passageiro if r.status_code >= 500 or r.status_code == 429 else RuntimeError
            raise tipo(f"Meta respondeu {r.status_code}: {r.text[:300]}")
        return r.json()

    def enviar(self, corpo: dict) -> str:
        r = self.http.post(f"{self.cfg.phone_id}/messages", json=corpo)
        return self._ok(r)["messages"][0]["id"]

    def subir(self, caminho, nome: str, mime: str) -> dict:
        with open(caminho, "rb") as f:
            r = self.http.post(f"{self.cfg.phone_id}/media", files={"file": (nome, f, mime)},
                               data={"messaging_product": "whatsapp", "type": mime})
        ident = self._ok(r)["id"]
        if mime in ("image/jpeg", "image/png"):
            return {"type": "image", "image": {"id": ident}}
        return {"type": "document", "document": {"id": ident, "filename": nome}}

    def baixar(self, media_id: str) -> bytes:
        info = self._ok(self.http.get(media_id))
        partes, tam = [], 0
        with self.http.stream("GET", info["url"]) as r:
            if r.is_error:
                r.read()
                self._ok(r)
            for parte in r.iter_bytes():
                tam += len(parte)
                if tam > TAMANHO_MAX:
                    raise RuntimeError("arquivo acima do limite")
                partes.append(parte)
        return b"".join(partes)


class Simulado:
    """Mesma interface da Cloud API, sem rede."""

    def __enter__(self):
        return self

    def __exit__(self, *_):
        pass

    def enviar(self, corpo: dict) -> str:
        return "sim." + secrets.token_hex(8)

    def subir(self, caminho, nome: str, mime: str) -> dict:
        return {"type": "document", "document": {"id": "sim", "filename": nome}}

    def baixar(self, media_id: str) -> bytes:
        raise RuntimeError("sem mídia no modo simulado")


def cliente(cfg):
    return Cloud(cfg) if cfg.modo == "cloud" else Simulado()


def guardar(cfg, nome: str, dados: bytes) -> str:
    """Grava com nome aleatório; o nome original fica só no banco."""
    ext = "." + nome.rsplit(".", 1)[-1].lower() if "." in nome else ""
    if ext not in EXTENSOES:
        raise ValueError("Tipo de arquivo não aceito.")
    if not dados or len(dados) > TAMANHO_MAX:
        raise ValueError("Arquivo vazio ou acima de 40 MB.")
    cfg.arquivos.mkdir(parents=True, exist_ok=True)
    caminho = secrets.token_hex(16) + ext
    (cfg.arquivos / caminho).write_bytes(dados)
    return caminho


# ---------- despacho ----------
def _proxima(cfg):
    """Toma uma mensagem da fila. A marca 'enviando' impede envio em duplicidade."""
    with db.transacao(cfg.banco) as con:
        m = um(con, "SELECT m.*, c.telefone, c.nome, c.ultima_entrada, a.caminho, a.nome arq_nome,"
                    " a.mime FROM mensagens m JOIN contatos c ON c.id=m.contato_id "
                    "LEFT JOIN arquivos a ON a.id=m.arquivo_id WHERE m.status='fila' "
                    "ORDER BY m.id LIMIT 1")
        if m:
            con.execute("UPDATE mensagens SET status='enviando' WHERE id=?", (m["id"],))
        return m


def _marcar(cfg, ident: int, **campos) -> None:
    with db.transacao(cfg.banco) as con:
        con.execute(f"UPDATE mensagens SET {','.join(f'{k}=?' for k in campos)} WHERE id=?",
                    (*campos.values(), ident))


def _enviar_uma(cfg, api, m) -> None:
    if janela_aberta(m["ultima_entrada"]):
        midia = api.subir(cfg.arquivos / m["caminho"], m["arq_nome"], m["mime"]) \
            if m["caminho"] else None
        wamid = api.enviar(corpo_livre(m["telefone"], m["texto"], json.loads(m["opcoes"]), midia))
        _marcar(cfg, m["id"], status="enviada", tipo="livre", wamid=wamid)
    elif m["modelo"]:
        wamid = api.enviar(corpo_modelo(m["telefone"], m["modelo"],
                                        json.loads(m["modelo_params"])))
        _marcar(cfg, m["id"], status="enviada", tipo="modelo", wamid=wamid)
    else:
        # Fora da janela só passa modelo aprovado: avisa e guarda o conteúdo até a resposta.
        con = db.conectar(cfg.banco)
        ja_avisado = um(con, "SELECT 1 FROM mensagens WHERE contato_id=? AND id<>? "
                             "AND status='aguardando_janela'", m["contato_id"], m["id"])
        con.close()
        if not ja_avisado:
            api.enviar(corpo_modelo(m["telefone"], MODELO_RETOMADA, [m["nome"] or "cliente"]))
        _marcar(cfg, m["id"], status="aguardando_janela", tipo="modelo")


def despachar(cfg, api=None) -> int:
    enviadas = 0
    with api or cliente(cfg) as api:
        while m := _proxima(cfg):
            try:
                _enviar_uma(cfg, api, m)
                enviadas += 1
            except Exception as e:  # uma falha não pode travar o restante da fila
                log.warning("Falha ao enviar mensagem %s: %s", m["id"], e)
                _marcar(cfg, m["id"], status="falha", erro=str(e)[:300])
        _baixar_midias(cfg, api)
    return enviadas


def _baixar_midias(cfg, api) -> None:
    con = db.conectar(cfg.banco)
    pend = db.todos(con, "SELECT * FROM arquivos WHERE caminho IS NULL AND media_id IS NOT NULL "
                         "AND erro IS NULL")
    con.close()
    for a in pend:
        caminho, erro = None, None
        try:
            caminho = guardar(cfg, a["nome"], api.baixar(a["media_id"]))
        except (Passageiro, httpx.TransportError) as e:
            log.warning("Arquivo %s fica para a próxima tentativa: %s", a["id"], e)
            continue
        except Exception as e:
            log.warning("Falha ao baixar arquivo %s: %s", a["id"], e)
            erro = str(e)[:300]
        with db.transacao(cfg.banco) as con:
            con.execute("UPDATE arquivos SET caminho=?, erro=? WHERE id=?", (caminho, erro, a["id"]))
