// O que vale para todo slide montado pelas regras, em qualquer arquivo e nos dois modos: título, corpo e origem dizem a mesma coisa.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { heuristicDeck } from '../app/js/plan.js';
import { layoutDeck } from '../app/js/layout.js';
import { checkDeck, isTemplateTitle, bodyWords, LEANS_ON_CONTEXT } from '../app/js/check.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PAGE = '<!doctype html><meta charset="utf-8"><script src="/app/vendor/jszip.min.js"></script><script src="/app/vendor/mammoth.browser.min.js"></script>';
const TYPES = { '.js': 'text/javascript' };
const EXAMPLE = ['/app/exemplo/relatorio-compras.docx', '/app/exemplo/indicadores-compras.xlsx'];
const SERRA = ['diretor/serra.docx', 'diretor/defeitos.csv'];
const IPE = ['diretor/ipe.docx', 'diretor/fretes.csv'];
const BOAVISTA = ['diretor/boavista.docx', 'diretor/notas.xlsx'];
const ORVALHO = ['diretor/orvalho.docx', 'diretor/saldo.csv'];
const VIDRARIA = ['diretor/vidraria.docx', 'diretor/cenarios.xlsx'];
const IVAI = ['diretor/ivai.docx', 'diretor/paradas.csv'];
const IBIRA = ['diretor/ibira.docx', 'diretor/ibira.xlsx'];
const REUNIAO = ['diretor/reuniao.txt', 'diretor/rotas.csv'];
const TEXTS = [...['status', 'textil', 'serra', 'longo', 'ipe', 'boavista', 'orvalho', 'vidraria', 'araucaria', 'ivai', 'ibira'].map((f) => `diretor/${f}.docx`), 'diretor/ata.md', 'diretor/fechamento.txt', 'diretor/visita.txt', 'diretor/kickoff.txt', 'diretor/piraju.txt', 'diretor/t_linhas.txt', ...['cambui', 'cambui2', 'itapira', 'lapa', 'semtit', 'n1', 'n2', 'n3', 'n4', 'v2', 'v3'].map((f) => `diretor/${f}.txt`), 'ata.txt', 'nota.md', 'sem-titulos.docx',
  ...['clinica.md', 'hotel.md', 'mina.md', 'obra.txt', 'pricing.md', 'prosa.txt', 'rh.md', 'school.md'].map((f) => `textos/${f}`), EXAMPLE[0]];
const TABLES = [...['horas.csv', 'plural.csv', 'chamados.csv', 'defeitos.csv', 'fretes.csv', 'custos.xlsx', 'forn.xlsx', 'notas.xlsx', 'saldo.csv', 'faturas.csv', 'cenarios.xlsx', 'paradas.csv', 'rotas.csv', 'ibira.xlsx', 'fechamento.csv', 'filiais.csv', 'filiais2.csv', 'sistemas.csv', 'incidentes.csv'].map((f) => `diretor/${f}`), 'textos/lojas.csv', 'sales-us.csv', 'dificil.xlsx', 'vendas-1252.csv', 'ambiguo.csv', EXAMPLE[1]];
const INPUTS = [
  ...['cambui', 'cambui2', 'itapira', 'lapa', 'semtit', 'n1', 'n2', 'n3', 'n4', 'v2', 'v3', 't_quebrado', 't_quebrado2'].map((f) => [`diretor/${f}.txt`]),
  ['diretor/kickoff.txt'], ['diretor/kickoff2.txt'], ['diretor/piraju.txt', 'diretor/piraju.csv'], ['diretor/t_linhas.txt'], ['diretor/t_email.txt'], ['diretor/bi.csv'], ['diretor/d_br1.xlsx'],
  ['diretor/fechamento.txt', 'diretor/fechamento.csv'], ['diretor/visita.txt'], ['diretor/filiais.csv'], ['diretor/filiais2.csv'], ['diretor/sistemas.csv', 'diretor/incidentes.csv'],
  IPE, BOAVISTA, ORVALHO, VIDRARIA, IVAI, IBIRA, REUNIAO, ['diretor/reuniao.txt'], ['diretor/araucaria.docx', 'diretor/faturas.csv'], ...TEXTS.filter((f) => /^textos|ipe|boavista|orvalho|vidraria|araucaria/.test(f)).map((f) => [f]), ['textos/lojas.csv'], ['textos/mina.md', 'textos/lojas.csv'],
  EXAMPLE, SERRA, ['diretor/serra.docx'], ['diretor/status.docx'], ['diretor/textil.docx', 'diretor/chamados.csv'], ['diretor/textil.docx'],
  ...['ata.md', 'forn.xlsx', 'custos.xlsx', 'horas.csv', 'plural.csv', 'inj.docx', 'longo.docx', 'ruim.docx', 'truncado.docx'].map((f) => [`diretor/${f}`]),
  ...['ambiguo.csv', 'ata.txt', 'aula.pptx', 'com-senha.pdf', 'dificil.xlsx', 'digitalizado.pdf', 'duas-colunas.pdf', 'nota.md', 'sales-us.csv', 'sem-cabecalho.tsv', 'sem-titulos.docx', 'sem-titulos.pdf', 'vendas-1252.csv'].map((f) => [f]),
];

let server;
let browser;
let page;

before(async () => {
  server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE); return; }
    try {
      const body = await readFile(join(ROOT, normalize(path)));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
});
after(async () => { await browser?.close(); server?.close(); });

const extract = (paths) => page.evaluate(async (all) => {
  const { extractFiles } = await import('/app/js/extract.js');
  return extractFiles(await Promise.all(all.map(async (p) => new File([await (await fetch(p)).arrayBuffer()], p.split('/').pop()))));
}, paths.map((p) => (p.startsWith('/') ? p : `/tests/fixtures/${p}`)));

// As medidas abaixo são próprias do teste: não usam as funções com que as regras montam o slide.
const flat = (text) => (String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) || []).join(' ');
const linesOf = (s) => [...(s.bullets || []), s.nextStep].filter(Boolean);
const COMPLETE = /\b(riscos?|pendencias?|problemas?|recomend\w*|decis\w*|proximos passos|resumo)\b/;

/** Frases e itens de cada arquivo, na ordem, com a seção de onde vêm. Frase: do início do parágrafo até ponto seguido de maiúscula. */
function unitsOf(sources) {
  return sources.flatMap((source) => {
    let heading = '';
    return (source.blocks || []).flatMap((b) => {
      if (b.type === 'heading') { heading = b.text; return []; }
      if (b.table) return [];
      const texts = b.items ? b.items.map((i) => i.text || i) : String(b.text || '').split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u);
      return texts.filter((x) => flat(x)).map((x) => ({ text: flat(x), raw: x, ref: b.id, heading, notes: /, notas$/.test(b.loc || '') }));
    });
  });
}

function problems(deck, sources, mode) {
  const out = [];
  const say = (slide, text) => out.push(`${mode} "${slide.title}": ${text}`);
  const units = unitsOf(sources);
  const names = new Set([deck.title, 'Resumo', 'Summary', 'Resumen', ...sources.flatMap((s) => [s.name.replace(/\.\w+$/, ''), ...s.blocks.flatMap((b) => [b.type === 'heading' || /:$/.test(b.text || '') ? b.text : '', b.table?.name, String(b.loc || '').match(/^aba (.+)![^!]*$/)?.[1]])])].filter(Boolean).flatMap((n) => [flat(n), flat(n.replace(/^([\d.]+|[IVX]+[.)]|\w\))\s+/, ''))]));
  const content = deck.slides.filter((s) => s.type !== 'cover');
  const shown = new Set();
  const spoken = flat(deck.slides.map((s) => s.notes).join(' '));

  for (const slide of content) {
    if (slide.kpis || slide.blocks || slide.steps || slide.columns) say(slide, 'corpo que não é trecho nem tabela');
    if (!slide.refs.length) say(slide, 'sem origem');
    if (isTemplateTitle(slide.title)) say(slide, 'frase-modelo no título');
    if (mode === 'live' && bodyWords(slide) > 60) say(slide, `${bodyWords(slide)} palavras ao vivo`);
    if (slide.chart || slide.table) {
      if (linesOf(slide).length) say(slide, 'texto solto ao lado da tabela');
      continue;
    }
    // Sumário montado: repete títulos que estão adiante, palavra por palavra; do fecho, o título e o primeiro item.
    if (slide.type === 'summary' && slide.title === 'Resumo' && !units.some((u) => /^(\d+ )*resumo$/.test(flat(u.heading)))) {
      for (const line of linesOf(slide)) if (!content.some((s) => s !== slide && (flat(s.title) === flat(line) || (linesOf(s).length && flat(`${s.title} ${linesOf(s)[0]}`) === flat(line))))) say(slide, `sumário inventa "${line}"`);
      continue;
    }
    // (a) corpo: frases e itens inteiros do arquivo, seguidos e na ordem
    const own = units.filter((u) => slide.refs.includes(u.ref));
    const title = flat(slide.title);
    const said = (own.some((u) => u.text === title) && !names.has(title) ? [slide.title] : []).concat(slide.bullets || []);
    const at = said.map((line, i) => own.findIndex((u, k) => u.text === flat(line) && (i === 0 || k > 0)));
    if (at.includes(-1)) say(slide, `não é trecho do arquivo: "${said[at.indexOf(-1)]}"`);
    const place = said.map((line, i) => { const from = i ? units.findIndex((u) => slide.refs.includes(u.ref) && u.text === flat(said[0])) + i : 0; return i === 0 || units[from]?.text === flat(line) || (slide.nextStep && units[from + 1]?.text === flat(line)); });
    if (new Set(said.map(flat)).size === said.length && place.includes(false)) say(slide, `fora de ordem ou com salto: "${said[place.indexOf(false)]}"`);
    if (slide.nextStep && !own.some((u) => u.text === flat(slide.nextStep))) say(slide, 'painel com frase cortada');
    for (const line of [...said, slide.nextStep].filter(Boolean)) shown.add(flat(line));
    // (b) título: frase inteira do trecho ou título do autor, e nunca repetido no corpo
    const bare = flat(slide.title.replace(/(\s*\([^()]*\))+$/, ''));
    if (said[0] !== slide.title && !names.has(title) && !names.has(bare)) say(slide, 'título não está no arquivo');
    if (linesOf(slide).some((l) => flat(l) === title)) say(slide, 'o corpo repete o título');
    // (c) pronome no começo: a frase anterior está no mesmo slide
    const first = units.findIndex((u) => slide.refs.includes(u.ref) && u.text === flat(said[0]));
    if (first > 0 && LEANS_ON_CONTEXT.test(flat(said[0])) && !own[0].raw.startsWith('-') && units[first - 1].heading === units[first].heading && units[first - 1].ref === units[first].ref && !sources.some((s) => s.blocks.some((b) => b.id === units[first].ref && b.items))) say(slide, `"${said[0]}" separada da frase anterior`);
  }

  // (d) nada some: o que não está na tela está nas notas; o que decide fica inteiro na tela
  for (const u of units) {
    if (shown.has(u.text) || content.some((s) => flat(s.title) === u.text)) continue;
    if (!spoken.includes(u.text) && !/^(fonte|source)\b/.test(u.text)) out.push(`${mode} "${u.heading}": sumiu "${u.raw}"`);
    else if (COMPLETE.test(flat(u.heading)) && flat(u.heading) !== flat(deck.title) && !u.notes && !/^fonte\b/.test(u.text)) out.push(`${mode} "${u.heading}": só nas notas "${u.raw}"`);
    else if (!u.notes && !/^(fonte|source)\b/.test(u.text) && !deck.moved.some((m) => /notas/.test(m))) out.push(`${mode} "${u.heading}": foi para as notas sem aviso`);
  }
  // (e) nenhum bloqueio
  for (const f of checkDeck(deck, sources, layoutDeck(deck, sources, { mode }), { mode })) if (f.level === 'block') out.push(`${mode} ${f.rule}: ${f.msg}`);
  return out;
}

test('regras: título, corpo e origem concordam em todos os arquivos e nos dois modos', async (t) => {
  for (const paths of INPUTS) {
    const sources = await extract(paths);
    await t.test(paths.map((p) => p.split('/').pop()).join(' + '), () => {
      for (const mode of ['read', 'live']) assert.deepEqual(problems(heuristicDeck(sources, { mode }), sources, mode), []);
    });
  }
});

test('todo texto com toda planilha, nos dois modos: nenhum bloqueio de exportação', async () => {
  const read = new Map();
  for (const f of [...TEXTS, ...TABLES]) read.set(f, (await extract([f]))[0]);
  const again = (source, id) => JSON.parse(JSON.stringify(source).replaceAll(`"${source.id}.`, `"${id}.`).replaceAll(`"id":"${source.id}"`, `"id":"${id}"`));
  const out = [];
  let count = 0;
  for (const a of TEXTS) {
    for (const b of TABLES) {
      const sources = [again(read.get(a), 'A1'), again(read.get(b), 'A2')];
      for (const mode of ['read', 'live']) {
        const deck = heuristicDeck(sources, { mode });
        count += 1;
        for (const f of checkDeck(deck, sources, layoutDeck(deck, sources, { mode }), { mode })) if (f.level === 'block') out.push(`${a} + ${b}, ${mode}: ${f.rule} ${f.msg}`);
      }
    }
  }
  assert.equal(count, TEXTS.length * TABLES.length * 2);
  assert.deepEqual(out, []);
});

test('os quatro achados do diretor: recomendação junta, decisão no fecho, série certa, tabela inteira', async () => {
  const orvalho = await extract(ORVALHO);
  const vidraria = await extract(VIDRARIA);
  for (const mode of ['read', 'live']) {
    const a = heuristicDeck(orvalho, { mode }).slides;
    assert.deepEqual(a.find((s) => s.title === 'Nossa recomendação').bullets.map((b) => b.split(' ')[0]), ['Começar', 'Ela', 'A']);
    assert.ok(!a.some((s) => s.kpis));
    assert.deepEqual(a.find((s) => s.chart).chart.series, ['Saldo de estoque (R$ mil)']);
    assert.equal(a.find((s) => s.table).table.columns.length, 4);
    const b = heuristicDeck(vidraria, { mode }).slides;
    assert.equal(b.at(-1).title, 'O que precisa ser decidido hoje');
    assert.deepEqual(b.at(-1).bullets.map((x) => x.split(' ')[0]), ['Manter', 'Autorizar', 'Congelar']);
    assert.ok(b.some((s) => (s.bullets || []).some((x) => /^Recomendamos manter a data/.test(x))));
  }
});

test('gráfico de linha: eixo a partir do zero e mês em uma linha só', async () => {
  const sources = await extract(['diretor/saldo.csv']);
  for (const mode of ['read', 'live']) {
    const deck = heuristicDeck(sources, { mode });
    const el = layoutDeck(deck, sources, { mode }).flatMap((s) => s.elements).find((e) => e.kind === 'chart' || e.type === 'chart' || e.axis);
    assert.equal(el.axis.min, 0);
    assert.deepEqual([el.data.categories[0], el.data.categories.at(-1)], ['jan/26', 'nov/26']);
  }
});

test('"A seguir" anuncia o assunto pelo nome do arquivo, nunca um número calculado', async () => {
  for (const files of [['diretor/custos.xlsx'], ['diretor/textil.docx', 'diretor/custos.xlsx'], EXAMPLE]) {
    const deck = heuristicDeck(await extract(files), { mode: 'live' });
    const cues = deck.slides.flatMap((s) => (s.notes || '').match(/^A seguir: .*$/m) || []);
    for (const cue of cues) assert.ok(!deck.slides.some((s) => (s.calc || []).some((c) => cue.includes(c.text))), cue);
  }
});

test('.txt com títulos numerados colados ao parágrafo é lido em seções', async () => {
  const [source] = await extract(['textos/obra.txt']);
  const headings = source.blocks.filter((b) => b.type === 'heading');
  assert.ok(headings.length >= 3, JSON.stringify(headings.map((h) => h.text)));
  assert.equal(headings.filter((h) => h.level === 1).length, 1);
});

const decksOf = async (input) => { const sources = await extract(input); return ['read', 'live'].map((mode) => heuristicDeck(sources, { mode })); };
const saidIn = (deck) => deck.slides.flatMap((s) => [s.title, s.takeaway, ...(s.bullets || []), s.notes]).filter(Boolean).join('\n');

test('alternativas não se somam e ocorrências avulsas não formam série', async () => {
  for (const deck of await decksOf(IVAI)) {
    const said = saidIn(deck);
    assert.doesNotMatch(said, /72%|1,66|passou de 4|75%/);
    assert.match(said, /Falha de disco concentra 55%/);
    assert.ok(!deck.slides.some((s) => s.chart && (s.chart.kind === 'line' || s.chart.category === 'Data')));
    const options = deck.slides.find((s) => s.kicker === 'Opções' && s.table);
    if (deck.mode === 'live') assert.match(options.notes, /Disponibilidade contratada: Renovar como está, 98,5%; .*nuvem do fabricante, 99,7%/);
    else assert.equal(options.table.columns.length, 5);
  }
  const [read] = await decksOf(IVAI);
  assert.match(read.slides.find((s) => s.type === 'summary').bullets.at(-1), /^Decisão pedida: Aprovar a migração/);
});

test('ata em .txt: a primeira linha é a capa e a ficha vai para as notas', async () => {
  for (const deck of await decksOf(REUNIAO)) {
    assert.equal(deck.slides[0].title, 'REUNIÃO DE ACOMPANHAMENTO - ROTAS DE ENTREGA');
    assert.match(deck.slides[0].notes, /^Data: 15\/12\/2026\nParticipantes: /);
    assert.doesNotMatch(saidIn(deck), /\(1 de 1\)|^Reuniao/m);
    const balance = deck.slides.find((s) => /^Resultado vai de -/.test(s.title));
    assert.equal(balance.chart.highlight, 'Ouro Fino');
  }
});

test('seção final só com tabela fica junto das outras do fecho', async () => {
  for (const deck of await decksOf(IBIRA)) {
    const at = (name) => deck.slides.findIndex((s) => [s.title, s.kicker].includes(name));
    assert.equal(at('Próximos passos'), deck.slides.length - 2);
    assert.equal(at('Recomendação'), deck.slides.length - 1);
  }
});

test('frase escrita pelo programa não arredonda mais de 5%', async () => {
  for (const file of ['filiais.csv', 'filiais2.csv', 'sistemas.csv']) {
    const sources = await extract([`diretor/${file}`]);
    for (const mode of ['read', 'live']) {
      const deck = heuristicDeck(sources, { mode });
      assert.ok(!checkDeck(deck, sources, null, { mode }).some((f) => /arredondamento/.test(f.msg)), `${file} ${mode}`);
      assert.doesNotMatch(JSON.stringify(deck.slides.map((s) => [s.title, s.takeaway])), /R\$ 1 milhão/);
    }
  }
});

test('tabela de planilha sem formato: dinheiro e quantidade com separador de milhar', async () => {
  const sources = await extract(['diretor/sistemas.csv']);
  const cells = sources[0].blocks.find((b) => b.table);
  const { resolveTable } = await import('../app/js/data.js');
  const { rows } = resolveTable({ tableRef: cells.id }, sources);
  assert.ok(rows.flat().includes('1.450.000'), JSON.stringify(rows));
  assert.ok(!rows.flat().some((t) => /^\d{5,}$/.test(t)));
});

test('ata sem ponto final: cada linha é um item, a seção é a certa e o fecho são os próximos passos', async () => {
  const sources = await extract(['diretor/kickoff.txt']);
  for (const mode of ['read', 'live']) {
    const deck = heuristicDeck(sources, { mode });
    const all = JSON.stringify(deck.slides);
    assert.doesNotMatch(all, /em Itu A integração|Participantes Joana|Prestes Ivo/);
    const last = deck.slides.at(-1);
    assert.equal(last.type, 'closing');
    assert.match(JSON.stringify(last), /Ivo levanta os endereços até 15\/01\/2027/);
    assert.ok(!deck.gaps.some((g) => /não têm seção/.test(g)));
  }
  const [piraju] = await extract(['diretor/piraju.txt']);
  assert.doesNotMatch(JSON.stringify(piraju.blocks), /Gerente de Projeto|Atenciosamente/);
  assert.match(piraju.warnings.join(' '), /assinatura/);
  const deck = heuristicDeck([piraju], { mode: 'read' });
  assert.match(deck.slides[0].notes, /Rua das Palmeiras, 480[\s\S]*Autor: Célia Moura/);
  assert.doesNotMatch(JSON.stringify(deck.slides.slice(1)), /Palmeiras|Autor/);
});

test('todo primeiro dia do mês é mês', async () => {
  const sources = await extract(['diretor/d_br1.xlsx']);
  const text = JSON.stringify(heuristicDeck(sources, { mode: 'live' }).slides.map((x) => [x.title, x.takeaway]));
  assert.doesNotMatch(text, /01\/\d\d\/2026/);
});

const PLAIN = ['kickoff', 'kickoff2', 'piraju', 't_linhas', 't_email', 't_quebrado', 't_quebrado2', 'cambui', 'cambui2', 'itapira', 'lapa', 'semtit', 'n1', 'n2', 'n3', 'n4', 'v2', 'v3', 'fechamento', 'visita', 'reuniao'].map((f) => `diretor/${f}.txt`).concat('ata.txt', 'textos/obra.txt', 'textos/prosa.txt');
const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
const plain = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

test('txt: toda linha do arquivo está num slide, nas notas ou citada num aviso, e nenhum item para no meio da frase', async () => {
  const lost = [];
  for (const file of PLAIN) {
    const text = await readFile(join(ROOT, 'tests/fixtures', file), 'utf8');
    const sources = await extract([file]);
    const read = sources[0].blocks.flatMap((b) => b.items || [b.text]);
    for (const t of read) assert.doesNotMatch(t, /(^|\s)(a|e|o|de|da|do|em|que|para|com)$/, `${file}: ${t}`);
    for (const mode of ['read', 'live']) {
      const deck = heuristicDeck(sources, { mode });
      const kept = strings([deck, sources[0].warnings]).map(plain).join(' | ');
      for (const line of text.split('\n')) for (const part of line.split(/(?<=[.!?;:]) /)) {
        const want = plain(part.replace(/^\s*(\d+(\.\d+)*[.)]|[-*•])\s+/, ''));
        if (want && !kept.includes(want)) lost.push(`${file} ${mode}: ${part}`);
      }
    }
  }
  assert.deepEqual(lost, []);
});

test('txt: título com iniciais maiúsculas não é assinatura', async () => {
  const outline = async (f) => (await extract([`diretor/${f}.txt`]))[0].blocks.filter((b) => b.type === 'heading').map((b) => b.text);
  assert.deepEqual(await outline('cambui'), ['Status do Projeto Cambuí', 'Situação Atual', 'Decisões Tomadas', 'Pontos de Atenção', 'Próximos Passos']);
  assert.deepEqual(await outline('cambui2'), ['Status do Projeto Cambuí', 'Situação Atual', 'Próximos Passos', 'Equipe Responsável']);
  assert.deepEqual(await outline('itapira'), ['Relatório de recebimento em Itapira', 'Situação', 'Resultados', 'Referências']);
  assert.deepEqual(await outline('lapa'), ['Diagnóstico fiscal da Metalúrgica Lapa', 'Pontos fortes', 'Falhas encontradas', 'Riscos', 'Recomendação']);
});

// O mesmo relatório escrito de muitas formas tem sempre a mesma estrutura.
const OUTLINES = {
  curto: [['Concluído', ['Cadastro de fornecedores', 'Parametrização de compras', 'Teste do recebimento']], ['Em andamento', ['Migração do estoque', 'Treinamento da portaria']], ['Riscos', ['Servidor sem backup', 'Contrato vence em janeiro']], ['Próximos passos', ['Migrar o estoque até 15/01', 'Treinar a portaria até 22/01']]],
  longo: [['Entregas da semana', ['Integração com a balança de Ourinhos concluída e aceita pela operação', 'Relatório de divergências publicado para os compradores']], ['Bloqueios', ['Certificado digital vencido no servidor de homologação da matriz', 'Falta o aceite do Fiscal']], ['Plano de Ação', ['Renovar o certificado até 08/01/2027', 'Joana Prestes valida os saldos até 20/01/2027', 'Reunião com o Fiscal na quarta']]],
};
const PROSE = {
  nenhuma: [],
  60: ['O projeto de recebimento começou em agosto na unidade de', 'Itapira, com apoio da equipe de Logística e da consultoria', 'contratada pela diretoria em julho.'],
  80: ['O projeto de recebimento começou em agosto na unidade de Itapira, com apoio da', 'equipe de Logística e da consultoria contratada pela diretoria em julho.'],
  inteira: ['O projeto de recebimento começou em agosto na unidade de Itapira, com apoio da equipe de Logística e da consultoria contratada pela diretoria em julho.'],
};
const caps = (t) => t.replace(/(^| )(\p{Ll})(?=\p{L}{3})/gu, (_, a, b) => a + b.toUpperCase());
const STYLES = { simples: [(h) => h, (t) => t], maiusculas: [(h) => h.toUpperCase(), (t) => t], iniciais: [caps, (t) => t], numerado: [(h, n) => `${n + 1}. ${h}`, (t) => t], marcador: [(h) => h, (t) => `- ${t}`], ponto: [(h) => h, (t) => `${t}.`] };

test('txt: o mesmo relatório escrito de muitas formas tem a mesma estrutura', async () => {
  const cases = [];
  for (const [o, outline] of Object.entries(OUTLINES)) for (const [w, prose] of Object.entries(PROSE)) for (const [style, [head, item]] of Object.entries(STYLES)) for (const gap of [false, true]) for (const end of ['', '\n\nAtenciosamente,\nCélia Moura\nGerente de Projeto', '\n\nCélia Moura\nGerente de Projeto', '\n\nhttps://exemplo.com.br/projetos/2026/recebimento/itapira/relatorio-final-de-encerramento.pdf']) {
    const text = ['Status do Projeto Itu', ...(prose.length ? [`Contexto${gap ? '\n' : ''}\n${prose.join('\n')}`] : []), ...outline.map(([h, items], n) => `${head(h, n)}${gap ? '\n' : ''}\n${items.map(item).join('\n')}`)].join('\n\n') + end;
    cases.push({ name: `${o} ${w} ${style} ${gap ? 'espaçado' : 'colado'} ${end.trim().split('\n')[0].slice(0, 14)}`, text, want: outline.map(([h, items], n) => [head(h, n), items]), prose: prose.join(' '), style });
  }
  const read = await page.evaluate(async (texts) => {
    const { extractFiles } = await import('/app/js/extract.js');
    const out = [];
    for (const t of texts) out.push((await extractFiles([new File([t], 'x.txt')]))[0].blocks.map((b) => ({ type: b.type, text: b.text, items: b.items })));
    return out;
  }, cases.map((c) => c.text));
  const wrong = [];
  cases.forEach((c, k) => {
    const got = [];
    for (const b of read[k]) if (b.type === 'heading') got.push([b.text, []]); else got.at(-1)?.[1].push(...(b.items || [b.text]));
    for (const [h, items] of c.want) {
      const at = got.find(([g]) => plain(g) === plain(h) || plain(g) === plain(h.replace(/^\d+\. /, '')));
      const have = (at?.[1] || []).filter((t) => !/https/.test(t));
      const same = c.style === 'ponto' ? plain(have.join(' ')) === plain(items.join(' ')) : JSON.stringify(have.map(plain)) === JSON.stringify(items.map(plain));
      if (!same) { wrong.push(`${c.name}: ${h} => ${JSON.stringify(have)}`); break; }
    }
    if (c.prose && !read[k].some((b) => b.text === c.prose)) wrong.push(`${c.name}: parágrafo cortado`);
  });
  assert.equal(wrong.length, 0, `${wrong.length} de ${cases.length}\n${wrong.slice(0, 25).join('\n')}`);
});

test('txt: status de linhas curtas, notas em minúscula e equipe', async () => {
  const read = async (f) => (await extract([`diretor/${f}.txt`]))[0].blocks;
  assert.deepEqual((await read('v2')).filter((b) => b.type === 'heading').map((b) => b.text), ['Status do Projeto Itu', 'Concluído', 'Em andamento', 'Riscos', 'Próximos passos']);
  const n4 = await read('n4');
  assert.ok(n4.some((b) => b.type === 'heading' && b.text === 'Entregas') && n4.some((b) => b.type === 'heading' && b.text === 'Agenda da Próxima Semana'));
  assert.ok((await read('n2')).some((b) => b.items?.includes('pedido urgente só com aprovação da gerência')));
  assert.ok((await read('n3')).some((b) => b.type === 'heading' && b.text === '2.1 Itens'));
  assert.match(JSON.stringify(await read('v3')), /Responsável pela Comunicação.*Marcos Teles/);
  assert.match(JSON.stringify(await read('n1')), /Caio Brandão, Consultor de Compras/);
});
