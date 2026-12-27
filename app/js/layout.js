// Transforma o Deck em cenas: posições em polegadas, corpo de letra medido e cores finais.
// Prévia e arquivo .pptx nascem destas cenas, por isso toda decisão visual mora aqui.
import {
  SLIDE, FONTS, FONT_WIDTHS, getTheme, getMode, contrast, mix,
} from './config.js';
import { drawFigure, itemIcons, ownerAsText, placeArt } from './figures.js';
import { resolveChart, resolveTable, slideCalc } from './data.js';

const PT = 72;
const SLACK = 0.9; // R21: o texto precisa caber mesmo com 10% a menos de largura.
const EPS = 0.005;

const STRINGS = {
  pt: {
    source: 'Fonte', sources: 'Fontes', next: 'Próximo passo', nexts: 'Próximos passos', cont: 'cont.', actual: 'Realizado', forecast: 'Previsto',
    inUnit: 'em', perMonth: 'por mês', omitted: (n) => (n === 1 ? '1 item fora do gráfico' : `${n} itens fora do gráfico`), empty: (n) => `${n} sem valor`,
    more: (n) => `e mais ${n}`, of: (a, b) => `${a} de ${b} linhas`, inAppendix: 'tabela completa no anexo',
    annex: 'tabela completa', inFile: 'o restante está no arquivo de origem', calc: 'Cálculos', highlight: 'Destaque', highest: 'Dados',
    table: (r, c) => `${r} linhas e ${c} colunas`, thanks: 'Obrigado', noData: 'sem dado', million: ' mi', billion: ' bi', thousand: ' mil', millions: 'milhões', billions: 'bilhões',
    chart: { bar: 'Gráfico de barras', column: 'Gráfico de colunas', line: 'Gráfico de linhas', pie: 'Gráfico de pizza', stacked: 'Gráfico de barras empilhadas' },
    is: 'É', isNot: 'Não é', example: 'Exemplo', alike: 'Caso parecido', decides: 'O que decide', lanes: 'Quem faz cada passo', passes: (n) => (n === 1 ? '1 passagem entre áreas' : `${n} passagens entre áreas`),
    tableName: 'Tabela', forecastWords: /previs|projet|orçad|orcad|meta|forecast|estimad/i, dash: '–',
  },
  en: {
    source: 'Source', sources: 'Sources', next: 'Next step', nexts: 'Next steps', cont: 'cont.', actual: 'Actual', forecast: 'Forecast',
    inUnit: 'in', perMonth: 'per month', omitted: (n) => `${n} ${n === 1 ? 'item' : 'items'} not shown`, empty: (n) => `${n} without a value`,
    more: (n) => `and ${n} more`, of: (a, b) => `${a} of ${b} rows`, inAppendix: 'full table in the appendix',
    annex: 'full table', inFile: 'the rest is in the source file', calc: 'Calculations', highlight: 'Highlight', highest: 'Data',
    table: (r, c) => `${r} rows and ${c} columns`, thanks: 'Thank you', noData: 'no data', million: 'M', billion: 'B', thousand: 'K', millions: 'million', billions: 'billion',
    chart: { bar: 'Bar chart', column: 'Column chart', line: 'Line chart', pie: 'Pie chart', stacked: 'Stacked bar chart' },
    is: 'Yes', isNot: 'No', example: 'Example', alike: 'Similar case', decides: 'What decides', lanes: 'Who does each step', passes: (n) => (n === 1 ? '1 handoff between areas' : `${n} handoffs between areas`),
    tableName: 'Table', forecastWords: /forecast|budget|target|plan|projected|estimate/i, dash: '–',
  },
  es: {
    source: 'Fuente', sources: 'Fuentes', next: 'Próximo paso', nexts: 'Próximos pasos', cont: 'cont.', actual: 'Real', forecast: 'Previsto',
    inUnit: 'en', perMonth: 'por mes', omitted: (n) => `${n} fuera del gráfico`, empty: (n) => `${n} sin valor`,
    more: (n) => `y ${n} más`, of: (a, b) => `${a} de ${b} filas`, inAppendix: 'tabla completa en el anexo',
    annex: 'tabla completa', inFile: 'el resto está en el archivo de origen', calc: 'Cálculos', highlight: 'Destacado', highest: 'Datos',
    table: (r, c) => `${r} filas y ${c} columnas`, thanks: 'Gracias', noData: 'sin dato', million: ' M', billion: ' mil M', thousand: ' mil', millions: 'millones', billions: 'miles de millones',
    is: 'Sí', isNot: 'No', example: 'Ejemplo', alike: 'Caso parecido', decides: 'Lo que decide', lanes: 'Quién hace cada paso', passes: (n) => (n === 1 ? '1 traspaso entre áreas' : `${n} traspasos entre áreas`),
    chart: { bar: 'Gráfico de barras', column: 'Gráfico de columnas', line: 'Gráfico de líneas', pie: 'Gráfico circular', stacked: 'Gráfico de barras apiladas' },
    tableName: 'Tabla', forecastWords: /previs|proyec|presup|meta|objetivo|forecast/i, dash: '–',
  },
};

export function stringsFor(lang) {
  return STRINGS[String(lang || 'pt').slice(0, 2).toLowerCase()] || STRINGS.en;
}

// ---------------------------------------------------------------- medida de texto

export function approxMeasure() {
  return (text, { font = 'Calibri', size, bold = false }) => {
    const widths = FONT_WIDTHS[bold ? `${font} bold` : font] || FONT_WIDTHS.Arial;
    let total = 0;
    for (const ch of String(text)) {
      const known = widths.get(ch);
      if (known !== undefined) total += known;
      else if (/\p{Mark}/u.test(ch)) total += 0;
      else if (/[\u2000-\u200f\ufe0f]/.test(ch)) total += 250;
      else total += ch.codePointAt(0) >= 0x1100 ? 1000 : 620;
    }
    return (total / 1000) * (size / PT);
  };
}

// No navegador usa a mesma tabela para o alfabeto latino (a fonte do Office pode não estar
// instalada ali) e recorre ao canvas só para os caracteres que a tabela não conhece.
export function browserMeasure() {
  const base = approxMeasure();
  const ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  if (!ctx) return base;
  return (text, spec) => {
    const widths = FONT_WIDTHS[spec.font] || FONT_WIDTHS.Arial;
    if ([...String(text)].every((ch) => widths.has(ch))) return base(text, spec);
    ctx.font = `${spec.bold ? 'bold ' : ''}100px ${FONTS[spec.font]?.css || 'sans-serif'}`;
    return (ctx.measureText(text).width / 100) * (spec.size / PT);
  };
}

const lineHeight = (font, size) => ((FONTS[font] || FONTS.Arial).line * size) / PT;
export const BULLET_INDENT = 0.9; // recuo do tópico, em múltiplos do corpo

// Quebra os parágrafos de um El de texto em linhas. Cada linha traz seus trechos com x relativo.
export function wrapText(el, measure, width = el.w) {
  const { font, size } = el;
  const lines = [];
  el.paras.forEach((para, p) => {
    const indent = para.bullet ? (BULLET_INDENT * size) / PT : 0;
    const limit = width - indent + EPS;
    const spec = (run) => ({ font, size, bold: run.bold ?? el.bold ?? false });
    let line = [];
    let used = 0;
    let first = true;
    const push = () => {
      while (line.length && /^ +$/.test(line.at(-1).text)) line.pop();
      const merged = [];
      let x = 0;
      for (const piece of line) {
        const w = measure(piece.text, spec(piece.run));
        const last = merged.at(-1);
        if (last && last.run === piece.run) { last.text += piece.text; last.w += w; } else merged.push({ ...piece, x: indent + x, w });
        x += w;
      }
      lines.push({ runs: merged, w: x + indent, para: p, bullet: Boolean(para.bullet) && first, lastOfPara: false });
      line = [];
      used = 0;
      first = false;
    };
    for (const run of para.runs) {
      for (const token of String(run.text).split(/( +)/)) {
        if (!token) continue;
        const isSpace = /^ +$/.test(token);
        const w = measure(token, spec(run));
        if (!isSpace && used + w > limit && line.some((t) => !/^ +$/.test(t.text))) push();
        if (isSpace && !line.length) { if (first) { line.push({ text: token, run }); used += w; } continue; }
        if (!isSpace && w > limit) {
          let part = '';
          for (const ch of token) {
            if (part && measure(part + ch, spec(run)) > limit) { line.push({ text: part, run }); push(); part = ''; }
            part += ch;
          }
          line.push({ text: part, run });
          used += measure(part, spec(run));
          continue;
        }
        line.push({ text: token, run });
        used += w;
      }
    }
    push();
    lines.at(-1).lastOfPara = p < el.paras.length - 1;
  });
  return lines;
}

function textHeight(el, lines) {
  const gaps = lines.reduce((sum, l) => sum + (l.lastOfPara ? (el.paras[l.para].spaceAfter || 0) / PT : 0), 0);
  return lines.length * lineHeight(el.font, el.size) + gaps;
}

// Impede que "R$" e "mi" fiquem numa linha e o número em outra.
const NBSP = '\u00a0';
const glue = (text) => String(text ?? '').trim()
  .replace(/\s*\n\s*/g, ' ')
  .replace(/(R\$|US\$|€|£|n[ºo]|§) (?=\d)/g, `$1${NBSP}`)
  // O hífen permite quebra: "-" ficaria numa linha e "0,1%" na outra. O sinal de menos não.
  .replace(/(^|[\s(])-(?=\d)/g, '$1−')
  // "até" no fim de uma linha e "22/01" sozinho na outra. Data com ano fica solta: colada, não caberia no painel e quebraria no meio.
  .replace(/(?<![\p{L}\d])(até|em|by|on|hasta|en) (?=\d{1,2}\/\d{1,2}(?![\d/]))/giu, `$1${NBSP}`)
  .replace(/(\d) (?=(?:%|mil|mi|bi|milhões|milhão|bilhões|bilhão|p\.p\.|pp|pontos|dias|horas|meses|anos|kg|km|h)(?![\p{L}\d]))/gu, `$1${NBSP}`);

const plain = (text) => String(text ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const words = (text) => String(text ?? '').split(/\s+/).filter(Boolean).length;

/** "seção Riscos, seção Defeitos" vira "seções Riscos e Defeitos". */
export function joinPlaces(locs) {
  if (locs.length < 2 || !locs.every((l) => /^seção /.test(l))) return locs.join(', ');
  const names = locs.map((l) => l.slice(6));
  return `seções ${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
}

/** "Listar os itens até 10/01; recalcular até 31/01" são dois passos. Sem ponto e vírgula, separa só "data e verbo no infinitivo". */
function stepsOf(text) {
  return String(text || '').split(/;\s+|\n+|(?<=\d{1,2}\/\d{1,2}(?:\/\d{2,4})?) e (?=\p{Ll}+[aei]r )/u).map((t) => t.trim().replace(/[.;]$/, '')).filter(Boolean).map((t) => t[0].toUpperCase() + t.slice(1));
}

// ---------------------------------------------------------------- números dos gráficos

// Escolhe escala e casas decimais uma vez por gráfico, para que todos os rótulos combinem.
export function chooseFormat(values, unit, lang, type) {
  const S = stringsFor(lang);
  const real = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  const top = Math.max(0, ...real.map(Math.abs));
  const text = String(unit || '').trim();
  const isPercent = type === 'percent' ? /^%?$/.test(text) : text === '%';
  const money = text.match(/^(R\$|US\$|[A-Z]?\$|€|£|¥)\s*(.*)$/);
  const alreadyScaled = Boolean(money?.[2]) || /\b(mil|mi|milh|bi|bilh|thousand|million|billion)/i.test(text);
  let scale = 0;
  if (!isPercent && !alreadyScaled) {
    if (top >= 1e9) scale = 3;
    else if (top >= 1e6) scale = 2;
    else if (top >= 1e5) scale = 1;
  }
  // Coluna em "R$ mil" com 27.600: na tela, "R$ 27,6 mi", como no texto.
  const own = /^(mil|thousand|k)$/i.test(money?.[2] || '') ? 1 : 0;
  if (own && top >= 1e4) scale = top >= 1e7 ? 2 : 1;
  const scaled = real.map((v) => v / 1000 ** scale);
  const max = top / 1000 ** scale;
  const cap = max >= 100 ? (scale ? 1 : 0) : max >= 10 ? 1 : max >= 1 ? 2 : 3;
  let decimals = 0;
  while (decimals < cap && scaled.some((v) => Math.abs(v - Number(v.toFixed(decimals))) > 1e-9)) decimals += 1;
  if (money && !scale && !alreadyScaled && decimals === 1) decimals = 2; // R$ 22,70, nunca R$ 22,7
  const word = ['', S.thousand, S.million, S.billion][scale ? scale + own : 0];
  const rest = money?.[2] && !(own && scale) ? ` ${money[2]}` : '';
  return { decimals, scale, prefix: money ? `${money[1]} ` : '', suffix: isPercent ? '%' : `${word}${rest}`, lang, ...(own && scale ? { rescaled: `${money[1]} ${scale === 1 ? S.millions : S.billions}` } : {}) };
}

export function formatValue(value, fmt) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  const n = Math.abs(value) / 1000 ** fmt.scale;
  const body = new Intl.NumberFormat(fmt.lang, {
    minimumFractionDigits: fmt.decimals, maximumFractionDigits: fmt.decimals, useGrouping: 'always',
  }).format(n);
  const sign = value < 0 && /[1-9]/.test(body) ? '-' : '';
  return `${sign}${fmt.prefix}${body}${fmt.suffix}`;
}

function niceAxis(min, max, fromZero) {
  if (min === max) { min = Math.min(0, min); max = Math.max(max, min + 1); }
  let low = min;
  let high = max;
  if (fromZero || min < 0 || (max - min) / max > 0.35) low = Math.min(0, min);
  if (high < 0) high = 0;
  const rough = (high - low) / 5;
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * base).find((s) => s >= rough - 1e-12);
  const clean = (v) => Number(v.toPrecision(12));
  return { min: clean(Math.floor(low / step + 1e-9) * step), max: clean(Math.ceil(high / step - 1e-9) * step), step: clean(step) };
}

// ---------------------------------------------------------------- composição

class Stage {
  constructor(shared, slide, layout, bg) {
    Object.assign(this, shared);
    this.shared = shared;
    this.slide = slide;
    this.C = this.theme.colors;
    this.scene = { slideId: slide.id, type: slide.type, layout, bg: bg || this.C.bg, notes: '', elements: [] };
    this.x = SLIDE.margin;
    this.w = SLIDE.w - 2 * SLIDE.margin;
    this.right = this.x + this.w;
    this.bottom = 6.5;
  }

  // Os elementos de uma mesma ideia levam o mesmo grupo e entram juntos na animação.
  push(el) {
    if (this.group !== undefined) el.group = this.group;
    this.scene.elements.push(el);
    return el;
  }

  paras(content, base = {}) {
    const list = Array.isArray(content) ? content : [content];
    return list.map((item) => {
      if (item && item.runs) return { ...item, runs: item.runs.map((r) => ({ ...r, text: glueKeepingEdges(r.text) })) };
      return { runs: [{ text: glue(item), ...(base.bold ? { bold: true } : {}) }] };
    });
  }

  draft(content, w, o) {
    return {
      kind: 'text', role: o.role || 'body', x: 0, y: 0, w, h: 0, paras: this.paras(content, o), size: o.size,
      font: o.font || this.theme.fonts.body, color: o.color || this.C.text, bg: o.bg || this.scene.bg, valign: o.valign || 'top',
      ...(o.bold ? { bold: true } : {}), lines: 1, overflow: false,
    };
  }

  // Altura que o conteúdo pede com a folga de 10%.
  need(content, w, o) {
    const el = this.draft(content, w, o);
    const tight = wrapText(el, this.measure, w * SLACK);
    return { h: textHeight(el, tight), lines: tight.length };
  }

  // Põe o texto na caixa, descendo de o.size até o.min. No piso, sem caber, marca overflow.
  text(content, x, y, w, h, o) {
    const min = o.min ?? o.size;
    let el;
    for (let size = o.size; ; size -= size > 40 ? 2 : 1) {
      const s = Math.max(size, min);
      el = this.draft(content, w, { ...o, size: s });
      const tight = wrapText(el, this.measure, w * SLACK);
      const fits = textHeight(el, tight) <= h + 0.02 && (!o.maxLines || tight.length <= o.maxLines);
      el.overflow = !fits;
      if (fits || s <= min) break;
    }
    const real = wrapText(el, this.measure);
    // A folga existe para diferenças de fonte; duas linhas reais continuam sendo duas linhas.
    if (el.overflow && o.softLines && real.length <= o.maxLines && textHeight(el, real) <= h + 0.02) el.overflow = false;
    Object.assign(el, { x, y, h, lines: real.length });
    if (o.align) el.paras.forEach((p) => { p.align = o.align; });
    this.push(el);
    return { el, used: textHeight(el, real), bottom: y + textHeight(el, real) };
  }

  rect(x, y, w, h, fill) { return this.push({ kind: 'shape', shape: 'rect', x, y, w, h, fill, decorative: true }); }

  line(x, y, w, h, color, lineW = 0.75, dash = false) {
    return this.push({ kind: 'shape', shape: 'line', x, y, w, h, line: color, lineW, ...(dash ? { dash: 'dash' } : {}), decorative: true });
  }

  header(w = this.w) {
    const { M, C, slide } = this;
    // O título entra primeiro: a ordem dos elementos é a ordem de leitura (R25).
    this.text(slide.title, this.x, this.titleY, this.balanced(slide.title, Math.min(w, 11.4)), this.titleH, {
      role: 'title', size: M.title.size, min: M.title.min, maxLines: M.title.maxLines, softLines: true,
      font: this.theme.fonts.title, bold: true, color: C.ink,
    });
    if (slide.kicker) {
      this.text(slide.kicker, this.x, 0.44, Math.min(w, 11.4), lineHeight(this.theme.fonts.body, M.label.size) + 0.02, {
        role: 'label', size: M.label.size, min: M.label.min, maxLines: 1, color: C.muted,
      });
    }
    this.top = this.topFor(slide.title, Math.min(w, 11.4));
  }

  // Título que deixaria uma palavra solta na última linha usa uma caixa mais estreita, com o mesmo número de linhas.
  balanced(title, w, size = this.M.title.size) {
    const opts = { size, font: this.theme.fonts.title, bold: true };
    const { lines } = this.need(title, w, opts);
    if (lines !== 2) return w;
    const total = this.measure(glue(title), opts);
    // Cabe em uma linha com folga real, ou já enche boa parte da segunda: fica como está.
    if (total < w * 0.94 || total > w * 1.4) return w;
    // A caixa mais larga que ainda deixa a segunda linha com corpo: corta o título o mais tarde possível.
    for (const share of [0.92, 0.86, 0.8, 0.74, 0.68, 0.62]) {
      const real = wrapText(this.draft(title, w * share, opts), this.measure);
      if (real.length === 2 && this.need(title, w * share, opts).lines === 2 && real[1].w >= real[0].w * 0.45) return w * share;
    }
    return w;
  }

  // Topo do conteúdo do baralho, salvo se este título (com "cont." ou "anexo") precisar de mais linhas.
  topFor(title, w = 11.4) {
    const { M, theme, titleY, contentTop } = this;
    const { lines } = this.need(title, w, { size: M.title.size, font: theme.fonts.title, bold: true });
    const line = lineHeight(theme.fonts.title, M.title.size);
    return Math.max(contentTop, titleY + Math.min(lines, M.title.maxLines) * line + 0.3);
  }

  /** Desenho em traço ou preenchido. d usa as unidades de vb, só com M, L, C e Z absolutos. */
  path(d, x, y, w, h, o) { return this.push({ kind: 'shape', shape: 'path', d, x, y, w, h, vb: o.vb || [w * 100, h * 100], decorative: true, ...o }); }

  ellipse(x, y, w, h, fill) { return this.push({ kind: 'shape', shape: 'ellipse', x, y, w, h, fill, decorative: true }); }

  /** Ícone dentro de um disco; o destaque é o disco cheio. Sem ícone para o assunto, vai o número da ordem. */
  badge(icon, x, y, size, strong = false) {
    const { C } = this;
    const fill = strong ? C.accent : mix(C.accent, C.bg, this.theme.dark ? 0.24 : 0.13);
    const color = strong ? C.onAccent : contrast(C.accent, fill) >= 3 ? C.accent : C.ink;
    this.ellipse(x, y, size, size, fill);
    this.icon(icon, x + size * 0.23, y + size * 0.23, size * 0.54, color, fill);
  }

  icon(icon, x, y, size, color, bg = this.scene.bg) {
    if (!icon.d) {
      const pt = Math.max(this.M.label.min, Math.round(size * 72 * 0.72));
      const h = lineHeight(this.theme.fonts.title, pt) * 1.05;
      return this.text(icon.name, x - size * 0.4, y + size / 2 - h / 2, size * 1.8, h, { role: 'label', size: pt, bold: true, font: this.theme.fonts.title, color, bg, valign: 'middle', align: 'center' });
    }
    return this.path(icon.d, x, y, size, size, { vb: [24, 24], line: color, lineW: Math.min(6, Math.max(1.25, size * 5.2)), icon: icon.name });
  }

  footer({ onRight } = {}) {
    const { C, M } = this;
    const size = M.source.size;
    const y = 6.8;
    const h = lineHeight(this.theme.fonts.body, size) + 0.03;
    const source = this.sourceLine();
    if (source) this.text(source, this.x, y, 8.2, h, { role: 'source', size, maxLines: 1, color: C.muted });
    const color = onRight?.color || C.muted;
    const bg = onRight?.bg || this.scene.bg;
    this.scene.elements.push({ ...this.draft('0', 0.5, { role: 'pagenum', size, color, bg }), x: this.right - 0.5, y, h });
    this.scene.elements.at(-1).paras[0].align = 'right';
    const title = this.deck.title || '';
    const room = onRight ? this.right - 0.6 - onRight.x : 2.9;
    if (title && this.measure(title, { font: this.theme.fonts.body, size }) < room * SLACK) {
      this.text(title, this.right - 0.6 - room, y, room, h, { role: 'footer', size, color, bg, align: 'right', maxLines: 1 });
    }
  }

  sourceLine() {
    const groups = this.refGroups(this.slide.refs);
    if (!groups.length) return '';
    const font = this.theme.fonts.body;
    const size = this.M.source.size;
    const fits = (t) => this.measure(t, { font, size }) <= 8.2 * SLACK;
    const head = `${this.S[groups.length > 1 ? 'sources' : 'source']}: `;
    const full = head + groups.map((g) => (g.locs.length ? `${g.name} (${joinPlaces(g.locs)})` : g.name)).join('; ');
    if (fits(full)) return full;
    // Sem espaço para todos os locais: ficam os nomes, e o detalhe vai para as notas.
    for (let n = groups.length; n > 0; n -= 1) {
      const rest = groups.length - n;
      const short = head + groups.slice(0, n).map((g) => g.name).join('; ') + (rest ? ` ${this.S.more(rest)}` : '');
      if (fits(short)) return short;
    }
    let name = groups[0].name;
    while (name.length > 8 && !fits(`${head}${name}…`)) name = name.slice(0, -1);
    return `${head}${name}…`;
  }

  // Frase de fecho em faixa clara no pé do conteúdo; reduz a área disponível acima.
  strip(text, { label = '' } = {}) {
    if (!text) return;
    if (label === this.S.next && stepsOf(text).length > 1) label = this.S.nexts;
    const { M, C } = this;
    const pad = 0.28;
    const runs = label
      ? [{ text: `${label}: `, bold: true, color: C.accent }, { text, color: C.ink }]
      : [{ text, bold: true, color: C.ink }];
    const content = [{ runs }];
    const w = this.w - 2 * pad;
    let size = M.body.size;
    let need = this.need(content, w, { size });
    while (size > M.body.min && need.lines > 2) { size -= 1; need = this.need(content, w, { size }); }
    const h = need.h + 0.36;
    this.rect(this.x, this.bottom - h, this.w, h, C.panel);
    this.text(content, this.x + pad, this.bottom - h + 0.18, w, h - 0.36, { size, bg: C.panel, color: C.ink, valign: 'middle' });
    this.bottom -= h + 0.3;
  }

  closers() {
    const { slide, S } = this;
    if (slide.nextStep) this.strip(slide.nextStep, { label: S.next });
    if (slide.takeaway) this.strip(slide.takeaway);
  }

  oneLine(text, w, { size, min }) {
    let s = size;
    while (s > min && this.measure(glue(text), { font: this.theme.fonts.title, size: s, bold: true }) > w * SLACK) s -= 2;
    return Math.max(s, min);
  }

  // Maior corpo em que test(size) cabe; test devolve true/false.
  bodySize(test, { max = this.M.body.max, min = this.M.body.min } = {}) {
    for (let s = max; s > min; s -= 1) if (test(s)) return s;
    return min;
  }

  finish() {
    const { slide, S } = this;
    const groups = this.refGroups(slide.refs);
    // A linha "Fonte:" escrita pelo programa sai daqui: a lista do fim diz o mesmo, atualizada. Fonte escrita pela pessoa fica.
    const own = (line) => /^\s*(fontes?|sources?|fuentes?)\s*:/i.test(line) && groups.some((g) => line.includes(g.name));
    const notes = String(slide.notes || '').split('\n').filter((line) => !own(line)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const parts = [notes].filter(Boolean);
    if (slide.calc?.length) {
      parts.push(`${S.calc}:\n${slide.calc.filter((c, i, all) => all.findIndex((o) => plain(o.text) === plain(c.text)) === i).map((c) => `- ${c.text} = ${c.expr}${c.note ? ` (${c.note})` : ''}`).join('\n')}`);
    }
    // Passo com responsável: a explicação e o dono de cada um ficam nas notas, qualquer que seja o desenho.
    if (!slide.blocks?.length && slide.steps?.some((s) => s.who)) parts.push(`${S.lanes}:\n${slide.steps.map((s, i) => `${i + 1}. ${[s.who, s.label, s.text].filter(Boolean).join(': ')}`).join('\n')}`);
    if (groups.length) parts.push(`${S.sources}:\n${groups.map((g) => `- ${g.name}${g.locs.length ? `, ${joinPlaces(g.locs)}` : ''}`).join('\n')}`);
    this.scene.notes = parts.join('\n\n');
    return this.scene;
  }
}

function glueKeepingEdges(text) {
  const [, before, core, after] = String(text ?? '').match(/^(\s*)([\s\S]*?)(\s*)$/);
  return before + glue(core) + after;
}

// ---------------------------------------------------------------- conteúdo textual

// "Prazo: caiu 12%" vira rótulo e texto, para que toda lista ganhe a mesma estrutura.
function itemsOf(slide) {
  if (slide.blocks?.length) return slide.blocks.map((b) => ({ label: b.label || '', text: b.text || '' }));
  if (slide.steps?.length) return slide.steps.map((b) => ({ label: b.label || '', text: b.text || '', ...(b.who ? { who: b.who } : {}) }));
  const bullets = (slide.bullets || []).filter(Boolean).map(String);
  // A frase que abre a lista ("São a exceção:") fica fora da comparação; as demais linhas têm todas rótulo ou nenhuma tem.
  const first = bullets.findLastIndex((b) => /:$/.test(b)) + 1;
  const parts = bullets.map((b, i) => (i < first ? null : b.match(/^([^:.;]{2,40}):\s+(\S[\s\S]*)$/)));
  const same = parts.slice(first).every((m) => m && words(m[1]) <= 5);
  return bullets.map((b, i) => (same && parts[i] ? { label: parts[i][1], text: parts[i][2][0].toUpperCase() + parts[i][2].slice(1) } : { label: '', text: b }));
}

// Linhas de largura total: rótulo à esquerda, texto à direita, filete entre elas.
function drawRows(st, items, box, { size, labelShare = 0.29, lead = false, numbers = false, max, icons = null } = {}) {
  const { M, C } = st;
  const hasLabel = items.some((i) => i.label);
  const disc = Math.max(0.42, Math.min(M.id === 'live' ? 0.95 : 0.66, (box.h - 0.06 + 0.34) / items.length - 0.34));
  const numW = icons ? disc + 0.3 : numbers ? (M.id === 'live' ? 0.9 : 0.7) : 0;
  const gap = 0.4;
  // Um rótulo que quase cabe em uma linha alarga a própria coluna.
  const widest = Math.max(0, ...items.filter((i) => i.label && i.text).map((i) => st.measure(glue(i.label), { font: st.theme.fonts.body, size: size || M.body.size, bold: true }))) / SLACK / box.w;
  const share = widest > labelShare && widest < labelShare + 0.08 ? widest : labelShare;
  const labelW = hasLabel ? box.w * share : 0;
  const textW = hasLabel ? box.w - numW - labelW - gap : Math.min(box.w - numW, 10.8);
  const bold = { bold: true };
  const pad = 0.17;
  const single = (i) => !i.text || !i.label;
  const needs = (s) => items.map((i) => {
    if (single(i)) return Math.max(icons ? disc : 0, st.need(i.label || i.text, hasLabel ? labelW + gap + textW : textW, { size: s, ...(i.label ? bold : {}) }).h);
    return Math.max(icons ? disc : 0, st.need(i.label, labelW, { size: s, ...bold }).h, st.need(i.text, textW, { size: s }).h);
  });
  const total = (s) => needs(s).reduce((a, b) => a + b, 0) + pad * 2 * (items.length - 1) + 0.05;
  // Trechos copiados do arquivo (rascunho sem IA) costumam ser poucos e curtos: letra maior e linhas juntas, em vez de espalhadas no vazio.
  const few = Boolean(st.slide.verbatim) && !hasLabel && items.length <= 3;
  const chosen = size || st.bodySize((s) => total(s) <= box.h, few ? { max: Math.max(M.body.max, M.title.size - 2) } : max ? { max } : {});
  const need = needs(chosen);
  // Linhas iguais; a que pede mais fica com o que precisa e as outras dividem o resto por igual.
  const inner = box.h - pad * 2 * (items.length - 1);
  let equal = inner / items.length;
  for (let pass = 0; pass < items.length; pass += 1) {
    const big = need.filter((n) => n > equal);
    if (big.length === items.length) break;
    equal = Math.max(0, inner - big.reduce((a, b) => a + b, 0)) / (items.length - big.length);
  }
  // Linha curta não se estica para encher o slide: a sobra fica junta, embaixo.
  equal = Math.min(equal, Math.max(...need) + (few ? 0.5 : M.id === 'live' ? 0.6 : 0.45));
  const heights = need.map((n) => Math.max(n, equal));
  let y = box.y;
  const middle = icons ? { valign: 'middle' } : {};
  items.forEach((item, i) => {
    if (i) { st.line(box.x, y + pad, box.w, 0, C.rule); y += pad * 2; }
    const h = heights[i];
    if (icons) { st.group = i; st.badge(icons[i], box.x, y + (h - disc) / 2, disc, i === lead.accent); }
    else if (numbers) st.text(String(i + 1), box.x, y, numW - 0.15, h, { role: 'number', size: chosen, bold: true, color: i === numbers.accent ? C.accent : C.muted });
    const x = box.x + numW;
    const labelColor = i === lead.accent ? C.accent : C.ink;
    if (single(item)) st.text(item.label || item.text, x, y, hasLabel ? labelW + gap + textW : textW, h, { size: chosen, bold: Boolean(item.label), color: item.label ? labelColor : C.ink, ...middle });
    else {
      st.text(item.label, x, y, labelW, h, { size: chosen, bold: true, color: labelColor, ...middle });
      st.text(item.text, x + labelW + gap, y, textW, h, { size: chosen, ...middle });
    }
    y += h;
  });
  st.group = undefined;
  return chosen;
}

function fitsRows(st, items, box, size, labelShare = 0.29) {
  const labelW = box.w * labelShare;
  const textW = box.w - labelW - 0.4;
  const need = items.reduce((a, i) => a + Math.max(st.need(i.label, labelW, { size, bold: true }).h, st.need(i.text, textW, { size }).h), 0);
  return need + 0.34 * (items.length - 1) + 0.05 <= box.h;
}

// Células com rótulo em cima e texto embaixo, duas ou três por linha.
function drawGrid(st, items, box, cols) {
  const { C } = st;
  const gap = 0.5;
  const rows = Math.ceil(items.length / cols);
  const cw = (box.w - gap * (cols - 1)) / cols;
  const rowGap = 0.5;
  const ch = (box.h - rowGap * (rows - 1)) / rows;
  const labelH = (s) => Math.max(...items.map((i) => (i.label ? st.need(i.label, cw, { size: s, bold: true }).h : 0)));
  const size = st.bodySize((s) => items.every((i) => labelH(s) + 0.08 + (i.text ? st.need(i.text, cw, { size: s }).h : 0) <= ch));
  const lh = labelH(size);
  items.forEach((item, i) => {
    const x = box.x + (i % cols) * (cw + gap);
    const y = box.y + Math.floor(i / cols) * (ch + rowGap);
    if (i % cols === 0 && i) st.line(box.x, y - rowGap / 2, box.w, 0, C.rule);
    if (item.label) st.text(item.label, x, y, cw, lh, { size, bold: true, color: C.ink });
    const ty = item.label ? y + lh + 0.08 : y;
    if (item.text) st.text(item.text, x, ty, cw, y + ch - ty, { size });
  });
}

// Dois campos lado a lado: rótulo e texto juntos no alto, campo com a altura do conteúdo.
function drawPair(st, items, box) {
  const { C } = st;
  const gap = 0.3;
  const pad = 0.38;
  const cw = (box.w - gap) / 2;
  const tw = cw - 2 * pad;
  const accent = mentioned(st.slide.title, items.map((i) => i.label));
  const need = (s) => Math.max(...items.map((i) => (i.label ? st.need(i.label, tw, { size: s, bold: true }).h : 0)))
    + 0.2 + Math.max(...items.map((i) => st.need(i.text, tw, { size: s }).h)) + 2 * pad;
  const size = st.bodySize((s) => need(s) <= box.h);
  const h = Math.min(box.h, Math.max(need(size) + 0.05, box.h * 0.6));
  items.forEach((item, i) => {
    const x = box.x + i * (cw + gap);
    const lh = item.label ? st.need(item.label, tw, { size, bold: true }).h : 0;
    st.rect(x, box.y, cw, h, C.panel);
    if (item.label) st.text(item.label, x + pad, box.y + pad, tw, lh, { size, bold: true, bg: C.panel, color: i === accent ? C.accent : C.ink });
    st.text(item.text, x + pad, box.y + pad + lh + 0.2, tw, h - 2 * pad - lh - 0.2, { size, bg: C.panel });
  });
}

const FIGURE_TOOLS = { drawRows, mentioned: (title, names) => mentioned(title, names) };

function mentioned(title, names) {
  const t = plain(title);
  return names.findIndex((n) => plain(n).length > 2 && t.includes(plain(n)));
}

function blocksBody(st) {
  const items = itemsOf(st.slide);
  st.closers();
  const box = { x: st.x, y: st.top, w: st.w, h: st.bottom - st.top };
  if (!items.length) return;
  const labelled = items.every((i) => i.label && i.text);
  if (drawFigure(st, items, box, FIGURE_TOOLS)) return;
  if (items.length === 1) {
    // Uma frase curta sozinha cresce até o tamanho do título: em corpo de lista, o slide parece esquecido.
    const alone = !items[0].label && String(items[0].text).split(/\s+/).length <= 25 ? { size: st.M.title.size } : {};
    drawRows(st, items, box, alone);
  } else if (items.length === 2 && labelled) drawPair(st, items, box);
  else if (labelled && (items.length > 5 || !fitsRows(st, items, box, st.M.body.size))) drawGrid(st, items, box, items.length === 4 || st.M.id === 'live' ? 2 : 3);
  else drawRows(st, items, box, { lead: { accent: mentioned(st.slide.title, items.map((i) => i.label)) } });
}

// ---------------------------------------------------------------- capa, divisória, agenda, fecho

function coverScene(shared, slide) {
  const { theme, deck, M } = shared;
  const C = theme.colors;
  const st = new Stage(shared, slide, 'cover', C.bg);
  const title = slide.title || deck.title;
  const subtitle = slide.takeaway || deck.subtitle || '';
  const signed = [deck.author, deck.date].filter(Boolean);
  const stacked = theme.cover === 'split' || theme.cover === 'band';
  const byline = signed.length ? (stacked ? signed : signed.join(', ')) : null;
  const title$ = { role: 'title', size: M.cover.size, min: M.cover.min, maxLines: 4, bold: true, font: theme.fonts.title };
  const sub$ = { size: M.cover.sub, min: M.cover.subMin };
  const by$ = { role: 'label', size: M.label.size + 2, min: M.label.min };
  const byH = lineHeight(theme.fonts.body, by$.size) * 3 + 0.05;
  // Título e subtítulo formam um grupo apoiado na linha de base "base".
  const group = (x, w, top, base, ink, soft, bg) => {
    const subH = subtitle ? st.need(subtitle, w, { size: M.cover.sub }).h + 0.05 : 0;
    const limit = base - top - (subH ? subH + 0.3 : 0);
    st.text(title, x, top, st.balanced(title, w, M.cover.size), limit, { ...title$, color: ink, bg, valign: 'bottom' });
    if (subtitle) st.text(subtitle, x, base - subH, w, subH, { ...sub$, color: soft, bg });
  };
  if (theme.cover === 'split') {
    // Sem autor nem data, o campo claro da direita pareceria uma imagem que faltou.
    const field = byline ? 9.1 : SLIDE.w;
    st.rect(0, 0, field, SLIDE.h, C.accent);
    group(st.x, 9.1 - st.x - 0.7 + (byline ? 0 : 1.6), 0.9, 6.9, C.onAccent, C.onAccentSoft, C.accent);
    if (byline) st.text(byline, field + 0.4, 6.9 - byH, SLIDE.w - field - 1, byH, { ...by$, color: C.text, valign: 'bottom' });
  } else if (theme.cover === 'band') {
    const field = 5.35;
    st.rect(0, 0, SLIDE.w, field, C.accent);
    st.text(title, st.x, 0.7, st.balanced(title, 10.6, M.cover.size), field - 1.15, { ...title$, color: C.onAccent, bg: C.accent, valign: 'bottom' });
    if (subtitle) st.text(subtitle, st.x, field + 0.4, 7.6, 1.15, { ...sub$, color: C.ink });
    if (byline) st.text(byline, 9.1, field + 0.4, st.right - 9.1, 1.15, { ...by$, color: C.muted });
  } else if (theme.cover === 'type') {
    st.text(title, st.x, 1.5, st.balanced(title, 10.4, M.cover.size), 3.1, { ...title$, color: C.ink, valign: 'top' });
    if (subtitle) st.text(subtitle, st.x, 4.85, 8.4, 1.1, { ...sub$, color: C.text });
    st.line(st.x, 6.32, st.w, 0, C.ink, 1);
    if (byline) st.text(byline, st.x, 6.48, 9, 0.42, { ...by$, color: C.muted });
  } else if (theme.film) {
    group(st.x, 11.4, 0.9, 6.2, C.ink, C.muted, C.bg);
    if (byline) st.text(byline, st.x, 6.45, 9, 0.45, { ...by$, color: C.accent, valign: 'bottom' });
  } else {
    st.rect(8.9, 0, SLIDE.w - 8.9, 2.5, C.accent);
    group(st.x, 11, 2.8, 5.9, C.ink, C.text, C.bg);
    if (byline) st.text(byline, st.x, 6.45, 9, 0.45, { ...by$, color: C.muted, valign: 'bottom' });
  }
  placeArt(st, title);
  return st.finish();
}

function sectionScene(shared, slide) {
  const { theme, M, sections } = shared;
  const C = theme.film ? { ...theme.colors, accent: theme.colors.bg, onAccent: theme.colors.ink, onAccentSoft: theme.colors.muted } : theme.colors;
  const st = new Stage(shared, slide, 'section', C.accent);
  const others = sections.length > 1;
  const titleBox = st.text(slide.title, st.x, 0.75, 10.8, others ? 3.4 : 4.6, {
    role: 'title', size: M.section.size, min: M.section.min, bold: true, font: theme.fonts.title, color: C.onAccent,
  });
  if (others) {
    // Índice de posição: onde estamos entre as partes.
    const top = titleBox.bottom + 0.3;
    const size = M.id === 'live' ? 24 : 20;
    const list = sections.map((s) => ({ runs: [{ text: s.title, bold: s.id === slide.id, color: s.id === slide.id ? C.onAccent : C.onAccentSoft }], spaceAfter: 10 }));
    st.text(list, st.x, top, 8.5, 6.75 - top, { role: 'label', size, min: M.label.min, color: C.onAccentSoft, valign: 'bottom' });
  } else if (slide.takeaway) {
    st.text(slide.takeaway, st.x, 6.6, 10, 0.5, { role: 'body', size: M.body.min, color: C.onAccentSoft });
  }
  placeArt(st, slide.title);
  return st.finish();
}

function agendaScene(shared, slide) {
  const { M } = shared;
  const st = new Stage(shared, slide, 'agenda');
  const C = st.C;
  const items = itemsOf(slide);
  const left = 4.1;
  st.text(slide.title, st.x, st.titleY, left - 0.5, 2.6, { role: 'title', size: M.title.size, min: M.title.min, bold: true, font: st.theme.fonts.title, color: C.ink });
  if (!items.length) { st.footer(); return st.finish(); }
  const box = { x: st.x + left, y: st.titleY, w: st.w - left, h: st.bottom - st.titleY };
  // A agenda é curta e serve de mapa; as partes crescem até o corpo do título.
  const max = M.title.size;
  const hasText = items.some((i) => i.text && i.label);
  const flat = items.map((i) => ({ label: i.label || i.text, text: i.label ? i.text : '' }));
  const rowMax = Math.min(1.9, box.h / flat.length);
  const height = Math.min(box.h, rowMax * flat.length);
  drawRows(st, flat, { ...box, h: height }, { numbers: { accent: -1 }, labelShare: 0.42, max: hasText ? M.body.max : max });
  st.footer();
  return st.finish();
}

function closingScene(shared, given) {
  // O painel já diz "Próximos passos": o chapéu igual sobra.
  const slide = given.nextStep && /^(proximos? pas+os?|next steps?)$/.test(plain(given.kicker)) ? { ...given, kicker: '' } : given;
  const st = new Stage(shared, slide, 'closing');
  const { M, C, S } = st;
  const next = slide.nextStep;
  const field = 8.75;
  const w = next ? field - st.x - 0.6 : st.w;
  st.header(w);
  const items = itemsOf(slide);
  if (slide.takeaway && !items.length) items.push({ label: '', text: slide.takeaway });
  const box = { x: st.x, y: st.top, w, h: st.bottom - st.top };
  if (items.length && !drawFigure(st, items, box, FIGURE_TOOLS)) drawRows(st, items, box, { labelShare: next ? 0.33 : 0.29 });
  if (next) {
    const pad = 0.5;
    const tw = SLIDE.w - field - pad - SLIDE.margin;
    st.rect(field, 0, SLIDE.w - field, SLIDE.h, C.accent);
    const steps = stepsOf(next);
    const many = steps.length > 1;
    st.text(many ? S.nexts : S.next, field + pad, st.titleY, tw, lineHeight(st.theme.fonts.body, M.body.size) * 2, { size: M.body.size, min: M.body.min, color: C.onAccentSoft, bg: C.accent });
    st.text(many ? steps.map((t, i) => ({ runs: [{ text: t }], ...(i < steps.length - 1 ? { spaceAfter: 16 } : {}) })) : next, field + pad, st.top, tw, st.bottom - st.top, { size: M.title.size + (many ? 0 : 8), min: M.body.min, bold: true, color: C.onAccent, bg: C.accent, valign: 'top' });
    st.footer({ onRight: { color: C.onAccentSoft, bg: C.accent, x: field + pad } });
  } else st.footer();
  return st.finish();
}

// ---------------------------------------------------------------- indicadores

// Porcentagem que é parte de um todo ("71% dos pedidos"). Variação, taxa ou meta não são: cem pontos diriam outra coisa.
const CHANGE = /cresc|aument|redu[zcç]|queda|\bcai|caiu|subi|sobe|varia|\balta\b|baixa|economi|margem|juros|inflaç|desconto|retorno|super|acima|abaixo|\ba mais\b|\ba menos\b|mais (car|barat|r[áa]pid|lent)|acr[ée]scim|reajust|ganho|perda|multa|toler[âa]nc|\bmeta|previst|or[çc]ad|growth|increas|decreas|\bdrop|\bfell|\brose|\bup\b|\bdown\b|discount|margin|return|above|below|faster|slower|target|budget/i;
const WHOLE = /^(d[ao]s|de los|de las|of (the|all)) \p{L}+s\b|^d[ao] total\b|^of (the )?total\b|^(participação|parcela|share)\b|^(no prazo|em dia|on time)\b/iu;
function shareOf(k, slide) {
  const m = /^(\d{1,3})(?:[.,](\d+))?\s?%$/.exec(String(k.value).trim());
  const value = m ? Number(`${m[1]}.${m[2] || 0}`) : NaN;
  const said = [k.label, k.context, slide.title, slide.takeaway].filter(Boolean).join(' ');
  return value > 0 && value <= 100 && WHOLE.test(String(k.label || '').trim()) && !CHANGE.test(said) ? (value === 100 ? 100 : Math.min(99, Math.max(1, Math.round(value)))) : null; // nem zero nem cheio sem ser
}

/** Um número só, com cem pontos ao lado: a parte acesa é a porcentagem. Falso se o texto não couber na coluna. */
function shareScene(st, k, right, share, top, number) {
  const { M, C } = st;
  const size = Math.min(4.7, st.bottom - top);
  const lw = st.w - size - 0.7;
  const paras = [{ runs: [{ text: k.label, bold: true, color: C.ink }], spaceAfter: 10 }, ...right.map((t, i) => ({ runs: [{ text: t, bold: i === 1, color: i === 1 ? C.ink : C.text }], spaceAfter: 10 }))];
  // O número cede altura até o texto caber embaixo dele.
  let hero = st.oneLine(k.value, lw, M.hero);
  let room;
  let body;
  for (;; hero -= 6) {
    room = size - lineHeight(st.theme.fonts.title, hero) - 0.05;
    body = st.bodySize((s) => st.need(paras, lw, { size: s }).h <= room, { max: M.id === 'live' ? M.body.size : M.body.max });
    const fits = st.need(paras, lw, { size: body }).h <= room;
    if (fits && (body >= M.body.size || hero <= M.number.size * 1.5)) break;
    if (hero - 6 < M.number.min) { if (fits) break; return false; }
  }
  const n = number(k.value, st.x, top, lw, { size: hero, min: hero }, C.accent);
  st.text(paras, st.x, n.bottom + 0.05, lw, room, { size: body, min: M.body.min });
  // Dez por dez, na ordem da leitura. Um desenho para a parte acesa e outro para o resto.
  const cell = 10;
  const r = 3.7;
  const c = r * 0.5523;
  const dot = (i) => {
    const [x, y] = [(i % 10) * cell + 5, Math.floor(i / 10) * cell + 5];
    const at = (...p) => p.map((v) => Math.round(v * 100) / 100).join(' ');
    return `M${at(x + r, y)}C${at(x + r, y + c)} ${at(x + c, y + r)} ${at(x, y + r)}C${at(x - c, y + r)} ${at(x - r, y + c)} ${at(x - r, y)}C${at(x - r, y - c)} ${at(x - c, y - r)} ${at(x, y - r)}C${at(x + c, y - r)} ${at(x + r, y - c)} ${at(x + r, y)}Z`;
  };
  const dots = (n, lit, fill) => st.path(Array.from({ length: n }, (_, i) => dot(i)).join(''), st.right - size, top, size, size, { vb: [100, 100], fill, dots: n, lit });
  dots(100, false, mix(C.accent, C.bg, st.theme.dark ? 0.26 : 0.16));
  if (share) dots(share, true, C.accent);
  st.scene.form = 'pontos';
  return true;
}

/** A conta resolvida: uma linha por operação e, embaixo, o que o número quer dizer. Falso se não couber. */
function calcScene(st, k, lines, top) {
  const { M, C } = st;
  const { slide } = st;
  const font = st.theme.fonts.title;
  const same = (a, b) => plain(a) === plain(b);
  const last = lines.length - 1;
  const meaning = lines.map((l, i) => (i === last && [k.label, k.context, slide.takeaway].some((t) => t && same(t, l.meaning)) ? '' : l.meaning));
  const wide = meaning.some(Boolean);
  const runsOf = (l, i) => [l.left, ` ${l.op} `, l.right, ` ${l.equals} `, l.value].map((text, part) => ({ text: text.replace(/ /g, '\u00a0'), color: part === 4 && i === last ? C.accent : C.ink }));
  const under = [k.label && { text: k.label, bold: true, color: C.ink }, k.context && { text: k.context, color: C.text }, slide.takeaway && { text: slide.takeaway, bold: true, color: C.ink }]
    .filter(Boolean).map((r, i, all) => ({ runs: [r], ...(i < all.length - 1 ? { spaceAfter: 6 } : {}) }));
  const uw = Math.min(st.w, 10.4);
  const small = M.id === 'live' ? Math.round(M.label.size * 1.2) : M.body.max;
  const h = st.bottom - top;
  const body = (big) => Math.max(M.body.min, Math.min(M.id === 'live' ? M.body.size : M.body.max, Math.round(big * 0.5)));
  const plan = (size) => {
    const big = Math.round(size * 1.35);
    // O significado fica logo depois da conta mais longa, todos na mesma coluna.
    const long = Math.max(...lines.map((l, i) => runsOf(l, i).reduce((w, r) => w + st.measure(r.text, { size: i === last ? big : size, bold: true, font }), 0)));
    const room = wide ? long / SLACK + 0.03 : st.w;
    const mw = st.w - room - 0.45;
    // Significado longo ocupa mais de uma linha: a altura acompanha.
    const heights = lines.map((_, i) => lineHeight(font, i === last ? big : size) * (i === last ? 1.12 : 1.18)).map((v, i) => (meaning[i] && mw > 0 ? Math.max(v, st.need(meaning[i], mw, { size: small }).h + 0.08) : v));
    const text = under.length ? st.need(under, uw, { size: body(big) }).h + 0.2 : 0;
    const used = heights.reduce((a, b) => a + b, 0) + text + 0.14;
    const fits = used <= h
      && long <= room * SLACK
      && (!wide || mw >= 2.7);
    return { size, big, heights, text, used, room, mw, fits };
  };
  let p;
  for (let size = Math.round(M.number.size * 1.5); size >= M.body.size; size -= 2) { p = plan(size); if (p.fits) break; }
  if (!p?.fits) return false;
  let y = top + (h - p.used) * 0.3;
  lines.forEach((l, i) => {
    const size = i === last ? p.big : p.size;
    // A linha fecha a soma, como no papel, e entra com o resultado.
    st.group = i;
    if (i === last) { st.line(st.x, y + 0.05, st.w, 0, C.rule); y += 0.14; }
    const { el } = st.text([{ runs: runsOf(l, i) }], st.x, y, p.room, p.heights[i], { size, min: size, maxLines: 1, bold: true, font, color: C.ink, valign: 'middle' });
    el.step = { from: l.uses }; // o filme escreve a linha à mão e traz cada resultado de onde ele nasceu
    if (meaning[i]) st.text(meaning[i], st.x + p.room + 0.45, y, p.mw, p.heights[i], { role: 'label', size: small, min: small, color: C.muted, valign: 'middle' });
    y += p.heights[i];
  });
  if (under.length) st.text(under, st.x, y + 0.2, uw, Math.max(p.text - 0.2, 0.2), { size: body(p.big), min: M.body.min });
  st.group = undefined;
  st.scene.form = 'conta';
  return true;
}

function kpiScene(shared, slide) {
  const st = new Stage(shared, slide, 'kpi');
  const { M, C } = st;
  st.header();
  const kpis = (slide.kpis || []).slice(0, 4);
  if (slide.nextStep) st.strip(slide.nextStep, { label: st.S.next });
  const alone = kpis.length === 1;
  if (!alone && slide.takeaway) st.strip(slide.takeaway);
  let top = st.top;
  const h = st.bottom - top;
  // Com um ou dois números sobra altura: o conjunto desce um terço da sobra em vez de colar no título.
  const settle = (used) => { top += Math.max(0, h - used) * 0.35; };
  // Desce o corpo antes de criar a caixa, para que ela não fique mais alta que o número.
  const number = (text, x, y, w, big, color) => st.text(text, x, y, w, lineHeight(st.theme.fonts.title, st.oneLine(text, w, big)), {
    role: 'number', size: st.oneLine(text, w, big), min: big.min, maxLines: 1, bold: true, font: st.theme.fonts.title, color,
  });
  const caption = (k, x, y, w, room, size, color = C.ink) => {
    const runs = [];
    if (k.label) runs.push({ runs: [{ text: k.label, bold: true, color }], spaceAfter: 3 });
    if (k.context) runs.push({ runs: [{ text: k.context, color: C.text }] });
    return runs.length ? st.text(runs, x, y, w, room, { size, min: M.body.min }) : { bottom: y };
  };
  if (!kpis.length) { blocksBody(st); st.footer(); return st.finish(); }

  if (alone) {
    const [k] = kpis;
    const right = [k.context, slide.takeaway].filter(Boolean);
    const lw = right.length ? 7.3 : st.w;
    if (slide.visual?.form === 'conta' && (st.figures || slide.visual.own)) {
      const from = st.scene.elements.length;
      const lines = slideCalc(slide, st.deck.lang);
      if (lines && calcScene(st, k, lines, top)) { st.footer(); return st.finish(); }
      st.scene.elements.length = from;
      if (lines) st.scene.formMissed = 'conta';
    }
    const share = st.figures && slide.visual?.form !== 'lista' ? shareOf(k, slide) : null;
    if (share !== null && shareScene(st, k, right, share, top, number)) { st.footer(); return st.finish(); }
    settle(lineHeight(st.theme.fonts.title, st.oneLine(k.value, lw, M.hero)) + (k.label ? st.need(k.label, lw, { size: M.body.max, bold: true }).h : 0));
    const n = number(k.value, st.x, top, lw, M.hero, C.accent);
    if (k.label) st.text(k.label, st.x, n.bottom + 0.05, lw, st.bottom - n.bottom - 0.05, { size: M.body.max, min: M.body.min, bold: true, color: C.ink });
    if (right.length) {
      const x = st.x + lw + 0.5;
      const paras = right.map((t, i) => ({ runs: [{ text: t, bold: i === 1, color: i === 1 ? C.ink : C.text }], spaceAfter: 14 }));
      // A primeira linha acompanha o topo óptico do número, não o da caixa.
      const drop = (n.el.size / PT) * 0.24;
      st.text(paras, x, top + drop, st.right - x, st.bottom - top - drop, { size: M.body.max, min: M.body.min });
    }
  } else if (kpis.length === 4 && M.id === 'live') {
    const gap = 0.6;
    const cw = (st.w - gap) / 2;
    const ch = (h - 0.3) / 2;
    kpis.forEach((k, i) => {
      const x = st.x + (i % 2) * (cw + gap);
      const y = top + Math.floor(i / 2) * (ch + 0.3);
      if (i === 2) st.line(st.x, y - 0.12, st.w, 0, C.rule);
      const n = number(k.value, x, y, cw, M.number, i ? C.ink : C.accent);
      caption(k, x, n.bottom, cw, y + ch - n.bottom, M.body.size);
    });
  } else {
    // O primeiro indicador prova o título e domina; os demais ficam em coluna, menores.
    const lw = 6.5;
    const captionH = (s) => st.need([{ runs: [{ text: kpis[0].label || ' ', bold: true }], spaceAfter: 3 }, ...(kpis[0].context ? [{ runs: [{ text: kpis[0].context }] }] : [])], lw - 0.4, { size: s }).h + 0.2;
    // O número grande cede altura para a própria legenda caber.
    let heroSize = st.oneLine(kpis[0].value, lw, M.hero);
    const captionSize = M.id === 'live' ? M.body.size : M.body.max;
    while (heroSize > M.hero.min && lineHeight(st.theme.fonts.title, heroSize) + captionH(captionSize) > h) heroSize -= 2;
    const heroH = lineHeight(st.theme.fonts.title, heroSize) + captionH(captionSize);
    if (kpis.length === 2) settle(heroH);
    // Com a coluna ao lado, o número principal desce para perto do meio da altura dela.
    const heroTop = kpis.length === 2 ? top : top + Math.max(0, st.bottom - top - heroH) * 0.4;
    const n = number(kpis[0].value, st.x, heroTop, lw, { size: heroSize, min: M.hero.min }, C.accent);
    const rest = kpis.slice(1);
    const x = st.x + lw + 0.7;
    const w = st.right - x;
    const small = rest.length === 1 ? { size: Math.round(M.number.size * 1.6), min: M.number.min } : M.number;
    const gap = 0.36;
    const rh = (st.bottom - top - gap * (rest.length - 1)) / rest.length;
    const nh = lineHeight(st.theme.fonts.title, small.size);
    const room = (s, k, width, height) => st.need([{ runs: [{ text: k.label || ' ', bold: true }], spaceAfter: 3 }, ...(k.context ? [{ runs: [{ text: k.context }] }] : [])], width, { size: s }).h <= height;
    const size = st.bodySize((s) => rest.every((k) => room(s, k, w, rh - nh)) && room(s, kpis[0], lw - 0.4, st.bottom - n.bottom - 0.1), { max: M.id === 'live' ? M.body.size : M.body.max });
    caption(kpis[0], st.x, n.bottom + 0.05, lw - 0.4, st.bottom - n.bottom - 0.05, size);
    rest.forEach((k, i) => {
      const y = top + i * (rh + gap);
      if (i) st.line(x, y - gap / 2, w, 0, C.rule);
      const r = number(k.value, x, y, w, small, C.ink);
      caption(k, x, r.bottom, w, y + rh - r.bottom, size);
    });
  }
  st.footer();
  return st.finish();
}

// ---------------------------------------------------------------- comparação e processo

function comparisonScene(shared, slide) {
  const columns = (slide.columns || []).filter((c) => c && (c.title || c.items?.length)).slice(0, 3);
  if (columns.length < 2) return textScene(shared, columns.length ? { ...slide, bullets: columns[0].items } : slide);
  const st = new Stage(shared, slide, 'comparison');
  const { C } = st;
  st.header();
  st.closers();
  const pad = 0.3;
  const gap = 0.3;
  const n = columns.length;
  const cw = (st.w - gap * (n - 1)) / n;
  const tw = cw - 2 * pad;
  const rows = Math.max(...columns.map((c) => c.items?.length || 0));
  const top = st.top;
  const height = st.bottom - top;
  const accent = mentioned(slide.title, columns.map((c) => c.title));
  const between = 0.3;
  const icons = itemIcons(st, columns.map((c) => ({ label: c.title, text: (c.items || []).join(' ') })), { some: true });
  const disc = icons ? (st.M.id === 'live' ? 0.95 : 0.7) : 0;
  const iconH = icons ? disc + 0.16 : 0;
  const needRow = (s, r) => Math.max(0.2, ...columns.map((c) => (c.items?.[r] ? st.need(c.items[r], tw, { size: s }).h : 0)));
  const headH = (s) => Math.max(...columns.map((c) => st.need(c.title, tw, { size: s, bold: true }).h));
  const total = (s) => 2 * pad + iconH + headH(s) + Array.from({ length: rows }, (_, r) => needRow(s, r) + between).reduce((a, b) => a + b, 0);
  const size = st.bodySize((s) => total(s) <= height);
  const spare = Math.max(0, height - total(size)) / Math.max(1, rows);
  const extra = Math.min(spare, 0.8);
  const h = Math.min(height, total(size) + extra * rows);
  columns.forEach((c, i) => {
    const x = st.x + i * (cw + gap);
    const strong = i === accent;
    const bg = strong ? C.accent : C.panel;
    const ink = strong ? C.onAccent : C.ink;
    if (icons) st.group = i;
    st.rect(x, top, cw, h, bg);
    if (icons) {
      const fill = strong ? C.onAccent : C.accent;
      st.ellipse(x + pad, top + pad, disc, disc, fill);
      st.icon(icons[i], x + pad + disc * 0.23, top + pad + disc * 0.23, disc * 0.54, strong ? C.accent : C.onAccent, fill);
    }
    st.text(c.title, x + pad, top + pad + iconH, tw, headH(size), { size, bold: true, bg, color: ink });
    let y = top + pad + iconH + headH(size);
    for (let r = 0; r < rows; r += 1) {
      const rh = needRow(size, r) + between + extra;
      st.line(x + pad, y + (between + extra) / 2, tw, 0, strong ? mix(C.onAccent, C.accent, 0.4) : C.rule);
      const item = c.items?.[r];
      if (item) st.text(item, x + pad, y + between / 2 + extra / 2 + 0.12, tw, rh - between / 2 - extra / 2 - 0.1, { size, bg, color: strong ? C.onAccent : C.text });
      y += rh;
    }
  });
  st.group = undefined;
  st.footer();
  return st.finish();
}

function processScene(shared, slide) {
  let steps = itemsOf(slide);
  const st = new Stage(shared, slide, 'process');
  const { C, M } = st;
  st.header();
  st.closers();
  if (steps.length && drawFigure(st, steps, { x: st.x, y: st.top, w: st.w, h: st.bottom - st.top }, FIGURE_TOOLS)) { st.footer(); return st.finish(); }
  steps = ownerAsText(steps);
  const n = steps.length;
  const stairs = M.id !== 'live' && n >= 3 && n <= 6;
  // O primeiro degrau desce um pouco para não parecer sublinhado do título.
  const y0 = st.top + (stairs ? 0.22 : 0);
  const box = { x: st.x, y: y0, w: st.w, h: st.bottom - y0 };
  if (!n) { st.footer(); return st.finish(); }
  const named = mentioned(slide.title, steps.map((s) => s.label));
  const accent = named >= 0 ? named : n - 1;
  if (!stairs) {
    drawRows(st, steps, box, { numbers: { accent }, lead: { accent: -1 } });
    st.footer();
    return st.finish();
  }
  // Escada: a linha desce um degrau por etapa e a ordem fica visível sem setas.
  const gap = 0.3;
  const cw = (box.w - gap * (n - 1)) / n;
  const numSize = 28;
  const numH = lineHeight(st.theme.fonts.title, numSize);
  const labelH = (s) => Math.max(...steps.map((k) => st.need(k.label, cw, { size: s, bold: true }).h));
  const need = (s) => numH + 0.18 + labelH(s) + 0.06 + Math.max(...steps.map((k) => (k.text ? st.need(k.text, cw, { size: s }).h : 0)));
  const size = st.bodySize((s) => need(s) + 0.22 * (n - 1) <= box.h);
  const drop = Math.max(0.12, Math.min(1.2, (box.h - need(size)) / (n - 1)));
  const lh = labelH(size);
  const stroke = C.neutrals[0];
  steps.forEach((step, i) => {
    const x = box.x + i * (cw + gap);
    const y = box.y + i * drop;
    const last = i === n - 1;
    st.line(x, y, last ? cw : cw + gap, 0, stroke, 1.5);
    if (!last) st.line(x + cw + gap, y, 0, drop, stroke, 1.5);
    const color = i === accent ? C.accent : C.ink;
    st.text(String(i + 1), x, y + 0.1, cw, numH, { role: 'number', size: numSize, bold: true, font: st.theme.fonts.title, color });
    st.text(step.label, x, y + 0.14 + numH, cw, lh, { size, bold: true, color: C.ink });
    const ty = y + 0.2 + numH + lh;
    if (step.text) st.text(step.text, x, ty, cw, Math.max(st.need(step.text, cw, { size }).h, 0.3), { size });
    const el = st.scene.elements.at(-1);
    if (el.y + el.h > st.bottom + 0.05) el.overflow = true;
  });
  st.footer();
  return st.finish();
}

function textScene(shared, slide) {
  const st = new Stage(shared, slide, slide.type === 'summary' ? 'summary' : 'blocks');
  st.header();
  if (slide.type === 'summary') {
    const items = itemsOf(slide);
    st.closers();
    const box = { x: st.x, y: st.top, w: st.w, h: st.bottom - st.top };
    if (items.length && !drawFigure(st, items, box, FIGURE_TOOLS)) drawRows(st, items, box, { labelShare: 0.36 });
  } else blocksBody(st);
  st.footer();
  return st.finish();
}

function appendixText(shared, slide) {
  const items = itemsOf(slide);
  const probe = new Stage(shared, slide, 'appendix');
  const size = probe.M.body.min;
  const box = { x: probe.x, y: probe.topFor(contTitle(shared, slide.title, 2)), w: probe.w, h: 0 };
  box.h = probe.bottom - box.y;
  const pages = [];
  let page = [];
  for (const item of items) {
    if (page.length && !fitsRows(probe, [...page, item], box, size)) { pages.push(page); page = []; }
    page.push(item);
  }
  pages.push(page);
  return pages.map((list, i) => {
    const st = new Stage(shared, { ...slide, title: contTitle(shared, slide.title, i) }, 'appendix');
    st.header();
    const need = drawRowsHeight(st, list, box, size);
    if (list.length) drawRows(st, list, { ...box, h: Math.min(box.h, need) }, { size });
    st.footer();
    return st.finish();
  });
}

function drawRowsHeight(st, items, box, size) {
  const labelW = box.w * 0.29;
  const textW = box.w - labelW - 0.4;
  return items.reduce((a, i) => a + Math.max(st.need(i.label, labelW, { size, bold: true }).h, st.need(i.text, textW, { size }).h), 0) + 0.34 * items.length;
}

const contTitle = ({ S }, title, i) => (i ? `${title} (${S.cont}${i > 1 ? `\u00a0${i}` : ''})` : title);

// ---------------------------------------------------------------- tabela

// Respiro extra antes de uma coluna de texto que vem depois de uma de números.
const NUMBER_GAP = 0.3;

function columnWidths(st, header, rows, align, size, total) {
  const font = st.theme.fonts.body;
  const pad = (c) => 0.24 + (c && align[c] !== 'right' && align[c - 1] === 'right' ? NUMBER_GAP : 0);
  const width = (t, bold) => st.measure(glue(t), { font, size, bold });
  const cols = header.map((h, c) => {
    const cells = rows.map((r) => r[c]);
    const longestWord = Math.max(...String(h).split(/\s+/).map((t) => width(t, true)), ...cells.flatMap((t) => glue(t).split(/ +/).map((q) => width(q, true))));
    const natural = Math.max(Math.min(width(h, true), 2.2), ...cells.map((t) => width(t, true)));
    return { min: Math.min(longestWord / SLACK, 3.2) + pad(c), natural: Math.max(longestWord, natural) / SLACK + pad(c), text: align[c] !== 'right' };
  });
  const sum = (k) => cols.reduce((a, c) => a + c[k], 0);
  if (sum('natural') <= total) {
    // A sobra vai para as colunas de texto; se não houver, divide-se por igual.
    const spare = total - sum('natural');
    const texts = cols.filter((c) => c.text).length;
    return cols.map((c) => c.natural + (spare * (c.text ? 1.6 : 1)) / (cols.length + texts * 0.6));
  }
  const free = Math.max(0, total - sum('min'));
  const want = sum('natural') - sum('min');
  const scaled = cols.map((c) => c.min + (want ? (free * (c.natural - c.min)) / want : 0));
  const over = scaled.reduce((a, b) => a + b, 0);
  return over > total ? scaled.map((v) => (v * total) / over) : scaled;
}

function tableScenes(shared, slide, { appendix = false } = {}) {
  const { sources, deck, M, S } = shared;
  let data;
  try { data = resolveTable(slide.table, sources, deck.lang); } catch (error) { return [failedScene(shared, slide, error)]; }
  const layout = appendix ? 'appendix' : 'table';
  const T = M.table;
  const scenes = [];
  const base = new Stage(shared, slide, layout);
  // Colunas demais: cada bloco repete a primeira, que identifica a linha.
  const colSets = [];
  const all = data.header.map((_, i) => i);
  if (all.length <= T.maxCols) colSets.push(all);
  else for (let c = 1; c < all.length; c += T.maxCols - 1) colSets.push([0, ...all.slice(c, c + T.maxCols - 1)]);

  const totalRows = data.rows.length + data.omitted;
  let shownRows = data.rows.length;
  const limitPages = appendix ? 12 : 2;
  let toAppendix = false;

  for (const set of colSets) {
    const header = set.map((i) => data.header[i]);
    const rows = data.rows.map((r) => set.map((i) => r[i] || ''));
    const align = set.map((i) => data.align[i]);
    const aside = !appendix && slide.takeaway && set.length <= (M.id === 'live' ? 2 : 4);
    const asideW = M.id === 'live' ? 3.9 : 3.3;
    const w = aside ? base.w - asideW - 0.5 : base.w;
    const probe = new Stage(shared, slide, layout);
    probe.top = probe.topFor(contTitle(shared, slide.title, 2));
    if (!aside && !appendix && slide.takeaway) { probe.strip(slide.takeaway); }
    const room = probe.bottom - probe.top - (data.omitted ? 0.3 : 0);
    const padY = M.id === 'live' ? 0.2 : 0.14;
    const padL = align.map((a, c) => (c && a !== 'right' && align[c - 1] === 'right' ? 0.1 + NUMBER_GAP : !c && data.highlightRow === undefined ? 0 : 0.1));
    const measureRows = (size, list) => {
      const colW = columnWidths(probe, header, rows, align, size, w);
      const h = (r, bold) => Math.max(...r.map((t, c) => probe.need(t || ' ', colW[c] - padL[c] - 0.1, { size, bold }).h)) + padY;
      return { colW, headH: h(header, true), rowH: list.map((r, i) => h(r, i === data.highlightRow)) };
    };
    const packs = (size, maxRows = T.maxRows) => {
      const m = measureRows(size, rows);
      const pages = [];
      let page = { from: 0, rows: [], used: m.headH };
      rows.forEach((r, i) => {
        if (page.rows.length && (page.rows.length >= maxRows || page.used + m.rowH[i] > room)) {
          pages.push(page);
          page = { from: i, rows: [], used: m.headH };
        }
        page.rows.push(r);
        page.used += m.rowH[i];
      });
      pages.push(page);
      return { m, pages, size };
    };
    let best = packs(T.min);
    for (let size = T.max; size > T.min; size -= 1) {
      const trial = packs(size);
      if (trial.pages.length <= best.pages.length) { best = trial; break; }
    }
    let { pages } = best;
    if (pages.length > limitPages) {
      if (!appendix) { pages = pages.slice(0, 1); toAppendix = true; } else pages = pages.slice(0, limitPages);
      shownRows = pages.reduce((a, p) => a + p.rows.length, 0);
    }
    if (pages.length > 1 && !toAppendix && shownRows === data.rows.length) {
      // Divide por igual em vez de deixar uma linha sozinha na última página.
      const even = packs(best.size, Math.ceil(rows.length / pages.length));
      if (even.pages.length === pages.length) pages = even.pages;
    }
    let extra = null;
    pages.forEach((page, p) => {
      const st = new Stage(shared, { ...slide, title: contTitle(shared, slide.title, scenes.length) }, layout);
      const { C } = st;
      st.header();
      if (!aside && !appendix && p === 0) st.strip(slide.takeaway);
      const { m, size } = best;
      const need = page.rows.map((_, i) => m.rowH[page.from + i]);
      const noteH = shownRows < totalRows ? 0.32 : 0;
      const free = probe.bottom - probe.top - noteH - m.headH - need.reduce((a, b) => a + b, 0);
      // Poucas linhas ganham respiro, até dobrar; as continuações repetem a altura da primeira página.
      extra ??= Math.max(0, Math.min(free / page.rows.length, (m.rowH[page.from] || 0.3) * (page.rows.length > 6 ? 0.6 : 1)));
      const rowH = [m.headH, ...need.map((v) => v + extra)];
      const highlightRow = data.highlightRow >= page.from && data.highlightRow < page.from + page.rows.length ? data.highlightRow - page.from : undefined;
      const h = rowH.reduce((a, b) => a + b, 0);
      st.push({
        kind: 'table', x: st.x, y: st.top, w, h, colW: m.colW, rowH, header: header.map(glue), rows: page.rows.map((r) => r.map(glue)), align, padL, size,
        ...(highlightRow !== undefined ? { highlightRow } : {}),
        font: st.theme.fonts.body, bg: st.scene.bg,
        colors: { head: C.muted, text: C.text, rule: C.rule, headRule: C.muted, highlight: C.accent, highlightBg: C.panel },
        overflow: h > st.bottom - st.top + 0.05,
        alt: `${S.tableName}: ${slide.title}. ${S.table(page.rows.length, header.length)}: ${header.join(', ')}.`,
      });
      if (noteH) {
        st.text(`${S.of(shownRows, totalRows)}; ${toAppendix ? S.inAppendix : S.inFile}`, st.x, st.top + h + 0.08, w, 0.24, { role: 'source', size: M.source.size + 1, color: C.muted, maxLines: 1 });
      }
      if (aside && p === 0) {
        const x = st.x + w + 0.5;
        st.text(slide.takeaway, x, st.top + 0.04, asideW, st.bottom - st.top, { size: M.body.max, min: M.body.min, bold: true, color: C.ink });
      }
      st.footer();
      scenes.push(st.finish());
    });
  }
  if (toAppendix) shared.appendix.push({ ...slide, type: 'appendix', takeaway: '', notes: slide.notes, title: `${slide.title} (${S.annex})` });
  return scenes;
}

// ---------------------------------------------------------------- gráfico

const cleanName = (name, unit) => {
  const m = String(name).match(/^(.*?)\s*[([]([^)\]]*)[)\]]\s*$/);
  return m && m[1] && plain(m[2]) === plain(unit) ? m[1] : String(name);
};

function pickHighlight(data, title, kind) {
  const { categories, series } = data;
  if (data.highlight) {
    const i = categories.indexOf(data.highlight);
    if (i >= 0) return { i, s: accentSeries(data, title), also: kind === 'line' || kind === 'pie' ? [] : together(data, i, title) };
    const s = series.findIndex((q) => q.name === data.highlight);
    if (s >= 0 && series.length > 1) return { i: null, s };
  }
  // "Passou de X em jan para Y em abr": no tempo, o ponto que interessa é o de chegada.
  const named = data.isTime ? categories.findLastIndex((c) => mentioned(title, [c]) === 0) : mentioned(title, categories);
  if (named >= 0 && kind !== 'line') return { i: named, s: accentSeries(data, title) };
  if (series.length > 1) return { i: null, s: accentSeries(data, title) };
  if (kind === 'line') return { i: null, s: 0 };
  const values = series[0].values;
  const said = saidInTitle(title, values);
  if (said >= 0) return { i: said, s: 0 };
  if (data.isTime) {
    const real = values.map((v, i) => (v !== null && !series[0].forecast?.[i] ? i : -1)).filter((i) => i >= 0);
    return { i: real.at(-1) ?? values.length - 1, s: 0 };
  }
  let best = 0;
  const last = data.othersCount ? values.length - 1 : values.length;
  for (let i = 1; i < last; i += 1) if ((values[i] ?? -Infinity) > (values[best] ?? -Infinity)) best = i;
  return { i: best, s: 0 };
}

// O último número do título, se for o de um único ponto: "R$ 1,98 milhão" e 1.980 têm os mesmos algarismos.
const digits = (t) => String(t).replace(/\D/g, '').replace(/^0+|0+$/g, '');
const sameDigits = (a, b) => digits(a).length > 1 && digits(a) === digits(b);

function saidInTitle(title, values) {
  const number = digits(String(title || '').match(/\d[\d.,]*/g)?.at(-1) || '');
  if (number.length < 2) return -1;
  const hits = values.map((v, i) => (v !== null && digits(v) === number ? i : -1)).filter((i) => i >= 0);
  return hits.length === 1 ? hits[0] : -1;
}

// Categorias que provam o título junto com a principal: as que o gráfico pede e as ligadas a ela no título ("Fiscal e Estoque concentram").
function together(data, i, title) {
  const { categories } = data;
  const t = plain(title);
  // O título costuma encurtar o nome: "Rota Clara" por "Transportes Rota Clara". Vale se só uma categoria termina assim.
  const forms = (c) => {
    const tail = plain(c).split(' ').slice(-2).join(' ');
    return categories.filter((o) => plain(o).endsWith(tail)).length === 1 && tail.includes(' ') ? [plain(c), tail] : [plain(c)];
  };
  const joined = (a, b) => [' e ', ' and ', ' y ', ', '].some((j) => ` ${t} `.includes(` ${a}${j}${b} `));
  const pair = (a, b) => forms(a).some((x) => forms(b).some((y) => joined(x, y) || joined(y, x)));
  return categories.map((c, k) => (k !== i && (data.highlights?.includes(c) || pair(categories[i], c)) ? k : -1)).filter((k) => k >= 0);
}

function accentSeries(data, title) {
  const named = mentioned(title, data.series.map((s) => cleanName(s.name, data.unit)));
  if (named >= 0) return named;
  const actual = data.series.map((s, i) => (s.forecast?.every(Boolean) ? -1 : i)).filter((i) => i >= 0);
  return actual.length ? actual.at(-1) : 0;
}

const readable = (bg, C) => [C.onAccent, C.ink, C.bg, 'FFFFFF', '000000'].sort((a, b) => contrast(b, bg) - contrast(a, bg))[0];

// Monta o El de gráfico já com geometria: área de plotagem, eixo, cores e rótulos.
// pptx.js grava a mesma área como layout manual, por isso prévia e arquivo coincidem.
function buildChart(st, data, title, box) {
  const { M, C, S, measure } = st;
  const lang = st.deck.lang || 'pt-BR';
  const font = st.theme.fonts.body;
  const size = M.label.size;
  const small = M.label.min;
  const all = data.series.flatMap((s) => s.values);
  let kind = data.kind;
  const count = data.categories.length;
  if (kind === 'pie' && (count > 4 || data.series.length > 1)) kind = 'bar';
  if (kind === 'line' && (count < 3 || !data.isTime)) kind = count < 3 || data.series.length === 1 ? 'column' : 'line';
  if (kind === 'stacked' && data.series.length < 2) kind = 'column';
  const width = (t, bold = false, s = size) => measure(t, { font, size: s, bold });
  const names = data.series.map((s) => cleanName(s.name, data.unit));
  const wrapped = (t, w, s = size) => wrapText({ paras: [{ runs: [{ text: t }] }], font, size: s }, measure, w).length;
  const widestCat = Math.max(...data.categories.map((c) => width(c)));

  // Nome longo não cabe sob a coluna sem girar: a coluna deita e vira barra.
  const slot0 = box.w / count;
  const longNames = data.categories.some((c) => wrapped(c, slot0 * 0.88) > 2 || Math.max(...c.split(/\s+/).map((q) => width(q))) > slot0 * 0.88);
  if (kind === 'column' && longNames && !data.isTime) kind = 'bar';
  const horizontal = kind === 'bar' || (kind === 'stacked' && longNames && !data.isTime);
  const hl = pickHighlight(data, title, kind);
  const fmt = chooseFormat(all, data.unit, lang, data.type);
  const fv = (v) => formatValue(v, fmt);
  const lh = lineHeight(font, size);
  const isLine = kind === 'line';
  const isPie = kind === 'pie';
  const stacked = kind === 'stacked';
  const multi = data.series.length > 1;

  // Cores por marca: ênfase só no que prova o título.
  let pool = 0;
  const base = data.series.map((_, s) => (multi ? (s === hl.s && hl.i === null ? C.accent : C.neutrals[pool++ % 3]) : C.neutrals[0]));
  if (isLine && !multi) base[0] = C.accent;
  const marks = data.series.map((serie, s) => serie.values.map((v, i) => {
    let color = base[s];
    if (isPie) color = i === hl.i ? C.accent : C.neutrals[(i - (i > hl.i ? 1 : 0)) % 3];
    else if (!isLine && (hl.i === i || hl.also?.includes(i)) && s === hl.s) color = C.accent;
    const forecast = Boolean(serie.forecast?.[i]);
    return forecast && !isLine ? { fill: mix(color, C.bg, 0.25), line: color, dash: true, color } : { fill: color, color };
  }));

  const el = {
    kind: 'chart', x: box.x, y: box.y, w: box.w, h: box.h, chartKind: kind, horizontal, stacked,
    data: { categories: data.categories.map(String), series: data.series.map((s, i) => ({ name: names[i], values: s.values, ...(s.forecast ? { forecast: s.forecast } : {}) })) },
    colors: { accent: C.accent, series: base, text: C.text, ink: C.ink, muted: C.muted, grid: mix(C.rule, C.bg, 0.65), axis: C.neutrals[0], bg: C.bg },
    highlight: hl.i !== null ? [hl.i, ...(hl.also || [])].map((k) => data.categories[k]).join(', ') : names[hl.s], hl, fmt, unit: data.unit, font, size, marks, labelPoints: [], labelStyle: {},
  };
  const label = (s, i, style) => { el.labelPoints.push({ s, i }); el.labelStyle[`${s}:${i}`] = style; };
  const accentLabel = { color: C.accent, bold: true };
  const plainLabel = { color: C.text, bold: false };

  if (isPie) {
    const total = all.reduce((a, b) => a + (b || 0), 0);
    el.pieLabels = data.categories.map((c, i) => ({ text: `${c}\n${data.type === 'percent' ? fv(all[i]) : `${Math.round((100 * all[i]) / total)}%`}` }));
    el.piePercent = data.type !== 'percent';
    data.categories.forEach((_, i) => label(0, i, i === hl.i ? accentLabel : plainLabel));
    const lw = Math.max(...data.categories.map((c) => width(c, true))) / SLACK;
    const d = Math.min(box.h - 2 * (2 * lh + 0.15), box.w - 2 * (lw + 0.25));
    const dia = Math.max(1.5, d);
    el.plot = { x: (box.w - dia) / 2, y: (box.h - dia) / 2, w: dia, h: dia };
    return el;
  }

  // O eixo tem escala própria: "4 mi" em vez de "4,0 mi" quando os passos são redondos.
  const tickFormat = (ticks) => {
    const f = { ...chooseFormat(ticks, data.unit, lang, data.type), scale: fmt.scale, suffix: fmt.suffix, decimals: Math.min(2, decimalsFor(ticks, fmt.scale)) };
    // A unidade já está escrita acima do gráfico: os números do eixo não a repetem.
    return f.prefix ? { ...f, prefix: '', suffix: fmt.scale && !fmt.rescaled ? fmt.suffix : '' } : f;
  };
  const numeric = all.filter((v) => v !== null);
  const sums = data.categories.map((_, i) => data.series.reduce((a, s) => a + Math.max(0, s.values[i] || 0), 0));
  const top = stacked ? Math.max(...sums) : Math.max(...numeric, isLine ? -Infinity : 0);
  const low = Math.min(...numeric, isLine ? Infinity : 0);

  if (isLine) {
    // Eixo a partir do zero: cortado, uma variação de 1% enche o gráfico e engana.
    el.axis = { ...niceAxis(low, top, true), visible: true };
    const ticks = axisTicks(el.axis);
    el.tickFmt = tickFormat(ticks);
    const left = Math.max(...ticks.map((t) => width(formatValue(t, el.tickFmt), false, small))) / SLACK + 0.12;
    const ends = data.series.map((s) => lastIndex(s.values));
    el.endNames = data.series.map((s, k) => (s.forecast?.some(Boolean) && (!s.forecast.every(Boolean) || !S.forecastWords.test(names[k])) ? `${names[k]} (${S.forecast.toLowerCase()})` : names[k]));
    const endName = (s) => (multi ? `${el.endNames[s]} ` : '');
    let endW = Math.max(...ends.map((i, s) => width(`${endName(s)}${fv(data.series[s].values[i])}`, s === hl.s))) / SLACK + 0.16;
    el.nameOnEnd = multi && endW <= box.w * 0.34;
    if (multi && !el.nameOnEnd) {
      endW = Math.max(...ends.map((i, s) => width(fv(data.series[s].values[i]), true))) / SLACK + 0.16;
      el.keyNeeded = true;
    }
    el.plot = { x: left, y: lh + 0.12, w: box.w - left - endW, h: box.h - 2 * lh - 0.32 };
    // O rótulo do ponto mais baixo precisa de um passo livre acima dos nomes do eixo.
    const under = (v) => ((v - el.axis.min) / (el.axis.max - el.axis.min)) * el.plot.h;
    if (low < 0 && under(low) < lh + 0.12) el.axis.min = Number((el.axis.min - el.axis.step).toPrecision(12));
    const step = el.plot.w / count;
    el.skip = Math.max(1, Math.ceil((widestCat / SLACK + 0.08) / step));
    const Y = (v) => el.plot.y + el.plot.h * (1 - (v - el.axis.min) / (el.axis.max - el.axis.min));
    ends.forEach((i, s) => { if (i >= 0) label(s, i, { ...(s === hl.s ? accentLabel : { color: readableOn(base[s], C), bold: false }), pos: 'r' }); });
    // Rótulos de fim de linha que se tocam são afastados na vertical.
    const order = ends.map((i, s) => ({ s, y: i >= 0 ? Y(data.series[s].values[i]) : 0 })).filter((o) => ends[o.s] >= 0).sort((a, b) => a.y - b.y);
    const placed = spread(order.map((o) => o.y), lh * 0.98, el.plot.y - lh, box.h - lh * 1.5);
    order.forEach((o, k) => { const d = placed[k] - o.y; if (Math.abs(d) > 0.01) el.labelStyle[`${o.s}:${ends[o.s]}`].dy = d; });
    // Pontos-chave da linha em destaque: o citado, extremos e início, se não se atropelam.
    const values = data.series[hl.s].values;
    const last = ends[hl.s];
    const taken = [last];
    const span = Math.max(...values.filter((v) => v !== null).map((v) => width(fv(v), true))) + 0.12;
    const candidates = [hl.i, values.indexOf(Math.max(...values.filter((v) => v !== null))), values.indexOf(Math.min(...values.filter((v) => v !== null))), values.findIndex((v) => v !== null)];
    candidates.forEach((i, k) => {
      if (i === null || i < 0 || values[i] === null || taken.includes(i)) return;
      if (multi && k > 0 && !(k === 3 && cites(title, values[i]))) return;
      if (taken.some((t) => Math.abs(t - i) * step < span * (t === last ? 0.75 : 1))) return;
      const around = [values[i - 1], values[i + 1]].filter((v) => v !== null && v !== undefined);
      const below = around.length && around.every((v) => v >= values[i]);
      if (below && under(values[i]) < lh + 0.1 && k > 0) return;
      taken.push(i);
      // No começo da linha o rótulo centrado invadiria os números do eixo.
      const dx = width(fv(values[i]), k === 0) / 2 + 0.04 - (i + 0.5) * step;
      // Com outra linha logo abaixo, o rótulo vai para cima; com outra logo acima, para baixo.
      const rivals = data.series.map((q, j) => (j === hl.s ? null : q.values[i])).filter((v) => v !== null && v !== undefined);
      const down = rivals.length ? rivals.some((v) => v >= values[i]) && rivals.every((v) => v >= values[i]) : below;
      label(hl.s, i, { ...(k === 0 ? accentLabel : plainLabel), pos: down && under(values[i]) >= lh + 0.1 ? 'b' : 't', dot: true, ...(dx > 0 ? { dx } : {}) });
    });
    if (last >= 0) el.labelStyle[`${hl.s}:${last}`].dot = true;
    return el;
  }

  // Barras e colunas: o eixo parte do zero e some quando os valores cabem nas barras.
  el.axis = { min: Math.min(0, low), max: Math.max(top, 0) || 1, step: null, visible: false };
  const groups = stacked ? 1 : data.series.length;
  const labelEvery = M.id === 'read' || count <= 6 || !data.isTime;
  const widest = (f) => Math.max(...numeric.map((v) => width(formatValue(v, f), true))) / SLACK;
  let widestValue = widest(fmt);
  // Barras agrupadas são estreitas: "R$ 398,5 mil" vira "398,5 mil" e, se preciso, "398,5"; o que sai vai para a linha acima do gráfico.
  if (multi && !stacked && !horizontal) {
    const slot = box.w / count;
    const room = (slot / (groups + gapFor(slot, groups, 1.5) / 100)) * 1.05;
    for (const short of [{ ...fmt, prefix: '' }, ...(fmt.scale ? [{ ...fmt, prefix: '', suffix: '' }] : [])]) {
      if (widestValue <= room) break;
      el.labelFmt = short;
      widestValue = widest(short);
    }
    if (el.labelFmt && !el.labelFmt.suffix) el.unitNote = fmt.suffix.trim();
  }
  const lv = (v) => formatValue(v, el.labelFmt || fmt);
  if (horizontal) {
    // A coluna de nomes alarga até 48% antes de se admitir que o texto não coube.
    const tooTall = (w, slack = 0.97) => data.categories.some((c) => wrapped(c, w * slack) * lh > (box.h / count) * 1.02);
    const share = [0.36, 0.42, 0.48].find((q) => !tooTall(box.w * q)) ?? 0.48;
    const catW = Math.min(box.w * share, widestCat / SLACK + 0.06);
    const pad = stacked ? 0.1 : widestValue + 0.16;
    el.plot = { x: catW + 0.12, y: 0, w: box.w - catW - 0.12 - pad, h: box.h };
    if (low < 0 && !stacked) makeRoomBelow(el.axis, widestValue + 0.12, el.plot.w);
    el.catW = catW;
    if (tooTall(catW, 1)) el.overflow = true;
    const slot = box.h / count;
    el.gapWidth = gapFor(slot, groups, 0.62);
  } else {
    const slot = box.w / count;
    el.skip = Math.max(1, Math.ceil((widestCat / SLACK) / slot));
    if (!data.isTime) el.skip = 1;
    const catLines = el.skip > 1 ? 1 : Math.max(...data.categories.map((c) => wrapped(c, slot * 0.92)));
    el.catLines = catLines;
    const sideNames = stacked ? Math.min(box.w * 0.26, Math.max(...names.map((n) => width(n, true))) / SLACK + 0.2) : 0;
    el.sideW = sideNames;
    el.plot = { x: 0, y: stacked ? 0.05 : lh + 0.08, w: box.w - sideNames, h: box.h - (stacked ? 0.05 : lh + 0.08) - catLines * lh - 0.16 };
    if (low < 0 && !stacked) makeRoomBelow(el.axis, lh + 0.1, el.plot.h);
    // Rótulo mais largo que a coluna, na primeira ou na última, não pode sair do gráfico.
    const spill = stacked ? 0 : Math.max(0, (widestValue - slot) / 2);
    el.plot.x += spill;
    el.plot.w -= 2 * spill;
    el.gapWidth = gapFor(el.plot.w / count, groups, 1.5);
  }
  const slot = horizontal ? el.plot.h / count : el.plot.w / count;
  const bar = slot / (groups + el.gapWidth / 100);
  const fitsAbove = horizontal ? bar >= lh * 0.85 || groups === 1 : widestValue <= (groups === 1 ? slot * 0.98 : bar * 1.05);
  data.series.forEach((serie, s) => serie.values.forEach((v, i) => {
    if (v === null) return;
    const isHl = s === hl.s && (hl.i === null || hl.i === i || Boolean(hl.also?.includes(i)));
    if (stacked) {
      const length = (Math.abs(v) / (el.axis.max - el.axis.min)) * (horizontal ? el.plot.w : el.plot.h);
      const roomy = horizontal ? length > widestValue + 0.1 && bar > lh : length > lh * 1.15 && bar > widestValue;
      if (roomy) label(s, i, { color: readable(marks[s][i].fill, C), bold: s === hl.s, pos: 'ctr' });
      return;
    }
    const ends = [0, count - 1, serie.values.indexOf(top), ...(low < 0 ? [serie.values.indexOf(low)] : [])];
    const inHl = hl.i === i;
    // Rótulo largo ao lado de coluna mais alta ficaria por cima dela; o valor passa para o texto ao lado.
    if (!horizontal && groups === 1 && width(lv(v), isHl) / 2 > slot - bar / 2 && [i - 1, i + 1].some((k) => serie.values[k] > v)) {
      if (i === 0 && !multi) el.startNote = `${fv(v)} ${S.inUnit} ${data.categories[0]}`;
      return;
    }
    if ((labelEvery && fitsAbove) || (isHl && hl.i !== null) || (groups === 1 && ends.includes(i) && farFrom(i, hl.i, slot, widestValue)) || (inHl && fitsAbove)) {
      label(s, i, { ...(isHl ? accentLabel : plainLabel), pos: 'outEnd' });
    }
  }));
  el.keyNeeded = multi && (horizontal || !stacked);
  // Sem rótulo em todas as barras do grupo (ou em nenhum segmento da pilha), quem dá os valores é o eixo.
  if (multi && el.labelPoints.length < (stacked ? 1 : numeric.length)) valueAxis();
  return el;

  function valueAxis() {
    delete el.labelFmt;
    delete el.unitNote;
    // Rótulo mais largo que a coluna cobriria a vizinha; o valor em destaque já vai no texto ao lado.
    if (!horizontal || low < 0) Object.assign(el, { labelPoints: [], labelStyle: {} });
    el.axis = { ...niceAxis(Math.min(0, low), Math.max(top, 0), true), visible: true };
    const ticks = axisTicks(el.axis);
    el.tickFmt = tickFormat(ticks);
    const need = Math.max(...ticks.map((t) => width(formatValue(t, el.tickFmt)))) / SLACK;
    if (horizontal) {
      const right = el.labelPoints.length ? box.w - el.plot.x - el.plot.w : need / 2 + 0.04;
      el.plot = { x: el.plot.x, y: lh + 0.1, w: box.w - el.plot.x - right, h: box.h - lh - 0.1 };
      el.gapWidth = gapFor(el.plot.h / count, groups, 0.62);
    } else {
      const right = el.sideW || 0;
      const above = el.labelPoints.length ? lh + 0.08 : lh / 2;
      el.plot = { x: need + 0.14, y: above, w: box.w - need - 0.14 - right, h: el.plot.y + el.plot.h - above };
      el.gapWidth = gapFor(el.plot.w / count, groups, 1.5);
    }
  }
}

const farFrom = (i, hl, slot, w) => hl === null || Math.abs(i - hl) * slot > w;
const readableOn = (color, C) => (contrast(color, C.bg) >= 4.5 ? color : C.text);
const lastIndex = (values) => { for (let i = values.length - 1; i >= 0; i -= 1) if (values[i] !== null) return i; return -1; };
const gapFor = (slot, groups, maxBar) => Math.round(Math.max(45, Math.min(400, (slot / Math.min(maxBar, slot / (groups + 0.5)) - groups) * 100)));

// Os nomes das categorias ficam no extremo do eixo; o valor da barra negativa precisa de espaço antes deles.
function makeRoomBelow(axis, need, length) {
  const share = Math.min(0.5, need / length);
  axis.min = Number((axis.max - (axis.max - axis.min) / (1 - share)).toPrecision(6));
}

function decimalsFor(values, scale) {
  let d = 0;
  while (d < 3 && values.some((v) => { const q = v / 1000 ** scale; return Math.abs(q - Number(q.toFixed(d))) > 1e-9; })) d += 1;
  return d;
}

export function axisTicks(axis) {
  if (!axis.step) return [];
  const n = Math.round((axis.max - axis.min) / axis.step);
  return Array.from({ length: n + 1 }, (_, i) => Number((axis.min + i * axis.step).toPrecision(12)));
}

// Afasta posições ordenadas até a distância mínima, sem sair de [from, to].
function spread(ys, min, from, to) {
  const out = [...ys];
  for (let i = 1; i < out.length; i += 1) out[i] = Math.max(out[i], out[i - 1] + min);
  const over = out.length ? out.at(-1) - to : 0;
  if (over > 0) {
    out[out.length - 1] -= over;
    for (let i = out.length - 2; i >= 0; i -= 1) out[i] = Math.min(out[i], out[i + 1] - min);
  }
  if (out.length && out[0] < from) out[0] = from;
  return out;
}

function chartAlt(st, el, data) {
  const { S } = st;
  const f = (v) => (v === null ? S.noData : formatValue(v, el.fmt));
  const { categories, series } = el.data;
  const pick = categories.length > 12 ? [0, Math.floor(categories.length / 2), categories.length - 1] : categories.map((_, i) => i);
  const parts = series.map((s) => `${s.name}: ${pick.map((i) => `${categories[i]} ${f(s.values[i])}`).join(', ')}`);
  return `${S.chart[el.chartKind]}: ${st.slide.title}. ${S.highlight}: ${el.highlight}. ${parts.join('. ')}${data.unit && !el.fmt.prefix && !el.fmt.suffix ? ` (${data.unit})` : ''}.`;
}

// Categoria sem nenhum valor não ganha lugar vazio no gráfico; a legenda diz quantas são.
function withoutEmpty(data) {
  if (data.isTime || data.kind === 'line') return data;
  const keep = data.categories.map((_, i) => data.series.some((s) => s.values[i] !== null));
  const empty = keep.filter((k) => !k).length;
  if (!empty) return data;
  const pick = (list) => list.filter((_, i) => keep[i]);
  return { ...data, empty, categories: pick(data.categories), series: data.series.map((s) => ({ ...s, values: pick(s.values), ...(s.forecast ? { forecast: pick(s.forecast) } : {}) })) };
}

function chartScene(shared, slide) {
  const { sources, deck, M, S } = shared;
  let data;
  try { data = withoutEmpty(resolveChart(slide.chart, sources, deck.lang)); } catch (error) { return failedScene(shared, slide, error); }
  const st = new Stage(shared, slide, 'chart');
  const { C } = st;
  st.header();
  if (slide.nextStep) st.strip(slide.nextStep, { label: S.next });
  const font = st.theme.fonts.body;
  const size = M.label.size;
  const lh = lineHeight(font, size);
  const asideW = M.id === 'live' ? 3.9 : 3.3;
  // Sem nada a dizer ao lado, o gráfico ocupa a largura toda.
  const silent = !slide.takeaway && !itemsOf(slide).length && !data.annotation && !slide.chart.annotation
    && calloutPoint(buildChart(st, data, slide.title, { x: 0, y: 0, w: st.w, h: 4 }), data, slide).value === null;
  const w = silent ? st.w : st.w - asideW - 0.55;

  // Legenda do que se mede: nome, unidade e recorte.
  const unit = chooseFormat(data.series.flatMap((s) => s.values), data.unit, deck.lang || 'pt-BR', data.type).rescaled || data.unit || '';
  const caption = [];
  caption.push(data.series.length === 1 ? cleanName(data.series[0].name, data.unit) : '');
  let line = caption[0];
  const note = buildChart(st, data, slide.title, { x: st.x, y: st.top, w, h: st.bottom - st.top }).unitNote;
  if (note) line = `${S.inUnit[0].toUpperCase()}${S.inUnit.slice(1)} ${[unit, note].filter(Boolean).join(' ')}`;
  // "% com divergência" já diz a unidade.
  else if (unit && plain(unit) !== plain(line) && !(unit === '%' && line.includes('%'))) line += line ? `, ${S.inUnit} ${unit}` : `${S.inUnit[0].toUpperCase()}${S.inUnit.slice(1)} ${unit}`;
  if (data.granularity === 'month') line += `${line ? ', ' : ''}${S.perMonth}`;
  if (data.omitted) line += `${line ? ' ' : ''}(${S.omitted(data.omitted)})`;
  if (data.empty) line += `${line ? ' ' : ''}(${S.empty(data.empty)})`;
  let y = st.top;
  if (line) {
    st.text(line, st.x, y, w, lh + 0.02, { role: 'label', size, min: M.label.min, color: C.muted, maxLines: 1, softLines: true });
    y += lh + 0.12;
  }
  const cut = forecastCut(data);
  const probe = buildChart(st, data, slide.title, { x: st.x, y, w, h: st.bottom - y });
  const isTimeAxis = !probe.horizontal && probe.chartKind !== 'pie';
  const someForecast = data.series.some((s) => s.forecast?.some(Boolean));
  const divider = isTimeAxis && cut > 0;
  if (probe.keyNeeded || (someForecast && !divider && data.series.length === 1)) {
    y = drawKey(st, probe, data, y, w, lh, size) + 0.12;
  }
  if (divider) y += lh + 0.02;
  const el = buildChart(st, data, slide.title, { x: st.x, y, w, h: st.bottom - y });
  el.alt = chartAlt(st, el, data);
  st.push(el);
  if (divider) {
    // Marca onde acaba o realizado: filete tracejado e os dois nomes junto dele.
    const px = el.x + el.plot.x + (el.plot.w * cut) / data.categories.length;
    const ly = y - lh - 0.02;
    st.line(px, ly + 0.02, 0, el.y + el.plot.y + el.plot.h - ly - 0.02, C.muted, 0.75, true);
    const half = Math.max(measureWidth(st, S.actual, size), measureWidth(st, S.forecast, size)) / SLACK + 0.05;
    const leftX = Math.max(st.x, px - 0.1 - half);
    st.text(S.actual, leftX, ly, px - 0.1 - leftX, lh + 0.02, { role: 'label', size, color: C.muted, align: 'right', maxLines: 1 });
    st.text(S.forecast, px + 0.1, ly, Math.max(half, 0.4), lh + 0.02, { role: 'label', size, color: C.muted, maxLines: 1 });
  }
  if (el.stacked && !el.horizontal) stackNames(st, el, size, lh);
  if (!silent) drawAside(st, el, data, { x: st.right - asideW, y: st.top, w: asideW, h: st.bottom - st.top });
  st.footer();
  return st.finish();
}

const measureWidth = (st, text, size) => st.measure(text, { font: st.theme.fonts.body, size });

// Índice da primeira categoria prevista, quando todas as séries mudam no mesmo ponto.
function forecastCut(data) {
  const starts = data.series.filter((s) => s.forecast && !s.forecast.every(Boolean)).map((s) => s.forecast.indexOf(true));
  if (!starts.length || starts.some((v) => v !== starts[0])) return -1;
  return starts[0];
}

function drawKey(st, el, data, y, w, lh, size) {
  const { C, S } = st;
  const single = data.series.length === 1;
  const forecastIndex = data.series[0].forecast?.indexOf(true) ?? -1;
  const items = single
    ? [{ name: S.actual, mark: { fill: C.neutrals[0] } }, { name: S.forecast, mark: { ...el.marks[0][forecastIndex], fill: mix(C.neutrals[0], C.bg, 0.25), line: C.neutrals[0] } }]
    : el.data.series.map((s, i) => {
      const whole = s.forecast?.every(Boolean);
      const color = el.colors.series[i];
      const name = whole && !S.forecastWords.test(s.name) ? `${s.name} (${S.forecast.toLowerCase()})` : s.name;
      return { name, strong: i === el.hl.s && el.hl.i === null, mark: whole && el.chartKind !== 'line' ? { fill: mix(color, C.bg, 0.25), line: color, dash: true } : { fill: color } };
    });
  let x = st.x;
  const sq = size / PT * 0.72;
  for (const item of items) {
    const tw = st.measure(item.name, { font: st.theme.fonts.body, size, bold: item.strong }) / SLACK + 0.04;
    if (x > st.x && x + sq + 0.08 + tw > st.x + w) { x = st.x; y += lh + 0.06; }
    st.push({ kind: 'shape', shape: 'rect', x, y: y + (lh - sq) / 2, w: sq, h: sq, fill: item.mark.fill, ...(item.mark.line ? { line: item.mark.line, lineW: 1, dash: 'dash' } : {}), decorative: true });
    const room = Math.min(tw, st.x + w - x - sq - 0.08);
    st.text(item.name, x + sq + 0.08, y, room, lh + 0.02, { role: 'label', size, min: st.M.label.min, bold: item.strong, color: item.strong ? C.accent : C.text, maxLines: 1 });
    x += sq + 0.08 + tw + 0.3;
  }
  return y + lh;
}

// Colunas empilhadas: o nome da série fica ao lado do segmento da última coluna.
function stackNames(st, el, size, lh) {
  const { C } = st;
  const i = el.data.categories.length - 1;
  const span = el.axis.max - el.axis.min;
  let acc = 0;
  const mids = el.data.series.map((s) => {
    const v = Math.max(0, s.values[i] || 0);
    const mid = acc + v / 2;
    acc += v;
    return el.y + el.plot.y + el.plot.h * (1 - mid / span);
  });
  const order = mids.map((y, s) => ({ y, s })).sort((a, b) => a.y - b.y || b.s - a.s);
  const placed = spread(order.map((o) => o.y), lh * 1.02, el.y + lh / 2, el.y + el.plot.y + el.plot.h - lh / 2);
  const slot = el.plot.w / el.data.categories.length;
  const bar = slot / (1 + el.gapWidth / 100);
  const x = el.x + el.plot.x + el.plot.w - (slot - bar) / 2 + 0.12;
  order.forEach((o, k) => {
    const strong = o.s === el.hl.s;
    st.text(el.data.series[o.s].name, x, placed[k] - lh / 2 - 0.01, el.x + el.w - x + 0.1, lh + 0.02, {
      role: 'label', size, min: st.M.label.min, maxLines: 1, bold: strong, color: strong ? C.accent : C.text,
    });
  });
}

const cites = (text, value) => (String(text || '').match(/\d[\d.,]*/g) || []).some((n) => sameDigits(n, value));
const withoutTime = (text) => String(text || '').replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?|\b(19|20)\d{2}\b/g, '');

// O ponto que vai em número grande ao lado do gráfico.
function calloutPoint(el, data, slide) {
  const { s } = el.hl;
  let { i } = el.hl;
  if (i === null && el.chartKind === 'line') {
    const { values, forecast } = el.data.series[s];
    i = values.map((v, k) => (v !== null && !(forecast?.[k] && !forecast.every(Boolean)) ? k : -1)).filter((k) => k >= 0).at(-1) ?? null;
  }
  // Série inteira em destaque numa linha do tempo: vale o último período.
  if (i === null && data.isTime) i = lastIndex(el.data.series[s].values);
  let value = i === null || i < 0 ? null : el.data.series[s].values[i];
  // Numa comparação de séries, o último ponto de uma delas não prova a diferença: só entra se o texto o cita.
  if (el.hl.i === null && data.series.length > 1 && value !== null
    && ![slide.title, slide.takeaway].some((t) => cites(t, value))) value = null;
  // O número grande é o do título, ou nenhum: "51%" ao lado de "19 pontos abaixo do plano" faz procurar a conta.
  if (value !== null && slide.takeaway && (el.hl.also?.length || (data.series.length > 1 && /\d/.test(withoutTime(slide.title))))
    && !cites(slide.title, value)) value = null;
  return { s, i, value: value ?? null };
}

// Coluna de leitura ao lado do gráfico: o número que prova, a conclusão e a anotação.
function drawAside(st, el, data, box) {
  const { slide, C, M } = st;
  const extra = itemsOf(slide).map((i) => (i.label && i.text ? `${i.label}: ${i.text}` : i.label || i.text));
  const takeaway = slide.takeaway || extra.shift() || '';
  const notes = [data.annotation || slide.chart?.annotation, ...extra].filter(Boolean);
  const paras = [];
  if (takeaway) {
    // Só a primeira frase em negrito: um parágrafo inteiro em destaque não destaca nada.
    const [lead, ...others] = String(takeaway).split(/(?<=[.!?])\s+(?=\p{Lu})/u);
    paras.push({ runs: [{ text: lead, bold: true, color: C.ink }], spaceAfter: others.length ? 8 : 12 });
    if (others.length) paras.push({ runs: [{ text: others.join(' '), color: C.text }], spaceAfter: 12 });
  }
  for (const n of notes) paras.push({ runs: [{ text: n, color: C.text }], spaceAfter: 8 });
  const { s, i, value } = calloutPoint(el, data, slide);
  let y = box.y;
  if (value !== null) {
    let text = formatValue(value, el.fmt);
    // "34" sozinho não diz nada; a unidade curta acompanha o número.
    if (!el.fmt.prefix && !el.fmt.suffix && /^\p{L}{1,10}$/u.test(data.unit || '')) text = `${text} ${data.unit}`;
    if (el.piePercent) text = `${Math.round((100 * value) / data.series[0].values.reduce((a, b) => a + (b || 0), 0))}%`;
    const place = el.data.series.length > 1 ? `${el.data.series[s].name}, ${el.data.categories[i]}` : el.data.categories[i];
    const label = el.startNote ? `${place}; ${el.startNote}` : place;
    const size = st.oneLine(text, box.w, M.callout);
    const nh = lineHeight(st.theme.fonts.title, size);
    const labelH = st.need(label, box.w, { size: M.label.size }).h;
    const body = paras.length ? st.need(paras, box.w, { size: M.body.min }).h : 0;
    if (nh + labelH + 0.3 + body <= box.h) {
      const n = st.text(text, box.x, y - 0.06, box.w, nh, { role: 'number', size, min: M.callout.min, maxLines: 1, bold: true, font: st.theme.fonts.title, color: C.accent });
      st.text(label, box.x, n.bottom, box.w, labelH, { role: 'label', size: M.label.size, min: M.label.min, color: C.muted });
      y = n.bottom + labelH + 0.28;
    }
  }
  if (paras.length) st.text(paras, box.x, y, box.w, box.y + box.h - y, { size: M.id === 'live' ? M.body.size : M.body.max, min: M.body.min });
}

// Dado que não resolve não vira gráfico inventado: o slide mostra o que tem e o erro segue na cena.
function failedScene(shared, slide, error) {
  const scene = textScene(shared, { ...slide, type: 'blocks', bullets: slide.bullets?.length || slide.blocks?.length ? slide.bullets : [slide.takeaway || ''].filter(Boolean), takeaway: slide.bullets?.length || slide.blocks?.length ? slide.takeaway : '' });
  scene.type = slide.type;
  scene.error = error.message;
  return scene;
}

// ---------------------------------------------------------------- baralho

function scenesFor(shared, slide) {
  switch (slide.type) {
    case 'cover': return [coverScene(shared, slide)];
    case 'section': return [sectionScene(shared, slide)];
    case 'agenda': return [agendaScene(shared, slide)];
    case 'closing': return [closingScene(shared, slide)];
    case 'chart': return [slide.chart ? chartScene(shared, slide) : textScene(shared, slide)];
    case 'table': return slide.table ? tableScenes(shared, slide) : [textScene(shared, slide)];
    case 'kpi': return [kpiScene(shared, slide)];
    case 'comparison': return [comparisonScene(shared, slide)];
    case 'process': return [processScene(shared, slide)];
    case 'appendix':
      if (slide.table) return tableScenes(shared, slide, { appendix: true });
      if (slide.chart) return [chartScene(shared, slide)];
      return appendixText(shared, slide);
    default: return [textScene(shared, slide)];
  }
}

export function layoutDeck(deck, sources = [], opts = {}, measure = approxMeasure()) {
  const M = getMode(opts.mode || deck.mode);
  const theme = getTheme(opts.theme);
  const S = stringsFor(deck.lang);
  const slides = deck.slides || [];
  const places = new Map();
  for (const source of sources) for (const block of source.blocks || []) places.set(block.id, { name: source.name, loc: block.loc });

  const refGroups = (refs = []) => {
    const groups = new Map();
    for (const ref of refs) {
      const place = places.get(ref);
      if (!place) continue;
      if (!groups.has(place.name)) groups.set(place.name, []);
      if (place.loc && !groups.get(place.name).includes(place.loc)) groups.get(place.name).push(place.loc);
    }
    return [...groups].map(([name, locs]) => ({ name, locs }));
  };

  // O topo do conteúdo é o mesmo em todo o baralho; só depende de haver chapéu e de quantas
  // linhas o título mais longo ocupa.
  const plainTypes = new Set(['cover', 'section', 'agenda']);
  const content = slides.filter((s) => !plainTypes.has(s.type));
  const hasKicker = content.some((s) => s.kicker);
  const titleY = hasKicker ? 0.44 + lineHeight(theme.fonts.body, M.label.size) + 0.08 : 0.5;
  const titleLine = lineHeight(theme.fonts.title, M.title.size);
  const longest = content.some((s) => measure(glue(s.title), { font: theme.fonts.title, size: M.title.size, bold: true }) > 11.4 * SLACK) ? 2 : 1;
  const titleH = titleLine * M.title.maxLines + 0.03;
  const contentTop = titleY + titleLine * longest + (M.id === 'live' ? 0.36 : 0.34);

  const out = [];
  const shared = {
    deck, sources, M, theme, S, measure, refGroups, titleY, titleH, contentTop, figures: opts.figures === 'auto',
    sections: slides.filter((s) => s.type === 'section'), appendix: [],
  };
  const run = (slide) => out.push(...scenesFor(shared, slide));
  slides.forEach(run);
  // Tabelas longas demais para o fluxo principal seguem completas no fim.
  while (shared.appendix.length) run(shared.appendix.shift());
  out.forEach((scene, i) => {
    const num = scene.elements.find((e) => e.role === 'pagenum');
    if (num) num.paras[0].runs[0].text = String(i + 1);
  });
  return out;
}
