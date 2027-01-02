"""Painel dos departamentos e webhook do WhatsApp."""
import csv
import hashlib
import hmac
import io
import json
import mimetypes
import re
import secrets
import sqlite3
import tempfile
import time
import zipfile
from datetime import date, datetime
from pathlib import Path
from urllib.parse import quote, urlsplit

import segno
from fastapi import BackgroundTasks, FastAPI, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.concurrency import run_in_threadpool
from markupsafe import Markup, escape
from starlette.background import BackgroundTask
from starlette.middleware.sessions import SessionMiddleware

from . import bot, db, orcamento, pedidos, pix, relatorio, whatsapp
from .config import Config, carregar
from .db import todos, um

AQUI = Path(__file__).parent
PAPEIS = {"gestor": "Gestor", **pedidos.DEPARTAMENTOS}


def cifrar(senha: str, sal: str | None = None) -> str:
    sal = sal or secrets.token_hex(16)
    h = hashlib.scrypt(senha.encode(), salt=bytes.fromhex(sal), n=2**14, r=8, p=1)
    return f"{sal}${h.hex()}"


def confere(senha: str, guardada: str) -> bool:
    return hmac.compare_digest(cifrar(senha, guardada.split("$")[0]), guardada)


SENHA_FALSA = cifrar("x")


MILHAR = re.compile(r"[+-]?[1-9]\d{0,2}(\.\d{3})+")


def centavos(texto: str) -> int:
    """'1.234,56', '1.234' ou '1234.56' para centavos."""
    t = texto.replace("R$", "").strip()
    if "," in t or MILHAR.fullmatch(t):
        t = t.replace(".", "").replace(",", ".")
    valor = round(float(t) * 100)
    if not 0 <= valor <= 10**11:
        raise ValueError("Valor fora do intervalo aceito.")
    return valor


def negrito(texto: str) -> Markup:
    """*negrito* do WhatsApp, sempre depois de neutralizar o HTML."""
    return Markup(re.sub(r"\*(\S(?:[^*\n]*\S)?)\*", r"<b>\1</b>", str(escape(texto))))


def decimal(texto: str) -> float:
    t = texto.strip()
    if MILHAR.fullmatch(t):  # 1.500 pode ser mil e quinhentos ou um e meio
        raise ValueError(f"Não ficou claro se {t} é milhar ou decimal. Escreva sem ponto, como "
                         f"{t.replace('.', '')}, ou com vírgula, como {t.replace('.', ',', 1)}.")
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    valor = float(t)
    if not abs(valor) < 1e9:  # também barra nan e inf
        raise ValueError("Número fora do intervalo aceito.")
    return valor


def criar_app(cfg: Config | None = None) -> FastAPI:
    cfg = cfg or carregar()
    cfg.validar()
    db.iniciar(cfg.banco)

    def ler_empresa():
        con = db.conectar(cfg.banco)
        cfg.aplicar_empresa({r["chave"]: r["valor"] for r in con.execute("SELECT * FROM empresa")})
        con.close()
        tpl.env.globals["empresa"] = cfg.nome


    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(SessionMiddleware, secret_key=cfg.chave_sessao(), same_site="lax",
                       https_only=cfg.https, max_age=12 * 3600)
    app.mount("/static", StaticFiles(directory=AQUI / "static"), name="static")
    tpl = Jinja2Templates(directory=AQUI / "templates")
    tpl.env.filters.update(reais=db.reais, data=db.data_br, dia=db.dia_br, hora=db.hora_br, zap=negrito, js=json.loads,
                           num=lambda v: f"{v:.10g}".replace(".", ","))
    tpl.env.globals.update(empresa=cfg.nome, modo=cfg.modo, etapas=pedidos.ETAPAS,
                           departamentos=pedidos.DEPARTAMENTOS, papeis=PAPEIS)
    ler_empresa()
    falhas: dict[str, list[float]] = {}

    def sem_usuarios() -> bool:
        con = db.conectar(cfg.banco)
        vazio = not um(con, "SELECT 1 FROM usuarios")
        con.close()
        return vazio

    def primeiro_acesso(req: Request) -> bool:
        """Só no programa instalado, só neste computador e só enquanto não há usuários."""
        return (cfg.local and req.client is not None and req.client.host in ("127.0.0.1", "::1")
                and req.url.hostname in ("127.0.0.1", "localhost") and sem_usuarios())

    # ---------- acesso ----------
    def marca(u) -> str:
        """Muda com a senha: derruba sessões antigas e as de um número de usuário reaproveitado."""
        return hashlib.sha256(u["senha"].encode()).hexdigest()[:24]

    def iniciar_sessao(req: Request, u) -> None:
        req.session.clear()
        req.session.update(uid=u["id"], marca=marca(u))

    def usuario(req: Request, *papeis: str):
        with_id = req.session.get("uid")
        con = db.conectar(cfg.banco)
        u = um(con, "SELECT * FROM usuarios WHERE id=?", with_id) if with_id else None
        con.close()
        if not u or req.session.get("marca") != marca(u):
            raise HTTPException(303, headers={"Location": "/entrar"})
        if papeis and u["papel"] not in (*papeis, "gestor"):
            raise HTTPException(403, "Esta ação pertence a outro departamento.")
        return u

    @app.middleware("http")
    async def protecoes(req: Request, seguir):
        # Defesa contra CSRF, somada ao cookie SameSite=Lax.
        origem = req.headers.get("origin")
        if req.method == "POST" and origem and req.url.path != "/webhook" \
                and urlsplit(origem).netloc != req.headers.get("host"):
            return PlainTextResponse("Origem não permitida.", 403)
        resp = await seguir(req)
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["Referrer-Policy"] = "same-origin"
        return resp

    def pagina(req, nome, u, **ctx):
        return tpl.TemplateResponse(req, nome, {
            "u": u, "erro": req.query_params.get("erro"), "ok": req.query_params.get("ok"), **ctx})

    def leitura():
        return db.conectar(cfg.banco)

    def executar(destino: str, tarefas: BackgroundTasks | None, acao, ok: str = "Feito."):
        """Roda a ação em transação e volta à tela com o resultado."""
        try:
            with db.transacao(cfg.banco) as con:
                novo = acao(con)
        except (pedidos.ErroFluxo, orcamento.ErroOrcamento, ValueError) as e:
            texto = str(e)
            if "could not convert" in texto or "invalid literal" in texto:
                texto = "Há um número inválido no formulário."
            return RedirectResponse(f"{destino}?erro={quote(texto)}", 303)
        except (sqlite3.IntegrityError, OverflowError):
            return RedirectResponse(f"{destino}?erro={quote('Registro ou valor inválido.')}", 303)
        if tarefas is not None:
            tarefas.add_task(whatsapp.despachar, cfg)
        return RedirectResponse(f"{novo or destino}?ok={quote(ok)}", 303,
                                background=tarefas)

    @app.get("/entrar")
    def entrar(req: Request):
        if primeiro_acesso(req):
            return RedirectResponse("/primeiro-acesso", 303)
        return pagina(req, "entrar.html", None)

    @app.post("/entrar")
    def autenticar(req: Request, login: str = Form(""), senha: str = Form("")):
        origem = req.client.host if req.client else "?"
        login = login.strip().lower()
        chave = f"{origem}:{login}"
        recentes = [t for t in falhas.get(chave, []) if time.time() - t < 900]
        if len(recentes) >= 5:
            return RedirectResponse("/entrar?erro=" + quote("Muitas tentativas. Aguarde 15 minutos."),
                                    303)
        con = leitura()
        u = um(con, "SELECT * FROM usuarios WHERE login=?", login)
        con.close()
        if not confere(senha[:200], u["senha"] if u else SENHA_FALSA) or not u:
            if len(falhas) > 5000:
                falhas.clear()
            falhas[chave] = recentes + [time.time()]
            return RedirectResponse("/entrar?erro=" + quote("Usuário ou senha incorretos."), 303)
        falhas.pop(chave, None)
        iniciar_sessao(req, u)
        return RedirectResponse("/", 303)

    @app.post("/sair")
    def sair(req: Request):
        req.session.clear()
        return RedirectResponse("/entrar", 303)

    def gravar_empresa(con, nome: str, chave_pix: str, horario: str, cidade: str,
                       folgas: str = "") -> None:
        if not nome.strip():
            raise ValueError("Informe o nome da gráfica.")
        if chave_pix.strip():
            chave_pix = pix.chave(chave_pix)
        db.ler_folgas(folgas)
        con.execute("INSERT INTO empresa VALUES('folgas',?) ON CONFLICT(chave) DO UPDATE SET "
                    "valor=excluded.valor", (folgas.strip()[:2000],))
        for chave, valor in (("nome", nome), ("pix", chave_pix), ("horario", horario),
                             ("cidade", cidade)):
            con.execute("INSERT INTO empresa VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET "
                        "valor=excluded.valor", (chave, valor.strip()[:120]))

    def gravar_usuario(con, login: str, papel: str, senha: str) -> str:
        login = login.strip().lower()
        if not login or len(login) > 40 or papel not in PAPEIS:
            raise ValueError("Informe usuário e departamento.")
        if not 10 <= len(senha) <= 200:
            raise ValueError("A senha precisa ter pelo menos 10 caracteres.")
        con.execute("INSERT INTO usuarios(login,papel,senha) VALUES(?,?,?) ON CONFLICT(login) "
                    "DO UPDATE SET papel=excluded.papel, senha=excluded.senha",
                    (login, papel, cifrar(senha)))
        if not um(con, "SELECT 1 FROM usuarios WHERE papel='gestor'"):
            raise ValueError("É preciso manter ao menos um gestor.")
        return login

    @app.get("/saude")
    def saude():
        return PlainTextResponse("grafica-ok")

    @app.get("/primeiro-acesso")
    def boas_vindas(req: Request):
        if not primeiro_acesso(req):
            return RedirectResponse("/entrar", 303)
        return pagina(req, "primeiro.html", None, horario=cfg.horario)

    @app.post("/primeiro-acesso")
    def configurar(req: Request, nome: str = Form(...), chave_pix: str = Form("", alias="pix"),
                   cidade: str = Form(""),
                   horario: str = Form(...), login: str = Form(...), senha: str = Form(...),
                   repetir: str = Form(...)):
        if not primeiro_acesso(req):
            raise HTTPException(403, "O primeiro acesso já foi concluído.")

        def acao(con):
            if senha != repetir:
                raise ValueError("As senhas não coincidem.")
            if um(con, "SELECT 1 FROM usuarios"):
                raise ValueError("O primeiro acesso já foi concluído.")
            gravar_empresa(con, nome, chave_pix, horario, cidade)
            usuario_novo = gravar_usuario(con, login, "gestor", senha)
            iniciar_sessao(req, um(con, "SELECT * FROM usuarios WHERE login=?", usuario_novo))
            return "/precos"
        r = executar("/primeiro-acesso", None, acao,
                     "Tudo pronto. Agora troque os preços de exemplo pelos seus.")
        ler_empresa()
        return r

    # ---------- configurações (gestor) ----------
    @app.get("/configuracoes")
    def configuracoes(req: Request):
        u, con = usuario(req, "gestor"), leitura()
        lista = todos(con, "SELECT id, login, papel FROM usuarios ORDER BY login")
        folgas = um(con, "SELECT valor FROM empresa WHERE chave='folgas'")
        con.close()
        return pagina(req, "configuracoes.html", u, cfg=cfg, usuarios=lista,
                      folgas=folgas["valor"] if folgas else "",
                      pode_rede=hasattr(app.state, "reiniciar"),
                      endereco=getattr(app.state, "endereco", ""))

    @app.post("/configuracoes/empresa")
    def salvar_empresa(req: Request, nome: str = Form(...), horario: str = Form(...),
                       chave_pix: str = Form("", alias="pix"), cidade: str = Form(""),
                       folgas: str = Form("")):
        usuario(req, "gestor")
        r = executar("/configuracoes", None,
                     lambda con: gravar_empresa(con, nome, chave_pix, horario, cidade, folgas),
                     "Dados salvos.")
        ler_empresa()
        return r

    @app.post("/configuracoes/rede")
    def salvar_rede(req: Request, tarefas: BackgroundTasks, rede: str = Form("")):
        usuario(req, "gestor")
        if not hasattr(app.state, "reiniciar"):
            raise HTTPException(404)
        with db.transacao(cfg.banco) as con:
            con.execute("INSERT INTO empresa VALUES('rede',?) ON CONFLICT(chave) DO UPDATE SET "
                        "valor=excluded.valor", ("1" if rede else "0",))
        tarefas.add_task(app.state.reiniciar)
        return HTMLResponse('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" '
                            'content="5;url=/configuracoes"><p>Aplicando. A página volta em '
                            'alguns segundos.</p>', background=tarefas)

    @app.get("/configuracoes/copia")
    def baixar_copia(req: Request):
        """Banco e arquivos num ZIP, para guardar fora deste computador."""
        usuario(req, "gestor")
        pasta = tempfile.TemporaryDirectory()
        base = Path(pasta.name)
        origem, copia = db.conectar(cfg.banco), sqlite3.connect(base / "grafica.db")
        origem.backup(copia)
        copia.close()
        origem.close()
        with zipfile.ZipFile(base / "copia.zip", "w", zipfile.ZIP_DEFLATED) as z:
            z.write(base / "grafica.db", "grafica.db")
            for a in cfg.arquivos.glob("*") if cfg.arquivos.exists() else ():
                z.write(a, f"arquivos/{a.name}")
        return FileResponse(base / "copia.zip", filename=f"grafica-{db.hoje().isoformat()}.zip",
                            background=BackgroundTask(pasta.cleanup))

    @app.post("/configuracoes/usuario")
    def salvar_usuario(req: Request, login: str = Form(...), papel: str = Form(...),
                       senha: str = Form(...)):
        usuario(req, "gestor")
        return executar("/configuracoes", None,
                        lambda con: gravar_usuario(con, login, papel, senha) and None,
                        "Usuário salvo.")

    @app.post("/configuracoes/usuario/{uid}/remover")
    def remover_usuario(req: Request, uid: int):
        u = usuario(req, "gestor")

        def acao(con):
            if uid == u["id"]:
                raise ValueError("Você não pode remover o próprio usuário.")
            con.execute("DELETE FROM usuarios WHERE id=?", (uid,))
        return executar("/configuracoes", None, acao, "Usuário removido.")

    # ---------- painel ----------
    @app.get("/")
    def painel(req: Request):
        u, con = usuario(req), leitura()
        linhas = todos(con, "SELECT p.*, c.nome, c.telefone, (SELECT GROUP_CONCAT(qtd||' x '||"
                            "descricao, ', ') FROM itens WHERE pedido_id=p.id) itens,"
                            "(SELECT COALESCE(SUM(preco),0) FROM itens WHERE pedido_id=p.id) total "
                            "FROM pedidos p JOIN contatos c ON c.id=p.contato_id "
                            "WHERE etapa NOT IN('entregue','cancelado') "
                            "ORDER BY COALESCE(prometido,'9999'), p.id")
        hoje = db.hoje().isoformat()
        r = um(con, "SELECT (SELECT COUNT(*) FROM contatos WHERE modo='humano') humano,"
                    "(SELECT COALESCE(SUM(valor),0) FROM titulos WHERE status='aberto' "
                    "AND natureza='receber') receber,"
                    "(SELECT COUNT(*) FROM compras WHERE status='aberta') compras,"
                    "(SELECT COUNT(*) FROM mensagens WHERE status='falha') falhas")
        con.close()
        return pagina(req, "painel.html", u, pedidos=linhas, resumo=r, hoje=hoje,
                      atrasados=sum(1 for p in linhas if p["prometido"] and p["prometido"] < hoje
                                    and p["etapa"] != "pronto"))

    @app.get("/novidades")
    def novidades(req: Request):
        """Marca que muda quando há mensagem ou andamento novo; a tela se atualiza."""
        usuario(req)
        con = leitura()
        r = um(con, "SELECT (SELECT MAX(id) FROM mensagens) m, (SELECT MAX(id) FROM historico) h")
        con.close()
        return JSONResponse(f"{r['m']}.{r['h']}")

    # ---------- relatório (gestor) ----------
    def mes_pedido(texto: str) -> date:
        try:
            d = datetime.strptime(texto, "%Y-%m").date()
            if 2000 <= d.year <= 2100:
                return d
        except ValueError:
            pass
        return db.hoje().replace(day=1)

    @app.get("/relatorio")
    def ver_relatorio(req: Request, mes: str = ""):
        u, con = usuario(req, "gestor"), leitura()
        inicio = mes_pedido(mes)
        r = relatorio.gerar(con, inicio)
        con.close()
        return pagina(req, "relatorio.html", u, r=r, mes=inicio.strftime("%Y-%m"),
                      linhas=orcamento.LINHAS)

    @app.get("/relatorio.csv")
    def exportar(req: Request, mes: str = ""):
        usuario(req, "gestor")
        con, inicio, saida = leitura(), mes_pedido(mes), io.StringIO()
        w = csv.writer(saida, delimiter=";")
        w.writerow(["Pedido", "Cliente", "Telefone", "Etapa", "Itens", "Total", "Custo",
                    "Aprovado em", "Prometido", "Entregue em", "Nota fiscal"])
        for p in relatorio.pedidos_do_mes(con, inicio):
            w.writerow([relatorio.celula(x) for x in (
                p["id"], p["nome"], p["telefone"], pedidos.ETAPAS[p["etapa"]][0], p["itens"],
                f"{p['total'] / 100:.2f}".replace(".", ","),
                f"{p['custo'] / 100:.2f}".replace(".", ","), db.dia_br(p["aprovado_em"]),
                db.data_br(p["prometido"]), db.dia_br(p["entregue_em"]), p["nota_fiscal"])])
        con.close()
        return PlainTextResponse("\ufeff" + saida.getvalue(), media_type="text/csv", headers={
            "Content-Disposition": f'attachment; filename="pedidos-{inicio:%Y-%m}.csv"'})

    # ---------- pedido ----------
    @app.get("/pedidos")
    def buscar(req: Request, q: str = "", pag: int = 1):
        u, con = usuario(req), leitura()
        q, pag = q.strip()[:80], min(max(pag, 1), 10_000)
        digitos = re.sub(r"\D", "", q)
        achados = todos(con, "SELECT p.*, c.nome, c.telefone, (SELECT COALESCE(SUM(preco),0) FROM "
                             "itens WHERE pedido_id=p.id) total, (SELECT GROUP_CONCAT(qtd||' x '||"
                             "descricao, ', ') FROM itens WHERE pedido_id=p.id) itens "
                             "FROM pedidos p JOIN contatos c ON c.id=p.contato_id WHERE ?1='' "
                             "OR instr(lower(c.nome), lower(?1)) OR CAST(p.id AS TEXT)=?2 "
                             "OR (length(?2)>=4 AND instr(c.telefone, ?2)) "
                             "ORDER BY p.id DESC LIMIT 51 OFFSET ?3", q, digitos, (pag - 1) * 50)
        con.close()
        return pagina(req, "pedidos.html", u, achados=achados[:50], q=q, pag=pag,
                      mais=len(achados) > 50)

    @app.get("/pedidos/novo")
    def novo(req: Request):
        return pagina(req, "novo.html", usuario(req, "comercial"))

    @app.post("/pedidos/novo")
    def criar(req: Request, nome: str = Form(...), telefone: str = Form(...), obs: str = Form("")):
        u = usuario(req, "comercial")

        def acao(con):
            if not nome.strip():
                raise ValueError("Informe o nome.")
            cid = whatsapp.contato(con, whatsapp.telefone(telefone), nome.strip())
            return f"/pedidos/{pedidos.criar(con, cid, 'balcão', u['login'], obs.strip())}"
        return executar("/pedidos/novo", None, acao, "Pedido criado. Inclua os itens.")

    @app.get("/pedidos/{pid}")
    def ver(req: Request, pid: int):
        u, con = usuario(req), leitura()
        try:
            ped = pedidos.obter(con, pid)
        except pedidos.ErroFluxo as e:
            con.close()
            raise HTTPException(404, str(e))
        itens = todos(con, "SELECT i.*, p.linha FROM itens i LEFT JOIN produtos p "
                           "ON p.id=i.produto_id WHERE pedido_id=? ORDER BY i.id", pid)
        # Na etapa de sinal, cobra só o sinal; depois, tudo o que resta.
        cobrar = um(con, "SELECT COALESCE(SUM(valor),0) v FROM titulos WHERE pedido_id=? AND "
                         "status='aberto' AND natureza='receber' AND (tipo='sinal' OR ?<>'sinal')", pid, ped["etapa"])["v"]
        ctx = dict(
            p=ped, itens=itens, total=pedidos.total(con, pid),
            arquivos=todos(con, "SELECT * FROM arquivos WHERE pedido_id=? ORDER BY id DESC", pid),
            titulos=todos(con, "SELECT * FROM titulos WHERE pedido_id=? ORDER BY id", pid),
            historico=todos(con, "SELECT * FROM historico WHERE pedido_id=? ORDER BY id DESC", pid),
            produtos=todos(con, "SELECT * FROM produtos ORDER BY linha, nome"),
            linhas=orcamento.LINHAS,
            pix=cfg.codigo_pix(cobrar, f"PEDIDO{pid}") if cobrar else "", cobrar=cobrar,
            fiscal=pedidos.indicacao_fiscal({i["linha"] for i in itens if i["linha"]},
                                            ped["destinacao"]))
        con.close()
        if ctx["pix"]:
            ctx["qr"] = Markup(segno.make(ctx["pix"], error="m").svg_inline(scale=4, border=3))
        return pagina(req, "pedido.html", u, **ctx)

    @app.get("/pedidos/{pid}/os")
    def ordem(req: Request, pid: int):
        u, con = usuario(req), leitura()
        try:
            ped = pedidos.obter(con, pid)
        except pedidos.ErroFluxo as e:
            raise HTTPException(404, str(e))
        finally:
            itens = todos(con, "SELECT i.*, p.faces, p.linha FROM itens i LEFT JOIN produtos p ON "
                               "p.id=i.produto_id WHERE pedido_id=? ORDER BY i.id", pid)
            materiais = [(um(con, "SELECT * FROM materiais WHERE id=?", m), q)
                         for m, q in pedidos.consumo(con, pid).items()]
            con.close()
        return pagina(req, "os.html", u, p=ped, itens=itens, materiais=materiais)

    @app.post("/pedidos/{pid}/item")
    def item(req: Request, pid: int, produto_id: int = Form(...), qtd: int = Form(...),
             largura: str = Form(""), altura: str = Form("")):
        usuario(req, "comercial")
        return executar(f"/pedidos/{pid}", None, lambda con: pedidos.adicionar_item(
            con, pid, produto_id, qtd, decimal(largura) if largura else None,
            decimal(altura) if altura else None) and None, "Item incluído.")

    @app.post("/pedidos/{pid}/avulso")
    def avulso(req: Request, pid: int, descricao: str = Form(...), qtd: int = Form(...),
               valor: str = Form(...), prazo: int = Form(...)):
        usuario(req, "comercial")
        return executar(f"/pedidos/{pid}", None, lambda con: pedidos.adicionar_avulso(
            con, pid, descricao, qtd, centavos(valor), prazo), "Item incluído.")

    @app.post("/pedidos/{pid}/item/{iid}/remover")
    def remover(req: Request, pid: int, iid: int):
        usuario(req, "comercial")
        return executar(f"/pedidos/{pid}", None,
                        lambda con: pedidos.remover_item(con, pid, iid), "Item removido.")

    @app.post("/pedidos/{pid}/dados")
    def dados(req: Request, pid: int, destinacao: str = Form(""), nota_fiscal: str = Form("")):
        u = usuario(req, "comercial", "financeiro")

        def acao(con):
            pedidos.obter(con, pid)
            if destinacao not in ("", "uso_proprio", "revenda"):
                raise ValueError("Destinação inválida.")
            con.execute("UPDATE pedidos SET destinacao=?, nota_fiscal=? WHERE id=?",
                        (destinacao, nota_fiscal.strip()[:60], pid))
            pedidos.anotar(con, pid, "Dados fiscais atualizados", u["login"])
        return executar(f"/pedidos/{pid}", None, acao)

    # ação: (departamento, função)
    acoes = {
        "enviar": ("comercial", lambda con, pid, u: pedidos.enviar_orcamento(con, pid, u)),
        "reabrir": ("comercial", lambda con, pid, u: pedidos.reabrir(con, pid, u)),
        "aprovar": ("comercial", lambda con, pid, u: pedidos.aprovar_orcamento(con, pid, u, cfg)),
        "aprovar-arte": ("arte", lambda con, pid, u, versao: pedidos.aprovar_arte(
            con, pid, versao, u) and None),
        "impresso": ("producao", lambda con, pid, u: pedidos.concluir_impressao(con, pid, u)),
        "acabado": ("producao", lambda con, pid, u: pedidos.concluir_acabamento(
            con, pid, u, cfg)),
        "entregar": ("expedicao", lambda con, pid, u: pedidos.entregar(con, pid, u)),
        "entregar-com-saldo": ("gestor",
                               lambda con, pid, u: pedidos.entregar(con, pid, u, com_saldo=True)),
    }

    @app.post("/pedidos/{pid}/acao/{nome}")
    def acionar(req: Request, pid: int, nome: str, tarefas: BackgroundTasks, versao: int = Form(0)):
        if nome not in acoes:
            raise HTTPException(404)
        papel, funcao = acoes[nome]
        u = usuario(req, papel)
        extra = (versao,) if nome == "aprovar-arte" else ()
        return executar(f"/pedidos/{pid}", tarefas,
                        lambda con: funcao(con, pid, u["login"], *extra))

    @app.post("/pedidos/{pid}/cancelar")
    def cancelar(req: Request, pid: int, tarefas: BackgroundTasks, motivo: str = Form(...)):
        u = usuario(req, "comercial")
        return executar(f"/pedidos/{pid}", tarefas, lambda con: pedidos.cancelar(
            con, pid, u["login"], motivo.strip()[:300]), "Pedido cancelado.")

    @app.post("/pedidos/{pid}/prova")
    def prova(req: Request, pid: int, arquivo: UploadFile, tarefas: BackgroundTasks):
        u = usuario(req, "arte")

        def acao(con):
            ped = pedidos.obter(con, pid, "arte", "prova")
            nome = Path(arquivo.filename or "").name[:120]
            if not nome.lower().endswith((".pdf", ".jpg", ".jpeg", ".png")):
                raise ValueError("Envie a prova em PDF, JPG ou PNG.")
            caminho = whatsapp.guardar(cfg, nome, arquivo.file.read(whatsapp.TAMANHO_MAX + 1))
            mime = mimetypes.guess_type(nome)[0] or "application/octet-stream"
            aid = con.execute("INSERT INTO arquivos(pedido_id,contato_id,tipo,nome,mime,caminho,"
                              "criado_em) VALUES(?,?,'prova',?,?,?,?)",
                              (pid, ped["contato_id"], nome, mime, caminho, db.agora())).lastrowid
            pedidos.enviar_prova(con, pid, aid, u["login"])
        return executar(f"/pedidos/{pid}", tarefas, acao, "Prova enviada ao cliente.")

    @app.get("/arquivos/{aid}")
    def arquivo(req: Request, aid: int):
        usuario(req)
        con = leitura()
        a = um(con, "SELECT * FROM arquivos WHERE id=?", aid)
        con.close()
        if not a or not a["caminho"] or not (cfg.arquivos / a["caminho"]).is_file():
            raise HTTPException(404, "Arquivo indisponível.")
        return FileResponse(cfg.arquivos / a["caminho"], filename=a["nome"],
                            media_type="application/octet-stream")

    # ---------- atendimento ----------
    @app.get("/atendimento")
    def atendimento(req: Request, c: int | None = None):
        u, con = usuario(req), leitura()
        contatos = todos(con, "SELECT c.*, (SELECT texto FROM mensagens WHERE contato_id=c.id "
                              "ORDER BY id DESC LIMIT 1) ultima FROM contatos c "
                              "ORDER BY modo='humano' DESC, ultima_entrada DESC LIMIT 100")
        atual = um(con, "SELECT * FROM contatos WHERE id=?", c) if c else None
        msgs = todos(con, "SELECT m.*, a.nome arq, a.erro arq_erro FROM mensagens m "
                          "LEFT JOIN arquivos a ON a.id=m.arquivo_id WHERE m.contato_id=? "
                          "ORDER BY m.id DESC LIMIT 80", c)[::-1] if atual else []
        peds = todos(con, "SELECT id, etapa FROM pedidos WHERE contato_id=? ORDER BY id DESC "
                          "LIMIT 8", c) if atual else []
        mes = db.datetime.now(db.FUSO).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        usadas = um(con, "SELECT COUNT(*) n FROM mensagens WHERE tipo='livre' AND criado_em>=?",
                    mes.astimezone(db.timezone.utc).isoformat(timespec="seconds"))["n"]
        franquia = int(db.parametros(con)["franquia_mensagens"])
        con.close()
        return pagina(req, "atendimento.html", u, contatos=contatos, atual=atual, msgs=msgs,
                      peds=peds, usadas=usadas, franquia=franquia,
                      aberta=bool(atual) and whatsapp.janela_aberta(atual["ultima_entrada"]))

    @app.post("/atendimento/{cid}/responder")
    def responder(req: Request, cid: int, tarefas: BackgroundTasks, texto: str = Form(...)):
        u = usuario(req, "comercial", "arte", "financeiro")

        def acao(con):
            if not texto.strip() or len(texto) > 4000:
                raise ValueError("Escreva uma mensagem de até 4.000 caracteres.")
            con.execute("UPDATE contatos SET modo='humano' WHERE id=?", (cid,))
            whatsapp.enfileirar(con, cid, texto.strip(), autor=u["login"])
            return None
        r = executar("/atendimento", tarefas, acao)
        r.headers["location"] += f"&c={cid}"
        return r

    @app.post("/atendimento/{cid}/robo")
    def devolver(req: Request, cid: int):
        usuario(req, "comercial", "arte", "financeiro")
        r = executar("/atendimento", None, lambda con: con.execute(
            "UPDATE contatos SET modo='robo', estado='', tentativas=0, opcoes='[]' WHERE id=?",
            (cid,)) and None, "Conversa devolvida ao robô.")
        r.headers["location"] += f"&c={cid}"
        return r

    @app.post("/atendimento/mensagem/{mid}/reenviar")
    def reenviar(req: Request, mid: int, tarefas: BackgroundTasks):
        usuario(req, "comercial", "arte", "financeiro")
        return executar("/atendimento", tarefas, lambda con: con.execute(
            "UPDATE mensagens SET status='fila', erro=NULL WHERE id=? AND status='falha' "
            "AND direcao='saida'", (mid,)) and None, "Mensagem recolocada na fila.")

    # ---------- estoque, compras e financeiro ----------
    @app.get("/estoque")
    def estoque(req: Request):
        u, con = usuario(req), leitura()
        ctx = dict(materiais=todos(con, "SELECT * FROM materiais ORDER BY nome"),
                   compras=todos(con, "SELECT c.*, m.nome, m.unidade FROM compras c JOIN materiais"
                                      " m ON m.id=c.material_id WHERE status IN('aberta','pedida') "
                                      "ORDER BY c.id"))
        con.close()
        return pagina(req, "estoque.html", u, **ctx)

    @app.post("/estoque/{mid}/ajuste")
    def ajuste(req: Request, mid: int, tarefas: BackgroundTasks, qtd: str = Form(...), motivo: str = Form(...)):
        u = usuario(req, "compras")

        def acao(con):
            if not motivo.strip():
                raise ValueError("Informe o motivo.")
            pedidos.ajustar_estoque(con, mid, decimal(qtd), motivo.strip()[:200], u["login"])
        return executar("/estoque", tarefas, acao, "Estoque ajustado.")

    @app.post("/compras/{cid}/pedir")
    def pedir(req: Request, cid: int, fornecedor: str = Form(...), qtd: str = Form(...),
              valor: str = Form(...)):
        u = usuario(req, "compras")
        return executar("/estoque", None, lambda con: pedidos.comprar(
            con, cid, fornecedor, decimal(qtd), centavos(valor), u["login"]), "Compra registrada.")

    @app.post("/compras/{cid}/receber")
    def receber(req: Request, cid: int, tarefas: BackgroundTasks, qtd: str = Form(...)):
        u = usuario(req, "compras")
        return executar("/estoque", tarefas, lambda con: pedidos.receber_compra(
            con, cid, u["login"], decimal(qtd)), "Material recebido.")

    @app.post("/compras/{cid}/desistir")
    def desistir(req: Request, cid: int):
        u = usuario(req, "compras")
        return executar("/estoque", None,
                        lambda con: pedidos.desistir_compra(con, cid, u["login"]), "Compra cancelada.")

    @app.get("/financeiro")
    def financeiro(req: Request):
        u, con = usuario(req, "financeiro"), leitura()
        abertos = todos(con, "SELECT t.*, c.nome, k.fornecedor FROM titulos t LEFT JOIN pedidos p "
                             "ON p.id=t.pedido_id LEFT JOIN contatos c ON c.id=p.contato_id "
                             "LEFT JOIN compras k ON k.id=t.compra_id WHERE t.status='aberto' "
                             "ORDER BY t.vencimento, t.id")
        pagos = todos(con, "SELECT * FROM titulos WHERE status='pago' ORDER BY pago_em DESC LIMIT 20")
        con.close()
        return pagina(req, "financeiro.html", u, abertos=abertos, pagos=pagos)

    @app.post("/financeiro/{tid}/baixar")
    def baixar(req: Request, tid: int, forma: str = Form(...)):
        u = usuario(req, "financeiro")
        return executar("/financeiro", None, lambda con: pedidos.baixar_titulo(
            con, tid, forma[:30], u["login"]), "Título baixado.")

    @app.post("/financeiro/{tid}/dispensar")
    def dispensar(req: Request, tid: int, motivo: str = Form(...)):
        u = usuario(req, "gestor")
        return executar("/financeiro", None, lambda con: pedidos.dispensar_devolucao(
            con, tid, motivo[:200], u["login"]), "Devolução dispensada.")

    # ---------- preços (gestor) ----------
    @app.get("/precos")
    def precos(req: Request, produto: int = 0, qtd: int = 0, largura: str = "",
               altura: str = "", atual: str = ""):
        u, con = usuario(req, "gestor"), leitura()
        teste, falha = None, ""
        prod = um(con, "SELECT * FROM produtos WHERE id=?", produto)
        if prod:
            try:
                teste = orcamento.calcular(con, prod, qtd, decimal(largura) if largura else None,
                                           decimal(altura) if altura else None)
                cobrado = centavos(atual) if atual.strip() else 0
                teste = {"c": teste, "cobrado": cobrado,
                         "dif": round(100 * (teste.preco - cobrado) / cobrado) if cobrado else 0,
                         "sobra": round(100 * (cobrado - teste.custo) / cobrado) if cobrado else 0}
            except (orcamento.ErroOrcamento, ValueError, OverflowError) as e:
                teste = None
                falha = str(e) if isinstance(e, orcamento.ErroOrcamento) else "Número inválido."
        ctx = dict(parametros=todos(con, "SELECT * FROM parametros"),
                   materiais=todos(con, "SELECT * FROM materiais ORDER BY nome"),
                   produtos=todos(con, "SELECT p.*, m.nome material FROM produtos p JOIN materiais "
                                       "m ON m.id=p.material_id ORDER BY linha, p.nome"),
                   linhas=orcamento.LINHAS, teste=teste, falha=falha,
                   f=dict(produto=produto, qtd=qtd or "", largura=largura, altura=altura,
                          atual=atual))
        con.close()
        return pagina(req, "precos.html", u, **ctx)

    @app.post("/precos/parametros")
    async def salvar_parametros(req: Request):
        usuario(req, "gestor")
        form = await req.form()

        def acao(con):
            for chave in db.parametros(con):
                if chave in form:
                    v = decimal(str(form[chave]))
                    if v < 0:
                        raise ValueError("Os parâmetros não podem ser negativos.")
                    con.execute("UPDATE parametros SET valor=? WHERE chave=?", (v, chave))
            p = db.parametros(con)
            if max(p["validade_dias"], p["compra_prazo_dias"]) > 365:
                raise ValueError("Os prazos em dias vão até 365.")
            if p["margem_pct"] + p["imposto_pct"] >= 100 or p["sinal_pct"] > 100:
                raise ValueError("Margem mais imposto deve ficar abaixo de 100% e o sinal, até 100%.")
        return executar("/precos", None, acao, "Parâmetros salvos.")

    @app.post("/precos/material")
    def salvar_material(req: Request, nome: str = Form(...), unidade: str = Form(...),
                        custo: str = Form(...), minimo: str = Form(...), id: int = Form(0)):
        usuario(req, "gestor")

        def acao(con):
            v = (nome.strip(), unidade.strip(), centavos(custo), decimal(minimo))
            if not v[0] or not v[1] or v[3] < 0:
                raise ValueError("Preencha nome, unidade e estoque mínimo.")
            outro = um(con, "SELECT 1 FROM materiais WHERE nome=? AND id<>?", v[0], id)
            if outro:
                raise ValueError("Já existe um material com esse nome.")
            if id:
                con.execute("UPDATE materiais SET nome=?,unidade=?,custo=?,minimo=? WHERE id=?",
                            (*v, id))
            else:
                con.execute("INSERT INTO materiais(nome,unidade,custo,minimo) VALUES(?,?,?,?)", v)
        return executar("/precos", None, acao, "Material salvo.")

    @app.post("/precos/produto")
    def salvar_produto(req: Request, nome: str = Form(...), linha: str = Form(...),
                       material_id: int = Form(...), largura: str = Form(""),
                       altura: str = Form(""), faces: int = Form(1), minimo: int = Form(1),
                       acabamento: str = Form("0"), prazo: int = Form(3), id: int = Form(0),
                       no_robo: str = Form("")):
        usuario(req, "gestor")

        def acao(con):
            larg, alt = (decimal(x) if x.strip() else None for x in (largura, altura))
            if not nome.strip() or linha not in orcamento.LINHAS or faces not in (1, 2) \
                    or minimo < 1 or not 0 <= prazo <= 120:
                raise ValueError("Revise os campos do produto.")
            if linha in orcamento.FOLHAS and (not larg or not alt or min(larg, alt) <= 0 or
                                              not orcamento.aproveitamento(linha, larg, alt)):
                raise ValueError("Informe largura e altura, em mm, que caibam na folha.")
            if um(con, "SELECT 1 FROM produtos WHERE nome=? AND id<>?", nome.strip(), id):
                raise ValueError("Já existe um produto com esse nome.")
            if not um(con, "SELECT 1 FROM materiais WHERE id=?", material_id):
                raise ValueError("Material não encontrado.")
            v = (nome.strip(), linha, material_id, larg, alt, faces, minimo, centavos(acabamento),
                 prazo, int(bool(no_robo)))
            if id:
                con.execute("UPDATE produtos SET nome=?,linha=?,material_id=?,largura_mm=?,"
                            "altura_mm=?,faces=?,minimo=?,acabamento=?,prazo=?,no_robo=? "
                            "WHERE id=?", (*v, id))
            else:
                con.execute("INSERT INTO produtos(nome,linha,material_id,largura_mm,altura_mm,"
                            "faces,minimo,acabamento,prazo,no_robo) VALUES(?,?,?,?,?,?,?,?,?,?)", v)
        return executar("/precos", None, acao, "Produto salvo.")

    # ---------- simulador ----------
    if cfg.modo == "simulado":
        @app.get("/simulador")
        def simulador(req: Request, fone: str = "5511999990001"):
            u, con = usuario(req, "gestor"), leitura()
            c = um(con, "SELECT * FROM contatos WHERE telefone=?", fone)
            # Mostra só o que chegaria de fato ao aparelho.
            msgs = todos(con, "SELECT m.*, a.nome arq FROM mensagens m LEFT JOIN arquivos a "
                              "ON a.id=m.arquivo_id WHERE m.contato_id=? AND m.status NOT IN"
                              "('fila','falha','enviando','aguardando_janela') ORDER BY m.id",
                         c["id"])[-60:] if c else []
            con.close()
            return pagina(req, "simulador.html", u, fone=fone, msgs=msgs, c=c)

        @app.post("/simulador")
        def simular(req: Request, fone: str = Form(...), texto: str = Form(""),
                    escolha: str = Form(""), anexo: str = Form("")):
            usuario(req, "gestor")  # responde em nome do cliente, inclusive aprovando
            fone = "".join(ch for ch in fone if ch.isdigit())[:15]
            if not (texto.strip() or anexo) or len(fone) < 12:
                return RedirectResponse(f"/simulador?fone={fone}", 303)
            with db.transacao(cfg.banco) as con:
                bot.processar(con, cfg, fone, "Cliente simulado", texto[:1000],
                              escolha=escolha or None,
                              arquivo={"nome": "arte-cliente.pdf", "mime": "application/pdf"}
                              if anexo else None)
            whatsapp.despachar(cfg)
            return RedirectResponse(f"/simulador?fone={fone}#fim", 303)

    # ---------- webhook da Meta ----------
    if cfg.modo == "cloud":
        @app.get("/webhook")
        def verificar(req: Request):
            q = req.query_params
            if q.get("hub.mode") == "subscribe" and hmac.compare_digest(
                    q.get("hub.verify_token", "").encode(), cfg.verify_token.encode()):
                return PlainTextResponse(q.get("hub.challenge", ""))
            raise HTTPException(403)

        @app.post("/webhook")
        async def webhook(req: Request, tarefas: BackgroundTasks):
            corpo = await req.body()
            if not whatsapp.assinatura_valida(cfg.app_secret, corpo,
                                              req.headers.get("x-hub-signature-256", "")):
                raise HTTPException(403)
            # Grava antes de responder: se algo falhar aqui, a Meta reenvia.
            await _gravar(json.loads(corpo))
            tarefas.add_task(whatsapp.despachar, cfg)
            return PlainTextResponse("ok", background=tarefas)

        async def _gravar(dados):
            def f():
                with db.transacao(cfg.banco) as con:
                    bot.processar_webhook(con, cfg, dados)
            await run_in_threadpool(f)

    return app
