// Ponta a ponta no aplicativo servido, com os módulos de verdade. Grava .pptx e prévias em tests/out/;
// `sh tests/imagens.sh` converte os .pptx em imagens para conferência a olho.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { historia, corpos } from './fixtures/ia-exemplo.js';

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch {
    return require(join(execSync('npm root -g').toString().trim(), 'playwright'));
  }
}

const APP = fileURLToPath(new URL('../app/', import.meta.url));
const OUT = fileURLToPath(new URL('./out/', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let server;
let browser;
let base;

before(async () => {
  server = http.createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    try {
      const file = path === '/' ? 'index.html' : normalize(path);
      const body = await readFile(join(APP, file));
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

async function open(t, init) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  t.after(() => context.close());
  await context.route((url) => url.hostname !== '127.0.0.1', (route) => route.abort());
  const page = await context.newPage();
  page.failures = [];
  page.on('pageerror', (error) => page.failures.push(error.message));
  if (init) await page.addInitScript(init.script, init.data);
  await page.goto(base);
  await page.waitForSelector('#themes input');
  return page;
}

async function read(page, files) {
  if (files) await page.setInputFiles('#file-input', await Promise.all(files.map(async (f) => (typeof f !== 'string' ? f
    : { name: f, mimeType: 'application/octet-stream', buffer: await readFile(join(FIXTURES, f)) }))));
  else await page.click('#use-example');
  await page.waitForSelector('#readout-list article', { timeout: 60000 });
  await page.waitForSelector('#progress', { state: 'hidden' });
}

async function choose(page, mode, theme) {
  await page.locator(`#mode-${mode}`).check({ force: true });
  if (theme) await page.locator(`#themes input[value="${theme}"]`).check({ force: true });
}

const quality = async (page) => {
  await page.click('#tab-quality');
  return page.innerText('#panel-quality');
};

/** Percorre os slides, guarda a prévia de cada um e devolve quantos são. */
async function savePreviews(page, folder) {
  await rm(join(OUT, folder), { recursive: true, force: true });
  await mkdir(join(OUT, folder), { recursive: true });
  const count = await page.locator('#thumbs li').count();
  for (let i = 1; i <= count; i += 1) {
    await page.click(`#thumbs li:nth-child(${i}) button`);
    await page.locator('#preview').screenshot({ path: join(OUT, folder, `previa-${String(i).padStart(2, '0')}.png`) });
  }
  return count;
}

/** Abre o arquivo salvo na própria página (JSZip e auditPptx) e devolve o que há dentro. */
const inspect = (page, bytes) => page.evaluate(async (data) => {
  const { auditPptx } = await import('./js/pptx.js');
  const blob = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]);
  const zip = await window.JSZip.loadAsync(blob);
  const names = Object.keys(zip.files);
  const slides = names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  const xml = (await Promise.all(slides.map((n) => zip.file(n).async('string')))).join('');
  return {
    problems: await auditPptx(blob), slides: slides.length, tables: (xml.match(/<a:tbl>/g) || []).length,
    charts: names.filter((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n)).length,
    notes: names.filter((n) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n)).length, text: xml.replace(/<[^>]+>/g, ' '),
  };
}, bytes.toString('base64'));

async function exportByDownload(page, folder) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  const path = join(OUT, folder, 'deck.pptx');
  await download.saveAs(path);
  return inspect(page, await readFile(path));
}

for (const mode of ['read', 'live']) {
  test(`exemplo, só regras, modo ${mode}: exporta sem nada que bloqueie`, async (t) => {
    const page = await open(t);
    await read(page);
    await choose(page, mode);
    await page.click('#generate-rules');
    await page.waitForSelector('#story li');
    assert.match(await page.textContent('#approve-hint'), /Rascunho sem IA: trechos do arquivo, na ordem do arquivo/);
    const titles = await page.locator('#story textarea').evaluateAll((all) => all.map((el) => el.value));
    assert.ok(titles.includes('Aços Horizonte concentra 25% do gasto'), titles.join('\n'));
    assert.ok(titles.includes('Realizado ficou 3,3% abaixo do previsto'), titles.join('\n'));
    // Nota de rodapé de planilha e aviso de abertura não são achados.
    assert.ok(!titles.some((title) => /O documento trata de|inventados/.test(title)), titles.join('\n'));
    await page.click('#approve');
    await page.waitForSelector('#preview svg');
    const count = await savePreviews(page, `regras-${mode}`);
    const report = await quality(page);
    assert.match(report, /Nada impede a exportação/);
    assert.doesNotMatch(report, /T25/);
    const file = await exportByDownload(page, `regras-${mode}`);
    assert.deepEqual(file.problems, []);
    assert.equal(file.slides, count);
    assert.ok(file.charts >= 3, String(file.charts));
    assert.ok(file.text.includes('17.696'));
    assert.deepEqual(page.failures, []);
  });

  test(`exemplo, com IA simulada, modo ${mode}: história, corpos e arquivo pelo claude.use`, async (t) => {
    const page = await open(t, {
      data: { historia, corpos: corpos[mode] },
      script: ({ historia: story, corpos: written }) => {
        window.pedidos = [];
        window.salvo = null;
        const answer = (prompt) => {
          if (/escreva só a história/.test(prompt)) return story;
          const wanted = prompt.split('Slides que você deve escrever agora')[1].split('\nRegras\n')[0];
          return { slides: written.filter((s) => wanted.includes(`"id":"${s.id}"`)) };
        };
        window.claude = {
          use: async (name) => ({
            sample: {
              json: async (prompt, { onText, signal }) => {
                window.pedidos.push(prompt);
                const text = JSON.stringify(answer(prompt));
                for (let i = 1; i <= 3; i += 1) {
                  await new Promise((resolve) => setTimeout(resolve, 5));
                  if (signal?.aborted) throw { code: 'cancelled', message: '' };
                  onText?.({ text: text.slice(0, (text.length * i) / 3), delta: '' });
                }
                return JSON.parse(text);
              },
            },
            downloads: {
              save: async ({ filename, data }) => {
                const bytes = new Uint8Array(await data.arrayBuffer());
                let binary = '';
                for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
                window.salvo = { filename, base64: btoa(binary) };
              },
            },
          })[name] || null,
        };
      },
    });
    await read(page);
    await choose(page, mode, mode === 'live' ? 'palco' : undefined);
    await page.click('#generate-ai');
    await page.waitForSelector('#story li');
    assert.equal(await page.locator('#story li').count(), historia.slides.length);
    assert.match(await page.textContent('#gaps-list'), /quanto custa executar/);
    await page.click('#approve');
    await page.waitForSelector('#preview svg');

    // 1 pedido da história e 10 corpos em lotes de 5: mais que isso seria rodada de correção.
    const prompts = await page.evaluate(() => window.pedidos);
    assert.equal(prompts.length, 3, prompts.slice(3).map((p) => p.match(/barrou:[\s\S]{0,600}/)?.[0]).join('\n'));
    assert.ok(prompts[0].includes('[A2.b5] TABELA'), 'a tabela de fornecedores vai no pedido');

    const count = await savePreviews(page, `ia-${mode}`);
    assert.equal(count, historia.slides.length);
    const report = await quality(page);
    assert.match(report, /Nada impede a exportação/);
    assert.doesNotMatch(report, /Vale revisar/, report);

    await page.click('#export');
    await page.waitForFunction(() => window.salvo);
    const saved = await page.evaluate(() => window.salvo);
    assert.equal(saved.filename, 'Desempenho de compras em 2025.pptx');
    const bytes = Buffer.from(saved.base64, 'base64');
    await writeFile(join(OUT, `ia-${mode}`, 'deck.pptx'), bytes);
    const file = await inspect(page, bytes);
    assert.deepEqual(file.problems, []);
    assert.deepEqual([file.slides, file.charts, file.tables], [count, 3, 1]);
    assert.ok(file.notes >= count - 1, String(file.notes));
    assert.deepEqual(page.failures, []);
  });
}

test('arquivos difíceis de uma vez: duas colunas, windows-1252, senha e corrompido', async (t) => {
  const page = await open(t);
  await read(page, ['duas-colunas.pdf', 'vendas-1252.csv', 'com-senha.pdf', 'ata.txt',
    { name: 'quebrado.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('isto não é um zip') },
    { name: 'quebrado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 lixo') }]);
  assert.equal(await page.locator('#file-list li').count(), 6);
  const readout = await page.innerText('#readout-list');
  assert.doesNotMatch(readout, /�|Ã[\u0080-\u00bf]/);
  assert.match(readout, /senha/i);
  await page.click('#generate-rules');
  await page.waitForSelector('#story li');
  await page.click('#approve');
  await page.waitForSelector('#preview svg');
  const count = await savePreviews(page, 'dificeis');
  assert.match(await quality(page), /Nada impede a exportação/);
  const file = await exportByDownload(page, 'dificeis');
  assert.deepEqual(file.problems, []);
  assert.equal(file.slides, count);
  assert.deepEqual(page.failures, []);
});

test('só arquivo corrompido: avisa e não deixa gerar', async (t) => {
  const page = await open(t);
  await read(page, [{ name: 'quebrado.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK lixo') }]);
  assert.match(await page.innerText('#readout-list'), /quebrado\.xlsx/);
  assert.equal(await page.isDisabled('#generate-rules'), true);
  assert.deepEqual(page.failures, []);
});

test('outro chat: número por extenso inventado impede a exportação', async (t) => {
  for (const [takeaway, level] of [
    ['Vinte e sete fornecedores atrasaram e a multa seria de quinze milhões de reais.', 'block'],
    ['Doze fornecedores atrasaram.', 'block'],
    ['O atraso triplicou e metade dos contratos foi cancelada.', 'warn'],
  ]) {
    const page = await open(t);
    await read(page);
    await page.click('#chat-story summary');
    await page.fill('#chat-story-answer', JSON.stringify(historia));
    await page.click('#chat-story [data-chat-use]');
    await page.waitForSelector('#story li');
    await page.click('#chat-bodies summary');
    await page.fill('#chat-bodies-answer', JSON.stringify({ slides: corpos.read.map((s) => (s.id === 's7' ? { ...s, takeaway } : s)) }));
    await page.click('#chat-bodies [data-chat-use]');
    await page.waitForSelector('#preview svg');
    const text = await quality(page);
    if (level === 'block') assert.doesNotMatch(text, /Nada impede a exportação/, takeaway);
    else assert.match(text, /Nada impede a exportação[\s\S]*metade[\s\S]*triplicou/, takeaway);
    assert.match(text, /R20/, takeaway);
    assert.deepEqual(page.failures, []);
  }
});
