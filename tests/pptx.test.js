import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { layoutDeck } from '../app/js/layout.js';
import { buildPptx, auditPptx } from '../app/js/pptx.js';

const APP = fileURLToPath(new URL('../app/', import.meta.url));
vm.runInThisContext(fs.readFileSync(path.join(APP, 'vendor/jszip.min.js'), 'utf8'));
const { JSZip } = globalThis;

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const cells = (rows) => rows.map((r) => r.map((value) => ({ text: value === null ? '' : String(value), value })));
const sources = [{
  id: 'A1', name: 'dados & "teste".xlsx', kind: 'xlsx', lang: 'pt-BR', warnings: [], blocks: [
    { id: 'A1.b1', type: 'table', loc: 'aba 1', table: { name: 'Prazos', columns: [{ name: 'Mês', type: 'date' }, { name: 'Prazo', type: 'number', unit: 'dias' }], rows: cells(Array.from({ length: 24 }, (_, i) => [`${MONTHS[i % 12]}/${i < 12 ? 24 : 25}`, i === 7 ? null : 42 - i])) } },
    { id: 'A1.b2', type: 'table', loc: 'aba 2', table: { name: 'Setores', columns: [{ name: 'Setor', type: 'text' }, { name: 'Antes', type: 'number' }, { name: 'Depois', type: 'number' }], rows: cells([['Norte <1>', 30, 42], ['Sul', 22, 28]]) } },
  ],
}];
const slides = [
  { type: 'cover', title: 'Capa & companhia' },
  { type: 'section', title: 'Parte' },
  { type: 'chart', title: 'O prazo recuou', chart: { kind: 'line', tableRef: 'A1.b1', category: 'Mês', series: ['Prazo'], forecastFrom: 'set/25' }, takeaway: 'Caiu.' },
  { type: 'chart', title: 'O Norte puxou', chart: { kind: 'column', tableRef: 'A1.b2', category: 'Setor', series: ['Antes', 'Depois'], highlight: 'Norte <1>' } },
  { type: 'chart', title: 'A soma cresceu', chart: { kind: 'stacked', tableRef: 'A1.b2', category: 'Setor', series: ['Antes', 'Depois'] } },
  { type: 'table', title: 'Os setores', table: { tableRef: 'A1.b2' } },
  { type: 'kpi', title: 'O prazo caiu', kpis: [{ value: '−30%', label: 'prazo' }] },
  { type: 'closing', title: 'Pedimos a aprovação', bullets: ['Prazo menor'], nextStep: 'Aprovar' },
].map((s, i) => ({ id: `s${i + 1}`, refs: ['A1.b1'], notes: `Fala ${i + 1}\nSegunda linha`, ...s }));
const deck = { title: 'Prazo & custo', author: 'Diretoria <A>', lang: 'pt-BR', mode: 'live', date: '2025', slides };

async function build(opts = {}, over = {}) {
  const d = { ...deck, ...over };
  const options = { mode: 'live', theme: 'petroleo', ...opts };
  const scenes = layoutDeck(d, sources, options);
  const blob = await buildPptx(scenes, d, options);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  return { scenes, blob, zip, read: (p) => zip.file(p).async('string') };
}
const slidePaths = (zip) => Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));

test('arquivo passa na própria auditoria em todos os temas e modos', async () => {
  for (const theme of ['petroleo', 'carmim', 'grafite', 'palco']) for (const mode of ['read', 'live']) {
    const { blob, zip, scenes } = await build({ theme, mode });
    assert.deepEqual(await auditPptx(blob), [], `${theme}/${mode}`);
    assert.equal(slidePaths(zip).length, scenes.length);
  }
});

test('título em marcador, ids únicos, idioma em todo trecho, número e notas', async () => {
  const { zip, read } = await build();
  for (const p of slidePaths(zip)) {
    const xml = await read(p);
    assert.match(xml, /<p:ph type="(title|ctrTitle)"/, p);
    const ids = [...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, p);
    for (const [tag] of xml.matchAll(/<a:(rPr|endParaRPr)\b[^>]*>/g)) assert.match(tag, /lang="pt-BR"/, p);
    assert.equal((xml.match(/<a:r>/g) || []).length, (xml.match(/<a:r><a:rPr/g) || []).length, p);
  }
  assert.match(await read('ppt/slides/slide3.xml'), /type="slidenum"/);
  const notes = await read('ppt/notesSlides/notesSlide3.xml');
  assert.match(notes, /Fala 3/);
  assert.match(notes, /Segunda linha/);
});

test('cores e fontes vêm do tema', async () => {
  const { zip, read } = await build({ theme: 'grafite' });
  assert.match(await read('ppt/theme/theme1.xml'), /<a:latin typeface="Cambria"/);
  for (const p of slidePaths(zip)) {
    const xml = await read(p);
    assert.match(xml, /schemeClr/, p);
    assert.doesNotMatch(xml, /typeface="(?!\+m[jn]-)/, p);
  }
});

test('propriedades do arquivo trazem título, autor e modo', async () => {
  const core = await (await build()).read('docProps/core.xml');
  assert.match(core, /<dc:title>Prazo &amp; custo<\/dc:title>/);
  assert.match(core, /<dc:creator>Diretoria &lt;A&gt;<\/dc:creator>/);
  assert.match(core, /<cp:keywords>[^<]*live/);
});

test('gráfico de linha é nativo, com eixo de datas, lacuna e previsão tracejada', async () => {
  const { read, zip } = await build();
  const xml = await read('ppt/charts/chart1.xml');
  assert.match(xml, /<c:lineChart>/);
  assert.match(xml, /<c:dateAx>/);
  assert.match(xml, /<c:dispBlanksAs val="gap"\/>/);
  assert.equal((xml.match(/<c:ser>/g) || []).length, 2);
  assert.match(xml, /prstDash val="dash"/);
  assert.match(xml, /\[\$-416\]/);
  const values = xml.match(/<c:val>[\s\S]*?<\/c:val>/)[0];
  assert.doesNotMatch(values, /<c:pt idx="7">/);
  assert.match(values, /<c:pt idx="6">/);
  const book = Object.keys(zip.files).find((f) => f.endsWith('.xlsx'));
  const inner = await JSZip.loadAsync(await zip.file(book).async('uint8array'));
  assert.ok(inner.file('xl/worksheets/sheet1.xml'));
});

test('barras partem do zero, com rótulo direto e sem legenda', async () => {
  const xml = await (await build()).read('ppt/charts/chart2.xml');
  assert.match(xml, /<c:barChart>/);
  assert.match(xml, /<c:min val="0"\/>/);
  assert.match(xml, /<c:showVal val="1"\/>/);
  assert.doesNotMatch(xml, /<c:legend>/);
  assert.match(xml, /Norte &lt;1&gt;/);
});

test('barras empilhadas não usam posição de rótulo que corrompe o arquivo', async () => {
  const xml = await (await build()).read('ppt/charts/chart3.xml');
  assert.match(xml, /<c:grouping val="stacked"\/>/);
  assert.match(xml, /<c:overlap val="100"\/>/);
  assert.doesNotMatch(xml, /outEnd/);
});

test('auditoria acusa cada defeito plantado', async () => {
  const { blob } = await build();
  const bytes = await blob.arrayBuffer();
  const broken = async (file, change) => {
    const zip = await JSZip.loadAsync(bytes);
    const before = await zip.file(file).async('string');
    const after = change(before);
    assert.notEqual(after, before, `o teste não alterou ${file}`);
    zip.file(file, after);
    return auditPptx(await zip.generateAsync({ type: 'blob' }));
  };
  const s3 = 'ppt/slides/slide3.xml';
  const cases = [
    ['id repetido', s3, (x) => x.replace(/<p:cNvPr id="3"/, '<p:cNvPr id="2"'), /repetido/],
    ['sem título', s3, (x) => x.replace(/<p:ph type="title"[^>]*\/>/, ''), /sem marcador de título/],
    ['sem idioma', s3, (x) => x.replace(/(<a:r><a:rPr) lang="pt-BR"/, '$1'), /sem idioma/],
    ['sem texto alternativo', s3, (x) => x.replace(/(<p:graphicFrame>[\s\S]*?) descr="[^"]*"/, '$1'), /texto alternativo/],
    ['XML inválido', s3, (x) => x.replace('</p:cSld>', ''), /XML inválido/],
    ['peça fantasma', '[Content_Types].xml', (x) => x.replace('</Types>', '<Override PartName="/ppt/slideMasters/slideMaster9.xml" ContentType="x"/></Types>'), /não existe/],
    ['sem título no arquivo', 'docProps/core.xml', (x) => x.replace(/<dc:title>.*?<\/dc:title>/, ''), /título/i],
    ['título repetido', s3, (x) => x.replace('O prazo recuou', 'O Norte puxou'), /título igual/],
  ];
  for (const [name, file, change, expected] of cases) {
    const problems = await broken(file, change);
    assert.ok(problems.some((p) => expected.test(p)), `${name}: ${JSON.stringify(problems)}`);
  }
  assert.ok((await auditPptx(new Blob(['nada']))).length);
});

test('prévia em SVG desenha todas as cenas, com os textos e os gráficos', async () => {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const server = http.createServer((req, res) => {
    const file = path.join(APP, req.url === '/' ? 'vazio' : decodeURIComponent(req.url.split('?')[0]));
    if (req.url === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><meta charset="utf-8"><body></body>');
    if (!file.startsWith(APP) || !fs.existsSync(file)) return res.writeHead(404).end();
    return res.writeHead(200, { 'content-type': 'text/javascript' }).end(fs.readFileSync(file));
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const { scenes } = await build();
    const drawn = await page.evaluate(async (list) => {
      const { renderScene } = await import('/js/preview.js');
      return list.map((scene) => {
        const svg = renderScene(scene);
        document.body.append(svg);
        return { tag: svg.tagName, label: svg.getAttribute('aria-label'), text: svg.textContent, shapes: svg.querySelectorAll('rect, line, circle, path').length, bad: /NaN|undefined/.test(svg.outerHTML) };
      });
    }, scenes);
    assert.equal(drawn.length, scenes.length);
    drawn.forEach((d, i) => {
      assert.equal(d.tag, 'svg');
      assert.equal(d.bad, false, `cena ${i + 1}`);
      assert.ok(d.label);
    });
    assert.match(drawn[2].text, /Realizado/);
    assert.ok(drawn[2].shapes > 20);
    assert.match(drawn[3].text, /42/);
  } finally {
    await browser.close();
    server.close();
  }
});
