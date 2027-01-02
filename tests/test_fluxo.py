import pytest

from grafica import pedidos, rotina, whatsapp
from grafica.pedidos import ErroFluxo
from tests.conftest import FONE, ApiFalsa


def orcar(m, nome="Cartão de visita 9x5", qtd="500"):
    m.diz("oi")
    m.diz(nome, f"prod:{m.produto(nome)['id']}")
    return m.diz(qtd)


def ate_prova(m, **kw):
    orcar(m, **kw)
    m.diz("Aprovar", "orc_ok:1:12878")
    with m.tx() as con:
        pedidos.baixar_titulo(con, 1, "Pix", "fin")
        aid = con.execute("INSERT INTO arquivos(pedido_id,contato_id,tipo,nome,mime,criado_em) "
                          "VALUES(1,1,'prova','p.pdf','application/pdf','2026-01-01T12:00:00+00:00')").lastrowid
        pedidos.enviar_prova(con, 1, aid, "arte")


def acao(m, f, *a, **k):
    with m.tx() as con:
        return f(con, *a, **k)


def test_pedido_do_whatsapp_a_entrega(m):
    assert "Total: R$ 128,78" in orcar(m)["texto"]
    r = m.diz("aprovar")  # digitado, sem tocar no botão
    assert "R$ 64,39" in r["texto"] and "pix@teste" in r["texto"]
    assert m.etapa() == "sinal"
    acao(m, pedidos.baixar_titulo, 1, "Pix", "fin")
    assert m.etapa() == "arte"
    m.diz("", arquivo={"nome": "a.pdf", "mime": "application/pdf"})
    aid = m.um("SELECT id, pedido_id FROM arquivos")
    assert aid["pedido_id"] == 1
    acao(m, pedidos.enviar_prova, 1, aid["id"], "arte")
    m.diz("Aprovar arte", "arte_ok:1:1")
    assert m.etapa() == "producao"
    mat = m.um("SELECT * FROM materiais WHERE nome='Couché 300g SRA3'")
    assert (mat["saldo"], mat["reservado"]) == (1500, 26)
    acao(m, pedidos.concluir_impressao, 1, "p")
    mat = m.um("SELECT * FROM materiais WHERE nome='Couché 300g SRA3'")
    assert (mat["saldo"], mat["reservado"]) == (1474, 0)
    acao(m, pedidos.concluir_acabamento, 1, "p")
    assert "pronto" in m.ultima()["texto"]
    with pytest.raises(ErroFluxo, match="em aberto"):
        acao(m, pedidos.entregar, 1, "e")
    acao(m, pedidos.baixar_titulo, 2, "Pix", "fin")
    acao(m, pedidos.entregar, 1, "e")
    assert m.etapa() == "entregue"


def test_falta_de_material_gera_compra_e_libera(m):
    m.sql("UPDATE materiais SET saldo=10")
    ate_prova(m)
    m.diz("ok", "arte_ok:1:1")
    assert m.etapa() == "material"
    c = m.um("SELECT * FROM compras WHERE material_id=1")
    assert c["qtd"] == 26 + 300 - 10
    acao(m, pedidos.comprar, c["id"], "Papelaria", 316, 30000, "c")
    acao(m, pedidos.receber_compra, c["id"], "c")
    assert m.etapa() == "producao"
    assert m.um("SELECT valor FROM titulos WHERE natureza='pagar'")["valor"] == 30000
    assert m.um("SELECT COUNT(*) n FROM compras WHERE material_id=1")["n"] == 1


def test_compra_parcial_solicita_o_restante(m):
    m.sql("UPDATE materiais SET saldo=0 WHERE id=1")
    acao(m, pedidos.repor, 1)
    acao(m, pedidos.comprar, 1, "X", 100, 1, "c")
    assert m.um("SELECT qtd FROM compras WHERE status='aberta'")["qtd"] == 200


def test_cancelar_libera_reserva_e_titulos(m):
    ate_prova(m)
    m.diz("ok", "arte_ok:1:1")
    acao(m, pedidos.cancelar, 1, "g", "desistiu")
    assert m.um("SELECT reservado r FROM materiais WHERE id=1")["r"] == 0
    assert m.um("SELECT COUNT(*) n FROM titulos WHERE status='aberto' AND natureza='receber'")["n"] == 0
    assert "devolução" in m.um("SELECT texto FROM historico ORDER BY id DESC")["texto"]


def test_prova_antiga_nao_aprova(m):
    ate_prova(m)
    acao(m, pedidos.enviar_prova, 1, 1, "arte")
    assert "mais recente" in m.diz("ok", "arte_ok:1:1")["texto"]
    assert m.etapa() == "prova"


def test_ajuste_de_arte_mesmo_com_atendente(m):
    ate_prova(m)
    m.sql("UPDATE contatos SET modo='humano'")
    m.diz("Pedir ajuste", "arte_aj:1:1")
    m.diz("trocar o telefone")
    assert m.etapa() == "prova"
    m.diz("Confirmar")
    assert m.etapa() == "arte"
    assert "trocar o telefone" in m.um("SELECT texto FROM historico ORDER BY id DESC")["texto"]


def test_cliente_nao_mexe_no_pedido_de_outro(m):
    orcar(m)
    r = m.diz("Aprovar", "orc_ok:1:12878", fone="5511988887777")
    assert "Não localizei" in r["texto"] and m.etapa() == "enviado"


def test_botao_repetido_nao_duplica(m):
    orcar(m)
    m.diz("a", "orc_ok:1:12878")
    m.diz("a", "orc_ok:1:12878")
    assert m.um("SELECT COUNT(*) n FROM titulos")["n"] == 2


@pytest.mark.parametrize("ruim", ["orc_ok:x", "orc_ok", "prod:999", "arte_ok:1", "zzz", "::"])
def test_identificador_malformado_nao_derruba(m, ruim):
    assert m.diz("x", ruim)["texto"]


def test_tres_erros_chamam_atendente_e_robo_se_cala(m):
    m.diz("oi")
    m.diz("c", "prod:1")
    for _ in range(3):
        m.diz("não sei")
    assert m.um("SELECT modo FROM contatos")["modo"] == "humano"
    antes = m.ultima()["id"]
    assert m.diz("alô?")["id"] == antes


def test_orcamento_alto_vai_para_atendente(m):
    orcar(m, "Camiseta personalizada", "500")
    assert m.etapa() == "novo" and m.um("SELECT modo FROM contatos")["modo"] == "humano"


def test_menu_respeita_limites_da_lista(m):
    m.diz("oi")
    linhas = m.api.enviados[-1]["interactive"]["action"]["sections"][0]["rows"]
    assert len(linhas) == 10 == len({x["id"] for x in linhas})
    assert all(len(x["title"]) <= 24 for x in linhas)


def test_janela_fechada_guarda_e_entrega_depois(m):
    orcar(m)
    m.sql("UPDATE contatos SET ultima_entrada='2020-01-01T00:00:00+00:00'")
    with m.tx() as con:
        whatsapp.enfileirar(con, 1, "primeira", autor="ana")
        whatsapp.enfileirar(con, 1, "segunda", autor="ana")
    m.api.enviados.clear()
    whatsapp.despachar(m.cfg, m.api)
    assert [e["type"] for e in m.api.enviados] == ["template"]  # um único aviso
    m.diz("oi")
    assert [e["text"]["body"] for e in m.api.enviados[1:]] == ["primeira", "segunda"]


def test_falha_no_envio_nao_perde_o_pedido(m):
    m.api = ApiFalsa(falhar=True)
    assert orcar(m)["status"] == "falha"
    assert m.etapa() == "enviado"


def test_nono_digito_nao_duplica_contato(m):
    with m.tx() as con:
        a = whatsapp.contato(con, whatsapp.telefone("(11) 99999-0001"))
    m.diz("oi", fone="551199990001")
    c = m.um("SELECT COUNT(*) n, MAX(telefone) t FROM contatos")
    assert (a, c["n"], c["t"]) == (1, 1, "551199990001")
    m.diz("oi", fone=FONE)
    assert m.um("SELECT COUNT(*) n FROM contatos")["n"] == 1


def test_rotina_e_idempotente(m):
    orcar(m)
    m.sql("UPDATE pedidos SET valido_ate=date('now','+1 day')")
    assert rotina.executar(m.cfg)["lembretes"] == 1
    assert rotina.executar(m.cfg)["lembretes"] == 0
    m.sql("UPDATE pedidos SET valido_ate='2020-01-01'")
    assert rotina.executar(m.cfg)["vencidos"] == 1
    assert m.etapa() == "cancelado"


def test_rotina_cobra_sinal_parado(m):
    orcar(m)
    m.diz("a", "orc_ok:1:12878")
    m.sql("UPDATE pedidos SET atualizado_em='2020-01-01T00:00:00+00:00'")
    assert rotina.executar(m.cfg)["cobrancas"] == 1
    assert rotina.executar(m.cfg)["cobrancas"] == 0


def test_mesma_falta_vira_uma_so_compra(m):
    m.sql("UPDATE materiais SET saldo=10 WHERE id=1")
    acao(m, pedidos.repor, 1)  # abaixo do mínimo, antes do pedido
    ate_prova(m)
    m.diz("ok", "arte_ok:1:1")
    c = m.um("SELECT COUNT(*) n, SUM(qtd) q FROM compras WHERE material_id=1")
    assert (c["n"], c["q"]) == (1, 316)


def test_confirmacao_automatica_assinada_pelo_robo(m):
    orcar(m)
    assert m.diz("a", "orc_ok:1:12878")["autor"] == "robô"
