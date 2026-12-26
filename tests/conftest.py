import pytest
from fastapi.testclient import TestClient

from grafica import bot, db, whatsapp
from grafica.config import Config
from grafica.web import cifrar, criar_app

FONE = "5511999990001"


class ApiFalsa(whatsapp.Simulado):
    def __init__(self, falhar=False):
        self.enviados, self.falhar = [], falhar

    def enviar(self, corpo):
        if self.falhar:
            raise RuntimeError("fora do ar")
        self.enviados.append(corpo)
        return super().enviar(corpo)


class Mundo:
    """Atalhos para conversar como cliente e consultar o banco."""

    def __init__(self, cfg):
        self.cfg, self.api = cfg, ApiFalsa()

    def tx(self):
        return db.transacao(self.cfg.banco)

    def diz(self, texto="", escolha=None, fone=FONE, **kw):
        with self.tx() as con:
            bot.processar(con, self.cfg, fone, "Ana", texto, escolha=escolha, **kw)
        whatsapp.despachar(self.cfg, self.api)
        return self.ultima()

    def ultima(self):
        return self.um("SELECT * FROM mensagens WHERE direcao='saida' ORDER BY id DESC LIMIT 1")

    def um(self, sql, *a):
        with self.tx() as con:
            return db.um(con, sql, *a)

    def sql(self, sql, *a):
        with self.tx() as con:
            con.execute(sql, a)

    def etapa(self, pid=1):
        return self.um("SELECT etapa FROM pedidos WHERE id=?", pid)["etapa"]

    def produto(self, nome):
        return self.um("SELECT * FROM produtos WHERE nome=?", nome)


@pytest.fixture
def cfg(tmp_path):
    return Config("Gráfica Teste", "pix@teste", "8h às 18h", tmp_path, False, "simulado",
                  "", "", "", "", "v25.0")


@pytest.fixture
def m(cfg):
    db.iniciar(cfg.banco)
    return Mundo(cfg)


SENHA = "senha-de-teste"


@pytest.fixture
def entrar(m):
    app = criar_app(m.cfg)

    def f(papel):
        m.sql("INSERT OR IGNORE INTO usuarios(login,papel,senha) VALUES(?,?,?)",
              papel, papel, cifrar(SENHA))
        c = TestClient(app)
        c.post("/entrar", data={"login": papel, "senha": SENHA})
        return c
    return f
