import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inferColumn } from '../app/js/numbers.js';
import { checkDeck, finiteVerb, contrastRatio } from '../app/js/check.js';

function table(id, name, loc, header, rows, lang = 'pt-BR') {
  const cols = header.map((h, i) => inferColumn(rows.map((r) => r[i]), lang, h));
  return { id, type: 'table', loc, table: { name, columns: cols.map(({ values, ...c }) => c), rows: rows.map((r, ri) => r.map((text, i) => ({ text, value: cols[i].values[ri] }))) } };
}
const sources = [{
  id: 'A1', name: 'relatorio 2.docx', lang: 'pt-BR', warnings: [], blocks: [
    { id: 'A1.b1', type: 'heading', level: 1, loc: 'p. 1', text: 'Compras do semestre' },
    { id: 'A1.b2', type: 'para', loc: 'p. 1', text: 'O valor total foi de R$ 1.234.567,00 em 2025. O prazo caiu de 48 para 42 dias. Segundo a diretoria, "a troca de sistema elimina retrabalho e reduz filas". O contrato com a Alfa vence em 30/09/2025.' },
    table('A1.b3', 'Fornecedores', 'p. 2', ['Fornecedor', 'Valor (R$)', 'Orçado (R$)'], [['Alfa', '380.000,00', '400.000,00'], ['Beta', '620.000,00', '600.000,00']]),
  ],
}];
const slide = (extra) => ({ id: 's2', type: 'blocks', title: 'O prazo de compra caiu no semestre', refs: ['A1.b2'], notes: 'Fonte: relatorio 2.docx, p. 1', blocks: [{ label: 'Prazo', text: 'De 48 para 42 dias.' }], ...extra });
const deckOf = (...slides) => ({ title: 'Compras do semestre', lang: 'pt-BR', mode: 'read', gaps: [], moved: [], slides: [{ id: 's1', type: 'cover', title: 'Compras do semestre', refs: [], notes: '' }, ...slides, { id: 's9', type: 'closing', title: 'O prazo caiu e a dependência continua', refs: ['A1.b2'], notes: 'Fonte: x', bullets: ['O prazo caiu.'] }] });
const run = (extra, opts = {}) => checkDeck(deckOf(slide(extra)), sources, null, { mode: 'read', date: 'julho de 2025', ...opts }).filter((f) => f.slideId === 's2');
const has = (list, rule, level, text = /./) => assert.ok(list.some((f) => f.rule === rule && f.level === level && text.test(f.msg)), `esperava ${rule}/${level} em ${JSON.stringify(list, null, 1)}`);
const none = (list, rule) => assert.deepEqual(list.filter((f) => f.rule === rule), []);
const body = (text) => ({ blocks: [{ label: 'Prazo', text }] });

test('slide correto não gera achado', () => {
  assert.deepEqual(run({}), []);
});

test('números: arredondamento, escala e idioma casam com a fonte', () => {
  for (const text of ['Total de R$ 1,2 milhão.', 'Total de R$ 1.234.567.', 'Cerca de R$ 1.250.000 no ano.', 'R$ 1.235 mil em 2025.', 'O prazo caiu de 48 para 42 dias.', 'Alfa tem 38% do valor.', 'As duas somam R$ 1 milhão.']) none(run(body(text)), 'R20');
});

test('números sem origem bloqueiam', () => {
  for (const text of ['Total de R$ 1,3 milhão.', 'O prazo caiu 12,5%.', 'Foram 57 dias.', 'Em 2023 foi pior.', 'Vence em 30/10/2025.', 'A reunião é às 14:30.', 'O gasto é 3x maior.']) has(run(body(text)), 'R20', 'block');
});

test('participação só vale com o nome a que se refere', () => {
  // O valor existe, calculado da tabela, mas o texto não diz de quem: avisa e diz de quem é. Valor que não existe continua barrado.
  const found = run(body('O risco cresceu 38%.'));
  has(found, 'R20', 'warn', /38%.*só existe como .*participação de Alfa/);
  assert.ok(!found.some((f) => f.level === 'block'));
  has(run(body('O risco cresceu 47%.')), 'R20', 'block', /47%/);
});

test('contagem escrita no arquivo e nome no plural não são barrados; valor inventado é', () => {
  const stops = [{ id: 'A1', name: 'ivai.docx', lang: 'pt-BR', warnings: [], blocks: [
    { id: 'A1.b1', type: 'heading', level: 1, loc: 'p. 1', text: 'Compras do semestre' },
    { id: 'A1.b2', type: 'para', loc: 'p. 1', text: 'A nuvem não resolve as paradas causadas por queda de internet, que foram duas das cinco. Em 2026 houve cinco paradas.' },
    table('A1.b3', 'Paradas', 'linhas 1-6', ['Data', 'Causa', 'Duração (horas)'], [['12/01/2026', 'Queda de internet', '4'], ['14/03/2026', 'Falha de disco', '11'], ['02/06/2026', 'Queda de internet', '3'], ['19/08/2026', 'Falha de disco', '6'], ['23/10/2026', 'Atualização', '7']]),
  ] }];
  const said = (text) => checkDeck(deckOf(slide({ title: 'O disco parou o ERP', refs: ['A1.b2', 'A1.b3'], notes: 'Fonte: ivai.docx, p. 1', blocks: [{ label: 'Paradas', text }] })), stops, null, { mode: 'read', date: 'dezembro de 2026' })
    .filter((f) => f.slideId === 's2' && f.rule === 'R20');
  for (const text of ['Queda de internet causou duas das cinco paradas de 2026.', 'Duas falhas de disco somaram 17 das 31 horas, 55% do total.', 'Falha de disco somou 55% das horas.']) {
    assert.deepEqual(said(text).filter((f) => !/Este nome/.test(f.msg)), [], text);
  }
  for (const text of ['Queda de internet causou três das cinco paradas.', 'As paradas custaram R$ 7,3 milhões.', 'Falha de disco somou 47% das horas.', 'Quatro falhas de disco pararam o ERP.']) has(said(text), 'R20', 'block');
});

test('a dúvida de leitura da coluna sai uma vez, com o lugar dela', () => {
  const block = table('A1.b1', 'Paradas', 'aba X!A1:B3', ['Item', 'Peso'], [['A', '1.234'], ['B', '2.345']], 'pt-BR');
  const doubt = block.table.columns[1].ambiguous;
  assert.ok(doubt);
  const found = checkDeck(deckOf(slide({})), [{ ...sources[0], blocks: [...sources[0].blocks, { ...block, id: 'A1.b9' }], warnings: [`Confira a coluna "Peso": ${doubt}`] }], null, { mode: 'read' });
  assert.equal(found.filter((f) => f.msg.includes('1.234')).length, 1);
});

test('ordinais, numeração, locais e contagens não são afirmações numéricas', () => {
  const texts = ['1. Rever o contrato', 'O 1º passo é o 3o da lista', 'Ver slide 7, p. 12 e etapa 4', 'Fornecedores (2/3)', 'Fonte: relatorio 2.docx, p. 1', 'Veja A1.b3'];
  for (const text of texts) none(run(body(text)), 'R20');
  none(run({ title: 'Dois blocos resumem as 2 frentes do prazo', blocks: [{ label: 'a', text: 'Prazo' }, { label: 'b', text: 'Valor' }] }), 'R20');
});

test('unidade trocada: porcentagem tirada de outra medida bloqueia; coluna sem unidade só avisa', () => {
  // Era aviso; "42 dias" não comprova "42%".
  has(run(body('A redução foi de 42%.')), 'R20', 'block', /42%/);
  has(run(body('Perdemos quarenta e dois por cento dos pedidos.')), 'R20', 'block');
  const loose = [{ ...sources[0], blocks: [...sources[0].blocks, table('A1.b4', 'Rejeição', 'p. 3', ['Lote', 'Rejeição'], [['L1', '24'], ['L2', '7']])] }];
  const found = checkDeck(deckOf(slide(body('A rejeição do L1 é de 24%.'))), loose, null, { mode: 'read' }).filter((f) => f.slideId === 's2');
  has(found, 'R20', 'warn', /outra unidade/);
  assert.ok(!found.some((f) => f.level === 'block'));
});

test('R20: arredondamento grosso avisa', () => {
  const many = [{ ...sources[0], blocks: [...sources[0].blocks, { id: 'A1.b9', type: 'para', loc: 'p. 4', text: 'O frete custou R$ 4.700 mil.' }] }];
  const check = (text) => checkDeck(deckOf(slide(body(text))), many, null, { mode: 'read' }).filter((f) => f.slideId === 's2' && f.rule === 'R20');
  has(check('O frete custa 5 milhões por ano.'), 'R20', 'warn', /arredondamento/);
  has(check('O frete custa 7 milhões por ano.'), 'R20', 'block');
  assert.deepEqual(check('O frete custou R$ 4,7 milhões.'), []);
});

test('conta registrada: certa libera, errada ou com parcela inventada bloqueia', () => {
  const calc = (text, expr) => ({ ...body(`O prazo caiu ${text}.`), calc: [{ text, expr, note: '' }] });
  none(run(calc('12,5%', '(48-42)/48*100')), 'R20');
  none(run({ ...body('A média é de 45 dias.'), calc: [{ text: '45', expr: '(48+42)/2', note: '' }] }), 'R20');
  has(run(calc('15%', '(48-42)/48*100')), 'R20', 'block', /dá 12,5/);
  has(run(calc('16%', '(50-42)/50*100')), 'R20', 'block', /50/);
  has(run(calc('16%', 'preço/2')), 'R20', 'block', /não fecha/);
});

test('número do título precisa estar no corpo', () => {
  has(run({ title: 'O valor comprado soma R$ 1,2 milhão' }), 'R5', 'block', /1,2 milhão/);
  none(run({ title: 'O valor comprado soma R$ 1,2 milhão', ...body('R$ 1.234.567,00 no semestre.') }), 'R5');
  none(run({ type: 'chart', title: 'Beta recebe R$ 620 mil', blocks: undefined, chart: { kind: 'bar', tableRef: 'A1.b3', category: 'Fornecedor', series: ['Valor (R$)'] } }), 'R5');
  has(run({ blocks: [] }), 'R5', 'block', /nenhum corpo/);
});

test('citação e nome', () => {
  none(run(body('A diretoria diz que "a troca de sistema elimina retrabalho".')), 'R20');
  has(run(body('A diretoria diz que "a troca de sistema dobra a receita".')), 'R20', 'block', /citação/);
  has(run(body('O contrato com a Zenite vence.')), 'R20', 'warn', /Zenite/);
});

test('número do pedido do usuário avisa em vez de bloquear', () => {
  const found = run({ ...body('A meta é de 35 dias.'), userInput: 'diga que a meta é 35 dias' });
  has(found, 'R20', 'warn', /seu pedido/);
  assert.ok(!found.some((f) => f.level === 'block'));
});

test('verbo conjugado', () => {
  const yes = ['O prazo médio de compra caiu 12%', 'A empresa compra 30% mais aço', 'Alfa concentra 38% do valor', 'Três fornecedores respondem por metade do gasto', 'Há dois contratos vencidos', 'O estoque não cobre a demanda', 'Aprove o orçamento até julho', 'Custos sobem mais que a receita', 'Renegociar a rota B resolve o estouro'];
  const no = ['Resultados', 'Análise de fornecedores', 'Visão geral do projeto', 'Política de compra', 'Próximos passos', 'Receita mensal por filial', 'Queda de 12% no prazo', 'Plano para 2025', 'Filial São Paulo', 'Garantia de entrega'];
  for (const t of yes) assert.equal(finiteVerb(t), 'yes', t);
  for (const t of no) assert.equal(finiteVerb(t), 'no', t);
  assert.equal(finiteVerb('Revenue grew 12% in the South', 'en-US'), 'yes');
  assert.equal(finiteVerb('Supplier analysis', 'en-US'), 'no');
  assert.equal(finiteVerb('Der Umsatz stieg', 'de-DE'), 'unknown');
});

test('título: assunto bloqueia, dúvida e tamanho avisam, repetição bloqueia', () => {
  has(run({ title: 'Análise de prazo' }), 'R3', 'block');
  has(run({ title: 'O fluxo novo estanca pedidos parados' }), 'R3', 'warn');
  has(run({ title: 'O prazo de compra caiu porque o novo sistema eliminou duas etapas de aprovação manual que existiam antes na diretoria' }), 'R4', 'warn');
  has(checkDeck(deckOf(slide({}), slide({ id: 's3' })), sources, null, {}), 'R2', 'block');
  has(run({ title: '' }), 'R25', 'block');
  has(run(body('[inserir valor]')), 'R25', 'block');
});

test('densidade depende do modo', () => {
  const words = (n) => Array.from({ length: n }, () => 'prazo').join(' ');
  has(run(body(words(45)), { mode: 'live' }), 'R7', 'warn');
  has(run(body(words(70)), { mode: 'live' }), 'R7', 'block');
  none(run(body(words(70))), 'R7');
  has(run(body(words(160))), 'R7', 'warn');
  const bullets = Array.from({ length: 5 }, () => 'Prazo');
  has(run({ blocks: undefined, bullets }, { mode: 'live' }), 'R8', 'warn');
  none(run({ blocks: undefined, bullets }), 'R8');
  has(run({}, { mode: 'live' }), 'R9', 'warn', /nenhuma/);
});

test('gráfico: forma, previsão e tabela inexistente', () => {
  const chart = (spec) => run({ type: 'chart', blocks: undefined, title: 'Beta recebe mais que Alfa', chart: { kind: 'bar', tableRef: 'A1.b3', category: 'Fornecedor', series: ['Valor (R$)'], ...spec } });
  assert.deepEqual(chart({}).filter((f) => f.level !== 'report'), []);
  has(chart({ kind: 'line' }), 'R13', 'warn', /tempo/);
  has(chart({ kind: 'radar' }), 'R13', 'block');
  has(chart({ series: ['Valor (R$)', 'Orçado (R$)'] }), 'R15', 'block', /Orçado/);
  none(chart({ series: ['Valor (R$)', 'Orçado (R$)'], forecastSeries: ['Orçado (R$)'] }), 'R15');
  has(chart({ tableRef: 'A9.b9' }), 'R20', 'block');
  has(chart({ highlight: 'Gama' }), 'R11', 'warn');
});

test('sequência: sumário, agenda e fecho', () => {
  const many = Array.from({ length: 7 }, (_, i) => slide({ id: `m${i}`, title: `O prazo caiu na etapa ${'abcdefg'[i]}` }));
  const found = checkDeck(deckOf(...many), sources, null, { mode: 'read' });
  has(found, 'R6', 'warn', /sumário executivo/);
  const noClose = deckOf(slide({}));
  noClose.slides.pop();
  noClose.slides.push(slide({ id: 's3', title: 'O valor total cresceu' }));
  has(checkDeck(noClose, sources, null, {}), 'R6', 'warn', /conclusões/);
});

test('lacunas, movidos e avisos de leitura são relatados', () => {
  const deck = { ...deckOf(slide({})), gaps: ['Sem riscos.'], moved: ['Tabela X.'] };
  const found = checkDeck(deck, [{ ...sources[0], warnings: ['Página 3 parece digitalizada.'] }], null, {});
  has(found, 'R20', 'report', /Sem riscos/);
  has(found, 'R9', 'report', /Tabela X/);
  has(found, 'R23', 'warn', /digitalizada/);
});

test('cenas: encaixe, letra, contraste, margem, sobreposição e texto alternativo', () => {
  const text = (extra) => ({ kind: 'text', role: 'body', x: 0.6, y: 2, w: 6, h: 1, paras: [{ runs: [{ text: 'Prazo', color: '333333' }] }], size: 16, color: '333333', bg: 'FFFFFF', lines: 1, overflow: false, ...extra });
  const title = text({ role: 'title', y: 0.6, h: 0.9, size: 24 });
  const scene = (...elements) => checkDeck(deckOf(slide({})), sources, [{ slideId: 's2', type: 'blocks', bg: 'FFFFFF', elements: [title, ...elements] }], {}).filter((f) => f.slideId === 's2');
  assert.deepEqual(scene(text({})), []);
  has(scene(text({ overflow: true })), 'R21', 'block');
  has(scene(text({ x: 10, w: 5 })), 'R21', 'block');
  has(scene(text({ size: 13 })), 'R16', 'block', /14 pt/);
  has(scene(text({ paras: [{ runs: [{ text: 'x', color: '999999' }] }] })), 'R18', 'block', /4,5:1/);
  has(scene(text({ x: 0.2 })), 'R19', 'warn');
  has(scene(text({}), text({ y: 2.4 })), 'R19', 'warn', /sobrepostos/);
  const chart = { kind: 'chart', x: 0.6, y: 2, w: 8, h: 4, data: { categories: ['a'], series: [{ name: 'v', values: [1] }] }, colors: ['00625A', 'DDDDDD'], alt: '' };
  has(scene(chart), 'R25', 'block', /alternativo/);
  has(scene(chart), 'R18', 'block', /DDDDDD/);
  // Formato real de layout.js: grade e fundo claros não contam como marca.
  none(scene({ ...chart, alt: 'Barras.', colors: { accent: '00625A', series: ['00625A'], grid: 'E5E5E5', bg: 'FFFFFF' } }), 'R18');
  none(scene(text({ role: 'label', y: 0.44, h: 0.15 })), 'R19');
  assert.ok(Math.abs(contrastRatio('777777', 'FFFFFF') - 4.478) < 0.001);
});

test('deck vazio ou torto não derruba a verificação', () => {
  has(checkDeck({}, sources, null, {}), 'R25', 'block');
  assert.doesNotThrow(() => checkDeck({ slides: [{ id: 'a', type: 'kpi', title: null, kpis: [null, {}], columns: [null], bullets: 'x', chart: {}, table: { header: null } }] }, [], null, {}));
});

test('conta aceita o valor como está escrito em mil, sem misturar escalas', () => {
  const sources = [{ id: 'A1', name: 'x.txt', lang: 'pt-BR', warnings: [], blocks: [{ id: 'A1.b1', type: 'para', loc: 'p. 1', text: 'Dos R$ 604 mil, R$ 56 mil vieram de volume. O contrato soma R$ 7 milhões.' }] }];
  const run = (text, expr) => checkDeck({ lang: 'pt-BR', slides: [{ id: 's1', type: 'blocks', title: 'O gasto caiu', refs: ['A1.b1'], bullets: [text], calc: [{ text, expr }] }] }, sources, null, {})
    .filter((f) => f.rule === 'R20' && f.level === 'block');
  assert.deepEqual(run('9,3%', '56/604*100'), []);
  assert.ok(run('800%', '56/7*100').length);
});

test('R20: número por extenso sem origem bloqueia', () => {
  has(run(body('Vinte e sete fornecedores atrasaram e a multa seria de quinze milhões de reais.')), 'R20', 'block', /Vinte e sete/);
  has(run(body('Vinte e sete fornecedores atrasaram e a multa seria de quinze milhões de reais.')), 'R20', 'block', /quinze milhões de reais/);
  for (const text of ['Doze fornecedores atrasaram.', 'A queda foi de dez por cento.', 'A reunião é em quinze de março.', 'Foram trezentos e vinte pedidos.', 'O contrato custa dois mil e quinhentos reais.']) has(run(body(text)), 'R20', 'block');
  has(run({ takeaway: 'Doze fornecedores atrasaram.' }), 'R20', 'block');
});

test('R20: proporção e quantidade vaga por extenso avisam', () => {
  for (const text of ['O atraso triplicou.', 'O prazo caiu pela metade.', 'O gasto dobrou no período.', 'Dezenas de contratos venceram.', 'Dois terços dos pedidos atrasam.']) {
    has(run(body(text)), 'R20', 'warn');
    assert.ok(!run(body(text)).some((f) => f.rule === 'R20' && f.level === 'block'), text);
  }
});

test('R20: contagem por extenso legítima passa', () => {
  for (const text of ['Os dois fornecedores entregam no prazo.', 'O contrato vale por doze meses.', 'O prazo caiu de quarenta e oito para quarenta e dois dias.', 'O gasto foi de cerca de um milhão e duzentos mil reais.', 'O contrato vence em trinta de setembro.']) none(run(body(text)), 'R20');
  none(run({ blocks: undefined, bullets: ['Rever o prazo.', 'Medir o prazo.', 'Publicar o prazo.'], title: 'As três ações reduzem o prazo de compra' }), 'R20');
});

test('R20 em inglês lê número por extenso', () => {
  const en = [{ ...sources[0], lang: 'en-US', blocks: [{ id: 'A1.b2', type: 'para', loc: 'p. 1', text: 'Lead time fell from 48 to 42 days across two suppliers.' }] }];
  const check = (text) => checkDeck({ ...deckOf(slide({ title: 'Lead time fell this year', blocks: [{ label: 'Lead time', text }] })), lang: 'en-US' }, en, null, { mode: 'read' }).filter((f) => f.slideId === 's2' && f.rule === 'R20');
  assert.equal(check('Twenty-seven suppliers were late.')[0]?.level, 'block');
  assert.equal(check('The fine is fifteen million dollars.')[0]?.level, 'block');
  assert.equal(check('Lead time doubled.')[0]?.level, 'warn');
  assert.deepEqual(check('Lead time fell to forty-two days at two suppliers.'), []);
});

test('R5: item único que não retoma o título avisa', () => {
  const lone = { title: 'Compras e Vendas terminaram a configuração', blocks: undefined };
  has(run({ ...lone, bullets: ['Fiscal está atrás do planejado porque o layout mudou.'] }), 'R5', 'warn', /único item/);
  none(run({ ...lone, bullets: ['A configuração terminou no prazo nas duas áreas.'] }), 'R5');
  none(run({ ...lone, bullets: ['Fiscal está atrás do planejado porque o layout mudou.', 'O treinamento começa depois.'] }), 'R5');
});

test('R2: títulos parecidos viram um aviso só', () => {
  const many = [1, 2, 3, 4, 5].map((n) => slide({ id: `p${n}`, title: `O processo ${n} leva dias demais no setor de compras` }));
  const found = checkDeck(deckOf(...many), sources, null, { mode: 'read' }).filter((f) => f.rule === 'R2' && /quase a mesma coisa/.test(f.msg));
  assert.equal(found.length, 1);
  assert.match(found[0].msg, /slides 2, 3, 4, 5 e 6/);
});

test('R5: título que nenhum bloco retoma avisa', () => {
  const source = [{ ...sources[0], blocks: [...sources[0].blocks, { id: 'A1.b5', type: 'para', loc: 'p. 3', text: 'A integração com o WMS falhou em 6 dos 22 cenários. A integração bancária foi homologada em 11/09/2026. A integração bancária foi homologada. Marta assume a frente de Suprimentos.' }] }];
  const check = (title, ...texts) => checkDeck(deckOf(slide({ title, blocks: texts.map((text, i) => ({ label: ['Integrações', 'Equipe'][i], text })) })), source, null, { mode: 'read' }).filter((f) => f.slideId === 's2' && f.rule === 'R5');
  const wms = 'A integração com o WMS falhou em 6 dos 22 cenários.';
  const team = 'Marta assume a frente de Suprimentos.';
  has(check('A integração bancária foi homologada em 11/09/2026', wms, team), 'R5', 'warn', /Nenhum dos blocos/);
  has(check('A integração bancária foi homologada', wms, team), 'R5', 'warn', /Nenhum dos blocos/);
  assert.deepEqual(check('A integração bancária foi homologada em 11/09/2026', `${wms} A integração bancária foi homologada em 11/09/2026.`, team), []);
  assert.deepEqual(check('A integração com o WMS falhou em 6 dos 22 cenários', wms, team), []);
});

test('R14: gráfico sem rótulo e sem eixo bloqueia', () => {
  const scene = (axis, labelPoints) => [{ slideId: 's2', type: 'chart', bg: 'FFFFFF', elements: [{ kind: 'chart', x: 1, y: 2, w: 5, h: 3, alt: 'x', colors: ['00625A'], data: { categories: ['a'], series: [{ name: 's', values: [1] }] }, axis, labelPoints }] }];
  const r14 = (...a) => checkDeck(deckOf(slide({})), sources, scene(...a), { mode: 'read' }).filter((f) => f.rule === 'R14');
  assert.equal(r14({ visible: false }, []).length, 1);
  assert.equal(r14({ visible: true }, []).length, 0);
  assert.equal(r14({ visible: false }, [{ s: 0, i: 0 }]).length, 0);
});

test('título-modelo em slide de conteúdo avisa sempre, com ou sem frase melhor para sugerir', () => {
  has(run({ title: 'O documento traz dois pontos sobre o prazo' }), 'R3', 'warn', /só anuncia.*O valor total foi de/);
  const plain = [{ ...sources[0], blocks: [{ id: 'A1.b2', type: 'para', loc: 'p. 1', text: 'A equipe se reuniu.' }] }];
  const found = checkDeck(deckOf(slide({ title: 'O documento trata de reuniões', blocks: [{ label: 'Reunião', text: 'A equipe se reuniu.' }] })), plain, null, { mode: 'read' });
  has(found, 'R3', 'warn', /só anuncia o assunto. Escreva o que se conclui/);
});

test('título que só faz a pergunta da seção avisa', () => {
  has(run({ title: 'O documento trata de o que propomos' }), 'R3', 'warn', /só (anuncia|faz)/);
  has(run({ title: 'Por que o frete subiu' }), 'R3', 'warn', /só faz a pergunta/);
});

test('título que anuncia uma lista do arquivo precisa dos itens dela', () => {
  const items = ['Envio da previsão de demanda aos fornecedores.', 'Confirmação da data de entrega.', 'Reunião quinzenal com os fornecedores.'];
  const listed = [{ ...sources[0], blocks: [{ id: 'A1.b2', type: 'para', loc: 'p. 1', text: 'Foram 1.240 pedidos no ano. A melhora veio de três mudanças feitas em março:' }, { id: 'A1.b3', type: 'list', loc: 'p. 1', items: items.map((text) => ({ text })) }] }];
  const check = (bullets) => checkDeck(deckOf(slide({ title: 'A melhora veio de três mudanças feitas em março', refs: ['A1.b2', 'A1.b3'], blocks: undefined, bullets })), listed, null, { mode: 'live' }).filter((f) => f.slideId === 's2' && /anuncia 3 itens/.test(f.msg));
  assert.equal(check(items).length, 0);
  assert.equal(check(['Foram 1.240 pedidos no ano.', ...items.slice(0, 2)]).length, 1);
});

test('palavra comum no começo de um parágrafo das notas não é nome desconhecido', () => {
  none(run({ notes: 'O prazo caiu.\nAlta de 48 dias.\nFonte: relatorio 2.docx, p. 1' }).filter((f) => /nome/.test(f.msg)), 'R20');
});

// ---------------------------------------------------------------- achados com um modelo de verdade (tests/fixtures/ia-real)

const facts = [{ id: 'A1', name: 'x.docx', lang: 'pt-BR', warnings: [], blocks: [
  { id: 'A1.b1', type: 'para', loc: 'p. 1', text: 'Os juros somam R$ 310 mil por mês. O galpão custa R$ 42 mil. A multa foi de US$ 42 mil. O frete custa R$ 7 milhões. Foram treinados 118 dos 260 usuários.' },
  { id: 'A1.b2', type: 'para', loc: 'p. 1', text: 'Marina Prado conduz os retestes do Fiscal. Bruno Lima refaz a carga até 27/11/2026.' },
  { id: 'A1.b3', type: 'table', loc: 'p. 2', table: { name: 'Riscos', columns: [{ name: 'Risco', type: 'text' }, { name: 'Responsável', type: 'text' }, { name: 'Prazo', type: 'date' }],
    rows: [['Devolução sem código', 'Marina Prado', '15/01/2027'], ['Cadastro de itens', 'João Teles', '08/01/2027']].map((r) => r.map((text) => ({ text, value: text }))) } },
  { id: 'A1.b4', type: 'table', loc: 'p. 3', table: { name: 'Defeitos', columns: [{ name: 'Mês', type: 'date' }, { name: 'Defeitos abertos', type: 'number' }],
    rows: [['jan/2026', 12], ['fev/2026', 31], ['mar/2026', 44]].map(([m, v]) => [{ text: m, value: m }, { text: String(v), value: v }]) } },
  { id: 'A1.b5', type: 'para', loc: 'p. 4', text: 'Há 37 defeitos abertos.' },
] }];
const onFacts = (over, opts = { mode: 'read' }) => checkDeck({ lang: 'pt-BR', title: 'T', gaps: [], moved: [], slides: [{ id: 's1', type: 'blocks', title: 'O custo subiu', refs: ['A1.b1'], notes: 'Fonte: x.docx', ...over }] }, facts, null, opts);
const texts = (found, rule, level) => found.filter((f) => f.rule === rule && f.level === level).map((f) => f.msg);

test('R20: conta em mil fecha com o resultado em mil, na mesma moeda; fora disso, uma mensagem só', () => {
  const run = (text, expr) => texts(onFacts({ bullets: [`O custo é de ${text}.`], calc: [{ text, expr }] }), 'R20', 'block');
  assert.deepEqual(run('R$ 352 mil', '310+42'), []);
  assert.deepEqual(run('R$ 352 mil', '310000+42000'), []);
  for (const [text, expr] of [['R$ 353 mil', '310+42'], ['R$ 317 mil', '310+7'], ['R$ 352 milhões', '310+42'], ['R$ 428 mil', '310+118'], ['US$ 352 mil', '310+42'], ['R$ 13.020 mil', '310*42']]) {
    assert.equal(run(text, expr).length, 1, `${text} = ${expr}: ${run(text, expr).join(' | ')}`);
  }
  assert.match(run('R$ 317 mil', '310+7')[0], /falta a escala/);
  assert.match(run('R$ 353 mil', '310+42')[0], /Corrija a conta/);
});

test('R20: começo do rótulo de indicador não é nome; nome desconhecido no meio continua avisando', () => {
  const names = (label) => texts(onFacts({ kpis: [{ value: 'R$ 42 mil', label }] }), 'R20', 'warn').filter((m) => /nome/.test(m));
  assert.deepEqual(names('Aluguel do galpão'), []);
  assert.match(names('Aluguel pago à Zenite')[0], /Zenite/);
});

test('R20: "menos da metade" e "mais da metade" seguem a conta registrada', () => {
  const calc = [{ text: '45%', expr: '118/260*100', note: 'usuários treinados sobre os previstos' }];
  const run = (title, c = calc) => texts(onFacts({ title, bullets: ['Foram 45% dos usuários.'], calc: c }), 'R20', 'warn').filter((m) => /proporção/.test(m));
  assert.deepEqual(run('Menos da metade dos usuários recebeu treinamento'), []);
  assert.equal(run('Mais da metade dos usuários recebeu treinamento').length, 1);
  assert.equal(run('Metade dos usuários recebeu treinamento').length, 1);
  assert.equal(run('Menos da metade dos fornecedores atrasou').length, 1);
  assert.equal(run('Menos da metade dos usuários recebeu treinamento', []).length, 1);
});

test('R20: pessoa, tarefa e prazo precisam estar juntos em um trecho', () => {
  const run = (text) => texts(onFacts({ bullets: [text] }), 'R20', 'warn').filter((m) => /junta/.test(m));
  assert.match(run('Marina Prado conduz os retestes do Fiscal até 15/01')[0], /ligada a outra tarefa/);
  assert.match(run('João Teles completa o cadastro dos itens até 27/11/2026')[0], /Nenhum trecho/);
  for (const ok of ['João Teles completa o cadastro dos itens até 08/01', 'Marina Prado corrige a devolução até 15/01/2027', 'Bruno Lima refaz a carga até 27/11', 'Marina Prado conduz os retestes do Fiscal']) assert.deepEqual(run(ok), [], ok);
});

test('R9: a tela, e a fala ao vivo, não citam "o material"', () => {
  const gap = 'O material não traz a data da parada.';
  assert.equal(texts(onFacts({ bullets: [gap] }), 'R9', 'warn').length, 1);
  assert.deepEqual(texts(onFacts({ bullets: ['Data da parada a definir.'], notes: `${gap}\nFonte: x.docx` }), 'R9', 'warn'), []);
  assert.equal(texts(onFacts({ bullets: ['Data da parada a definir.'], notes: `${gap}\nFonte: x.docx` }, { mode: 'live' }), 'R9', 'warn').length, 1);
  assert.deepEqual(texts(onFacts({ bullets: ['O material chegou à fábrica com atraso.'] }), 'R9', 'warn'), []);
});

test('R20 e R6: mesmo nome com dois números, e fecho que repete a tabela', () => {
  const deck = (...slides) => checkDeck({ lang: 'pt-BR', title: 'T', gaps: ['Sem riscos.'], moved: [], slides: slides.map((s, i) => ({ id: `s${i + 1}`, refs: ['A1.b4'], notes: 'Fonte: x.docx', ...s })) }, facts, null, { mode: 'read' });
  const chart = { type: 'chart', title: 'Os defeitos subiram no trimestre', chart: { kind: 'line', tableRef: 'A1.b4', category: 'Mês', series: ['Defeitos abertos'] } };
  const same = (n) => texts(deck(chart, { type: 'blocks', title: 'A equipe corrige menos do que recebe', bullets: [`Há ${n} defeitos abertos.`] }), 'R20', 'warn').filter((m) => /medidas diferentes/.test(m));
  assert.equal(same(37).length, 1);
  assert.deepEqual(same(44), []);
  const table = { type: 'table', title: 'Os riscos vencem em janeiro', table: { tableRef: 'A1.b3', columns: ['Risco', 'Responsável', 'Prazo'] } };
  const close = (...bullets) => texts(deck(table, { type: 'closing', title: 'Os prazos sustentam a data', bullets }), 'R6', 'warn').filter((m) => /repete a tabela/.test(m));
  assert.equal(close('João Teles completa o cadastro até 08/01', 'Marina Prado corrige a devolução até 15/01').length, 1);
  assert.deepEqual(close('João Teles completa o cadastro até 08/01', 'A data depende do Fiscal'), []);
  assert.equal(deck(chart).find((f) => /Sem riscos/.test(f.msg)).kind, 'gap');
});

test('"N dos M" trocado: barra com o mesmo assunto, avisa quando pode ter sido contado, passa quando está no arquivo', () => {
  const files = [{ id: 'A1', name: 'consumo.docx', lang: 'pt-BR', warnings: [], blocks: [
    { id: 'A1.b1', type: 'heading', level: 1, loc: 'p. 1', text: 'Consumo de energia' },
    { id: 'A1.b2', type: 'para', loc: 'p. 1', text: 'O contrato tem limite de 1.300 MWh. O consumo ficou abaixo desse limite em dois dos doze meses.' },
    table('A1.b3', 'Consumo', 'linhas 1-13', ['Mês', 'Consumo (MWh)'], Array.from({ length: 12 }, (_, i) => [`${String(i + 1).padStart(2, '0')}/2026`, String(1200 + i * 20)])),
  ] }];
  const said = (text) => checkDeck(deckOf(slide({ title: 'O consumo passou do limite', refs: ['A1.b2', 'A1.b3'], notes: 'Fonte: consumo.docx, p. 1', blocks: [{ label: 'Consumo', text }] })), files, null, { mode: 'read', date: 'dezembro de 2026' })
    .filter((f) => f.slideId === 's2' && f.rule === 'R20').map((f) => f.level);
  assert.deepEqual(said('O consumo ficou abaixo do limite em dois dos doze meses.'), []);
  for (const n of ['nove', 'quatro', '4', '9', 'dez']) assert.deepEqual(said(`O consumo ficou abaixo do limite em ${n} ${/\d/.test(n) ? 'dos 12' : 'dos doze'} meses.`), ['block'], n);
  assert.deepEqual(said('O consumo ficou acima do limite em dez dos doze meses.'), ['warn']);
  assert.deepEqual(said('O consumo ficou abaixo do limite em quatro meses.'), ['warn']);
});
