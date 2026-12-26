// Respostas de um modelo de verdade, gravadas em tests/fixtures/ia-real, passam pelo caminho de IA de hoje: o que era alarme falso
// não volta, e o que o modelo errou de fato é avisado. As respostas são casadas por etapa e id, não pelo texto do prompt.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { storyline, bodies } from '../app/js/plan.js';
import { layoutDeck } from '../app/js/layout.js';
import { checkDeck } from '../app/js/check.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PAGE = '<!doctype html><meta charset="utf-8"><script src="/app/vendor/jszip.min.js"></script><script src="/app/vendor/mammoth.browser.min.js"></script>';
const CASES = {
  orvalho: { mode: 'read', files: ['orvalho.docx', 'saldo.csv'] },
  vidraria: { mode: 'live', files: ['vidraria.docx', 'cenarios.xlsx'] },
  serra: { mode: 'read', files: ['serra.docx', 'defeitos.csv'] },
};
const results = {};
let server;
let browser;

async function replay({ mode, files }, name, page) {
  const sources = await page.evaluate(async (all) => {
    const { extractFiles } = await import('/app/js/extract.js');
    return extractFiles(await Promise.all(all.map(async (f) => new File([await (await fetch(`/tests/fixtures/diretor/${f}`)).arrayBuffer()], f))));
  }, files);
  const answers = JSON.parse(await readFile(join(ROOT, `tests/fixtures/ia-real/${name}.json`), 'utf8'));
  const steps = [];
  const ai = { json: async (prompt) => {
    const ids = [...prompt.matchAll(/^\{"id":"(s\d+)"/gm)].map((m) => m[1]);
    const step = /barrou:|Você já respondeu/.test(prompt) ? 'correção' : /Slides que você deve escrever agora/.test(prompt) ? 'corpos' : 'história';
    steps.push(step);
    if (step === 'correção') return structuredClone(answers.correcao ?? { slides: [] });
    return structuredClone(step === 'história' ? answers.historia : { slides: answers.corpos.slides.filter((s) => ids.includes(s.id)) });
  } };
  const opts = { mode, audience: 'diretoria do cliente' };
  const deck = await bodies(ai, await storyline(ai, sources, opts), sources, opts);
  const scenes = layoutDeck(deck, sources, opts);
  return { deck, scenes, steps, findings: checkDeck(deck, sources, scenes, opts) };
}

before(async () => {
  server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE); return; }
    try {
      const body = await readFile(join(ROOT, normalize(path)));
      res.writeHead(200, { 'content-type': extname(path) === '.js' ? 'text/javascript' : 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  for (const [name, setup] of Object.entries(CASES)) results[name] = await replay(setup, name, page);
});
after(async () => { await browser?.close(); server?.close(); });

const warned = (name) => results[name].findings.filter((f) => f.level === 'warn').map((f) => `${f.slideId ?? '-'} ${f.rule} ${f.msg}`).sort();
const textOf = (el) => (el.paras || []).map((p) => p.runs.map((r) => r.text).join('')).join('\n').replace(/\u00a0/g, ' ');
const scene = (name, id) => results[name].scenes.find((s) => s.slideId === id);
const number = (name, id) => scene(name, id).elements.filter((e) => e.role === 'number').sort((a, b) => b.size - a.size)[0];

/** Lista exata: um aviso a mais é alarme falso, um a menos é erro do modelo que passou. */
function onlyWarns(name, expected) {
  const found = warned(name);
  assert.equal(found.length, expected.length, found.join('\n'));
  for (const pattern of expected) assert.ok(found.some((m) => pattern.test(m)), `${pattern}\n${found.join('\n')}`);
}

test('nada bloqueia, nenhuma rodada de correção e nenhum texto transborda', () => {
  for (const [name, { findings, steps, scenes }] of Object.entries(results)) {
    assert.deepEqual(findings.filter((f) => f.level === 'block'), [], name);
    assert.deepEqual(steps, ['história', 'corpos', 'corpos'], name);
    assert.ok(scenes.every((s) => !s.error && s.elements.every((e) => !e.overflow)), name);
  }
});

test('orvalho: conta em mil, "Aluguel" e "sugere/sugestões" não são erro; conclusão comprida é', () => {
  onlyWarns('orvalho', [/^s6 R8 .*3 frases/]);
  assert.equal(textOf(number('orvalho', 's4')), 'R$ 352 mil');
  assert.ok(!number('orvalho', 's3'));
});

test('vidraria: prazo de um risco atribuído a outra tarefa, fala sobre o material e fecho repetido', () => {
  onlyWarns('vidraria', [/^s7 R20 .*Marina Prado.*15\/01.*outra tarefa/, /^s7 R6 .*slide 5/, /^s7 R9 .*notas/]);
  const chart = scene('vidraria', 's3').elements.find((e) => e.kind === 'chart');
  assert.equal(chart.highlight, 'Fiscal, Estoque');
});

test('serra: "menos da metade" passa; dois números para "defeitos abertos" e a voz do programa avisam', () => {
  onlyWarns('serra', [/^s5 R20 .*37 defeitos abertos/, /^s6 R9 /, /^s7 R9 /, /^- R23 .*Windows-1252/]);
  const line = scene('serra', 's5').elements.find((e) => e.kind === 'chart');
  assert.deepEqual(line.labelPoints.filter((p) => p.s === line.hl.s).map((p) => p.i).sort(), [0, 4]);
});

test('um erro plantado nas mesmas respostas continua barrado', async () => {
  const { deck } = results.orvalho;
  const broken = structuredClone(deck);
  broken.slides[3].kpis[0].value = 'R$ 362 mil';
  broken.slides[3].title = broken.slides[3].title.replace('352', '362');
  broken.slides[3].calc = [{ text: 'R$ 362 mil', expr: '310+42', note: 'soma' }];
  const page = browser.contexts()[0].pages()[0];
  const sources = await page.evaluate(async () => {
    const { extractFiles } = await import('/app/js/extract.js');
    return extractFiles(await Promise.all(['orvalho.docx', 'saldo.csv'].map(async (f) => new File([await (await fetch(`/tests/fixtures/diretor/${f}`)).arrayBuffer()], f))));
  });
  const blocks = checkDeck(broken, sources, null, { mode: 'read' }).filter((f) => f.level === 'block');
  assert.equal(blocks.length, 1);
  assert.match(blocks[0].msg, /310\+42.*352.*362/);
});
