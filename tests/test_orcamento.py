import pytest

from grafica import db, orcamento
from grafica.bot import ler_medida, ler_quantidade


def calc(m, nome, *a):
    with m.tx() as con:
        return orcamento.calcular(con, db.um(con, "SELECT * FROM produtos WHERE nome=?", nome), *a)


def test_digital_conferido_a_mao(m):
    # Área útil 300x430; peça com sangria 96x56: 3x7=21 ou 5x4=20. 500/21=24 folhas; +5% = 26.
    # 26x95 + 26x2x60 + 1000 + 0,5x1500 = 7340; /0,57 = 12877,19
    c = calc(m, "Cartão de visita 9x5", 500)
    assert (c.custo, c.preco, list(c.consumo.values())) == (7340, 12878, [26])


def test_offset_conferido_a_mao(m):
    # Útil 460x640; peça 154x216: 2x2=4 ou 2x4=8. 5000/8=625; +3% = 644; +300 acerto = 944.
    # 944x42 + 8x4500 + 0,644x2x9000 + 5x600 = 39648+36000+11592+3000 = 90240
    c = calc(m, "Panfleto A5 offset", 5000)
    assert (c.custo, list(c.consumo.values())) == (90240, [944])


def test_visual_cobra_area_minima(m):
    pequeno, meio = calc(m, "Banner em lona", 1, 20, 20), calc(m, "Banner em lona", 1, 100, 50)
    assert pequeno.preco == meio.preco
    # 0,8 m² x 2 = 1,6; consumo 1,68: 1,68x1400 + 1,6x(1800+900) = 6672
    assert calc(m, "Banner em lona", 2, 100, 80).custo == 6672


def test_brinde(m):
    assert calc(m, "Caneca personalizada", 10).custo == 10 * 1200 + 3500 + 2500 + 1000


def test_preco_unitario_cai_com_a_tiragem(m):
    assert calc(m, "Panfleto A5 offset", 10000).preco / 10000 \
        < calc(m, "Panfleto A5 offset", 2000).preco / 2000


@pytest.mark.parametrize("nome,args", [("Cartão de visita 9x5", (50,)), ("Banner em lona", (1,)),
                                       ("Banner em lona", (1, 0, 50)),
                                       ("Caneca personalizada", (10**7,))])
def test_entradas_recusadas(m, nome, args):
    with pytest.raises(orcamento.ErroOrcamento):
        calc(m, nome, *args)


@pytest.mark.parametrize("texto,valor", [
    ("500", 500), ("1.000 unidades", 1000), ("2 mil", 2000), ("mil", 1000), ("quero 300", 300),
    ("10.000", 10000), ("500 ou 1000", None), ("1,5", None), ("oi", None), ("", None)])
def test_quantidade(texto, valor):
    assert ler_quantidade(texto) == valor


@pytest.mark.parametrize("texto,valor", [
    ("100x80, 2 unidades", (100, 80)), ("1,20 x 0,80 m 3", (120, 80)), ("1m x 50cm", (100, 50)),
    ("2 banners de 90 x 120 cm", (90, 120)), ("100 por 80", (100, 80)), ("grande", None)])
def test_medida(texto, valor):
    r = ler_medida(texto)
    assert (r and r[:2]) == valor


def test_quantidade_junto_da_medida():
    assert ler_quantidade(ler_medida("2 banners de 90 x 120 cm")[2]) == 2
