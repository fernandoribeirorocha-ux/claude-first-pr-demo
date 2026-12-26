// Roda extract.js de verdade, no Chromium, com as bibliotecas de app/vendor.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8' };
const PAGE = '<!doctype html><meta charset="utf-8"><script src="/app/vendor/jszip.min.js"></script><script src="/app/vendor/mammoth.browser.min.js"></script>';

let server;
let browser;
let page;
const requests = [];

before(async () => {
  server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') { res.writeHead(200, { 'content-type': TYPES['.html'] }).end(PAGE); return; }
    try {
      const body = await readFile(join(ROOT, normalize(path)));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch();
  page = await browser.newPage();
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
});

after(async () => {
  await browser?.close();
  server?.close();
});

/** Extrai arquivos do repositório como o usuário faria. */
function extract(...paths) {
  return page.evaluate(async (list) => {
    const { extractFiles } = await import('/app/js/extract.js');
    const files = await Promise.all(list.map(async (p) => new File([await (await fetch(p)).arrayBuffer()], p.split('/').pop())));
    return extractFiles(files);
  }, paths.map((p) => (p.startsWith('/') ? p : `/tests/fixtures/${p}`)));
}

/** Extrai um arquivo montado no teste. `make` roda no navegador e devolve o conteúdo. */
function extractMade(name, make, arg) {
  return page.evaluate(async ([fileName, code, value]) => {
    const { extractFiles } = await import('/app/js/extract.js');
    const content = await (0, eval)(`(${code})`)(value);
    const [source] = await extractFiles([new File([content], fileName)]);
    return source;
  }, [name, make.toString(), arg]);
}

const tablesOf = (source) => source.blocks.filter((b) => b.type === 'table');
const column = (table, name) => table.rows.map((r) => r[table.columns.findIndex((c) => c.name === name)].value);
const outline = (source) => source.blocks.filter((b) => b.type === 'heading').map((b) => b.text);
const warned = (source, pattern) => assert.ok(source.warnings.some((w) => pattern.test(w)), `esperava aviso ${pattern}, veio ${JSON.stringify(source.warnings)}`);

test('csv windows-1252: acentos, moeda, percentual, negativo contábil e vazio', async () => {
  const [s] = await extract('vendas-1252.csv');
  assert.equal(s.kind, 'csv');
  assert.equal(s.lang, 'pt-BR');
  warned(s, /Windows-1252/);
  const [{ table, loc }] = tablesOf(s);
  assert.equal(loc, 'linhas 1 a 5');
  assert.deepEqual(table.columns.map((c) => [c.name, c.type]), [['Região', 'text'], ['Mês', 'date'], ['Valor', 'currency'], ['Participação', 'percent']]);
  assert.deepEqual(column(table, 'Valor'), [1234.56, 987, null, -1200]);
  assert.deepEqual(column(table, 'Participação'), [12.5, 8, 10, 9.5]);
  assert.deepEqual(column(table, 'Mês'), ['2025-01', '2025-02', '2025-03', '2025-04']);
  assert.equal(table.rows[0][2].text, 'R$ 1.234,56');
});

test('csv em inglês: vírgula como separador, aspas, quebra dentro do campo, mês primeiro', async () => {
  const [s] = await extract('sales-us.csv');
  assert.equal(s.lang, 'en-US');
  const [{ table }] = tablesOf(s);
  assert.deepEqual(column(table, 'Supplier'), ['Acme, Inc.', 'Globex']);
  assert.deepEqual(column(table, 'Amount'), [1234.5, 980]);
  assert.deepEqual(column(table, 'Date'), ['2024-12-31', '2025-01-15']);
  assert.deepEqual(column(table, 'Note'), ['said "ok"\nand left', 'Pipe 3/4" steel']);
});

test('csv ambíguo é lido no idioma do documento e avisado', async () => {
  const [s] = await extract('ambiguo.csv');
  const [{ table }] = tablesOf(s);
  assert.deepEqual(column(table, 'Volume'), [1234, 2500]);
  assert.match(table.columns[1].ambiguous, /1\.234/);
  warned(s, /Volume/);
});

test('tsv sem cabeçalho recebe nomes genéricos e não perde a primeira linha', async () => {
  const [s] = await extract('sem-cabecalho.tsv');
  const [{ table }] = tablesOf(s);
  assert.deepEqual(table.columns.map((c) => c.name), ['Coluna A', 'Coluna B', 'Coluna C']);
  assert.equal(table.rows.length, 3);
  warned(s, /sem linha de cabeçalho/);
});

test('markdown: títulos, tabela, lista e texto sem marcação', async () => {
  const [s] = await extract('nota.md');
  assert.deepEqual(s.blocks.map((b) => b.type), ['heading', 'para', 'heading', 'table', 'list', 'heading', 'list', 'para']);
  assert.deepEqual(outline(s), ['Plano de expansão', 'Custos', 'Riscos']);
  assert.equal(s.blocks[1].text, 'Abrir duas lojas em Curitiba, com R$ 1,2 milhão.');
  assert.deepEqual(s.blocks[4].items, ['Reformar o ponto com cuidado', 'Contratar equipe']);
  const { table } = s.blocks[3];
  assert.deepEqual(column(table, 'Valor (R$ mil)'), [1200, 350.5]);
  assert.equal(table.columns[1].unit, 'R$ mil');
  assert.equal(table.columns[2].unit, 'dias');
});

test('txt: títulos, parágrafo refeito e lista', async () => {
  const [s] = await extract('ata.txt');
  assert.deepEqual(outline(s), ['ATA DE REUNIÃO', '2. Decisões']);
  assert.equal(s.blocks[1].text, 'A equipe se reuniu para tratar do prazo de entrega dos pedidos de março.');
  assert.deepEqual(s.blocks[3].items, ['Trocar o transportador', 'Rever o contrato até sexta-feira']);
});

test('txt: subtítulo comum colado ao texto vira seção; assinatura e linha quebrada, não', async () => {
  assert.deepEqual(outline((await extract('diretor/fechamento.txt'))[0]), ['Ata da reunião de fechamento contábil', 'Situação', 'Causas', 'Decisões', 'Responsáveis', 'Em aberto']);
  assert.deepEqual(outline((await extract('diretor/visita.txt'))[0]), ['Visita técnica à planta de Itajubá', 'Situação encontrada', 'Problemas', 'Próximos passos']);
  assert.deepEqual(outline((await extract('diretor/kickoff.txt'))[0]), ['Ata de kickoff do projeto WMS', 'Participantes', 'Situação', 'Decisões', 'Próximos passos']);
  assert.deepEqual(outline((await extract('diretor/t_linhas.txt'))[0]), ['Plano de treinamento', 'Público', 'Datas', 'Custo']);
  assert.ok(outline((await extract('textos/prosa.txt'))[0]).length <= 1);
  assert.ok(!outline((await extract('diretor/reuniao.txt'))[0]).some((t) => /Otávio Nunes/.test(t)));
});

test('docx sem estilos de título: negrito curto vira título; tabela com mesclas', async () => {
  const [s] = await extract('sem-titulos.docx');
  assert.deepEqual(outline(s), ['Proposta de manutenção', 'Escopo do trabalho', 'CRONOGRAMA']);
  warned(s, /não usa estilos de título/);
  warned(s, /1 imagem não foi lida/);
  const [{ table, loc }] = tablesOf(s);
  assert.equal(loc, 'seção CRONOGRAMA');
  assert.deepEqual(table.columns.map((c) => c.name), ['Etapa', '2025 – Início', '2025 – Custo']);
  assert.deepEqual(column(table, 'Etapa'), ['Parada', 'Revisão', 'Revisão']);
  assert.deepEqual(column(table, '2025 – Início'), ['2025-04-03', '2025-04-05', '2025-04-06']);
  assert.deepEqual(column(table, '2025 – Custo'), [1500, 2300, 700]);
});

test('xlsx: várias tabelas por aba, vazios, datas, moeda, códigos e nota', async () => {
  const [s] = await extract('dificil.xlsx');
  const sales = tablesOf(s).filter((b) => b.loc.startsWith('aba Vendas'));
  assert.deepEqual(sales.map((b) => b.loc), ['aba Vendas!A3:F7', 'aba Vendas!A9:B11']);
  const { table } = sales[0];
  assert.equal(table.name, 'Vendas por região');
  assert.deepEqual(table.columns.map((c) => c.type), ['text', 'date', 'currency', 'percent', 'text', 'text']);
  assert.deepEqual(column(table, 'Valor'), [1234.5, null, -300]);
  assert.deepEqual(column(table, 'Margem'), [12.5, 8, 10]);
  assert.deepEqual(column(table, 'Data'), ['2025-04-03', '2025-04-04', '2025-04-05']);
  assert.deepEqual(column(table, 'Código'), ['001', '002', '003']);
  assert.deepEqual(table.rows[0].map((c) => c.text).slice(1, 4), ['03/04/2025', 'R$ 1.234,50', '12,5%']);
  assert.deepEqual(column(sales[1].table, 'Pessoas'), [12, 7]);
  assert.ok(s.blocks.some((b) => b.type === 'para' && b.text === 'Fonte: ERP, extração de abril' && b.loc === 'aba Vendas!A12:B12'));
});

test('xlsx: cabeçalho mesclado em dois níveis, tabelas lado a lado', async () => {
  const [s] = await extract('dificil.xlsx');
  const merged = tablesOf(s).find((b) => b.loc.startsWith('aba Mesclada')).table;
  assert.deepEqual(merged.columns.map((c) => c.name), ['Área', '2024 – Meta', '2024 – Real', '2025 – Meta', '2025 – Real']);
  assert.deepEqual(column(merged, 'Área'), ['Compras', 'Compras', 'Fiscal']);
  assert.deepEqual(column(merged, '2024 – Meta'), [10, 20, 30]);
  assert.deepEqual(tablesOf(s).filter((b) => b.loc.startsWith('aba Lado')).map((b) => b.loc), ['aba Lado a lado!A1:B3', 'aba Lado a lado!D1:E3']);
});

test('xlsx: abas, linhas e colunas ocultas e fórmulas sem resultado são avisadas', async () => {
  const [s] = await extract('dificil.xlsx');
  assert.ok(!JSON.stringify(s.blocks).includes('segredo'));
  warned(s, /1 aba oculta não foi lida: "Rascunho"/);
  warned(s, /"Vazia" está vazia/);
  warned(s, /1 coluna oculta/);
  warned(s, /1 linha oculta/);
  warned(s, /1 fórmula sem resultado/);
  const { table } = tablesOf(s).find((b) => b.loc.startsWith('aba Fórmulas'));
  assert.deepEqual(table.columns.map((c) => c.name), ['Item', 'Total', 'Quando']);
  assert.deepEqual(column(table, 'Total'), [null, 5]);
  assert.equal(table.rows[0][2].text, '02/01/2025 14:30');
});

test('pptx: ordem da apresentação, lista, notas, tabela, gráfico e slide oculto', async () => {
  const [s] = await extract('aula.pptx');
  assert.deepEqual(outline(s), ['Tabela e gráfico', 'Resultado de março', 'O prazo caiu para 42 dias']);
  assert.deepEqual(s.blocks.find((b) => b.type === 'list').items, ['Menos atrasos', 'Mais previsibilidade']);
  assert.deepEqual(s.blocks.filter((b) => /notas/.test(b.loc)).map((b) => [b.loc, b.text]), [['slide 3, notas', 'Citar o caso do fornecedor de aço.']]);
  const [table, chart] = tablesOf(s);
  assert.deepEqual(column(table.table, 'Prazo (dias)'), [30, 45]);
  assert.equal(chart.loc, 'slide 1, gráfico');
  assert.deepEqual(column(chart.table, 'Gasto'), [10.5, null]);
  assert.deepEqual(column(chart.table, 'Meta'), [9, 12]);
  warned(s, /1 slide oculto não foi lido: 4/);
});

test('pdf: duas colunas, hifenização, cabeçalho repetido, tabela e lista', async () => {
  const [s] = await extract('duas-colunas.pdf');
  const text = s.blocks.filter((b) => b.type === 'para').map((b) => b.text).join('\n');
  assert.deepEqual(outline(s), ['Relatório de prazos do primeiro semestre', 'Prazos por fornecedor', 'Título em negrito do tamanho do texto']);
  assert.match(text, /em todas as regiões atendidas pela empresa durante o primeiro semestre/);
  assert.match(text, /na segunda-feira e passou a cobrar a resposta/);
  assert.match(text, /reunião de segunda-feira, quando/);
  assert.match(text, /linha de produção, como mostra a tabela/);
  assert.doesNotMatch(JSON.stringify(s.blocks), /relatório interno|Página/);
  warned(s, /Cabeçalho ou rodapé/);
  const [{ table, loc }] = tablesOf(s);
  assert.equal(loc, 'p. 2');
  assert.deepEqual(table.columns.map((c) => [c.name, c.type]), [['Fornecedor', 'text'], ['Prazo (dias)', 'number'], ['Gasto', 'currency']]);
  assert.deepEqual(column(table, 'Prazo (dias)').filter((v) => v !== null), [44, 46, 66, 35]);
  assert.deepEqual(s.blocks.find((b) => b.type === 'list').items, ['Rever o contrato de frete com multa por atraso na entrega.', 'Cotar um segundo fornecedor.']);
});

test('pdf exportado de editor de texto: negrito vira título e cabeçalho em duas linhas', async () => {
  const [s] = await extract('sem-titulos.pdf');
  assert.deepEqual(outline(s).slice(0, 2), ['Proposta de manutenção', 'Escopo do trabalho']);
  const [{ table }] = tablesOf(s);
  assert.deepEqual(column(table, 'Custo'), [1500, 2300, 700]);
  assert.equal(table.rows.length, 3);
});

test('pdf digitalizado e pdf com senha têm avisos claros', async () => {
  const [scan, locked] = await extract('digitalizado.pdf', 'com-senha.pdf');
  assert.equal(scan.blocks.length, 0);
  warned(scan, /digitalizado/);
  warned(locked, /protegido por senha/);
});

test('erro em um arquivo não impede os outros; ids seguem a ordem', async () => {
  const made = await page.evaluate(async () => {
    const { extractFiles } = await import('/app/js/extract.js');
    const messages = [];
    const files = [new File(['lixo'], 'ruim.docx'), new File(['x'], 'velho.xls'), new File([], 'vazio.txt'), new File(['x'], 'foto.png'), new File(['Olá, mundo.'], 'ok.txt')];
    return { sources: await extractFiles(files, (m) => messages.push(m)), messages };
  });
  assert.deepEqual(made.sources.map((s) => s.id), ['A1', 'A2', 'A3', 'A4', 'A5']);
  assert.match(made.sources[0].warnings[0], /danificado/);
  assert.match(made.sources[1].warnings[0], /salve como \.xlsx/);
  assert.match(made.sources[2].warnings[0], /vazio/);
  assert.match(made.sources[3].warnings[0], /não aceito/);
  assert.deepEqual(made.sources[4].blocks, [{ id: 'A5.b1', type: 'para', loc: 'linha 1', text: 'Olá, mundo.' }]);
  assert.equal(made.messages[4], 'Lendo ok.txt (5 de 5)');
});

test('zip bomb é interrompida nos três formatos', async () => {
  for (const [name, part] of [['a.xlsx', 'xl/workbook.xml'], ['a.docx', 'word/document.xml'], ['a.pptx', 'ppt/presentation.xml']]) {
    const s = await extractMade(name, async (inner) => {
      const zip = new JSZip();
      zip.file(inner, new Uint8Array(70 * 1024 * 1024), { compression: 'DEFLATE' });
      return zip.generateAsync({ type: 'uint8array' });
    }, part);
    assert.equal(s.blocks.length, 0);
    assert.match(s.warnings[0], /limite de segurança/, name);
  }
});

test('XML com DTD é recusado', async () => {
  const s = await extractMade('a.docx', async () => {
    const zip = new JSZip();
    zip.file('word/document.xml', '<?xml version="1.0"?><!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>');
    return zip.generateAsync({ type: 'uint8array' });
  });
  assert.match(s.warnings[0], /não permitida/);
});

test('tabela longa é cortada com aviso e contagem', async () => {
  const s = await extractMade('longo.csv', () => `Item;Valor\n${Array.from({ length: 12000 }, (_, i) => `i${i};${i},5`).join('\n')}\n`);
  const [{ table }] = tablesOf(s);
  assert.equal(table.rows.length, 5000);
  assert.equal(table.truncated, 7000);
  warned(s, /7000 linhas não foram lidas/);
});

test('HTML dentro dos arquivos não é executado', async () => {
  const s = await extractMade('x.md', () => 'Texto <img src=x onerror="window.invadido=1"> **ok**');
  assert.equal(s.blocks[0].text, 'Texto ok');
  assert.equal(await page.evaluate(() => window.invadido), undefined);
});

test('caso de exemplo: planilha e relatório concordam', async () => {
  const [doc, sheet] = await extract('/app/exemplo/relatorio-compras.docx', '/app/exemplo/indicadores-compras.xlsx');
  assert.deepEqual(doc.warnings, []);
  assert.deepEqual(sheet.warnings, []);
  const [monthly, suppliers] = tablesOf(sheet).map((b) => b.table);
  assert.equal(monthly.rows.length, 12);
  assert.equal(monthly.rows[0][0].text, 'jan/25');
  assert.deepEqual(monthly.columns.map((c) => c.type), ['date', 'currency', 'currency', 'number', 'number', 'percent', 'number']);
  const sum = (values) => values.reduce((a, b) => a + b, 0);
  const actual = sum(column(monthly, 'Realizado (R$ mil)'));
  assert.equal(actual, 17696);
  assert.equal(sum(column(suppliers, 'Gasto (R$ mil)')), actual);
  assert.equal(sum(column(tablesOf(doc)[0].table, 'Realizado (R$ mil)')), actual);
  assert.ok(doc.blocks.some((b) => b.text?.includes('R$ 17.696 mil')));
});

test('nenhuma requisição sai do próprio site', () => {
  assert.ok(requests.length > 0);
  for (const url of requests) assert.match(url, /^(http:\/\/127\.0\.0\.1:|blob:|data:)/);
});
