import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, SLIDE, getMode, contrast } from '../app/js/config.js';
import { layoutDeck, approxMeasure, wrapText, chooseFormat, formatValue } from '../app/js/layout.js';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const cell = (value, text) => ({ text: text ?? (value === null ? '' : String(value)), value });
const table = (id, name, columns, rows) => ({ id, type: 'table', loc: `aba ${name}`, table: { name, columns, rows: rows.map((r) => r.map((v) => cell(v))) } });
const col = (name, type = 'text', unit) => ({ name, type, ...(unit ? { unit } : {}) });

const sources = [{
  id: 'A1', name: 'dados.xlsx', kind: 'xlsx', lang: 'pt-BR', warnings: [], blocks: [
    table('A1.b1', 'Fornecedores', [col('Fornecedor'), col('Valor', 'currency', 'R$')], [['Alfa', 4820000], ['Beta', 3110000], ['Gama', 900000]]),
    table('A1.b2', 'Prazos', [col('Mês', 'date'), col('Prazo', 'number', 'dias')], Array.from({ length: 24 }, (_, i) => [`${MONTHS[i % 12]}/${i < 12 ? 24 : 25}`, i === 7 ? null : 42 - i])),
    table('A1.b3', 'Pedidos', [col('Pedido'), col('Dias', 'number')], Array.from({ length: 40 }, (_, i) => [`PC-${i}`, i])),
    table('A1.b4', 'Setores', [col('Setor'), col('Antes', 'number'), col('Meta', 'number')], [['Norte', 30, 45], ['Sul', 22, 30]]),
  ],
}];
const deckOf = (slides, over = {}) => ({ title: 'Baralho', lang: 'pt-BR', mode: 'read', author: 'Equipe', date: '2025', slides: slides.map((s, i) => ({ id: `s${i + 1}`, refs: ['A1.b1'], notes: 'Nota.', ...s })), ...over });
const lay = (slides, opts = {}, over = {}) => layoutDeck(deckOf(slides, over), sources, opts);
const textOf = (el) => (el.paras || []).map((p) => p.runs.map((r) => r.text).join('')).join('\n').replace(/\u00a0/g, ' ');
const words = (scene) => scene.elements.filter((e) => e.kind === 'text').map(textOf).join('\n');
const chartOf = (scene) => scene.elements.find((e) => e.kind === 'chart');
const chart = (over, slide = {}) => ({ type: 'chart', title: 'Um título', chart: { kind: 'column', tableRef: 'A1.b1', category: 'Fornecedor', series: ['Valor'], ...over }, ...slide });

const everyType = [
  { type: 'cover', title: 'O prazo caiu 30%' },
  { type: 'agenda', title: 'Agenda', bullets: ['Um', 'Dois'] },
  { type: 'summary', title: 'O resumo diz tudo', blocks: [{ label: 'Prazo', text: 'Caiu 13 dias' }, { label: 'Custo', text: 'Ficou igual' }] },
  { type: 'section', title: 'Primeira parte' },
  chart({ highlight: 'Alfa' }, { title: 'Alfa lidera', takeaway: 'Alfa vale mais da metade.' }),
  { type: 'table', title: 'A carteira tem três nomes', table: { tableRef: 'A1.b1' } },
  { type: 'kpi', title: 'O prazo caiu', kpis: [{ value: '−30%', label: 'prazo' }, { value: '9', label: 'pessoas' }, { value: '4', label: 'unidades' }] },
  { type: 'comparison', title: 'A regra troca duas etapas por uma', columns: [{ title: 'Hoje', items: ['Duas'] }, { title: 'Depois', items: ['Uma'] }] },
  { type: 'process', title: 'Quatro passos bastam', blocks: ['Abrir', 'Cotar', 'Aprovar', 'Pagar'].map((label) => ({ label, text: 'Um dia.' })) },
  { type: 'blocks', title: 'Três condições sustentam a queda', blocks: ['A', 'B', 'C'].map((label) => ({ label, text: 'Texto curto.' })) },
  { type: 'closing', title: 'Pedimos a aprovação', bullets: ['Prazo menor'], nextStep: 'Aprovar a minuta' },
  { type: 'appendix', title: 'Critérios', blocks: [{ label: 'Prazo', text: 'Dias corridos' }] },
];

test('todos os tipos, nos dois modos e nos quatro temas, cabem na página', () => {
  assert.ok(Object.keys(THEMES).length >= 4);
  for (const theme of Object.keys(THEMES)) for (const mode of ['read', 'live']) {
    const scenes = lay(everyType, { theme, mode });
    assert.equal(scenes.length, everyType.length);
    scenes.forEach((scene, i) => {
      const where = `${theme}/${mode}/${scene.type}`;
      assert.equal(scene.slideId, `s${i + 1}`);
      assert.equal(scene.type, everyType[i].type);
      assert.match(scene.notes, /^Nota\./, where);
      assert.equal(scene.elements.filter((e) => e.role === 'title').length, 1, where);
      for (const el of scene.elements) {
        assert.ok(!el.overflow, `${where}: ${textOf(el) || el.kind}`);
        assert.ok(el.x >= -0.01 && el.y >= -0.01 && el.x + el.w <= SLIDE.w + 0.01 && el.y + el.h <= SLIDE.h + 0.01, `${where}: fora da página`);
      }
    });
  }
});

test('texto respeita o piso do modo, a fonte segura e o contraste', () => {
  for (const theme of Object.keys(THEMES)) for (const mode of ['read', 'live']) {
    const M = getMode(mode);
    for (const scene of lay(everyType, { theme, mode })) for (const el of scene.elements.filter((e) => e.kind === 'text')) {
      const where = `${theme}/${mode}/${scene.type}/${el.role}: ${textOf(el)}`;
      if (el.role === 'body') assert.ok(el.size >= M.body.min || scene.type === 'appendix', `${where} em ${el.size} pt`);
      assert.ok(['Calibri', 'Arial', 'Cambria'].includes(el.font), where);
      for (const run of el.paras.flatMap((p) => p.runs)) {
        const large = el.size >= 24 || (el.size >= 18.6 && (run.bold || el.bold));
        assert.ok(contrast(run.color || el.color, el.bg) >= (large ? 3 : 4.5), `${where} contraste ${contrast(run.color || el.color, el.bg).toFixed(2)}`);
      }
    }
  }
});

test('título fica na mesma posição em todos os slides de conteúdo', () => {
  const scenes = lay(everyType).filter((s) => !['cover', 'section', 'agenda'].includes(s.type));
  const spots = new Set(scenes.map((s) => { const t = s.elements.find((e) => e.role === 'title'); return `${t.x},${t.y}`; }));
  assert.equal(spots.size, 1);
});

test('texto demais é sinalizado, sem corte e sem descer do piso', () => {
  const long = 'Uma frase comprida que ninguém resumiu e que continua por muito tempo. '.repeat(14);
  for (const mode of ['read', 'live']) {
    const [scene] = lay([{ type: 'blocks', title: 'Cheio demais', blocks: ['A', 'B', 'C', 'D'].map((label) => ({ label, text: long })) }], { mode });
    const bodies = scene.elements.filter((e) => e.kind === 'text' && textOf(e).includes('ninguém resumiu'));
    assert.ok(bodies.some((e) => e.overflow));
    for (const e of bodies) assert.equal(e.size, getMode(mode).body.min);
    assert.equal(bodies.length, 4);
    for (const e of bodies) assert.equal(textOf(e).trim(), long.trim());
  }
});

test('quebra de linha usa a largura medida e não perde palavras', () => {
  const el = { w: 2, size: 18, font: 'Calibri', paras: [{ runs: [{ text: 'Quase metade do atraso nasce na aprovação' }] }] };
  const measure = approxMeasure();
  const lines = wrapText(el, measure);
  assert.ok(lines.length > 1);
  assert.ok(wrapText(el, measure, 1.4).length > lines.length);
});

test('formato de número segue o idioma e a escala', () => {
  const plain = (v, f) => formatValue(v, f).replace(/\u00a0/g, ' ');
  assert.equal(plain(4820000, chooseFormat([4820000, 3110000], 'R$', 'pt-BR')), 'R$ 4,82 mi');
  assert.match(plain(4820000, chooseFormat([4820000, 3110000], 'US$', 'en-US')), /4\.82M/);
  assert.equal(plain(46, chooseFormat([46, 28], '%', 'pt-BR', 'percent')), '46%');
  assert.equal(plain(-90000, chooseFormat([-90000, 140000], 'R$', 'pt-BR')), '-R$ 90 mil');
});

test('gráfico: acento só no destaque, neutro no resto, barra a partir do zero', () => {
  const [scene] = lay([chart({ highlight: 'Beta' })]);
  const el = chartOf(scene);
  const { accent } = el.colors;
  assert.deepEqual(el.marks[0].map((m) => m.fill === accent), [false, true, false]);
  assert.equal(el.axis.min, 0);
  assert.equal(el.highlight, 'Beta');
  assert.equal(el.labelPoints.length, 3);
  assert.match(el.alt, /Beta/);
});

test('gráfico: previsão, lacuna e os nomes Realizado e Previsto', () => {
  const spec = { kind: 'line', tableRef: 'A1.b2', category: 'Mês', series: ['Prazo'], forecastFrom: 'set/25' };
  const [scene] = lay([chart(spec)]);
  const { series } = chartOf(scene).data;
  assert.equal(series[0].values[7], null);
  assert.deepEqual([series[0].forecast[19], series[0].forecast[20]], [false, true]);
  assert.match(words(scene), /Realizado/);
  assert.match(words(scene), /Previsto/);
  const [en] = lay([chart(spec)], {}, { lang: 'en-US' });
  assert.match(words(en), /Actual/);
});

test('gráfico: rótulo de um ponto não invade o eixo nem a coluna vizinha', () => {
  const rows = Array.from({ length: 16 }, (_, i) => [`${(i % 4) + 1}T${22 + Math.floor(i / 4)}`, 2100000 + i * 130000]);
  const extra = [{ ...sources[0], blocks: [table('A1.b9', 'Trimestres', [col('Trimestre', 'date'), col('Receita', 'currency', 'R$')], rows)] }];
  const spec = (kind) => chart({ kind, tableRef: 'A1.b9', category: 'Trimestre', series: ['Receita'] });
  const [line, column] = layoutDeck(deckOf([spec('line'), spec('column')]), extra, {});
  assert.ok(chartOf(line).labelStyle['0:0'].dx > 0);
  assert.equal(chartOf(column).labelStyle['0:0'], undefined);
  assert.match(words(column), /R\$ 2,10 mi em 1T22/);
});

test('gráfico sem leitura ao lado ocupa a largura toda', () => {
  const multi = { tableRef: 'A1.b4', category: 'Setor', series: ['Antes', 'Meta'] };
  const [wide, narrow] = lay([chart(multi, { title: 'Todos se aproximaram da meta' }), chart(multi, { title: 'Todos se aproximaram da meta', takeaway: 'Falta pouco.' })]);
  assert.ok(chartOf(wide).w > 12);
  assert.ok(chartOf(narrow).w < 9);
});

test('gráfico com referência inexistente vira erro na cena, não dado inventado', () => {
  const [scene] = lay([chart({ tableRef: 'A9.b9' }, { takeaway: 'O texto fica.' })]);
  assert.ok(scene.error);
  assert.equal(chartOf(scene), undefined);
  assert.match(words(scene), /O texto fica/);
});

test('tabela longa continua com o mesmo slideId e páginas equilibradas', () => {
  const scenes = lay([{ type: 'table', title: 'Os pedidos', table: { tableRef: 'A1.b3', top: 14 } }]);
  assert.equal(scenes.length, 2);
  assert.deepEqual(scenes.map((s) => s.slideId), ['s1', 's1']);
  const tables = scenes.map((s) => s.elements.find((e) => e.kind === 'table'));
  assert.deepEqual(tables.map((t) => t.rows.length), [7, 7]);
  assert.deepEqual(tables[0].header, tables[1].header);
  assert.match(words(scenes[1]), /\(cont\.\)/);
  assert.match(words(scenes[0]), /14 de 40 linhas/);
});

test('tabela longa demais resume no fluxo e segue inteira no anexo', () => {
  const scenes = lay([{ type: 'table', title: 'Os pedidos', table: { tableRef: 'A1.b3' } }, { type: 'closing', title: 'Fim', nextStep: 'Aprovar' }]);
  assert.equal(scenes[0].type, 'table');
  assert.equal(scenes[1].type, 'closing');
  assert.match(words(scenes[0]), /tabela completa no anexo/);
  const annex = scenes.slice(2);
  assert.ok(annex.length && annex.every((s) => s.type === 'appendix' && s.slideId === 's1'));
  assert.equal(annex.reduce((n, s) => n + s.elements.find((e) => e.kind === 'table').rows.length, 0), 40);
});

const extra = [{ id: 'A1', name: 'v.csv', kind: 'csv', lang: 'pt-BR', warnings: [], blocks: [
  table('A1.b1', 'Vendas', [col('Estado'), col('Valor', 'currency', 'R$')], [['São Paulo', 1234.56], ['Pará', -1200], ['Ceará', null]]),
  table('A1.b2', 'Meses', [col('Mês', 'date'), col('Valor', 'currency', 'R$')], [['jan/25', 1234.56], ['fev/25', 987], ['abr/25', -1200]]),
  table('A1.b3', 'Gasto', [col('Mês', 'date'), col('Realizado', 'currency', 'R$ mil'), col('Previsto', 'currency', 'R$ mil')], [['jan/25', 1468, 1450], ['fev/25', 1455, 1420], ['mar/25', 1398, 1480]]),
] }];
const layExtra = (slide) => layoutDeck(deckOf([slide]), extra)[0];

test('gráfico: valor de barra negativa tem espaço antes do nome da categoria', () => {
  for (const spec of [{ kind: 'bar', category: 'Estado' }, { kind: 'column', tableRef: 'A1.b2', category: 'Mês' }]) {
    const el = chartOf(layExtra(chart(spec)));
    const length = el.horizontal ? el.plot.w : el.plot.h;
    const room = ((-1200 - el.axis.min) / (el.axis.max - el.axis.min)) * length;
    const need = el.horizontal ? approxMeasure()('-R$ 1.200', { font: el.font, size: el.size }) : (el.size / 72) * 1.2;
    assert.ok(room >= need, `${spec.kind}: sobra ${room}, precisa de ${need}`);
  }
});

test('gráfico: categoria sem valor sai do desenho e é contada na legenda', () => {
  const scene = layExtra(chart({ kind: 'bar', category: 'Estado' }));
  assert.deepEqual(chartOf(scene).data.categories, ['São Paulo', 'Pará']);
  assert.match(words(scene), /1 sem valor/);
});

test('gráfico de duas séries só traz número grande citado no texto; o eixo não repete a unidade', () => {
  const spec = { kind: 'line', tableRef: 'A1.b3', category: 'Mês', series: ['Realizado', 'Previsto'] };
  const loose = layExtra(chart(spec, { title: 'O gasto ficou abaixo do previsto', takeaway: 'A folga cresceu.' }));
  assert.ok(!loose.elements.some((e) => e.role === 'number'));
  assert.equal(chartOf(loose).tickFmt.prefix, '');
  const cited = layExtra(chart(spec, { title: 'Realizado caiu para R$ 1.398 mil', takeaway: 'Queda no período.' }));
  assert.match(textOf(cited.elements.find((e) => e.role === 'number')), /1\.398/);
});

test('título de duas linhas no fecho não encosta no corpo', () => {
  for (const mode of ['read', 'live']) {
    const [scene] = lay([{ type: 'closing', title: 'Recomendamos aprovar o plano para os dois contratos com maior atraso', bullets: ['Incluir multa por atraso', 'Cotar outro fornecedor'], nextStep: 'Aprovar o plano' }], { mode }, { mode });
    const title = scene.elements.find((e) => e.role === 'title');
    const body = scene.elements.find((e) => textOf(e).startsWith('Incluir'));
    const bottom = title.y + title.lines * (title.size / 72) * 1.2;
    assert.ok(body.y - bottom >= 0.15, `${mode}: ${body.y - bottom}`);
  }
});

test('lista: rótulo em destaque só quando todas as linhas têm um', () => {
  const [mixed] = lay([{ type: 'blocks', title: 'Dois pontos', bullets: ['Prazo: caiu', 'O gasto ficou igual'] }]);
  assert.match(words(mixed), /Prazo: caiu/);
  const [all] = lay([{ type: 'blocks', title: 'Dois pontos', bullets: ['Prazo: caiu', 'Gasto: ficou igual'] }]);
  assert.doesNotMatch(words(all), /Prazo: /);
});

test('barras agrupadas: todo valor tem rótulo, ou o eixo aparece', () => {
  const costs = [{ id: 'A1', name: 'custos.xlsx', lang: 'pt-BR', warnings: [], blocks: [table('A1.b1', 'Custos', [col('Frente'), col('Despesas orçadas (R$)', 'currency', 'R$'), col('Despesas realizadas (R$)', 'currency', 'R$')],
    [['Suprimentos', 420000, 398500.5], ['Vendas', 310000, 352780], ['Finanças', 280000, 274300], ['Fiscal', 190000, 268940], ['Produção', 350000, 341000]])] }];
  const slide = (kind) => ({ id: 's1', refs: ['A1.b1'], notes: 'x', type: 'chart', title: 'Despesas realizadas ficaram 5,5% acima das orçadas', takeaway: 'A maior diferença está em Fiscal.', chart: { kind, tableRef: 'A1.b1', category: 'Frente', series: ['Despesas realizadas (R$)', 'Despesas orçadas (R$)'] } });
  for (const mode of ['read', 'live']) for (const kind of ['column', 'bar', 'stacked']) {
    const [scene] = layoutDeck(deckOf([slide(kind)], { mode }), costs, { mode });
    const el = chartOf(scene);
    assert.ok(el.axis.visible || el.labelPoints.length === 10 || (kind === 'stacked' && el.labelPoints.length), `${mode} ${kind}`);
    if (el.axis.visible) assert.ok(el.tickFmt && el.axis.step > 0 && el.axis.min === 0);
    const { x, y, w, h } = el.plot;
    assert.ok(x >= 0 && y >= 0 && x + w <= el.w + 1e-6 && y + h <= el.h + 1e-6);
  }
  // Em Documento a forma curta cabe: "398,5", com a escala escrita acima.
  const [scene] = layoutDeck(deckOf([slide('column')]), costs, {});
  const el = chartOf(scene);
  assert.equal(formatValue(398500.5, el.labelFmt), '398,5');
  assert.match(words(scene), /Em R\$ mil/);
});
