// Raias (quem faz o quê) e "é ou não é" (conceito, exemplo e caso parecido): os critérios de aceite de cada figura.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { layoutDeck } from '../app/js/layout.js';
import { recallPlan, recallScene, withRecalls } from '../app/js/lesson.js';
import { beatsOf, textOf, span } from '../app/js/beats.js';
import { checkDeck } from '../app/js/check.js';
import { normalizeDeck, heuristicDeck, bodies, reviseSlide } from '../app/js/plan.js';
import { THEMES, getTheme } from '../app/js/config.js';
import { extractFiles } from '../app/js/extract.js';
import { buildPptx, auditPptx } from '../app/js/pptx.js';
import { prepareFilm } from '../app/js/film.js';

vm.runInThisContext(await readFile(new URL('../app/vendor/jszip.min.js', import.meta.url), 'utf8'));

const options = { theme: 'petroleo', mode: 'read', figures: 'auto' };
const cover = { id: 'c', type: 'cover', title: 'Do pedido ao pagamento', refs: [] };
const deckOf = (...slides) => ({ title: 'Baralho', lang: 'pt-BR', mode: 'read', slides: [cover, ...slides] });
const sceneOf = (slide, opts = {}, lang = 'pt-BR') => layoutDeck({ ...deckOf(slide), lang }, [], { ...options, ...opts })[1];
const plainText = (el) => textOf(el).replace(/\u00a0/g, ' ');
const say = (scene) => scene.elements.filter((e) => e.kind === 'text').map(plainText);

// ---------------------------------------------------------------- raias

const STEPS = ['Pedir', 'Aprovar', 'Enviar', 'Receber', 'Conferir', 'Lançar', 'Pagar', 'Arquivar'];
const AREAS = ['Compras', 'Gestão', 'Fiscal', 'Estoque', 'Finanças'];
const flow = (owners, extra = {}) => ({ id: 'r', type: 'process', title: 'A compra passa por várias áreas', refs: [], notes: '', steps: owners.map((o, i) => ({ label: STEPS[i], text: `Explicação número ${'abcdefgh'[i]}.`, ...(o === null ? {} : { who: AREAS[o] ?? o }) })), ...extra });
const crossings = (scene) => {
  const shapes = scene.elements.filter((e) => e.kind === 'shape');
  const boxes = shapes.filter((e) => e.shape === 'rect' && e.line);
  const lines = shapes.filter((e) => e.lineW === 2.25).flatMap((e) => {
    if (e.shape === 'line') return [[[e.x, e.y], [e.x + e.w, e.y + e.h]]];
    const p = [...e.d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map(([, a, b]) => [e.x + a / 100, e.y + b / 100]);
    return p.slice(1).map((q, i) => [p[i], q]);
  });
  return { boxes, lines, hits: lines.filter(([a, b]) => boxes.some((r) => Math.max(a[0], b[0]) > r.x + 0.005 && Math.min(a[0], b[0]) < r.x + r.w - 0.005 && Math.max(a[1], b[1]) > r.y + 0.005 && Math.min(a[1], b[1]) < r.y + r.h - 0.005)) };
};

test('raias: seis passos e três áreas, na ordem de aparição, com a contagem das passagens', () => {
  for (const mode of ['read', 'live', 'filme']) {
    const scene = sceneOf(flow([0, 1, 1, 2, 0, 2]), { mode });
    assert.equal(scene.form, 'raias', mode);
    const names = scene.elements.filter((e) => e.kind === 'text' && e.group === 0 && AREAS.includes(textOf(e)));
    assert.deepEqual(names.sort((a, b) => a.y - b.y).map(textOf), ['Compras', 'Gestão', 'Fiscal']);
    assert.ok(say(scene).includes('4 passagens entre áreas'));
    assert.ok(scene.elements.every((e) => !e.overflow));
  }
  assert.ok(say(sceneOf(flow([0, 0, 1]))).includes('1 passagem entre áreas'));
  assert.ok(say(layoutDeck({ ...deckOf(flow([0, 0, 1])), lang: 'en' }, [], options)[1]).includes('1 handoff between areas'));
  // Mesma área escrita de outro jeito é a mesma raia.
  const loose = flow([0, 0, 1]);
  loose.steps[1].who = ' COMPRAS ';
  assert.equal(say(sceneOf(loose)).filter((t) => /compras/i.test(t)).length, 1);
});

test('raias: nenhuma seta cruza caixa e nenhum texto se sobrepõe, de 3 a 8 passos e de 2 a 5 áreas', () => {
  let seed = 7;
  const roll = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  let drawn = 0;
  for (const theme of Object.keys(THEMES)) for (let n = 3; n <= 8; n += 1) for (let m = 2; m <= Math.min(5, n); m += 1) for (let k = 0; k < 6; k += 1) {
    const owners = Array.from({ length: n }, (_, i) => (i < m ? i : roll(m))).sort(() => roll(3) - 1);
    const slide = flow(owners);
    const scene = sceneOf(slide, { theme });
    assert.equal(scene.form, 'raias', `${n} passos, ${m} áreas`);
    const { boxes, lines, hits } = crossings(scene);
    assert.equal(boxes.length, n);
    assert.ok(lines.length >= n - 1);
    assert.deepEqual(hits, [], owners.join());
    const texts = scene.elements.filter((e) => e.kind === 'text').map((e) => ({ t: textOf(e), x: e.x, r: e.x + e.w, y: span(e, 'y') }));
    texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => assert.ok(Math.min(a.r, b.r) - Math.max(a.x, b.x) < 0.02 || Math.min(a.y[1], b.y[1]) - Math.max(a.y[0], b.y[0]) < 0.06, `${a.t} sobre ${b.t}`)));
    if (k === 0) assert.deepEqual(checkDeck(deckOf(slide), [], layoutDeck(deckOf(slide), [], { ...options, theme }), { mode: 'read' }).filter((f) => ['R16', 'R18', 'R19', 'R21'].includes(f.rule)), []);
    drawn += 1;
  }
  assert.ok(drawn > 200);
  // Faixa baixa do filme: o disco do número não encosta no losango nem no nome do passo.
  const film = sceneOf(flow([0, 1, 0, 2, 3, 3, 4, 0]), { mode: 'filme', theme: 'quadro-petroleo' });
  assert.equal(film.form, 'raias');
  assert.deepEqual(crossings(film).hits, []);
  const discs = film.elements.filter((e) => e.shape === 'ellipse');
  assert.equal(discs.length, 8);
  const apart = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) < 0.01 || Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) < 0.01;
  for (const d of discs) assert.ok(film.elements.filter((e) => e.act).every((e) => apart(d, e)));
});

test('raias: passo sem dono, uma área só ou seis áreas continuam trilha, sem perder o dono', () => {
  for (const owners of [[0, null, 1, 2], [0, 0, 0, 0], ['A1', 'B1', 'C1', 'D1', 'E1', 'F1']]) {
    const scene = sceneOf(flow(owners));
    assert.equal(scene.form, 'trilha', String(owners));
    assert.ok(scene.notes.includes(AREAS[owners[0]] ?? owners[0]));
  }
  assert.equal(sceneOf(flow([0, 1, 2, 0], { visual: { form: 'trilha' } })).form, 'trilha');
  assert.equal(sceneOf(flow([0, 1, 2, 0]), { figures: 'none' }).form, undefined);
  const long = flow([0, 1, 2, 0], { visual: { form: 'raias' } });
  long.steps.forEach((s) => { s.label = 'Conferir divergência extraordinariamente detalhada de todos os recebimentos parciais'; });
  assert.equal(sceneOf(long, { mode: 'live' }).formMissed, 'raias');
  // Sem explicação, a trilha mostra quem faz.
  const short = flow([0, 1, 2, 0], { visual: { form: 'trilha' } });
  short.steps.forEach((s) => { s.text = ''; });
  assert.ok(say(sceneOf(short)).includes('Gestão'));
});

test('raias: a explicação de cada passo vai para as notas, com o dono', () => {
  const slide = flow([0, 1, 2, 0]);
  const { notes } = sceneOf(slide);
  slide.steps.forEach((s, i) => assert.ok(notes.includes(`${i + 1}. ${s.who}: ${s.label}: ${s.text}`)));
  // Sem responsável, as notas são as de antes.
  assert.equal(sceneOf(flow([null, null, null])).notes, '');
});

const source = (text, table) => [{ id: 'A1', name: 'fluxo.docx', kind: 'docx', lang: 'pt-BR', warnings: [], blocks: [{ id: 'A1.b1', type: 'para', text, loc: 'seção Fluxo' }, ...(table ? [table] : [])] }];
const ai = (slides) => ({ json: async () => ({ slides }) });

test('raias: responsável que não está nos arquivos sai de todos os passos e vira lacuna', async () => {
  const files = source('Compras cria o pedido. O Fiscal confere a nota. A Tesouraria paga.');
  const steps = (last) => [['Criar', 'Compras'], ['Conferir', 'Fiscal'], ['Pagar', last]].map(([label, who]) => ({ label, text: '', who }));
  const story = { title: 'Fluxo', lang: 'pt-BR', mode: 'read', gaps: [], slides: [cover, { id: 's2', type: 'process', title: 'Três áreas cuidam da compra', refs: ['A1.b1'], notes: '' }] };
  const good = await bodies(ai([{ id: 's2', steps: steps('tesouraria') }]), story, files, { mode: 'read' });
  assert.deepEqual(good.slides[1].steps.map((s) => s.who), ['Compras', 'Fiscal', 'tesouraria']);
  const bad = await bodies(ai([{ id: 's2', steps: steps('Diretoria') }]), story, files, { mode: 'read' });
  assert.ok(bad.slides[1].steps.every((s) => !('who' in s)));
  assert.equal(bad.gaps.filter((g) => /"Diretoria" não aparece/.test(g)).length, 1);
  // JSON colado de outro chat e ajuste de um slide passam pela mesma conferência.
  const pasted = normalizeDeck({ ...story, slides: [cover, { ...story.slides[1], steps: steps('Diretoria') }] }, { mode: 'read', answered: true }, files);
  assert.ok(pasted.slides[1].steps.every((s) => !s.who) && pasted.gaps.length === 1);
  const kept = [];
  const revised = await reviseSlide(ai([{ id: 's2', steps: steps('Diretoria') }]), good, 's2', 'encurte', files, { mode: 'read' }, { onGap: (t) => kept.push(t) });
  assert.ok(revised.steps.every((s) => !s.who));
  assert.equal(kept.length, 1);
  // Meia raia ensina errado: faltando um, saem todos.
  const half = steps('Fiscal');
  delete half[1].who;
  assert.ok((await bodies(ai([{ id: 's2', steps: half }]), story, files, { mode: 'read' })).slides[1].steps.every((s) => !s.who));
});

test('raias: o que a pessoa escreveu fica, com um aviso que não bloqueia', async () => {
  const files = source('Compras cria o pedido. O Fiscal confere a nota.');
  const mine = { ...flow([0, 2, 'Diretoria']), refs: ['A1.b1'] };
  const saved = normalizeDeck(deckOf(mine), { mode: 'read' }, files);
  assert.equal(saved.slides[1].steps[2].who, 'Diretoria');
  const found = checkDeck(saved, files, null, { mode: 'read' }).filter((f) => f.msg.startsWith('Quem faz'));
  assert.deepEqual(found.map((f) => [f.level, f.slideId]), [['warn', 'r']]);
  assert.match(found[0].msg, /Diretoria/);
  assert.doesNotMatch(found[0].msg, /Compras|Fiscal/);
  const again = await reviseSlide(ai([{ id: 'r', steps: mine.steps }]), saved, 'r', 'encurte', files, { mode: 'read' });
  assert.equal(again.steps[2].who, 'Diretoria');
});

test('raias: a tabela de etapa e responsável vira o fluxo; com coluna a mais, continua tabela', async () => {
  const rows = [['Criar pedido', 'Compras'], ['Aprovar', 'Gestão'], ['Receber', 'Almoxarifado'], ['Conferir nota', 'Fiscal'], ['Pagar', 'Fiscal']];
  const file = (head, body) => new File([[head, ...body].map((r) => r.join(';')).join('\n')], 'fluxo.csv');
  const formOf = async (head, body, opts = {}) => {
    const sources = await extractFiles([file(head, body)]);
    const made = heuristicDeck(sources, { mode: 'read', ...opts });
    const at = made.slides.findIndex((s) => s.type === 'process');
    return { made, sources, slide: made.slides[at], scenes: layoutDeck(made, sources, { ...options, ...opts }) };
  };
  const { slide, scenes, made, sources } = await formOf(['Etapa', 'Responsável'], rows);
  assert.deepEqual(slide.steps.map((s) => [s.label, s.who]), rows);
  assert.ok(scenes.some((s) => s.form === 'raias'));
  assert.deepEqual(checkDeck(made, sources, scenes, { mode: 'read' }).filter((f) => f.level === 'block'), []);
  assert.ok((await formOf(['Nº', 'Passo', 'Área'], rows.map((r, i) => [String(i + 1), ...r]))).slide);
  assert.ok((await formOf(['Step', 'Owner'], rows)).slide);
  for (const [head, body] of [
    [['Etapa', 'Responsável', 'Prazo'], rows.map((r, i) => [...r, `${i + 1} dias`])], [['Nº', 'Passo', 'Área'], rows.map((r, i) => [String(10 * i + 10), ...r])],
    [['Etapa', 'Responsável'], rows.map((r, i) => (i === 2 ? [r[0], ''] : r))], [['Etapa', 'Responsável'], rows.map((r) => [r[0], 'Compras'])], [['Etapa', 'Responsável'], rows.slice(0, 2)],
  ]) assert.equal((await formOf(head, body)).slide, undefined, head.join());
  assert.equal((await formOf(['Etapa', 'Responsável'], rows, { figures: 'none' })).slide, undefined);
});

const clicksOf = async (scenes, deck) => {
  const blob = await buildPptx(scenes, deck, { ...options, motion: 'clicks' });
  assert.deepEqual(await auditPptx(blob), []);
  const xml = await (await globalThis.JSZip.loadAsync(await blob.arrayBuffer())).file('ppt/slides/slide2.xml').async('string');
  const names = new Map([...xml.matchAll(/<p:cNvPr id="(\d+)"[\s\S]*?(?=<p:cNvPr id="|<p:timing)/g)].map(([part, id]) => [id, [...part.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join('')]));
  const clicks = xml.split('nodeType="clickEffect"').slice(1).map((part) => [...part.matchAll(/spTgt spid="(\d+)"/g)].map((m) => names.get(m[1])).filter(Boolean).join('|'));
  return { xml, clicks };
};

test('raias: no .pptx, um clique por passo, até oito, e a sequência no texto alternativo', async () => {
  const deck = deckOf(flow([0, 1, 1, 2, 3, 2, 4, 0]));
  const { xml, clicks } = await clicksOf(layoutDeck(deck, [], options), deck);
  assert.equal(clicks.length, 8);
  clicks.forEach((c, i) => assert.ok(c.includes(STEPS[i]), `${i}: ${c}`));
  assert.match(xml, /descr="Quem faz cada passo: 1\. Compras: Pedir; 2\. Gestão: Aprovar;/);
  assert.match(xml, /<a:prstGeom prst="line">/);
});

test('raias: no filme, um passo por vez, com o losango na troca de área', async () => {
  for (const style of ['quadro', 'lousa', 'cinema', 'sobrio']) {
    const film = await prepareFilm(deckOf(flow([0, 1, 1, 2])), [], options, { style });
    const items = film.shots[1].beats.filter((b) => b.kind === 'item');
    assert.equal(items.length, 4);
    assert.deepEqual(items.map((b) => b.els.filter((e) => e.act).length), [0, 1, 0, 1]);
    assert.ok(items.every((b, i) => b.els.some((e) => e.kind === 'text' && textOf(e) === STEPS[i])));
  }
});

// ---------------------------------------------------------------- é ou não é

const CASE = [
  ['Recalque', 'Defesa que mantém fora da consciência uma ideia ligada à pulsão.'], ['Exemplo', 'A paciente esquece o nome do homem que a magoou.'],
  ['Não é', 'O paciente evita falar de um fato de que se lembra bem.'], ['O que decide', 'Se a pessoa sabe, ou não, do que foi afastado.'],
];
const concept = (rows = CASE, extra = {}) => ({ id: 'k', type: 'blocks', title: 'Recalque não é silêncio', refs: [], notes: '', blocks: rows.map(([label, text]) => ({ label, text })), ...extra });

test('é ou não é: os rótulos do autor chamam a figura; outro rótulo, não', () => {
  for (const mode of ['read', 'live', 'filme']) assert.equal(sceneOf(concept(), { mode }).form, 'contraste', mode);
  assert.equal(sceneOf(concept(CASE.slice(0, 3))).form, 'contraste');
  for (const other of ['Contraexemplo', 'CASO PARECIDO', 'Quase exemplo', 'Non-example']) assert.equal(sceneOf(concept(CASE.map((r, i) => (i === 2 ? [other, r[1]] : r)))).form, 'contraste', other);
  assert.notEqual(sceneOf(concept(CASE.map((r, i) => (i === 2 ? ['Vantagem', r[1]] : r)))).form, 'contraste');
  assert.notEqual(sceneOf(concept(CASE.map((r, i) => (i === 3 ? ['Vantagem', r[1]] : r)))).form, 'contraste');
  assert.notEqual(sceneOf(concept([CASE[1], CASE[0], CASE[2]])).form, 'contraste');
});

test('é ou não é: os textos são cópia dos blocos; do programa, só cabeçalhos e selos', () => {
  const rows = [['Recalque', CASE[0][1]], ['Nome esquecido', CASE[1][1]], ['Silêncio de propósito', CASE[2][1]], ['Saber', CASE[3][1]]];
  for (const [lang, own] of [['pt-BR', ['Exemplo', 'É', 'Caso parecido', 'Não é', 'O que decide']], ['en', ['Example', 'Yes', 'Similar case', 'No', 'What decides']], ['es', ['Ejemplo', 'Sí', 'Caso parecido', 'No', 'Lo que decide']]]) {
    const scene = sceneOf(concept(rows, { visual: { form: 'contraste' } }), {}, lang);
    assert.equal(scene.form, 'contraste');
    const body = scene.elements.filter((e) => e.kind === 'text' && e.group !== undefined).map(plainText);
    assert.deepEqual([...body].sort(), [...rows.flat(), ...own].sort(), lang);
  }
  // Rótulo que só repete o cabeçalho não aparece duas vezes.
  assert.equal(say(sceneOf(concept())).filter((t) => t === 'Exemplo' || t === 'Não é').length, 2);
});

test('é ou não é: em tons de cinza, os painéis diferem por palavra, sinal e traço', () => {
  for (const theme of Object.keys(THEMES)) {
    const { elements } = sceneOf(concept(), { theme });
    const panels = elements.filter((e) => e.shape === 'rect' && e.line);
    assert.deepEqual(panels.map((e) => Boolean(e.dash)), [false, true]);
    assert.ok(panels[0].h === panels[1].h && panels[0].w === panels[1].w);
    const signs = elements.filter((e) => e.shape === 'path' && e.line && e.vb[0] === 24 && !e.icon);
    assert.equal(new Set(signs.map((e) => e.d)).size, 2);
    const scenes = layoutDeck(deckOf(concept()), [], { ...options, theme });
    assert.deepEqual(checkDeck(deckOf(concept()), [], scenes, { mode: 'read' }).filter((f) => ['R16', 'R18', 'R19', 'R21'].includes(f.rule)), []);
  }
});

test('é ou não é: no filme, o selo espera a decisão e a condução tem quatro paradas', async () => {
  const deck = deckOf(concept());
  for (const style of ['quadro', 'lousa', 'cinema', 'sobrio']) {
    const film = await prepareFilm(deck, [], options, { style });
    const [, shot] = film.shots;
    const [, , near, last] = shot.beats.filter((b) => b.kind === 'item');
    assert.ok(near.els.some((e) => e.kind === 'text' && plainText(e) === CASE[2][1]));
    assert.ok(!near.els.some((e) => e.kind === 'text' && textOf(e) === 'Não é'));
    assert.ok(last.els.some((e) => e.kind === 'text' && textOf(e) === 'Não é'));
    const reading = 0.3 * near.words + 0.5;
    assert.ok(last.at - near.at >= reading + 1.5, `${style}: ${last.at - near.at}`);
    assert.equal(film.stops.filter((s) => s.shot === 1).length, 5); // título e quatro
    const short = await prepareFilm(deck, [], options, { style, cut: 'trailer' });
    assert.equal(short.shots[1].scene.form, 'contraste');
    assert.ok(short.shots[1].end - short.shots[1].start < shot.end - shot.start - 1.5);
  }
});

test('é ou não é: no .pptx, quatro cliques na ordem e o texto alternativo diz qual é e qual não é', async () => {
  const deck = deckOf(concept());
  const { xml, clicks } = await clicksOf(layoutDeck(deck, [], options), deck);
  assert.equal(clicks.length, 4);
  [CASE[0][1], CASE[1][1], CASE[2][1], CASE[3][1]].forEach((t, i) => assert.ok(clicks[i].replace(/\u00a0/g, ' ').includes(t), `${i}: ${clicks[i]}`));
  assert.ok(!clicks[2].split('|').includes('Não é') && clicks[3].split('|').includes('Não é'));
  assert.match(xml, /descr="Recalque\. É: A paciente esquece[^"]*Não é: O paciente evita/);
});

test('é ou não é: caso sem apoio no trecho citado gera um aviso; caso copiado, nenhum', () => {
  const files = source(CASE.map((r) => r.join(': ')).join('\n'));
  const found = (rows) => checkDeck(deckOf(concept(rows, { refs: ['A1.b1'], visual: { form: 'contraste' } })), files, null, { mode: 'read' }).filter((f) => f.msg.startsWith('Não achei este caso no arquivo.'));
  assert.deepEqual(found(CASE), []);
  const invented = found(CASE.map((r, i) => (i === 2 ? ['Não é', 'Um motorista desvia da avenida principal porque prefere paisagens tranquilas.'] : r)));
  assert.deepEqual(invented.map((f) => f.level), ['warn']);
});

test('é ou não é: texto que não cabe vira cartões ou lista, com o aviso', () => {
  const long = concept(CASE.map(([l, t]) => [l, `${t} ${t}`]), { visual: { form: 'contraste' } });
  const scene = sceneOf(long, { mode: 'live' });
  assert.equal(scene.formMissed, 'contraste');
  assert.notEqual(scene.form, 'contraste');
  const read = sceneOf(concept(CASE.map(([l, t]) => [l, Array(5).fill(t).join(' ')]), { visual: { form: 'contraste' } }));
  assert.deepEqual([read.form, read.formMissed], ['icones', 'contraste']);
});

test('pausa para lembrar sobre raias: some só o texto do passo, e a legenda fica', async () => {
  const deck = deckOf(flow([0, 1, 1, 2, 0]), ...['b', 'd', 'e', 'f', 'g'].map((id) => ({ id, type: 'bullets', title: `Ponto ${id}`, refs: [], notes: '', bullets: ['Um', 'Dois'] })));
  const scenes = layoutDeck(deck, [], options);
  const [plan] = recallPlan(scenes, deck);
  assert.equal(plan.label, 'Conferir');
  const scene = recallScene(scenes[1], plan, { title: 'x', theme: getTheme('petroleo'), show: 'question' });
  assert.ok(say(scene).includes('3 passagens entre áreas'));
  assert.ok(!say(scene).includes('Conferir'));
  assert.ok(scene.elements.find((e) => e.mask).w < 2);
  // O texto alternativo é lido em voz alta: na pergunta, também não entrega.
  assert.doesNotMatch(JSON.stringify(scene.elements), /Conferir/);
  assert.match(scene.elements.find((e) => e.alt).alt, /5\. Compras: \?/);
  const pages = withRecalls(scenes, deck, getTheme('petroleo'));
  const zip = await JSZip.loadAsync(await (await buildPptx(pages, deck, options)).arrayBuffer());
  const n = pages.findIndex((p) => p.type === 'recall') + 1;
  assert.doesNotMatch(await zip.file(`ppt/slides/slide${n}.xml`).async('string'), /Conferir/);
  assert.match(await zip.file(`ppt/slides/slide${n + 1}.xml`).async('string'), /5\. Compras: Conferir/);
});
