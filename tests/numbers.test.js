import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectDecimalStyle, detectLang, findNumbers, findWordNumbers, formatDate, formatNumber, inferColumn, parseDate, parseNumber } from '../app/js/numbers.js';

const value = (text, lang) => parseNumber(text, lang)?.value ?? null;

test('parseNumber em pt-BR', () => {
  const cases = {
    '1.234,56': 1234.56, '1.234': 1234, '1.234.567': 1234567, '12,5': 12.5, '0,75': 0.75, '0.750': 0.75, '1.5': 1.5,
    'R$ 1.234,56': 1234.56, 'R$ 1,2 milhão': 1200000, 'R$ 3,4 bi': 3.4e9, '15 mil': 15000, '12,5%': 12.5, '-3%': -3, '−3%': -3,
    '(1.200)': -1200, 'R$ (1.200,50)': -1200.5, '(R$ 10,00)': -10, '-R$ 5,00': -5, 'R$ -5,00': -5, '1.200-': -1200,
    '1 234 567,8': 1234567.8, '1\u00A0234,5': 1234.5, '+7': 7, '1,5E+3': 1500, '30 dias': 30, 0: 0,
  };
  for (const [text, expected] of Object.entries(cases)) assert.equal(value(text), expected, text);
});

test('parseNumber devolve null para vazio, traço, texto, data e código', () => {
  for (const text of ['', ' ', '-', '–', 'n/d', 'N/A', '#DIV/0!', 'abc', 'Lote 12', '12 e 13', '03/04/2025', '2025-04-03', '1.2.3', '1º', '12.345.678/0001-90', null, undefined]) {
    assert.equal(parseNumber(text), null, String(text));
  }
});

test('parseNumber traz unidade e tipo', () => {
  assert.deepEqual(parseNumber('R$ 1,2 milhão'), { value: 1200000, unit: 'R$', type: 'currency' });
  assert.deepEqual(parseNumber('US$ 3M'), { value: 3000000, unit: 'US$', type: 'currency' });
  assert.deepEqual(parseNumber('0,3 p.p.'), { value: 0.3, unit: 'p.p.', type: 'percent' });
});

test('parseNumber em inglês e formatos estrangeiros inequívocos', () => {
  assert.equal(value('1,234', 'en-US'), 1234);
  assert.equal(value('1.234', 'en-US'), 1.234);
  assert.equal(value('$1.2 million', 'en-US'), 1200000);
  assert.equal(value('1,234.56', 'pt-BR'), 1234.56);
  assert.equal(value('1.234,56', 'en-US'), 1234.56);
});

test('parseDate', () => {
  assert.equal(parseDate('03/04/2025'), '2025-04-03');
  assert.equal(parseDate('03/04/2025', 'en-US'), '2025-03-04');
  assert.equal(parseDate('3 de abril de 2025'), '2025-04-03');
  assert.equal(parseDate('abr/25'), '2025-04');
  assert.equal(parseDate('4T25'), '2025-T4');
  assert.equal(parseDate('31/02/2025'), null);
  assert.equal(parseDate('12'), null);
});

const brief = (text, lang) => findNumbers(text, lang).map((n) => n.value);

test('findNumbers: escala, faixas, sinal e datas', () => {
  assert.deepEqual(brief('De R$ 10 a 15 milhões em 2023-2025, queda de 12,5% (de 48 para 42 dias) até 31/12/2025.'), [1e7, 1.5e7, 2023, 2025, 12.5, 48, 42, '2025-12-31']);
  assert.deepEqual(brief('entre 10 e 15 mil; 200 a 1 mil; 10-15%'), [10000, 15000, 200, 1000, 10, 15]);
  assert.deepEqual(brief('caiu -3,2 p.p.; vendeu 5K, R$1,2M e 2 mil reais'), [-3.2, 5000, 1200000, 2000]);
  assert.deepEqual(brief('em abril de 2025 e 3 de maio de 2024'), ['2025-04', '2024-05-03']);
  assert.deepEqual(brief('itens 1,2,3 e 4'), [1, 2, 3, 4]);
});

test('findNumbers: ordinais, identificadores, códigos, horas e links', () => {
  const [ordinal] = findNumbers('1º trimestre');
  assert.equal(ordinal.value, 1);
  assert.equal(ordinal.ordinal, true);
  assert.deepEqual(brief('CO2 e Q3 na sala B12, ISO 9001'), [9001]);
  assert.deepEqual(findNumbers('CNPJ 12.345.678/0001-90 às 14h30').map((n) => n.type), ['code', 'time']);
  assert.deepEqual(brief('veja https://exemplo.invalid/2024/10 e a@b9.com'), []);
});

test('findNumbers: índice e texto apontam para o original', () => {
  const text = 'O gasto foi de R$\u00A01.200,00 (−5%), ou US$ 3 mi.';
  const found = findNumbers(text);
  for (const n of found) assert.equal(text.substr(n.index, n.text.length), n.text);
  assert.deepEqual(found.map((n) => n.value), [1200, -5, 3000000]);
  assert.equal(found[2].scale, 1e6);
  assert.equal(findNumbers('são 1.234 itens')[0].alt, 1.234);
});

test('findNumbers em inglês', () => {
  assert.deepEqual(brief('Revenue of $1,234.5 rose to 5 million on April 3, 2025', 'en-US'), [1234.5, 5e6, '2025-04-03']);
});

test('findNumbers é linear em textos longos', () => {
  const start = performance.now();
  findNumbers('1.234,5 e 12/05/2025; '.repeat(10000));
  findNumbers('9'.repeat(50000));
  findNumbers('1.'.repeat(30000));
  assert.ok(performance.now() - start < 3000);
});

test('inferColumn: o separador é decidido pela coluna', () => {
  assert.deepEqual(inferColumn(['1.234', '12.5']).values, [1.234, 12.5]);
  assert.deepEqual(inferColumn(['1.234', '12,5']).values, [1234, 12.5]);
  const doubtful = inferColumn(['1.234', '2.500']);
  assert.deepEqual(doubtful.values, [1234, 2500]);
  assert.match(doubtful.ambiguous, /1234/);
  assert.equal(inferColumn(['1.234', '2.500'], 'pt-BR', '', { style: 'comma' }).ambiguous, undefined);
});

test('inferColumn: tipos, vazios e unidades', () => {
  const percent = inferColumn(['10%', '', 'n/d', '5%']);
  assert.equal(percent.type, 'percent');
  assert.deepEqual(percent.values, [10, null, null, 5]);
  assert.equal(inferColumn(['10', '20'], 'pt-BR', 'Valor (R$ mil)').unit, 'R$ mil');
  assert.equal(inferColumn(['10', '20'], 'pt-BR', 'Prazo (dias)').unit, 'dias');
  assert.equal(inferColumn(['2024', '2025'], 'pt-BR', 'Ano').type, 'date');
  assert.equal(inferColumn(['1001', '1002'], 'pt-BR', 'Código').type, 'text');
  assert.equal(inferColumn(['10', '20'], 'pt-BR', 'Pedidos').type, 'number');
  assert.equal(inferColumn(['01', '02']).type, 'text');
  assert.equal(inferColumn(['', null]).type, 'text');
  const mixed = inferColumn(['10%', 'R$ 5', '3 dias']);
  assert.equal(mixed.type, 'text');
  assert.match(mixed.ambiguous, /mistura/);
  const partial = inferColumn(['1', '2', '3', '4', 'a confirmar']);
  assert.deepEqual(partial.values, [1, 2, 3, 4, null]);
  assert.match(partial.ambiguous, /a confirmar/);
});

test('inferColumn: ordem de dia e mês decidida pela coluna', () => {
  assert.deepEqual(inferColumn(['03/04/2025', '05/04/2025']).values, ['2025-04-03', '2025-04-05']);
  assert.deepEqual(inferColumn(['03/04/2025', '05/20/2025']).values, ['2025-03-04', '2025-05-20']);
  assert.match(inferColumn(['03/04/2025'], 'en-US').ambiguous, /mês primeiro/);
});

test('formatNumber e formatDate', () => {
  assert.equal(formatNumber(1234567.5, 'pt-BR', { type: 'currency', unit: 'R$' }), 'R$ 1.234.567,50');
  assert.equal(formatNumber(1234567, 'pt-BR', { type: 'currency', unit: 'R$', compact: 'long' }), 'R$ 1,2 milhão');
  assert.equal(formatNumber(2.4e6, 'pt-BR', { compact: 'long' }), '2,4 milhões');
  assert.equal(formatNumber(999950, 'pt-BR', { compact: true }), '1 mi');
  assert.equal(formatNumber(1.5e6, 'en-US', { compact: true }), '1.5M');
  assert.equal(formatNumber(12.5, 'pt-BR', { type: 'percent' }), '12,5%');
  assert.equal(formatNumber(-0.001, 'pt-BR'), '0');
  assert.equal(formatNumber(1200, 'pt-BR', { type: 'currency', unit: 'R$ mil' }), 'R$ 1.200 mil');
  assert.equal(formatNumber(null), '');
  assert.equal(formatDate('2025-04-03'), '03/04/2025');
  assert.equal(formatDate('2025-04'), 'abr/25');
  assert.equal(formatDate('2025-04-03', 'en-US'), '04/03/2025');
});

test('formatNumber e parseNumber são inversos', () => {
  for (const lang of ['pt-BR', 'en-US', 'es-ES', 'de-DE', 'fr-FR']) {
    for (const v of [0, 7, -12.5, 1234, 1234.5, 98765432.1]) assert.equal(value(formatNumber(v, lang), lang), v, `${lang} ${v}`);
  }
});

test('detectLang e detectDecimalStyle', () => {
  assert.equal(detectLang('O prazo de entrega caiu e a meta foi cumprida.'), 'pt-BR');
  assert.equal(detectLang('The delivery time is down and the target was met.'), 'en-US');
  assert.equal(detectLang('El plazo de entrega bajó y los proveedores cumplieron la meta del año.'), 'es-ES');
  assert.equal(detectLang(''), 'pt-BR');
  assert.equal(detectDecimalStyle('subiu 12,5% e 3,2%'), 'comma');
  assert.equal(detectDecimalStyle('up 12.5% to 1,234.50'), 'dot');
  assert.equal(detectDecimalStyle('1.234 itens'), null);
});

test('findWordNumbers lê números por extenso, compostos e com escala', () => {
  const read = (text, lang) => findWordNumbers(text, lang).map((n) => [n.value, n.type, n.unit]);
  const one = (text, value, type = 'number', unit = '', lang = 'pt-BR') => assert.deepEqual(read(text, lang), [[value, type, unit]], text);
  one('Vinte e sete fornecedores atrasaram', 27);
  one('a multa seria de quinze milhões de reais', 15e6, 'currency', 'R$');
  one('dois milhões e trezentos mil reais', 2.3e6, 'currency', 'R$');
  one('dois milhões e meio de reais', 2.5e6, 'currency', 'R$');
  one('três vírgula cinco por cento', 3.5, 'percent', '%');
  one('dois e meio pontos percentuais', 2.5, 'percent', 'p.p.');
  one('mil e duzentos pedidos', 1200);
  one('meia dúzia de casos', 6);
  one('twenty-seven suppliers', 27, 'number', '', 'en-US');
  one('two hundred and five thousand dollars', 205000, 'currency', 'US$', 'en-US');
  one('treinta y uno proveedores', 31, 'number', '', 'es-ES');
  assert.deepEqual(read('entre mil e dois mil pedidos').map((x) => x[0]), [1000, 2000]);
  assert.equal(findWordNumbers('dezenas de casos')[0].vague, true);
});

test('findWordNumbers ignora artigo, palavra composta e o que já está em algarismos', () => {
  for (const text of ['um fornecedor e uma parte', 'dois-pontos', 'R$ 604 mil', '1,2 milhão', 'os dados dos meses']) assert.deepEqual(findWordNumbers(text), [], text);
  assert.equal(findNumbers('custou 3 milhões e meio de reais')[0].value, 3.5e6);
});

test('R$ com três algarismos depois do ponto não é ambíguo em português; centavos têm duas casas', () => {
  const column = inferColumn(['R$ 180.000', 'R$ 95.000'], 'pt-BR', 'Orçado');
  assert.equal(column.ambiguous, undefined);
  assert.deepEqual(column.values, [180000, 95000]);
  assert.ok(inferColumn(['180.000', '95.000'], 'pt-BR', 'Peso').ambiguous);
  assert.equal(formatNumber(22.7, 'pt-BR', { type: 'currency', unit: 'R$', decimals: 1 }).replace(/\s/g, ' '), 'R$ 22,70');
});

test('abreviação sem casas não muda a ordem de grandeza', () => {
  const long = (v, decimals) => formatNumber(v, 'pt-BR', { type: 'currency', unit: 'R$', compact: 'long', decimals });
  assert.equal(long(520000, 0), 'R$ 520 mil');
  assert.equal(long(640000, 0), 'R$ 640 mil');
  assert.equal(long(999950, 1), 'R$ 1,0 milhão');
  for (const base of [1e3, 1e6, 1e9]) {
    for (let k = 500; k < 1000; k += 7) {
      const text = formatNumber(k * base, 'pt-BR', { compact: 'long', decimals: 0 });
      assert.ok(text.startsWith(k >= 998 ? '1 ' : `${k} `), `${k * base}: ${text}`);
    }
  }
});
