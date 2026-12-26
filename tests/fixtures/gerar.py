"""Gera os arquivos de teste da leitura. Uso: python3 tests/fixtures/gerar.py
Requer python-docx, openpyxl, python-pptx, reportlab e Pillow. Os arquivos gerados ficam no repositório."""
import subprocess
from datetime import date, datetime
from io import BytesIO
from pathlib import Path

from docx import Document
from openpyxl import Workbook
from openpyxl.styles import Font
from PIL import Image, ImageDraw
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.util import Inches
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

HERE = Path(__file__).parent

# ---------------------------------------------------------------- CSV e texto

(HERE / "vendas-1252.csv").write_bytes(
    ("Região;Mês;Valor;Participação\r\n"
     "São Paulo;jan/25;R$ 1.234,56;12,5%\r\n"
     "Paraná;fev/25;R$ 987,00;8,0%\r\n"
     "Ceará;mar/25;;10,0%\r\n"
     "Pará;abr/25;(1.200,00);9,5%\r\n").encode("windows-1252"))
(HERE / "sales-us.csv").write_text(
    'Supplier,Date,Amount,Note\n"Acme, Inc.",12/31/2024,"1,234.50","said ""ok""\nand left"\nGlobex,01/15/2025,980.00,Pipe 3/4" steel\n', encoding="utf-8")
(HERE / "ambiguo.csv").write_text("Produto;Volume\nA;1.234\nB;2.500\n", encoding="utf-8")
(HERE / "sem-cabecalho.tsv").write_text("Norte\t10\t20\nSul\t30\t40\nLeste\t50\t60\n", encoding="utf-8")

(HERE / "nota.md").write_text("""---
autor: teste
---
# Plano de **expansão**

Abrir *duas* lojas em [Curitiba](https://exemplo.invalid/x), com `R$ 1,2 milhão`.

## Custos

| Item | Valor (R$ mil) | Prazo |
|------|---------------:|-------|
| Obra | 1.200 | 90 dias |
| Estoque | 350,5 | 30 dias |

- Reformar o ponto
  com cuidado
- [x] Contratar equipe

Riscos
------

1. Atraso da obra
2. Alta do aluguel

> Decisão até 30/06/2025.
""", encoding="utf-8")
(HERE / "ata.txt").write_text("""ATA DE REUNIÃO

A equipe se reuniu para tratar do prazo
de entrega dos pedidos de março.

2. Decisões

- Trocar o transportador
- Rever o contrato
  até sexta-feira
""", encoding="utf-8")

# ---------------------------------------------------------------- DOCX sem estilos de título

doc = Document()
doc.add_paragraph().add_run("Proposta de manutenção").bold = True
doc.add_paragraph("A fábrica precisa parar por três dias para a manutenção anual.")
p = doc.add_paragraph()
p.add_run("Escopo ").bold = True
p.add_run("do trabalho").bold = True
doc.add_paragraph("Troca de rolamentos e revisão elétrica.")
p = doc.add_paragraph()
p.add_run("Importante: ").bold = True
p.add_run("este parágrafo só começa em negrito e não é título.")
doc.add_paragraph("CRONOGRAMA")
table = doc.add_table(rows=5, cols=3)
values = [["Etapa", "2025", None], [None, "Início", "Custo"], ["Parada", "03/04/2025", "R$ 1.500,00"], ["Revisão", "05/04/2025", "R$ 2.300,00"], [None, "06/04/2025", "R$ 700,00"]]
for r, row in enumerate(values):
    for c, text in enumerate(row):
        if text:
            table.cell(r, c).text = text
table.cell(0, 1).merge(table.cell(0, 2))
table.cell(0, 0).merge(table.cell(1, 0))
table.cell(3, 0).merge(table.cell(4, 0))
image = BytesIO()
Image.new("RGB", (40, 40), "navy").save(image, "PNG")
image.seek(0)
doc.add_picture(image)
doc.save(HERE / "sem-titulos.docx")

# ---------------------------------------------------------------- XLSX com casos difíceis

wb = Workbook()
ws = wb.active
ws.title = "Vendas"
ws["A1"] = "Vendas por região"
ws.append([])
ws.append(["Região", "Data", "Valor", "Margem", "Código", "Obs."])
ws.append(["Norte", date(2025, 4, 3), 1234.5, 0.125, "001", None])
ws.append(["Sul", date(2025, 4, 4), None, 0.08, "002", "sem valor"])
ws.append([None] * 6)
ws.append(["Leste", date(2025, 4, 5), -300, 0.1, "003", None])
ws["A9"] = "Equipe"
ws["B9"] = "Pessoas"
ws["A10"] = "Compras"
ws["B10"] = 12
ws["A11"] = "Fiscal"
ws["B11"] = 7
ws["A12"] = "Fonte: ERP, extração de abril"
for r in range(4, 8):
    ws.cell(r, 2).number_format = "dd/mm/yyyy"
    ws.cell(r, 3).number_format = '"R$" #,##0.00'
    ws.cell(r, 4).number_format = "0.0%"
ws = wb.create_sheet("Mesclada")
ws.append(["Área", "2024", None, "2025", None])
ws.append([None, "Meta", "Real", "Meta", "Real"])
ws.append(["Compras", 10, 11, 12, 13])
ws.append([None, 20, 21, 22, 23])
ws.append(["Fiscal", 30, 31, 32, 33])
for ref in ("A1:A2", "B1:C1", "D1:E1", "A3:A4"):
    ws.merge_cells(ref)
ws = wb.create_sheet("Lado a lado")
for r, row in enumerate([["Item", "Qtd", None, "Loja", "Total"], ["X", 1, None, "L1", 10], ["Y", 2, None, "L2", 20]], 1):
    for c, v in enumerate(row, 1):
        ws.cell(r, c, v)
ws = wb.create_sheet("Fórmulas")
ws.append(["Item", "Total", "Interno", "Quando"])
ws.append(["A", "=1+1", 99, datetime(2025, 1, 2, 14, 30)])
ws.append(["B", 5, 98, datetime(2025, 1, 3, 9, 0)])
ws.append(["C", 6, 97, datetime(2025, 1, 4, 9, 0)])
ws.column_dimensions["C"].hidden = True
ws.row_dimensions[4].hidden = True
ws["Z1048576"] = None
ws = wb.create_sheet("Rascunho")
ws["A1"] = "segredo"
ws.sheet_state = "hidden"
wb.create_sheet("Vazia")
wb.save(HERE / "dificil.xlsx")

# ---------------------------------------------------------------- PPTX

prs = Presentation()
slide = prs.slides.add_slide(prs.slide_layouts[0])
slide.shapes.title.text = "Resultado de março"
slide.placeholders[1].text = "Área de compras"
slide = prs.slides.add_slide(prs.slide_layouts[1])
slide.shapes.title.text = "O prazo caiu para 42 dias"
slide.placeholders[1].text = "Menos atrasos\nMais previsibilidade"
slide.notes_slide.notes_text_frame.text = "Citar o caso do fornecedor de aço."
slide = prs.slides.add_slide(prs.slide_layouts[5])
slide.shapes.title.text = "Tabela e gráfico"
t = slide.shapes.add_table(3, 2, Inches(1), Inches(2), Inches(4), Inches(1)).table
for r, row in enumerate([["Fornecedor", "Prazo (dias)"], ["Alfa", "30"], ["Beta", "45"]]):
    for c, v in enumerate(row):
        t.cell(r, c).text = v
data = CategoryChartData()
data.categories = ["jan", "fev"]
data.add_series("Gasto", (10.5, None))
data.add_series("Meta", (9, 12))
slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(5), Inches(2), Inches(4), Inches(3), data)
slide = prs.slides.add_slide(prs.slide_layouts[5])
slide.shapes.title.text = "Slide oculto"
slide._element.set("show", "0")
# Põe o último slide visível antes do primeiro, para a ordem da apresentação diferir da ordem dos arquivos.
ids = prs.slides._sldIdLst
ids.insert(0, ids[2])
prs.save(HERE / "aula.pptx")

# ---------------------------------------------------------------- PDF

W, H = A4
LEFT = ["O prazo de entrega caiu em todas as regi-", "ões atendidas pela empresa durante o pri-", "meiro semestre, segundo o levantamento.",
        "A equipe de compras adotou a confirmação", "na segunda-feira e passou a cobrar a res-", "posta dos fornecedores em dois dias. Com", "isso a fila de pedidos parados diminuiu e",
        "o estoque de segurança pôde ser revisto", "sem risco para a linha de produção, como"]
RIGHT = ["mostra a tabela no fim deste relatório.", "A coluna da direita começa aqui e precisa", "ser lida depois da coluna da esquerda in-", "teira, e nunca linha a linha com ela. Esse",
         "erro é comum em leitores simples, porque", "o arquivo guarda só a posição das letras.", "O texto também cita a reunião de segunda-", "feira, quando a equipe revê os pedidos em", "aberto com cada um dos fornecedores."]


def frame(c, n):
    c.setFont("Helvetica", 8)
    c.drawString(60, H - 35, "Metalúrgica Exemplar, relatório interno")
    c.drawRightString(W - 60, 30, f"Página {n} de 3")


c = canvas.Canvas(str(HERE / "duas-colunas.pdf"), pagesize=A4)
frame(c, 1)
c.setFont("Helvetica-Bold", 20)
c.drawString(60, H - 80, "Relatório de prazos do primeiro semestre")
c.setFont("Helvetica", 10)
for i in range(9):
    # A coluna direita é gravada antes: a ordem do arquivo não é a de leitura.
    c.drawString(310, H - 120 - 13 * i, RIGHT[i])
    c.drawString(60, H - 120 - 13 * i, LEFT[i])
c.showPage()
frame(c, 2)
c.setFont("Helvetica-Bold", 14)
c.drawString(60, H - 80, "Prazos por fornecedor")
c.setFont("Helvetica", 10)
rows = [["Fornecedor", "Prazo (dias)", "Gasto"], ["Aços Horizonte", "44", "R$ 4.380,00"], ["Ligas do Planalto", "46", "R$ 3.150,00"], ["Transportes", "66", "R$ 1.930,50"], ["Rota Clara", "", ""], ["Parafusos Aurora", "35", "-"]]
y = H - 110
for r, row in enumerate(rows):
    c.drawString(60, y, row[0])
    if row[1]:
        c.drawRightString(300, y, row[1])
        c.drawRightString(430, y, row[2])
    y -= 20
c.drawString(60, y - 20, "Próximas ações do time:")
for i, text in enumerate(["• Rever o contrato de frete com multa por", "  atraso na entrega.", "• Cotar um segundo fornecedor."]):
    c.drawString(60, y - 45 - 14 * i, text)
c.showPage()
frame(c, 3)
c.setFont("Helvetica", 10)
c.drawString(60, H - 80, "A última página tem um parágrafo simples, em uma coluna só, que ocupa quase toda a largura")
c.drawString(60, H - 93, "disponível e termina aqui.")
c.setFont("Helvetica-Bold", 10)
c.drawString(60, H - 106, "Título em negrito do tamanho do texto")
c.setFont("Helvetica", 10)
c.drawString(60, H - 119, "Texto logo abaixo do título, sem espaço extra entre as linhas, para testar a separação.")
c.save()

img = Image.new("RGB", (800, 1100), "white")
ImageDraw.Draw(img).text((100, 100), "pagina digitalizada", fill="black")
c = canvas.Canvas(str(HERE / "digitalizado.pdf"), pagesize=A4)
c.drawImage(ImageReader(img), 0, 0, W, H)
c.save()

c = canvas.Canvas(str(HERE / "com-senha.pdf"), pagesize=A4, encrypt="segredo")
c.drawString(60, 700, "Conteúdo protegido")
c.save()

# PDF exportado por um editor de texto, com fontes embutidas (requer LibreOffice).
subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", str(HERE), str(HERE / "sem-titulos.docx")], check=True, capture_output=True)
