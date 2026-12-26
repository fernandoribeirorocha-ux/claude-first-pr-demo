"""Rotina diária: lembretes, cobrança e reposição. Pode rodar mais de uma vez por dia."""
from datetime import timedelta

from . import db, pedidos, whatsapp
from .db import data_br, reais, todos


def _uma_vez(con, chave: str) -> bool:
    return con.execute("INSERT OR IGNORE INTO avisos VALUES(?,?)",
                       (chave, db.agora())).rowcount == 1


def executar(cfg) -> dict[str, int]:
    n = {"lembretes": 0, "cobrancas": 0, "vencidos": 0}
    hoje = db.hoje()
    with db.transacao(cfg.banco) as con:
        for p in todos(con, "SELECT * FROM pedidos WHERE etapa='enviado'"):
            if p["valido_ate"] < hoje.isoformat():
                pedidos.cancelar(con, p["id"], "rotina", "orçamento vencido sem resposta")
                n["vencidos"] += 1
            elif p["valido_ate"] <= (hoje + timedelta(days=2)).isoformat() \
                    and _uma_vez(con, f"orc:{p['id']}:{p['valido_ate']}"):
                ate = data_br(p["valido_ate"])
                whatsapp.enfileirar(
                    con, p["contato_id"],
                    f"Seu orçamento nº {p['id']} vale até {ate}. Deseja aprovar?",
                    [(f"orc_ok:{p['id']}", "Aprovar", ""), ("humano", "Falar com atendente", "")],
                    modelo="lembrete_orcamento", params=[str(p["id"]), ate], pedido_id=p["id"])
                n["lembretes"] += 1
        # Sinal: lembra uma vez após 2 dias. Saldo: só depois da entrega, a cada 7 dias.
        for t in todos(con, "SELECT t.*, p.contato_id, p.etapa, p.atualizado_em FROM titulos t "
                            "JOIN pedidos p ON p.id=t.pedido_id WHERE t.status='aberto' "
                            "AND t.natureza='receber'"):
            dias = (hoje - db.datetime.fromisoformat(t["atualizado_em"])
                    .astimezone(db.FUSO).date()).days
            if t["tipo"] == "sinal" and t["etapa"] == "sinal" and dias >= 2:
                chave = f"sinal:{t['id']}"
            elif t["tipo"] == "saldo" and t["etapa"] == "entregue" and dias >= 7:
                chave = f"saldo:{t['id']}:{dias // 7}"
            else:
                continue
            if _uma_vez(con, chave):
                whatsapp.enfileirar(
                    con, t["contato_id"],
                    f"Lembrete: o {t['tipo']} do pedido nº {t['pedido_id']}, de "
                    f"{reais(t['valor'])}, está em aberto. Se já pagou, envie o comprovante.",
                    modelo="lembrete_pagamento", params=[str(t["pedido_id"]), reais(t["valor"])],
                    pedido_id=t["pedido_id"])
                n["cobrancas"] += 1
        for m in todos(con, "SELECT id FROM materiais"):
            pedidos.repor(con, m["id"])
    n["enviadas"] = whatsapp.despachar(cfg)
    return n
