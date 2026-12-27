import os
import subprocess
import sys
import time

import pytest
from fastapi.testclient import TestClient

from grafica import local
from grafica.web import criar_app
from tests.conftest import SENHA

DADOS = {"nome": "Gráfica Nova", "pix": "a@b.com", "horario": "8h às 17h", "login": "Dono",
         "senha": SENHA, "repetir": SENHA}


def cliente(cfg, host="127.0.0.1", base="http://127.0.0.1"):
    return TestClient(criar_app(cfg), base_url=base, client=(host, 1))


def test_primeiro_acesso(cfg):
    cfg.local = True
    c = cliente(cfg)
    assert c.get("/").url.path == "/primeiro-acesso"
    assert "não coincidem" in c.post("/primeiro-acesso", data=DADOS | {"repetir": "x" * 12}).text
    assert "10 caracteres" in c.post("/primeiro-acesso",
                                     data=DADOS | {"senha": "x", "repetir": "x"}).text
    r = c.post("/primeiro-acesso", data=DADOS)
    assert r.url.path == "/precos" and "Gráfica Nova" in r.text
    # Encerrado o primeiro acesso, ninguém cria outro gestor por ali.
    assert cliente(cfg).post("/primeiro-acesso", data=DADOS).status_code == 403
    assert cliente(cfg).get("/").url.path == "/entrar"


@pytest.mark.parametrize("eh_local,host,base", [
    (False, "127.0.0.1", "http://127.0.0.1"), (True, "192.168.0.5", "http://127.0.0.1"),
    (True, "127.0.0.1", "http://malicioso.example")])
def test_primeiro_acesso_so_no_programa_local(cfg, eh_local, host, base):
    cfg.local = eh_local
    assert cliente(cfg, host, base).post("/primeiro-acesso", data=DADOS).status_code == 403


def test_configuracoes(m, entrar):
    c = entrar("gestor")
    r = c.post("/configuracoes/empresa", data={"nome": "Outra", "pix": "", "horario": "9h"})
    assert "Outra" in r.text
    c.post("/configuracoes/usuario", data={"login": "Bia", "papel": "arte", "senha": SENHA})
    bia = m.um("SELECT * FROM usuarios WHERE login='bia'")
    assert bia["papel"] == "arte"
    r = c.post("/configuracoes/usuario", data={"login": "gestor", "papel": "arte",
                                               "senha": SENHA})
    assert "ao menos um gestor" in r.text
    c.post(f"/configuracoes/usuario/{bia['id']}/remover")
    assert not m.um("SELECT * FROM usuarios WHERE login='bia'")
    assert entrar("arte").get("/configuracoes").status_code == 403


def test_copia_diaria_guarda_as_ultimas(m):
    (m.cfg.dados / "copias").mkdir()
    for d in range(1, 21):
        (m.cfg.dados / "copias" / f"grafica-2020-01-{d:02}.db").touch()
    arq = local.copiar(m.cfg)
    assert arq.stat().st_size > 0
    assert len(list(arq.parent.iterdir())) == local.COPIAS


def test_abrir_reaproveita_e_parar_encerra(tmp_path, monkeypatch):
    monkeypatch.setenv("GRAFICA_DADOS", str(tmp_path))
    cmd = [sys.executable, "-m", "grafica", "abrir", "--silencioso"]
    p = subprocess.Popen(cmd, env=dict(os.environ))
    try:
        for _ in range(80):
            if local._ativo(tmp_path):
                break
            time.sleep(0.25)
        assert local._ativo(tmp_path)
        assert subprocess.run(cmd, timeout=20).returncode == 0  # segundo clique não duplica
        local.parar()
        assert p.wait(15) == 0
        assert not (tmp_path / "execucao.json").exists()
    finally:
        p.kill()
