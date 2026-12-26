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
import { checkDeck, isTemplateTitle, bodyWords } from '../app/js/check.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PAGE = '<!doctype html><meta charset="utf-8"><script src="/app/vendor/jszip.min.js"></script><script src="/app/vendor/mammoth.browser.min.js"></script>';
const TYPES = { '.js': 'text/javascript' };
const EXAMPLE = ['/app/exemplo/relatorio-compras.docx', '/app/exemplo/indicadores-compras.xlsx'];
const SERRA = ['diretor/serra.docx', 'diretor/defeitos.csv'];
const IPE = ['diretor/ipe.docx', 'diretor/fretes.csv'];
const BOAVISTA = ['diretor/boavista.docx', 'diretor/notas.xlsx'];
const TEXTS = [...['status', 'textil', 'serra', 'longo', 'ipe', 'boavista'].map((f) => `diretor/${f}.docx`), 'diretor/ata.md', 'ata.txt', 'nota.md', 'sem-titulos.docx',
  ...['clinica.md', 'hotel.md', 'mina.md', 'obra.txt', 'pricing.md', 'prosa.txt', 'rh.md', 'school.md'].map((f) => `textos/${f}`), EXAMPLE[0]];
const TABLES = [...['horas.csv', 'plural.csv', 'chamados.csv', 'defeitos.csv', 'fretes.csv', 'custos.xlsx', 'forn.xlsx', 'notas.xlsx'].map((f) => `diretor/${f}`), 'textos/lojas.csv', 'sales-us.csv', 'dificil.xlsx', 'vendas-1252.csv', 'ambiguo.csv', EXAMPLE[1]];
const INPUTS = [
  IPE, BOAVISTA, ...TEXTS.filter((f) => /^textos|ipe|boavista/.test(f)).map((f) => [f]), ['textos/lojas.csv'], ['textos/mina.md', 'textos/lojas.csv'],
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
const flat = (text) => (String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) || []);
const bodyOf = (s) => [...(s.bullets || []), ...(s.blocks || []).map((b) => b.text), ...(s.kpis || []).map((k) => `${k.value} ${k.label}`), s.takeaway, s.nextStep].filter(Boolean);
const screenOf = (s) => ` ${flat([s.title, ...bodyOf(s)].join(' ')).join(' ')} `;
const phrases = (block) => (block.items ? block.items.map((i) => i.text || i) : String(block.text || '').split(/(?<=[.!?])\s+(?=\p{Lu})/u)).filter((t) => flat(t).length);
/** Um trecho de cinco palavras seguidas, ou o trecho inteiro se for menor. */
const partly = (text, screen) => {
  const words = flat(text);
  const size = Math.min(5, words.length);
  return words.some((_, i) => i + size <= words.length && screen.includes(` ${words.slice(i, i + size).join(' ')} `));
};
/** Quase todas as palavras do trecho e todos os números dele. */
const fully = (text, screen) => {
  const words = flat(text);
  return words.filter((w) => /\d/.test(w)).every((w) => screen.includes(` ${w} `)) && words.filter((w) => screen.includes(` ${w} `)).length >= words.length * 0.7;
};
const LINK = /^(de|da|do|das|dos|em|no|na|nos|nas|por|para|com|sem|entre|sobre|ate|desde|e|ou|que|a|o|as|os|of|in|on|at|by|for|with|between|from|to|and|or|the|del|en|con|sin|y)$/;
// Fixture de leitura de PDF: a seção não traz nenhuma frase que afirme algo, e o aviso ao usuário é o certo.
const NOTHING_TO_SAY = /título em negrito do tamanho do texto/;
const OWN = /\b(riscos?|pendencias?|problemas?|decisoes)\b/;
const NUMBER = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, two: 2, three: 3, four: 4, five: 5 };

function sectionsOf(sources) {
  return sources.flatMap((source) => {
    const out = [];
    let current = { heading: '', level: 0, texts: [], source };
    for (const block of source.blocks || []) {
      if (block.type === 'heading') { out.push(current); current = { heading: block.text, level: block.level, texts: [], source, first: !out.some((s) => s.heading) }; } else if (block.type === 'para' || block.type === 'list') current.texts.push(block);
    }
    return [...out, current];
  }).filter((s) => s.texts.length);
}

function problems(deck, sources, mode) {
  const out = [];
  const content = deck.slides.filter((s) => s.type !== 'cover');
  const blocks = new Map(sources.flatMap((s) => (s.blocks || []).map((b) => [b.id, b])));
  const section = new Map(sources.flatMap((s) => { let h = ''; return (s.blocks || []).map((b) => { if (b.type === 'heading') h = b.text; return [b.id, h]; }); }));
  const say = (slide, text) => out.push(`${mode} "${slide.title}": ${text}`);
  const everything = content.map(screenOf);

  for (const slide of content) {
    const screen = screenOf(slide);
    const body = bodyOf(slide);
    // (a) quem anuncia N itens mostra N itens
    const announced = flat(slide.title).join(' ').match(/^(?:o documento aponta|o material propoe|os arquivos (?:sustentam|trazem)|o essencial cabe em|the document shows|the files (?:support|propose|show)|the essentials fit in) (\w+)(?: \w+ (?:e|and) (?:um|one) (?:proximo passo|next step))?/);
    const total = announced && NUMBER[announced[1]] && NUMBER[announced[1]] + (/ (e um proximo passo|and one next step)$/.test(announced[0]) ? 1 : 0);
    if (total && !/\(\d+ (de|of) \d+\)|; .*aqui/.test(slide.title)) {
      const shown = (slide.bullets || []).length + (slide.nextStep ? 1 : 0);
      if (shown !== total) say(slide, `anuncia ${total} e mostra ${shown}`);
    }
    for (const ref of slide.refs) {
      const list = blocks.get(ref);
      if (!list?.items || list.items.length < 2 || !Object.keys(NUMBER).some((w) => NUMBER[w] === list.items.length && flat(slide.title).includes(w))) continue;
      const missing = list.items.filter((i) => !fully(i.text || i, screen)).length;
      if (missing && !/\(\d+ (de|of) \d+\)|; .*aqui/.test(slide.title) && !['closing', 'summary'].includes(slide.type)) say(slide, `${missing} itens da lista anunciada fora da tela`);
    }
    // (c) a origem só cita o que está na tela
    for (const ref of slide.refs) {
      if (ref === slide.chart?.tableRef || ref === slide.table?.tableRef || !blocks.get(ref) || blocks.get(ref).table) continue;
      if (!phrases(blocks.get(ref)).some((p) => partly(p, screen) || fully(p, screen))) say(slide, `cita ${ref} (${section.get(ref)}), que não está na tela`);
    }
    if (!slide.refs.length) say(slide, 'sem origem');
    // nome de seção que faz uma pergunta não é título, nem entra numa frase-modelo; rótulo não acaba em palavra de ligação
    const said = flat(slide.title).join(' ');
    if (/(trata de|pontos sobre|covers|points on) (o que|como|por que|quem|onde|what|how|why|who|where)\b/.test(said)) say(slide, 'pergunta dentro de título-modelo');
    if (sectionsOf(sources).some((x) => /^(o que|como|por que|quem|onde|what|how|why|who|where)\b/.test(flat(x.heading).join(' ')) && flat(x.heading).join(' ') === said)) say(slide, 'título é só a pergunta da seção');
    for (const k of slide.kpis || []) if (LINK.test(flat(k.label).pop()) || !flat(k.label).length) say(slide, `rótulo solto: "${k.value} / ${k.label}"`);
    if (/texto do arquivo para este slide/.test(slide.notes || '')) say(slide, 'aviso do sistema nas notas');
    // (d) título-modelo só sem frase com número que caiba no título
    if (isTemplateTitle(slide.title) && !['summary', 'closing'].includes(slide.type)) {
      const facts = slide.refs.flatMap((r) => (blocks.get(r)?.type === 'para' ? phrases(blocks.get(r)) : [])).filter((p) => /\d/.test(p) && p.split(/\s+/).length <= 15 && !/^(Isso|Esse|Essa|Desse|Dessa|Decisão)/.test(p) && !/:$/.test(p));
      if (facts.length) say(slide, `título-modelo, com o fato "${facts[0]}"`);
    }
    // o corpo não é só o título repetido, e nenhuma linha fica pendurada
    if (body.length > 1 && !slide.blocks?.length && flat(body[0]).join(' ') === flat(slide.title).join(' ')) say(slide, 'a primeira linha repete o título');
    if (body.some((b) => /:\s*$/.test(b))) say(slide, 'linha que anuncia e não entrega');
    if (mode === 'live' && bodyWords(slide) > 60) say(slide, `${bodyWords(slide)} palavras ao vivo`);
  }

  // (b) nenhuma seção some da tela; risco, pendência, problema e decisão aparecem por inteiro e sem dividir o slide com outra seção
  for (const s of sectionsOf(sources)) {
    const all = s.texts.flatMap(phrases).filter((p) => !/:$/.test(p) && !/^Fonte: /.test(p)); // "Fonte: ..." sob a tabela é crédito dela
    if (!all.length) continue;
    const opening = (s.first || !s.heading || s.heading === deck.title) && deck.moved.some((m) => /abertura/.test(m));
    if (!opening && !all.some((p) => everything.some((x) => partly(p, x)))) out.push(`${mode} seção "${s.heading}" sumiu da tela`);
    if (!OWN.test(flat(s.heading).join(' ')) || /necessarias|passos/.test(flat(s.heading).join(' '))) continue;
    const lost = all.filter((p) => !everything.some((x) => fully(p, x)));
    if (lost.length) out.push(`${mode} seção "${s.heading}" incompleta: ${lost[0]}`);
    const ids = new Set(s.texts.map((b) => b.id));
    const mixed = content.find((x) => x.type !== 'summary' && x.type !== 'closing' && x.refs.some((r) => ids.has(r)) && x.refs.some((r) => !ids.has(r)));
    if (mixed) out.push(`${mode} seção "${s.heading}" divide slide com outra`);
  }

  // (e) números do mesmo slide concordam, e o verificador do aplicativo confirma (a) e (d)
  for (const f of checkDeck(deck, sources, null, { mode })) {
    if (f.rule === 'R5' || (f.rule === 'R3' && /só (anuncia|faz)/.test(f.msg) && !NOTHING_TO_SAY.test(f.msg)) || f.level === 'block') out.push(`${mode} ${f.rule}: ${f.msg}`);
  }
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

test('exemplo: título que anuncia três mudanças mostra as três, e o achado dos fornecedores vira título', async () => {
  const sources = await extract(EXAMPLE);
  for (const mode of ['live', 'read']) {
    const deck = heuristicDeck(sources, { mode });
    const slide = deck.slides.find((s) => /três mudanças/.test(s.title));
    assert.equal(slide.bullets.length, 3, mode);
    assert.match(slide.bullets.join(' '), /previsão de demanda.*data de entrega.*Reunião quinzenal/s);
    assert.ok(!slide.bullets.some((b) => /1\.240/.test(b)));
    assert.ok(deck.slides.some((s) => s.title === 'Transportes Rota Clara e Químicos Lago Norte são a exceção'));
    assert.ok(deck.slides.some((s) => s.chart && /^Transportes Rota Clara registra o menor percentual/.test(s.title)));
    assert.ok(!deck.slides.some((s) => (s.bullets || []).some((b) => /abaixo são a exceção/.test(b))));
  }
});

test('ao vivo: riscos têm slide próprio, e o grupo grande vira dois slides', async () => {
  const sources = await extract(SERRA);
  const deck = heuristicDeck(sources, { mode: 'live' });
  const titles = deck.slides.map((s) => s.title);
  assert.ok(titles.includes('Há 37 defeitos abertos, dos quais 9 são críticos'), titles.join('\n'));
  assert.ok(titles.includes('O projeto entregou 62% do escopo, contra 71% planejados'));
  const risks = deck.slides.find((s) => s.kicker === 'Riscos');
  assert.equal(risks.bullets.length, 2);
  const text = deck.slides.map(screenOf).join(' ');
  for (const said of ['ficou fora do escopo', 'ficou em 28', 'parada de 3 dias', 'vence em 31 12 2026']) assert.ok(text.includes(said), said);
});

test('ata: decisão tomada não é próximo passo', async () => {
  const deck = heuristicDeck(await extract(['diretor/ata.md']), { mode: 'read' });
  assert.ok(!deck.slides.some((s) => /propõe/.test(s.title)));
  assert.deepEqual(deck.slides.filter((s) => ['Decisões', 'Pendências'].includes(s.kicker)).map((s) => s.title), ['O documento aponta duas decisões', 'O documento aponta duas pendências']);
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

test('proposta com frases no infinitivo é lista de medidas, e o fecho as retoma', async () => {
  const sources = await extract(IPE);
  for (const mode of ['read', 'live']) {
    const deck = heuristicDeck(sources, { mode });
    const slide = deck.slides.find((s) => s.kicker === 'O que propomos');
    assert.equal(slide.title, 'O material propõe três medidas');
    assert.deepEqual(slide.bullets.map((b) => b.split(' ')[0]), ['Fixar', 'Consolidar', 'Renegociar']);
    assert.ok(deck.slides.some((s) => /economizar R\$ 910 mil/.test(s.title)), mode);
    const closing = deck.slides.at(-1);
    assert.equal(closing.title, 'O material propõe três medidas e um próximo passo');
    assert.deepEqual(closing.bullets, slide.bullets);
    if (mode === 'read') assert.match(deck.slides.find((s) => s.type === 'summary').bullets.join(' '), /Medidas propostas: fixar.*910 mil/s);
  }
});

test('rótulo do número não fica com a preposição, e o fato medido vence a amostra', async () => {
  const deck = heuristicDeck(await extract(BOAVISTA), { mode: 'live' });
  const labels = deck.slides.flatMap((s) => (s.kpis || []).map((k) => `${k.value} / ${k.label}`));
  assert.ok(labels.includes('640 / Notas'), labels.join('\n'));
  assert.ok(labels.includes('214 de 640 / Notas'));
  const titles = deck.slides.map((s) => s.title);
  assert.ok(titles.some((x) => /^Em 214 das 640 notas/.test(x)));
  assert.ok(titles.some((x) => /leva em média 47 minutos/.test(x)));
  assert.ok(titles.some((x) => /divergência passaram de 71 .* para 106/.test(x)));
  assert.ok(!titles.some((x) => /recebidas passaram/.test(x)));
});

test('"A seguir" não repete número calculado que só o próximo slide registra', async () => {
  const deck = heuristicDeck(await extract(['diretor/custos.xlsx']), { mode: 'live' });
  const withText = heuristicDeck(await extract(['diretor/textil.docx', 'diretor/custos.xlsx']), { mode: 'live' });
  for (const d of [deck, withText]) {
    const at = d.slides.findIndex((s) => /5,5% acima/.test(s.title));
    assert.ok(at > 0 && d.slides[at].calc.some((c) => c.text === '5,5%'));
    assert.doesNotMatch(d.slides[at - 1].notes || '', /5,5%/);
  }
});

test('.txt com títulos numerados colados ao parágrafo é lido em seções', async () => {
  const [source] = await extract(['textos/obra.txt']);
  const headings = source.blocks.filter((b) => b.type === 'heading');
  assert.ok(headings.length >= 3, JSON.stringify(headings.map((h) => h.text)));
  assert.equal(headings.filter((h) => h.level === 1).length, 1);
});
