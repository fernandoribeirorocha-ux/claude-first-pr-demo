"""Defeitos comprovados pelos agentes de melhoria. Cada teste repete a entrada que falhava."""
import httpx
import pytest

from grafica import db, pedidos, pix, relatorio, rotina, whatsapp
from grafica.bot import MedidaAmbigua, ler_medida, ler_quantidade
from grafica.pedidos import ErroFluxo
from grafica.web import centavos, decimal
from tests.conftest import SENHA
from tests.test_fluxo import acao, ate_prova, orcar


def material(m, mid=1):
    r = m.um("SELECT saldo, reservado FROM materiais WHERE id=?", mid)
    return r["saldo"], r["reservado"]


# ---------- atendimento ----------
@pytest.mark.parametrize("texto", ["sim", "pode fazer", "na verdade quero 1000", "tá caro", "oi"])
def test_resposta_livre_ao_orcamento_nao_recomeca(m, texto):
    orcar(m)
    r = m.diz(texto)
    assert "orçamento nº 1, de R$ 128,78" in r["texto"] and m.etapa() == "enviado"
    m.diz("aprovar")
    assert m.etapa() == "sinal"


def test_menu_continua_disponivel_com_orcamento_pendente(m):
    orcar(m)
    assert "Escolha um produto" in m.diz("menu")["texto"]


def test_resposta_livre_a_prova(m):
    ate_prova(m)
    assert "aguarda sua resposta" in m.diz("o telefone está errado")["texto"]
    assert m.etapa() == "prova"


@pytest.mark.parametrize("texto", ["1,20 x 80", "1,20x0,80", "1x2"])
def test_medida_ambigua_pergunta_a_unidade(m, texto):
    with pytest.raises(MedidaAmbigua):
        ler_medida(texto)
    assert "metros ou em centímetros" in orcar(m, "Banner em lona", texto + ", 1 unidade")["texto"]
    assert not m.um("SELECT 1 FROM pedidos")


@pytest.mark.parametrize("texto,valor", [
    ("1m20 x 80cm", (120, 80)), ("80cm x 1m20, 2", (80, 120)), ("1 m 20 x 80 cm", (120, 80)),
    ("1,20m x 80", (120, 80)), ("1x2m", (100, 200)), ("2 metros x 1 metro", (200, 100)),
    ("5x5 cm", (5, 5)), ("1m5 x 1m", (105, 100)), ("120 x 80 centímetros", (120, 80))])
def test_medida_com_unidade(texto, valor):
    assert ler_medida(texto)[:2] == valor


@pytest.mark.parametrize("texto,valor", [
    ("duas unidades", 2), ("quinhentos", 500), ("cinco mil", 5000), ("uma", 1),
    ("quero um banner", None), ("cento e cinquenta", None), ("mil e quinhentos", None),
    ("vinte e cinco", None), ("mil duzentos", None)])
def test_quantidade_por_extenso(texto, valor):
    assert ler_quantidade(texto) == valor


def test_medida_e_quantidade_em_mensagens_separadas(m):
    assert "Quantas unidades de 100x80 cm" in orcar(m, "Banner em lona", "100x80")["texto"]
    assert "R$ 117,06" in m.diz("2")["texto"]


def test_outro_botao_encerra_a_pergunta(m):
    orcar(m)
    m.diz("Cartão", "prod:1")
    m.diz("Aprovar", "orc_ok:1:12878")
    m.diz("Os 500 podem ser com canto redondo?")
    assert m.um("SELECT COUNT(*) n FROM pedidos")["n"] == 1


def test_ajuste_que_cita_pessoa_e_confirmado(m):
    ate_prova(m)
    m.diz("Pedir ajuste", "arte_aj:1:1")
    assert "foto da pessoa" in m.diz("Trocar a foto da pessoa")["texto"]
    assert m.etapa() == "prova"
    m.diz("Trocar a foto da pessoa e o telefone")  # completou antes de confirmar
    m.diz("confirmar")
    assert m.etapa() == "arte"
    assert "e o telefone" in m.um("SELECT texto FROM historico ORDER BY id DESC")["texto"]


def test_ajuste_ainda_permite_chamar_atendente(m):
    ate_prova(m)
    m.diz("Pedir ajuste", "arte_aj:1:1")
    m.diz("quero falar com uma pessoa")
    assert m.um("SELECT modo FROM contatos")["modo"] == "humano"


def test_legenda_da_foto_vale_como_ajuste(m):
    ate_prova(m)
    m.diz("Pedir ajuste", "arte_aj:1:1")
    r = m.diz("mudar conforme a foto", arquivo={"nome": "f.jpg", "mime": "image/jpeg"})
    assert "conforme a foto" in r["texto"] and "Confirma?" in r["texto"]


def test_orcamento_longo_cabe_na_mensagem_com_botoes(m):
    orcar(m)
    acao(m, pedidos.reabrir, 1, "ana")
    for i in range(20):
        acao(m, pedidos.adicionar_avulso, 1, f"Item {i} " + "x" * 60, 1, 100, 1)
    acao(m, pedidos.enviar_orcamento, 1, "ana")
    m.api.enviados.clear()
    whatsapp.despachar(m.cfg, m.api)
    texto, botoes = m.api.enviados
    assert "Item 19" in texto["text"]["body"]
    assert len(botoes["interactive"]["body"]["text"]) <= 1024


# ---------- dinheiro ----------
@pytest.mark.parametrize("t,v", [("1.500", 150000), ("1.500,50", 150050), ("1234.56", 123456),
                                 ("12.5", 1250), ("1.234.567", 123456700)])
def test_centavos_com_milhar(t, v):
    assert centavos(t) == v


def test_decimal_recusa_milhar_ambiguo():
    with pytest.raises(ValueError, match="1500, ou com vírgula, como 1,500"):
        decimal("1.500")
    assert (decimal("1.500,5"), decimal("0.125"), decimal("-5")) == (1500.5, 0.125, -5)


def test_botao_de_orcamento_antigo_nao_aprova_valor_novo(m):
    orcar(m)
    acao(m, pedidos.reabrir, 1, "ana")
    acao(m, pedidos.adicionar_avulso, 1, "Extra", 1, 30000, 3)
    acao(m, pedidos.enviar_orcamento, 1, "ana")
    assert "agora é de R$ 428,78" in m.diz("Aprovar", "orc_ok:1:12878")["texto"]
    assert m.etapa() == "enviado"


def test_lembrete_leva_o_valor(m):
    orcar(m)
    m.sql("UPDATE pedidos SET valido_ate=date('now','+1 day')")
    rotina.executar(m.cfg)
    assert "orc_ok:1:12878" in m.ultima()["opcoes"]


def test_sinal_cobrado_e_o_prometido(m):
    m.sql("UPDATE parametros SET valor=12.5 WHERE chave='sinal_pct'")
    assert "Sinal na aprovação: 12,5%" in orcar(m)["texto"]
    m.sql("UPDATE parametros SET valor=100 WHERE chave='sinal_pct'")
    m.diz("aprovar")
    assert m.um("SELECT valor FROM titulos WHERE tipo='sinal'")["valor"] == 1610


def test_devolucao_entra_no_caixa_ou_e_dispensada(m, entrar):
    ate_prova(m)
    acao(m, pedidos.cancelar, 1, "g", "desistiu")
    t = m.um("SELECT * FROM titulos WHERE tipo='devolução'")
    assert (t["natureza"], t["valor"]) == ("pagar", 6439)
    with m.tx() as con:
        assert pedidos.em_aberto(con, 1) == 0
    assert "devolução" in entrar("financeiro").get("/financeiro").text
    assert entrar("financeiro").post(f"/financeiro/{t['id']}/dispensar",
                                     data={"motivo": "x"}).status_code == 403
    acao(m, pedidos.baixar_titulo, t["id"], "Pix", "f")
    with m.tx() as con:
        r = relatorio.gerar(con, db.hoje().replace(day=1))
    assert r["recebido"] == r["pago"] == 6439
    with pytest.raises(ErroFluxo):
        acao(m, pedidos.dispensar_devolucao, t["id"], "contrato", "g")


def test_cnpj_com_digito_errado():
    assert pix.chave("12.ABC.345/01DE-35") == "12ABC34501DE35"  # exemplo da Receita Federal
    for ruim in ("11.222.333/0001-82", "00000000000000"):
        with pytest.raises(ValueError):
            pix.chave(ruim)


def test_prazos_e_mes_absurdos(entrar):
    c = entrar("gestor")
    assert "até 365" in c.post("/precos/parametros", data={"validade_dias": "99999999"}).text
    assert c.get("/relatorio?mes=9999-12").status_code == 200


# ---------- produção e estoque ----------
def sem_material(m):
    m.sql("UPDATE materiais SET saldo=0, minimo=0 WHERE id=1")
    ate_prova(m)
    return m.diz("ok", "arte_ok:1:1")


def test_sem_material_nao_promete_data(m):
    assert "aguardando material" in sem_material(m)["texto"]
    m.sql("UPDATE pedidos SET prometido='2020-01-01'")
    acao(m, pedidos.comprar, 1, "X", 26, 10000, "c")
    acao(m, pedidos.receber_compra, 1, "c")
    whatsapp.despachar(m.cfg, m.api)
    assert "entrou em produção. Previsão" in m.ultima()["texto"]
    assert m.um("SELECT prometido p FROM pedidos")["p"] > db.hoje().isoformat()


def test_recebimento_parcial(m):
    sem_material(m)
    acao(m, pedidos.comprar, 1, "X", 26, 10000, "c")
    acao(m, pedidos.receber_compra, 1, "c", 10)
    assert m.etapa() == "material" and material(m) == (10, 0)
    c = m.um("SELECT * FROM compras WHERE status='pedida'")
    assert (c["qtd"], c["valor"]) == (16, 6154)
    acao(m, pedidos.receber_compra, 1, "c", 16)
    assert m.etapa() == "producao"
    assert m.um("SELECT SUM(valor) v FROM titulos WHERE natureza='pagar'")["v"] == 10000
    assert m.um("SELECT COUNT(*) n FROM compras WHERE status<>'recebida'")["n"] == 0


def test_fornecedor_desistiu_reabre_solicitacao(m):
    sem_material(m)
    acao(m, pedidos.comprar, 1, "X", 26, 10000, "c")
    acao(m, pedidos.desistir_compra, 1, "c")
    assert m.um("SELECT qtd FROM compras WHERE status='aberta'")["qtd"] == 26


def test_folhas_estragadas_devolvem_o_pedido_a_espera(m):
    ate_prova(m)
    m.diz("ok", "arte_ok:1:1")
    acao(m, pedidos.ajustar_estoque, 1, -1490, "molhou", "c")
    assert m.etapa() == "material" and material(m) == (10, 0)
    assert m.um("SELECT qtd FROM compras WHERE status='aberta'")["qtd"] == 26 + 300 - 10


def test_cancelar_em_espera_reduz_a_compra(m):
    sem_material(m)
    assert m.um("SELECT qtd FROM compras")["qtd"] == 26
    acao(m, pedidos.cancelar, 1, "g", "desistiu")
    assert not m.um("SELECT 1 FROM compras")


def test_tela_antiga_nao_aprova_prova_nova(m, entrar):
    ate_prova(m)
    c = entrar("arte")
    assert 'name="versao" value="1"' in c.get("/pedidos/1").text
    acao(m, pedidos.enviar_prova, 1, 1, "arte")
    assert "mais recente" in c.post("/pedidos/1/acao/aprovar-arte", data={"versao": 1}).text
    c.post("/pedidos/1/acao/aprovar-arte", data={"versao": 2})
    assert m.etapa() == "producao"


# ---------- acesso ----------
def test_sessao_nao_passa_para_quem_herda_o_numero(m, entrar):
    g, bia = entrar("gestor"), entrar("producao")
    uid = m.um("SELECT id FROM usuarios WHERE login='producao'")["id"]
    g.post(f"/configuracoes/usuario/{uid}/remover")
    g.post("/configuracoes/usuario", data={"login": "socio", "papel": "gestor", "senha": SENHA})
    assert m.um("SELECT id FROM usuarios WHERE login='socio'")["id"] == uid
    assert bia.get("/configuracoes", follow_redirects=False).headers["location"] == "/entrar"


def test_troca_de_senha_derruba_sessao(entrar):
    g, c = entrar("gestor"), entrar("producao")
    g.post("/configuracoes/usuario", data={"login": "producao", "papel": "producao",
                                           "senha": "outra-senha-123"})
    assert c.get("/", follow_redirects=False).status_code == 303


def test_espaco_no_login_nao_zera_tentativas(entrar):
    c = entrar("gestor")
    for i in range(6):
        r = c.post("/entrar", data={"login": "gestor" + " " * i, "senha": "errada"})
    assert "Muitas tentativas" in r.text


def test_simulador_so_para_gestor(m, entrar):
    orcar(m)
    r = entrar("expedicao").post("/simulador", data={"fone": "5511999990001", "texto": "x",
                                                     "escolha": "orc_ok:1:12878"})
    assert r.status_code == 403 and m.etapa() == "enviado"


def test_chave_de_sessao_vazia_e_refeita(cfg):
    (cfg.dados / "sessao.key").write_text("")
    assert len(cfg.chave_sessao()) == 64 and cfg.chave_sessao() == cfg.chave_sessao()


def test_arquivo_baixa_depois_de_falha_passageira(m):
    respostas = [503, 200]

    def meta(req):
        if req.url.host == "graph.facebook.com":
            return httpx.Response(respostas.pop(0), json={"url": "https://midia.example/a"})
        return httpx.Response(200, content=b"%PDF-1.4")
    m.diz("", arquivo={"nome": "a.pdf", "mime": "application/pdf", "media_id": "9"})
    m.sql("UPDATE arquivos SET erro=NULL")
    for caminho in (False, True):
        whatsapp._baixar_midias(m.cfg, whatsapp.Cloud(m.cfg, httpx.MockTransport(meta)))
        a = m.um("SELECT * FROM arquivos")
        assert bool(a["caminho"]) is caminho and a["erro"] is None
