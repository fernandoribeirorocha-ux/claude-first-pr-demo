// Desenha uma Scene como SVG. Usa as mesmas medidas, quebras e área de plotagem gravadas
// no .pptx, para que a prévia mostre o arquivo e não uma aproximação.
import { SLIDE, FONTS, contrast, isBleed } from './config.js';
import { wrapText, approxMeasure, axisTicks, formatValue } from './layout.js';

const NS = 'http://www.w3.org/2000/svg';
const U = 100; // unidades do viewBox por polegada
const PT = U / 72;

// Com um pai que não é do DOM, a peça vira um objeto simples: é o que o filme anima no canvas.
function node(name, attrs = {}, parent = null, text = null) {
  if (parent && !parent.nodeType) {
    const piece = { tag: name, a: attrs, text, children: [] };
    parent.children.push(piece);
    return piece;
  }
  const el = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) el.setAttribute(key, typeof value === 'number' ? Number(value.toFixed(3)) : value);
  if (text !== null) el.textContent = text;
  parent?.append(el);
  return el;
}

const hex = (c) => `#${c}`;

function drawRun(parent, text, x, baseline, width, { font, size, bold, color }, part = {}) {
  if (!text.trim()) return;
  node('text', {
    x: x * U, y: baseline * U, 'font-family': FONTS[font]?.css, 'font-size': size * PT, 'font-weight': bold ? 700 : 400,
    fill: hex(color), style: 'white-space:pre',
    // Sem a fonte do Office no aparelho, o texto ocupa mesmo assim a largura medida.
    ...(text.length > 1 ? { textLength: width * U, lengthAdjust: 'spacingAndGlyphs' } : {}),
    ...part,
  }, parent, text);
}

function drawText(svg, el, measure) {
  const g = node('g', { 'data-role': el.role }, svg);
  const lines = wrapText(el, measure);
  const { line, ascent } = FONTS[el.font] || FONTS.Arial;
  const lh = (line * el.size) / 72;
  const gaps = lines.reduce((sum, l) => sum + (l.lastOfPara ? (el.paras[l.para].spaceAfter || 0) / 72 : 0), 0);
  const total = lines.length * lh + gaps;
  let y = el.y;
  if (el.valign === 'bottom') y = el.y + el.h - total;
  else if (el.valign === 'middle') y = el.y + (el.h - total) / 2;
  for (const [at, l] of lines.entries()) {
    const part = { 'data-line': at };
    const para = el.paras[l.para];
    const shift = para.align === 'right' ? el.w - l.w : para.align === 'center' ? (el.w - l.w) / 2 : 0;
    const baseline = y + (ascent * el.size) / 72;
    if (l.bullet) drawRun(g, '•', el.x, baseline, 0, { font: el.font, size: el.size, color: el.color }, part);
    for (const r of l.runs) {
      drawRun(g, r.text, el.x + shift + r.x, baseline, r.w, {
        font: el.font, size: el.size, bold: r.run.bold ?? el.bold, color: r.run.color || el.color,
      }, part);
    }
    y += lh + (l.lastOfPara ? (para.spaceAfter || 0) / 72 : 0);
  }
}

const readPath = (d) => [...d.matchAll(/([MLCZ])([^MLCZ]*)/g)].map(([, op, v]) => [op, ...(v.trim() ? v.trim().split(/[\s,]+/).map(Number) : [])]);
const placePath = (el) => readPath(el.d).map(([op, ...v]) => [op, ...v.map((n, i) => (i % 2 ? el.y + (n / el.vb[1]) * el.h : el.x + (n / el.vb[0]) * el.w) * U)]);
function subpaths(ops) {
  const out = [];
  for (const op of ops) if (op[0] === 'M' || !out.length) out.push([op]); else out.at(-1).push(op);
  return out;
}

function drawShape(svg, el) {
  const stroke = el.line ? { stroke: hex(el.line), 'stroke-width': (el.lineW || 0.75) * PT, ...(el.dash ? { 'stroke-dasharray': `${4 * PT} ${3 * PT}` } : {}) } : {};
  const fill = el.fill ? hex(el.fill) : 'none';
  if (el.shape === 'line') node('line', { x1: el.x * U, y1: el.y * U, x2: (el.x + el.w) * U, y2: (el.y + el.h) * U, ...stroke }, svg);
  else if (el.shape === 'path') {
    const ops = placePath(el);
    const write = (list) => list.map(([op, ...v]) => op + v.map((n) => Number(n.toFixed(2))).join(' ')).join('');
    if (el.fill) node('path', { d: write(ops), fill }, svg);
    if (el.line) for (const part of subpaths(ops)) node('path', { d: write(part), fill: 'none', ...stroke, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
  } else if (el.shape === 'ellipse') node('ellipse', { cx: (el.x + el.w / 2) * U, cy: (el.y + el.h / 2) * U, rx: (el.w / 2) * U, ry: (el.h / 2) * U, fill, ...stroke }, svg);
  else node('rect', { x: el.x * U, y: el.y * U, width: el.w * U, height: el.h * U, fill, ...stroke }, svg);
}

function drawTable(svg, el, measure) {
  const g = node('g', { 'data-role': 'table' }, svg);
  const { colors } = el;
  let y = el.y;
  [el.header, ...el.rows].forEach((row, r) => {
    const h = el.rowH[r];
    const strong = r === 0 || r - 1 === el.highlightRow;
    const line = node('g', { 'data-part': 'row', 'data-i': r }, g);
    if (r && r - 1 === el.highlightRow) node('rect', { x: el.x * U, y: y * U, width: el.w * U, height: h * U, fill: hex(colors.highlightBg), 'data-part': 'band' }, line);
    let x = el.x;
    row.forEach((text, c) => {
      const w = el.colW[c];
      drawText(line, {
        role: 'cell', x: x + el.padL[c], y, w: w - el.padL[c] - 0.1, h, valign: 'middle', font: el.font, size: el.size, bold: strong,
        color: r === 0 ? colors.head : strong ? colors.highlight : colors.text,
        paras: [{ runs: [{ text }], align: el.align[c] }],
      }, measure);
      x += w;
    });
    y += h;
    node('line', { x1: el.x * U, x2: (el.x + el.w) * U, y1: y * U, y2: y * U, stroke: hex(r ? colors.rule : colors.headRule), 'stroke-width': (r ? 0.5 : 1) * PT }, line);
  });
}

function drawChart(svg, el, measure) {
  const g = node('g', { 'data-role': 'chart', role: 'img', 'aria-label': el.alt }, svg);
  const { colors, plot, font, size } = el;
  const { categories, series } = el.data;
  const px = el.x + plot.x;
  const py = el.y + plot.y;
  const n = categories.length;
  const { line, ascent } = FONTS[font];
  const lh = (line * size) / 72;
  // Texto centrado em (x, y); anchor diz qual lado encosta em x.
  const put = (text, x, y, anchor, style = {}) => {
    const bold = Boolean(style.bold);
    const w = measure(text, { font, size, bold });
    const left = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
    drawRun(g, text, left, y - lh / 2 + (ascent * size) / 72, w, { font, size, bold, color: style.color || colors.text }, style.part);
  };
  const putWrapped = (text, x, y, width, anchor, centered, i) => {
    const lines = wrapText({ paras: [{ runs: [{ text }] }], font, size }, measure, width);
    const start = centered ? y - ((lines.length - 1) * lh) / 2 : y;
    lines.forEach((l, k) => put(l.runs.map((r) => r.text).join(''), x, start + k * lh, anchor, { color: colors.text, part: { 'data-part': 'cat', 'data-i': i } }));
  };
  // Nome e ordem de cada peça do gráfico, para o filme saber o que cresce, o que se traça e o que aparece depois.
  const part = (name, i = 0, s = 0) => ({ 'data-part': name, 'data-i': i, 'data-s': s });
  const style = (s, i) => el.labelStyle[`${s}:${i}`] && { ...el.labelStyle[`${s}:${i}`], part: part('value', i, s) };

  if (el.chartKind === 'pie') {
    const values = series[0].values.map((v) => v || 0);
    const total = values.reduce((a, b) => a + b, 0);
    const r = plot.w / 2;
    const cx = px + r;
    const cy = py + r;
    let a = -Math.PI / 2;
    values.forEach((v, i) => {
      const b = a + (v / total) * 2 * Math.PI;
      const at = (t, k = r) => [cx + k * Math.cos(t), cy + k * Math.sin(t)];
      const [x1, y1] = at(a);
      const [x2, y2] = at(b);
      const d = v === total
        ? `M${(cx - r) * U} ${cy * U} a${r * U} ${r * U} 0 1 0 ${2 * r * U} 0 a${r * U} ${r * U} 0 1 0 ${-2 * r * U} 0`
        : `M${cx * U} ${cy * U} L${x1 * U} ${y1 * U} A${r * U} ${r * U} 0 ${b - a > Math.PI ? 1 : 0} 1 ${x2 * U} ${y2 * U} Z`;
      node('path', { d, fill: hex(el.marks[0][i].fill), stroke: hex(colors.bg), 'stroke-width': 1.5 * PT, ...part('slice', i), 'data-arc': [cx * U, cy * U, r * U, a, b].join(' ') }, g);
      const mid = (a + b) / 2;
      const [lx, ly] = at(mid, r + 0.12);
      const lines = el.pieLabels[i].text.split('\n');
      const half = Math.max(...lines.map((t) => measure(t, { font, size, bold: Boolean(style(0, i).bold) }))) / 2;
      const middle = lx + Math.sign(Math.cos(mid)) * half * Math.min(1, Math.abs(Math.cos(mid)) * 1.6);
      const shift = Math.sin(mid) * lh * 0.9;
      lines.forEach((t, k) => put(t, middle, ly + shift + (k - 0.5) * lh, 'middle', style(0, i)));
      a = b;
    });
    return;
  }

  const span = el.axis.max - el.axis.min;
  if (el.chartKind === 'line') {
    const X = (i) => px + (plot.w * (i + 0.5)) / n;
    const Y = (v) => py + plot.h * (1 - (v - el.axis.min) / span);
    for (const t of axisTicks(el.axis)) {
      node('line', { x1: px * U, x2: (px + plot.w) * U, y1: Y(t) * U, y2: Y(t) * U, stroke: hex(colors.grid), 'stroke-width': 0.75 * PT, ...part('grid') }, g);
      put(formatValue(t, el.tickFmt), px - 0.08, Y(t), 'end', { color: colors.muted, part: part('grid') });
    }
    for (let i = 0; i < n; i += el.skip) put(categories[i], X(i), py + plot.h + 0.08 + lh / 2, 'middle', { color: colors.muted, part: part('cat', i) });
    series.forEach((serie, s) => {
      const strong = s === el.hl.s;
      // Cada trecho entre dois pontos válidos; um valor ausente interrompe a linha.
      for (let i = 1; i < n; i += 1) {
        const [a, b] = [serie.values[i - 1], serie.values[i]];
        if (a === null || b === null) continue;
        node('line', {
          x1: X(i - 1) * U, y1: Y(a) * U, x2: X(i) * U, y2: Y(b) * U, stroke: hex(colors.series[s]), 'stroke-linecap': 'round',
          'stroke-width': (strong ? 3 : 2) * PT, ...(serie.forecast?.[i] ? { 'stroke-dasharray': `${6 * PT} ${6 * PT}` } : {}), ...part('segment', i, s),
        }, g);
      }
      serie.values.forEach((v, i) => {
        if (v === null) return;
        const lonely = (serie.values[i - 1] ?? null) === null && (serie.values[i + 1] ?? null) === null;
        if (style(s, i)?.dot || lonely) node('circle', { cx: X(i) * U, cy: Y(v) * U, r: 3.5 * PT, fill: hex(colors.series[s]), ...part('dot', i, s) }, g);
      });
    });
    for (const { s, i } of el.labelPoints) {
      const v = series[s].values[i];
      const st = style(s, i);
      const text = formatValue(v, el.fmt);
      if (st.pos === 'r') put(el.nameOnEnd ? `${el.endNames[s]} ${text}` : text, X(i) + 0.1, Y(v) + (st.dy || 0), 'start', st);
      else put(text, X(i) + (st.dx || 0), Y(v) + (st.pos === 'b' ? 1 : -1) * (lh / 2 + 0.07), 'middle', st);
    }
    return;
  }

  // Eixo de valores, quando os rótulos não cabem nas barras.
  if (el.axis.visible) for (const t of axisTicks(el.axis)) {
    const at = (t - el.axis.min) / span;
    const line = el.horizontal
      ? { x1: px + plot.w * at, x2: px + plot.w * at, y1: py, y2: py + plot.h }
      : { x1: px, x2: px + plot.w, y1: py + plot.h * (1 - at), y2: py + plot.h * (1 - at) };
    node('line', { x1: line.x1 * U, x2: line.x2 * U, y1: line.y1 * U, y2: line.y2 * U, stroke: hex(colors.grid), 'stroke-width': 0.75 * PT, ...part('grid') }, g);
    if (el.horizontal) put(formatValue(t, el.tickFmt), line.x1, py - 0.06 - lh / 2, 'middle', { color: colors.muted, part: part('grid') });
    else put(formatValue(t, el.tickFmt), px - 0.08, line.y1, 'end', { color: colors.muted, part: part('grid') });
  }
  const slot = (el.horizontal ? plot.h : plot.w) / n;
  const groups = el.stacked ? 1 : series.length;
  const bar = slot / (groups + el.gapWidth / 100);
  const lead = (slot - bar * groups) / 2;
  const scale = (v) => ((v - el.axis.min) / span) * (el.horizontal ? plot.w : plot.h);
  const zero = scale(0);
  const acc = categories.map(() => 0);
  series.forEach((serie, s) => serie.values.forEach((v, i) => {
    if (v === null) return;
    const mark = el.marks[s][i];
    const from = el.stacked ? scale(acc[i]) : zero;
    const to = el.stacked ? scale(acc[i] + v) : scale(v);
    acc[i] += v;
    const along = i * slot + lead + (el.stacked ? 0 : s * bar);
    const [a, b] = [Math.min(from, to), Math.max(from, to)];
    const r = el.horizontal ? { x: px + a, y: py + along, w: b - a, h: bar } : { x: px + along, y: py + plot.h - b, w: bar, h: b - a };
    node('rect', {
      x: r.x * U, y: r.y * U, width: r.w * U, height: r.h * U, fill: hex(mark.fill), ...part('bar', i, s), 'data-grow': `${el.horizontal ? 'x' : 'y'}${v < 0 ? '-' : '+'}`,
      ...(mark.dash ? { stroke: hex(mark.line), 'stroke-width': 1 * PT, 'stroke-dasharray': `${4 * PT} ${3 * PT}` } : el.stacked ? { stroke: hex(colors.bg), 'stroke-width': 0.75 * PT } : {}),
    }, g);
    const st = style(s, i);
    if (!st) return;
    const text = formatValue(v, el.labelFmt || el.fmt);
    if (st.pos === 'ctr') put(text, r.x + r.w / 2, r.y + r.h / 2, 'middle', st);
    else if (el.horizontal) put(text, v < 0 ? r.x - 0.06 : r.x + r.w + 0.06, r.y + r.h / 2, v < 0 ? 'end' : 'start', st);
    else put(text, r.x + r.w / 2, v < 0 ? r.y + r.h + lh / 2 + 0.03 : r.y - lh / 2 - 0.03, 'middle', st);
  }));
  const axis = el.horizontal
    ? { x1: px + zero, x2: px + zero, y1: py, y2: py + plot.h }
    : { x1: px, x2: px + plot.w, y1: py + plot.h - zero, y2: py + plot.h - zero };
  node('line', { x1: axis.x1 * U, x2: axis.x2 * U, y1: axis.y1 * U, y2: axis.y2 * U, stroke: hex(colors.axis), 'stroke-width': 0.75 * PT, ...part('axis') }, g);
  if (el.horizontal) categories.forEach((c, i) => putWrapped(c, px - 0.1, py + (i + 0.5) * slot, el.catW, 'end', true, i));
  else for (let i = 0; i < n; i += el.skip) putWrapped(categories[i], px + (i + 0.5) * slot, py + plot.h + 0.08 + lh / 2, el.skip > 1 ? 9 : slot * 0.92, 'middle', false, i);
}

/** A mesma cena em peças soltas, uma lista por elemento: [{ el, children }]. Coordenadas em centésimos de polegada. */
export function scenePieces(scene, measure = approxMeasure()) {
  return scene.elements.map((el) => {
    const root = { el, children: [] };
    if (el.kind === 'text') drawText(root, el, measure);
    else if (el.kind === 'shape') drawShape(root, el);
    else if (el.kind === 'table') drawTable(root, el, measure);
    else if (el.kind === 'chart') drawChart(root, el, measure);
    return root;
  });
}

// opts: { measure, className, title } ; devolve um <svg> que escala por CSS.
export function renderScene(scene, opts = {}) {
  const measure = opts.measure || approxMeasure();
  const title = scene.elements.find((e) => e.role === 'title');
  const svg = node('svg', {
    xmlns: NS, viewBox: `0 0 ${SLIDE.w * U} ${SLIDE.h * U}`, role: 'img', class: opts.className || 'scene',
    'aria-label': title ? title.paras.map((p) => p.runs.map((r) => r.text).join('')).join(' ') : scene.type,
    'data-slide': scene.slideId, 'data-tone': contrast(scene.bg, 'FFFFFF') > 4.5 ? 'dark' : 'light',
  });
  node('rect', { x: 0, y: 0, width: SLIDE.w * U, height: SLIDE.h * U, fill: hex(scene.bg) }, svg);
  const { media } = scene;
  if (media) {
    node('image', { href: media.href, x: 0, y: 0, width: SLIDE.w * U, height: SLIDE.h * U, preserveAspectRatio: 'xMidYMid slice' }, svg);
    if (media.veil) node('rect', { x: 0, y: 0, width: SLIDE.w * U, height: SLIDE.h * U, fill: hex(scene.bg), opacity: media.veil }, svg);
  }
  for (const el of scene.elements) {
    if (media?.clear && isBleed(el)) {
      const id = `veu-${scene.slideId}-${Math.random().toString(36).slice(2, 8)}`;
      const gradient = node('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, svg);
      for (const [offset, opacity] of [[0, media.clear.top], [media.clear.until, media.field], [1, media.field]]) node('stop', { offset, 'stop-color': hex(el.fill), 'stop-opacity': opacity }, gradient);
      node('rect', { x: el.x * U, y: el.y * U, width: el.w * U, height: el.h * U, fill: `url(#${id})` }, svg);
    } else if (media && isBleed(el)) node('rect', { x: el.x * U, y: el.y * U, width: el.w * U, height: el.h * U, fill: hex(el.fill), opacity: media.field }, svg);
    else if (el.kind === 'text') drawText(svg, el, measure);
    else if (el.kind === 'shape') drawShape(svg, el);
    else if (el.kind === 'table') drawTable(svg, el, measure);
    else if (el.kind === 'chart') drawChart(svg, el, measure);
  }
  return svg;
}
