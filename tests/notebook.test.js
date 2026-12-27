// O botão do NotebookLM, no Chromium, com o computador da pessoa simulado: arquivos numa pasta temporária e um "uv" de mentira.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, execSync } from 'node:child_process';
import { access, chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const APP = fileURLToPath(new URL('../app/', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain' };
let server; let browser; let base; let home;

const UV = `#!/usr/bin/env node
const fs = require('fs'); const path = require('path'); const args = process.argv.slice(2); const home = path.resolve(__dirname, '../..');
const say = (o) => console.log(JSON.stringify(o));
if (args.includes('login')) { if (!fs.existsSync(home + '/recusa')) fs.writeFileSync(home + '/entrou', ''); process.exit(0); }
const order = JSON.parse(fs.readFileSync(args.at(-1), 'utf8'));
fs.writeFileSync(home + '/visto.json', JSON.stringify({ args, order, files: order.arquivos.map((f) => fs.readFileSync(f).toString('base64')) }));
say({ etapa: 'Enviando o material ao NotebookLM' });
if (!fs.existsSync(home + '/entrou')) { say({ erro: 'O login do Google falta ou venceu.', login: true }); process.exit(1); }
if (fs.existsSync(home + '/demora')) setInterval(() => {}, 1000);
else say({ pronta: { pptx: home + '/Downloads/x.pptx', pdf: home + '/Downloads/x.pdf' }, caderno: 'c1' });
`;

before(async () => {
  server = http.createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(req.url.split('?')[0]));
    try { const body = await readFile(join(APP, path === '/' ? 'index.html' : path)); res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream', ...(path === '/' ? { 'content-type': 'text/html' } : {}) }).end(body); } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}/`;
  browser = await playwright.chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

async function open(kind, state = 'available') {
  home = await mkdtemp(join(tmpdir(), 'nlm-'));
  await mkdir(join(home, '.local/bin'), { recursive: true });
  await writeFile(join(home, '.local/bin/uv'), UV);
  await chmod(join(home, '.local/bin/uv'), 0o755);
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const real = (p) => p.replace(/^~/, home);
  const children = new Map();
  await page.exposeFunction('pc', async (what, ...a) => {
    if (what === 'exists') return access(real(a[0])).then(() => true, () => false);
    if (what === 'mkdir') return void await mkdir(real(a[0]), { recursive: true });
    if (what === 'write') return writeFile(real(a[0]), Buffer.from(a[1], 'base64'));
    if (what === 'rm') return rm(real(a[0]), { recursive: true, force: true });
    if (what === 'home') return home;
    if (what === 'kill') return void children.get(a[0]).kill();
    if (what === 'spawn') {
      const child = spawn(a[1], a[2]);
      children.set(a[0], child);
      const send = (...x) => page.evaluate((y) => window.fromPc(...y), [a[0], ...x]).catch(() => {});
      child.stdout.on('data', (d) => send('out', String(d)));
      child.stderr.on('data', (d) => send('err', String(d)));
      child.on('close', (code) => send('close', code));
    }
    return undefined;
  });
  await page.addInitScript(({ kind: k, state: s }) => {
    window.did = [];
    const install = { state: async () => s, request: async () => { window.did.push('request'); return 'installed'; }, open: async () => { window.did.push('open'); return 'opened'; } };
    const b64 = (data) => btoa(typeof data === 'string' ? String.fromCharCode(...new TextEncoder().encode(data)) : Array.from(data, (c) => String.fromCharCode(c)).join(''));
    const running = new Map();
    window.fromPc = (id, what, value) => (running.get(id)[what] || []).forEach((f) => f(value));
    const spawned = (command, args) => {
      const id = running.size; const on = {}; running.set(id, on);
      const add = (key) => (event, f) => { (on[key || event] ||= []).push(f); };
      window.pc('spawn', id, command, args);
      return { stdout: { on: add('out') }, stderr: { on: add('err') }, on: add(''), kill: () => { window.did.push('kill'); return window.pc('kill', id); } };
    };
    const app = {
      install, os: { homedir: () => window.pc('home') }, childProcess: { spawn: spawned }, app: { dock: { setIcon: async (url) => { window.did.push(url.slice(0, 15)); } } },
      shell: { openPath: async (p) => { window.did.push(`abre ${p}`); }, showItemInFolder: async () => {} },
      fs: { exists: (p) => window.pc('exists', p), mkdir: (p) => window.pc('mkdir', p), rm: (p) => window.pc('rm', p), writeFile: (p, d) => window.pc('write', p, b64(d)) },
    };
    window.claude = { use: async (name) => (name !== 'desktop' || k === 'none' ? null : k === 'app' ? app : { install }) };
  }, { kind, state });
  await page.goto(base);
  await page.setInputFiles('#file-input', [
    { name: 'aula.md', mimeType: 'text/markdown', buffer: Buffer.from('# Luto\n\nO prazo caiu de 48 dias para 42 dias.') },
    { name: 'gastos.tsv', mimeType: 'text/tab-separated-values', buffer: Buffer.from('Fornecedor\tValor\nAços Horizonte\t10\nLigas\t20\n') },
  ]);
  await page.waitForFunction(() => !document.querySelector('#notebook').disabled);
  return { page, errors };
}

test('no app: pede o login, gera, mostra o arquivo e limpa a cópia de trabalho', async () => {
  const { page, errors } = await open('app');
  await page.fill('#audience', 'Turma de Psicologia');
  await page.click('#notebook');
  await page.getByRole('heading', { name: 'Entrar na conta do Google' }).waitFor();
  await page.click('#dialog-ok');
  await page.getByRole('heading', { name: 'Os slides do NotebookLM estão prontos' }).waitFor();
  const seen = JSON.parse(await readFile(join(home, 'visto.json'), 'utf8'));
  assert.deepEqual(seen.args.slice(0, 2), ['run', '--script']);
  assert.match(await readFile(seen.args[2], 'utf8'), /async def atender/);
  assert.match(seen.order.instrucoes, /Público: Turma de Psicologia\./);
  assert.deepEqual([seen.order.formato, seen.order.idioma], ['detalhado', 'pt_BR']);
  const [original, sheet] = seen.files.map((f) => Buffer.from(f, 'base64').toString());
  assert.equal(original, '# Luto\n\nO prazo caiu de 48 dias para 42 dias.');
  assert.match(sheet, /\| Fornecedor \| Valor \|\n\| --- \| --- \|\n\| Aços Horizonte \| 10 \|\n\| Ligas \| 20 \|/);
  assert.match(await page.textContent('#dialog-body'), /Foi como texto, sem o arquivo original: gastos\.tsv/);
  await page.getByRole('button', { name: 'Abrir o .pptx' }).click();
  assert.ok((await page.evaluate(() => window.did)).some((d) => d.endsWith('/Downloads/x.pptx')));
  assert.deepEqual((await readdir(join(home, '.notebooklm-slides'))), ['apresentador.py']);
  assert.deepEqual(errors, []);
  await page.close();
});

test('login feito e acesso ainda recusado: explica, sem pedir o login de novo', async () => {
  const { page } = await open('app');
  await writeFile(join(home, 'recusa'), '');
  await page.click('#notebook');
  await page.getByRole('heading', { name: 'Entrar na conta do Google' }).waitFor();
  await page.click('#dialog-ok');
  await page.getByText('o NotebookLM ainda recusou o acesso').waitFor();
  assert.equal(await page.evaluate(() => document.querySelector('#dialog').open), false);
  await page.close();
});

test('Parar encerra o programa', async () => {
  const { page } = await open('app');
  await writeFile(join(home, 'entrou'), '');
  await writeFile(join(home, 'demora'), '');
  await page.click('#notebook');
  await page.getByText('Enviando o material ao NotebookLM').waitFor();
  await page.click('#stop');
  await page.getByText('Interrompido. Nada foi alterado.').waitFor();
  assert.ok((await page.evaluate(() => window.did)).includes('kill'));
  await page.close();
});

test('sem o uv, diz o que falta', async () => {
  const { page } = await open('app');
  await rm(join(home, '.local'), { recursive: true });
  if (!await access('/usr/local/bin/uv').then(() => true, () => false)) {
    await page.click('#notebook');
    await page.getByText('falta no computador o programa "uv"').waitFor();
  }
  await page.close();
});

test('fora do app, oferece instalar, abrir ou explica', async () => {
  for (const [kind, state, name, said] of [['page', 'available', 'Instalar o app Apresentador', 'request'], ['page', 'installed', 'Abrir o app Apresentador', 'open'], ['none', '', null, null]]) {
    const { page } = await open(kind, state);
    assert.equal(await page.textContent('#notebook'), { available: 'Instalar o app para gerar no NotebookLM', installed: 'Abrir o app para gerar no NotebookLM' }[state] || 'Gerar no NotebookLM');
    await page.click('#notebook');
    await page.getByRole('heading', { name: 'O NotebookLM precisa do app no computador' }).waitFor();
    if (name) { await page.getByRole('button', { name }).click(); assert.deepEqual(await page.evaluate(() => window.did), [said]); assert.equal(await page.evaluate(() => document.querySelector('#dialog').open), false); }
    else assert.match(await page.textContent('#dialog-body'), /Instalar como app/);
    await page.close();
  }
});

test('a galeria mostra o slide em cada figura, e o clique troca a forma', async () => {
  const { page, errors } = await open('none');
  await page.setInputFiles('#file-input', [{ name: 'c.md', mimeType: 'text/markdown', buffer: Buffer.from('# Compras\n\n## O que muda\n\n- Pedido: sai no mesmo dia.\n- Estoque: confere a nota.\n- Fiscal: libera o pagamento.\n') }]);
  await page.waitForFunction(() => !document.querySelector('#generate-rules').disabled);
  await page.click('#generate-rules');
  if (await page.isVisible('#approve')) await page.click('#approve');
  await page.locator('#thumbs li').first().waitFor();
  while (!await page.locator('.figures option[value="mapa"]').count()) await page.click('#next-slide');
  await page.click('details:has(.gallery) summary');
  const card = page.locator('.gallery button', { hasText: 'Mapa de ideias' });
  await card.waitFor();
  assert.equal(await page.locator('.gallery button').count(), await page.locator('.gallery button > svg').count());
  await card.click();
  await page.locator('.gallery button[aria-pressed="true"]', { hasText: 'Mapa de ideias' }).waitFor();
  assert.deepEqual(errors, []);
  await page.close();
});
