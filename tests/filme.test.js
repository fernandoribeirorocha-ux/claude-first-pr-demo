// O filme, a trilha, a gravação e as animações do .pptx. A tabela de tempos é conferida no Node; imagem, som e vídeo, no Chromium.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { layoutDeck } from '../app/js/layout.js';
import { beatsOf, textOf } from '../app/js/beats.js';
import { prepareFilm, faintest, readable } from '../app/js/film.js';
import { readingLine, recallPlan, recallScene, withRecalls } from '../app/js/lesson.js';
import { buildPptx, auditPptx } from '../app/js/pptx.js';
import { veilOf } from '../app/js/media.js';
import { contrast, mix, getTheme, FILM_THEMES } from '../app/js/config.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const APP = fileURLToPath(new URL('../app/', import.meta.url));
vm.runInThisContext(await readFile(join(APP, 'vendor/jszip.min.js'), 'utf8'));
const { JSZip } = globalThis;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

const cells = (rows) => rows.map((r) => r.map((value) => ({ text: String(value), value })));
const sources = [{ id: 'A1', name: 'dados.xlsx', kind: 'xlsx', lang: 'pt-BR', warnings: [], blocks: [{ id: 'A1.b1', type: 'table', loc: 'aba 1', table: { name: 'Setores', columns: [{ name: 'Setor', type: 'text' }, { name: 'Valor', type: 'number' }], rows: cells([['Norte', 30], ['Sul', 22], ['Leste', 12]]) } }] }];
const deck = {
  title: 'Prazo e custo', lang: 'pt-BR', mode: 'read', slides: [
    { type: 'cover', title: 'Prazo e custo em 2025' },
    { type: 'summary', title: 'O prazo caiu em todas as frentes', kicker: 'Resumo', bullets: ['Primeira ideia do resumo', 'Segunda ideia do resumo', 'Terceira ideia', 'Quarta ideia', 'Quinta ideia', 'Sexta ideia'] },
    { type: 'chart', title: 'Norte concentra o gasto', chart: { kind: 'bar', tableRef: 'A1.b1', category: 'Setor', series: ['Valor'], highlight: 'Norte' }, takeaway: 'Norte soma 30.' },
    { type: 'kpi', title: 'O gasto caiu 12,5%', kpis: [{ value: '12,5%', label: 'queda' }, { value: '1.240', label: 'pedidos' }, { value: '3', label: 'frentes' }] },
    { type: 'table', title: 'Os setores', table: { tableRef: 'A1.b1' } },
    { type: 'process', title: 'Três etapas bastam', steps: [{ label: 'Ler', text: 'a' }, { label: 'Decidir', text: 'b' }, { label: 'Fazer', text: 'c' }] },
    { type: 'closing', title: 'Pedimos a aprovação', bullets: ['Prazo menor', 'Custo menor'], nextStep: 'Aprovar até 30/01' },
  ].map((s, i) => ({ id: `s${i + 1}`, refs: ['A1.b1'], notes: '', ...s })),
};
const options = { mode: 'read', theme: 'petroleo' };

test('nenhum elemento do slide fica fora das ideias, e nenhum entra duas vezes', () => {
  for (const mode of ['read', 'live', 'filme']) for (const theme of ['petroleo', 'carmim', 'grafite', 'palco', 'filme-petroleo']) {
    for (const scene of layoutDeck(deck, sources, { mode, theme })) {
      const used = beatsOf(scene).flatMap((b) => b.els);
      const wanted = scene.elements.filter((e) => !['footer', 'pagenum'].includes(e.role));
      assert.equal(new Set(used).size, used.length, `${scene.type}/${mode}/${theme}: repetido`);
      assert.deepEqual(wanted.filter((e) => !used.includes(e)).map((e) => e.role || e.shape), [], `${scene.type}/${mode}/${theme}`);
      assert.equal(beatsOf(scene)[0].kind, 'title');
    }
  }
});

test('o próximo passo do fecho entra por último, com o painel dele', () => {
  const scene = layoutDeck(deck, sources, { mode: 'filme', theme: 'filme-petroleo' }).at(-1);
  const last = beatsOf(scene).filter((b) => b.kind === 'item').at(-1);
  assert.match(last.els.map(textOf).join(' '), /Aprovar\s+até\s+30\/01/);
  assert.ok(last.els.some((e) => e.kind === 'shape' && e.shape === 'rect'));
});

test('tempos: ordem, leitura e paradas', async () => {
  for (const style of ['cinema', 'sobrio']) for (const cut of ['completo', 'trailer']) for (const still of [false, true]) {
    const film = await prepareFilm(deck, sources, options, { style, cut, still });
    const where = `${style}/${cut}/${still}`;
    let t = -1;
    for (const shot of film.shots) {
      assert.ok(shot.enter >= t - 1e-6 && shot.end > shot.start, where);
      t = shot.end;
      shot.beats.forEach((b, k) => {
        assert.ok(b.at + b.dur <= shot.end + 0.01, `${where}: ${b.kind} termina depois do plano`);
        const next = shot.beats[k + 1]?.at ?? shot.end;
        if (b.kind !== 'source') assert.ok(next - b.at >= Math.min(1.3, 0.2 * b.words), `${where}: ${b.words} palavras em ${(next - b.at).toFixed(1)} s`);
      });
    }
    assert.ok(film.duration > t);
    film.stops.forEach((s, i) => assert.ok(!i || s.t > film.stops[i - 1].t, `${where}: parada ${i} fora de ordem`));
    assert.equal(film.stops.length, film.shots.reduce((n, s) => n + s.beats.filter((b) => b.kind !== 'source').length, 0));
  }
  const full = await prepareFilm(deck, sources, options, { cut: 'completo' });
  const short = await prepareFilm(deck, sources, options, { cut: 'trailer' });
  assert.ok(short.duration < full.duration * 0.75);
});

test('a legenda entra com o gráfico, e o trailer mostra o gráfico', async () => {
  const text = (role, words, x, y, w, h) => ({ kind: 'text', role, x, y, w, h, size: 14, lines: 1, valign: 'top', paras: [{ runs: [{ text: words }] }] });
  const [title, unit, legend, value, caption] = [text('title', 'O gasto caiu', 0.6, 0.5, 11, 0.8), text('label', 'Em R$ mil', 0.6, 1.5, 3, 0.25), text('label', 'Realizado', 0.8, 1.8, 1, 0.25), text('number', 'R$ 1.398 mil', 9, 1.5, 3, 0.6), text('body', 'dez/25', 9, 2.2, 3, 0.3)];
  const square = { kind: 'shape', shape: 'rect', x: 0.6, y: 1.85, w: 0.12, h: 0.12 };
  const chart = { kind: 'chart', x: 0.6, y: 2.2, w: 7.7, h: 4.3, data: { categories: ['a'] } };
  const beats = beatsOf({ type: 'chart', elements: [title, unit, square, legend, value, caption, chart] });
  assert.deepEqual(beats.map((b) => b.kind), ['title', 'chart', 'item']);
  assert.deepEqual(new Set(beats[1].els), new Set([unit, square, legend, chart]));
  assert.deepEqual(new Set(beats[2].els), new Set([value, caption]));
  const film = await prepareFilm(deck, sources, options, { cut: 'trailer' });
  assert.ok(film.shots.find((s) => s.scene.type === 'chart').beats.some((b) => b.kind === 'chart'));
});

test('cores do filme mantêm contraste de leitura', () => {
  for (const { colors: c, id } of Object.values(FILM_THEMES)) {
    for (const k of ['ink', 'text', 'muted', 'accent']) assert.ok(contrast(c[k], c.bg) >= 4.5, `${id}.${k}`);
    assert.ok(contrast(c.onAccent, c.accent) >= 4.5 && contrast(c.onAccentSoft, c.accent) >= 4.5, id);
  }
});

// ---------------------------------------------------------------- navegador

let server;
let browser;
let base;
before(async () => {
  server = http.createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    try {
      const body = await readFile(join(APP, normalize(path === '/' ? 'index.html' : path)));
      response.writeHead(200, { 'content-type': MIME[extname(path === '/' ? '.html' : path)] || (path === '/' ? MIME['.html'] : 'application/octet-stream') }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(t) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.failures = [];
  page.on('pageerror', (e) => page.failures.push(e.message));
  t.after(() => page.close());
  await page.goto(base);
  return page;
}

test('som e imagem: volume, silêncio da virada, quadro igual a si mesmo e vídeo íntegro', async (t) => {
  const page = await open(t);
  const got = await page.evaluate(async ({ deck, sources, options }) => {
    const { prepareFilm } = await import('./js/film.js');
    const { renderScore, loudness } = await import('./js/score.js');
    const { recordFilm } = await import('./js/video.js');
    const film = await prepareFilm(deck, sources, options, { cut: 'trailer' });
    const score = await renderScore(film);
    const level = (from, to) => { const d = score.getChannelData(0).subarray(from * 48000, to * 48000); return Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length); };
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
    const ctx = canvas.getContext('2d');
    const shot = (at) => { film.draw(ctx, at); return ctx.getImageData(0, 0, 640, 360).data; };
    const a = shot(6); shot(12); shot(2);
    const ink = (at) => { film.draw(ctx, at); const d = ctx.getImageData(0, 0, 640, 360).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200) n += 1; return n; };
    // A leitura do canvas pode trocar placa de vídeo por processador: tolera arredondamento, não diferença de desenho.
    const again = shot(6);
    let far = 0;
    let sum = 0;
    a.forEach((v, i) => { const d = Math.abs(v - again[i]); far = Math.max(far, d); sum += d; });
    const bright = film.shots.map((s) => ink(s.end - 0.1));
    const { blob, audio, video } = await recordFilm(film, { size: 720, score, to: 3 });
    const base64 = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result.split(',')[1]); r.readAsDataURL(blob); });
    return { loud: loudness(score), quiet: level(film.recapAt + 0.6, film.recapAt + 2), full: level(6, 10), far, mean: sum / a.length, bright, base64, audio, video, black: ink(0) };
  }, { deck, sources, options });
  assert.ok(Math.abs(got.loud.lufs + 16) < 1, `${got.loud.lufs} LUFS`);
  assert.ok(20 * Math.log10(got.loud.peak) < -1.5, `pico ${got.loud.peak}`);
  assert.ok(got.quiet < got.full * 0.6, `virada ${got.quiet} contra ${got.full}`);
  assert.ok(got.mean < 0.5 && got.far < 40, `o mesmo instante tem de dar o mesmo quadro: média ${got.mean}, maior ${got.far}`);
  assert.equal(got.black, 0, 'o filme abre do preto');
  got.bright.forEach((n, i) => assert.ok(n > 150, `plano ${i} sem texto visível`));
  const file = join(await mkdtemp(join(tmpdir(), 'filme-')), 'v.mp4');
  await writeFile(file, Buffer.from(got.base64, 'base64'));
  const head = await readFile(file);
  assert.equal(head.subarray(4, 8).toString(), 'ftyp');
  try {
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file]));
    const v = info.streams.find((s) => s.codec_type === 'video');
    assert.deepEqual([v.width, v.height, Number(v.nb_read_frames)], [1280, 720, 90]);
    assert.ok(info.streams.some((s) => s.codec_type === 'audio'));
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  assert.deepEqual(page.failures, []);
});

test('nas paradas de quem conduz, todo número já está no valor final', async (t) => {
  const page = await open(t);
  const wrong = await page.evaluate(async ({ deck, sources, options }) => {
    const { prepareFilm } = await import('./js/film.js');
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
    const ctx = canvas.getContext('2d');
    const said = [];
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function spy(text, ...rest) { said.push(text); return fillText.call(this, text, ...rest); };
    const film = await prepareFilm(deck, sources, options, {});
    const numbers = new Set(deck.slides.flatMap((s) => s.kpis || []).map((k) => k.value));
    const wrong = [];
    for (const { shot, t } of film.stops.filter((s) => film.shots[s.shot].scene.type === 'kpi')) {
      const beats = film.shots[shot].beats.filter((b) => b.at <= t && b.els.some((e) => e.role === 'number'));
      const due = beats.flatMap((b) => b.els.filter((e) => e.role === 'number').map((e) => e.paras[0].runs[0].text));
      said.length = 0;
      film.draw(ctx, t);
      wrong.push(...due.filter((n) => !said.includes(n)).map((n) => `${n} em ${t.toFixed(2)}`));
    }
    return { wrong, numbers: numbers.size };
  }, { deck, sources, options });
  assert.deepEqual(wrong.wrong, []);
  assert.equal(wrong.numbers, 3);
});

async function toSlides(page) {
  await page.click('#use-example');
  await page.waitForFunction(() => !document.querySelector('#generate-rules').disabled);
  await page.click('#generate-rules');
  await page.waitForSelector('#story li');
  await page.click('#approve');
  await page.waitForSelector('#preview svg');
}

test('sala de cinema: assistir, conduzir por clique, gravar e fechar', async (t) => {
  const page = await open(t);
  await toSlides(page);
  await page.click('#watch');
  await page.waitForFunction(() => !document.querySelector('#cinema-play').disabled);
  assert.match(await page.textContent('#cinema-status'), /planos|trilha/);
  await page.uncheck('#cinema-sound');
  await page.click('#cinema-play');
  await page.waitForFunction(() => Number(document.querySelector('#cinema-seek').value) > 0.8);
  await page.click('#cinema-play');
  const paused = await page.inputValue('#cinema-seek');
  await page.waitForTimeout(200);
  assert.equal(await page.inputValue('#cinema-seek'), paused);

  await page.click('#cinema-full');
  await page.waitForFunction(() => document.fullscreenElement?.id === 'cinema-room');
  await page.click('#cinema-full');
  await page.waitForFunction(() => !document.fullscreenElement);

  // Modo aula: ligado no Quadro, desligado no Sóbrio; a escolha da pessoa prevalece; no Trailer não se aplica.
  const ready = () => page.waitForFunction(() => !document.querySelector('#cinema-play').disabled);
  const pick = async (id, value) => { await page.selectOption(id, value); await ready(); };
  assert.equal(await page.isChecked('#cinema-lesson'), true);
  await pick('#cinema-style', 'sobrio');
  assert.equal(await page.isChecked('#cinema-lesson'), false);
  await page.check('#cinema-lesson');
  await ready();
  await pick('#cinema-style', 'cinema');
  assert.equal(await page.isChecked('#cinema-lesson'), true);
  await pick('#cinema-cut', 'trailer');
  assert.equal(await page.isDisabled('#cinema-lesson'), true);
  await pick('#cinema-cut', 'completo');
  await pick('#cinema-style', 'quadro');

  await page.check('#cinema-conduct');
  await page.focus('#cinema-play');
  const title = () => page.getAttribute('#cinema-canvas', 'aria-label');
  const first = await title();
  for (let i = 0; i < 12 && await title() === first; i += 1) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(60); }
  assert.notEqual(await title(), first, 'as setas levam ao slide seguinte');
  for (let i = 0; i < 14; i += 1) await page.keyboard.press('ArrowLeft');
  assert.equal(await title(), first);

  await page.click('#cinema-save');
  await page.waitForFunction(() => /Gravando o vídeo/.test(document.querySelector('#cinema-status').textContent));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => /interrompida/.test(document.querySelector('#cinema-status').textContent));
  assert.equal(await page.evaluate(() => document.querySelector('#cinema').open), true, 'Esc parou só a gravação');
  await page.click('#cinema-close');
  assert.equal(await page.evaluate(() => document.querySelector('#cinema').open), false);
  assert.deepEqual(page.failures, []);
});

test('imagem e vídeo de fundo chegam à prévia, ao .pptx e voltam depois de recarregar', async (t) => {
  const page = await open(t);
  await toSlides(page);
  const media = await page.evaluate(async () => {
    const { recordFilm } = await import('./js/video.js');
    const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 300 });
    canvas.getContext('2d').fillRect(0, 0, 400, 300);
    const png = await new Promise((r) => { canvas.toBlob(r); });
    const { blob } = await recordFilm({ shots: [], duration: 1, draw: (ctx, at) => { ctx.fillStyle = at > 0.5 ? 'red' : 'blue'; ctx.fillRect(0, 0, 1280, 720); } }, { size: 720 });
    const b64 = (b) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result.split(',')[1]); r.readAsDataURL(b); });
    return { png: await b64(png), mp4: await b64(blob) };
  });
  const put = (name, mimeType, data) => page.setInputFiles('#panel-edit .media input', { name, mimeType, buffer: Buffer.from(data, 'base64') });
  await put('fundo.png', 'image/png', media.png);
  await page.waitForSelector('#preview svg image');
  await page.click('#thumbs li:nth-child(2) button');
  await put('obra.mp4', 'video/mp4', media.mp4);
  await page.waitForFunction(() => document.querySelectorAll('#thumbs svg image').length >= 2);

  await page.selectOption('#deck-motion', 'clicks');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  const data = (await readFile(await download.path())).toString('base64');
  const file = await page.evaluate(async (b64) => {
    const { auditPptx } = await import('./js/pptx.js');
    const blob = await (await fetch(`data:application/zip;base64,${b64}`)).blob();
    const zip = await window.JSZip.loadAsync(await blob.arrayBuffer());
    const parser = new DOMParser();
    const names = Object.keys(zip.files);
    const slides = await Promise.all(names.filter((n) => /slides\/slide\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/), 10) - parseInt(b.match(/\d+/), 10)).map((n) => zip.file(n).async('string')));
    return { problems: await auditPptx(blob), names, slides, broken: slides.filter((x) => parser.parseFromString(x, 'text/xml').querySelector('parsererror')).length };
  }, data);
  assert.deepEqual(file.problems, []);
  assert.equal(file.broken, 0);
  assert.ok(file.names.some((n) => /media\/.*\.mp4$/.test(n)));
  assert.match(file.slides[1], /<a:videoFile r:link=/);
  assert.match(file.slides[1], /playFrom\(0\.0\)/);
  assert.match(file.slides[0], /<p:pic>/);
  assert.ok(file.slides.every((x) => x.includes('<p:transition')));
  assert.ok(file.slides.every((x) => (x.match(/nodeType="clickEffect"/g) || []).length <= 4));
  assert.ok(file.slides.filter((x) => x.includes('clickEffect')).length >= 5);

  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('#thumbs svg image').length >= 2);
  await page.click('#watch');
  await page.waitForFunction(() => !document.querySelector('#cinema-play').disabled);
  assert.deepEqual(page.failures, []);
});

test('quem pede menos movimento recebe o filme sem viagem de câmera', async (t) => {
  const page = await open(t);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await toSlides(page);
  await page.click('#watch');
  await page.waitForFunction(() => /câmera fica parada/.test(document.querySelector('#cinema-status').textContent));
  assert.deepEqual(page.failures, []);
});

test('véu: imagem escura pede menos que imagem clara, e o texto segue legível nas duas', () => {
  for (const [mode, theme] of [['read', 'petroleo'], ['filme', 'filme-petroleo'], ['live', 'palco']]) for (const scene of layoutDeck(deck, sources, { mode, theme })) {
    const [dark, light, any] = [veilOf(scene, [0, 60]), veilOf(scene, [200, 255]), veilOf(scene)];
    assert.ok(any.veil >= Math.max(dark.veil, light.veil) - 0.001 && any.veil <= 0.92, `${theme}/${scene.type}`);
    if (contrast(scene.bg, 'FFFFFF') > 4.5) assert.ok(dark.veil <= light.veil, `${theme}/${scene.type}`);
  }
});

// ---------------------------------------------------------------- o que ensina: foco, gráfico em três tempos e pausa

const step4 = [['Pedido', 'Nasce no sistema.'], ['Aprovação', 'O gestor confere.'], ['Recebimento', 'A nota entra.'], ['Pagamento', 'O banco liquida.']].map(([label, text]) => ({ label, text }));
const bar = (highlight) => ({ kind: 'bar', tableRef: 'A1.b1', category: 'Setor', series: ['Valor'], highlight });
const facts = (title) => ({ type: 'bullets', title, bullets: ['Um ponto', 'Outro ponto'] });
const aula = {
  title: 'Aula', lang: 'pt-BR', mode: 'read', slides: [
    { type: 'cover', title: 'Aula' }, { type: 'section', title: 'Processo' },
    { type: 'chart', title: 'Norte concentra o gasto', chart: bar('Norte'), takeaway: 'Norte soma 30.' },
    { type: 'process', title: 'A compra segue uma ordem', steps: step4, visual: { form: 'trilha' } },
    facts('O que se confere'), { type: 'section', title: 'Resultado' },
    { type: 'chart', title: 'O gasto por setor', chart: bar('Norte') },
    { type: 'blocks', title: 'Quatro áreas respondem', blocks: step4, visual: { form: 'cartoes' } },
    facts('O que muda'), { type: 'closing', title: 'Pedimos a aprovação', bullets: ['Prazo menor'] },
  ].map((s, i) => ({ id: `a${i + 1}`, refs: ['A1.b1'], notes: '', ...s })),
};
const filmOf = (style, more = {}) => prepareFilm(aula, sources, options, { style, cut: 'completo', ...more });
const tick = 60 / 84 / 2;

test('dentro de uma ideia, as formas são pintadas na ordem do slide', () => {
  const scenes = layoutDeck(aula, sources, { ...options, figures: 'auto' });
  assert.ok(scenes.some((s) => s.type === 'section' && s.elements.some((e) => e.icon)));
  for (const scene of scenes) for (const beat of beatsOf(scene)) {
    const at = beat.els.filter((e) => e.kind === 'shape' && !e.dots).map((e) => scene.elements.indexOf(e));
    assert.deepEqual(at, [...at].sort((a, b) => a - b), scene.type);
  }
});

test('foco: a ideia já lida baixa até onde o texto ainda se lê, e o Sóbrio não muda', async () => {
  for (const style of ['quadro', 'lousa', 'cinema', 'sobrio']) {
    const film = await filmOf(style);
    const cards = film.shots.find((s) => s.scene.slideId === 'a8').beats.filter((b) => b.kind === 'item');
    assert.equal(cards.length, 4);
    for (const { dim } of cards) if (style === 'sobrio') assert.equal(dim, undefined); else if (style === 'cinema') assert.equal(dim, 0.36); else assert.ok(dim > 0.15 && dim <= 0.45, `${style} ${dim}`);
    assert.ok(film.shots.every((s) => s.beats.every((b) => b.kind === 'item' || b.dim === undefined)), 'gráfico e título ficam acesos');
  }
  const page = 'FFFFFF';
  const text = { kind: 'text', color: '767676', paras: [{ runs: [{ text: 'a' }] }] };
  const a = faintest([text], page);
  assert.ok(contrast(mix(text.color, page, a), page) >= 3 && a > 0.5);
});

test('gráfico em três tempos: frase na primeira vez, dois tempos na repetição, tudo na grade', async () => {
  const [on, off] = [await filmOf('quadro', { lesson: true }), await filmOf('quadro')];
  const phasesOf = (film, id) => film.shots.find((s) => s.scene.slideId === id).beats.filter((b) => b.kind === 'chart').map((b) => b.phase);
  assert.deepEqual(phasesOf(on, 'a3'), ['frame', 'data', 'point']);
  assert.deepEqual(phasesOf(on, 'a7'), ['data', 'point']);
  assert.deepEqual(phasesOf(off, 'a3'), [undefined]);
  assert.equal(on.shots.find((s) => s.scene.slideId === 'a3').line, 'Cada barra é um item de "Setor". O comprimento mostra "Valor".');
  assert.equal(on.shots.find((s) => s.scene.slideId === 'a7').line, null);
  for (const b of on.shots.flatMap((s) => s.beats)) assert.ok(Math.abs(b.at / tick - Math.round(b.at / tick)) < 1e-6);
  assert.equal(on.cues.filter((c) => c.type === 'chart').length, 2, 'um acento por gráfico');
  const pauses = on.shots.filter((s) => s.ask);
  assert.equal(on.stops.length, off.stops.length + 3 + pauses.length * 2);
  const trailer = (lesson) => prepareFilm(aula, sources, options, { style: 'quadro', cut: 'trailer', lesson });
  assert.equal((await trailer(true)).duration, (await trailer(false)).duration);
});

test('a frase que ensina a ler o gráfico usa os nomes das colunas ou não aparece', () => {
  const line = (kind, lang, category = 'Mês', name = 'Valor', unit = 'R$') => readingLine({ chart: { category } }, { chartKind: kind, unit, data: { series: [{ name }] } }, lang);
  assert.equal(line('column', 'pt-BR'), 'Cada barra é um item de "Mês". A altura mostra "Valor", em R$.');
  assert.equal(line('line', 'pt-BR'), 'Cada ponto é um período de "Mês", da esquerda para a direita. A altura mostra "Valor", em R$.');
  assert.equal(line('pie', 'pt-BR'), 'O círculo inteiro é o total de "Valor". Cada fatia é um item de "Mês".');
  assert.equal(line('stacked', 'pt-BR'), 'Cada barra é um item de "Mês". As cores mostram as partes.');
  assert.equal(line('bar', 'en'), 'Each bar is one item of "Mês". Its length shows "Valor", in R$.');
  assert.equal(line('bar', 'es'), 'Cada barra es un elemento de "Mês". La longitud muestra "Valor", en R$.');
  for (const name of ['', 'Coluna 2', 'VLR', 'Um nome de coluna comprido demais para ler']) assert.equal(line('bar', 'pt-BR', name), null, name);
});

test('pausa para lembrar: onde entra, o que esconde e o que nunca esconde', async () => {
  const scenes = layoutDeck(aula, sources, options);
  const before = JSON.stringify([aula, scenes]);
  const plan = recallPlan(scenes, aula);
  assert.deepEqual(plan.map((p) => [p.afterSlideId, p.sourceSlideId, p.label]), [['a5', 'a4', 'Pagamento'], ['a9', 'a8', 'Pagamento']]);
  const named = structuredClone(aula);
  named.slides[3].title = 'O pagamento fecha a compra';
  assert.equal(recallPlan(layoutDeck(named, sources, options), named)[0].label, 'Recebimento');
  const short = { ...aula, slides: aula.slides.filter((s) => s.id !== 'a5') };
  assert.deepEqual(recallPlan(layoutDeck(short, sources, options), short), []);
  const long = { ...aula, slides: [aula.slides[0], ...Array.from({ length: 10 }, (_, k) => aula.slides.slice(2, 5).concat(aula.slides[8]).map((s) => ({ ...s, id: `${s.id}-${k}` }))).flat()] };
  assert.equal(recallPlan(layoutDeck(long, sources, options), long).length, 3);

  const scene = recallScene(scenes.find((s) => s.slideId === 'a4'), plan[0], { lang: 'pt-BR', title: 'x', theme: getTheme('petroleo') });
  const [ask, answer] = beatsOf(scene);
  const words = (b) => b.els.filter((e) => e.kind === 'text').map(textOf).join(' ');
  assert.doesNotMatch(words(ask), /Pagamento|liquida/);
  assert.match(words(answer), /Pagamento.*O banco liquida/s);

  const film = await filmOf('quadro', { lesson: true });
  const pause = film.shots.find((s) => s.ask);
  assert.equal(film.shots.filter((s) => s.ask).length, 1, 'a que cairia junto da conclusão fica de fora');
  assert.ok(pause.beats[1].at - pause.ask >= 5 - 1e-6);
  assert.deepEqual(film.stops.filter((s) => s.skip).map((s) => [s.t, s.skip]), [[pause.ask, pause.beats[1].at]]);

  // No arquivo: dois slides por pausa, e a resposta só nas notas do primeiro.
  const pages = withRecalls(scenes, aula, getTheme('petroleo'));
  assert.equal(pages.length, scenes.length + 4);
  const blob = await buildPptx(pages, aula, options);
  assert.deepEqual(await auditPptx(blob), []);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const at = pages.findIndex((p) => p.type === 'recall') + 1;
  const xml = (path) => zip.file(path).async('string');
  assert.doesNotMatch(await xml(`ppt/slides/slide${at}.xml`), /Pagamento|liquida/);
  assert.match(await xml(`ppt/slides/slide${at}.xml`), /O que falta aqui\? \(1 de 2\)/);
  assert.match(await xml(`ppt/slides/slide${at + 1}.xml`), /Resposta 1 de 2: Pagamento/);
  assert.match(await xml(`ppt/notesSlides/notesSlide${at}.xml`), /Resposta: Pagamento/);
  assert.equal(JSON.stringify([aula, scenes]), before, 'o deck e as cenas não mudam');
});

test('número dentro da parte que baixou no empilhado continua legível em todo estilo', () => {
  for (const [id, theme] of Object.entries(FILM_THEMES)) for (const color of [...theme.colors.neutrals, theme.colors.accent]) {
    const under = mix(color, theme.colors.bg, 0.45);
    assert.ok(contrast(readable(under, theme.colors.ink), under) >= 4.5, `${id} ${color}`);
  }
});

test('filme inteiro com Modo aula: todo foco é finito e nenhum instante falha ao desenhar', async (t) => {
  const table = [{ id: 'A1', name: 'm.xlsx', kind: 'xlsx', lang: 'pt-BR', warnings: [], blocks: [{ id: 'A1.b1', type: 'table', loc: 'x', table: { name: 'T', columns: [{ name: 'Mês', type: 'text' }, { name: 'Previsto', type: 'number' }, { name: 'Realizado', type: 'number' }], rows: cells([['Jan', 100, 90], ['Fev', 110, 95], ['Mar', 120, 130], ['Abr', 125, 150]]) } }] }];
  const chart = (kind, highlight) => ({ type: 'chart', title: `Gráfico ${kind}`, chart: { kind, tableRef: 'A1.b1', category: 'Mês', series: ['Previsto', 'Realizado'], highlight } });
  const lesson = { ...deck, slides: [{ type: 'cover', title: 'Teste' }, chart('stacked', 'Realizado'), chart('line', 'Realizado'), chart('column', 'Abr'), chart('line', undefined)].map((s, i) => ({ id: `s${i}`, refs: ['A1.b1'], notes: '', ...s })) };
  const finite = (name) => (...args) => { if (!args.every(Number.isFinite)) throw new Error(`${name}: ${args}`); return { addColorStop() {} }; };
  const ctx = new Proxy({ canvas: { width: 1280, height: 720 }, measureText: (t) => ({ width: t.length * 9 }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), createLinearGradient: finite('linear'), createRadialGradient: finite('radial'), createPattern: () => ({ setTransform() {} }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) }, {
    get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; },
  });
  globalThis.document = { createElement: () => { const c = { width: 1, height: 1 }; c.getContext = () => ctx; return c; } };
  globalThis.Path2D ||= class {};
  globalThis.DOMMatrix ||= class { translate() { return this; } };
  t.after(() => { delete globalThis.document; delete globalThis.Path2D; delete globalThis.DOMMatrix; });
  for (const style of ['cinema', 'quadro', 'lousa', 'sobrio']) for (const still of [false, true]) for (const cut of ['completo', 'trailer']) {
    const film = await prepareFilm(lesson, table, options, { style, cut, still, lesson: true });
    const where = `${style}/${cut}/${still}`;
    for (const shot of film.shots) for (const beat of shot.beats) assert.ok([beat.focus.x, beat.focus.y, beat.focus.w, beat.focus.h].every(Number.isFinite), `${where}: ${beat.kind}/${beat.phase}`);
    for (let at = 0; at < film.duration; at += 0.2) assert.doesNotThrow(() => film.draw(ctx, at), `${where} em ${at.toFixed(1)} s`);
  }
});
