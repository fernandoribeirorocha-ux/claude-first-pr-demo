// Testes da interface em Chromium. Os outros módulos são trocados por versões mínimas
// do contrato de docs/ARQUITETURA.md, para que uma falha aqui aponte só para a interface.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch {
    return require(join(execSync('npm root -g').toString().trim(), 'playwright'));
  }
}

const APP = fileURLToPath(new URL('../app/', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const MOCKS = {
  '/js/config.js': `
    export const THEMES = { claro: { name: 'Claro', colors: { bg: 'FFFFFF', ink: '111111', accent: '00625A' } },
                            palco: { name: 'Palco', colors: { bg: '111111', ink: 'FFFFFF', accent: 'FFB71B' } } };
    export const DEFAULT_THEME = 'claro';
    export const getTheme = (id) => THEMES[id];`,
  '/js/media.js': `
    export const MEDIA_ACCEPT = 'image/png';
    export const readMedia = async () => null;
    export const mediaLayer = () => null;`,
  '/js/extract.js': `
    export const ACCEPT = '.txt,.csv';
    export async function extractFiles(files, onProgress) {
      onProgress('Lendo');
      if (files.some((f) => f.name.startsWith('lento'))) await new Promise(() => {});
      return files.map((f, i) => ({ id: 'A' + (i + 1), name: f.name, kind: 'txt', lang: 'pt-BR',
        warnings: f.name.startsWith('ruim') ? ['Não foi possível ler.'] : [],
        blocks: f.name.startsWith('ruim') ? [] : [
          { id: 'A' + (i + 1) + '.b1', type: 'heading', level: 1, text: '<img src=x onerror="window.furo=1">Prazo', loc: 'p. 1' },
          { id: 'A' + (i + 1) + '.b2', type: 'table', loc: 'p. 2', table: { name: 'Gastos', rows: [[{ text: 'X', value: 'X' }, { text: '10', value: 10 }]],
            columns: [{ name: 'Fornecedor', type: 'text' }, { name: 'Valor', type: 'number', ambiguous: 'lida como milhar' }] } }] }));
    }`,
  '/js/plan.js': `
    const slides = (body) => [
      { id: 's1', type: 'cover', title: 'Compras', refs: [], notes: '' },
      { id: 's2', type: 'blocks', title: 'O prazo caiu', refs: ['A1.b1'], notes: 'n2', ...(body ? { blocks: [{ label: 'Antes', text: '48 dias' }] } : {}) },
      { id: 's3', type: 'chart', title: 'Um fornecedor concentra', refs: ['A1.b2'], notes: '',
        ...(body ? { chart: { kind: 'bar', tableRef: 'A1.b2', category: 'Fornecedor', series: ['Valor'] } } : {}) }];
    const deck = (body, o) => ({ title: 'Compras: 2025', subtitle: '', lang: 'pt-BR', mode: o.mode, structure: 'report', author: '', date: '', gaps: ['Riscos'], moved: [], slides: slides(body) });
    export async function storyline(ai, sources, opts, hooks) { hooks.onProgress('Escrevendo títulos'); await ai.json('p1', { signal: hooks.signal }); return deck(false, opts); }
    export async function bodies(ai, d, sources, opts, hooks) {
      await ai.json('p2', { signal: hooks.signal });
      const full = slides(true);
      return { ...d, slides: d.slides.map((s) => ({ ...full.find((f) => f.id === s.id), ...s })) };
    }
    export const heuristicDeck = (sources, opts) => deck(true, opts);
    export async function reviseSlide(ai, d, id, request) { await ai.json(request); return { ...d.slides.find((s) => s.id === id), title: 'Ajustado: ' + request }; }
    export const normalizeDeck = (raw) => ({ gaps: [], moved: [], notes: '', ...raw, slides: raw.slides.map((s) => ({ refs: [], notes: '', ...s })) });
    export const promptStoryline = () => 'PEDIDO DE ROTEIRO';
    export const promptBodies = () => 'PEDIDO DE CORPOS';`,
  '/js/check.js': `
    export const checkDeck = (deck) => deck.slides.flatMap((s) => /999/.test(s.title) ? [{ rule: 'R20', level: 'block', slideId: s.id, msg: 'O número 999 não está nos arquivos.' }] : [])
      .concat([{ rule: 'R8', level: 'warn', slideId: 's2', msg: 'Muitos blocos.' }]);`,
  '/js/layout.js': `
    export const browserMeasure = () => () => 1;
    export const layoutDeck = (deck, sources, opts) => deck.slides.map((s) => ({ slideId: s.id, type: s.type, title: s.title, theme: opts.theme, mode: opts.mode, elements: [] }));`,
  '/js/preview.js': `
    export function renderScene(scene) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 1333 750');
      svg.dataset.theme = scene.theme; svg.dataset.mode = scene.mode;
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      t.setAttribute('x', 60); t.setAttribute('y', 120); t.setAttribute('font-size', 48); t.textContent = scene.title;
      svg.append(t); return svg;
    }`,
  '/js/figures.js': `
    export const FORMS = { lista: { name: 'Só texto', min: 1, max: 9 }, cartoes: { name: 'Cartões', min: 1, max: 6 } };
    export const ICON_NAMES = { truck: 'Caminhão', coins: 'Moedas' };
    export const lanesOf = () => null;`,
  '/js/pptx.js': `
    export const MOTIONS = { none: { name: 'Nenhuma' }, fade: { name: 'Esmaecer' }, clicks: { name: 'Esmaecer', entry: 'fade' }, desenho: { name: 'Desenhar', entry: 'desenho' } };
    export const buildPptx = async (scenes) => new Blob(['PK' + scenes.length]);
    export const auditPptx = async () => window.defeitos || [];`,
};

let server;
let browser;
let base;

before(async () => {
  server = http.createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    const file = path === '/' ? '/index.html' : path;
    try {
      let body;
      if (MOCKS[file]) body = MOCKS[file];
      else if (file.startsWith('/vendor/')) body = '';
      else if (file.startsWith('/exemplo/')) body = 'exemplo';
      else body = await readFile(join(APP, normalize(file)));
      response.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await loadPlaywright().chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function open(t, { claude, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  t.after(() => context.close());
  await context.route((url) => url.hostname !== '127.0.0.1', (route) => route.abort());
  const page = await context.newPage();
  page.failures = [];
  page.on('pageerror', (error) => page.failures.push(error.message));
  if (claude) await page.addInitScript(claude);
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('#themes input'));
  return page;
}

const addFile = (page, ...names) => page.setInputFiles('#file-input',
  names.map((name) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('x') })));

async function toSlides(page) {
  await addFile(page, 'a.txt');
  await page.click('#generate-rules');
  await page.click('#approve');
  await page.waitForSelector('#preview svg');
}

const CLAUDE = `
  window.pedidos = []; window.salvos = [];
  window.claude = { use: async (name) => name === 'sample' ? { json: async (prompt, options) => {
      window.pedidos.push({ prompt, cache: options.cache });
      if (window.erroIa) throw { code: window.erroIa, message: 'x' };
      options.onText?.({ text: '{}', delta: '{}' });
      if (window.travar) await new Promise((_, reject) => options.signal.addEventListener('abort', () => reject({ code: 'cancelled' })));
      return {};
    } } : { save: async (file) => { if (window.recusar) throw { code: 'declined' }; window.salvos.push({ filename: file.filename, blob: file.data instanceof Blob }); } } };`;

test('lê vários arquivos, renumera lotes e mostra o conteúdo como texto', async (t) => {
  const page = await open(t);
  assert.equal(await page.isDisabled('#generate-rules'), true);
  await addFile(page, 'a.txt', 'ruim.txt');
  await page.waitForSelector('#readout-list article');
  await addFile(page, 'b.txt');
  await page.waitForFunction(() => document.querySelectorAll('#file-list li').length === 3);
  assert.match(await page.textContent('#file-list'), /1 seção, 1 tabela/);
  assert.match(await page.textContent('#readout-list'), /Não foi possível ler.*/);
  assert.match(await page.textContent('#readout-list'), /Coluna "Valor": lida como milhar/);
  assert.match(await page.textContent('#readout-list'), /<img src=x/);
  assert.equal(await page.evaluate(() => window.furo), undefined);
  const ids = await page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 600));
    const db = await new Promise((r) => { const q = indexedDB.open('apresentador', 1); q.onsuccess = () => r(q.result); });
    return new Promise((r) => { const q = db.transaction('trabalho').objectStore('trabalho').get('fontes'); q.onsuccess = () => r(q.result.map((s) => [s.id, s.blocks[0]?.id])); });
  });
  assert.deepEqual(ids, [['A1', 'A1.b1'], ['A2', undefined], ['A3', 'A3.b1']]);
  assert.deepEqual(page.failures, []);
});

test('sem IA: regras, edição do roteiro, slides, desfazer e recarga', async (t) => {
  const page = await open(t);
  assert.equal(await page.isVisible('#generate-ai'), false);
  await addFile(page, 'a.txt');
  await page.click('#generate-rules');
  await page.waitForSelector('#story li');
  assert.match(await page.textContent('#gaps-list'), /Riscos/);
  await page.fill('#story li:nth-child(2) textarea', 'O prazo caiu seis dias');
  await page.focus('#story li:nth-child(2) textarea');
  await page.keyboard.press('Alt+ArrowDown');
  assert.equal(await page.inputValue('#story li:nth-child(3) textarea'), 'O prazo caiu seis dias');
  assert.equal(await page.evaluate(() => document.activeElement.value), 'O prazo caiu seis dias');
  await page.click('#undo');
  assert.equal(await page.inputValue('#story li:nth-child(2) textarea'), 'O prazo caiu seis dias');
  await page.click('#story-add');
  assert.equal(await page.isDisabled('#approve'), true);
  await page.click('#undo');
  await page.click('#approve');
  await page.waitForSelector('#preview svg');
  assert.equal(await page.isVisible('#revise'), false);

  await page.focus('#thumbs [aria-current]');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.textContent('#slide-position'), '2 de 3');
  assert.equal(await page.inputValue('#notes'), 'n2');
  await page.fill('#panel-edit textarea', 'Título novo');
  await page.waitForFunction(() => document.querySelector('#preview').textContent === 'Título novo');
  await page.click('#duplicate');
  assert.equal(await page.locator('#thumbs li').count(), 4);
  await page.click('#delete');
  assert.equal(await page.locator('#thumbs li').count(), 3);

  await page.selectOption('#deck-mode', 'live');
  assert.equal(await page.getAttribute('#preview svg', 'data-mode'), 'live');
  await page.selectOption('#deck-theme', 'palco');
  assert.equal(await page.getAttribute('#preview svg', 'data-theme'), 'palco');

  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForSelector('#preview svg');
  assert.equal(await page.locator('#thumbs li').count(), 3);
  assert.equal(await page.inputValue('#deck-theme'), 'palco');
  assert.match(await page.textContent('#thumbs'), /Título novo/);
  assert.deepEqual(page.failures, []);
});

test('ponto que bloqueia impede exportar, e a exportação assumida diz o que ficou aberto', async (t) => {
  const page = await open(t);
  await toSlides(page);
  assert.equal(await page.isEnabled('#export'), true);
  const [first] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  assert.equal(first.suggestedFilename(), 'Compras 2025.pptx');

  await page.click('#thumbs li:nth-child(3) button');
  await page.fill('#panel-edit textarea', 'São 999 pedidos');
  await page.waitForFunction(() => document.querySelector('#export').disabled);
  assert.equal(await page.isVisible('#save-again'), false);
  await page.click('#thumbs li:nth-child(1) button');
  await page.click('#tab-quality');
  await page.click('#panel-quality button.block');
  assert.equal(await page.textContent('#slide-position'), '3 de 3');
  await page.click('#export-anyway');
  assert.match(await page.textContent('#dialog'), /1 ponto sem resolver[\s\S]*3\. São 999 pedidos: O número 999 não está/);
  const [forced] = await Promise.all([page.waitForEvent('download'), page.click('#dialog-ok')]);
  assert.ok(forced);
  assert.deepEqual(page.failures, []);
});

test('defeito apontado pela auditoria do arquivo pede confirmação', async (t) => {
  const page = await open(t);
  await toSlides(page);
  await page.evaluate(() => { window.defeitos = ['id repetido no slide 2']; });
  await page.click('#export');
  await page.waitForSelector('#dialog[open]');
  assert.match(await page.textContent('#dialog'), /id repetido no slide 2/);
  await page.click('#dialog-cancel');
  assert.equal(await page.isVisible('#save-again'), false);
});

test('com IA: roteiro, corpos, ajuste e download pelo claude.use', async (t) => {
  const page = await open(t, { claude: CLAUDE });
  await addFile(page, 'a.txt');
  assert.equal(await page.evaluate(() => window.pedidos.length), 0);
  await page.click('#generate-ai');
  await page.waitForSelector('#story li');
  await page.click('#approve');
  await page.waitForSelector('#preview svg');
  await page.click('#thumbs li:nth-child(2) button');
  await page.fill('#revise-text', 'encurte');
  await page.click('#revise-go');
  await page.waitForFunction(() => document.querySelector('#preview').textContent === 'Ajustado: encurte');
  await page.click('#undo');
  assert.equal(await page.textContent('#preview'), 'O prazo caiu');
  assert.deepEqual(await page.evaluate(() => window.pedidos), [
    { prompt: 'p1', cache: false }, { prompt: 'p2', cache: false }, { prompt: 'encurte', cache: false }]);

  await page.evaluate(() => { window.recusar = true; });
  await page.click('#export');
  await page.waitForSelector('#notice:not([hidden])');
  assert.match(await page.textContent('#notice'), /Salvar arquivo/);
  await page.evaluate(() => { window.recusar = false; });
  await page.click('#save-again');
  await page.waitForFunction(() => window.salvos.length === 1);
  assert.deepEqual(await page.evaluate(() => window.salvos), [{ filename: 'Compras 2025.pptx', blob: true }]);
  assert.deepEqual(page.failures, []);
});

test('erros da IA viram texto humano e Parar interrompe', async (t) => {
  const page = await open(t, { claude: CLAUDE });
  await addFile(page, 'a.txt');
  await page.waitForSelector('#readout-list article');
  for (const code of ['not_granted', 'rate_limited', 'sampling_disabled', 'invalid_json', 'refused', 'upstream_error', 'session_expired', 'cancelled', 'prompt_too_large']) {
    await page.evaluate((value) => { window.erroIa = value; }, code);
    await page.click('#generate-ai');
    await page.waitForSelector('#notice:not([hidden])');
    const text = await page.textContent('#notice-text');
    assert.doesNotMatch(text, new RegExp(code));
    assert.ok(text.length > 20, code);
    await page.click('#notice-close');
  }
  await page.evaluate(() => { window.erroIa = null; window.travar = true; });
  await page.click('#generate-ai');
  await page.waitForFunction(() => /caracteres recebidos/.test(document.querySelector('#progress-detail').textContent));
  await page.click('#stop');
  await page.waitForSelector('#notice:not([hidden])');
  assert.match(await page.textContent('#notice'), /Interrompido/);
  assert.equal(await page.isVisible('#progress'), false);
  assert.equal(await page.isEnabled('#generate-ai'), true);
  // Leitura de arquivo que ignora o signal também para.
  await addFile(page, 'lento.txt');
  await page.click('#stop');
  await page.waitForSelector('#progress', { state: 'hidden' });
});

test('claude.use que nunca responde não trava a página', async (t) => {
  const page = await open(t, { claude: 'window.claude = { use: () => new Promise(() => {}) }' });
  await addFile(page, 'a.txt');
  await page.click('#generate-ai');
  assert.match(await page.textContent('#progress-detail'), /Conectando/);
  await page.click('#stop');
  await page.click('#generate-rules');
  await page.click('#approve');
  await page.waitForSelector('#preview svg');
});

test('outro chat: JSON com cerca de código, corpos por id, título aprovado preservado', async (t) => {
  const page = await open(t);
  await addFile(page, 'a.txt');
  await page.click('#chat-story summary');
  await page.click('#chat-story [data-chat-copy]');
  await page.waitForFunction(() => document.querySelector('#chat-story [data-chat-status]').textContent);
  await page.fill('#chat-story-answer', 'desculpe, não consegui');
  await page.click('#chat-story [data-chat-use]');
  assert.match(await page.textContent('#notice'), /não há JSON/);
  await page.fill('#chat-story-answer', 'Aqui está:\n```json\n{"title":"T","slides":[{"id":"s1","type":"cover","title":"Capa"},{"id":"s2","type":"blocks","title":"Um"}]}\n```');
  await page.click('#chat-story [data-chat-use]');
  await page.fill('#story li:nth-child(2) textarea', 'Título aprovado');
  await page.click('#approve');
  assert.equal(await page.evaluate(() => document.querySelector('#chat-bodies').open), true);
  await page.fill('#chat-bodies-answer', '{"slides":[{"id":"s2","type":"kpi","title":"Outro","blocks":[{"label":"L","text":"Texto"}]}]}');
  await page.click('#chat-bodies [data-chat-use]');
  await page.waitForSelector('#preview svg');
  assert.match(await page.textContent('#thumbs'), /Título aprovado/);
  await page.click('#thumbs li:nth-child(2) button');
  assert.match(await page.textContent('#panel-edit'), /Blocos de texto/);
  assert.deepEqual(page.failures, []);
});

test('nenhuma rolagem lateral e alvos de 44px em 360, 768 e 1440', async (t) => {
  for (const width of [360, 768, 1440]) {
    const page = await open(t, { viewport: { width, height: 800 } });
    const verify = async (view) => {
      const report = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        small: [...document.querySelectorAll('button, .button, select, summary, input:not([type=file], [type=radio], [type=checkbox]), textarea')]
          .filter((el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().height < 43.5)
          .map((el) => el.id || el.textContent),
        font: [...document.querySelectorAll('input:not([type=file], [type=radio], [type=checkbox]), select, textarea')]
          .filter((el) => el.checkVisibility() && parseFloat(getComputedStyle(el).fontSize) < 16).map((el) => el.id),
      }));
      assert.deepEqual(report, { overflow: 0, small: [], font: [] }, `${view} em ${width}px`);
    };
    await verify('material');
    await addFile(page, 'a.txt');
    await page.waitForSelector('#readout-list article');
    await verify('leitura');
    await page.click('#generate-rules');
    await page.waitForSelector('#story li');
    await verify('roteiro');
    await page.click('#approve');
    await page.waitForSelector('#preview svg');
    await verify('slides');
  }
});

test('começar de novo pede confirmação e apaga o que estava guardado', async (t) => {
  const page = await open(t);
  await toSlides(page);
  await page.click('#nav-material');
  await page.click('#reset');
  await page.click('#dialog-cancel');
  assert.equal(await page.locator('#file-list li').count(), 1);
  await page.click('#reset');
  await page.click('#dialog-ok');
  await page.waitForSelector('#dropzone');
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#file-list li').count(), 0);
});
