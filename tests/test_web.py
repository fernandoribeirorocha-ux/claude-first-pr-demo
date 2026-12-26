import hashlib
import hmac
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from grafica import db, whatsapp
from grafica.web import centavos, criar_app
from tests.conftest import FONE
from tests.test_fluxo import orcar


def test_exige_login(entrar):
    c = entrar("gestor")
    c.cookies.clear()
    for rota in ("/", "/atendimento", "/financeiro", "/pedidos/1", "/arquivos/1", "/simulador"):
        r = c.get(rota, follow_redirects=False)
        assert r.status_code == 303 and r.headers["location"] == "/entrar"


def test_todas_as_telas_abrem(m, entrar):
    orcar(m)
    c = entrar("gestor")
    for rota in ("/", "/atendimento?c=1", "/estoque", "/financeiro", "/precos", "/simulador",
                 "/pedidos/novo", "/pedidos/1"):
        assert c.get(rota).status_code == 200, rota


def test_papeis(m, entrar):
    orcar(m)
    c = entrar("producao")
    assert c.post("/pedidos/1/acao/aprovar").status_code == 403
    assert c.get("/financeiro").status_code == 403
    assert c.get("/precos").status_code == 403
    assert entrar("comercial").post("/pedidos/1/acao/aprovar").status_code == 200
    assert m.etapa() == "sinal"


def test_origem_externa_bloqueada(entrar):
    r = entrar("gestor").post("/pedidos/novo", data={"nome": "x", "telefone": "11999990000"},
                              headers={"origin": "https://malicioso.example"})
    assert r.status_code == 403


def test_bloqueio_por_tentativas(entrar):
    c = entrar("gestor")
    for _ in range(6):
        r = c.post("/entrar", data={"login": "gestor", "senha": "errada"})
    assert "Muitas tentativas" in r.text


def test_balcao_prova_e_download(m, entrar):
    c = entrar("gestor")
    r = c.post("/pedidos/novo", data={"nome": "<b>Zé</b>", "telefone": "11 98888-0000"})
    assert "&lt;b&gt;Zé" in r.text
    pid = r.url.path.split("/")[-1]
    c.post(f"/pedidos/{pid}/item", data={"produto_id": m.produto("Banner em lona")["id"],
                                         "qtd": 2, "largura": "100", "altura": "80,5"})
    c.post(f"/pedidos/{pid}/avulso", data={"descricao": "Criação", "qtd": 1, "valor": "1.050,90",
                                           "prazo": 1})
    assert m.um("SELECT preco FROM itens WHERE descricao='Criação'")["preco"] == 105090
    assert "número inválido" in c.post(f"/pedidos/{pid}/avulso", data={
        "descricao": "x", "qtd": 1, "valor": "abc", "prazo": 1}).text
    c.post(f"/pedidos/{pid}/acao/enviar")
    # Contato de balcão nunca escreveu: só recebe o aviso, até responder.
    assert m.ultima()["status"] == "aguardando_janela"
    c.post(f"/pedidos/{pid}/acao/aprovar")
    c.post("/financeiro/1/baixar", data={"forma": "Pix"})
    assert m.etapa(pid) == "arte"
    r = c.post(f"/pedidos/{pid}/prova", files={"arquivo": ("x.exe", b"MZ")})
    assert "PDF, JPG ou PNG" in r.text
    c.post(f"/pedidos/{pid}/prova", files={"arquivo": ("arte.pdf", b"%PDF-1")})
    assert m.etapa(pid) == "prova"
    d = c.get("/arquivos/1")
    assert d.content == b"%PDF-1" and "attachment" in d.headers["content-disposition"]


def test_precos_validados(m, entrar):
    c = entrar("gestor")
    assert "abaixo de 100%" in c.post("/precos/parametros", data={"margem_pct": "95"}).text
    assert m.um("SELECT valor v FROM parametros WHERE chave='margem_pct'")["v"] == 35
    c.post("/precos/material", data={"id": 1, "nome": "Couché 300g SRA3", "unidade": "folha",
                                     "custo": "1,10", "minimo": "300"})
    assert m.um("SELECT custo FROM materiais WHERE id=1")["custo"] == 110


@pytest.mark.parametrize("t,v", [("1.234,56", 123456), ("1234.56", 123456), ("R$ 10", 1000)])
def test_centavos(t, v):
    assert centavos(t) == v


# ---------- modo cloud ----------
@pytest.fixture
def nuvem(cfg):
    cfg.modo, cfg.token, cfg.phone_id = "cloud", "t", "PID"
    cfg.app_secret, cfg.verify_token = "segredo", "verifica"
    return cfg


def payload(msg, phone="PID"):
    return {"entry": [{"changes": [{"value": {
        "metadata": {"phone_number_id": phone}, "contacts": [
            {"wa_id": FONE, "profile": {"name": "Ana"}}], **msg}}]}]}


def texto(ident="w1"):
    return {"messages": [{"id": ident, "from": FONE, "type": "text", "text": {"body": "oi"}}]}


def test_webhook(nuvem, monkeypatch):
    monkeypatch.setattr(whatsapp, "despachar", lambda cfg: 0)
    c = TestClient(criar_app(nuvem))

    def posta(dados, segredo="segredo"):
        corpo = json.dumps(dados).encode()
        ass = "sha256=" + hmac.new(segredo.encode(), corpo, hashlib.sha256).hexdigest()
        return c.post("/webhook", content=corpo, headers={"x-hub-signature-256": ass}).status_code

    def conta():
        con = db.conectar(nuvem.banco)
        n = db.um(con, "SELECT COUNT(*) n FROM mensagens WHERE direcao='entrada'")["n"]
        con.close()
        return n

    q = {"hub.mode": "subscribe", "hub.verify_token": "verifica", "hub.challenge": "42"}
    assert c.get("/webhook", params=q).text == "42"
    assert c.get("/webhook", params=q | {"hub.verify_token": "x"}).status_code == 403
    assert posta(payload(texto()), "outro") == 403 and conta() == 0
    assert posta(payload(texto())) == 200 and conta() == 1
    assert posta(payload(texto())) == 200 and conta() == 1  # reenvio da Meta
    assert posta(payload(texto("w2"), "OUTRO")) == 200 and conta() == 1
    assert posta(payload({"messages": [{"id": "w3", "from": FONE, "type": "audio",
                                        "audio": {"id": "9"}}]})) == 200 and conta() == 2
    assert posta(payload({"statuses": [{"id": "nada", "status": "read"}]})) == 200
    assert c.get("/simulador").status_code == 404


def test_cliente_cloud_envia_e_baixa(nuvem):
    db.iniciar(nuvem.banco)
    pedidos_http = []

    def responder(req):
        pedidos_http.append(req)
        if req.url.path.endswith("/messages"):
            return httpx.Response(200, json={"messages": [{"id": f"wamid.{len(pedidos_http)}"}]})
        if req.url.path.endswith("/M1"):
            return httpx.Response(200, json={"url": "https://lookaside.fbsbx.com/x"})
        return httpx.Response(200, content=b"%PDF")

    from grafica import bot
    with db.transacao(nuvem.banco) as con:
        bot.processar_webhook(con, nuvem, payload({"messages": [{
            "id": "w1", "from": FONE, "type": "document",
            "document": {"id": "M1", "filename": "../../arte.pdf",
                         "mime_type": "application/pdf"}}]}))
    whatsapp.despachar(nuvem, whatsapp.Cloud(nuvem, httpx.MockTransport(responder)))
    assert str(pedidos_http[0].url) == "https://graph.facebook.com/v25.0/PID/messages"
    con = db.conectar(nuvem.banco)
    a = db.um(con, "SELECT * FROM arquivos")
    con.close()
    assert (nuvem.arquivos / a["caminho"]).read_bytes() == b"%PDF"
    assert "/" not in a["caminho"]


def test_cloud_sem_credencial_nao_inicia(cfg):
    cfg.modo = "cloud"
    with pytest.raises(SystemExit, match="WHATSAPP_TOKEN"):
        criar_app(cfg)
