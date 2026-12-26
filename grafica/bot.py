"""Atendimento automático. Coleta dados, orça itens padrão e passa o resto a uma pessoa."""
import json
import re
import unicodedata

from . import db, orcamento, pedidos, whatsapp
from .db import data_br, todos, um
from .orcamento import ErroOrcamento
from .pedidos import ErroFluxo


def _limpo(texto: str) -> str:
    sem = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", sem).strip().lower()


def ler_quantidade(texto: str) -> int | None:
    """Aceita 500, 1.000, '2 mil' e 'mil'. Dois números diferentes são ambíguos."""
    t = _limpo(texto)
    achados = [(m[1], m[2]) for m in
               re.finditer(r"(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?![\d]|[.,]\d)(\s*mil\b)?", t)]
    if not achados:
        return 1000 if re.fullmatch(r"(?:um )?mil(?: unidades)?", t) else None
    if len(achados) != 1:
        return None
    return int(achados[0][0].replace(".", "")) * (1000 if achados[0][1] else 1)


def ler_medida(texto: str) -> tuple[float, float, str] | None:
    """Devolve largura e altura em cm e o restante do texto. Sem unidade, assume cm."""
    n = r"(\d+(?:[.,]\d+)?)"
    m = re.search(rf"{n}\s*(cm|mm|m)?\s*(?:x|por)\s*{n}\s*(cm|mm|m)?\b", _limpo(texto))
    if not m:
        return None
    fator = {"m": 100, "mm": 0.1, "cm": 1, None: 1}
    unidade = m[4] or m[2]
    a = float(m[1].replace(",", ".")) * fator[m[2] or unidade]
    b = float(m[3].replace(",", ".")) * fator[unidade]
    t = _limpo(texto)
    return round(a, 1), round(b, 1), t[:m.start()] + " " + t[m.end():]


class Atendimento:
    def __init__(self, con, cfg, contato):
        self.con, self.cfg, self.c = con, cfg, contato

    # ---------- utilidades ----------
    def dizer(self, texto, opcoes=(), **kw):
        whatsapp.enfileirar(self.con, self.c["id"], texto, opcoes, **kw)

    def estado(self, estado: str = "", tentativas: int = 0):
        self.con.execute("UPDATE contatos SET estado=?, tentativas=? WHERE id=?",
                         (estado, tentativas, self.c["id"]))

    def chamar_humano(self, motivo: str = ""):
        self.con.execute("UPDATE contatos SET modo='humano', estado='', tentativas=0 WHERE id=?",
                         (self.c["id"],))
        self.dizer((motivo + " " if motivo else "") + "Um atendente vai continuar por aqui. "
                   f"Atendemos de {self.cfg.horario}.")

    def menu(self):
        self.estado()
        prods = todos(self.con, "SELECT * FROM produtos WHERE no_robo=1 ORDER BY id LIMIT 7")
        opcoes = [(f"prod:{p['id']}", p["nome"], orcamento.LINHAS[p["linha"]]) for p in prods]
        opcoes += [("outro", "Outro produto", "Um atendente faz o orçamento"),
                   ("status", "Andamento do pedido", ""), ("humano", "Falar com atendente", "")]
        self.dizer(f"Olá! Aqui é o atendimento automático da {self.cfg.nome}. "
                   "Escolha um produto para orçar ou outra opção:", opcoes)

    # ---------- entrada ----------
    def receber(self, texto: str, escolha: str | None, liberadas: int, com_arquivo: bool):
        if self.c["modo"] == "humano":
            # O robô se cala, mas os botões de aprovação continuam valendo.
            if com_arquivo:
                self.arquivo(silencioso=True)
            elif escolha and escolha.split(":")[0] in ("orc_ok", "arte_ok", "arte_aj"):
                self.escolher(escolha)
            elif self.c["estado"].startswith("ajuste:"):
                self.continuar(texto)
            return
        if com_arquivo:
            return self.arquivo()
        escolha = escolha or self._opcao_digitada(texto)
        if escolha:
            return self.escolher(escolha)
        t = _limpo(texto)
        if re.search(r"\b(atendente|humano|pessoa)\b", t):
            return self.chamar_humano()
        if t in ("menu", "voltar", "inicio"):
            return self.menu()
        if self.c["estado"]:
            return self.continuar(texto)
        if not liberadas:  # se acabou de receber algo que esperava a janela, não repete o menu
            self.menu()

    def _opcao_digitada(self, texto: str) -> str | None:
        t = _limpo(texto)
        opcoes = json.loads(self.c["opcoes"])
        for ident, titulo, _ in opcoes:
            if t == _limpo(titulo):
                return ident
        return None

    def escolher(self, escolha: str):
        acao, *args = escolha.split(":")
        try:
            if acao == "prod":
                self.produto(int(args[0]))
            elif acao == "status":
                self.status()
            elif acao == "orc_ok":
                pedidos.aprovar_orcamento(self.con, self._meu(args[0]), "cliente", self.cfg)
            elif acao == "orc_ref":
                pedidos.obter(self.con, self._meu(args[0]), "enviado")
                pedidos.cancelar(self.con, int(args[0]), "cliente", "cliente pediu para refazer")
                self.menu()
            elif acao == "arte_ok":
                prazo = pedidos.aprovar_arte(self.con, self._meu(args[0]), int(args[1]), "cliente")
                self.dizer(f"Arte do pedido nº {args[0]} aprovada. Previsão: {data_br(prazo)}. "
                           "Avisaremos quando estiver pronto.", pedido_id=int(args[0]))
            elif acao == "arte_aj":
                ped = pedidos.obter(self.con, self._meu(args[0]), "prova")
                if ped["versao_arte"] != int(args[1]):
                    raise ErroFluxo("Existe uma prova mais recente; responda à última enviada.")
                self.estado(f"ajuste:{ped['id']}")
                self.dizer("Descreva em uma única mensagem tudo o que deve mudar na arte.")
            elif acao == "outro":
                self.chamar_humano("Conte o que você precisa: produto, medida e quantidade.")
            else:
                self.chamar_humano()
        except ErroFluxo as e:
            self.dizer(str(e) + " Se precisar, responda \"atendente\".")
        except (ValueError, IndexError):  # identificador malformado
            self.menu()

    def _meu(self, pedido_id: str) -> int:
        """O id do botão vem de fora: confirma que o pedido é deste contato."""
        ped = um(self.con, "SELECT id FROM pedidos WHERE id=? AND contato_id=?",
                 int(pedido_id), self.c["id"])
        if not ped:
            raise ErroFluxo("Não localizei esse pedido.")
        return ped["id"]

    # ---------- orçamento ----------
    def produto(self, produto_id: int):
        p = um(self.con, "SELECT * FROM produtos WHERE id=? AND no_robo=1", produto_id)
        if not p:
            return self.menu()
        self.estado(f"item:{p['id']}")
        if p["linha"] == "visual":
            self.dizer(f"{p['nome']}: informe largura x altura em cm e a quantidade.\n"
                       "Exemplo: 100x80, 2 unidades")
        else:
            self.dizer(f"{p['nome']}: quantas unidades? Mínimo de {p['minimo']}.")

    def continuar(self, texto: str):
        tipo, ident = self.c["estado"].split(":")
        if tipo == "ajuste":
            self.estado()
            try:
                pedidos.pedir_ajuste(self.con, int(ident), texto[:1000], "cliente")
                self.dizer("Ajuste registrado. Enviaremos uma nova prova.")
            except ErroFluxo as e:
                self.dizer(str(e))
            return
        prod = um(self.con, "SELECT * FROM produtos WHERE id=?", int(ident))
        larg = alt = None
        resto = texto
        if prod["linha"] == "visual":
            med = ler_medida(texto)
            if not med:
                return self._de_novo("Não entendi a medida. Exemplo: 100x80, 2 unidades")
            larg, alt, resto = med
            maximo = db.parametros(self.con)["visual_max_cm"]
            if max(larg, alt) > maximo:
                return self.chamar_humano(f"Medidas acima de {maximo:g} cm são avaliadas caso a "
                                          "caso.")
        qtd = ler_quantidade(resto)
        if not qtd:
            return self._de_novo("Não entendi a quantidade. " + (
                "Exemplo: 100x80, 2 unidades" if larg else "Responda só com o número, como 500."))
        try:
            calc = orcamento.calcular(self.con, prod, qtd, larg, alt)
        except ErroOrcamento as e:
            return self._de_novo(str(e))
        ped = pedidos.criar(self.con, self.c["id"], "whatsapp", "robô")
        pedidos.adicionar_item(self.con, ped, prod["id"], qtd, larg, alt)
        if calc.preco > db.parametros(self.con)["limite_robo"]:
            return self.chamar_humano(f"Registrei seu pedido de orçamento nº {ped}.")
        self.estado()
        pedidos.enviar_orcamento(self.con, ped, "robô")

    def _de_novo(self, texto: str):
        n = self.c["tentativas"] + 1
        if n >= 3:
            return self.chamar_humano("Vou pedir ajuda para não tomar seu tempo.")
        self.estado(self.c["estado"], n)
        self.dizer(texto)

    # ---------- acompanhamento e arquivos ----------
    def _ativos(self):
        return todos(self.con, "SELECT * FROM pedidos WHERE contato_id=? AND etapa NOT IN"
                               "('entregue','cancelado') ORDER BY id DESC LIMIT 5", self.c["id"])

    def status(self):
        linhas = [f"• Nº {p['id']}: {pedidos.ETAPAS[p['etapa']][2]}"
                  + (f", previsão {data_br(p['prometido'])}" if p["prometido"]
                     and p["etapa"] != "pronto" else "") for p in self._ativos()]
        self.dizer("Seus pedidos:\n" + "\n".join(linhas) if linhas
                   else "Você não tem pedidos em andamento. Responda \"menu\" para orçar.")

    def arquivo(self, silencioso: bool = False):
        ativos = [p for p in self._ativos() if p["etapa"] in ("enviado", "sinal", "arte", "prova")]
        if len(ativos) != 1:
            if silencioso:
                return
            return self.chamar_humano("Recebi o arquivo e preciso confirmar a que pedido pertence.")
        ped = ativos[0]
        self.con.execute("UPDATE arquivos SET pedido_id=? WHERE id=(SELECT MAX(id) FROM arquivos "
                         "WHERE contato_id=?)", (ped["id"], self.c["id"]))
        pedidos.anotar(self.con, ped["id"], "Cliente enviou arquivo", "cliente")
        if not silencioso:
            self.dizer(f"Arquivo recebido no pedido nº {ped['id']}. Nossa equipe vai conferir.")


def processar(con, cfg, telefone: str, nome: str, texto: str, *, wamid=None, escolha=None,
              arquivo: dict | None = None) -> bool:
    """Trata uma mensagem recebida. Devolve False se já tinha sido processada."""
    if wamid and um(con, "SELECT 1 FROM mensagens WHERE wamid=?", wamid):
        return False
    cid = whatsapp.contato(con, telefone, nome)
    # A resposta deve ir para o número exato que a Meta informou.
    con.execute("UPDATE contatos SET ultima_entrada=?, telefone=? WHERE id=?",
                (db.agora(), telefone, cid))
    arq_id = None
    if arquivo:
        arq_id = con.execute(
            "INSERT INTO arquivos(contato_id,tipo,nome,mime,media_id,criado_em) "
            "VALUES(?,'cliente',?,?,?,?)",
            (cid, arquivo["nome"], arquivo["mime"], arquivo.get("media_id"), db.agora())).lastrowid
    con.execute("INSERT INTO mensagens(contato_id,direcao,texto,arquivo_id,status,wamid,autor,"
                "criado_em) VALUES(?,'entrada',?,?,'recebida',?,'cliente',?)",
                (cid, texto, arq_id, wamid, db.agora()))
    liberadas = whatsapp.liberar_pendentes(con, cid)
    c = um(con, "SELECT * FROM contatos WHERE id=?", cid)
    Atendimento(con, cfg, c).receber(texto, escolha, liberadas, bool(arquivo))
    return True


EXT_MIME = {"application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png",
            "image/webp": ".webp"}


def processar_webhook(con, cfg, dados: dict) -> None:
    for entrada in dados.get("entry", []):
        for mudanca in entrada.get("changes", []):
            v = mudanca.get("value", {})
            if v.get("metadata", {}).get("phone_number_id") != cfg.phone_id:
                continue
            nomes = {c["wa_id"]: c.get("profile", {}).get("name", "")
                     for c in v.get("contacts", []) if "wa_id" in c}
            for m in v.get("messages", []):
                _mensagem(con, cfg, m, nomes.get(m["from"], ""))
            for s in v.get("statuses", []):
                _status(con, s)


def _mensagem(con, cfg, m: dict, nome: str) -> None:
    tipo, texto, escolha, arquivo = m["type"], "", None, None
    if tipo == "text":
        texto = m["text"]["body"]
    elif tipo == "interactive":
        r = m["interactive"].get("button_reply") or m["interactive"].get("list_reply") or {}
        texto, escolha = r.get("title", ""), r.get("id")
    elif tipo in ("document", "image"):
        d = m[tipo]
        mime = d.get("mime_type", "application/octet-stream").split(";")[0]
        texto = d.get("caption", "")
        arquivo = {"nome": d.get("filename") or "foto" + EXT_MIME.get(mime, ".jpg"),
                   "mime": mime, "media_id": d["id"]}
    elif tipo == "reaction":
        return
    else:
        texto = f"[{tipo} recebido; peça ao cliente que escreva]"
        escolha = "humano"
    processar(con, cfg, m["from"], nome, texto, wamid=m["id"], escolha=escolha, arquivo=arquivo)


def _status(con, s: dict) -> None:
    ordem = {"sent": "enviada", "delivered": "entregue", "read": "lida"}
    if s["status"] == "failed":
        erro = (s.get("errors") or [{}])[0].get("title", "falha informada pela Meta")
        con.execute("UPDATE mensagens SET status='falha', erro=? WHERE wamid=?", (erro, s["id"]))
    elif s["status"] in ordem:
        novo = ordem[s["status"]]
        # Os avisos podem chegar fora de ordem: "lida" não volta para "entregue".
        con.execute("UPDATE mensagens SET status=? WHERE wamid=? AND NOT(status='lida' OR "
                    "(status='entregue' AND ?='enviada'))", (novo, s["id"], novo))
