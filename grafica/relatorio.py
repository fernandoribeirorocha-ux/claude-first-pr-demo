"""Números do mês para o gestor. Venda conta na data em que o cliente aprovou o orçamento."""
from datetime import date, datetime, timedelta, timezone

from . import db
from .db import todos, um


def _limites(inicio: date) -> tuple[str, str]:
    """Primeiro instante do mês e do mês seguinte, em UTC, como no banco."""
    fim = (inicio + timedelta(days=32)).replace(day=1)
    return tuple(datetime(d.year, d.month, 1, tzinfo=db.FUSO).astimezone(timezone.utc)
                 .isoformat(timespec="seconds") for d in (inicio, fim))


def pedidos_do_mes(con, inicio: date):
    return todos(con, "SELECT p.*, c.nome, c.telefone, "
                      "(SELECT GROUP_CONCAT(qtd||' x '||descricao, ', ') FROM itens "
                      "WHERE pedido_id=p.id) itens,"
                      "(SELECT COALESCE(SUM(preco),0) FROM itens WHERE pedido_id=p.id) total,"
                      "(SELECT COALESCE(SUM(custo),0) FROM itens WHERE pedido_id=p.id) custo "
                      "FROM pedidos p JOIN contatos c ON c.id=p.contato_id WHERE p.etapa<>"
                      "'cancelado' AND p.aprovado_em>=? AND p.aprovado_em<? ORDER BY p.id",
                 *_limites(inicio))


def gerar(con, inicio: date) -> dict:
    de, ate = _limites(inicio)
    vendas = pedidos_do_mes(con, inicio)
    total = sum(p["total"] for p in vendas)
    c = um(con, "SELECT COUNT(*) feitos, COUNT(aprovado_em) aprovados FROM pedidos "
                "WHERE valido_ate IS NOT NULL AND criado_em>=? AND criado_em<?", de, ate)
    entregues = todos(con, "SELECT prometido, entregue_em FROM pedidos WHERE prometido IS NOT NULL "
                           "AND entregue_em>=? AND entregue_em<?", de, ate)
    no_prazo = sum(1 for e in entregues if datetime.fromisoformat(e["entregue_em"])
                   .astimezone(db.FUSO).date().isoformat() <= e["prometido"])
    caixa = {n: um(con, "SELECT COALESCE(SUM(valor),0) v FROM titulos WHERE status='pago' AND "
                        "natureza=? AND pago_em>=? AND pago_em<?", n, de, ate)["v"]
             for n in ("receber", "pagar")}
    # Item avulso não tem custo registrado: fica fora da margem para não inflá-la.
    linhas = todos(con, "SELECT COALESCE(pr.linha,'avulso') linha, COUNT(DISTINCT p.id) pedidos, "
                        "SUM(i.preco) total, SUM(i.custo) custo FROM itens i JOIN pedidos p "
                        "ON p.id=i.pedido_id LEFT JOIN produtos pr ON pr.id=i.produto_id "
                        "WHERE p.etapa<>'cancelado' AND p.aprovado_em>=? AND p.aprovado_em<? "
                        "GROUP BY 1 ORDER BY total DESC", de, ate)
    return {"total": total, "pedidos": len(vendas),
            "ticket": round(total / len(vendas)) if vendas else 0,
            "orcados": c["feitos"], "aprovados": c["aprovados"],
            "conversao": round(100 * c["aprovados"] / c["feitos"]) if c["feitos"] else None,
            "entregues": len(entregues),
            "no_prazo": round(100 * no_prazo / len(entregues)) if entregues else None,
            "recebido": caixa["receber"], "pago": caixa["pagar"], "linhas": linhas}


def celula(valor) -> str:
    """Impede que um texto do cliente seja executado como fórmula na planilha."""
    texto = "" if valor is None else str(valor)
    return "'" + texto if texto[:1] in ("=", "+", "-", "@", "\t", "\r") else texto
