"""Gera os dois arquivos do caso de exemplo. Empresa, fornecedores e valores são fictícios.
Uso: python3 tests/fixtures/gerar_exemplo.py   (requer python-docx e openpyxl)

O texto do relatório é calculado a partir dos mesmos números da planilha, para os dois não divergirem."""
from datetime import date
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

HERE = Path(__file__).resolve().parents[2] / "app" / "exemplo"

# mês: previsto e realizado em R$ mil, pedidos, pedidos no prazo, prazo médio em dias
MONTHS = [
    (1, 1450, 1468, 98, 79, 48), (2, 1420, 1455, 95, 78, 48), (3, 1500, 1512, 104, 86, 47),
    (4, 1480, 1461, 101, 85, 46), (5, 1520, 1474, 103, 88, 46), (6, 1550, 1489, 106, 91, 45),
    (7, 1560, 1483, 108, 94, 44), (8, 1540, 1452, 104, 91, 44), (9, 1580, 1497, 109, 97, 43),
    (10, 1600, 1498, 110, 98, 43), (11, 1620, 1509, 112, 101, 42), (12, 1480, 1398, 90, 83, 42),
]
# fornecedor, categoria, gasto em R$ mil, pedidos, pedidos no prazo, prazo médio, economia negociada em R$ mil
SUPPLIERS = [
    ("Aços Horizonte", "Matéria-prima", 4380, 210, 190, 44, 142),
    ("Ligas do Planalto", "Matéria-prima", 3150, 168, 150, 46, 96),
    ("Rolamentos Vértice", "Componentes", 2240, 175, 155, 41, 88),
    ("Ferramentas Pontal", "Manutenção", 1966, 90, 80, 49, 64),
    ("Transportes Rota Clara", "Frete", 1930, 132, 94, 66, 41),
    ("Embalagens Ipê-Roxo", "Embalagens", 1480, 150, 137, 32, 52),
    ("Químicos Lago Norte", "Insumos químicos", 1390, 95, 68, 61, 30),
    ("Parafusos Aurora", "Componentes", 1160, 220, 197, 35, 35),
]

planned = sum(m[1] for m in MONTHS)
actual = sum(m[2] for m in MONTHS)
orders = sum(m[3] for m in MONTHS)
on_time = sum(m[4] for m in MONTHS)
saved = sum(s[6] for s in SUPPLIERS)
assert actual == sum(s[2] for s in SUPPLIERS)
assert orders == sum(s[3] for s in SUPPLIERS)
assert on_time == sum(s[4] for s in SUPPLIERS)


def br(value, decimals=0):
    return f"{value:,.{decimals}f}".replace(",", "_").replace(".", ",").replace("_", ".")


def pct(part, whole):
    return br(100 * part / whole, 1) + "%"


def build_xlsx():
    wb = Workbook()
    sheets = [
        ("Mensal", "Desempenho mensal de compras, 2025",
         ["Mês", "Previsto (R$ mil)", "Realizado (R$ mil)", "Pedidos", "Pedidos no prazo", "Entregas no prazo (%)", "Prazo médio (dias)"],
         [[date(2025, m, 1), p, a, o, t, t / o, d] for m, p, a, o, t, d in MONTHS],
         [None, "#,##0", "#,##0", "#,##0", "#,##0", "0.0%", "0"], 14),
        ("Fornecedores", "Desempenho por fornecedor, 2025",
         ["Fornecedor", "Categoria", "Gasto (R$ mil)", "Pedidos", "Pedidos no prazo", "Entregas no prazo (%)", "Prazo médio (dias)", "Economia negociada (R$ mil)"],
         [[n, c, g, o, t, t / o, d, e] for n, c, g, o, t, d, e in SUPPLIERS],
         [None, None, "#,##0", "#,##0", "#,##0", "0.0%", "0", "#,##0"], 26),
    ]
    for i, (name, title, header, rows, formats, first_width) in enumerate(sheets):
        ws = wb.active if i == 0 else wb.create_sheet()
        ws.title = name
        ws["A1"] = title
        ws["A1"].font = Font(bold=True, size=14)
        for c, text in enumerate(header, 1):
            cell = ws.cell(3, c, text)
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="1F3A5F")
            cell.alignment = Alignment(wrap_text=True, vertical="center")
        for r, row in enumerate(rows, 4):
            for c, value in enumerate(row, 1):
                cell = ws.cell(r, c, value)
                if isinstance(value, date):
                    cell.number_format = "mmm/yy"
                elif formats[c - 1]:
                    cell.number_format = formats[c - 1]
        ws.cell(4 + len(rows) + 1, 1, "Fonte: dados fictícios, criados para demonstração.")
        for c in range(1, len(header) + 1):
            ws.column_dimensions[chr(64 + c)].width = first_width if c == 1 else 18
        ws.freeze_panes = "B4"
    wb.save(HERE / "indicadores-compras.xlsx")


def build_docx():
    doc = Document()
    doc.styles["Normal"].font.name = "Calibri"
    doc.styles["Normal"].font.size = Pt(11)
    lang = OxmlElement("w:lang")
    lang.set(qn("w:val"), "pt-BR")
    doc.styles["Normal"].element.get_or_add_rPr().append(lang)

    late = orders - on_time
    slow = [s for s in SUPPLIERS if s[0] in ("Transportes Rota Clara", "Químicos Lago Norte")]
    slow_late = sum(s[3] - s[4] for s in slow)
    slow_orders = sum(s[3] for s in slow)
    top2 = SUPPLIERS[0][2] + SUPPLIERS[1][2]
    jan, dec = MONTHS[0], MONTHS[-1]
    first_q = MONTHS[:3]

    doc.add_heading("Desempenho de compras em 2025", 0)
    doc.add_paragraph("Metalúrgica Exemplar S.A. (empresa fictícia). Relatório da área de Compras para a diretoria, 15/01/2026. "
                      "Todos os nomes e valores deste documento foram inventados para demonstração.")

    doc.add_heading("Resumo", 1)
    doc.add_paragraph(
        f"A área fechou 2025 com gasto de R$ {br(actual)} mil, {pct(planned - actual, planned)} abaixo dos R$ {br(planned)} mil previstos. "
        f"O prazo médio de entrega caiu de {jan[5]} dias em janeiro para {dec[5]} dias em dezembro, e a parcela de pedidos entregues no prazo "
        f"subiu de {pct(jan[4], jan[3])} para {pct(dec[4], dec[3])}.")
    doc.add_paragraph(
        f"O atraso que resta está concentrado: dois fornecedores respondem por {pct(slow_late, late)} dos pedidos atrasados, embora recebam "
        f"só {pct(slow_orders, orders)} dos pedidos. Pedimos à diretoria a aprovação de um plano para esses dois contratos.")

    doc.add_heading("Gasto realizado e previsto", 1)
    doc.add_paragraph(
        f"No primeiro trimestre o gasto passou do previsto em R$ {br(sum(m[2] - m[1] for m in first_q))} mil, por compras de aço feitas antes do reajuste. "
        f"A partir de abril ficou abaixo do previsto em todos os meses. A diferença acumulada no ano é de R$ {br(planned - actual)} mil.")
    doc.add_paragraph(f"Desse total, R$ {br(saved)} mil vieram de renegociação de contratos e R$ {br(planned - actual - saved)} mil de volume comprado menor.")
    table = doc.add_table(rows=1, cols=4)
    table.style = "Light Grid Accent 1"
    for cell, text in zip(table.rows[0].cells, ["Trimestre", "Previsto (R$ mil)", "Realizado (R$ mil)", "Diferença (R$ mil)"]):
        cell.text = text
    for q in range(4):
        part = MONTHS[q * 3:q * 3 + 3]
        p, a = sum(m[1] for m in part), sum(m[2] for m in part)
        for cell, text in zip(table.add_row().cells, [f"{q + 1}T25", br(p), br(a), br(a - p)]):
            cell.text = text
    for row in table.rows:
        for cell in row.cells[1:]:
            cell.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT
    doc.add_paragraph()

    doc.add_heading("Prazo e pontualidade", 1)
    doc.add_paragraph(
        f"Foram {br(orders)} pedidos no ano, dos quais {br(on_time)} chegaram no prazo ({pct(on_time, orders)}). A melhora veio de três mudanças feitas entre março e junho:")
    for text in ["Envio da previsão de demanda aos fornecedores todo dia 5, e não mais sob consulta.",
                 "Confirmação da data de entrega em até 2 dias úteis após o pedido.",
                 "Reunião quinzenal com os fornecedores de matéria-prima."]:
        doc.add_paragraph(text, style="List Bullet")

    doc.add_heading("O que mudou no pedido", 1)
    for text in ["Antes: a previsão de demanda só saía sob consulta.",
                 "Hoje: a previsão sai todo dia 5 e o fornecedor confirma a data."]:
        doc.add_paragraph(text, style="List Bullet")

    doc.add_heading("O ciclo da compra", 1)
    for text in ["Pedido: Compras registra a necessidade e escolhe o fornecedor.",
                 "Confirmação: o fornecedor confirma a data de entrega.",
                 "Recebimento: o armazém confere quantidade e nota fiscal.",
                 "Avaliação: o resultado orienta o próximo pedido."]:
        doc.add_paragraph(text, style="List Bullet")

    doc.add_heading("Fornecedores", 1)
    doc.add_paragraph(
        f"{SUPPLIERS[0][0]} e {SUPPLIERS[1][0]} somam {pct(top2, actual)} do gasto e entregam perto de 90% dos pedidos no prazo. "
        "Os dois fornecedores abaixo são a exceção:")
    for s in slow:
        doc.add_paragraph(f"{s[0]}: {pct(s[4], s[3])} dos pedidos no prazo e prazo médio de {s[5]} dias, com gasto de R$ {br(s[2])} mil.", style="List Bullet")

    doc.add_heading("Riscos", 1)
    doc.add_paragraph("Concentração: uma parada de Aços Horizonte interrompe a linha principal, e não há segundo fornecedor homologado para chapas grossas. "
                      "O estoque atual cobre 18 dias de produção.")
    doc.add_paragraph("Reajuste: os contratos de matéria-prima vencem em 30/06/2026 e o índice de correção ainda não foi negociado.")

    doc.add_heading("Recomendação e próximos passos", 1)
    doc.add_paragraph("Recomendamos aprovar o plano para os dois contratos com maior atraso, com meta de 90% dos pedidos no prazo até dezembro de 2026.")
    for text in ["Incluir multa por atraso e meta mensal de pontualidade no contrato de Transportes Rota Clara. Responsável: Compras. Prazo: 28/02/2026.",
                 "Cotar um segundo fornecedor de insumos químicos. Responsável: Suprimentos. Prazo: 31/03/2026.",
                 "Homologar um segundo fornecedor de chapas grossas. Responsável: Engenharia. Prazo: 30/04/2026."]:
        doc.add_paragraph(text, style="List Number")
    doc.add_paragraph("Decisão pedida: aprovação do plano na reunião de diretoria de 29/01/2026.")
    doc.core_properties.title = "Desempenho de compras em 2025 (exemplo fictício)"
    doc.core_properties.author = "Exemplo"
    doc.save(HERE / "relatorio-compras.docx")


build_xlsx()
build_docx()
