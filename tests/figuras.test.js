// Figuras: o desenho certo para o assunto, texto inteiro em todas as formas e o mesmo desenho no arquivo.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { layoutDeck } from '../app/js/layout.js';
import { iconFor, FORMS, ICON_NAMES } from '../app/js/figures.js';
import { PATHS } from '../app/vendor/icones.js';
import { beatsOf, span } from '../app/js/beats.js';
import { checkDeck } from '../app/js/check.js';
import { normalizeDeck } from '../app/js/plan.js';
import { THEMES } from '../app/js/config.js';
import { buildPptx, auditPptx, MOTIONS } from '../app/js/pptx.js';

vm.runInThisContext(await readFile(new URL('../app/vendor/jszip.min.js', import.meta.url), 'utf8'));

const WORDS = [['Pedido', 'Comprador registra a requisição.'], ['Aprovação', 'Gestor libera a compra.'], ['Transporte', 'Frete sai no mesmo dia.'], ['Pagamento', 'Financeiro paga na data.'], ['Treinamento', 'Equipe usa o sistema.'], ['Risco', 'Cadastro incompleto trava a nota.']];
const make = (form, n, type = 'blocks') => ({ id: `${form}${n}`, type, title: `A compra passa por áreas distintas (${form} ${n})`, refs: [], notes: '', ...(form ? { visual: { form } } : {}), [type === 'process' ? 'steps' : 'blocks']: WORDS.slice(0, n).map(([label, text]) => ({ label, text })) });
const forms = Object.entries(FORMS).filter(([id]) => id !== 'lista');
const slides = forms.flatMap(([id, f]) => Array.from({ length: Math.min(6, f.max) - Math.max(2, f.min) + 1 }, (_, i) => make(id, Math.max(2, f.min) + i)));
const deck = { title: 'Compras', lang: 'pt-BR', mode: 'read', slides: [{ id: 'c', type: 'cover', title: 'Do pedido ao pagamento', refs: [] }, ...slides] };

test('cada assunto chama o seu desenho', () => {
  for (const [text, id] of [['Transporte', 'truck'], ['Riscos do projeto', 'triangle-alert'], ['Orçamento anual', 'wallet'], ['Inconsciente', 'layers'], ['Prazo de entrega', 'clock'], ['Suppliers', 'handshake'], ['Do pedido ao pagamento', 'shopping-cart']]) assert.equal(iconFor(text), id, text);
  assert.equal(iconFor('Xyz de lá'), null);
  assert.deepEqual(Object.keys(PATHS).sort(), Object.keys(ICON_NAMES).sort());
  for (const [id, d] of Object.entries(PATHS)) assert.match(d, /^M[-\d. MLCZ]+$/, id);
});

test('toda forma mostra o texto inteiro, sem sobreposição, em todos os temas e modos', () => {
  for (const theme of Object.keys(THEMES)) for (const mode of ['read', 'live', 'filme']) {
    const scenes = layoutDeck(deck, [], { theme, mode, figures: 'auto' });
    for (const scene of scenes.slice(1)) {
      const where = `${scene.slideId} ${theme} ${mode}`;
      const wanted = scene.slideId.slice(0, -1);
      if (mode === 'read') assert.equal(scene.form, wanted, where);
      const texts = scene.elements.filter((e) => e.kind === 'text');
      assert.ok(texts.every((e) => !e.overflow), where);
      const words = texts.map((e) => e.paras.map((p) => p.runs.map((r) => r.text).join('')).join(' ')).join(' ').replace(/\u00a0/g, ' ');
      for (const [label, text] of WORDS.slice(0, Number(scene.slideId.at(-1)))) assert.ok(words.includes(label) && words.includes(text), `${where}: falta ${label}`);
      const boxes = texts.map((e) => { const [y, b] = span(e, 'y'); return { x: e.x, r: e.x + e.w, y, b }; });
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(Math.min(a.r, b.r) - Math.max(a.x, b.x) < 0.06 || Math.min(a.b, b.b) - Math.max(a.y, b.y) < 0.06, `${where}: textos sobrepostos`)));
      // Nenhum desenho passa por cima do texto dos outros nem sai da página.
      for (const e of scene.elements.filter((x) => x.kind === 'shape' && x.shape === 'ellipse')) {
        assert.ok(e.x >= 0.5 && e.y >= 0.5 && e.x + e.w <= 12.84 && e.y + e.h <= 6.8, where);
        assert.ok(boxes.every((b) => Math.min(b.r, e.x + e.w) - Math.max(b.x, e.x) < 0.02 || Math.min(b.b, e.y + e.h) - Math.max(b.y, e.y) < 0.02), `${where}: desenho sobre texto`);
      }
    }
    if (mode !== 'filme') {
      const found = checkDeck(deck, [], { mode, theme, scenes }).filter((f) => ['R18', 'R19', 'R21'].includes(f.rule));
      assert.deepEqual(found.map((f) => `${theme} ${mode} ${f.slideId}: ${f.msg}`), []);
    }
  }
});

test('cada ideia entra com o seu desenho, na ordem', () => {
  for (const scene of layoutDeck(deck, [], { theme: 'petroleo', mode: 'read', figures: 'auto' }).slice(1)) {
    const n = Number(scene.slideId.at(-1));
    const beats = beatsOf(scene).filter((b) => b.kind === 'item');
    assert.equal(beats.length, n, scene.slideId);
    beats.forEach((b, i) => {
      assert.ok(b.els.some((e) => e.kind === 'text' && e.paras[0].runs[0].text === WORDS[i][0]), `${scene.slideId} ${i}`);
      assert.ok(b.els.some((e) => e.icon), `${scene.slideId} ${i}: sem desenho`);
    });
    const loose = scene.elements.filter((e) => !['footer', 'pagenum'].includes(e.role));
    assert.equal(beatsOf(scene).flatMap((b) => b.els).length, loose.length);
  }
});

test('sem figuras, nada muda; a escolha da pessoa vale sempre', () => {
  const plain = layoutDeck({ ...deck, slides: [make('', 4)] }, [], { theme: 'petroleo', mode: 'read', figures: 'none' })[0];
  assert.ok(!plain.elements.some((e) => e.shape === 'path'));
  const chosen = { ...make('ciclo', 3), visual: { form: 'ciclo', icons: { 0: 'heart' } } };
  const scene = layoutDeck({ ...deck, slides: [chosen] }, [], { theme: 'petroleo', mode: 'read', figures: 'none' })[0];
  assert.equal(scene.form, 'ciclo');
  assert.ok(scene.elements.some((e) => e.icon === 'Coração'));
  const long = make('piramide', 4);
  long.blocks.forEach((b) => { b.text = 'Esta frase é longa demais para caber na fatia. '.repeat(4).trim(); });
  const missed = layoutDeck({ ...deck, slides: [long] }, [], { theme: 'petroleo', mode: 'live', figures: 'auto' })[0];
  assert.equal(missed.formMissed, 'piramide');
});

test('a forma pedida pela IA só entra se existir', () => {
  const out = normalizeDeck({ title: 'x', slides: [{ type: 'cover', title: 'x' }, { ...make('', 3), visual: 'Pirâmide' }, { ...make('', 3), id: 'z', visual: { form: 'espiral', icons: { 0: 'truck', 1: 'nada' } } }] });
  assert.deepEqual(out.slides[1].visual, { form: 'piramide' });
  assert.deepEqual(out.slides[2].visual, { icons: { 0: 'truck' } });
});

test('todos os movimentos geram arquivo íntegro, com os desenhos editáveis', async () => {
  const scenes = layoutDeck(deck, [], { theme: 'grafite', mode: 'read', figures: 'auto' });
  for (const motion of Object.keys(MOTIONS)) {
    const blob = await buildPptx(scenes, deck, { theme: 'grafite', mode: 'read', motion });
    assert.deepEqual(await auditPptx(blob), [], motion);
    if (motion !== 'desenho') continue;
    const zip = await globalThis.JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('ppt/slides/slide2.xml').async('string');
    assert.match(xml, /<a:custGeom>.*<a:cubicBezTo>/s);
    assert.match(xml, /presetID="53"/);
    assert.ok((xml.match(/nodeType="clickEffect"/g) || []).length <= 4);
  }
});

test('no filme, o completo mostra o texto e o trailer mostra o diagrama inteiro com os rótulos', async () => {
  const { prepareFilm } = await import('../app/js/film.js');
  const small = { ...deck, slides: [deck.slides[0], make('ciclo', 4), make('funil', 3), make('', 4, 'process')] };
  for (const style of ['quadro', 'cinema', 'sobrio']) {
    const options = { theme: 'petroleo', mode: 'read', figures: 'auto' };
    const [full, short] = [await prepareFilm(small, [], options, { style }), await prepareFilm(small, [], options, { style, cut: 'trailer' })];
    const said = (shot) => shot.beats.flatMap((b) => b.els).filter((e) => e.paras).flatMap((e) => e.paras.flatMap((p) => p.runs.map((r) => r.text))).join(' ');
    assert.ok(said(full.shots[1]).includes(WORDS[0][1]));
    assert.ok(!said(short.shots[1]).includes(WORDS[0][1]));
    short.shots.slice(1).forEach((shot, i) => {
      assert.equal(shot.beats.filter((b) => b.kind === 'item').length, [4, 3, 4][i], `${style} ${i}`);
      assert.ok(shot.beats.filter((b) => b.kind === 'item').every((b) => b.els.some((e) => e.icon)), `${style} ${i}`);
    });
    assert.ok(short.duration < full.duration);
  }
});
