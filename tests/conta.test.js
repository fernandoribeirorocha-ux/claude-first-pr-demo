// A conta resolvida, passo a passo: etapas, desenho, pedido da IA, escolha da pessoa, filme e .pptx.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { createRequire } from 'node:module';
import { evalExpr, stepsOf, calcLines, slideCalc } from '../app/js/data.js';
import { layoutDeck } from '../app/js/layout.js';
import { beatsOf, span, textOf } from '../app/js/beats.js';
import { checkDeck } from '../app/js/check.js';
import { normalizeDeck, reviseSlide } from '../app/js/plan.js';
import { prepareFilm } from '../app/js/film.js';
import { buildPptx, auditPptx } from '../app/js/pptx.js';
import { FORMS } from '../app/js/figures.js';
import { THEMES } from '../app/js/config.js';

vm.runInThisContext(await readFile(new URL('../app/vendor/jszip.min.js', import.meta.url), 'utf8'));
const { chromium } = createRequire(import.meta.url)('playwright');

const flat = (l) => `${l.left} ${l.op} ${l.right} ${l.equals} ${l.value}`.replace(/\u00a0/g, ' ');
const written = (calc, lang) => calcLines(calc, lang)?.map(flat) ?? null;
const PRAZO = { text: '12,5%', expr: '(48-42)/48*100', note: 'queda do prazo' };
const kpi = (id, extra = {}) => ({ id, type: 'kpi', title: 'O prazo de compra caiu 12,5% em um ano', refs: ['A1.b1'], notes: '', kpis: [{ value: '12,5%', label: 'de queda no prazo médio', context: 'De 48 para 42 dias.' }], calc: [PRAZO], takeaway: 'A conferência na entrada tirou seis dias.', ...extra });
const ROTAS = { title: 'As outras rotas somam R$ 205 mil', kpis: [{ value: 'R$ 205 mil', label: 'acima do orçado' }], takeaway: '', calc: [{ text: 'R$ 205 mil', expr: '88000+61000+34000+22000', note: 'estouro das outras quatro rotas' }] };
const POR_PESSOA = { title: 'Cada comprador fecha 14 pedidos a mais', kpis: [{ value: '14', label: 'pedidos a mais por comprador' }], takeaway: '', calc: [{ text: '14', expr: '(1240/3-980/3)/6', note: '', labels: ['pedidos por mês agora', 'pedidos por mês antes', 'pedidos a mais por mês', 'por comprador'] }] };
const OWN = { visual: { form: 'conta', own: true } };
const sources = [{ id: 'A1', name: 'dados.txt', kind: 'txt', lang: 'pt-BR', warnings: [], blocks: [{ id: 'A1.b1', type: 'para', loc: 'parágrafo 1', text: 'O prazo de compra caiu de 48 para 42 dias. A conferência na entrada tirou seis dias.' }] }];
const deckOf = (...slides) => ({ title: 'Prazo', lang: 'pt-BR', mode: 'read', gaps: [], moved: [], slides: [{ id: 'c', type: 'cover', title: 'Prazo de compra', refs: [], notes: '' }, ...slides] });
const sceneOf = (slide, mode = 'read', theme = 'petroleo') => layoutDeck(deckOf(slide), sources, { theme, mode, figures: 'auto' })[1];
const linesOf = (scene) => scene.elements.filter((e) => e.step).map((e) => textOf(e).replace(/\u00a0/g, ' '));

test('(a) a porcentagem sai em duas linhas, sem a de "x 100"', () => {
  assert.deepEqual(written(PRAZO), ['48 − 42 = 6', '6 ÷ 48 = 12,5%']);
  assert.deepEqual(stepsOf(PRAZO.expr).map(({ left, op, right, value }) => ({ left, op, right, value }))[0], { left: 48, op: '-', right: 42, value: 6 });
  assert.deepEqual(written({ text: '12.5%', expr: PRAZO.expr }, 'en'), ['48 − 42 = 6', '6 ÷ 48 = 12.5%']);
  assert.deepEqual(written({ text: 'R$ 205 mil', expr: '88000+61000+56000' }), ['88.000 + 61.000 = 149.000', '149.000 + 56.000 = R$ 205 mil']);
  assert.deepEqual(written({ text: '15%', expr: '30/50*100-9/20*100' }), ['30 ÷ 50 = 60%', '9 ÷ 20 = 45%', '60% − 45% = 15%']);
});

test('(b) em 200 expressões, a última etapa dá o mesmo valor de evalExpr', () => {
  let seed = 7;
  const dice = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const make = (depth) => {
    if (!depth || !dice(4)) return dice(6) ? String(dice(900) + 1) : `${dice(90) + 1}.${dice(9) + 1}`;
    const body = `${make(depth - 1)}${'+-*/'[dice(4)]}${make(depth - 1)}`;
    return dice(8) ? (dice(2) ? `(${body})` : body) : `-(${body})`;
  };
  let done = 0;
  while (done < 200) {
    const expr = make(3);
    let value;
    try { value = evalExpr(expr); } catch { continue; } // divisão por zero
    const steps = stepsOf(expr);
    if (!steps.length) continue;
    assert.equal(steps.at(-1).value, value, expr);
    for (const s of steps) s.uses.forEach((u, k) => { if (u !== null) assert.equal([s.left, s.right][k], steps[u].value, expr); });
    done += 1;
  }
  // Conferência independente do analisador.
  for (const expr of ['2+3*4-5', '(1+2)*(3+4)/7', '10-4-3', '100/5/2', '-(3+4)*2']) assert.equal(evalExpr(expr), Function(`return ${expr}`)(), expr);
});

test('(c) dízima leva "≈", o cálculo segue com o valor cheio e a última linha é a do texto', () => {
  const lines = written(POR_PESSOA.calc[0]);
  assert.deepEqual(lines, ['1.240 ÷ 3 ≈ 413,33', '980 ÷ 3 ≈ 326,67', '413,33 − 326,67 ≈ 86,67', '86,67 ÷ 6 ≈ 14']);
  // 1/3 x 3 dá 1 exato, mas 0,33 x 3 não: o sinal acompanha o que está na tela.
  assert.deepEqual(written({ text: '1', expr: '1/3*3' }), ['1 ÷ 3 ≈ 0,33', '0,33 × 3 ≈ 1']);
  assert.deepEqual(written({ text: '33,3%', expr: '(3-2)/3*100' }), ['3 − 2 = 1', '1 ÷ 3 ≈ 33,3%']);
  assert.match(written({ text: '2,5', expr: '1/800*2000' })[0], /0,0013$/);
  assert.equal(written({ text: '4', expr: '(2025-2021)*1' })[0], '2025 − 2021 = 4');
});

test('os significados: um por linha, até cinco palavras; senão, só a nota na última', () => {
  const meanings = (labels) => calcLines({ ...PRAZO, labels }).map((l) => l.meaning);
  assert.deepEqual(meanings(['dias que caíram', 'queda']), ['dias que caíram', 'queda']);
  for (const bad of [undefined, ['um só'], ['a', 'b', 'c'], ['um dois três quatro cinco seis', 'b'], ['', 'b']]) assert.deepEqual(meanings(bad), ['', 'queda do prazo']);
});

test('(d) sem pedido, o slide com conta sai igual ao de sempre', () => {
  for (const mode of ['read', 'live', 'filme']) {
    const plain = sceneOf(kpi('k'), mode);
    assert.equal(plain.form, undefined);
    assert.equal(linesOf(plain).length, 0);
    // Pedido que não se pode atender também cai no mesmo desenho.
    assert.deepEqual(sceneOf(kpi('k', { ...OWN, calc: [] }), mode).elements, sceneOf(kpi('k', { calc: [] }), mode).elements);
  }
  assert.ok(!FORMS.conta, 'não entra na lista de formas dos blocos');
});

test('a conta desenhada cabe, não se sobrepõe e passa na verificação, em todos os temas e modos', () => {
  for (const theme of Object.keys(THEMES)) for (const mode of ['read', 'live', 'filme']) for (const extra of [{}, ROTAS, POR_PESSOA]) {
    const slide = kpi('k', { ...extra, ...OWN });
    const scene = sceneOf(slide, mode, theme);
    const where = `${theme} ${mode} ${slide.title}`;
    assert.equal(scene.form, 'conta', where);
    assert.deepEqual(linesOf(scene), slideCalc(slide).map(flat), where);
    const texts = scene.elements.filter((e) => e.kind === 'text');
    assert.ok(texts.every((e) => !e.overflow), where);
    const all = texts.map(textOf).join(' ').replace(/\u00a0/g, ' ');
    for (const t of [slide.kpis[0].label, slide.kpis[0].context, slide.takeaway].filter(Boolean)) assert.ok(all.includes(t), `${where}: falta ${t}`);
    const boxes = texts.map((e) => { const [y, b] = span(e, 'y'); return { x: e.x, r: e.x + e.w, y, b }; });
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(Math.min(a.r, b.r) - Math.max(a.x, b.x) < 0.06 || Math.min(a.b, b.b) - Math.max(a.y, b.y) < 0.06, `${where}: textos sobrepostos`)));
    const steps = scene.elements.filter((e) => e.step);
    assert.ok(steps.at(-1).size > Math.max(...texts.filter((e) => e !== steps.at(-1)).map((e) => e.size)), `${where}: a última linha é a maior`);
    assert.equal(beatsOf(scene).filter((b) => b.kind === 'item').length, steps.length, `${where}: uma entrada por linha`);
    if (mode !== 'filme') {
      const deck = deckOf(slide);
      const found = checkDeck(deck, sources, { mode, theme, scenes: layoutDeck(deck, sources, { theme, mode, figures: 'auto' }) }).filter((f) => ['R16', 'R18', 'R19', 'R21'].includes(f.rule));
      assert.deepEqual(found.map((f) => `${where}: ${f.msg}`), []);
    }
  }
});

test('sem espaço, volta o número grande e a tela avisa', () => {
  const long = 'Uma explicação comprida que ocupa a largura toda do slide e ainda sobra para a linha de baixo. ';
  const slide = kpi('k', { ...POR_PESSOA, ...OWN, takeaway: long.repeat(5), nextStep: long });
  const scene = sceneOf(slide, 'live');
  assert.equal(scene.formMissed, 'conta');
  assert.equal(linesOf(scene).length, 0);
  assert.deepEqual(scene.elements, sceneOf({ ...slide, visual: undefined }, 'live').elements);
});

test('(f) conta que não fecha, com sinal trocado ou de outro número não é desenhada', () => {
  for (const calc of [{ ...PRAZO, expr: '(48-40)/48*100' }, { ...PRAZO, expr: '(42-48)/48*100' }, { ...PRAZO, expr: '(48-42)/0*100' }, { ...PRAZO, expr: '(48-42' }, { ...PRAZO, expr: '12.5' }, { ...PRAZO, expr: '(6/48)*100' }, { text: '6', expr: '48-42+0' }]) {
    const scene = sceneOf(kpi('k', { ...OWN, calc: [calc] }));
    assert.equal(scene.form, undefined, calc.expr);
    assert.equal(linesOf(scene).length, 0, calc.expr);
  }
  // O que a verificação barra por não fechar, a conta também não mostra.
  for (const [text, expr] of [['12,5%', '(48-42)/48*100'], ['12%', '(48-42)/48*100'], ['13%', '(48-42)/48*100'], ['12,6%', '(48-42)/48*100'], ['R$ 205 mil', '88+61+56'], ['5', '9/3+1.6'], ['14', '(1240-980)/3/6']]) {
    const deck = deckOf(kpi('k', { title: 'O valor muda', kpis: [{ value: text, label: 'x' }], takeaway: '', calc: [{ text, expr, note: '' }] }));
    const broken = checkDeck(deck, sources).some((f) => f.rule === 'R20' && /, e o slide diz/.test(f.msg));
    if (broken) assert.equal(calcLines({ text, expr }), null, `${text} ${expr}`);
    else assert.ok(calcLines({ text, expr }), `${text} ${expr}`);
  }
});

test('número inventado no significado de uma linha é barrado', () => {
  const found = (labels, visual) => checkDeck(deckOf(kpi('k', { calc: [{ ...PRAZO, labels }], ...visual })), sources).filter((f) => f.rule === 'R20' && f.slideId === 'k' && /73/.test(f.msg));
  assert.equal(found(['dias de 73 contratos', 'queda'], OWN).length, 1);
  assert.equal(found(['dias de 73 contratos', 'queda'], {}).length, 0, 'sem a conta na tela, o texto não aparece');
  assert.equal(found(['dias que caíram', 'queda'], OWN).length, 0);
});

test('(g) a IA tem duas contas por apresentação; a da pessoa vale sempre', async () => {
  const forms = (...slides) => normalizeDeck(deckOf(...slides), {}, sources).slides.slice(1).map((s) => s.visual?.form);
  const ask = { visual: 'conta' };
  assert.deepEqual(forms(kpi('a', ask), kpi('b', ask), kpi('d', ask)), ['conta', 'conta', undefined]);
  assert.deepEqual(forms(kpi('a', ask), kpi('b', { ...ask, calc: [] }), kpi('d', ask)), ['conta', undefined, 'conta'], 'pedido sem conta não gasta a vez');
  assert.deepEqual(forms(kpi('a', OWN), kpi('b', OWN), kpi('d', OWN), kpi('e', ask)), ['conta', 'conta', 'conta', 'conta']);
  const two = [{ value: '12,5%', label: 'a' }, { value: '6', label: 'b' }];
  assert.deepEqual(forms(kpi('a', { ...ask, kpis: two }), { id: 'z', type: 'blocks', title: 'As áreas mudam', blocks: [{ label: 'a', text: 'b' }, { label: 'c', text: 'd' }], ...ask }), [undefined, undefined]);
  const kept = normalizeDeck(deckOf(kpi('a', { ...ask, calc: [{ ...PRAZO, labels: ['dias', 'queda'] }] })), {}, sources).slides[1];
  assert.deepEqual(kept.calc[0].labels, ['dias', 'queda']);
  // Slide refeito que perde a conta perde também a marca.
  const deck = normalizeDeck(deckOf(kpi('a', OWN)), {}, sources);
  const answer = (slide) => reviseSlide({ json: async () => ({ slides: [slide] }) }, deck, 'a', 'mude', sources, {});
  assert.equal((await answer({ id: 'a', type: 'kpi', refs: ['A1.b1'], kpis: [{ value: '12,5%', label: 'menos prazo' }] })).visual?.form, 'conta');
  assert.equal((await answer({ id: 'a', type: 'blocks', refs: ['A1.b1'], blocks: [{ label: 'Antes', text: '48 dias' }, { label: 'Agora', text: '42 dias' }] })).visual?.form, undefined);
});

test('filme: uma parada por linha; no trailer, só a última', async () => {
  const deck = deckOf(kpi('a', OWN), kpi('b', { ...POR_PESSOA, ...OWN }));
  const options = { mode: 'read', theme: 'petroleo', figures: 'auto' };
  for (const style of ['quadro', 'lousa', 'cinema', 'sobrio']) {
    const film = await prepareFilm(deck, sources, options, { style });
    for (const [i, n] of [[1, 2], [2, 4]]) {
      assert.equal(film.stops.filter((s) => s.shot === i).length, n + 1, `${style}: título e ${n} linhas`);
      const items = film.shots[i].beats.filter((b) => b.kind === 'item');
      assert.equal(items.length, n);
      assert.ok(items.every((b) => b.pieces.every((p) => p.el.role !== 'number')), 'nada conta até o valor');
      items.slice(1).forEach((b, k) => assert.ok(b.at >= items[k].at + items[k].dur, `${style}: a linha termina antes da próxima`));
    }
    const trailer = await prepareFilm(deck, sources, options, { style, cut: 'trailer' });
    const shown = trailer.shots.find((s) => s.scene.slideId === 'b').beats.flatMap((b) => b.els.filter((e) => e.step));
    assert.deepEqual(shown.map((e) => textOf(e).replace(/\u00a0/g, ' ')), ['86,67 ÷ 6 ≈ 14'], style);
  }
});

test('(h) .pptx: textos nativos, um clique por linha, arquivo aprovado', async () => {
  const deck = deckOf(kpi('a', OWN), kpi('b', { ...POR_PESSOA, ...OWN }));
  const scenes = layoutDeck(deck, sources, { theme: 'petroleo', mode: 'read', figures: 'auto' });
  const blob = await buildPptx(scenes, deck, { theme: 'petroleo', mode: 'read', motion: 'clicks' });
  const zip = await globalThis.JSZip.loadAsync(await blob.arrayBuffer());
  assert.deepEqual(await auditPptx(blob), []);
  for (const [n, wanted] of [[2, ['48 − 42 = 6', '6 ÷ 48 = 12,5%']], [3, ['86,67 ÷ 6 ≈ 14']]]) {
    const xml = await zip.file(`ppt/slides/slide${n}.xml`).async('string');
    const paras = [...xml.matchAll(/<a:p>.*?<\/a:p>/gs)].map((p) => [...p[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((t) => t[1]).join('').replace(/\u00a0/g, ' '));
    for (const line of wanted) assert.ok(paras.includes(line), `${line} em ${paras}`);
    assert.equal((xml.match(/nodeType="clickEffect"/g) || []).length, n === 2 ? 2 : 4);
  }
  assert.match(scenes[1].notes, /Cálculos:\n- 12,5% = \(48-42\)\/48\*100 \(queda do prazo\)/);
});

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const open = [];
after(async () => { for (const close of open.reverse()) await close(); });
/** O app de verdade; só o rascunho sem IA é trocado pelo deck do teste. */
async function browserPage(deck) {
  const server = http.createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/js/plan.js') { res.writeHead(200, { 'content-type': 'text/javascript' }).end(`export * from '/js/plan-real.js';\nexport const heuristicDeck = () => (${JSON.stringify(deck)});`); return; }
    try { const body = await readFile(new URL(`../app${path === '/' ? '/index.html' : path.replace('plan-real', 'plan')}`, import.meta.url)); res.writeHead(200, { 'content-type': MIME[extname(path)] || (path === '/' ? MIME['.html'] : 'application/octet-stream') }).end(body); } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  open.push(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const browser = await chromium.launch();
  open.push(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.failures = [];
  page.on('pageerror', (e) => page.failures.push(e.message));
  await page.route((url) => url.hostname !== '127.0.0.1', (route) => route.abort());
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.querySelector('#themes input'));
  return page;
}

test('(e) a caixa "Mostrar a conta" alterna os dois desenhos, com desfazer', async () => {
  const page = await browserPage(deckOf(kpi('a'), kpi('b', { calc: [] })));
  await page.setInputFiles('#file-input', [{ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from(sources[0].blocks[0].text) }]);
  await page.click('#generate-rules');
  await page.click('#approve');
  await page.waitForSelector('#preview svg');
  await page.click('#thumbs li:nth-child(2) button');
  const drawn = () => page.evaluate(() => document.querySelector('#preview').textContent.replace(/\u00a0/g, ' ').includes('48 − 42 = 6'));
  const plain = await page.textContent('#preview');
  assert.equal(await drawn(), false);
  await page.check('#show-calc');
  assert.equal(await drawn(), true);
  await page.uncheck('#show-calc');
  assert.equal(await page.textContent('#preview'), plain);
  await page.click('#undo');
  assert.equal(await drawn(), true);
  assert.equal(await page.isChecked('#show-calc'), true);
  await page.click('#undo');
  assert.equal(await page.textContent('#preview'), plain);
  assert.equal(await page.isChecked('#show-calc'), false);
  if (process.env.CONTA_FOTO) { await page.check('#show-calc'); await page.screenshot({ path: process.env.CONTA_FOTO }); }
  await page.click('#thumbs li:nth-child(3) button');
  assert.equal(await page.locator('#show-calc').count(), 0, 'sem conta registrada, sem caixa');
  assert.deepEqual(page.failures, []);
});

test('(e) o resultado de uma linha desliza até a seguinte; com menos movimento e no Sóbrio, não', async () => {
  const page = await browserPage(deckOf());
  const seen = await page.evaluate(async (deck) => {
    const F = await import('/js/film.js');
    const out = {};
    for (const [name, style, still] of [['quadro', 'quadro', false], ['cinema', 'cinema', false], ['parado', 'quadro', true], ['sobrio', 'sobrio', false]]) {
      const film = await F.prepareFilm(deck, [], { mode: 'read', theme: 'petroleo', figures: 'auto' }, { style, still });
      const canvas = document.createElement('canvas');
      canvas.width = 640; canvas.height = 360;
      const ctx = canvas.getContext('2d');
      const beat = film.shots[1].beats[2];
      const xs = [];
      const draw = ctx.fillText.bind(ctx);
      ctx.fillText = (text, x, y) => { if (text === '6') xs.push(`${Math.round(x)},${Math.round(y)}`); draw(text, x, y); };
      for (const d of [0.05, 0.2, 0.3, 0.4, 0.62, 1.8]) film.draw(ctx, beat.at + d);
      out[name] = new Set(xs).size;
    }
    return out;
  }, deckOf(kpi('a', { ...OWN, kpis: [{ value: '12,5%', label: 'queda' }], takeaway: '' })));
  // Parado, o "6" só existe em dois lugares: no fim da primeira linha e no começo da segunda.
  assert.ok(seen.quadro > 3 && seen.cinema > 3, JSON.stringify(seen));
  assert.deepEqual([seen.parado, seen.sobrio], [2, 2]);
  assert.deepEqual(page.failures, []);
});

test('(i) o material de exemplo não ganha conta sem pedido', async () => {
  const page = await browserPage(deckOf());
  const seen = await page.evaluate(async () => {
    const [X, P, L] = await Promise.all(['/js/extract.js', '/js/plan-real.js', '/js/layout.js'].map((m) => import(m)));
    const files = await Promise.all(['relatorio-compras.docx', 'indicadores-compras.xlsx'].map(async (n) => new File([await (await fetch(`/exemplo/${n}`)).arrayBuffer()], n)));
    const read = await X.extractFiles(files);
    return ['read', 'live'].map((mode) => {
      const deck = P.heuristicDeck(read, { mode });
      const scenes = L.layoutDeck(deck, read, { theme: 'petroleo', mode, figures: 'auto' });
      return { scenes: scenes.length, asked: deck.slides.filter((s) => s.visual?.form === 'conta').length, drawn: scenes.filter((s) => s.form === 'conta').length };
    });
  });
  for (const s of seen) { assert.ok(s.scenes > 5, JSON.stringify(s)); assert.deepEqual([s.asked, s.drawn], [0, 0]); }
});

test('sinal de menos é sempre o mesmo, e parcela ao lado de porcentagem leva "%"', () => {
  assert.deepEqual(written({ text: '-12,5%', expr: '(42-48)/48*100' }), ['42 − 48 = −6', '−6 ÷ 48 = −12,5%']);
  assert.deepEqual(written({ text: '40%', expr: '((10-4)/10)*100-20' }), ['10 − 4 = 6', '6 ÷ 10 = 60%', '60% − 20% = 40%']);
});
