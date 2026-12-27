// Figuras dos slides: escolhe o ícone pelo assunto e desenha as ideias como cartões, trilha, ciclo, funil, pirâmide, degraus ou mapa.
// Só entra a figura em que o texto cabe inteiro; senão, vale a forma seguinte, até a lista comum. Módulo puro.
import { mix, contrast } from './config.js';
import { span } from './beats.js';
import { ICONS } from './icon-words.js';
import { PATHS } from '../vendor/icones.js';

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

function candidates(st, items) {
  const { slide } = st;
  const labelled = items.every((i) => i.label);
  const short = items.every((i) => `${i.label} ${i.text}`.split(/\s+/).length <= 16);
  const out = [];
  // Lista partida em dois slides: metade de um ciclo não é um ciclo.
  const whole = !/\(\d+\D+\d+\)$/.test(String(slide.title).trim());
  if (labelled && whole) {
    if (said(st, items, /\bciclo|\bcycle|retroaliment|melhoria continua|pdca/)) out.push('ciclo');
    if (said(st, items, /\bfunil|\bfunnel|triagem|embudo/)) out.push('funil');
    if (said(st, items, /piramide|pyramid|hierarqu|hierarch|jerarqu/)) out.push(...pyramidOrder(items));
    if (!falling(items) && said(st, items, /maturidade|evolucao|degrau|maturity|escalada/)) out.push('degraus');
    if (items.length === 2 && said(st, items, /\bantes\b|\bdepois\b|\bbefore\b|\bafter\b|\bhoje\b|\bfuturo\b|\bde\b.*\bpara\b.*/) && said({ slide: {} }, items, /antes|hoje|before|today|atual/)) out.push('virada');
  }
  const steps = labelled && whole && STEPS.test(plain(slide.title).trim()) && !NOT_STEPS.test(plain([slide.title, ...items.map((i) => i.label)].join(' ')));
  if (slide.type === 'process' || steps) out.push('trilha');
  if (slide.type === 'blocks' && labelled && !steps) {
    // Facetas de um mesmo tema: cartões e mapa se revezam para o baralho não repetir a mesma página.
    st.shared.turns = (st.shared.turns || 0) + 1;
    out.push(...(short && st.shared.turns % 2 === 0 ? ['mapa', 'cartoes'] : ['cartoes']));
  }
  return [...out, 'icones'];
}

/** Desenha as ideias numa figura. Devolve a forma usada, ou null se ficou a lista comum. */
export function drawFigure(st, items, box, tools) {
  const { slide } = st;
  const wanted = slide.visual?.form;
  if (wanted === 'lista' || (!wanted && !st.figures)) return null;
  const icons = itemIcons(st, items);
  const list = [...(wanted && DRAW[wanted] ? [wanted] : []), ...candidates(st, items)];
  const { elements } = st.scene;
  for (const form of list) {
    const { min, max } = FORMS[form];
    if (items.length < min || items.length > max) continue;
    const from = elements.length;
    const accent = tools.mentioned(slide.title, items.map((i) => i.label));
    const fits = DRAW[form](st, items, box, { icons, accent, ...tools }) !== false;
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
  const size = st.bodySize(test);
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
};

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
