import io
import sqlite3
import zipfile
from datetime import date

import pytest

from grafica import db, local, pedidos, pix, relatorio
from grafica.web import negrito
from tests.conftest import SENHA
from tests.test_fluxo import acao, ate_prova, orcar


def test_pix_igual_ao_exemplo_do_banco_central():
    # Exemplo publicado no manual do BR Code.
    assert pix.codigo("123e4567-e12b-12d1-a456-426655440000", "Fulano de Tal", "BRASILIA") == (
        "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-426655440000"
        "5204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D")


def test_pix_com_valor_e_acentos():
    c = pix.codigo("a@b.com", "Gráfica São João & Cia Ltda ME", "São Paulo", 5853, "PEDIDO1")
    assert "540558.53" in c and "5925Grafica Sao Joao Cia Ltda" in c and "0507PEDIDO1" in c
    assert pix.crc16(c[:-4]) == c[-4:]


@pytest.mark.parametrize("t,v", [
    ("+55 (11) 99999-0000", "+5511999990000"), ("529.982.247-25", "52998224725"),
    ("11.222.333/0001-81", "11222333000181"), ("Fin@Graf.com.br", "fin@graf.com.br")])
def test_chaves_aceitas(t, v):
    assert pix.chave(t) == v


@pytest.mark.parametrize("t", ["11999990000", "111.111.111-11", "abc", "a@b", ""])
def test_chaves_recusadas(t):
    with pytest.raises(ValueError):
        pix.chave(t)


@pytest.mark.parametrize("d,esperado", [
    (date(2026, 4, 3), True), (date(2027, 3, 26), True), (date(2024, 3, 29), True),
    (date(2026, 11, 20), True), (date(2026, 4, 2), False)])
def test_feriados(d, esperado):
    assert db.feriado_nacional(d) is esperado


def test_prazo_pula_feriado_e_folga():
    assert db.somar_uteis(date(2026, 12, 23), 2) == date(2026, 12, 28)
    assert db.somar_uteis(date(2026, 12, 23), 2, {date(2026, 12, 28)}) == date(2026, 12, 29)


def test_sinal_manda_codigo_sozinho(m):
    m.cfg.pix = "a@b.com"
    orcar(m)
    r = m.diz("aprovar")
    assert r["texto"] == m.cfg.codigo_pix(6439, "PEDIDO1SINAL")


def test_relatorio_e_planilha(m, entrar):
    ate_prova(m)
    m.sql("UPDATE contatos SET nome='=HYPERLINK(1)'")
    m.diz("ok", "arte_ok:1:1")
    for f in (pedidos.concluir_impressao, pedidos.concluir_acabamento):
        acao(m, f, 1, "x")
    acao(m, pedidos.baixar_titulo, 2, "Pix", "f")
    acao(m, pedidos.entregar, 1, "e")
    with m.tx() as con:
        r = relatorio.gerar(con, db.hoje().replace(day=1))
    assert (r["total"], r["recebido"], r["conversao"], r["no_prazo"]) == (12878, 12878, 100, 100)
    c = entrar("gestor")
    assert "R$ 128,78" in c.get("/relatorio").text
    assert "'=HYPERLINK" in c.get("/relatorio.csv").text
    assert "R$ 0,00" in c.get("/relatorio?mes=2020-01").text
    assert entrar("arte").get("/relatorio.csv").status_code == 403


def test_busca(m, entrar):
    orcar(m)
    c = entrar("arte")
    for q in ("1", "ana", "99999-0001", ""):
        assert 'href="/pedidos/1"' in c.get("/pedidos", params={"q": q}).text, q
    assert "Nenhum pedido" in c.get("/pedidos", params={"q": "zé%"}).text


def test_os_e_qr(m, entrar):
    m.cfg.pix = "a@b.com"
    orcar(m)
    m.diz("aprovar")
    c = entrar("gestor")
    assert "Couché 300g SRA3: 26 folha" in c.get("/pedidos/1/os").text
    assert c.get("/pedidos/99/os").status_code == 404
    r = c.get("/pedidos/1").text
    assert "<svg" in r and m.cfg.codigo_pix(6439, "PEDIDO1") in r


def test_teste_de_preco(m, entrar):
    c = entrar("gestor")
    p = {"produto": m.produto("Cartão de visita 9x5")["id"], "qtd": 500, "atual": "100"}
    r = c.get("/precos", params=p).text
    assert "R$ 128,78" in r and "29% acima" in r and "27% antes do imposto" in r
    assert "quantidade mínima" in c.get("/precos", params=p | {"qtd": 1}).text


def test_copia_restauravel(m, entrar, tmp_path):
    orcar(m)
    (m.cfg.arquivos).mkdir()
    (m.cfg.arquivos / "x.pdf").write_bytes(b"1")
    z = zipfile.ZipFile(io.BytesIO(entrar("gestor").get("/configuracoes/copia").content))
    assert sorted(z.namelist()) == ["arquivos/x.pdf", "grafica.db"]
    con = sqlite3.connect(z.extract("grafica.db", tmp_path / "r"))
    assert con.execute("SELECT COUNT(*) FROM pedidos").fetchone() == (1,)
    assert entrar("comercial").get("/configuracoes/copia").status_code == 403


def test_configuracao_recusa_pix_e_data_invalidos(m, entrar):
    c, d = entrar("gestor"), {"nome": "G", "horario": "8h"}
    assert "não reconhecida" in c.post("/configuracoes/empresa", data=d | {"pix": "123"}).text
    assert "dd/mm/aaaa" in c.post("/configuracoes/empresa", data=d | {"folgas": "31/02/2027"}).text
    c.post("/configuracoes/empresa", data=d | {"folgas": "25/01/2027, 09/07/2027"})
    with m.tx() as con:
        assert db.folgas(con) == {date(2027, 1, 25), date(2027, 7, 9)}


def test_banco_da_versao_anterior_migra(m):
    orcar(m)
    m.diz("aprovar")
    m.sql("ALTER TABLE pedidos DROP COLUMN aprovado_em")
    m.sql("ALTER TABLE pedidos DROP COLUMN entregue_em")
    db.iniciar(m.cfg.banco)
    p = m.um("SELECT * FROM pedidos")
    assert p["aprovado_em"] and p["entregue_em"] is None


def test_negrito_nao_abre_brecha():
    assert str(negrito("*oi* <script>")) == "<b>oi</b> &lt;script&gt;"


def test_rede_so_no_programa_instalado(entrar):
    assert entrar("gestor").post("/configuracoes/rede", data={"rede": "1"}).status_code == 404


def test_liberar_rede_reinicia_na_mesma_porta(tmp_path, monkeypatch):
    import os
    import subprocess
    import sys
    import time

    import httpx
    monkeypatch.setenv("GRAFICA_DADOS", str(tmp_path))
    p = subprocess.Popen([sys.executable, "-m", "grafica", "abrir", "--silencioso"],
                         env=dict(os.environ))

    def esperar(chave_antiga=None):
        for _ in range(100):
            a = local._ativo(tmp_path)
            if a and a["chave"] != chave_antiga:
                return a
            time.sleep(0.2)
        raise AssertionError("não abriu")
    try:
        a = esperar()
        with httpx.Client(base_url=f"http://127.0.0.1:{a['porta']}", trust_env=False,
                          follow_redirects=True) as c:
            c.post("/primeiro-acesso", data={"nome": "G", "horario": "8h", "login": "d",
                                             "senha": SENHA, "repetir": SENHA})
            assert "Liberar para a rede" in c.get("/configuracoes").text
            c.post("/configuracoes/rede", data={"rede": "1"})
        b = esperar(a["chave"])
        assert b["porta"] == a["porta"]
        ip = local.endereco_rede()
        if ip:
            assert httpx.get(f"http://{ip}:{b['porta']}/saude", trust_env=False).text == "grafica-ok"
        local.parar()
        assert p.wait(15) == 0
    finally:
        p.kill()


def test_metros_com_virgula(m):
    from grafica import orcamento
    banner = m.produto("Banner em lona")
    with m.tx() as con:
        c = orcamento.calcular(con, banner, 2, 100, 80)
    assert c.memoria[0] == "0,80 m² por peça; 1,60 m² cobrados"
