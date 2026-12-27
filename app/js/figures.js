// Figuras dos slides: escolhe o ícone pelo assunto e desenha as ideias como cartões, trilha, ciclo, funil, pirâmide, degraus ou mapa.
// Só entra a figura em que o texto cabe inteiro; senão, vale a forma seguinte, até a lista comum. Módulo puro.
import { mix, contrast } from './config.js';
import { span } from './beats.js';
import { ICONS } from './icon-words.js';
import { PATHS } from '../vendor/icones.js';
import { moreForms, moreCues, measured } from './figures-more.js';

const plain = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Formas que a pessoa pode escolher. min e max: quantas ideias cabem. */
export const FORMS = {
  lista: { name: 'Só texto', min: 1, max: 99 },
  icones: { name: 'Lista com figuras', min: 1, max: 7 },
  cartoes: { name: 'Cartões', min: 2, max: 6 },
  trilha: { name: 'Trilha (passo a passo)', min: 3, max: 6 },
  degraus: { name: 'Degraus (evolução)', min: 3, max: 5 },
  ciclo: { name: 'Ciclo (volta ao começo)', min: 3, max: 6 },
  mapa: { name: 'Mapa de ideias', min: 3, max: 6 },
  funil: { name: 'Funil (do todo ao essencial)', min: 3, max: 5 },
  piramide: { name: 'Pirâmide (do topo à base)', min: 3, max: 5 },
  base: { name: 'Pirâmide (da base ao topo)', min: 3, max: 5 },
  virada: { name: 'De um lado ao outro', min: 2, max: 2 },
  tempo: { name: 'Linha do tempo', min: 3, max: 6 },
  iceberg: { name: 'Iceberg (o que se vê e o que está por baixo)', min: 2, max: 5 },
  espinha: { name: 'Espinha de peixe (causas)', min: 3, max: 6 },
  venn: { name: 'Conjuntos (dois temas e o que têm em comum)', min: 3, max: 3 },
  matriz: { name: 'Matriz de quatro quadrantes', min: 4, max: 4 },
  arvore: { name: 'Árvore (a primeira ideia comanda as outras)', min: 3, max: 6 },
  raias: { name: 'Raias (quem faz o quê)', min: 3, max: 8 },
  contraste: { name: 'É ou não é (exemplo e caso parecido)', min: 3, max: 4 },
  medidas: { name: 'Números em barras (os da própria frase)', min: 1, max: 6 },
  camadas: { name: 'Círculos, um dentro do outro (do núcleo para fora)', min: 3, max: 5 },
  espectro: { name: 'Régua (de um extremo ao outro)', min: 3, max: 5 },
  ponte: { name: 'Ponte (de hoje ao objetivo)', min: 3, max: 5 },
  engrenagens: { name: 'Engrenagens (uma move a outra)', min: 2, max: 4 },
  balanca: { name: 'Balança (dois lados)', min: 2, max: 2 },
  decisao: { name: 'Decisão (pergunta e caminhos)', min: 3, max: 4 },
};

// ---------------------------------------------------------------- ícones

const RULES = Object.entries(ICONS).flatMap(([id, [, stems]]) => stems.split(/\s+/).filter(Boolean).map((stem) => ({
  id, stem: stem.replace(/\.$/, ''), whole: stem.endsWith('.'),
}))).sort((a, b) => b.stem.length - a.stem.length);

export const ICON_NAMES = Object.fromEntries(Object.entries(ICONS).map(([id, [name]]) => [id, name]));
const iconOf = (id) => (PATHS[id] ? { id, name: ICONS[id][0], d: PATHS[id] } : null);

// "Sem novo sistema" não é novidade nem sistema: frase que nega fica com o número.
const DENIES = /^(sem|nao|nenhum|nenhuma|nunca|without|not|never|sin)\b/;

// Expressões em que a primeira palavra, sozinha, levaria a outro desenho.
const PHRASES = [
  [/^(o que (tem|ha) )?em comum\b|^(ambos|ambas)$|^in common$/, 'merge'], [/^puls(ao|oes)\b/, 'flame'],
  [/\bbancos? de dados\b/, 'database'], [/\bbancos? de horas\b/, 'clock'], [/\bcaixas? de entrada\b/, 'mail'], [/\blead time\b/, 'clock'],
  [/\bgrupos? de (artigos|itens|produtos|materiais)\b/, 'boxes'], [/\bagentes? de carga\b/, 'truck'], [/\blivre associacao\b|\bassociacao livre\b/, 'message-circle'],
  [/\bartigos? cientificos?\b/, 'book-open'], [/\bfluxos? de caixa\b|\bcash flow\b/, 'coins'],
];

/** O assunto dito primeiro manda; entre dois radicais na mesma palavra, o mais longo. */
export function iconFor(...texts) {
  for (const text of texts) {
    if (DENIES.test(plain(text).trim())) continue;
    const phrase = PHRASES.find(([re]) => re.test(plain(text)));
    if (phrase) return phrase[1];
    for (const word of plain(text).split(/[^a-z0-9-]+/)) {
      if (word.length < 2) continue;
      const hit = RULES.find((r) => (r.whole ? word === r.stem : word.startsWith(r.stem)));
      if (hit) return hit.id;
    }
  }
  return null;
}

/** Um ícone por ideia, sem repetir no slide enquanto houver outro. Ideia sem ícone leva o número; poucas com ícone, todas levam. */
export function itemIcons(st, items, { some = false } = {}) {
  const { visual = {} } = st.slide;
  if (!st.figures && !visual.form) return null;
  if (visual.form === 'lista') return null;
  const used = new Set();
  // "Nível 1", "Nível 2": a própria lista já tem número, e desenho diferente em cada um confunde.
  const numbered = !visual.icons && items.length > 1 && levels(items).every((v, i) => v === i + 1);
  if (numbered) return items.map((_, i) => ({ name: String(i + 1) }));
  const found = items.map((item, i) => {
    const chosen = visual.icons?.[i];
    if (chosen && PATHS[chosen]) { used.add(chosen); return chosen; }
    const id = [iconFor(item.label), iconFor(item.text)].find((x) => x && !used.has(x)) || null;
    if (id) used.add(id);
    return id;
  });
  const hits = found.filter(Boolean).length;
  const manual = Object.keys(visual.icons || {}).length > 0;
  if (some && !hits) return null;
  const sparse = !manual && hits * 2 < items.length;
  return found.map((id, i) => (id && !sparse ? iconOf(id) : { name: String(i + 1) }));
}

/** Numa sequência, um número no meio dos desenhos parece erro: um só que falte ganha a figura neutra; mais que isso, tudo vira número. */
const NEUTRAL = { trilha: 'footprints', ciclo: 'footprints', degraus: 'footprints', tempo: 'calendar', piramide: 'layers', base: 'layers', funil: 'layers', iceberg: 'layers' };
function evenIcons(st, form, icons) {
  if (!NEUTRAL[form] || st.slide.visual?.icons) return icons;
  const missing = icons.filter((icon) => !icon.d).length;
  if (!missing || missing === icons.length) return icons;
  const neutral = iconOf(NEUTRAL[form]);
  if (missing === 1 && neutral && !icons.some((icon) => icon.id === neutral.id)) return icons.map((icon) => (icon.d ? icon : neutral));
  return icons.map((_, i) => ({ name: String(i + 1) }));
}

// ---------------------------------------------------------------- escolha da forma

const said = (st, items, re) => re.test(plain([st.slide.title, st.slide.kicker, ...items.map((i) => i.label)].join(' ')));

const levels = (items) => items.map((i) => Number(/\d+/.exec(i.label)?.[0] ?? NaN));
const falling = (items) => { const n = levels(items); return n.every((v, i) => (i ? v < n[i - 1] : v === v)); };

/** De que lado a lista começa. Sem indício claro, nenhuma pirâmide: ela diria uma hierarquia que o texto não diz. */
function pyramidOrder(items) {
  const n = levels(items);
  const [first, last] = [items[0], items.at(-1)].map((i) => plain(i.label));
  const low = /\b(base|fisiolog|fundament|operacion|basic|physiolog|foundation|operational|bottom)/;
  const high = /\b(topo|cume|apice|estrateg|president|diretori|autorrealiz|autoatualiz|top|strateg|self-actual|ceo)/;
  if (items.some((i) => /priorid|priorit|\bordem\b|\dº/.test(`${plain(i.label)} ${i.label}`))) return falling(items) ? [] : ['piramide']; // prioridade 1 é a mais alta
  if (low.test(first) || high.test(last) || n.every((v, i) => (i ? v > n[i - 1] : v === 1))) return ['base'];
  if (high.test(first) || low.test(last) || falling(items)) return ['piramide'];
  return [];
}

// O título tem de anunciar a sequência ("Fases do…", "As quatro etapas da…"), não só citar a palavra.
const STEPS = /^((as|os|the|las|los) )?((\d+|duas|dois|tres|quatro|cinco|seis|three|four|five|six|cuatro|cinco) )?(fases|etapas|passos|passo a passo|sequencia|jornada|fluxo|pasos|stages|steps|phases)\b|\b(stages|steps|phases|workflow|journey)$/;
const NOT_STEPS = /fluxos? de (caixa|informac)|cash flow|flujo de caja|concluid|pendente|cancelad|em falso|completed|pending/;

// Rótulo que é data: a lista é uma linha do tempo, desde que esteja em ordem. Ranking de meses e "do mais novo ao mais antigo" não são.
const MONTHS = ['jan|janeiro|january|enero|ene', 'fev|fevereiro|feb|february|febrero', 'mar|marco|march|marzo', 'abr|abril|apr|april', 'mai|maio|may|mayo', 'jun|junho|june|junio', 'jul|julho|july|julio', 'ago|agosto|aug|august', 'set|setembro|sep|sept|september|septiembre', 'out|outubro|oct|october|octubre', 'nov|novembro|november|noviembre', 'dez|dezembro|dec|december|dic|diciembre'].map((m) => new RegExp(`^(${m})$`));
/** Data como número que cresce com o tempo, ou null. */
function whenOf(label) {
  const text = plain(label).trim().replace(/^em /, '');
  const year = /^((?:1[5-9]|20)\d\d)(?:\s*[-–a]\s*\d{2,4})?$/.exec(text);
  if (year) return { kind: 'ano', at: Number(year[1]) * 12 };
  const month = /^([a-z]+)\.?(?:[ /.-]+(?:de )?(\d{2}|\d{4}))?$/.exec(text);
  const m = month ? MONTHS.findIndex((re) => re.test(month[1])) : -1;
  if (m >= 0) return { kind: month[2] ? 'ano' : 'mes', at: (month[2] ? (Number(month[2]) % 2000 + 2000) * 12 : 0) + m };
  const day = /^(\d{1,2})(?:[/.](\d{1,2})[/.](\d{4}|\d{2})|\/(\d\d))$/.exec(text)?.filter((v, i) => i < 2 || v !== undefined); // sem ano, só "05/01": 4.1 é item de norma e 1/3 é fração
  if (day && Number(day[1]) <= 31 && Number(day[2]) <= 12 && Number(day[2])) return { kind: day[3] ? 'data' : 'dia-mes', at: (day[3] ? (Number(day[3]) % 2000 + 2000) * 372 : 0) + Number(day[2]) * 31 + Number(day[1]) };
  const long = /^(\d{1,2})[o\u00ba]? (?:de )?([a-z]+)(?: (?:de )?(\d{4}))?$/.exec(text);
  const lm = long ? MONTHS.findIndex((re) => re.test(long[2])) : -1;
  if (lm >= 0) return { kind: long[3] ? 'data' : 'dia-mes', at: (long[3] ? Number(long[3]) * 372 : 0) + (lm + 1) * 31 + Number(long[1]) };
  const slash = /^(\d{1,2})[/.](\d{4})$/.exec(text);
  if (slash && Number(slash[1]) <= 12) return { kind: 'ano', at: Number(slash[2]) * 12 + Number(slash[1]) - 1 };
  const part = /^(?:q([1-4])|([1-4])[oº°.]? ?(?:tri|sem|quarter)[a-z]*|(semana|week|dia|day|mes|month) (\d{1,3}))$/.exec(text);
  return part ? { kind: part[3] || 'parte', at: Number(part[1] || part[2] || part[4]) } : null;
}
function inTime(items) {
  const dates = items.map((i) => whenOf(i.label));
  return dates.every((d, i) => d && d.kind === dates[0].kind && (!i || d.at > dates[i - 1].at));
}
const COMMON = /^((o que (tem|ha)|pontos?) )?em comum$|^os dois$|^as duas$|^(ambos|ambas|both|shared|in common|en comun|intersecao|interseccao|intersection)$/;
const CAUSES = /^((as|os|the|las) )?((\d+|duas|tres|quatro|cinco|seis|two|three|four|five|six) )?((principais|possiveis|provaveis|main|root|possible) )?(causas?|causes?)( raiz)? (d[aeo]s?|of|para|por tras)\b|\bishikawa\b|espinha de peixe|fishbone|causas? explica|^causa raiz\b/;
const CHIEF = /^((diretor|gerent|coordenador|presidente|patrocinador|supervisor|chefe|lider|ceo|cio|cfo|manager|director|sponsor|head)[a-z]*|diretoria|presidencia|gerencia|coordenacao)\b/;
const SWOT = [/^(forcas?|strengths?|fortalezas?)\b/, /^(fraquezas?|weakness|debilidades?)/, /^(oportunidades?|opportunit)/, /^(ameacas?|threats?|amenazas?)/];

function candidates(st, items) {
  const { slide } = st;
  const labelled = items.every((i) => i.label);
  const short = items.every((i) => `${i.label} ${i.text}`.split(/\s+/).length <= 16);
  const out = [];
  if (slide.type === 'blocks' && saysContrast(items)) out.push('contraste');
  if (slide.type === 'process' && labelled && lanesOf(items)) out.push('raias');
  // Lista partida em dois slides: metade de um ciclo não é um ciclo.
  const whole = !/\(\d+\D+\d+\)$/.test(String(slide.title).trim());
  if (labelled && whole) {
    if (said(st, items, /\bciclo|\bcycle|retroaliment|melhoria continua|pdca/)) out.push('ciclo');
    if (said(st, items, /\bfunil|\bfunnel|triagem|embudo/)) out.push('funil');
    if (said(st, items, /piramide|pyramid|hierarqu|hierarch|jerarqu/)) out.push(...pyramidOrder(items));
    if (!falling(items) && said(st, items, /\b(maturidade|degraus?|maturity|escalada)\b|\bevolucao (d[aeo]s? )?(maturidade|nivel|niveis|carreira)/)) out.push('degraus');
    if (items.length === 2 && said(st, items, /\bantes\b|\bdepois\b|\bbefore\b|\bafter\b|\bhoje\b|\bfuturo\b|\bde\b.*\bpara\b.*/) && said({ slide: {} }, items, /antes|hoje|before|today|atual/)) out.push('virada');
  }
  if (labelled && whole) {
    const title = plain(slide.title);
    const names = items.map((i) => plain(i.label).trim());
    if (inTime(items)) out.push('tempo');
    if ((/iceberg/.test(title) && !items.slice(1).some((i) => /\bse ve\b|visive|aparente|visible|\bseen\b/.test(plain(`${i.label} ${i.text}`)))) || (/^(consciente|manifest|visive|conscious|visible)/.test(names[0]) && names.some((n) => /^(inconsciente|latente|invisive|unconscious|latent|hidden)/.test(n)))) out.push('iceberg');
    if (CAUSES.test(title.trim()) && !/consequenc|efeito|effect|\bsoluc|solution|\bacoes\b|\bacao\b|\btratar\b|\bevitar\b|^causas? para/.test([title, ...names].join(' ')) && !names.some((n) => /^responsave/.test(n))) out.push('espinha');
    if (names.filter((n) => COMMON.test(n)).length === 1 && !names.some((n) => /^(diferenc|difference|tratamento|semelhanc)/.test(n))) out.push('venn');
    if (/\b(swot|fofa|eisenhower|quadrantes?|quadrants?|matriz bcg|bcg matrix)\b/.test(title) || SWOT.every((re) => names.some((n) => re.test(n)))) out.push('matriz');
    // O título não prova quem manda: só com um cargo de chefia no começo e nenhum outro abaixo.
    if (/organograma|org chart|organization chart|organigrama/.test(title) && CHIEF.test(names[0]) && !names.slice(1).some((n) => CHIEF.test(n))) out.push('arvore');
  }
  if (labelled && whole) out.push(...moreCues(plain(slide.title), items, items.map((i) => plain(i.label).trim())));
  // Frase com números que se comparam: as barras explicam mais que um desenho do assunto.
  const numbers = slide.type === 'process' ? 0 : measured(items, st.deck.lang);
  if (numbers * 2 >= items.length) out.push('medidas');
  const steps = labelled && whole && STEPS.test(plain(slide.title).trim()) && !NOT_STEPS.test(plain([slide.title, ...items.map((i) => i.label)].join(' ')));
  if (slide.type === 'process' || steps) out.push('trilha');
  if (slide.type === 'blocks' && labelled && !steps) {
    // Facetas de um mesmo tema: cartões e mapa se revezam para o baralho não repetir a mesma página.
    st.shared.turns = (st.shared.turns || 0) + 1;
    out.push(...(short && st.shared.turns % 2 === 0 ? ['mapa', 'cartoes'] : ['cartoes']));
  }
  if (numbers) out.push('medidas');
  // Frases curtas sem rótulo: cartões e lista se revezam, para o baralho não repetir a mesma página.
  // Frase que termina em dois-pontos anuncia as outras: ela comanda, não é uma ideia a mais.
  const leads = items.map((i) => !i.label && /:\s*$/.test(i.text));
  if (!labelled && leads[0] && !leads.includes(true, 1)) out.push('arvore');
  if (!labelled && short && !leads.includes(true) && items.length >= 3 && items.length <= 4 && slide.type !== 'summary') {
    st.shared.rows = (st.shared.rows || 0) + 1;
    if (st.shared.rows % 2) out.push('cartoes');
  }
  return [...out, 'icones'];
}

/** Os responsáveis, na ordem em que aparecem, ou null: raias pedem todos os passos com dono e de 2 a 5 donos. */
export function lanesOf(items) {
  const key = (item) => plain(item.who).replace(/\s+/g, ' ').trim();
  if (!items?.length || !items.every(key)) return null;
  const names = new Map();
  for (const item of items) if (!names.has(key(item))) names.set(key(item), String(item.who).trim());
  const order = [...names.keys()];
  return names.size >= 2 && names.size <= 5 ? { names: [...names.values()], row: items.map((i) => order.indexOf(key(i))) } : null;
}

/** Fora das raias, o dono do passo sem explicação aparece no lugar dela. */
export const ownerAsText = (items) => items.map((i) => (i.who && !i.text ? { ...i, text: i.who } : i));

const bare = (label) => plain(label).replace(/[^a-z0-9]+/g, ' ').trim();
const IS = /^(exemplo|example|ejemplo)$/;
const IS_NOT = /^(nao e|nao exemplo|contra ?exemplo|caso parecido|quase exemplo|non example|no es|contra ?ejemplo)$/;
const DECIDES = /^(o que (os |as )?(decide|diferencia|distingue|separa)|(traco|criterio|sinal) que decide|criterio|what decides|(lo )?que decide)$/;
/** O próprio autor nomeou o exemplo e o caso que não é; do texto corrido nada se deduz. */
export const saysContrast = (items) => items?.length >= 3 && items.length <= 4 && Boolean(items[0].label) && !IS.test(bare(items[0].label))
  && IS.test(bare(items[1].label)) && IS_NOT.test(bare(items[2].label)) && (!items[3] || DECIDES.test(bare(items[3].label)));
/** Rótulo que o cabeçalho do painel já diz: não se repete como nome do caso. */
export const saidByHeader = (label) => IS_NOT.test(bare(label)) || /^(exemplo|example|ejemplo|nao e|no es|caso parecido|o que decide|what decides|(lo )?que decide)$/.test(bare(label));

/** Desenha as ideias numa figura. Devolve a forma usada, ou null se ficou a lista comum. */
export function drawFigure(st, items, box, tools) {
  const { slide } = st;
  const wanted = FORMS[slide.visual?.form] ? slide.visual.form : undefined; // 'conta' é só do indicador
  if (wanted === 'lista' || (!wanted && !st.figures)) return null;
  const icons = itemIcons(st, items);
  const owned = ownerAsText(items);
  const list = [...(wanted && DRAW[wanted] ? [wanted] : []), ...candidates(st, items)];
  const { elements } = st.scene;
  for (const form of list) {
    const { min, max } = FORMS[form];
    if (items.length < min || items.length > max) continue;
    const from = elements.length;
    const accent = tools.mentioned(slide.title, items.map((i) => i.label));
    const fits = DRAW[form](st, form === 'raias' ? items : owned, box, { icons: evenIcons(st, form, icons), accent, ...tools }) !== false;
    st.group = undefined;
    const added = elements.slice(from);
    if (fits && added.every((e) => e.shape === 'path' || (!e.overflow && e.y + e.h <= box.y + box.h + 0.06 && e.x >= box.x - 0.02 && e.x + e.w <= box.x + box.w + 0.02))) {
      st.scene.form = form;
      if (wanted && form !== wanted) st.scene.formMissed = wanted;
      return form;
    }
    elements.length = from;
  }
  if (wanted) st.scene.formMissed = wanted;
  return null;
}

// ---------------------------------------------------------------- peças

const poly = (points) => `M${points.map((p) => p.map((v) => Math.round(v * 100) / 100).join(' ')).join('L')}Z`;

function shapeAt(st, points, fill) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x, Math.max(...ys) - y];
  return st.path(poly(points.map(([a, b]) => [(a - x) * 100, (b - y) * 100])), x, y, w, h, { fill });
}

/** Curva solta entre pontos, em polegadas. */
function curve(st, from, one, two, to, color, lineW = 2) {
  const all = [from, one, two, to];
  const x = Math.min(...all.map((p) => p[0]));
  const y = Math.min(...all.map((p) => p[1]));
  const w = Math.max(0.01, Math.max(...all.map((p) => p[0])) - x);
  const h = Math.max(0.01, Math.max(...all.map((p) => p[1])) - y);
  const at = ([a, b]) => `${Math.round((a - x) * 1e4) / 100} ${Math.round((b - y) * 1e4) / 100}`;
  return st.path(`M${at(from)}C${at(one)} ${at(two)} ${at(to)}`, x, y, w, h, { line: color, lineW });
}

function arrowHead(st, x, y, angle, size, color) {
  const turn = (a, r) => [x + Math.cos(angle + a) * r, y + Math.sin(angle + a) * r];
  return shapeAt(st, [turn(0, size), turn(2.4, size * 0.9), turn(-2.4, size * 0.9)], color);
}

const discOf = (st) => (st.M.id === 'live' ? 1.05 : 0.84);
/** Corpo comum a todas as ideias: o maior em que todas cabem em w x h. */
function fitText(st, items, w, h, { center = false } = {}) {
  const need = (s, item, width = w) => (item.label ? st.need(item.label, width, { size: s, bold: true }).h + (item.text ? 0.06 : 0) : 0) + (item.text ? st.need(item.text, width, { size: s }).h : 0);
  const widest = (s, text, bold) => Math.max(0, ...String(text || '').split(/\s+/).map((t) => st.measure(t, { font: st.theme.fonts.body, size: s, bold })));
  const test = (s) => items.every((item) => widest(s, item.label, true) <= w * 0.9 && widest(s, item.text, false) <= w * 0.9) && items.every((item, i) => need(s, item) <= (Array.isArray(h) ? h[i] : h) - 0.02);
  const size = st.bodySize(test, st.M.figure ? { min: st.M.figure } : {});
  return test(size) ? { size, center, need: (item) => need(size, item) } : null;
}

/** A primeira medida que dá a maior letra: [medida, encaixe]. */
function roomy(st, sizes, test) {
  let best = [sizes[0], null];
  for (const s of sizes) { const fit = test(s); if (fit && (!best[1] || fit.size > best[1].size)) best = [s, fit]; }
  return best;
}

/** Rótulo e texto de uma ideia, a partir do alto ou centrados na altura. */
function idea(st, item, x, y, w, h, fit, { align, valign = 'top', bg, strong = false } = {}) {
  const { C } = st;
  const { size } = fit;
  const label = item.label ? st.need(item.label, w, { size, bold: true }).h + 0.02 : 0;
  const used = fit.need(item) + 0.03;
  let top = valign === 'middle' ? y + Math.max(0, h - used) / 2 : y;
  const o = { size, ...(align ? { align } : {}), ...(bg ? { bg } : {}) };
  if (item.label) { st.text(item.label, x, top, w, label, { ...o, bold: true, color: strong ? (contrast(C.accent, bg || C.bg) >= 4.5 ? C.accent : C.ink) : C.ink }); top += label + 0.04; }
  if (item.text) st.text(item.text, x, top, w, Math.max(0.2, y + h - top), { ...o, color: item.label ? C.text : C.ink });
}

// ---------------------------------------------------------------- formas

const DRAW = {
  icones(st, items, box, { icons, accent, drawRows }) {
    drawRows(st, items, box, { icons, lead: { accent }, labelShare: st.slide.type === 'summary' ? 0.33 : 0.27 });
  },

  cartoes(st, items, box, { icons, accent }) {
    const { C } = st;
    const n = items.length;
    const gap = n > 4 ? 0.22 : 0.28;
    const pad = n > 4 ? 0.2 : 0.28;
    const small = discOf(st) * 0.9;
    let best = null;
    for (const cols of n === 4 ? [4, 2] : n > 4 ? [3, 2] : [n]) {
      const rows = Math.ceil(n / cols);
      const cw = (box.w - gap * (cols - 1)) / cols;
      const ch = (box.h - gap * (rows - 1)) / rows;
      // Cartão baixo põe a figura ao lado do texto; alto, em cima.
      for (const [side, disc] of [[false, 1.5], [false, 1.2], [false, small], [true, small], [true, 0.72]]) {
        const tw = cw - 2 * pad - (side ? disc + 0.25 : 0);
        const room = ch - 2 * pad - (side ? 0 : disc + 0.2);
        if (tw < 1.5 || room < 0.5) continue;
        const fit = fitText(st, items, tw, room);
        if (fit && (!best || fit.size > best.fit.size)) best = { cols, rows, cw, ch, side, disc, tw, fit };
      }
    }
    if (!best) return false;
    const { cols, rows, cw, side, disc, tw, fit } = best;
    const tall = Math.max(...items.map((i) => fit.need(i)));
    const ch = Math.min(best.ch, 2 * pad + 0.06 + (side ? Math.max(disc, tall) : disc + 0.2 + tall) + (rows > 1 ? 0.1 : 0.5));
    items.forEach((item, i) => {
      const x = box.x + (i % cols) * (cw + gap);
      const y = box.y + Math.floor(i / cols) * (ch + gap);
      st.group = i;
      st.rect(x, y, cw, ch, C.panel);
      st.badge(icons[i], x + pad, y + pad, disc, i === accent);
      if (side) idea(st, item, x + pad + disc + 0.25, y + pad, tw, ch - 2 * pad, fit, { bg: C.panel });
      else idea(st, item, x + pad, y + pad + disc + 0.2, tw, ch - 2 * pad - disc - 0.2, fit, { bg: C.panel });
    });
    return true;
  },

  trilha(st, items, box, { icons, accent }) {
    const { C } = st;
    const n = items.length;
    const gap = 0.3;
    const cw = (box.w - gap * (n - 1)) / n;
    const [disc, fit] = roomy(st, [1.5, 1.2, discOf(st)], (d) => fitText(st, items, cw, box.h - d - 0.35));
    if (!fit) return false;
    const tall = Math.max(...items.map((i) => fit.need(i)));
    const top = box.y + Math.max(0, box.h - disc - 0.35 - tall) * 0.3;
    const mark = accent >= 0 ? accent : n - 1;
    items.forEach((item, i) => {
      const x = box.x + i * (cw + gap);
      st.group = i;
      if (i) {
        const from = x - cw - gap + disc + 0.12;
        const to = x - 0.24;
        const y = top + disc / 2;
        curve(st, [from, y], [from + (to - from) / 3, y - 0.16], [to - (to - from) / 3, y + 0.16], [to, y], C.neutrals[0], 2.25);
        arrowHead(st, to, y, -0.12, 0.11, C.neutrals[0]);
      }
      st.badge(icons[i], x, top, disc, i === mark);
      idea(st, item, x, top + disc + 0.25, cw, tall + 0.08, fit, { strong: i === mark });
    });
    return true;
  },

  degraus(st, items, box, { icons, accent }) {
    const { C } = st;
    const n = items.length;
    const gap = 0.12;
    const cw = (box.w - gap * (n - 1)) / n;
    const disc = discOf(st) * 0.9;
    const [stairs, fit] = roomy(st, [Math.min(box.h * 0.5, 2.9), Math.min(box.h * 0.42, 2.3)], (h) => fitText(st, items, cw - 0.2, box.h - h - 0.2));
    if (!fit) return false;
    const base = box.y + stairs;
    const mark = accent >= 0 ? accent : n - 1;
    items.forEach((item, i) => {
      const x = box.x + i * (cw + gap);
      const h = 0.3 + ((stairs - disc - 0.45) * i) / (n - 1);
      st.group = i;
      st.rect(x, base - h, cw, h, i === mark ? C.accent : mix(C.accent, C.bg, 0.16 + (0.3 * i) / n));
      st.badge(icons[i], x + 0.1, base - h - disc - 0.12, disc, i === mark);
      idea(st, item, x, base + 0.18, cw - 0.2, box.y + box.h - base - 0.18, fit, { strong: i === mark });
    });
    return true;
  },

  ciclo(st, items, box, tools) { return around(st, items, box, tools, true); },
  mapa(st, items, box, tools) { return around(st, items, box, tools, false); },

  funil(st, items, box, tools) { return stack(st, items, box, tools, (t) => 1 - 0.68 * t); },
  piramide(st, items, box, tools) { return stack(st, items, box, tools, (t) => t); },
  base(st, items, box, tools) { return stack(st, items, box, tools, (t) => t, true); },

  virada(st, items, box, { icons }) {
    const { C } = st;
    const pad = 0.38;
    const mid = 1.3;
    const cw = (box.w - mid) / 2;
    const [disc, fit] = roomy(st, [1.6, 1.25, discOf(st)], (d) => fitText(st, items, cw - 2 * pad, box.h - d - 0.25 - 2 * pad));
    if (!fit) return false;
    const h = Math.min(box.h, disc + 0.7 + 2 * pad + Math.max(...items.map((i) => fit.need(i))));
    items.forEach((item, i) => {
      const x = box.x + i * (cw + mid);
      st.group = i;
      if (i) {
        const y = box.y + h / 2;
        shapeAt(st, [[x - mid + 0.25, y - 0.14], [x - 0.62, y - 0.14], [x - 0.62, y - 0.36], [x - 0.2, y], [x - 0.62, y + 0.36], [x - 0.62, y + 0.14], [x - mid + 0.25, y + 0.14]], C.accent);
      }
      st.rect(x, box.y, cw, h, C.panel);
      st.badge(icons[i], x + pad, box.y + pad, disc, i === 1);
      idea(st, item, x + pad, box.y + pad + disc + 0.25, cw - 2 * pad, h - 2 * pad - disc - 0.25, fit, { bg: C.panel });
    });
    return true;
  },

  tempo(st, items, box, { icons, accent }) {
    const { C } = st;
    const n = items.length;
    const step = box.w / (n + 1); // ideias se revezam em cima e embaixo: cada uma usa a largura de dois passos
    const w = 2 * step - 0.35;
    const [disc, fit] = roomy(st, [1.1, 0.9, 0.72], (d) => fitText(st, items, w, (Math.min(box.h, 5) - d) / 2 - 0.25));
    if (!fit) return false;
    const y = box.y + Math.min(box.h, 5) / 2;
    st.group = 0;
    st.line(box.x, y, box.w - 0.1, 0, C.neutrals[0], 2.25);
    arrowHead(st, box.x + box.w - 0.12, y, 0, 0.13, C.neutrals[0]);
    items.forEach((item, i) => {
      const x = box.x + i * step;
      const used = fit.need(item) + 0.05;
      st.group = i;
      st.badge(icons[i], x, y - disc / 2, disc, i === accent);
      idea(st, item, x, i % 2 ? y + disc / 2 + 0.2 : y - disc / 2 - 0.2 - used, w, used, fit, { strong: true });
    });
    return true;
  },

  iceberg(st, items, box, { icons, accent }) {
    const { C } = st;
    const n = items.length;
    const h = box.h / n;
    const [w, fit] = roomy(st, [Math.min(5.2, box.w * 0.44), 4, 3.2], (v) => fitText(st, items, box.w - v - 0.75, h - 0.12));
    if (!fit) return false;
    const cx = box.x + w / 2;
    const tx = box.x + w + 0.75;
    // Meia largura do gelo em cada altura, com quinas: a ponta acima da água, o corpo embaixo.
    const at = (row, t, side) => {
      const deep = (row - 1 + t) / (n - 1);
      const half = row ? 0.98 - 0.62 * deep ** 1.6 : 0.05 + 0.5 * t;
      return cx + side * (w / 2) * Math.min(1, half * (1 + 0.07 * Math.sin((row * 3 + t * 5 + (side > 0 ? 2 : 0)) * 1.9)));
    };
    items.forEach((item, i) => {
      const y = box.y + i * h + (i ? 0.05 : 0.06);
      const size = h - (i ? 0.03 : 0.12);
      const cuts = [0, 0.35, 0.7, 1];
      const fill = i === 0 ? mix(C.accent, C.bg, st.theme.dark ? 0.3 : 0.16) : mix(C.accent, C.bg, 0.5 + (0.5 * i) / (n - 1));
      st.group = i;
      shapeAt(st, [...cuts.map((t) => [at(i, t, 1), y + t * size]), ...cuts.toReversed().map((t) => [at(i, t, -1), y + t * size])], fill);
      if (i === 1) {
        // A linha d'água entra com a primeira ideia submersa e atravessa a página.
        const parts = 5;
        const s = box.w / parts;
        for (let k = 0; k < parts; k += 1) curve(st, [box.x + k * s, y - 0.05], [box.x + (k + 0.35) * s, y - 0.13], [box.x + (k + 0.65) * s, y + 0.03], [box.x + (k + 1) * s, y - 0.05], C.neutrals[0], 2);
      }
      const icon = Math.min(size * (i ? 0.56 : 0.44), 0.85);
      const on = i === 0 ? (contrast(C.accent, fill) >= 3 ? C.accent : C.ink) : contrast(C.onAccent, fill) >= 3 ? C.onAccent : C.ink;
      st.icon(icons[i], cx - icon / 2, y + (i ? (size - icon) / 2 : size * 0.94 - icon), icon, on, fill);
      idea(st, item, tx, y, box.x + box.w - tx, size, fit, { valign: 'middle', strong: i === accent });
    });
    return true;
  },

  espinha(st, items, box, { icons }) {
    const { C } = st;
    const cols = Math.ceil(items.length / 2);
    const head = cols > 2 ? 1.2 : 1.5;
    const h = Math.min(box.h, 5);
    const cw = (box.w - head - 0.35) / cols;
    const rib = cols > 2 ? 0.45 : 0.75;
    const w = cw - rib - 0.22;
    const [disc, fit] = roomy(st, [0.9, 0.72, 0.6, 0.5], (d) => fitText(st, items, w, h / 2 - d - 0.42));
    if (!fit) return false;
    const y = box.y + h / 2;
    const end = box.x + box.w - head;
    st.group = -1;
    st.line(box.x, y, end - 0.15 - box.x, 0, C.neutrals[0], 3);
    arrowHead(st, end - 0.2, y, 0, 0.17, C.neutrals[0]);
    const id = [iconFor(st.slide.title), 'triangle-alert'].find((x) => x && !icons.some((icon) => icon.id === x)) || 'triangle-alert';
    st.badge(iconOf(id), end, y - head / 2, head, true);
    items.forEach((item, i) => {
      const x = box.x + Math.floor(i / 2) * cw;
      const low = i % 2;
      const used = disc + 0.12 + fit.need(item) + 0.05;
      const top = low ? y + 0.28 : y - 0.2 - used;
      st.group = i;
      const from = [x + w + 0.12, low ? y + h / 2 - 0.15 : y - h / 2 + 0.15];
      const to = [x + w + 0.12 + rib, y];
      curve(st, from, [from[0] + rib / 3, from[1] + (y - from[1]) / 3], [to[0] - rib / 3, to[1] - (y - from[1]) / 3], to, C.neutrals[0], 2.25);
      st.badge(icons[i], x, top, disc);
      idea(st, item, x, top + disc + 0.12, w, fit.need(item) + 0.05, fit);
    });
    return true;
  },

  venn(st, items, box, { icons }) {
    const { C } = st;
    const h = Math.min(box.h, 4.9);
    const rx = box.w * 0.32;
    const ry = h / 2;
    const y = box.y + ry;
    const centres = [box.x + rx, box.x + box.w - rx];
    const cut = (centres[1] - centres[0]) / 2 / rx; // distância da reta comum a cada centro, em raios
    const half = Math.acos(cut);
    const found = items.findIndex((i) => COMMON.test(plain(i.label)));
    const shared = found < 0 ? 2 : found;
    const sides = [0, 1, 2].filter((i) => i !== shared);
    const inner = (1 - cut) * rx * 2;
    const [disc, fit] = roomy(st, [1.05, 0.84, 0.66], (d) => {
      const outer = fitText(st, sides.map((i) => items[i]), 2 * rx - inner - 0.95, h * 0.72 - d);
      const both = fitText(st, [items[shared]], inner - 0.75, h * 0.62 - d);
      return outer && both ? (outer.size < both.size ? outer : fitText(st, items, inner - 0.75, h * 0.62 - d) || (outer.size === both.size ? outer : null)) : null;
    });
    if (!fit) return false;
    const arc = (cx, from, to) => {
      const parts = Math.ceil(Math.abs(to - from) / (Math.PI / 2));
      const s = (to - from) / parts;
      const k = (4 / 3) * Math.tan(s / 4);
      return Array.from({ length: parts }, (_, i) => {
        const [a, b] = [from + i * s, from + (i + 1) * s];
        const p = (t, d = 0) => [cx + rx * (Math.cos(t) - d * Math.sin(t)), y + ry * (Math.sin(t) + d * Math.cos(t))];
        return [p(a), p(a, k), p(b, -k), p(b)];
      });
    };
    const region = (arcs, fill) => {
      const all = arcs.flat();
      const [x0, y0] = [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1]))];
      const [w, hh] = [Math.max(...all.map((p) => p[0])) - x0, Math.max(...all.map((p) => p[1])) - y0];
      const at = (p) => p.map((v, i) => Math.round((v - [x0, y0][i]) * 1e4) / 100).join(' ');
      st.path(`M${at(arcs[0][0])}${arcs.map((a) => `C${at(a[1])} ${at(a[2])} ${at(a[3])}`).join('')}Z`, x0, y0, w, hh, { fill });
    };
    const soft = C.panel;
    const strong = mix(C.accent, C.bg, st.theme.dark ? 0.32 : 0.2);
    const zones = { [sides[0]]: [box.x + 0.55, 2 * rx - inner - 0.95], [sides[1]]: [centres[1] - rx + inner + 0.4, 2 * rx - inner - 0.95], [shared]: [box.x + box.w / 2 - (inner - 0.75) / 2, inner - 0.75] };
    [...sides, shared].forEach((i) => {
      st.group = i === shared ? 2 : sides.indexOf(i); // o que é comum só se entende depois dos dois
      const bg = i === shared ? strong : soft;
      if (i === shared) region([...arc(centres[0], -half, half), ...arc(centres[1], Math.PI - half, Math.PI + half)], bg);
      else region(arc(centres[sides.indexOf(i)], 0, Math.PI * 2), bg);
    });
    [...sides, shared].forEach((i) => {
      const [x, w] = zones[i];
      const used = disc + 0.15 + fit.need(items[i]) + 0.05;
      const top = y - used / 2;
      const bg = i === shared ? strong : soft;
      st.group = i === shared ? 2 : sides.indexOf(i);
      st.badge(icons[i], x + (w - disc) / 2, top, disc, i === shared);
      idea(st, items[i], x, top + disc + 0.15, w, fit.need(items[i]) + 0.05, fit, { bg, align: 'center' });
    });
    return true;
  },

  matriz(st, items, box, { icons }) {
    const { C } = st;
    const gap = 0.08;
    const pad = 0.28;
    const cw = (box.w - gap) / 2;
    const [disc, fit] = roomy(st, [1.05, 0.84, 0.66], (d) => fitText(st, items, cw - d - 3 * pad - 0.35, (box.h - gap) / 2 - 2 * pad));
    if (!fit) return false;
    const ch = Math.min((box.h - gap) / 2, Math.max(disc, ...items.map((i) => fit.need(i))) + 2 * pad + 0.5);
    items.forEach((item, i) => {
      const [col, row] = [i % 2, Math.floor(i / 2)];
      const x = box.x + col * (cw + gap);
      const y = box.y + row * (ch + gap);
      const bg = col === row ? mix(C.accent, C.bg, st.theme.dark ? 0.2 : 0.12) : C.panel;
      st.group = i;
      st.rect(x, y, cw, ch, bg);
      st.badge(icons[i], x + pad, y + (ch - disc) / 2, disc, i === 0);
      idea(st, item, x + disc + 2 * pad, y + pad, cw - disc - 3 * pad - 0.35, ch - 2 * pad, fit, { bg, valign: 'middle' });
    });
    return true;
  },

  arvore(st, items, box, { icons }) {
    const { C } = st;
    const [root, ...rest] = items;
    const n = rest.length;
    const gap = 0.3;
    const cw = (box.w - gap * (n - 1)) / n;
    const rw = Math.min(7.5, box.w * 0.62);
    // A primeira ideia usa a largura da página; as outras, a da coluna.
    const headOf = (d, size) => Math.max(d, st.need(root.label, rw, { size, bold: true }).h + (root.text ? st.need(root.text, rw, { size }).h : 0) + 0.12);
    const tallOf = (f) => Math.max(...rest.map((i) => f.need(i))) + 0.08;
    const [disc, fit] = roomy(st, [1.05, 0.84, 0.7, 0.6], (d) => {
      for (let room = box.h - 2 * d - 0.88; room > 0.5; room -= 0.2) {
        const f = fitText(st, rest, cw, room);
        if (f && headOf(d, f.size) + 0.8 + d + tallOf(f) <= box.h) return f;
      }
      return null;
    });
    if (!fit) return false;
    const head = headOf(disc, fit.size);
    const wide = Math.max(...[root.label, root.text].filter(Boolean).map((t) => Math.min(rw, st.measure(t, { font: st.theme.fonts.body, size: fit.size, bold: true }) * 1.06 + 0.2)));
    const x0 = Math.min(box.x + ((n - 1) * (cw + gap)) / 2, box.x + box.w - disc - 0.25 - wide); // no meio das ideias que comanda
    const tall = tallOf(fit);
    const kids = box.y + head + 0.62;
    st.group = 0;
    st.badge(icons[0], x0, box.y + (head - disc) / 2, disc, true);
    idea(st, root, x0 + disc + 0.25, box.y, wide, head, { size: fit.size, need: () => (root.label ? st.need(root.label, wide, { size: fit.size, bold: true }).h + (root.text ? 0.06 : 0) : 0) + (root.text ? st.need(root.text, wide, { size: fit.size }).h : 0) }, { valign: 'middle', strong: true });
    const bus = box.y + head + 0.3;
    const mid = x0 + disc / 2;
    st.line(mid, box.y + (head + disc) / 2 + 0.05, 0, bus - box.y - (head + disc) / 2 - 0.05, C.neutrals[0], 2);
    rest.forEach((item, k) => {
      const x = box.x + k * (cw + gap);
      const c = x + disc / 2;
      st.group = k + 1;
      st.line(Math.min(c, mid), bus, Math.abs(mid - c), 0, C.neutrals[0], 2);
      st.line(c, bus, 0, kids - bus - 0.05, C.neutrals[0], 2);
      st.badge(icons[k + 1], x, kids, disc);
      idea(st, item, x, kids + disc + 0.18, cw, tall, fit);
    });
    return true;
  },

  raias(st, items, box) {
    const { C, M, S } = st;
    const lanes = lanesOf(items);
    if (!lanes || !items.every((i) => i.label)) return false;
    const { names, row } = lanes;
    const n = items.length;
    const passes = row.filter((r, i) => i && r !== row[i - 1]).length;
    const label = M.label.min;
    const foot = passes ? st.need('0', 4, { size: label }).h + 0.2 : 0;
    const tall = Math.min(1.45, (box.h - foot) / names.length);
    // A caixa do passo leva número e nome; a letra é a maior em que todas cabem.
    const widest = (text, size) => Math.max(...String(text).split(/\s+/).map((t) => st.measure(t, { font: st.theme.fonts.body, size, bold: true })));
    const best = (texts, w, h, max) => {
      for (let size = max; size >= label; size -= 1) if (texts.every((t) => widest(t, size) <= w * 0.94 && st.need(t, w, { size, bold: true }).h <= h)) return size;
      return 0;
    };
    const words = items.map((i) => i.label);
    const pad = n > 6 ? 0.05 : 0.12;
    let plan = null;
    for (const nw of [1.5, 1.6, 1.75, 2]) for (const gap of n > 6 ? [0.42, 0.32] : [0.6, 0.48, 0.38]) {
      const cw = (box.w - nw - gap * n) / n;
      const num = st.need('0', 1, { size: label, bold: true }).h;
      const above = best(words, cw - 2 * pad, tall - 0.34 - num, M.body.size);
      // Faixa baixa: o número sai para um disco na borda de cima da caixa, e o nome fica com a altura toda.
      const [size, flat] = above ? [above, false] : [best(words, cw - 2 * pad, tall - 0.3, M.body.size), true];
      const name = best(names, nw - 0.24, tall - 0.12, M.body.size);
      if (size && name && (!plan || size + name * 0.1 > plan.size + plan.name * 0.1)) plan = { nw, gap, cw, num: flat ? 0 : num, size, name, flat };
    }
    if (!plan) return false;
    const { nw, gap, cw, num, size, name, flat } = plan;
    const strong = contrast(C.accent, C.bg) >= 4.5 ? C.accent : C.ink;
    const top = box.y + Math.max(0, box.h - foot - tall * names.length) * 0.3;
    const high = Math.min(tall - 0.1, 0.2 + num + Math.max(...words.map((t) => st.need(t, cw - 2 * pad, { size, bold: true }).h)));
    const middle = (i) => top + (row[i] + 0.5) * tall;
    const left = (i) => box.x + nw + gap / 2 + i * (cw + gap);
    const tone = (r) => (r % 2 ? mix(C.panel, C.bg, 0.35) : C.panel);
    st.group = 0;
    names.forEach((who, r) => {
      const band = st.rect(box.x, top + r * tall, box.w, tall, tone(r));
      if (!r) band.alt = `${S.lanes}: ${items.map((item, i) => `${i + 1}. ${names[row[i]]}: ${item.label}`).join('; ')}.`;
    });
    names.forEach((who, r) => st.text(who, box.x + 0.18, top + r * tall + 0.05, nw - 0.24, tall - 0.1, { role: 'label', size: name, bold: true, color: C.ink, bg: tone(r), valign: 'middle' }));
    items.forEach((item, i) => {
      st.group = i;
      const x = left(i);
      const y = middle(i);
      const across = i && row[i] !== row[i - 1];
      if (i) {
        // Passos vizinhos ocupam colunas vizinhas: a seta só anda no vão entre as duas.
        const color = across ? C.accent : C.neutrals[0];
        const [from, to, bend, start] = [x - gap + 0.03, x - 0.13, x - gap / 2 - 0.02, middle(i - 1)];
        if (across) {
          const up = Math.min(start, y);
          const h = Math.abs(y - start);
          const at = (px, py) => `${Math.round((px - from) * 1e4) / 100} ${Math.round((py - up) * 1e4) / 100}`;
          st.path(`M${at(from, start)}L${at(bend, start)}L${at(bend, y)}L${at(to, y)}`, from, up, to - from, h, { line: color, lineW: 2.25 });
          const [cy, d] = [(start + y) / 2, 0.12];
          shapeAt(st, [[bend, cy - d], [bend + d, cy], [bend, cy + d], [bend - d, cy]], color).act = 'pulsa';
        } else st.line(from, y, to - from, 0, color, 2.25);
        arrowHead(st, x - 0.13, y, 0, 0.1, color);
      }
      Object.assign(st.rect(x, y - high / 2, cw, high, C.bg), { line: C.neutrals[0], lineW: 1 });
      if (flat) {
        const d = 0.3;
        st.ellipse(x + 0.07, y - high / 2 - 0.1 - d / 2, d, d, C.accent);
        const h = st.need('0', 1, { size: label, bold: true }).h;
        st.text(String(i + 1), x + 0.07, y - high / 2 - 0.1 - h / 2, d, h, { role: 'label', size: label, bold: true, color: C.onAccent, bg: C.accent, align: 'center', valign: 'middle' });
      } else st.text(String(i + 1), x + pad, y - high / 2 + 0.07, cw - 2 * pad, num, { role: 'label', size: label, bold: true, color: strong, bg: C.bg });
      st.text(item.label, x + pad, y - high / 2 + (flat ? 0.1 : 0.07 + num), cw - 2 * pad, high - (flat ? 0.18 : 0.14 + num), { ...(flat ? { valign: 'middle' } : {}), role: 'label', size, bold: true, color: C.ink, bg: C.bg });
    });
    if (passes) {
      const y = top + names.length * tall + 0.14;
      const h = foot - 0.2;
      shapeAt(st, [[box.x + 0.28, y + h / 2 - 0.1], [box.x + 0.38, y + h / 2], [box.x + 0.28, y + h / 2 + 0.1], [box.x + 0.18, y + h / 2]], C.accent);
      st.text(S.passes(passes), box.x + 0.52, y, 6, h, { role: 'label', size: label, color: C.text });
    }
    return true;
  },

  contraste(st, items, box, { icons }) {
    const { C, M, S } = st;
    const [concept, ...cases] = items;
    const trait = cases[2];
    const gap = 0.45;
    const pad = 0.28;
    const cw = (box.w - gap) / 2;
    const small = M.id === 'read' ? M.body.min : M.label.size;
    const headH = Math.max(0.44, st.need('A', cw, { size: small, bold: true }).h);
    const named = (item) => ({ label: saidByHeader(item.label) ? '' : item.label, text: item.text });
    const shown = cases.slice(0, 2).map(named);
    const rule = trait && named(trait);
    const pics = items.map((_, i) => (icons[i]?.d ? icons[i] : null));
    const tw = box.w * 0.7;
    const sealW = Math.max(...[S.is, S.isNot].map((t) => st.measure(t, { font: st.theme.fonts.body, size: small, bold: true }))) * 1.08 + 0.12;
    const headW = st.measure(S.decides, { font: st.theme.fonts.body, size: small, bold: true }) * 1.12 + 0.1;
    const rw = tw - 2 * pad - headW - 0.2; // o título da etiqueta fica à esquerda do texto
    const ruleHead = st.need(S.decides, headW, { size: small, bold: true }).h;
    const discs = M.id === 'read' ? [0.84, 0.66, 0] : [1.05, 0.84, 0];
    const measureAll = (size, disc) => {
      const side = (i) => (pics[i] && disc ? disc + 0.25 : 0);
      const need = (item, w) => (item.label ? st.need(item.label, w, { size, bold: true }).h + (item.text ? 0.06 : 0) : 0) + (item.text ? st.need(item.text, w, { size }).h : 0);
      const word = (item, w) => `${item.label || ''} ${item.text || ''}`.split(/\s+/).every((t) => st.measure(t, { font: st.theme.fonts.body, size, bold: true }) <= w * 0.94);
      const bw = box.w - 2 * pad - side(0);
      const band = Math.max(side(0) ? disc : 0, need(concept, bw)) + 2 * 0.18;
      const inner = [1, 2].map((i) => cw - 2 * pad - side(i));
      const panel = headH + 0.16 + 0.2 + 0.24 + Math.max(...shown.map((item, k) => Math.max(side(k + 1) ? disc : 0, need(item, inner[k]))));
      const foot = rule ? 0.24 + 0.3 + Math.max(ruleHead, need(rule, rw)) + 0.02 : 0;
      const fits = word(concept, bw) && shown.every((item, k) => word(item, inner[k])) && (!rule || word(rule, rw)) && band + 0.2 + panel + foot <= box.h;
      return { size, disc, side, need, band, bw, inner, panel, foot, fits };
    };
    let best = null;
    const floor = M.figure || M.body.min;
    for (const disc of discs) for (let size = M.body.max; size >= floor; size -= 1) {
      const tried = measureAll(size, disc);
      if (tried.fits) { if (!best || size >= best.size + 2) best = tried; break; }
    }
    if (!best) return false;
    const { size, disc, side, need, band, bw, inner, foot } = best;
    // A sobra vai para os painéis, até um limite; o resto fica embaixo.
    const panel = Math.min(best.panel + 0.7, box.h - band - 0.2 - foot);
    const put = (item, x, y, w, h, o) => idea(st, item, x, y, w, h, { size, need: (it) => need(it, w) }, o);

    st.group = 0;
    const ground = st.rect(box.x, box.y, box.w, band, C.panel);
    const nameOf = (item, i) => [saidByHeader(item.label) ? '' : item.label, item.text].filter(Boolean).join(': ') || String(i);
    ground.alt = `${concept.label || concept.text}. ${S.is}: ${nameOf(cases[0], 1)} ${S.isNot}: ${nameOf(cases[1], 2)}`;
    if (side(0)) st.badge(pics[0], box.x + pad, box.y + (band - disc) / 2, disc, true);
    put(concept, box.x + pad + side(0), box.y + 0.18, bw, band - 0.36, { bg: C.panel, valign: 'middle', strong: true });

    const y = box.y + band + 0.2;
    const seal = (x, yes) => {
      const at = x + cw - pad - sealW - headH - 0.12;
      const color = yes ? C.accent : C.ink;
      st.ellipse(at, y + 0.16, headH, headH, color);
      if (!yes) st.ellipse(at + 0.03, y + 0.19, headH - 0.06, headH - 0.06, C.bg); // anel: disco dentro de disco
      const s = headH * 0.5;
      st.path(yes ? 'M4 13L10 19L20 6' : 'M5 5L19 19M19 5L5 19', at + (headH - s) / 2, y + 0.16 + (headH - s) / 2, s, s, { vb: [24, 24], line: yes ? C.onAccent : C.ink, lineW: M.id === 'read' ? 2.75 : 3.5 });
      st.text(yes ? S.is : S.isNot, at + headH + 0.12, y + 0.16, sealW, headH, { role: 'label', size: small, min: M.label.min, bold: true, color: contrast(color, C.bg) >= 4.5 ? color : C.ink, valign: 'middle' });
    };
    shown.forEach((item, k) => {
      const x = box.x + k * (cw + gap);
      st.group = k + 1;
      Object.assign(st.rect(x, y, cw, panel, C.bg), k ? { line: C.neutrals[0], lineW: 1.75, dash: 'dash' } : { line: C.accent, lineW: 2.5 });
      st.text(k ? S.alike : S.example, x + pad, y + 0.16, cw - 2 * pad - sealW - headH - 0.3, headH, { role: 'label', size: small, min: M.label.min, color: C.muted, valign: 'middle' });
      const inY = y + 0.16 + headH + 0.2;
      const room = panel - headH - 0.16 - 0.2 - 0.24;
      if (side(k + 1)) st.badge(pics[k + 1], x + pad, inY, disc);
      put(item, x + pad + side(k + 1), inY, inner[k], room, side(k + 1) && need(item, inner[k]) < disc ? { valign: 'middle' } : {});
      if (!k) seal(x, true);
    });
    st.group = 3;
    seal(box.x + cw + gap, false);
    if (rule) {
      const ty = y + panel + 0.24;
      const th = foot - 0.24;
      const tx = box.x + (box.w - tw) / 2;
      const mid = ty + th / 2;
      for (const [px, edge] of [[box.x + cw * 0.14, tx], [box.x + box.w - cw * 0.14, tx + tw]]) {
        st.line(px, y + panel, 0, mid - y - panel, C.neutrals[0], 2);
        st.line(Math.min(px, edge), mid, Math.abs(edge - px), 0, C.neutrals[0], 2);
      }
      st.rect(tx, ty, tw, th, C.panel);
      st.text(S.decides, tx + pad, ty + 0.14, headW, th - 0.28, { role: 'label', size: small, min: M.label.min, bold: true, color: contrast(C.accent, C.panel) >= 4.5 ? C.accent : C.ink, bg: C.panel, valign: 'middle' });
      put(rule, tx + pad + headW + 0.2, ty + 0.15, rw, th - 0.3, { bg: C.panel, valign: 'middle' });
    }
    return true;
  },
};

Object.assign(DRAW, moreForms({ fitText, roomy, idea, shapeAt, curve, arrowHead, discOf, iconOf }));

/** Ciclo e mapa: as ideias em volta de um centro, com o texto para fora. */
function around(st, items, box, { icons, accent }, loop) {
  const { C } = st;
  const n = items.length;
  const disc = discOf(st) * (n > 4 ? 0.9 : 1);
  const right = Math.ceil(n / 2);
  const spread = { 1: [0], 2: loop ? [-0.8, 0.8] : [-0.72, 0.72], 3: [-0.98, 0, 0.98] };
  // No ciclo a ordem segue o relógio; no mapa, os dois lados se leem de cima para baixo.
  const left = loop ? [...spread[n - right]].reverse() : spread[n - right];
  const angles = [...spread[right], ...left.map((a) => Math.PI - a)];
  const h = Math.min(box.h, 4.9);
  const ry = loop ? h / 2 - 0.1 : ((h - disc) / 2 / Math.sin(right === 3 ? 0.98 : 0.72)) * 0.98;
  const rx = Math.min(ry, 2.3);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const reach = disc * 1.35 + 0.65; // do centro à coluna de ideias do mapa
  const nodes = angles.map((a) => [cx + (loop ? rx * Math.cos(a) : Math.sign(Math.cos(a)) * (reach + 0.45 * Math.abs(Math.cos(a)))), cy + ry * Math.sin(a)]);
  const edge = Math.min(...nodes.slice(0, right).map((p) => p[0])) + disc / 2 + 0.25;
  const wide = nodes.map(([x], i) => (i < right ? box.x + box.w - x - disc / 2 - 0.25 : x - disc / 2 - 0.25 - box.x));
  if (edge > box.x + box.w - 2) return false;
  const w = Math.min(...wide);
  const rowOf = (i) => (i < right ? right : n - right);
  const fit = fitText(st, items, w, items.map((_, i) => box.h / rowOf(i) - 0.15));
  if (!fit) return false;
  const line = C.neutrals[0];
  if (!loop) {
    const hub = disc * 1.7;
    st.group = -1;
    // Sem assunto reconhecido no título, o centro fica com a lâmpada: "a ideia".
    const id = [iconFor(st.slide.title), iconFor(st.slide.kicker), 'lightbulb'].find((x) => x && !icons.some((icon) => icon.id === x)) || 'lightbulb';
    st.badge(iconOf(id), cx - hub / 2, cy - hub / 2, hub, true);
    nodes.forEach(([x, y], i) => {
      const side = i < right ? 1 : -1;
      st.group = i;
      const from = [cx + side * (hub / 2 + 0.06), cy + (y - cy) * 0.12];
      const to = [x - side * (disc / 2 + 0.06), y];
      const half = (to[0] - from[0]) / 2;
      curve(st, from, [from[0] + half, from[1]], [to[0] - half, to[1]], to, line, 2.25);
    });
  } else {
    // Arcos do círculo entre uma ideia e a seguinte; o último volta à primeira.
    const step = (a) => ((a + Math.PI * 4) % (Math.PI * 2));
    angles.forEach((a, i) => {
      const next = angles[(i + 1) % n];
      const turn = step(next - a) || Math.PI * 2;
      const trim = (disc / 2 + 0.14) / ((rx + ry) / 2);
      const [p, q] = [a + trim, a + turn - trim - 0.05];
      const k = (4 / 3) * Math.tan((q - p) / 4);
      const on = (t) => [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
      const slope = (t) => [-rx * Math.sin(t), ry * Math.cos(t)];
      const [from, to, u, v] = [on(p), on(q), slope(p), slope(q)];
      st.group = Math.min(i + 1, n - 1);
      curve(st, from, [from[0] + k * u[0], from[1] + k * u[1]], [to[0] - k * v[0], to[1] - k * v[1]], to, line, 2.25);
      arrowHead(st, to[0], to[1], Math.atan2(v[1], v[0]), 0.13, line);
    });
  }
  nodes.forEach(([x, y], i) => {
    const onRight = i < right;
    const rowH = box.h / rowOf(i) - 0.15;
    const top = Math.min(Math.max(y - rowH / 2, box.y), box.y + box.h - rowH);
    st.group = i;
    st.badge(icons[i], x - disc / 2, y - disc / 2, disc, i === accent);
    const used = Math.min(rowH, fit.need(items[i]) + 0.05);
    const ty = Math.min(Math.max(y - used / 2, top), top + rowH - used);
    idea(st, items[i], onRight ? x + disc / 2 + 0.25 : x - disc / 2 - 0.25 - w, ty, w, used, fit, { align: onRight ? undefined : 'right' });
  });
  return true;
}

/** Funil e pirâmide: fatias empilhadas à esquerda, cada uma com o seu texto na mesma altura. */
function stack(st, items, box, { icons, accent }, width, up = false) {
  const { C } = st;
  const n = items.length;
  const gap = 0.07;
  const h = (box.h - gap * (n - 1)) / n;
  const [w, fit] = roomy(st, [Math.min(5, box.w * 0.42), 3.6], (v) => fitText(st, items, box.w - v - 0.75, h - 0.1));
  const cx = box.x + w / 2;
  const tx = box.x + w + 0.75;
  const tw = box.x + box.w - tx;
  if (!fit) return false;
  items.forEach((item, i) => {
    const row = up ? n - 1 - i : i; // da base ao topo, a primeira ideia sustenta as outras
    const y = box.y + row * (h + gap);
    const [a, b] = [width(row / n) * w, width((row + 1) / n) * w];
    const strong = accent >= 0 ? i === accent : width(1) < 1 ? row === n - 1 : row === 0;
    const fill = strong ? C.accent : mix(C.accent, C.bg, st.theme.dark ? 0.2 + (0.18 * row) / n : 0.14 + (0.16 * row) / n);
    st.group = i;
    shapeAt(st, [...(a > 0.02 ? [[cx - a / 2, y], [cx + a / 2, y]] : [[cx, y]]), [cx + b / 2, y + h], [cx - b / 2, y + h]], fill);
    // Na ponta da pirâmide o ícone desce para onde a fatia tem largura.
    const tip = a < 0.02;
    const size = Math.min(h * (tip ? 0.4 : 0.56), 0.72, (tip ? b * 0.42 : Math.min(a, b) * 0.6));
    st.icon(icons[i], cx - size / 2, tip ? y + h * 0.93 - size : y + (h - size) / 2, size, strong ? C.onAccent : contrast(C.accent, fill) >= 3 ? C.accent : C.ink, fill);
    const edge = cx + (a + b) / 4;
    st.line(edge + 0.08, y + h / 2, tx - 0.15 - edge - 0.08, 0, C.neutrals[0], 1);
    idea(st, item, tx, y, tw, h, fit, { valign: 'middle', strong });
  });
  return true;
}

// ---------------------------------------------------------------- capa e divisória

/** Figura grande no espaço que o texto deixou livre. Sem espaço ou sem assunto claro, a página fica como está. */
export function placeArt(st, title) {
  const { slide, scene, theme, deck } = st;
  if (!st.figures || slide.visual?.form === 'lista' || slide.media) return;
  const chosen = slide.visual?.icons?.[0];
  const id = (chosen && PATHS[chosen] && chosen) || iconFor(title) || iconFor(slide.kicker, deck.subtitle, ...(scene.type === 'cover' ? deck.slides.slice(1, 6).map((s) => s.title) : []));
  if (!id) return;
  const texts = scene.elements.filter((e) => e.kind === 'text').map((el) => {
    const wide = Math.max(...el.paras.map((p) => p.runs.reduce((n, r) => n + st.measure(r.text, { font: el.font, size: el.size, bold: r.run?.bold ?? el.bold }), 0)));
    const [top, end] = span(el, 'y');
    return { x: el.x, y: top - 0.1, r: el.x + Math.min(el.w, wide) + 0.3, b: end + 0.1 };
  });
  const fields = scene.elements.filter((e) => e.kind === 'shape' && e.shape === 'rect');
  const under = (x, y) => fields.findLast((f) => x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h) || null;
  for (const size of [3.4, 2.8, 2.2, 1.7]) {
    for (const [x, y] of [[12.6 - size, 0.7], [12.6 - size, 6.8 - size], [12.6 - size, 3.75 - size / 2]]) {
      if (texts.some((t) => x < t.r && x + size > t.x && y < t.b && y + size > t.y)) continue;
      const spots = [[x, y], [x + size, y], [x, y + size], [x + size, y + size]].map((p) => under(...p));
      if (new Set(spots).size > 1) continue;
      const bg = spots[0]?.fill || scene.bg;
      const color = contrast(theme.colors.accent, bg) >= 3 ? theme.colors.accent : contrast(theme.colors.onAccentSoft, bg) >= 2 ? theme.colors.onAccentSoft : theme.colors.ink;
      st.ellipse(x, y, size, size, mix(color, bg, 0.13));
      const icon = iconOf(id);
      st.path(icon.d, x + size * 0.23, y + size * 0.23, size * 0.54, size * 0.54, { vb: [24, 24], line: color, lineW: size * 2, icon: icon.name });
      return;
    }
  }
}
