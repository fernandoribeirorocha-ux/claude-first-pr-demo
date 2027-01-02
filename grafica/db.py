"""Banco SQLite. Dinheiro em centavos inteiros; datas e horas em UTC (ISO 8601)."""
import json
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

FUSO = ZoneInfo("America/Sao_Paulo")

ESQUEMA = """
CREATE TABLE IF NOT EXISTS usuarios(
  id INTEGER PRIMARY KEY, login TEXT UNIQUE NOT NULL, papel TEXT NOT NULL, senha TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contatos(
  id INTEGER PRIMARY KEY, telefone TEXT UNIQUE NOT NULL, nome TEXT NOT NULL DEFAULT '',
  documento TEXT NOT NULL DEFAULT '', modo TEXT NOT NULL DEFAULT 'robo',
  estado TEXT NOT NULL DEFAULT '', opcoes TEXT NOT NULL DEFAULT '[]',
  tentativas INTEGER NOT NULL DEFAULT 0, ultima_entrada TEXT, criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mensagens(
  id INTEGER PRIMARY KEY, contato_id INTEGER NOT NULL REFERENCES contatos(id),
  direcao TEXT NOT NULL, texto TEXT NOT NULL, opcoes TEXT NOT NULL DEFAULT '[]',
  arquivo_id INTEGER REFERENCES arquivos(id), modelo TEXT, modelo_params TEXT,
  pedido_id INTEGER REFERENCES pedidos(id), status TEXT NOT NULL, tipo TEXT,
  erro TEXT, wamid TEXT UNIQUE, autor TEXT NOT NULL DEFAULT '', criado_em TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_msg_contato ON mensagens(contato_id, id);
CREATE INDEX IF NOT EXISTS ix_msg_status ON mensagens(status);
CREATE TABLE IF NOT EXISTS materiais(
  id INTEGER PRIMARY KEY, nome TEXT UNIQUE NOT NULL, unidade TEXT NOT NULL,
  custo INTEGER NOT NULL, saldo REAL NOT NULL DEFAULT 0, reservado REAL NOT NULL DEFAULT 0,
  minimo REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS produtos(
  id INTEGER PRIMARY KEY, nome TEXT UNIQUE NOT NULL, linha TEXT NOT NULL,
  material_id INTEGER NOT NULL REFERENCES materiais(id), largura_mm REAL, altura_mm REAL,
  faces INTEGER NOT NULL DEFAULT 1, minimo INTEGER NOT NULL DEFAULT 1,
  acabamento INTEGER NOT NULL DEFAULT 0, prazo INTEGER NOT NULL DEFAULT 3,
  no_robo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS parametros(
  chave TEXT PRIMARY KEY, valor REAL NOT NULL, descricao TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pedidos(
  id INTEGER PRIMARY KEY, contato_id INTEGER NOT NULL REFERENCES contatos(id),
  etapa TEXT NOT NULL DEFAULT 'novo', origem TEXT NOT NULL, obs TEXT NOT NULL DEFAULT '',
  destinacao TEXT NOT NULL DEFAULT '', nota_fiscal TEXT NOT NULL DEFAULT '',
  valido_ate TEXT, prometido TEXT, versao_arte INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS itens(
  id INTEGER PRIMARY KEY, pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
  produto_id INTEGER REFERENCES produtos(id), descricao TEXT NOT NULL, qtd INTEGER NOT NULL,
  preco INTEGER NOT NULL, custo INTEGER NOT NULL, prazo INTEGER NOT NULL DEFAULT 3,
  consumo TEXT NOT NULL DEFAULT '{}', memoria TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS arquivos(
  id INTEGER PRIMARY KEY, pedido_id INTEGER REFERENCES pedidos(id),
  contato_id INTEGER NOT NULL REFERENCES contatos(id), tipo TEXT NOT NULL, versao INTEGER,
  nome TEXT NOT NULL, mime TEXT NOT NULL, caminho TEXT, media_id TEXT, erro TEXT,
  criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS compras(
  id INTEGER PRIMARY KEY, material_id INTEGER NOT NULL REFERENCES materiais(id),
  qtd REAL NOT NULL, status TEXT NOT NULL DEFAULT 'aberta', fornecedor TEXT NOT NULL DEFAULT '',
  valor INTEGER, criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS titulos(
  id INTEGER PRIMARY KEY, natureza TEXT NOT NULL, tipo TEXT NOT NULL,
  pedido_id INTEGER REFERENCES pedidos(id), compra_id INTEGER REFERENCES compras(id),
  valor INTEGER NOT NULL, vencimento TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'aberto',
  pago_em TEXT, forma TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS historico(
  id INTEGER PRIMARY KEY, pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
  texto TEXT NOT NULL, autor TEXT NOT NULL, criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS movimentos(
  id INTEGER PRIMARY KEY, material_id INTEGER NOT NULL REFERENCES materiais(id),
  qtd REAL NOT NULL, motivo TEXT NOT NULL, autor TEXT NOT NULL, criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS empresa(chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS avisos(chave TEXT PRIMARY KEY, criado_em TEXT NOT NULL);
"""

# VALORES FICTÍCIOS, só para o sistema funcionar no primeiro uso. Calibre em "Preços".
PARAMETROS = [
    ("margem_pct", 35, "Margem desejada sobre o preço de venda (%)"),
    ("imposto_pct", 8, "Impostos sobre o preço de venda (%) - confirme com o contador"),
    ("perda_pct", 5, "Perda de material em digital, comunicação visual e brindes (%)"),
    ("digital_clique", 60, "Digital: custo do clique por face de folha SRA3 (centavos)"),
    ("digital_acerto", 1000, "Digital: preparação por item (centavos)"),
    ("offset_chapa", 4500, "Offset: custo de cada chapa (centavos)"),
    ("offset_cores", 4, "Offset: cores por face"),
    ("offset_acerto_folhas", 150, "Offset: folhas de acerto por face"),
    ("offset_milheiro", 9000, "Offset: impressão por mil folhas, por face (centavos)"),
    ("offset_perda_pct", 3, "Offset: perda na tiragem (%)"),
    ("visual_m2", 1800, "Comunicação visual: impressão por m² (centavos)"),
    ("visual_area_min", 0.5, "Comunicação visual: área mínima cobrada por peça (m²)"),
    ("visual_max_cm", 300, "Comunicação visual: maior medida aceita pelo robô (cm)"),
    ("brinde_gravacao", 350, "Brindes: gravação por peça (centavos)"),
    ("brinde_acerto", 2500, "Brindes: preparação por item (centavos)"),
    ("sinal_pct", 50, "Sinal exigido na aprovação (%); 0 dispensa o sinal"),
    ("validade_dias", 7, "Validade do orçamento (dias)"),
    ("limite_robo", 300000, "Acima deste valor o robô chama um atendente (centavos)"),
    ("compra_prazo_dias", 28, "Vencimento padrão das compras (dias)"),
    ("franquia_mensagens", 1000, "Mensagens livres gratuitas por mês - confirme com a Meta"),
]
MATERIAIS = [
    ("Couché 300g SRA3", "folha", 95, 1500, 300), ("Couché 150g SRA3", "folha", 48, 2000, 400),
    ("Offset 75g SRA3", "folha", 18, 5000, 1000), ("Couché 90g 48x66", "folha", 42, 6000, 1000),
    ("Lona 440g", "m²", 1400, 100, 20), ("Vinil adesivo", "m²", 1100, 80, 20),
    ("Caneca branca", "peça", 1200, 72, 24), ("Camiseta branca", "peça", 2200, 50, 20),
]
# nome, linha, material, largura mm, altura mm, faces, mínimo, acabamento (centavos), prazo
# Acabamento: por mil peças em digital/offset, por m² em visual, por peça em brindes.
PRODUTOS = [
    ("Cartão de visita 9x5", "digital", "Couché 300g SRA3", 90, 50, 2, 100, 1500, 3),
    ("Panfleto A5 digital", "digital", "Couché 150g SRA3", 148, 210, 1, 50, 800, 2),
    ("Panfleto A5 offset", "offset", "Couché 90g 48x66", 148, 210, 2, 2000, 600, 6),
    ("Banner em lona", "visual", "Lona 440g", None, None, 1, 1, 900, 3),
    ("Adesivo em vinil", "visual", "Vinil adesivo", None, None, 1, 1, 500, 3),
    ("Caneca personalizada", "brinde", "Caneca branca", None, None, 1, 1, 100, 4),
    ("Camiseta personalizada", "brinde", "Camiseta branca", None, None, 1, 1, 150, 5),
]


def agora() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def hoje() -> date:
    return datetime.now(FUSO).date()


def feriado_nacional(d: date) -> bool:
    if (d.day, d.month) in {(1, 1), (21, 4), (1, 5), (7, 9), (12, 10), (2, 11), (15, 11),
                            (20, 11), (25, 12)}:
        return True
    # Sexta-feira Santa: dois dias antes da Páscoa (algoritmo gregoriano anônimo).
    a, (b, c) = d.year % 19, divmod(d.year, 100)
    h = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    m = (32 + 2 * (b % 4) + 2 * (c // 4) - h - c % 4) % 7
    n = h + m - 7 * ((a + 11 * h + 22 * m) // 451) + 114
    return d == date(d.year, n // 31, n % 31 + 1) - timedelta(days=2)


def ler_folgas(texto: str) -> set[date]:
    """Datas dd/mm/aaaa separadas por espaço, vírgula ou linha."""
    try:
        return {datetime.strptime(t, "%d/%m/%Y").date()
                for t in texto.replace(",", " ").replace(";", " ").split()}
    except ValueError:
        raise ValueError("Escreva os feriados locais como dd/mm/aaaa.") from None


def folgas(con) -> set[date]:
    r = um(con, "SELECT valor FROM empresa WHERE chave='folgas'")
    return ler_folgas(r["valor"]) if r else set()


def eh_util(d: date, extras: set[date] = frozenset()) -> bool:
    return d.weekday() < 5 and not feriado_nacional(d) and d not in extras


def somar_uteis(inicio: date, dias: int, extras: set[date] = frozenset()) -> date:
    while dias > 0:
        inicio += timedelta(days=1)
        if eh_util(inicio, extras):
            dias -= 1
    return inicio


def reais(centavos: int) -> str:
    texto = f"{abs(centavos) / 100:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")
    return ("-" if centavos < 0 else "") + "R$ " + texto


def data_br(iso: str | None) -> str:
    return date.fromisoformat(iso[:10]).strftime("%d/%m/%Y") if iso else ""


def hora_br(iso: str | None) -> str:
    return datetime.fromisoformat(iso).astimezone(FUSO).strftime("%d/%m %H:%M") if iso else ""


def dia_br(iso: str | None) -> str:
    """Instante UTC como data local."""
    return datetime.fromisoformat(iso).astimezone(FUSO).strftime("%d/%m/%Y") if iso else ""


def conectar(caminho: Path) -> sqlite3.Connection:
    con = sqlite3.connect(caminho, timeout=15, isolation_level=None, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    return con


@contextmanager
def transacao(caminho: Path):
    """Transação de escrita: confirma tudo ou nada."""
    con = conectar(caminho)
    try:
        con.execute("BEGIN IMMEDIATE")
        yield con
        con.execute("COMMIT")
    except BaseException:
        if con.in_transaction:
            con.execute("ROLLBACK")
        raise
    finally:
        con.close()


def _migrar(con) -> None:
    """Atualiza bancos de versões anteriores."""
    colunas = {r["name"] for r in con.execute("PRAGMA table_info(pedidos)")}
    for coluna, textos in (("aprovado_em", "'Aguardando sinal','Preparar arte'"),
                           ("entregue_em", "'Entregue'")):
        if coluna not in colunas:
            con.execute(f"ALTER TABLE pedidos ADD COLUMN {coluna} TEXT")
            con.execute(f"UPDATE pedidos SET {coluna}=(SELECT MIN(criado_em) FROM historico h "
                        f"WHERE h.pedido_id=pedidos.id AND (h.texto IN({textos}) "
                        f"OR (h.texto LIKE 'Entregue:%' AND '{coluna}'='entregue_em')))")
    if "sinal_pct" not in colunas:
        con.execute("ALTER TABLE pedidos ADD COLUMN sinal_pct REAL")


def iniciar(caminho: Path) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    con = conectar(caminho)
    con.execute("PRAGMA journal_mode=WAL")
    con.executescript(ESQUEMA)
    con.close()
    with transacao(caminho) as con:
        _migrar(con)
    with transacao(caminho) as con:
        con.executemany("INSERT OR IGNORE INTO parametros VALUES(?,?,?)", PARAMETROS)
        if con.execute("SELECT 1 FROM materiais").fetchone():
            return
        con.executemany(
            "INSERT INTO materiais(nome,unidade,custo,saldo,minimo) VALUES(?,?,?,?,?)", MATERIAIS)
        for nome, linha, mat, *resto in PRODUTOS:
            con.execute(
                "INSERT INTO produtos(nome,linha,material_id,largura_mm,altura_mm,faces,minimo,"
                "acabamento,prazo) VALUES(?,?,(SELECT id FROM materiais WHERE nome=?),?,?,?,?,?,?)",
                (nome, linha, mat, *resto))


def um(con, sql, *args):
    return con.execute(sql, args).fetchone()


def todos(con, sql, *args):
    return con.execute(sql, args).fetchall()


def parametros(con) -> dict[str, float]:
    return {r["chave"]: r["valor"] for r in con.execute("SELECT chave, valor FROM parametros")}


def js(valor) -> str:
    return json.dumps(valor, ensure_ascii=False)
