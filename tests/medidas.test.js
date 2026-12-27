// Barras com os números da frase, e as figuras que o próprio texto pede.
import test from 'node:test';
import assert from 'node:assert/strict';
import { measureOf } from '../app/js/measures.js';
import { layoutDeck } from '../app/js/layout.js';
import { checkDeck } from '../app/js/check.js';
import { THEMES } from '../app/js/config.js';

const shares = (text, lang) => { const m = measureOf(text, lang); return m && [m.kind, ...m.values.map((v) => `${v.text}=${Math.round(v.share * 1000) / 1000}`)]; };

test('só compara números da mesma unidade que a frase põe lado a lado', () => {
  for (const [text, wanted] of [
    ['O prazo caiu de 48 dias em janeiro para 42 dias em dezembro.', ['mudanca', '48 dias=1', '42 dias=0.875']],
    ['de 48 para 42 dias', ['mudanca', '48 dias=1', '42 dias=0.875']],
    ['A parcela no prazo subiu de 80,6% para 92,2%.', ['mudanca', '80,6%=0.806', '92,2%=0.922']],
    ['Gasto de R$ 17.696 mil, 3,3% abaixo dos R$ 18.300 mil previstos.', ['comparacao', 'R$ 17.696 mil=0.967', 'R$ 18.300 mil=1']],
    ['Respondem por 38,5% dos atrasos, embora recebam só 18,3% dos pedidos.', ['comparacao', '38,5%=0.385', '18,3%=0.183']],
    ['71,2% dos pedidos no prazo.', ['parte', '71,2%=0.712']],
  ]) assert.deepEqual(shares(text), wanted, text);
  assert.deepEqual(shares('Lead time fell from 48 to 42 days', 'en-US'), ['mudanca', '48 days=1', '42 days=0.875']);
});

test('na dúvida, não desenha', () => {
  for (const text of ['O estoque cobre 18 dias.', 'Entre 10 e 15 dias', 'Queda de 12% dos pedidos', 'A margem é de 12% do preço', 'Meta de 90% dos pedidos', 'reduziu 30% dos custos',
    'contratos de 12 meses e multa de 2 meses', 'de 10 a 15 dias', 'Somam 42,6% do gasto e entregam 90% dos pedidos no prazo.', 'De R$ 2 mil para R$ 900 mil', 'Item 4.1 da norma', '']) assert.equal(measureOf(text), null, text);
});

const deckOf = (slides) => ({ title: 'T', lang: 'pt-BR', mode: 'read', slides: [{ id: 'c', type: 'cover', title: 'T', refs: [] }, ...slides] });
const blocks = (id, title, ...items) => ({ id, type: 'blocks', title, refs: [], notes: '', blocks: items.map(([label, text]) => ({ label, text })) });

test('as barras têm o tamanho dos números, e o texto fica inteiro', () => {
  const phrases = ['O prazo caiu de 48 dias para 42 dias.', '71,2% dos pedidos chegaram no prazo.', 'Falta aprovar o plano.'];
  const deck = deckOf([blocks('m', 'O ano fechou melhor', ...phrases.map((p) => ['', p]))]);
  for (const theme of Object.keys(THEMES)) for (const mode of ['read', 'live', 'filme']) {
    const scenes = layoutDeck(deck, [], { theme, mode, figures: 'auto' });
    const scene = scenes[1];
    assert.equal(scene.form, 'medidas', `${theme} ${mode}`);
    const text = JSON.stringify(scene.elements).replace(/\u00a0/g, ' ');
    for (const p of phrases) assert.ok(text.includes(p), p);
    const bars = scene.elements.filter((e) => e.shape === 'rect' && e.group === 0);
    assert.ok(Math.abs(bars[1].w / bars[0].w - 0.875) < 0.001);
    const [track, part] = scene.elements.filter((e) => e.shape === 'rect' && e.group === 1);
    assert.ok(Math.abs(part.w / track.w - 0.712) < 0.001);
    if (mode !== 'filme') assert.deepEqual(checkDeck(deck, [], { mode, theme, scenes }).filter((f) => ['R18', 'R19', 'R21'].includes(f.rule)), []);
  }
  assert.notEqual(layoutDeck(deck, [], { theme: 'petroleo', mode: 'read', figures: 'none' })[1].form, 'medidas');
});

test('cada relação escrita no texto chama a sua figura, e o que só parece não chama', () => {
  const X = 'Texto curto aqui.';
  const form = (title, ...labels) => layoutDeck(deckOf([blocks('b', title, ...labels.map((l) => [l, X]))]), [], { theme: 'petroleo', mode: 'read', figures: 'auto' })[1].form;
  assert.equal(form('O sujeito vive em contextos', 'Microssistema', 'Mesossistema', 'Macrossistema'), 'camadas');
  assert.equal(form('O cuidado muda', 'Dependência absoluta', 'Dependência relativa', 'Rumo à independência'), 'espectro');
  assert.equal(form('O caminho até o LN', 'Hoje', 'Piloto', 'Objetivo'), 'ponte');
  assert.equal(form('As engrenagens da compra', 'Pedido', 'Estoque', 'Fiscal'), 'engrenagens');
  assert.equal(form('Vale personalizar', 'Vantagens', 'Desvantagens'), 'balanca');
  assert.equal(form('Quando personalizar', 'O padrão atende?', 'Sim', 'Não'), 'decisao');
  assert.equal(form('Duas ideias', 'Custos', 'Prazos'), 'cartoes');
  assert.equal(form('O que falta saber', 'Quem aprova?', 'Prazo', 'Custo'), 'cartoes');
});
