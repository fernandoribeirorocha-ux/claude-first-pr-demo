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
import { normalizeDeck, heuristicDeck, reviseSlide } from '../app/js/plan.js';
import { THEMES } from '../app/js/config.js';
import { extractFiles } from '../app/js/extract.js';
import { buildPptx, auditPptx, MOTIONS } from '../app/js/pptx.js';

vm.runInThisContext(await readFile(new URL('../app/vendor/jszip.min.js', import.meta.url), 'utf8'));

const WORDS = [['Pedido', 'Comprador registra a requisição.'], ['Aprovação', 'Gestor libera a compra.'], ['Transporte', 'Frete sai no mesmo dia.'], ['Pagamento', 'Financeiro paga na data.'], ['Treinamento', 'Equipe usa o sistema.'], ['Risco', 'Cadastro incompleto trava a nota.']];
const make = (form, n, type = 'blocks') => ({ id: `${form}${n}`, type, title: `A compra passa por áreas distintas (${form} ${n})`, refs: [], notes: '', ...(form ? { visual: { form } } : {}), [type === 'process' ? 'steps' : 'blocks']: WORDS.slice(0, n).map(([label, text]) => ({ label, text })) });
// Raias, "é ou não é" e medidas têm dados e ordem próprios: ver raias-contraste.test.js e medidas.test.js.
const forms = Object.entries(FORMS).filter(([id]) => !['lista', 'raias', 'contraste', 'medidas'].includes(id));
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
      assert.ok(b.els.some((e) => e.icon || (scene.form === 'decisao' && e.paras?.[0].runs[0].text === '?')), `${scene.slideId} ${i}: sem desenho`);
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
  for (const style of ['quadro', 'lousa', 'cinema', 'sobrio']) {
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

test('palavra parecida não chama desenho alheio', () => {
  for (const text of ['Restauração', 'Premissas', 'Pais', 'Reservatório das pulsões', 'Normalidade', 'Compartilhamento', 'Comparecimento', 'Time to market', 'Real time', 'Contratransferência', 'Customizados', 'In order to', 'Sem novo sistema de folha', 'Não há risco']) {
    const id = iconFor(text);
    assert.ok(!['utensils', 'trophy', 'globe', 'piggy-bank', 'gavel', 'scale', 'users', 'handshake', 'coins', 'shopping-cart', 'sparkles', 'settings', 'triangle-alert'].includes(id), `${text}: ${ICON_NAMES[id]}`);
  }
  for (const text of ['Data quality', 'Data loss', 'Data migration']) assert.notEqual(iconFor(text), 'calendar', text);
  assert.notEqual(iconFor('Conversão de dados'), 'message-circle');
  assert.notEqual(iconFor('Material clínico'), 'package');
  assert.notEqual(iconFor('Obra de Freud'), 'hammer');
});

test('o rascunho sem IA não tira a primeira etapa do ciclo, e lista partida não vira ciclo', () => {
  const lines = ['Trauma: excesso que não foi elaborado.', 'Recalque: a lembrança sai da consciência.', 'Retorno: o sintoma repete a cena.', 'Elaboração: a fala dá novo destino ao afeto.'];
  const src = [{ id: 'A1', name: 'a.txt', kind: 'txt', lang: 'pt-BR', warnings: [], blocks: [{ id: 'A1.b1', type: 'heading', level: 1, text: 'Clínica', loc: 'l. 1' }, { id: 'A1.b2', type: 'heading', level: 2, text: 'O ciclo da compulsão à repetição', loc: 'l. 2' }, ...lines.map((text, i) => ({ id: `A1.b${i + 3}`, type: 'para', text, loc: `l. ${i + 3}` }))] }];
  const made = heuristicDeck(src, { mode: 'read' });
  const scenes = layoutDeck(made, src, { theme: 'petroleo', mode: 'read', figures: 'auto' });
  const scene = scenes.find((s) => s.form === 'ciclo');
  assert.ok(scene, scenes.map((s) => `${s.type} ${s.form}`).join());
  assert.equal(beatsOf(scene).filter((b) => b.kind === 'item').length, 4);
  const half = { ...make('', 3), title: 'O ciclo da compra (1 de 2)' };
  assert.notEqual(layoutDeck({ ...deck, slides: [half] }, [], { theme: 'petroleo', mode: 'read', figures: 'auto' })[0].form, 'ciclo');
});

test('pedir ajuste à IA não apaga a figura escolhida', async () => {
  const chosen = { ...make('ciclo', 3), visual: { form: 'ciclo', icons: { 1: 'trophy' } } };
  const small = { ...deck, slides: [deck.slides[0], chosen] };
  const blocks = (n) => WORDS.slice(0, n).map(([label, text]) => ({ label, text }));
  const ask = async (answer) => (await reviseSlide({ json: async () => ({ slides: [{ id: chosen.id, ...answer }] }) }, small, chosen.id, 'encurte', [], { mode: 'read' })).visual;
  assert.deepEqual(await ask({ blocks: blocks(3) }), chosen.visual);
  assert.deepEqual(await ask({ blocks: blocks(3), visual: 'mapa' }), { form: 'mapa', icons: { 1: 'trophy' } });
  assert.deepEqual(await ask({ blocks: blocks(4) }), { form: 'ciclo' });
});

test('o lápis some quando o título de duas linhas termina', async (t) => {
  const { prepareFilm } = await import('../app/js/film.js');
  const long = { ...make('', 4), title: 'Entregas no prazo passaram de oitenta para noventa e dois por cento dos pedidos feitos no ano inteiro' };
  const film = await prepareFilm({ ...deck, slides: [deck.slides[0], long] }, [], { theme: 'grafite', mode: 'read', figures: 'auto' }, { style: 'quadro' });
  const seen = { fills: 0 };
  const ctx = new Proxy({ canvas: { width: 1280, height: 720 }, measureText: (t) => ({ width: t.length * 9 }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) }, {
    get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { if (k === 'fillStyle' && v === '#E9D3AC') seen.fills += 1; o[k] = v; return true; },
  });
  globalThis.document = { createElement: () => { const c = { width: 1, height: 1 }; c.getContext = () => ctx; return c; } };
  globalThis.Path2D ||= class {};
  t.after(() => { delete globalThis.document; delete globalThis.Path2D; });
  const [title, item] = film.shots[1].beats;
  const count = (at) => { seen.fills = 0; film.draw(ctx, at, false); return seen.fills; };
  assert.ok(count(title.at + 0.5) > 0, 'escrevendo, o lápis aparece');
  for (let at = title.at + 1.05; at < item.at; at += 0.07) assert.equal(count(at), 0, `lápis parado aos ${at.toFixed(2)} s`);
});

test('a pirâmide respeita a ordem do texto, e sem ordem clara não aparece', () => {
  const formOf = (title, labels, type = 'blocks') => {
    const scene = layoutDeck({ ...deck, slides: [{ id: 'p', type, title, refs: [], notes: '', blocks: labels.map((label) => ({ label, text: 'Texto curto.' })) }] }, [], { theme: 'petroleo', mode: 'read', figures: 'auto' })[0];
    const y = (label) => scene.elements.find((e) => e.kind === 'text' && e.paras[0].runs[0].text === label).y;
    return [scene.form, Math.sign(y(labels.at(-1)) - y(labels[0]))];
  };
  assert.deepEqual(formOf('Pirâmide de Maslow', ['Fisiológicas', 'Segurança', 'Sociais', 'Estima', 'Autorrealização']), ['base', -1]);
  assert.deepEqual(formOf('Pirâmide de Maslow', ['Autorrealização', 'Estima', 'Sociais', 'Segurança', 'Fisiológicas']), ['piramide', 1]);
  assert.deepEqual(formOf('Hierarquia do plano', ['Estratégico', 'Tático', 'Operacional']), ['piramide', 1]);
  assert.deepEqual(formOf('Hierarquia do suporte', ['Nível 1', 'Nível 2', 'Nível 3']), ['base', -1]);
  for (const [title, labels] of [['Instâncias psíquicas em Freud', ['Id', 'Ego', 'Superego']], ['Níveis de estoque', ['Mínimo', 'Máximo', 'Segurança']], ['Hierarquia de valores', ['Cor', 'Forma', 'Som']]]) assert.ok(!['piramide', 'base'].includes(formOf(title, labels)[0]), title);
  assert.equal(formOf('Fases do processo', ['Análise', 'Desenho', 'Teste'])[0], 'trilha');
  assert.equal(formOf('As quatro etapas da compra', ['Pedido', 'Aprovação', 'Recebimento', 'Pagamento'])[0], 'trilha');
  assert.deepEqual(formOf('Hierarquia de prioridades', ['Prioridade 1', 'Prioridade 2', 'Prioridade 3']), ['piramide', 1]);
  for (const [title, labels] of [['Etapas concluídas e pendentes', ['Concluídas', 'Pendentes', 'Canceladas']], ['Problemas em todas as etapas', ['Prazo', 'Custo', 'Pessoas']], ['Fluxo de informações', ['Vendas', 'Compras', 'Estoque']]]) assert.notEqual(formOf(title, labels)[0], 'trilha', title);
  assert.notEqual(formOf('Fluxo de caixa', ['Entradas', 'Saídas', 'Saldo'])[0], 'trilha');
});

test('expressões do ERP chamam o desenho certo', () => {
  for (const [text, id] of [['Banco de dados', 'database'], ['Banco de horas', 'clock'], ['Grupo de artigos', 'boxes'], ['Agente de carga', 'truck'], ['Caixa de entrada', 'mail'], ['Lead time', 'clock'], ['Artigo científico', 'book-open']]) assert.equal(iconFor(text), id, text);
  assert.notEqual(iconFor('Lead generation'), 'clock');
});

test('datas, causas, iceberg, conjuntos, SWOT e organograma chamam o diagrama certo', () => {
  const formOf = (title, labels) => layoutDeck({ ...deck, slides: [{ id: 'p', type: 'blocks', title, refs: [], notes: '', blocks: labels.map((label) => ({ label, text: 'Texto curto.' })) }] }, [], { theme: 'petroleo', mode: 'read', figures: 'auto' })[0].form;
  assert.equal(formOf('A obra de Freud', ['1900', '1905', '1923']), 'tempo');
  assert.equal(formOf('Marcos', ['Jan/2027', 'Março de 2027', 'Dezembro de 2027']), 'tempo');
  assert.equal(formOf('Primeira tópica', ['Consciente', 'Pré-consciente', 'Inconsciente']), 'iceberg');
  assert.equal(formOf('O sonho', ['Conteúdo manifesto', 'Conteúdo latente']) === 'iceberg', false);
  assert.equal(formOf('Causas do atraso', ['Cadastro', 'Frete', 'Aprovação']), 'espinha');
  assert.equal(formOf('Freud e Klein', ['Freud', 'Klein', 'Em comum']), 'venn');
  assert.equal(formOf('Análise do projeto', ['Forças', 'Fraquezas', 'Oportunidades', 'Ameaças']), 'matriz');
  assert.equal(formOf('Organograma', ['Gerente do projeto', 'Compras', 'Vendas']), 'arvore');
  // Mesmas palavras, outro assunto.
  assert.equal(formOf('Datas da virada', ['05/01/2027', '12/01/2027', '20/01/2027']), 'tempo');
  assert.equal(formOf('Datas da virada', ['28 de fevereiro', '10 de março', '1º de abril']), 'tempo');
  assert.equal(formOf('Datas da virada', ['05/01', '12/01', '03/02']), 'tempo');
  for (const labels of [['4.1', '4.2', '4.3'], ['1/3', '2/3', '3/3'], ['1/4', '1/3', '1/2'], ['10.5', '10.6', '10.7']]) assert.notEqual(formOf('Itens', labels), 'tempo', labels.join());
  assert.equal(formOf('Causas da devolução', ['Quantidade', 'Qualidade', 'Preço']), 'espinha');
  for (const title of ['Motivos de devolução ao fornecedor', 'Devolução de compras', 'Evolução do paciente']) assert.notEqual(formOf(title, ['Quantidade', 'Qualidade', 'Preço']), 'degraus', title);
  for (const [title, labels, not] of [
    ['Quem decide o quê', ['Marketing', 'Outros', 'Setor'], 'tempo'], ['Entregas', ['2026', '2025', '2024'], 'tempo'], ['Meses com mais pedidos', ['Dezembro', 'Março', 'Julho'], 'tempo'],
    ['Organograma da área', ['Compras', 'Logística', 'Almoxarifado'], 'arvore'], ['Organograma da diretoria', ['Diretoria', 'Gerência', 'Coordenação', 'Analistas'], 'arvore'],
    ['Causas e soluções', ['Causa', 'Solução', 'Responsável'], 'espinha'], ['O que mudou por causa da reforma', ['Impostos', 'Sistema', 'Equipe'], 'espinha'], ['Como tratar as causas', ['Cadastro', 'Contrato', 'Portal'], 'espinha'],
    ['Iceberg da cultura', ['Valores', 'Crenças', 'Comportamento visível'], 'iceberg'], ['Atendimento', ['Diferenças', 'Sintomas em comum', 'Tratamento'], 'venn'],
  ]) assert.notEqual(formOf(title, labels), not, title);
  assert.equal(formOf('Quatro causas explicam o atraso', ['Cadastro', 'Frete', 'Aprovação']), 'espinha');
  assert.notEqual(formOf('Custos por área', ['Marketing', 'Setor fiscal', 'Diário oficial']), 'tempo');
  assert.notEqual(formOf('Causas e consequências', ['Cadastro', 'Frete', 'Aprovação']), 'espinha');
  assert.notEqual(formOf('Pontos fortes', ['Forças', 'Equipe', 'Prazo', 'Custo']), 'matriz');
});

test('cem pontos só para parte de um todo, com a conta certa', () => {
  const sceneOf = (value, label, mode = 'read', title = 'O prazo segurou') => layoutDeck({ ...deck, slides: [{ id: 'k', type: 'kpi', title, refs: [], notes: '', kpis: [{ value, label, context: 'Eram 1.240 pedidos.' }], takeaway: 'O restante parou no cadastro.' }] }, [], { theme: 'petroleo', mode, figures: 'auto' })[0];
  for (const mode of ['read', 'live', 'filme']) {
    const scene = sceneOf('71,4%', 'dos pedidos chegaram na data', mode);
    assert.equal(scene.form, 'pontos', mode);
    const lit = scene.elements.find((e) => e.lit);
    assert.equal(lit.d.split('M').length - 1, 71);
    const dots = beatsOf(scene).map((b) => b.els.filter((e) => e.dots).map((e) => e.lit)).filter((x) => x.length);
    assert.deepEqual(dots, [[false, true]]);
    assert.ok(scene.elements.every((e) => !e.overflow));
  }
  for (const [value, label, title] of [['20%', 'da meta superada', 'A equipe superou a meta'], ['12%', 'do previsto acima do orçamento'], ['25%', 'de acréscimo no contrato'], ['8%', 'de reajuste no aço'], ['35%', 'de ganho de produtividade'], ['15%', 'taxa Selic'], ['10%', 'de multa por atraso'], ['5%', 'de tolerância'], ['18%', 'taxa de ICMS'], ['12%', 'de redução no custo'], ['130%', 'do total'], ['8%', 'Margem líquida'], ['12%', 'do custo', 'O custo caiu']]) assert.notEqual(sceneOf(value, label, 'read', title).form, 'pontos', `${value} ${label}`);
});

test('quase tudo e quase nada não viram tudo nem nada', () => {
  for (const [value, n] of [['99,6%', 99], ['0,4%', 1], ['100%', 100]]) {
    const scene = layoutDeck({ ...deck, slides: [{ id: 'k', type: 'kpi', title: 'As notas', refs: [], notes: '', kpis: [{ value, label: 'das notas aceitas' }] }] }, [], { theme: 'petroleo', mode: 'read', figures: 'auto' })[0];
    assert.equal(scene.elements.find((e) => e.lit).dots, n);
  }
});

test('numa sequência, os desenhos não se misturam com números', () => {
  const scene = layoutDeck({ ...deck, slides: [{ id: 'p', type: 'process', title: 'Etapas', refs: [], notes: '', steps: [...WORDS.slice(0, 3), ['Xyz', 'Abc.']].map(([label, text]) => ({ label, text })) }] }, [], { theme: 'petroleo', mode: 'read', figures: 'auto' })[0];
  assert.equal(scene.elements.filter((e) => e.icon).length, 4);
});

test('título numerado sobre lista de datas abre seção e vira linha do tempo', async () => {
  const text = 'Aula\n\n1. Primeira tópica\nConsciente: percepção do momento.\nPré-consciente: memórias que voltam.\nInconsciente: desejos recalcados.\n\n2. Obras de Freud\n1900: A interpretação dos sonhos.\n1905: Três ensaios.\n1923: O eu e o isso.\n';
  const sources = await extractFiles([new File([text], 'aula.txt')]);
  const made = heuristicDeck(sources, { mode: 'read' });
  const forms = layoutDeck(made, sources, { theme: 'petroleo', mode: 'read', figures: 'auto' }).map((s) => [s.form, made.slides.find((x) => x.id === s.slideId)?.title]);
  assert.ok(forms.some(([form, title]) => form === 'iceberg' && title === 'Primeira tópica'), JSON.stringify(forms));
  assert.ok(forms.some(([form, title]) => form === 'tempo' && title === 'Obras de Freud'), JSON.stringify(forms));
});

test('a espinha de seis causas cabe no filme; a forma que não cabe é avisada', async () => {
  const { prepareFilm } = await import('../app/js/film.js');
  const long = make('espinha', 6);
  long.id = 'longa';
  long.title = 'Seis causas longas';
  long.blocks.forEach((b) => { b.text = 'Esta frase é longa demais para caber ao lado do osso. '.repeat(3).trim(); });
  const film = await prepareFilm({ ...deck, slides: [deck.slides[0], make('espinha', 6), long] }, [], { theme: 'petroleo', mode: 'read', figures: 'auto' }, { style: 'quadro' });
  assert.equal(film.shots[1].scene.form, 'espinha');
  assert.deepEqual(film.missed, ['Seis causas longas']);
});
