// Leitura e escrita de números, moedas, percentuais e datas em pt-BR, en-US e idiomas próximos.
// Lógica pura: não usa document nem window.
//
// Convenções:
//  - percentual guarda o número visível: "12%" vale 12;
//  - `value` já inclui a escala: "R$ 1,2 milhão" vale 1200000, com `scale` 1000000;
//  - data é texto ISO na precisão disponível: "2025-04-03", "2025-04" ou "2025".

const MONTHS = {
  'pt-BR': ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  'en-US': ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'],
  'es-ES': ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
};

const MONTH_NUMBER = new Map();
for (const names of Object.values(MONTHS)) {
  names.forEach((name, i) => {
    MONTH_NUMBER.set(name, i + 1);
    MONTH_NUMBER.set(name.slice(0, 3), i + 1);
  });
}
MONTH_NUMBER.set('marco', 3);
MONTH_NUMBER.set('sept', 9);

const MONTH_PATTERN = [...MONTH_NUMBER.keys()].sort((a, b) => b.length - a.length).join('|');
const NOT_WORD_BEFORE = '(?<![\\p{L}\\d_])';
const NOT_WORD_AFTER = '(?![\\p{L}\\d_])';

// Escalas por extenso ou abreviadas com espaço opcional. A ordem importa: a mais longa vem antes.
const SCALE_WORDS = [
  ['mil\\s+millones', 1e9], ['mil\\s+milh(?:ão|ões)', 1e9],
  ['trilh(?:ão|ões)|trillions?|tri', 1e12],
  ['bilh(?:ão|ões)|billions?|milliards?|bi|bn|mrd', 1e9],
  ['milh(?:ão|ões)|millions?|mill(?:ón|ones)|mio|mn|mi', 1e6],
  ['mil|thousand|mille', 1e3],
].map(([pattern, factor]) => [new RegExp(`^\\s?(?:${pattern})${NOT_WORD_AFTER}`, 'iu'), factor]);

// Letras soltas só valem coladas ao número, para "5 M" (tamanho) não virar cinco milhões.
const SCALE_LETTERS = [
  [/^MM(?![\p{L}\d])/u, 1e6], [/^M(?![\p{L}\d])/u, 1e6],
  [/^[Kk](?![\p{L}\d])/u, 1e3], [/^B(?![\p{L}\d])/u, 1e9], [/^T(?![\p{L}\d])/u, 1e12],
];

const CURRENCY_BEFORE = /(?:R\$|US\$|U\$S|A\$|C\$|\$|€|£|¥|(?<![\p{L}])(?:BRL|USD|EUR|GBP))\s?$/u;
const CURRENCY_AFTER = [
  [/^\s?(?:de\s+)?(?:reais|real|BRL)(?![\p{L}\d])/iu, 'R$'],
  [/^\s?(?:de\s+)?(?:dólares|dolares|dólar|dollars?|USD)(?![\p{L}\d])/iu, 'US$'],
  [/^\s?(?:de\s+)?(?:euros?|EUR|€)(?![\p{L}\d])/iu, '€'],
];
const CURRENCY_UNIT = { BRL: 'R$', USD: 'US$', EUR: '€', GBP: '£', 'U$S': 'US$' };

const PERCENT_AFTER = /^\s?(?:%|por\s+cento(?![\p{L}])|per\s?cent(?![\p{L}]))/iu;
const POINTS_AFTER = /^\s?(?:p\.\s?p\.?(?![\p{L}\d])|pp(?![\p{L}\d])|pontos?\s+percentua(?:l|is)|percentage\s+points?)/iu;
const ORDINAL_AFTER = /^(?:[ºª°]|(?:o|a|os|as|st|nd|rd|th)(?![\p{L}\d]))/iu;
const UNIT_AFTER = new RegExp('^\\s?(dias?|horas?|h|minutos?|min|semanas?|meses|mês|anos?|days?|hours?|weeks?|months?|years?|' +
  'unidades?|unid|und|un|pçs?|peças?|itens|item|kg|g|t|ton|toneladas?|km|m²|m2|m³|m3|litros?|l|x|vezes|pontos?|pts?|kWh|MWh)\\.?' + NOT_WORD_AFTER, 'iu');

const EMPTY_MARKS = /^(?:[-–—.…\s]+|n\/?[dai]|n\.\s?[da]\.?|s\/d|nd|na|null|nan|vazio|#(?:N\/[AD]|DIV\/0!|REF!|VALOR!|VALUE!|NOME\?|NAME\?|NUM!|NÚM!|NULO!|NULL!))$/iu;

/** Estilo de separador do idioma: vírgula decimal (padrão) ou ponto decimal. */
function decimalStyle(lang) {
  return /^(en|zh|ja|ko|he)\b/i.test(lang || '') ? 'dot' : 'comma';
}

/**
 * Lê só os algarismos e separadores ("1.234,56").
 * `vote` diz que estilo o próprio texto prova: 'comma', 'dot', 'either' (como "1.234") ou null.
 */
function readDigits(token, style) {
  let digits = token;
  if (/[\s'’]/.test(digits)) {
    if (!/^\d{1,3}(?:[\s'’]\d{3})+(?:[.,]\d+)?$/.test(digits)) return null;
    digits = digits.replace(/[\s'’]/g, '');
    const decimal = digits.match(/[.,](\d+)$/);
    return { value: Number(digits.replace(',', '.')), decimals: decimal ? decimal[1].length : 0,
      vote: decimal ? (digits.includes(',') ? 'comma' : 'dot') : null };
  }
  const separators = digits.match(/[.,]/g) || [];
  if (!separators.length) return { value: Number(digits), decimals: 0, vote: null };

  const last = separators[separators.length - 1];
  const mixed = separators.some((s) => s !== last);
  const asGroups = () => ({ value: Number(digits.replace(/[.,]/g, '')), decimals: 0 });
  const asDecimal = () => {
    const cut = digits.lastIndexOf(last);
    const whole = digits.slice(0, cut).replace(/[.,]/g, '');
    const fraction = digits.slice(cut + 1);
    return { value: Number(`${whole}.${fraction}`), decimals: fraction.length };
  };
  const styleOfDecimal = last === ',' ? 'comma' : 'dot';
  const styleOfGroup = last === ',' ? 'dot' : 'comma';

  if (mixed) {
    if (!/^\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*[.,]\d+$/.test(digits)) return null;
    if (separators.filter((s) => s === last).length > 1) return null;
    return { ...asDecimal(), vote: styleOfDecimal };
  }
  if (separators.length > 1) {
    if (!/^[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(digits)) return null;
    return { ...asGroups(), vote: styleOfGroup };
  }
  if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(digits)) {
    const decimal = style === styleOfDecimal;
    return { ...(decimal ? asDecimal() : asGroups()), vote: 'either', alt: (decimal ? asGroups() : asDecimal()).value };
  }
  return { ...asDecimal(), vote: styleOfDecimal };
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function fullYear(text) {
  const y = Number(text);
  if (text.length > 2) return y;
  return y < 70 ? 2000 + y : 1900 + y;
}

function isoDate(year, month, day) {
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

function monthNumber(name) {
  return MONTH_NUMBER.get(name.toLowerCase().replace(/\.$/, ''));
}

/** Datas com barra: dia primeiro, salvo en-US; um número maior que 12 decide sozinho. */
function slashDate(a, b, y, monthFirst) {
  const first = Number(a);
  const second = Number(b);
  const year = fullYear(y);
  const swap = (monthFirst && first <= 12) || second > 12;
  return swap ? isoDate(year, first, second) : isoDate(year, second, first);
}

const re = (source, flags = 'giu') => new RegExp(NOT_WORD_BEFORE + source + NOT_WORD_AFTER, flags);

// Padrões que não são quantidades. Cada um devolve {type, value} ou null (não reconhecido).
const SPECIAL_PATTERNS = [
  // O lookbehind só tenta o e-mail no começo da sequência: sem ele, 50 mil dígitos seguidos custam tempo quadrático.
  [/(?:https?:\/\/|www\.)\S+|(?<![\w.+-])[\w.+-]+@[\w-]+\.[\w.]+/giu, () => ({ type: 'skip' })],
  [re('(\\d{4})-(\\d{2})-(\\d{2})(?:[T ]\\d{2}:\\d{2}(?::\\d{2})?(?:\\.\\d+)?Z?)?'), (m) => dateResult(isoDate(+m[1], +m[2], +m[3]))],
  [re('\\d{2}\\.\\d{3}\\.\\d{3}/\\d{4}-\\d{2}'), (m) => ({ type: 'code', value: m[0] })],
  [re('\\d{3}\\.\\d{3}\\.\\d{3}-\\d{2}'), (m) => ({ type: 'code', value: m[0] })],
  [re('\\d{5}-\\d{3}'), (m) => ({ type: 'code', value: m[0] })],
  [re('(\\d{1,2})([/.])(\\d{1,2})\\2(\\d{4}|\\d{2})'), (m, monthFirst) => {
    // "1.2.30" com pontos é mais provável ser versão ou item; com ponto, só ano de 4 dígitos.
    if (m[2] === '.' && m[4].length !== 4) return null;
    return dateResult(slashDate(m[1], m[3], m[4], monthFirst && m[2] === '/'));
  }],
  [re('(\\d{1,2})-(\\d{1,2})-(\\d{4})'), (m, monthFirst) => dateResult(slashDate(m[1], m[2], m[3], monthFirst))],
  [re('(0?[1-9]|1[0-2])/((?:19|20)\\d{2})'), (m) => dateResult(`${m[2]}-${pad(m[1])}`)],
  [re('((?:19|20)\\d{2})-(0[1-9]|1[0-2])'), (m) => dateResult(`${m[1]}-${m[2]}`)],
  [re(`(\\d{1,2})(?:º|o|st|nd|rd|th)?\\s+(?:de\\s+|of\\s+)?(${MONTH_PATTERN})\\.?,?(?:\\s+(?:de\\s+|del\\s+)?|\\s*[/-]\\s*)(\\d{4})`),
    (m) => dateResult(isoDate(+m[3], monthNumber(m[2]), +m[1]))],
  [re(`(\\d{1,2})[/-](${MONTH_PATTERN})\\.?[/-](\\d{4}|\\d{2})`), (m) => dateResult(isoDate(fullYear(m[3]), monthNumber(m[2]), +m[1]))],
  [re(`(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,\\s*(\\d{4})`), (m) => dateResult(isoDate(+m[3], monthNumber(m[1]), +m[2]))],
  [re(`(${MONTH_PATTERN})\\.?(?:\\s+(?:de\\s+|del\\s+|of\\s+)?|\\s*[/-]\\s*)((?:19|20)\\d{2})`), (m) => dateResult(`${m[2]}-${pad(monthNumber(m[1]))}`)],
  [re(`(${MONTH_PATTERN})\\.?[/-](\\d{2})`), (m) => dateResult(`${fullYear(m[2])}-${pad(monthNumber(m[1]))}`)],
  [re('([1-4])[TQ]\\s?/?((?:20)?\\d{2})'), (m) => dateResult(`${fullYear(m[2])}-T${m[1]}`)],
  [re('([1-4])º?\\s?(?:trimestre|tri)(?:\\s+de\\s+|/)((?:20)?\\d{2})'), (m) => dateResult(`${fullYear(m[2])}-T${m[1]}`)],
  [re('([01]?\\d|2[0-3])(?::|h)([0-5]\\d)(?::[0-5]\\d)?(?:min)?'), (m) => ({ type: 'time', value: `${pad(m[1])}:${m[2]}` })],
];

function dateResult(value) {
  return value ? { type: 'date', value } : null;
}

/** Varredura comum a parseNumber e findNumbers. */
function scan(input, style, monthFirst) {
  // Trocas de um caractere por um caractere: os índices continuam válidos no texto original.
  let text = input.replace(/[\u00A0\u202F\u2009]/g, '\u00A0').replace(/\u2212/g, '-');
  const found = [];

  for (const [pattern, read] of SPECIAL_PATTERNS) {
    text = text.replace(pattern, (...args) => {
      const groupEnd = args.findIndex((a, i) => i > 0 && typeof a === 'number');
      const match = args.slice(0, groupEnd);
      const index = args[groupEnd];
      const result = read(match, monthFirst);
      if (!result) return match[0];
      if (result.type !== 'skip') {
        found.push({ text: input.substr(index, match[0].length), value: result.value, index, scale: 1, type: result.type, unit: '', decimals: 0 });
      }
      return '\u0000'.repeat(match[0].length);
    });
  }

  const digitPattern = /\d{1,3}(?:[\u00A0'’]\d{3}(?!\d))+(?:[.,]\d+)?|\d+(?:[.,]\d+)*/g;
  let match;
  let listEnd = 0;
  while ((match = digitPattern.exec(text))) {
    let token = match[0];
    let start = match.index;
    const before = text.slice(0, start);
    let currency = before.match(CURRENCY_BEFORE);
    // Letra colada antes é identificador: CO2, Q3, A12.
    if (!currency && /[\p{L}_]$/u.test(before)) continue;

    const inList = start < listEnd && token.includes(',');
    let digits = inList ? null : readDigits(token, style);
    if (!digits) {
      if (/^\d+(?:,\d+)+$/.test(token)) {
        // "1,2,3" é lista: lê o primeiro item e deixa o resto para as próximas voltas.
        listEnd = start + token.length;
        token = token.slice(0, token.indexOf(','));
        digitPattern.lastIndex = start + token.length;
        digits = readDigits(token, style);
      } else {
        found.push({ text: token, value: token, index: start, scale: 1, type: 'code', unit: '', decimals: 0 });
        continue;
      }
    }

    let end = start + token.length;
    let after = text.slice(end);
    const take = (pattern) => {
      const m = after.match(pattern);
      if (!m) return null;
      end += m[0].length;
      after = text.slice(end);
      return m;
    };

    let scale = 1;
    let type = 'number';
    let unit = '';
    let ordinal = false;
    if (take(ORDINAL_AFTER)) {
      ordinal = true;
    } else {
      for (const [pattern, factor] of [...SCALE_WORDS, ...SCALE_LETTERS]) {
        if (take(pattern)) { scale = factor; break; }
      }
      if (scale === 1 && currency && take(/^m(?![\p{L}\d])/u)) scale = 1e6;
      if (take(POINTS_AFTER)) { type = 'percent'; unit = 'p.p.'; }
      else if (take(PERCENT_AFTER)) { type = 'percent'; unit = '%'; }
      else if (!currency) {
        for (const [pattern, symbol] of CURRENCY_AFTER) {
          if (take(pattern)) { type = 'currency'; unit = symbol; break; }
        }
        if (type === 'number') {
          const m = take(UNIT_AFTER);
          if (m) unit = m[1];
        }
      }
    }

    if (currency) {
      const symbol = currency[0].trim();
      type = 'currency';
      unit = CURRENCY_UNIT[symbol] || symbol;
      start -= currency[0].length;
    }
    let negative = false;
    // O hífen só é sinal quando está colado ao número e solto do que vem antes ("10-15" é intervalo).
    if (/-$/.test(text.slice(0, start)) && !/[\p{L}\d.,)%\]\u0000]-$/u.test(text.slice(0, start))) {
      negative = true;
      start -= 1;
    } else if (currency && /^\s?-/.test(text.slice(start + currency[0].length))) {
      negative = true;
    }
    // "R$ -5": o símbolo vem antes do sinal.
    if (negative && !currency) {
      const outer = text.slice(0, start).match(CURRENCY_BEFORE);
      if (outer) {
        const symbol = outer[0].trim();
        currency = outer;
        type = 'currency';
        unit = CURRENCY_UNIT[symbol] || symbol;
        start -= outer[0].length;
      }
    }

    const sign = negative ? -1 : 1;
    const entry = {
      text: input.slice(start, end), value: sign * scaled(digits, scale), index: start, scale,
      type, unit, decimals: digits.decimals, base: sign * digits.value, vote: digits.vote,
    };
    if (ordinal) entry.ordinal = true;
    if (digits.vote === 'either') entry.alt = sign * digits.alt * scale;
    found.push(entry);
    digitPattern.lastIndex = Math.max(end, start + 1);
  }
  return found.sort((a, b) => a.index - b.index);
}

/** 1.2 * 1e6 sem resíduo de ponto flutuante. */
function scaled(digits, scale) {
  return scale === 1 ? digits.value : Number((digits.value * scale).toFixed(6));
}

/**
 * Lê uma célula ou expressão inteira. Devolve null para texto, vazio e datas (use parseDate para datas).
 * "(1.200)" é negativo contábil.
 */
export function parseNumber(text, lang = 'pt-BR') {
  const result = parseCell(text, decimalStyle(lang));
  return result && { value: result.value, unit: result.unit, type: result.type };
}

function parseCell(text, style) {
  if (typeof text === 'number') return Number.isFinite(text) ? { value: text, unit: '', type: 'number', vote: null } : null;
  let s = String(text ?? '').replace(/[\u00A0\u202F\u2009]/g, ' ').replace(/\u2212/g, '-').trim();
  if (!s || EMPTY_MARKS.test(s) || !/\d/.test(s)) return null;

  let sign = 1;
  const wrapped = s.match(/^\((.+)\)(\s?%)?$/);
  if (wrapped) { sign = -1; s = wrapped[1].trim() + (wrapped[2] || ''); }
  s = s.replace(/^[+~≈]\s*/, '');
  // Contabilidade: "R$ (1.200)", "1.200-" e "- 1.200".
  const inner = s.match(/^(\D{1,4}?)\s*\((.+)\)$/);
  if (inner) { sign = -1; s = `${inner[1]} ${inner[2]}`; }
  if (/^\d[\d.,]*-$/.test(s)) { sign = -1; s = s.slice(0, -1); }
  s = s.replace(/^-\s+/, '-');

  const scientific = s.match(/^(-?\d+(?:[.,]\d+)?[eE][+-]?\d+)$/);
  if (scientific) return { value: sign * Number(scientific[1].replace(',', '.')), unit: '', type: 'number', vote: null };

  // Milhar separado por espaço comum só é seguro quando a célula é o número inteiro.
  s = s.replace(/(\d)\s(?=\d{3}(?!\d))/g, '$1\u00A0');
  const found = scan(s, style, false);
  if (found.length !== 1) return null;
  const [n] = found;
  if (n.index !== 0 || n.text.length !== s.length || typeof n.value !== 'number' || n.ordinal) return null;
  return { value: sign * n.value || 0, unit: n.unit, type: n.type, vote: n.vote };
}

/** Lê uma célula que é só uma data. Devolve ISO na precisão disponível, ou null. */
export function parseDate(text, lang = 'pt-BR') {
  return parseDateCell(text, /^en(-US)?$/i.test(lang || ''));
}

function parseDateCell(text, monthFirst) {
  const s = String(text ?? '').trim();
  if (!s || s.length > 40) return null;
  const found = scan(s, 'comma', monthFirst);
  const date = found.find((f) => f.type === 'date');
  if (!date || date.index !== 0) return null;
  const rest = s.slice(date.text.length).trim();
  return !rest || /^\d{1,2}:\d{2}(:\d{2})?$/.test(rest) ? date.value : null;
}

/**
 * Todos os números de um texto corrido, na ordem em que aparecem.
 * Devolve [{text, value, index, scale, type, unit, decimals, ordinal?, alt?}].
 *  - type: 'number' | 'percent' | 'currency' (value numérico) | 'date' | 'time' | 'code' (value em texto);
 *  - alt: a outra leitura possível de um número como "1.234";
 *  - em "10 a 15 mil" os dois lados valem milhares.
 * Identificadores com letra antes do número (CO2, Q3) e endereços da web ficam de fora.
 */
export function findNumbers(text, lang = 'pt-BR') {
  const input = String(text ?? '');
  const found = scan(input, decimalStyle(lang), /^en(-US)?$/i.test(lang || ''));

  for (let i = 0; i + 1 < found.length; i++) {
    const a = found[i];
    const b = found[i + 1];
    if (typeof a.value !== 'number' || typeof b.value !== 'number' || a.ordinal || b.ordinal) continue;
    const between = input.slice(a.index + a.text.length, b.index).trim().toLowerCase();
    const isRange = /^(?:a|à|até|-|–|—|to)$/.test(between) ||
      (/^(?:e|and|y)$/.test(between) && /(?:entre|between)\s+$/i.test(input.slice(0, a.index)));
    if (!isRange) continue;
    if (a.scale === 1 && b.scale > 1 && a.base < b.base) {
      a.scale = b.scale;
      a.value = scaled({ value: a.base }, b.scale);
      if (a.alt !== undefined) a.alt *= b.scale;
    }
    if (a.type === 'number' && !a.unit && b.type !== 'number') {
      a.type = b.type;
      a.unit = b.unit;
    } else if (a.type === 'currency' && b.type === 'number' && !b.unit) {
      b.type = a.type;
      b.unit = a.unit;
    }
  }

  // "3 milhões e meio": a metade é da escala.
  for (const n of found) {
    if (typeof n.value !== 'number' || n.scale < 1000 || n.type === 'percent') continue;
    const half = input.slice(n.index + n.text.length).match(/^\s+(?:e\s+mei[oa]|y\s+medi[oa])(?!\p{L})/iu);
    if (!half) continue;
    n.value += Math.sign(n.value || 1) * n.scale / 2;
    n.text += half[0];
    n.scale /= 10;
    const money = n.type === 'number' && CURRENCY_AFTER.find(([pattern]) => pattern.test(input.slice(n.index + n.text.length)));
    if (money) { n.type = 'currency'; n.unit = money[1]; }
  }

  return found.map(({ base, vote, ...entry }) => entry);
}

// ---------------------------------------------------------------- números por extenso

const spell = (text) => text.trim().split(/\s+/).map((pair) => pair.split(':')).flatMap(([names, value]) => names.split('/').map((name) => [name, Number(value)]));
const WORDED = {
  pt: {
    cardinals: new Map(spell(`zero:0 um/uma:1 dois/duas:2 tres:3 quatro:4 cinco:5 seis:6 sete:7 oito:8 nove:9 dez:10 onze:11 doze:12 treze:13 quatorze/catorze:14 quinze:15
      dezesseis/dezasseis:16 dezessete/dezassete:17 dezoito:18 dezenove/dezanove:19 vinte:20 trinta:30 quarenta:40 cinquenta:50 sessenta:60 setenta:70 oitenta:80 noventa:90 cem/cento:100
      duzentos/duzentas:200 trezentos/trezentas:300 quatrocentos/quatrocentas:400 quinhentos/quinhentas:500 seiscentos/seiscentas:600 setecentos/setecentas:700 oitocentos/oitocentas:800 novecentos/novecentas:900`)),
    scales: new Map(spell('mil:1000 milhao/milhoes:1000000 bilhao/bilhoes:1000000000 trilhao/trilhoes:1000000000000')),
    groups: new Map(spell('dezena/dezenas:10 duzia/duzias:12 centena/centenas:100 milhar/milhares:1000')),
    and: 'e', half: /^mei[oa]$/, point: 'virgula', alone: /^mil$/, glue: false,
  },
  es: {
    cardinals: new Map(spell(`cero:0 un/uno/una:1 dos:2 tres:3 cuatro:4 cinco:5 seis:6 siete:7 ocho:8 nueve:9 diez:10 once:11 doce:12 trece:13 catorce:14 quince:15 dieciseis:16 diecisiete:17
      dieciocho:18 diecinueve:19 veinte:20 veintiuno/veintiun/veintiuna:21 veintidos:22 veintitres:23 veinticuatro:24 veinticinco:25 veintiseis:26 veintisiete:27 veintiocho:28 veintinueve:29
      treinta:30 cuarenta:40 cincuenta:50 sesenta:60 setenta:70 ochenta:80 noventa:90 cien/ciento:100 doscientos/doscientas:200 trescientos/trescientas:300 cuatrocientos/cuatrocientas:400
      quinientos/quinientas:500 seiscientos/seiscientas:600 setecientos/setecientas:700 ochocientos/ochocientas:800 novecientos/novecientas:900`)),
    scales: new Map(spell('mil:1000 millon/millones:1000000 billon/billones:1000000000000')),
    groups: new Map(spell('decena/decenas:10 docena/docenas:12 centenar/centenares:100 millar/millares:1000')),
    and: 'y', half: /^medi[oa]$/, point: 'coma', alone: /^mil$/, glue: true,
  },
  en: {
    cardinals: new Map(spell(`zero:0 one:1 two:2 three:3 four:4 five:5 six:6 seven:7 eight:8 nine:9 ten:10 eleven:11 twelve:12 thirteen:13 fourteen:14 fifteen:15 sixteen:16 seventeen:17 eighteen:18
      nineteen:19 twenty:20 thirty:30 forty:40 fifty:50 sixty:60 seventy:70 eighty:80 ninety:90`)),
    scales: new Map(spell('hundred:100 thousand:1000 million:1000000 billion:1000000000 trillion:1000000000000')),
    groups: new Map(spell('dozen/dozens:12 hundreds:100 thousands:1000 millions:1000000 billions:1000000000')),
    and: 'and', half: /^half$/, point: 'point', alone: /^$/, glue: true,
  },
};
const unaccent = (word) => word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Lê o número que começa na palavra `at`. Devolve {value, decimals, scale, end, vague?} ou null. */
function readWorded(words, at, lex, input) {
  const near = (i) => i < words.length && /^(?:[\s\u00a0]+|-)$/.test(input.slice(words[i - 1].end, words[i].index));
  let i = at;
  let total = 0; // grupos já fechados por uma escala
  let group = null; // o que vem antes da próxima escala
  let low = Infinity; // menor casa já usada no grupo
  let last = Infinity; // última escala
  let decimals = 0;
  let closed = null; // último ponto em que o número estava completo com escala
  const done = (end, extra) => ({ value: Number((total + (group ?? 0)).toFixed(6)), decimals, scale: last !== Infinity && group === null ? last : 1, end, ...extra });
  while (i < words.length && (i === at || near(i))) {
    let j = i;
    let joined = false;
    if (i > at && words[i].key === lex.and && near(i + 1)) { j = i + 1; joined = true; }
    const word = words[j].key;
    const cardinal = lex.cardinals.get(word);
    const started = i > at;
    if (cardinal !== undefined && (group === null ? !started || last !== Infinity : cardinal < low && (joined || lex.glue))) {
      group = (group ?? 0) + cardinal;
      low = cardinal >= 100 ? 100 : cardinal >= 20 && cardinal % 10 === 0 ? 10 : 1;
      i = j + 1;
      continue;
    }
    if (joined && lex.half.test(word)) {
      if (group !== null) { group += 0.5; decimals = 1; low = 0; } else { total += last / 2; last /= 10; }
      i = j + 1;
      if (group === null) return done(words[j].end);
      continue;
    }
    if (joined) break;
    if (started && word === lex.point && group !== null && near(i + 1)) {
      let k = i + 1;
      let digits = '';
      while (k < words.length && near(k) && lex.cardinals.get(words[k].key) === 0) { digits += '0'; k += 1; }
      const rest = k < words.length && near(k) && lex.cardinals.has(words[k].key) ? readWorded(words, k, { ...lex, scales: new Map(), groups: new Map(), point: '' }, input) : null;
      if (rest) { digits += rest.value; while (k < words.length && words[k].end <= rest.end) k += 1; }
      if (!digits) break;
      group = Number(`${group}.${digits}`);
      decimals = digits.length;
      low = 0;
      i = k;
      continue;
    }
    const scale = lex.scales.get(word);
    if (scale !== undefined) {
      const article = word !== 'mil' && !started && /(?:^|\s)an?\s+$/i.test(input.slice(0, words[at].index)) && lex === WORDED.en;
      if (group === null && !started && !lex.alone.test(word) && !article) return /(?:oes|ones)$/.test(word) ? { value: null, decimals: 0, scale: 1, end: words[j].end, vague: true } : null;
      // "two hundred": a centena inglesa multiplica só o próprio grupo.
      if (scale === 100) {
        if (group !== null && low < 1) break;
        group = (group ?? 1) * 100;
        low = 100;
      } else if (scale < last) {
        total += (group ?? 1) * scale;
        group = null;
        low = Infinity;
        last = scale;
      } else if (group === null) { total *= scale; last = scale; } // "dois mil milhões"
      else return closed; // "entre mil e dois mil": o primeiro número acabou antes do "e"
      i = j + 1;
      if (group === null) closed = done(words[j].end);
      continue;
    }
    const many = lex.groups.get(word);
    const oneGroup = lex === WORDED.en && !started && /(?:^|\s)a\s+$/i.test(input.slice(0, words[at].index));
    if (many !== undefined && (started || oneGroup || /s$/.test(word))) {
      if (oneGroup) group = 1;
      if (group === null) return started ? null : { value: null, decimals: 0, scale: 1, end: words[j].end, vague: true };
      group *= many;
      return done(words[j].end);
    }
    break;
  }
  return i > at ? done(words[i - 1].end) : null;
}

/**
 * Números escritos por extenso ("vinte e sete", "quinze milhões de reais", "twenty-five percent").
 * Devolve o mesmo formato de findNumbers, com `worded: true`; "dezenas de" e "milhares de" vêm com `vague: true` e value null.
 * "Um" e "uma" sozinhos são artigo e ficam de fora. Só pt, es e en; nos outros idiomas devolve [].
 */
export function findWordNumbers(text, lang = 'pt-BR') {
  const lex = WORDED[String(lang || 'pt').slice(0, 2).toLowerCase()];
  if (!lex) return [];
  const input = String(text ?? '');
  const words = [...input.matchAll(/\p{L}+/gu)].map((m) => ({ index: m.index, end: m.index + m[0].length, key: unaccent(m[0]) }));
  const digits = scan(input, decimalStyle(lang), false).map((n) => [n.index, n.index + n.text.length]);
  const out = [];
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at];
    if (!lex.cardinals.has(word.key) && !lex.scales.has(word.key) && !lex.groups.has(word.key) && !(lex.half.test(word.key) && lex.groups.has(words[at + 1]?.key))) continue;
    // "3 mil" e "R$ 5 milhões" já foram lidos como algarismos.
    if (digits.some(([a, b]) => word.index >= a && word.index < b) || /\d[\s\u00a0]*$/.test(input.slice(0, word.index))) continue;
    let read;
    if (lex.half.test(word.key)) read = { value: lex.groups.get(words[at + 1].key) / 2, decimals: 0, scale: 1, end: words[at + 1].end };
    else read = readWorded(words, at, lex, input);
    if (!read) continue;
    let end = read.end;
    // "dois-pontos", "três-marias": palavra composta, não quantidade.
    if (/^-\p{L}/u.test(input.slice(end))) continue;
    let after = input.slice(end);
    const take = (pattern) => {
      const m = after.match(pattern);
      if (m) { end += m[0].length; after = input.slice(end); }
      return m;
    };
    let type = 'number';
    let unit = '';
    if (!read.vague) {
      if (take(POINTS_AFTER)) { type = 'percent'; unit = 'p.p.'; }
      else if (take(PERCENT_AFTER)) { type = 'percent'; unit = '%'; }
      else {
        for (const [pattern, symbol] of CURRENCY_AFTER) if (take(pattern)) { type = 'currency'; unit = symbol; break; }
        if (type === 'number') unit = after.match(UNIT_AFTER)?.[1] || '';
      }
    }
    while (at + 1 < words.length && words[at + 1].index < end) at += 1;
    if (read.value === 1 && type === 'number') continue;
    // "Mil pedidos" afirma mil, não "entre 500 e 1.500".
    if (read.value === 1000) read.scale = 1;
    out.push({ text: input.slice(word.index, end), value: read.value, index: word.index, scale: read.scale, type, unit, decimals: read.decimals, worded: true, ...(read.vague ? { vague: true } : {}) });
  }
  return out;
}

/** Separador decimal que o texto prova: 'comma', 'dot' ou null quando não há prova clara. */
export function detectDecimalStyle(text) {
  const votes = { comma: 0, dot: 0 };
  for (const n of scan(String(text ?? '').slice(0, 200000), 'comma', false)) if (n.vote in votes) votes[n.vote]++;
  // Numeração de seções ("2.1 Escopo") parece ponto decimal; por isso a prova precisa ser folgada.
  if (votes.comma > votes.dot * 3) return 'comma';
  if (votes.dot > votes.comma * 3) return 'dot';
  return null;
}

const UNIT_IN_NAME = /[([]\s*([^)\]]{1,14})\s*[)\]]\s*$/;
const YEAR_NAME = /^(?:ano|anos|year|exercício|exercicio|año|safra)\b/i;
const CODE_NAME = /^(?:c[óo]d(?:igo|\.)?|id|cnpj|cpf|cep|nf|nota fiscal|n[ºo°.]|sku|matr[íi]cula|telefone|ramal|pedido|item|code|order id)(?:\s+(?:do|da|de|of)\s.*)?$/i;

/** Unidade escrita no nome da coluna: "Valor (R$ mil)", "Prazo (dias)", "% no prazo". */
function unitFromName(name) {
  const text = String(name || '').trim();
  const inside = text.match(UNIT_IN_NAME);
  if (inside && !/^\d/.test(inside[1])) {
    const unit = inside[1].trim();
    if (/^(?:%|percentual)$/i.test(unit)) return { type: 'percent', unit: '%' };
    if (/p\.?p\.?$/i.test(unit)) return { type: 'percent', unit: 'p.p.' };
    if (/R\$|US\$|€|£|\$|\b(?:BRL|USD|EUR)\b|\breais\b/i.test(unit)) return { type: 'currency', unit };
    if (/^[\p{L}²³/%.\s]+$/u.test(unit)) return { type: 'number', unit };
  }
  if (/^%|%$/.test(text)) return { type: 'percent', unit: '%' };
  if (/\bR\$/.test(text)) return { type: 'currency', unit: /R\$\s?(?:mil|milhões|mi|bi)\b/i.exec(text)?.[0] || 'R$' };
  return null;
}

const singular = (unit) => unit.toLowerCase().replace(/\.$/, '').replace(/meses$/, 'mês').replace(/s$/, '');

/**
 * Tipo de uma coluna a partir das células.
 * `cells` aceita textos ou células já tipadas {text, value, type, unit} (planilhas).
 * `style` ('comma' | 'dot') é o separador decimal já provado pelo resto do arquivo.
 * Devolve {name, type, unit?, ambiguous?, values}. Células vazias ou sem leitura valem null.
 */
export function inferColumn(cells, lang = 'pt-BR', name = '', { style: provenStyle = null } = {}) {
  const items = cells.map((cell) => (cell && typeof cell === 'object' ? cell : { text: String(cell ?? '') }));
  const isTyped = (item) => item.type && item.type !== 'text';
  const isEmpty = (item) => !isTyped(item) && (item.value === null || !String(item.text ?? '').trim() || EMPTY_MARKS.test(String(item.text).trim()));
  const filled = items.filter((item) => !isEmpty(item));
  const column = { name, type: 'text' };
  const asText = (ambiguous) => {
    if (ambiguous) column.ambiguous = ambiguous;
    return { ...column, values: items.map((item) => (isEmpty(item) ? null : String(item.text).trim())) };
  };
  if (!filled.length) return asText();
  const enough = (count) => count > 0 && count / filled.length >= 0.8;
  const notes = [];

  const leftover = (values) => {
    const lost = items.filter((item, i) => values[i] === null && !isEmpty(item)).map((item) => `"${String(item.text).trim()}"`);
    if (lost.length) notes.push(`${lost.length} ${lost.length === 1 ? 'célula não pôde ser lida e ficou vazia' : 'células não puderam ser lidas e ficaram vazias'}: ${lost.slice(0, 3).join(', ')}`);
  };
  const finish = (values) => {
    leftover(values);
    if (notes.length) column.ambiguous = notes.join('. ') + '.';
    return { ...column, values };
  };

  // Datas
  let monthFirst = /^en(-US)?$/i.test(lang || '');
  const slashed = filled.filter((i) => !isTyped(i)).map((i) => String(i.text).trim().match(/^(\d{1,2})[/-](\d{1,2})[/-]\d{2,4}/)).filter(Boolean);
  const provesDay = slashed.some((m) => +m[1] > 12);
  const provesMonth = slashed.some((m) => +m[2] > 12);
  if (provesDay !== provesMonth) monthFirst = provesMonth;
  const dates = items.map((item) => {
    if (isEmpty(item)) return null;
    if (isTyped(item)) return item.type === 'date' ? item.value : null;
    return parseDateCell(item.text, monthFirst);
  });
  if (enough(dates.filter((d) => d !== null).length)) {
    column.type = 'date';
    if (slashed.length && provesDay === provesMonth && (monthFirst || provesDay)) {
      notes.push(`Datas como "${slashed[0][0]}" foram lidas com ${monthFirst ? 'o mês' : 'o dia'} primeiro`);
    }
    return finish(dates);
  }

  // Anos e códigos: algarismos que não se somam.
  const plain = filled.map((item) => String(item.text).trim());
  const integers = plain.every((t) => /^\d+$/.test(t));
  if (integers && YEAR_NAME.test(name) && plain.every((t) => /^(?:19|20)\d{2}$/.test(t))) {
    column.type = 'date';
    return finish(items.map((item) => (isEmpty(item) ? null : String(item.text).trim())));
  }
  if ((integers && CODE_NAME.test(name.trim())) || (plain.some((t) => /^0\d+$/.test(t)) && !filled.some(isTyped) && integers)) return asText();

  // Números: primeiro descobre o separador decimal que a própria coluna prova.
  let style = provenStyle || decimalStyle(lang);
  const votes = { comma: 0, dot: 0, either: 0 };
  let example = '';
  for (const item of filled) {
    if (isTyped(item)) continue;
    const read = parseCell(item.text, style);
    if (!read?.vote) continue;
    votes[read.vote]++;
    if (read.vote === 'either' && !example) example = String(item.text).trim();
  }
  if (votes.comma && !votes.dot) style = 'comma';
  else if (votes.dot && !votes.comma) style = 'dot';

  const numbers = items.map((item) => {
    if (isEmpty(item)) return null;
    if (isTyped(item)) return typeof item.value === 'number' ? { value: item.value, type: item.type, unit: item.unit || '' } : null;
    return parseCell(item.text, style);
  });
  const read = numbers.filter(Boolean);
  if (!enough(read.length)) return asText();

  const kinds = new Set(read.map((n) => (n.type === 'number' && !n.unit ? 'plain' : `${n.type}|${singular(n.unit)}`)));
  kinds.delete('plain');
  if (kinds.size > 1) {
    return asText('A coluna mistura unidades diferentes e foi mantida como texto');
  }
  const fromName = unitFromName(name);
  const marked = read.find((n) => n.type !== 'number' || n.unit);
  column.type = marked?.type || fromName?.type || 'number';
  if (marked?.type === 'number' && fromName?.type === 'number') column.type = 'number';
  const unit = (fromName && fromName.type === column.type && fromName.unit) || marked?.unit || '';
  if (unit) column.unit = unit;

  // "R$ 180.000": em português o ponto só pode ser de milhar, porque centavos têm duas casas e vírgula.
  const inReais = marked?.type === 'currency' && /^R\$/.test(marked.unit) && /^pt/i.test(lang || '') && style === 'comma' && /\.\d{3}\b/.test(example || '');
  if (votes.either && !votes.comma && !votes.dot && !provenStyle && !inReais) {
    const value = parseCell(example, style).value;
    notes.push(`Valores como "${example}" foram lidos como ${formatNumber(value, lang, { decimals: Number.isInteger(value) ? 0 : 3, grouping: false })} (${/[.]/.test(example) ? 'ponto' : 'vírgula'} como separador ${style === (example.includes('.') ? 'comma' : 'dot') ? 'de milhar' : 'decimal'}), conforme o idioma do documento`);
  } else if (votes.comma && votes.dot) {
    notes.push('A coluna mistura vírgula e ponto como separador decimal; cada célula foi lida pelo próprio formato');
  }
  const values = numbers.map((n) => (n ? n.value : null));
  const untagged = !marked && fromName?.type === 'percent' && fromName.unit === '%';
  if (untagged && values.every((v) => v === null || Math.abs(v) <= 1) && values.some((v) => v !== null && !Number.isInteger(v))) {
    notes.push('O nome indica percentual, mas os valores vão de 0 a 1; confira se 0,5 significa 0,5% ou 50%');
  }
  return finish(values);
}

// Criar um NumberFormat é lento; uma planilha grande pede o mesmo milhares de vezes.
const formatters = new Map();
function formatter(lang, min, max, grouping) {
  const key = `${lang}|${min}|${max}|${grouping}`;
  if (!formatters.has(key)) {
    formatters.set(key, new Intl.NumberFormat(lang, { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: grouping ? 'always' : false }));
  }
  return formatters.get(key);
}

const COMPACT = {
  pt: { long: [['trilhão', 'trilhões'], ['bilhão', 'bilhões'], ['milhão', 'milhões'], ['mil', 'mil']], short: ['tri', 'bi', 'mi', 'mil'] },
  es: { long: [['billón', 'billones'], ['mil millones', 'mil millones'], ['millón', 'millones'], ['mil', 'mil']], short: ['B', 'mil M', 'M', 'mil'] },
  en: { long: [['trillion', 'trillion'], ['billion', 'billion'], ['million', 'million'], ['thousand', 'thousand']], short: ['T', 'B', 'M', 'K'] },
};

/**
 * Escala de um valor abreviado: 1 = mil, 2 = milhão, 3 = bilhão, 4 = trilhão, 0 = sem abreviar.
 * Só sobe por arredondamento quando falta quase nada: 999.950 é "1 mi", mas 640.000 é "640 mil", mesmo sem casas decimais.
 */
export function compactPower(value, places) {
  const size = Math.abs(value);
  return [4, 3, 2, 1].find((k) => size / 1000 ** k >= 1 || (size / 1000 ** k >= 0.998 && Number((size / 1000 ** k).toFixed(places)) >= 1)) || 0;
}

/**
 * Escreve um número. Datas ISO também são aceitas em `v`. null vira texto vazio.
 * opts: type, unit, decimals (fixo), maxDecimals (padrão 2), compact (true|'short' => "1,2 mi", 'long' => "1,2 milhão"),
 *       grouping (padrão true), sign (mostra o +).
 */
export function formatNumber(v, lang = 'pt-BR', opts = {}) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'string') return formatDate(v, lang);
  if (!Number.isFinite(v)) return '';
  const { type = 'number', decimals, compact, grouping = true, sign = false } = opts;
  const unit = opts.unit ?? (type === 'percent' ? '%' : '');
  let value = Math.abs(v);
  let suffix = '';
  const words = COMPACT[String(lang).slice(0, 2)] || COMPACT.en;
  let max = opts.maxDecimals ?? (compact || type === 'percent' ? 1 : 2);

  if (compact) {
    const places = decimals ?? max;
    const power = compactPower(value, places);
    if (power) {
      const i = 4 - power;
      value /= 1000 ** power;
      const rounded = Number(value.toFixed(places));
      const isEnglish = words === COMPACT.en;
      suffix = compact === 'long' ? ` ${words.long[i][rounded >= 2 ? 1 : 0]}` : `${isEnglish ? '' : ' '}${words.short[i]}`;
    }
  }
  const hasFraction = !compact && Number(value.toFixed(2)) % 1 !== 0;
  let min = decimals ?? (type === 'currency' && hasFraction ? 2 : 0);
  max = decimals ?? Math.max(max, min);
  if (type === 'currency' && !compact && decimals === 1 && !/\b(mil|mi|bi|k|mm|milh|bilh|thousand|million|billion)/i.test(unit)) min = max = 2; // centavos têm duas casas
  const body = formatter(lang, min, max, grouping).format(value);
  const isZero = !/[1-9]/.test(body);
  const mark = isZero ? '' : v < 0 ? '-' : sign ? '+' : '';

  if (type === 'currency') {
    const symbol = unit.match(/^(?:R\$|US\$|[A-Z]?\$|€|£|¥|[A-Z]{3})/)?.[0] || '';
    const rest = unit.slice(symbol.length).trim();
    return `${mark}${symbol}${symbol ? ' ' : ''}${body}${suffix}${rest ? ` ${rest}` : ''}`;
  }
  if (type === 'percent') return `${mark}${body}${suffix}${unit === '%' ? '%' : ` ${unit}`}`;
  return `${mark}${body}${suffix}${unit ? ` ${unit}` : ''}`;
}

/** "2025-04-03" => "03/04/2025"; "2025-04" => "abr/25"; "2025" => "2025". Outro texto volta igual. */
export function formatDate(iso, lang = 'pt-BR') {
  const m = String(iso).match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?|-T([1-4]))?(?:T(\d{2}:\d{2}))?$/);
  if (!m) return String(iso);
  const [, year, month, day, quarter, time] = m;
  const english = /^en/i.test(lang);
  if (quarter) return english ? `Q${quarter} ${year}` : `${quarter}T${year.slice(2)}`;
  if (!month) return year;
  if (!day) {
    const names = MONTHS[/^es/i.test(lang) ? 'es-ES' : english ? 'en-US' : 'pt-BR'];
    const short = names[Number(month) - 1].slice(0, 3);
    return english ? `${short[0].toUpperCase()}${short.slice(1)} ${year}` : `${short}/${year.slice(2)}`;
  }
  const date = /^en(-US)?$/i.test(lang) ? `${month}/${day}/${year}` : `${day}/${month}/${year}`;
  return time ? `${date} ${time}` : date;
}

const LANGUAGE_WORDS = {
  'pt-BR': 'de da do das dos que não com para uma um os as ao na no nas nos por mais são foi foram pelo pela entre seu sua até também já fornecedor valor mês ano total prazo realizado previsto preço quantidade data código cliente produto e ou se é em meta região vendas compras',
  'en-US': 'the of and to in is are was were that for with on by from this which has have not be as at supplier value month year amount date price quantity customer product name region sales cost status forecast actual target',
  'es-ES': 'de la el los las que y en un una con para por del se no al es son fue como más pero proveedor mes año precio cantidad fecha cliente también entre ventas compras valor',
  'fr-FR': 'le la les des du de et en un une est sont que qui dans pour par sur avec pas au aux plus fournisseur mois montant prix quantité date client ventes',
  'de-DE': 'der die das und ist sind von mit für auf den dem ein eine nicht im zu des als auch lieferant monat jahr betrag preis menge datum kunde',
  'it-IT': 'il lo la gli le di del della che e è sono per con un una non in al dei più fornitore mese anno importo prezzo quantità data cliente vendite',
};
const LANGUAGE_SETS = Object.entries(LANGUAGE_WORDS).map(([lang, words]) => [lang, new Set(words.split(' '))]);

/** Idioma predominante. Sem indício suficiente, pt-BR. */
export function detectLang(text) {
  const sample = String(text ?? '').slice(0, 40000).toLowerCase();
  const words = sample.match(/\p{L}+/gu) || [];
  const scores = LANGUAGE_SETS.map(([lang, set]) => [lang, words.reduce((sum, w) => sum + (set.has(w) ? 1 : 0), 0)]);
  const bonus = (lang, pattern) => {
    const hits = (sample.match(pattern) || []).length;
    scores.find(([l]) => l === lang)[1] += hits;
  };
  bonus('pt-BR', /[ãõ]|ç[ãõ]/g);
  bonus('es-ES', /[ñ¿¡]|ción\b/g);
  bonus('de-DE', /ß|\bsch/g);
  let best = ['pt-BR', scores[0][1]];
  for (const score of scores) if (score[1] > best[1]) best = score;
  return best[0];
}
