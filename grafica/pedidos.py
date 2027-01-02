"""Fluxo do pedido entre departamentos. Toda mudança de etapa passa por aqui."""
import json
from datetime import timedelta

from . import db, orcamento, whatsapp
from .db import data_br, reais, todos, um

# etapa: (rótulo interno, departamento, texto mostrado ao cliente)
ETAPAS = {
    "novo": ("A orçar", "comercial", "em elaboração de orçamento"),
    "enviado": ("Orçamento enviado", "comercial", "com orçamento aguardando sua aprovação"),
    "sinal": ("Aguardando sinal", "financeiro", "aguardando a confirmação do sinal"),
    "arte": ("Preparar arte", "arte", "com a arte em preparação"),
    "prova": ("Prova com cliente", "arte", "com a prova da arte aguardando sua aprovação"),
    "material": ("Aguardando material", "compras", "na fila de produção"),
    "producao": ("A imprimir", "producao", "em impressão"),
    "acabamento": ("Acabamento", "producao", "em acabamento"),
    "pronto": ("Pronto para entrega", "expedicao", "pronto para retirada"),
    "entregue": ("Entregue", "expedicao", "entregue"),
    "cancelado": ("Cancelado", "comercial", "cancelado"),
}
DEPARTAMENTOS = {"comercial": "Comercial", "financeiro": "Financeiro", "arte": "Arte",
                 "compras": "Compras", "producao": "Produção", "expedicao": "Expedição"}
FINAIS = ("entregue", "cancelado")


class ErroFluxo(ValueError):
    pass


def obter(con, pedido_id: int, *etapas: str):
    ped = um(con, "SELECT p.*, c.nome, c.telefone FROM pedidos p JOIN contatos c "
                  "ON c.id=p.contato_id WHERE p.id=?", pedido_id)
    if not ped:
        raise ErroFluxo("Pedido não encontrado.")
    if etapas and ped["etapa"] not in etapas:
        raise ErroFluxo(f"O pedido {pedido_id} está em \"{ETAPAS[ped['etapa']][0]}\"; "
                        "esta ação não se aplica.")
    return ped


def total(con, pedido_id: int) -> int:
    return um(con, "SELECT COALESCE(SUM(preco),0) t FROM itens WHERE pedido_id=?", pedido_id)["t"]


def anotar(con, pedido_id: int, texto: str, autor: str) -> None:
    con.execute("INSERT INTO historico(pedido_id,texto,autor,criado_em) VALUES(?,?,?,?)",
                (pedido_id, texto, autor, db.agora()))


def _mover(con, pedido_id: int, etapa: str, autor: str, nota: str = "") -> None:
    con.execute("UPDATE pedidos SET etapa=?, atualizado_em=? WHERE id=?",
                (etapa, db.agora(), pedido_id))
    anotar(con, pedido_id, ETAPAS[etapa][0] + (f": {nota}" if nota else ""), autor)


def cm(v: float) -> str:
    return f"{v:g}".replace(".", ",")


# Os botões levam o valor ou a versão que o cliente viu, para um toque antigo não valer pelo novo.
def opcoes_orcamento(pedido_id: int, valor: int) -> list:
    return [(f"orc_ok:{pedido_id}:{valor}", "Aprovar", ""), (f"orc_ref:{pedido_id}", "Refazer", ""),
            ("humano", "Falar com atendente", "")]


def opcoes_prova(pedido_id: int, versao: int) -> list:
    return [(f"arte_ok:{pedido_id}:{versao}", "Aprovar arte", ""),
            (f"arte_aj:{pedido_id}:{versao}", "Pedir ajuste", "")]


# ---------- Comercial ----------
def criar(con, contato_id: int, origem: str, autor: str, obs: str = "") -> int:
    cur = con.execute("INSERT INTO pedidos(contato_id,origem,obs,criado_em,atualizado_em) "
                      "VALUES(?,?,?,?,?)", (contato_id, origem, obs, db.agora(), db.agora()))
    anotar(con, cur.lastrowid, "Pedido criado", autor)
    return cur.lastrowid


def adicionar_item(con, pedido_id: int, produto_id: int, qtd: int, largura=None, altura=None):
    obter(con, pedido_id, "novo")
    prod = um(con, "SELECT * FROM produtos WHERE id=?", produto_id)
    if not prod:
        raise ErroFluxo("Produto não encontrado.")
    c = orcamento.calcular(con, prod, qtd, largura, altura)
    con.execute("INSERT INTO itens(pedido_id,produto_id,descricao,qtd,preco,custo,prazo,consumo,"
                "memoria) VALUES(?,?,?,?,?,?,?,?,?)",
                (pedido_id, produto_id, c.descricao, qtd, c.preco, c.custo, prod["prazo"],
                 db.js(c.consumo), db.js(c.memoria)))
    return c


def adicionar_avulso(con, pedido_id: int, descricao: str, qtd: int, preco: int, prazo: int):
    obter(con, pedido_id, "novo")
    if not descricao.strip() or qtd < 1 or preco < 1 or prazo < 0:
        raise ErroFluxo("Informe descrição, quantidade, valor e prazo válidos.")
    con.execute("INSERT INTO itens(pedido_id,descricao,qtd,preco,custo,prazo,memoria) "
                "VALUES(?,?,?,?,0,?,?)", (pedido_id, descricao.strip(), qtd, preco, prazo,
                                          db.js(["Preço informado manualmente"])))


def remover_item(con, pedido_id: int, item_id: int) -> None:
    obter(con, pedido_id, "novo")
    con.execute("DELETE FROM itens WHERE id=? AND pedido_id=?", (item_id, pedido_id))


def enviar_orcamento(con, pedido_id: int, autor: str) -> None:
    ped = obter(con, pedido_id, "novo")
    itens = todos(con, "SELECT * FROM itens WHERE pedido_id=?", pedido_id)
    if not itens:
        raise ErroFluxo("Inclua ao menos um item antes de enviar.")
    p, valor = db.parametros(con), total(con, pedido_id)
    ate = (db.hoje() + timedelta(days=int(p["validade_dias"]))).isoformat()
    con.execute("UPDATE pedidos SET valido_ate=?, sinal_pct=? WHERE id=?",
                (ate, p["sinal_pct"], pedido_id))
    _mover(con, pedido_id, "enviado", autor, reais(valor))
    linhas = "\n".join(f"• {i['qtd']} x {i['descricao']}: {reais(i['preco'])}" for i in itens)
    sinal = f"Sinal na aprovação: {cm(p['sinal_pct'])}%.\n" if p["sinal_pct"] else ""
    whatsapp.enfileirar(
        con, ped["contato_id"],
        f"*Orçamento nº {pedido_id}*\n{linhas}\n*Total: {reais(valor)}*\n"
        f"Prazo: {max(i['prazo'] for i in itens)} dias úteis após a aprovação da arte.\n"
        f"{sinal}Válido até {data_br(ate)}.",
        opcoes_orcamento(pedido_id, valor), pedido_id=pedido_id, autor=autor)


def reabrir(con, pedido_id: int, autor: str) -> None:
    obter(con, pedido_id, "enviado")
    _mover(con, pedido_id, "novo", autor, "orçamento reaberto para alteração")


def aprovar_orcamento(con, pedido_id: int, autor: str, cfg, visto: int | None = None) -> None:
    """visto: total mostrado a quem aprovou."""
    ped = obter(con, pedido_id, "enviado")
    valor = total(con, pedido_id)
    if visto is not None and visto != valor:
        raise ErroFluxo(f"O orçamento nº {pedido_id} foi alterado e agora é de {reais(valor)}. "
                        "Responda à última versão enviada.")
    if ped["valido_ate"] < db.hoje().isoformat():
        raise ErroFluxo("O orçamento venceu; reabra e envie novamente.")
    con.execute("UPDATE pedidos SET aprovado_em=? WHERE id=?", (db.agora(), pedido_id))
    # Vale o percentual informado no orçamento, mesmo que o parâmetro tenha mudado depois.
    pct = ped["sinal_pct"] if ped["sinal_pct"] is not None else db.parametros(con)["sinal_pct"]
    sinal = round(valor * pct / 100)
    if sinal:
        _titulo(con, pedido_id, "sinal", sinal)
    if valor - sinal:
        _titulo(con, pedido_id, "saldo", valor - sinal)
    texto = f"Pedido nº {pedido_id} aprovado. Obrigado!\n"
    if sinal:
        _mover(con, pedido_id, "sinal", autor)
        texto += f"Sinal: *{reais(sinal)}*."
        texto += (f"\nChave Pix: {cfg.pix}\nEnvie o comprovante por aqui.\n" if cfg.pix and not
                  cfg.codigo_pix(sinal, "") else "\nPague com o Pix copia e cola da próxima mensagem "
                  "e envie o comprovante por aqui.\n" if cfg.pix
                  else " Nossa equipe enviará os dados de pagamento.\n")
    else:
        _mover(con, pedido_id, "arte", autor)
    whatsapp.enfileirar(con, ped["contato_id"], texto + "Se já tiver a arte, envie o arquivo "
                        "nesta conversa, de preferência em PDF.", pedido_id=pedido_id,
                        autor="robô" if autor == "cliente" else autor)
    if sinal:
        _enviar_pix(con, ped, cfg, sinal, f"PEDIDO{pedido_id}SINAL")


def _enviar_pix(con, ped, cfg, valor: int, txid: str) -> None:
    """O código vai sozinho na mensagem, para o cliente copiar com um toque."""
    codigo = cfg.codigo_pix(valor, txid)
    if codigo:
        whatsapp.enfileirar(con, ped["contato_id"], codigo, pedido_id=ped["id"])


def cancelar(con, pedido_id: int, autor: str, motivo: str) -> None:
    ped = obter(con, pedido_id)
    if ped["etapa"] in FINAIS:
        raise ErroFluxo("O pedido já foi encerrado.")
    if ped["etapa"] == "producao":  # só nesta etapa há reserva ainda não consumida
        for mat, qtd in consumo(con, pedido_id).items():
            con.execute("UPDATE materiais SET reservado=MAX(0,reservado-?) WHERE id=?", (qtd, mat))
    con.execute("UPDATE titulos SET status='cancelado' WHERE pedido_id=? AND status='aberto'",
                (pedido_id,))
    pago = um(con, "SELECT COALESCE(SUM(valor),0) v FROM titulos WHERE pedido_id=? "
                   "AND status='pago' AND natureza='receber'", pedido_id)["v"]
    nota = motivo + (f" | ATENÇÃO: {reais(pago)} já recebidos; devolução lançada no Financeiro" if pago else "")
    _mover(con, pedido_id, "cancelado", autor, nota)
    if pago:
        _titulo(con, pedido_id, "devolução", pago, "pagar")
    if ped["etapa"] == "producao":
        liberar_espera(con, autor)
    for mat in consumo(con, pedido_id):
        repor(con, mat)


# ---------- Financeiro ----------
def _titulo(con, pedido_id: int, tipo: str, valor: int, natureza: str = "receber") -> None:
    con.execute("INSERT INTO titulos(natureza,tipo,pedido_id,valor,vencimento) "
                "VALUES(?,?,?,?,?)", (natureza, tipo, pedido_id, valor, db.hoje().isoformat()))


def baixar_titulo(con, titulo_id: int, forma: str, autor: str) -> None:
    t = um(con, "SELECT * FROM titulos WHERE id=? AND status='aberto'", titulo_id)
    if not t:
        raise ErroFluxo("Título inexistente ou já baixado.")
    con.execute("UPDATE titulos SET status='pago', pago_em=?, forma=? WHERE id=?",
                (db.agora(), forma, titulo_id))
    if not t["pedido_id"]:
        return
    anotar(con, t["pedido_id"], f"{'Recebido' if t['natureza'] == 'receber' else 'Pago'} {t['tipo']} de "
           f"{reais(t['valor'])} ({forma})", autor)
    if t["tipo"] == "sinal" and obter(con, t["pedido_id"])["etapa"] == "sinal":
        _mover(con, t["pedido_id"], "arte", autor)


def dispensar_devolucao(con, titulo_id: int, motivo: str, autor: str) -> None:
    """O contrato pode prever a retenção do sinal; a decisão fica registrada."""
    t = um(con, "SELECT * FROM titulos WHERE id=? AND status='aberto' AND tipo='devolução'",
           titulo_id)
    if not t or not motivo.strip():
        raise ErroFluxo("Informe o motivo de uma devolução em aberto.")
    con.execute("UPDATE titulos SET status='cancelado' WHERE id=?", (titulo_id,))
    anotar(con, t["pedido_id"], f"Devolução de {reais(t['valor'])} dispensada: {motivo.strip()}", autor)


# ---------- Arte ----------
def enviar_prova(con, pedido_id: int, arquivo_id: int, autor: str) -> None:
    ped = obter(con, pedido_id, "arte", "prova")
    versao = ped["versao_arte"] + 1
    con.execute("UPDATE pedidos SET versao_arte=? WHERE id=?", (versao, pedido_id))
    con.execute("UPDATE arquivos SET versao=? WHERE id=?", (versao, arquivo_id))
    _mover(con, pedido_id, "prova", autor, f"versão {versao}")
    whatsapp.enfileirar(
        con, ped["contato_id"],
        f"Prova da arte do pedido nº {pedido_id}, versão {versao}.\nConfira textos, telefones, "
        "cores e medidas. Depois da aprovação o material segue para impressão.",
        opcoes_prova(pedido_id, versao),
        arquivo_id=arquivo_id, pedido_id=pedido_id, autor=autor)


def pedir_ajuste(con, pedido_id: int, texto: str, autor: str) -> None:
    obter(con, pedido_id, "prova")
    _mover(con, pedido_id, "arte", autor, f"ajuste pedido: {texto}")


def _prometer(con, pedido_id: int) -> str:
    prazo = um(con, "SELECT MAX(prazo) p FROM itens WHERE pedido_id=?", pedido_id)["p"]
    data = db.somar_uteis(db.hoje(), prazo, db.folgas(con)).isoformat()
    con.execute("UPDATE pedidos SET prometido=? WHERE id=?", (data, pedido_id))
    return data


def aprovar_arte(con, pedido_id: int, versao: int, autor: str) -> str:
    """Devolve a data prometida ou vazio, se ainda falta material."""
    ped = obter(con, pedido_id, "prova")
    if versao != ped["versao_arte"]:
        raise ErroFluxo("Existe uma prova mais recente; aprove a última versão enviada.")
    prometido = _prometer(con, pedido_id)
    anotar(con, pedido_id, f"Arte aprovada, versão {versao}", autor)
    if not _reservar(con, pedido_id, autor):
        _mover(con, pedido_id, "material", autor)
        for mat in consumo(con, pedido_id):
            repor(con, mat)
        return ""
    return prometido


# ---------- Compras e estoque ----------
def consumo(con, pedido_id: int) -> dict[int, float]:
    soma: dict[int, float] = {}
    for i in todos(con, "SELECT consumo FROM itens WHERE pedido_id=?", pedido_id):
        for mat, qtd in json.loads(i["consumo"]).items():
            soma[int(mat)] = round(soma.get(int(mat), 0) + qtd, 3)
    return soma


def _reservar(con, pedido_id: int, autor: str) -> bool:
    """Reserva tudo ou nada e, havendo material, libera a produção."""
    ped = obter(con, pedido_id)
    precisa = consumo(con, pedido_id)
    for mat, qtd in precisa.items():
        m = um(con, "SELECT saldo-reservado livre FROM materiais WHERE id=?", mat)
        if m["livre"] + 1e-6 < qtd:
            return False
    for mat, qtd in precisa.items():
        con.execute("UPDATE materiais SET reservado=ROUND(reservado+?,3) WHERE id=?", (qtd, mat))
    _mover(con, pedido_id, "producao", autor, "material reservado" if precisa else "")
    if ped["etapa"] == "material":  # a data dada antes não contava a espera
        data = _prometer(con, pedido_id)
        whatsapp.enfileirar(con, ped["contato_id"], f"O material do pedido nº {pedido_id} chegou e ele "
                            f"entrou em produção. Previsão: {data_br(data)}.", pedido_id=pedido_id)
    for mat in precisa:
        repor(con, mat)
    return True


def repor(con, material_id: int) -> None:
    """Ajusta a solicitação de compra: demanda em espera + mínimo - livre - já comprado."""
    m = um(con, "SELECT * FROM materiais WHERE id=?", material_id)
    espera = sum(consumo(con, r["id"]).get(material_id, 0)
                 for r in todos(con, "SELECT id FROM pedidos WHERE etapa='material'"))
    vindo = um(con, "SELECT COALESCE(SUM(qtd),0) q FROM compras WHERE material_id=? "
                    "AND status='pedida'", material_id)["q"]
    falta = round(espera + m["minimo"] - (m["saldo"] - m["reservado"]) - vindo, 3)
    # Uma só solicitação por material, sempre com a falta atual: cancelamentos a reduzem.
    if falta <= 0:
        con.execute("DELETE FROM compras WHERE material_id=? AND status='aberta'", (material_id,))
        return
    aberta = um(con, "SELECT id FROM compras WHERE material_id=? AND status='aberta'", material_id)
    if aberta:
        con.execute("UPDATE compras SET qtd=? WHERE id=?", (falta, aberta["id"]))
    else:
        con.execute("INSERT INTO compras(material_id,qtd,criado_em) VALUES(?,?,?)",
                    (material_id, falta, db.agora()))


def movimentar(con, material_id: int, qtd: float, motivo: str, autor: str) -> None:
    m = um(con, "SELECT * FROM materiais WHERE id=?", material_id)
    if not m:
        raise ErroFluxo("Material não encontrado.")
    if m["saldo"] + qtd < -1e-6:
        raise ErroFluxo(f"Saldo de {m['nome']} ficaria negativo.")
    con.execute("UPDATE materiais SET saldo=ROUND(saldo+?,3) WHERE id=?", (qtd, material_id))
    con.execute("INSERT INTO movimentos(material_id,qtd,motivo,autor,criado_em) VALUES(?,?,?,?,?)",
                (material_id, qtd, motivo, autor, db.agora()))


def ajustar_estoque(con, material_id: int, qtd: float, motivo: str, autor: str) -> None:
    """Se o saldo deixar de cobrir as reservas, os pedidos de prazo mais longo voltam a esperar."""
    movimentar(con, material_id, qtd, motivo, autor)
    for r in todos(con, "SELECT id FROM pedidos WHERE etapa='producao' "
                        "ORDER BY prometido DESC, id DESC"):
        m = um(con, "SELECT saldo-reservado livre FROM materiais WHERE id=?", material_id)
        if m["livre"] >= -1e-6:
            break
        precisa = consumo(con, r["id"])
        if material_id not in precisa:
            continue
        for mat, q in precisa.items():
            con.execute("UPDATE materiais SET reservado=MAX(0,ROUND(reservado-?,3)) WHERE id=?",
                        (q, mat))
        _mover(con, r["id"], "material", autor, "saldo insuficiente após ajuste de estoque")
    liberar_espera(con, autor)
    repor(con, material_id)


def liberar_espera(con, autor: str) -> None:
    """Atende os pedidos parados por material, do prazo mais curto para o mais longo."""
    for r in todos(con, "SELECT id FROM pedidos WHERE etapa='material' ORDER BY prometido, id"):
        _reservar(con, r["id"], autor)


def comprar(con, compra_id: int, fornecedor: str, qtd: float, valor: int, autor: str) -> None:
    if qtd <= 0 or valor < 0 or not fornecedor.strip():
        raise ErroFluxo("Informe fornecedor, quantidade e valor.")
    cur = con.execute("UPDATE compras SET status='pedida', fornecedor=?, qtd=?, valor=? "
                      "WHERE id=? AND status='aberta'", (fornecedor.strip(), qtd, valor, compra_id))
    if not cur.rowcount:
        raise ErroFluxo("Solicitação já tratada.")
    # Compra menor que a necessidade gera nova solicitação do restante.
    repor(con, um(con, "SELECT material_id m FROM compras WHERE id=?", compra_id)["m"])


def desistir_compra(con, compra_id: int, autor: str) -> None:
    c = um(con, "SELECT * FROM compras WHERE id=? AND status='pedida'", compra_id)
    if not c:
        raise ErroFluxo("Compra inexistente ou já recebida.")
    con.execute("UPDATE compras SET status='cancelada' WHERE id=?", (compra_id,))
    repor(con, c["material_id"])


def receber_compra(con, compra_id: int, autor: str, qtd: float | None = None) -> None:
    """Entrega parcial: entra só o que chegou, com a conta proporcional; o resto segue pedido."""
    c = um(con, "SELECT * FROM compras WHERE id=? AND status='pedida'", compra_id)
    if not c:
        raise ErroFluxo("Compra inexistente ou ainda não pedida ao fornecedor.")
    qtd = c["qtd"] if qtd is None else qtd
    if qtd <= 0:
        raise ErroFluxo("Informe a quantidade recebida.")
    valor = c["valor"]
    if qtd < c["qtd"] - 1e-6:
        valor = round(c["valor"] * qtd / c["qtd"])
        con.execute("UPDATE compras SET qtd=ROUND(qtd-?,3), valor=valor-? WHERE id=?",
                    (qtd, valor, compra_id))
        compra_id = con.execute(
            "INSERT INTO compras(material_id,qtd,status,fornecedor,valor,criado_em) "
            "VALUES(?,?,'recebida',?,?,?)",
            (c["material_id"], qtd, c["fornecedor"], valor, db.agora())).lastrowid
    else:
        con.execute("UPDATE compras SET status='recebida', qtd=? WHERE id=?", (qtd, compra_id))
    movimentar(con, c["material_id"], qtd, f"Compra {compra_id}", autor)
    if valor:
        venc = db.hoje() + timedelta(days=int(db.parametros(con)["compra_prazo_dias"]))
        con.execute("INSERT INTO titulos(natureza,tipo,compra_id,valor,vencimento) "
                    "VALUES('pagar','compra',?,?,?)", (compra_id, valor, venc.isoformat()))
    liberar_espera(con, autor)
    repor(con, c["material_id"])


# ---------- Produção e expedição ----------
def concluir_impressao(con, pedido_id: int, autor: str) -> None:
    obter(con, pedido_id, "producao")
    for mat, qtd in consumo(con, pedido_id).items():
        con.execute("UPDATE materiais SET reservado=MAX(0,ROUND(reservado-?,3)) WHERE id=?",
                    (qtd, mat))
        movimentar(con, mat, -qtd, f"Pedido {pedido_id}", autor)
    _mover(con, pedido_id, "acabamento", autor)


def concluir_acabamento(con, pedido_id: int, autor: str, cfg=None) -> None:
    ped = obter(con, pedido_id, "acabamento")
    _mover(con, pedido_id, "pronto", autor)
    aberto = em_aberto(con, pedido_id)
    saldo = f" Saldo a pagar: {reais(aberto)}." if aberto else ""
    whatsapp.enfileirar(con, ped["contato_id"],
                        f"Seu pedido nº {pedido_id} está pronto para retirada.{saldo}",
                        modelo="pedido_pronto", params=[str(pedido_id), reais(aberto)],
                        pedido_id=pedido_id, autor=autor)
    entrada = um(con, "SELECT ultima_entrada u FROM contatos WHERE id=?", ped["contato_id"])["u"]
    if aberto and cfg and whatsapp.janela_aberta(entrada):
        _enviar_pix(con, ped, cfg, aberto, f"PEDIDO{pedido_id}SALDO")


def em_aberto(con, pedido_id: int) -> int:
    return um(con, "SELECT COALESCE(SUM(valor),0) v FROM titulos WHERE pedido_id=? "
                   "AND status='aberto' AND natureza='receber'", pedido_id)["v"]


def entregar(con, pedido_id: int, autor: str, com_saldo: bool = False) -> None:
    obter(con, pedido_id, "pronto")
    aberto = em_aberto(con, pedido_id)
    if aberto and not com_saldo:
        raise ErroFluxo(f"Há {reais(aberto)} em aberto. Receba o saldo ou peça ao gestor "
                        "para liberar a entrega.")
    con.execute("UPDATE pedidos SET entregue_em=? WHERE id=?", (db.agora(), pedido_id))
    _mover(con, pedido_id, "entregue", autor,
           f"liberado com {reais(aberto)} em aberto" if aberto else "")


def indicacao_fiscal(linhas: set[str], destinacao: str) -> str:
    """Indício para o contador validar; não é apuração de imposto."""
    if not linhas or not destinacao:
        return "Informe a destinação do material."
    textos = []
    if linhas & {"digital", "offset"}:
        textos.append(
            "Impressos: ICMS, pela exceção do item 13.05 da LC 116/2003" if destinacao == "revenda"
            else "Impressos: ISS, item 13.05 da lista da LC 116/2003")
    if "visual" in linhas:
        textos.append("Comunicação visual: ver item 24.01 da LC 116/2003 com o contador")
    if "brinde" in linhas:
        textos.append("Brindes: fornecimento da peça com gravação, enquadrar com o contador")
    return ". ".join(textos) + "."
