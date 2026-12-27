"""Formação de preço das quatro linhas da gráfica.

Preço = custo / (1 - margem% - imposto%). A margem incide sobre o preço de venda,
e não sobre o custo: 35% de margem equivalem a mais de 53% de acréscimo sobre o custo.
"""
import math
from dataclasses import dataclass, field

from . import db

LINHAS = {"digital": "Digital rápida", "offset": "Offset",
          "visual": "Comunicação visual", "brinde": "Brindes"}
SANGRIA = 3  # mm em cada lado da peça
FOLHAS = {"digital": (320, 450), "offset": (480, 660)}  # mm
MARGEM_MAQUINA = 10  # mm em cada borda da folha


class ErroOrcamento(ValueError):
    pass


@dataclass
class Calculo:
    descricao: str
    qtd: int
    custo: int
    preco: int
    consumo: dict[int, float]
    memoria: list[str] = field(default_factory=list)


def aproveitamento(linha: str, largura: float, altura: float) -> int:
    """Peças por folha, na melhor das duas orientações."""
    w, h = (lado - 2 * MARGEM_MAQUINA for lado in FOLHAS[linha])
    a, b = largura + 2 * SANGRIA, altura + 2 * SANGRIA
    return max(int(w // a) * int(h // b), int(w // b) * int(h // a))


def _m2(v: float) -> str:
    return f"{v:.2f}".replace(".", ",")


def calcular(con, produto, qtd: int, largura_cm: float | None = None,
             altura_cm: float | None = None) -> Calculo:
    p = db.parametros(con)
    mat = db.um(con, "SELECT * FROM materiais WHERE id=?", produto["material_id"])
    if not produto["minimo"] <= qtd <= 1_000_000:
        raise ErroOrcamento(f"A quantidade mínima de {produto['nome']} é {produto['minimo']}.")
    linha, faces, descricao = produto["linha"], produto["faces"], produto["nome"]
    perda = 1 + p["perda_pct"] / 100
    partes: list[tuple[str, float]] = []

    if linha in FOLHAS:
        cabem = aproveitamento(linha, produto["largura_mm"], produto["altura_mm"])
        if cabem == 0:
            raise ErroOrcamento("A peça não cabe na folha da máquina.")
        uteis = math.ceil(qtd / cabem)
        if linha == "digital":
            consumo = math.ceil(round(uteis * perda, 6))
            partes += [(f"Cliques: {consumo} folhas x {faces} face(s)",
                        consumo * faces * p["digital_clique"]),
                       ("Preparação", p["digital_acerto"])]
        else:
            tiragem = math.ceil(round(uteis * (1 + p["offset_perda_pct"] / 100), 6))
            consumo = tiragem + int(p["offset_acerto_folhas"]) * faces
            chapas = int(p["offset_cores"]) * faces
            partes += [(f"Chapas: {chapas}", chapas * p["offset_chapa"]),
                       (f"Impressão: {tiragem} folhas x {faces} face(s)",
                        tiragem / 1000 * faces * p["offset_milheiro"])]
        partes.append(("Acabamento", qtd / 1000 * produto["acabamento"]))
        nota = f"{cabem} peças por folha; {consumo} folhas com perda e acerto"
    elif linha == "visual":
        if not largura_cm or not altura_cm or min(largura_cm, altura_cm) <= 0:
            raise ErroOrcamento("Informe largura e altura em centímetros.")
        real = largura_cm * altura_cm / 10_000
        cobrada = max(real, p["visual_area_min"]) * qtd
        consumo = round(cobrada * perda, 3)
        partes += [(f"Impressão: {_m2(cobrada)} m²", cobrada * p["visual_m2"]),
                   ("Acabamento", cobrada * produto["acabamento"])]
        descricao += f" {largura_cm:g}x{altura_cm:g} cm"
        nota = f"{_m2(real)} m² por peça; {_m2(cobrada)} m² cobrados"
    else:
        consumo = math.ceil(round(qtd * perda, 6)) if qtd >= 20 else qtd
        partes += [(f"Gravação: {qtd} peças", qtd * p["brinde_gravacao"]),
                   ("Preparação", p["brinde_acerto"]),
                   ("Acabamento", qtd * produto["acabamento"])]
        nota = f"{consumo} peças com perda"

    partes.insert(0, (f"{mat['nome']}: {consumo:g} {mat['unidade']}", consumo * mat["custo"]))
    custo = sum(v for _, v in partes)
    divisor = 1 - (p["margem_pct"] + p["imposto_pct"]) / 100
    if divisor <= 0:
        raise ErroOrcamento("Margem e imposto somam 100% ou mais; revise os parâmetros.")
    preco = math.ceil(round(custo / divisor, 4))
    memoria = [nota] + [f"{nome} = {db.reais(round(v))}" for nome, v in partes]
    memoria.append(f"Custo {db.reais(round(custo))} / {f'{divisor:.2f}'.replace('.', ',')} = {db.reais(preco)}")
    return Calculo(descricao, qtd, round(custo), preco, {mat["id"]: consumo}, memoria)
