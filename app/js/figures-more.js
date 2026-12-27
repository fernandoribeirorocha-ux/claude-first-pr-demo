// Figuras de números na frase, círculos concêntricos, régua, ponte, engrenagens, balança e decisão.
// Mesmo contrato das outras: devolve false se o texto não cabe, e quem chama tenta a forma seguinte. Módulo puro.
import { mix, contrast } from './config.js';
import { measureOf } from './measures.js';

const tau = Math.PI * 2;
const at = (...p) => p.map((v) => Math.round(v * 100) / 100).join(' ');

/** Círculo em quatro curvas; ao contrário, abre um furo no que vier antes no mesmo desenho. */
function circle(cx, cy, r, hole = false) {
  const c = r * 0.5523;
  const s = hole ? -1 : 1;
  return `M${at(cx + r, cy)}C${at(cx + r, cy + s * c)} ${at(cx + c, cy + s * r)} ${at(cx, cy + s * r)}C${at(cx - c, cy + s * r)} ${at(cx - r, cy + s * c)} ${at(cx - r, cy)}`
    + `C${at(cx - r, cy - s * c)} ${at(cx - c, cy - s * r)} ${at(cx, cy - s * r)}C${at(cx + c, cy - s * r)} ${at(cx + r, cy - s * c)} ${at(cx + r, cy)}Z`;
}

const on = (C, fill) => (contrast(C.onAccent, fill) >= 3 ? C.onAccent : contrast(C.accent, fill) >= 3 ? C.accent : C.ink);

export const moreForms = ({ fitText, roomy, idea, shapeAt, curve, arrowHead, discOf, iconOf }) => ({
  medidas(st, items, box, { icons, accent }) {
    const { C, M } = st;
    const lang = st.deck.lang;
    const found = items.map((i) => measureOf([i.label, i.text].filter(Boolean).join(': '), lang));
    if (!found.some(Boolean)) return false;
    const disc = M.id === 'live' ? 0.8 : 0.56;
    const left = disc + 0.28;
    const mini = M.id === 'live' ? 4.2 : 3.9;
    const gap = 0.45;
    const pad = 0.17;
    const bar = M.id === 'live' ? 0.36 : 0.25;
    const wide = found.map((f) => box.w - left - (f ? mini + gap : 0));
    const mark = (s) => Math.max(M.label.min, Math.min(s, M.label.size + 2));
    const need = (s) => items.map((item, i) => Math.max(disc, found[i] ? found[i].values.length * (Math.max(bar, st.need('0', 2, { size: mark(s), bold: true }).h) + 0.05) : 0,
      (item.label ? st.need(item.label, wide[i], { size: s, bold: true }).h + (item.text ? 0.05 : 0) : 0) + (item.text ? st.need(item.text, wide[i], { size: s }).h : 0)));
    const sum = (s) => need(s).reduce((a, b) => a + b, 0) + 2 * pad * (items.length - 1) + 0.05;
    const size = st.bodySize((s) => sum(s) <= box.h);
    if (sum(size) > box.h) return false;
    const spare = Math.min(0.4, (box.h - sum(size)) / items.length);
    const small = mark(size);
    const fit = { size, need: (item) => (item.label ? st.need(item.label, wide[0], { size, bold: true }).h + (item.text ? 0.05 : 0) : 0) + (item.text ? st.need(item.text, wide[0], { size }).h : 0) };
    // Uma só coluna de números: as barras começam e terminam no mesmo lugar em todas as linhas.
    const tag = Math.max(...found.filter(Boolean).flatMap((f) => f.values.map((v) => st.measure(v.text, { font: st.theme.fonts.body, size: small, bold: true })))) * 1.08 + 0.12;
    const track = mini - tag - 0.1;
    if (track < 1.2) return false;
    const x0 = box.x + box.w - mini;
    let y = box.y;
    need(size).forEach((n, i) => {
      const h = n + spare;
      st.group = i;
      if (i) st.line(box.x, y - pad, box.w, 0, C.rule);
      st.badge(icons[i], box.x, y + (h - disc) / 2, disc, i === accent);
      const own = { ...fit, need: (item) => (item.label ? st.need(item.label, wide[i], { size, bold: true }).h + (item.text ? 0.05 : 0) : 0) + (item.text ? st.need(item.text, wide[i], { size }).h : 0) };
      idea(st, items[i], box.x + left, y, wide[i], h, own, { valign: 'middle' });
      const f = found[i];
      if (f) {
        const line = Math.max(bar, st.need('0', 2, { size: small, bold: true }).h) + 0.05;
        const top = y + (h - line * f.values.length) / 2;
        // De um valor a outro, o de chegada leva a cor; lado a lado, o que a frase diz primeiro.
        const strong = f.kind === 'mudanca' ? 1 : 0;
        f.values.forEach((v, k) => {
          const by = top + k * line + (line - bar) / 2;
          if (f.kind === 'parte') st.rect(x0, by, track, bar, mix(C.accent, C.bg, st.theme.dark ? 0.24 : 0.14));
          st.rect(x0, by, Math.max(0.03, track * v.share), bar, k === strong ? C.accent : C.neutrals[0]);
          st.text(v.text, x0 + (f.kind === 'parte' ? track : track * v.share) + 0.1, top + k * line, tag, line, { role: 'label', size: small, min: M.label.min, bold: true, color: k === strong ? (contrast(C.accent, C.bg) >= 4.5 ? C.accent : C.ink) : C.text, valign: 'middle' });
        });
      }
      y += h + 2 * pad;
    });
    return true;
  },

  camadas(st, items, box, { icons, accent }) {
    const { C } = st;
    const n = items.length;
    const h = Math.min(box.h, 5);
    const row = h / n;
    const fit = fitText(st, items, box.w - h - 0.9, row - 0.14);
    if (!fit) return false;
    const cx = box.x + h / 2;
    const floor = box.y + h; // os círculos se apoiam no mesmo ponto: cada faixa de cima fica livre para o seu desenho
    const tx = box.x + h + 0.9;
    items.forEach((item, i) => {
      const r = (row * (i + 1)) / 2;
      const inner = (row * i) / 2;
      const fill = mix(C.accent, C.bg, i ? (st.theme.dark ? 0.62 : 0.5) - (0.36 * (i - 1)) / Math.max(1, n - 2) : 1);
      const top = floor - 2 * r;
      st.group = i;
      const d = circle(r * 100, r * 100, r * 100) + (i ? circle(r * 100, (2 * r - inner) * 100, inner * 100, true) : '');
      st.path(d, cx - r, top, 2 * r, 2 * r, { fill });
      const icon = Math.min(row * 0.5, 0.62);
      const mid = top + row / 2;
      st.icon(icons[i], cx - icon / 2, mid - icon / 2, icon, on(C, fill), fill);
      const edge = cx + Math.sqrt(Math.max(0, r * r - (mid - (floor - r)) ** 2));
      st.line(edge + 0.08, mid, tx - 0.15 - edge - 0.08, 0, C.neutrals[0], 1);
      idea(st, item, tx, top, box.x + box.w - tx, row, fit, { valign: 'middle', strong: accent >= 0 ? i === accent : i === 0 });
    });
    return true;
  },

  espectro(st, items, box, { icons, accent }) {
    const { C } = st;
    const n = items.length;
    const cw = box.w / n;
    const bar = 0.34;
    const [disc, fit] = roomy(st, [1.4, 1.15, discOf(st)], (d) => fitText(st, items, cw - 0.3, box.h - d - bar - 0.65));
    if (!fit) return false;
    const tall = Math.max(...items.map((i) => fit.need(i)));
    const top = box.y + Math.max(0, box.h - disc - bar - 0.65 - tall) * 0.3;
    const y = top + disc + 0.2;
    items.forEach((item, i) => {
      const x = box.x + i * cw;
      const fill = mix(C.accent, C.bg, 0.2 + (0.8 * i) / (n - 1));
      st.group = i;
      // As pontas viram setas: a régua continua para os dois lados.
      const [a, b] = [x + (i ? 0 : 0.22), x + cw - (i === n - 1 ? 0.22 : 0)];
      shapeAt(st, [[a, y], [b, y], ...(i === n - 1 ? [[b + 0.22, y + bar / 2]] : []), [b, y + bar], [a, y + bar], ...(i ? [] : [[a - 0.22, y + bar / 2]])], fill);
      st.badge(icons[i], x + (cw - disc) / 2, top, disc, i === accent);
      idea(st, item, x + 0.15, y + bar + 0.25, cw - 0.3, tall + 0.08, fit, { align: 'center', strong: i === accent });
    });
    return true;
  },

  ponte(st, items, box, { icons }) {
    const { C } = st;
    const n = items.length;
    const gap = 0.25;
    const cw = (box.w - gap * (n - 1)) / n;
    const disc = discOf(st);
    const [h, fit] = roomy(st, [2.9, 2.5, 2.2], (v) => fitText(st, items, cw - 0.1, box.h - v - 0.25));
    if (!fit) return false;
    const deck = box.y + h - 0.95;
    const base = box.y + h;
    const x = (i) => box.x + i * (cw + gap);
    items.forEach((item, i) => {
      const end = i === 0 || i === n - 1;
      const fill = i === n - 1 ? C.accent : C.neutrals[0];
      const mid = x(i) + cw / 2;
      st.group = i;
      if (end) shapeAt(st, i ? [[x(i), deck], [x(i) + cw, deck], [x(i) + cw, base], [x(i) + 0.45, base]] : [[x(i), deck], [x(i) + cw, deck], [x(i) + cw - 0.45, base], [x(i), base]], fill);
      else {
        // Cada passo é um vão: a tábua, o arco que a sustenta e o pilar.
        st.rect(x(i) - gap, deck, cw + gap + (i === n - 2 ? gap : 0), 0.12, mix(C.accent, C.bg, 0.55));
        curve(st, [x(i) - gap + 0.05, base - 0.05], [x(i) + cw * 0.2, deck + 0.1], [x(i) + cw * 0.8, deck + 0.1], [x(i) + cw + (i === n - 2 ? gap : 0) - 0.05, base - 0.05], mix(C.accent, C.bg, 0.55), 3);
      }
      st.badge(icons[i], mid - disc / 2, deck - disc - 0.1, disc, i === n - 1);
      idea(st, item, x(i), base + 0.2, cw - 0.1, box.y + box.h - base - 0.2, fit, { strong: i === n - 1 });
    });
    return true;
  },

  engrenagens(st, items, box, { icons, accent }) {
    const { C } = st;
    const n = items.length;
    const teeth = 12;
    const h = Math.min(box.h, 5);
    // Centros em zigue-zague, à distância exata de dois raios: os dentes de uma entram nos vãos da outra.
    const r = h / (2.36 + 1.75 * (n - 1));
    const dy = 1.75 * r;
    const dx = Math.sqrt(4 * r * r - dy * dy);
    const w = 2 * r * 1.18 + dx;
    const tx = box.x + w + 0.7;
    const row = Math.min(box.h / n, dy + 0.2);
    const fit = fitText(st, items, box.x + box.w - tx, Math.min(dy, box.h / n) - 0.12);
    if (!fit) return false;
    const spot = (i) => [box.x + r * 1.18 + (i % 2) * dx, box.y + r * 1.18 + i * dy];
    const pitch = tau / teeth;
    let phase = 0;
    items.forEach((item, i) => {
      const [cx, cy] = spot(i);
      if (i) {
        const [px, py] = spot(i - 1);
        const angle = Math.atan2(cy - py, cx - px);
        phase = angle + Math.PI + pitch / 2 + (angle - phase);
      }
      const points = Array.from({ length: teeth }, (_, k) => [[-0.27, 0.87], [-0.15, 1.13], [0.15, 1.13], [0.27, 0.87]].map(([a, d]) => [cx + r * d * Math.cos(phase + (k + a) * pitch), cy + r * d * Math.sin(phase + (k + a) * pitch)])).flat();
      const strong = i === (accent >= 0 ? accent : 0);
      const fill = strong ? C.accent : mix(C.accent, C.bg, st.theme.dark ? 0.42 : 0.3);
      st.group = i;
      shapeAt(st, points, fill);
      st.ellipse(cx - r * 0.6, cy - r * 0.6, r * 1.2, r * 1.2, C.bg);
      const icon = r * 0.72;
      st.icon(icons[i], cx - icon / 2, cy - icon / 2, icon, contrast(C.accent, C.bg) >= 3 ? C.accent : C.ink, C.bg);
      const y = Math.min(Math.max(cy - row / 2, box.y), box.y + box.h - row);
      const edge = cx + r * 1.18;
      st.line(edge + 0.06, cy, Math.max(0.05, tx - 0.15 - edge - 0.06), 0, C.neutrals[0], 1);
      const used = fit.need(item) + 0.05;
      idea(st, item, tx, Math.min(Math.max(cy - used / 2, box.y), Math.max(box.y, y + row - used)), box.x + box.w - tx, used, fit, { strong });
    });
    return true;
  },

  balanca(st, items, box, { icons }) {
    const { C } = st;
    const cw = (box.w - 1.2) / 2;
    const disc = discOf(st) * 1.15;
    const [h, fit] = roomy(st, [3.2, 2.8, 2.4], (v) => fitText(st, items, cw, box.h - v - 0.25));
    if (!fit) return false;
    const cx = box.x + box.w / 2;
    const beam = box.y + 0.22;
    const line = C.neutrals[0];
    const base = box.y + h;
    const centers = [box.x + cw / 2, box.x + box.w - cw / 2];
    st.group = 0;
    // Braço na horizontal: a figura não diz qual lado pesa mais.
    st.rect(cx - 0.06, beam, 0.12, h - 0.4, line);
    shapeAt(st, [[cx - 0.3, base - 0.2], [cx + 0.3, base - 0.2], [cx + 0.8, base], [cx - 0.8, base]], line);
    st.rect(centers[0], beam - 0.05, centers[1] - centers[0], 0.1, line);
    st.ellipse(cx - 0.17, beam - 0.17, 0.34, 0.34, C.accent);
    items.forEach((item, i) => {
      const x = centers[i];
      const pan = base - 0.55;
      st.group = i;
      st.line(x - 1.05, pan, 2.1, 0, line, 1.5);
      curve(st, [x, beam], [x - 0.35, beam + (pan - beam) / 3], [x - 0.7, beam + ((pan - beam) * 2) / 3], [x - 1.05, pan], line, 1.5);
      curve(st, [x, beam], [x + 0.35, beam + (pan - beam) / 3], [x + 0.7, beam + ((pan - beam) * 2) / 3], [x + 1.05, pan], line, 1.5);
      shapeAt(st, [[x - 1.15, pan], [x + 1.15, pan], [x + 0.75, pan + 0.32], [x - 0.75, pan + 0.32]], i ? C.accent : mix(C.accent, C.bg, 0.5));
      st.badge(icons[i], x - disc / 2, pan - disc - 0.06, disc, i === 1);
      idea(st, item, x - cw / 2, base + 0.2, cw, box.y + box.h - base - 0.2, fit, { align: 'center' });
    });
    return true;
  },

  decisao(st, items, box, { icons }) {
    const { C, M } = st;
    const [ask, ...answers] = items;
    const n = answers.length;
    const gap = 0.4;
    const cw = (box.w - gap * (n - 1)) / n;
    const pad = 0.28;
    const mark = discOf(st) * 1.45;
    const askW = Math.min(box.w - mark - 0.4, 8.4);
    const size = st.bodySize((s) => st.need([ask.label, ask.text].filter(Boolean).join(' '), askW, { size: s, bold: true }).h <= mark, { max: M.body.max + 2 });
    const branch = 0.75;
    const top = box.y + mark + branch;
    const disc = discOf(st);
    const fit = fitText(st, answers, cw - 2 * pad - disc - 0.25, box.y + box.h - top - 2 * pad);
    if (!fit) return false;
    const x0 = box.x + mark / 2;
    const cy = box.y + mark / 2;
    st.group = 0;
    shapeAt(st, [[x0, box.y], [box.x + mark, cy], [x0, box.y + mark], [box.x, cy]], C.accent);
    st.icon({ name: '?' }, x0 - mark * 0.2, cy - mark * 0.2, mark * 0.4, C.onAccent, C.accent);
    if (ask.label && ask.text) {
      const lh = st.need(ask.label, askW, { size, bold: true }).h;
      const th = st.need(ask.text, askW, { size }).h;
      if (lh + th > mark + 0.05) return false;
      st.text(ask.label, box.x + mark + 0.35, cy - (lh + th) / 2, askW, lh, { size, bold: true, color: C.ink });
      st.text(ask.text, box.x + mark + 0.35, cy - (lh + th) / 2 + lh, askW, th, { size });
    } else st.text(ask.label || ask.text, box.x + mark + 0.35, box.y, askW, mark, { size, bold: true, color: C.ink, valign: 'middle' });
    const h = Math.min(box.y + box.h - top, 2 * pad + Math.max(disc, ...answers.map((a) => fit.need(a))) + 0.1);
    answers.forEach((item, i) => {
      const x = box.x + i * (cw + gap);
      const cx = i ? x + cw / 2 : x0;
      const y = box.y + mark + branch * 0.4;
      st.group = i + 1;
      // O primeiro ramo desce direto da pergunta; os outros saem da mesma linha.
      if (!i) st.line(x0, box.y + mark, 0, top - box.y - mark - 0.12, C.neutrals[0], 2);
      else {
        const from = i === 1 ? x0 : box.x + (i - 1) * (cw + gap) + cw / 2;
        st.line(from, y, cx - from, 0, C.neutrals[0], 2);
        st.line(cx, y, 0, top - y - 0.12, C.neutrals[0], 2);
      }
      arrowHead(st, cx, top - 0.13, Math.PI / 2, 0.11, C.neutrals[0]);
      st.rect(x, top, cw, h, C.panel);
      const sign = st.slide.visual?.icons ? null : /^\s*(sim|yes|s[ií])\b/i.test(item.label) ? 'circle-check' : /^\s*(n[aã]o|no)\b/i.test(item.label) ? 'circle-x' : null;
      st.badge((sign && iconOf(sign)) || icons[i + 1], x + pad, top + pad, disc, i === 0);
      idea(st, item, x + pad + disc + 0.25, top + pad, cw - 2 * pad - disc - 0.25, h - 2 * pad, fit, { bg: C.panel, strong: true });
    });
    return true;
  },
});

const YES_NO = /^(sim|nao|yes|no|si|se|if|caso|quando)\b/;
/** Formas novas que o próprio texto pede. title e names já vêm sem acento e em minúsculas. */
export function moreCues(title, items, names) {
  const out = [];
  const last = names.at(-1);
  if (/\?/.test(`${items[0].label} ${items[0].text}`) && items.length >= 3 && names.slice(1).every((n) => YES_NO.test(n))) out.push('decisao');
  if (/concentric|\bcebola\b|\bonion\b/.test(title) || (/^(micro|onto)s?sistema|^microsystem/.test(names[0]) && /^(macro|crono)s?sistema|^(macro|chrono)system/.test(last))) out.push('camadas');
  if (/\b(espectro|spectrum|continuum|gradiente)\b/.test(title) || (/\babsolut/.test(names[0]) && names.slice(1).some((n) => /\brelativ|independen/.test(n)))) out.push('espectro');
  if (items.length >= 3 && /^(hoje|situacao atual|estado atual|onde estamos|as is|today|current state|hoy)\b/.test(names[0]) && /^(objetivo|futuro|meta|destino|situacao futura|estado futuro|onde queremos chegar|to be|goal|future state)\b/.test(last)) out.push('ponte');
  if (/engrenage|\bgears\b|\bengranaje/.test(title)) out.push('engrenagens');
  if (items.length === 2 && (/\bpros e contras\b|\bpros and cons\b|\btrade ?-?off|\bdilema\b|\bbalanca\b/.test(title) || (/^(pros|vantagens|beneficios|a favor)\b/.test(names[0]) && /^(contras|desvantagens|custos|riscos|contra)\b/.test(names[1])))) out.push('balanca');
  return out;
}
export const measured = (items, lang) => items.filter((i) => measureOf([i.label, i.text].filter(Boolean).join(': '), lang)).length;
