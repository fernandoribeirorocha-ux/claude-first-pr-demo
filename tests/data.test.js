import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inferColumn } from '../app/js/numbers.js';
import { resolveChart, resolveTable, evalExpr, exprLiterals, tableFacts, timeKey, looksForecast, isAdditive, areAlternatives, cites } from '../app/js/data.js';

function source(header, rows, { lang = 'pt-BR', name = 'Tabela', truncated } = {}) {
  const cols = header.map((h, i) => inferColumn(rows.map((r) => r[i]), lang, h));
  const table = { name, columns: cols.map(({ values, ...c }) => c), rows: rows.map((r, ri) => r.map((text, i) => ({ text, value: cols[i].values[ri] }))), truncated };
  return [{ id: 'A1', name: 'x.xlsx', lang, warnings: [], blocks: [{ id: 'A1.b1', type: 'table', loc: 'aba X!A1:C9', table }] }];
}
const chart = (spec, sources, lang) => resolveChart({ tableRef: 'A1.b1', ...spec }, sources, lang);

const buys = source(['Fornecedor', 'Valor (R$)', 'Prazo (dias)'], [
  ['Beta', '1.200,50', '12'], ['Alfa', '3.000,00', '19'], ['Beta', '800,00', '14'], ['Gama', '', '9'], ['Total', '5.000,50', ''],
]);

test('soma linhas repetidas, ordena e ignora a linha de total', () => {
  const r = chart({ kind: 'bar', category: 'fornecedor', series: ['Valor (R$)'], highlight: 'alfa' }, buys);
  assert.deepEqual(r.categories, ['Alfa', 'Beta', 'Gama']);
  assert.deepEqual(r.series[0].values, [3000, 2000.5, null]);
  assert.equal(r.unit, 'R$');
  assert.equal(r.highlight, 'Alfa');
  assert.equal(r.total[0], 5000.5);
});

test('vazio continua vazio, nunca zero', () => {
  const r = chart({ kind: 'bar', category: 'Fornecedor', series: ['Valor'] }, buys);
  assert.equal(r.series[0].values.at(-1), null);
});

test('coluna que não se soma exige dizer como juntar as linhas', () => {
  assert.throws(() => chart({ kind: 'bar', category: 'Fornecedor', series: ['Prazo (dias)'] }, buys), /repete valores/);
  assert.deepEqual(chart({ kind: 'bar', category: 'Fornecedor', series: ['Prazo (dias)'], agg: 'avg' }, buys).series[0].values, [19, 13, 9]);
});

test('contagem sem série conta linhas', () => {
  const r = chart({ kind: 'bar', category: 'Fornecedor', series: [], agg: 'count' }, buys);
  assert.deepEqual([r.categories[0], r.series[0].values[0]], ['Beta', 2]);
});

test('mais de oito categorias: soma o resto em Outros; se não soma, omite e informa', () => {
  const rows = Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, String(100 - i), String(i + 1)]);
  const many = source(['Fornecedor', 'Quantidade', 'Prazo (dias)'], rows);
  const summed = chart({ kind: 'bar', category: 'Fornecedor', series: ['Quantidade'] }, many);
  assert.equal(summed.categories.length, 8);
  assert.equal(summed.categories[7], 'Outros');
  assert.equal(summed.series[0].values.reduce((a, b) => a + b), rows.reduce((n, r) => n + Number(r[1]), 0));
  const plain = chart({ kind: 'bar', category: 'Fornecedor', series: ['Prazo (dias)'] }, many);
  assert.equal(plain.omitted, 4);
  assert.ok(!plain.categories.includes('Outros'));
  assert.deepEqual(chart({ kind: 'bar', category: 'Fornecedor', series: ['Quantidade'], top: 3 }, many).categories, ['F1', 'F2', 'F3', 'Outros']);
});

test('tempo fica em ordem cronológica e marca a previsão', () => {
  const months = source(['Mês', 'Vendas'], [['mar/25', '30'], ['jan/25', '10'], ['fev/25', '20']]);
  const r = chart({ kind: 'line', category: 'Mês', series: ['Vendas'], forecastFrom: 'fev/25' }, months);
  assert.deepEqual(r.categories, ['jan/25', 'fev/25', 'mar/25']);
  assert.deepEqual(r.series[0].forecast, [false, true, true]);
  assert.throws(() => chart({ kind: 'line', category: 'Mês', series: ['Vendas'], forecastFrom: 'dez/25' }, months), /não aparece no gráfico/);
});

test('datas diárias em excesso são somadas por mês', () => {
  const rows = Array.from({ length: 40 }, (_, i) => [`${String((i % 20) + 1).padStart(2, '0')}/0${i < 20 ? 1 : 2}/2025`, '10']);
  const r = chart({ kind: 'line', category: 'Data', series: ['Valor'] }, source(['Data', 'Valor'], rows));
  assert.deepEqual([r.categories, r.series[0].values, r.granularity], [['jan/25', 'fev/25'], [200, 200], 'month']);
});

test('filtro numérico e de texto; filtro vazio é erro', () => {
  assert.deepEqual(chart({ kind: 'bar', category: 'Fornecedor', series: ['Valor'], filter: [{ column: 'Valor', op: '>', value: '1.000,00' }, { column: 'Fornecedor', op: '!=', value: 'Total' }] }, buys).categories, ['Alfa', 'Beta']);
  assert.throws(() => chart({ kind: 'bar', category: 'Fornecedor', series: ['Valor'], filter: [{ column: 'Fornecedor', op: '=', value: 'Zeta' }] }, buys), /nenhuma linha/);
});

test('mensagens de erro dizem o que existe', () => {
  assert.throws(() => chart({ kind: 'bar', category: 'Cliente', series: ['Valor'] }, buys), /"Cliente" não existe.*"Fornecedor"/);
  assert.throws(() => resolveChart({ tableRef: 'A9.b9' }, buys), /não existe nos arquivos/);
  assert.throws(() => chart({ kind: 'bar', category: 'Fornecedor', series: ['Valor', 'Prazo'], agg: 'sum' }, buys), /mistura unidades/);
});

test('tabela por referência e tabela escrita', () => {
  const r = resolveTable({ tableRef: 'A1.b1', columns: ['Fornecedor', 'Valor (R$)'], sortBy: 'Valor (R$)', sort: 'desc', top: 2, highlight: 'Beta' }, buys);
  assert.deepEqual(r.rows, [['Alfa', '3.000,00'], ['Beta', '1.200,50']]);
  assert.deepEqual(r.align, ['left', 'right']);
  assert.deepEqual([r.highlightRow, r.omitted], [1, 3]);
  assert.deepEqual(resolveTable({ header: ['Item', 'Custo'], rows: [['Aço', 'R$ 10,00'], ['Cobre']] }, []), {
    header: ['Item', 'Custo'], rows: [['Aço', 'R$ 10,00'], ['Cobre', '']], align: ['left', 'right'], highlightRow: undefined, totalRows: 2, omitted: 0,
  });
});

test('ordenar tabela mantém o total embaixo', () => {
  assert.equal(resolveTable({ tableRef: 'A1.b1', sortBy: 'Valor (R$)', sort: 'desc' }, buys).rows.at(-1)[0], 'Total');
});

test('aritmética', () => {
  assert.equal(evalExpr('(48-42)/48*100'), 12.5);
  assert.equal(evalExpr('2^3*2-10/4'), 13.5);
  assert.equal(evalExpr('1.234,5 + 0,5'), 1235);
  assert.equal(evalExpr('2 × 3 − 1'), 5);
  assert.deepEqual(exprLiterals('(48-42)/48*100'), [48, 42, 48, 100]);
  for (const bad of ['', '1/0', '2+', '(1', 'alert(1)', '1 2', 'constructor']) assert.throws(() => evalExpr(bad), Error, bad);
});

test('chaves de tempo e nomes de previsão', () => {
  assert.equal(timeKey('03/04/2025'), 20250403);
  assert.equal(timeKey('03/04/2025', 'en-US'), 20250304);
  assert.equal(timeKey('março de 2025'), 20250300);
  assert.equal(timeKey('3T25'), 20250900);
  assert.equal(timeKey('2025-T3'), 20250900);
  assert.equal(timeKey('Alfa'), null);
  assert.ok(looksForecast('Orçado (R$)') && looksForecast('Meta') && !looksForecast('Metal') && !looksForecast('Realizado'));
  assert.ok(!isAdditive({ name: 'Preço unitário (R$)', type: 'currency' }) && isAdditive({ name: 'Valor', type: 'currency' }));
});

test('fatos calculados: soma, participação e variação', () => {
  const facts = tableFacts(buys[0].blocks[0].table);
  const get = (label) => facts.find((f) => f.label === label)?.value;
  assert.equal(get('soma de Valor (R$)'), 5000.5);
  assert.ok(Math.abs(get('participação de Alfa em Valor (R$)') - 59.994) < 0.01);
  assert.equal(facts.some((f) => f.label.startsWith('soma de Prazo')), false);
});

test('mês em "mm/aaaa" vira rótulo curto no eixo', () => {
  const s = source(['Mês', 'Horas'], [['01/2026', '10'], ['02/2026', '20'], ['03/2026', '30']]);
  const chart = resolveChart({ kind: 'line', tableRef: s[0]?.blocks?.[0]?.id ?? 'A1.b1', category: 'Mês', series: ['Horas'], highlight: '02/2026' }, s);
  assert.deepEqual(chart.categories, ['jan/26', 'fev/26', 'mar/26']);
});

test('alternativas: nem total, nem média, nem participação', () => {
  const rows = [['Um', '460.000,00'], ['Dois', '1.200.000,00']];
  const tables = [source(['Opção', 'Investimento (R$)'], rows), source(['Scenario', 'Investimento (R$)'], rows), source(['Item', 'Investimento (R$)'], rows, { name: 'Propuestas' }), source(['Item', 'Investimento (R$)'], [['Cenário A', '1,00'], ['Cenário B', '2,00']])];
  for (const s of tables) {
    const { table } = s[0].blocks[0];
    assert.ok(areAlternatives(table));
    assert.deepEqual(tableFacts(table, 'pt-BR').filter((f) => /^(soma|média|participação)/.test(f.label)), []);
    assert.equal(chart({ kind: 'bar', category: table.columns[0].name, series: ['Investimento (R$)'] }, s).additive, false);
  }
  // Cenários contados se somam; seção com o nome vale para a tabela dentro dela.
  assert.ok(!areAlternatives(source(['Módulo', 'Cenários previstos'], [['Vendas', '104'], ['Fiscal', '90']], { name: 'Cenários' })[0].blocks[0].table));
  const { table } = source(['Item', 'Valor (R$)'], rows)[0].blocks[0];
  assert.ok(areAlternatives({ ...table, section: 'Alternativas avaliadas' }));
});

test('série no tempo só com intervalo regular', () => {
  const dated = (days) => source(['Data', 'Horas'], days.map((d, i) => [d, String(i + 4)]));
  const regular = (days) => chart({ kind: 'line', category: 'Data', series: ['Horas'] }, dated(days)).regular;
  const events = ['12/01/2026', '14/03/2026', '02/06/2026', '19/08/2026', '23/10/2026'];
  assert.equal(regular(events), false);
  assert.ok(!tableFacts(dated(events)[0].blocks[0].table, 'pt-BR').some((f) => /variação/.test(f.label)));
  assert.equal(regular(['05/01/2026', '12/01/2026', '19/01/2026', '26/01/2026']), true);
  assert.equal(regular(['08/01/2026', '09/01/2026', '12/01/2026', '13/01/2026', '14/01/2026']), true); // fim de semana
  assert.equal(regular(['31/01/2026', '28/02/2026', '31/03/2026']), true);
  const week = chart({ kind: 'line', category: 'Data', series: ['Horas'] }, dated(['05/01/2026', '12/01/2026', '19/01/2026']));
  assert.deepEqual(week.categories, ['05/01', '12/01', '19/01']);
  assert.deepEqual(week.labels, ['05/01/2026', '12/01/2026', '19/01/2026']);
});

test('nome citado no singular ou no plural', () => {
  assert.ok(cites('duas falhas de disco somaram', 'Falha de disco'));
  assert.ok(!cites('falha de energia', 'Falha de disco'));
});
