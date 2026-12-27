// Leitura dos dados que alimentam gráficos e tabelas. A IA só aponta a tabela e as colunas;
// os valores saem daqui, direto do arquivo lido.
import { parseNumber, formatNumber, findNumbers } from './numbers.js';

export const MAX_CATEGORIES = 8;
export const MAX_PIE_SLICES = 4;

export function norm(text) {
  return String(text ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Palavra no singular, sem acento: "Falhas" e "falha" são a mesma coisa. */
export const root = (word) => {
  const w = norm(word);
  if (/^(mes|meses)$/.test(w)) return 'mes';
  return w.replace(/(oes|aes)$/, 'ao').replace(/ais$/, 'al').replace(/eis$/, 'el').replace(/([rz])es$/, '$1').replace(/ies$/, 'y').replace(/ns$/, 'm').replace(/([^s])s$/, '$1');
};
const rootsOf = (text) => ` ${(norm(text).match(/[a-z0-9]+/g) || []).map(root).join(' ')} `;
let lastText = '';
let lastRoots = ''; // o mesmo texto é comparado com centenas de nomes
/** O texto (já em minúsculas, sem acento) cita o nome, no singular ou no plural. */
export function cites(text, name) {
  if (text.includes(norm(name))) return true;
  if (text !== lastText) { lastText = text; lastRoots = rootsOf(text); }
  const wanted = rootsOf(name);
  return wanted.trim() !== '' && lastRoots.includes(wanted);
}

const langBase = (lang) => String(lang || 'pt').slice(0, 2).toLowerCase();

// ---------------------------------------------------------------- localizar tabela e coluna

export function findBlock(id, sources) {
  const wanted = String(id ?? '').trim().toLowerCase();
  for (const source of sources || []) {
    for (const block of source.blocks || []) {
      if (String(block.id).toLowerCase() === wanted) return { source, block };
    }
  }
  return null;
}

export function findTable(tableRef, sources) {
  const found = findBlock(tableRef, sources);
  if (!found || !found.block.table) {
    throw new Error(`A tabela "${tableRef ?? ''}" não existe nos arquivos lidos.`);
  }
  return { ...found, table: found.block.table };
}

const withoutUnit = (name) => norm(name).replace(/\s*[([].*?[)\]]\s*/g, ' ').trim();

export function columnIndex(table, name) {
  const columns = table.columns || [];
  const wanted = norm(name);
  let index = columns.findIndex((c) => norm(c.name) === wanted);
  if (index < 0 && wanted) {
    const loose = columns.map((c, i) => [withoutUnit(c.name), i]).filter(([n]) => n === withoutUnit(name));
    if (loose.length === 1) index = loose[0][1];
  }
  if (index < 0) {
    const known = columns.map((c) => `"${c.name}"`).join(', ');
    throw new Error(`A coluna "${name ?? ''}" não existe na tabela "${table.name || 'sem nome'}". Colunas disponíveis: ${known}.`);
  }
  return index;
}

const NUMERIC_TYPES = new Set(['number', 'percent', 'currency']);
export const isNumericColumn = (column) => NUMERIC_TYPES.has(column?.type);
const numberOf = (cell) => (typeof cell?.value === 'number' && Number.isFinite(cell.value) ? cell.value : null);
export const cellText = (cell) => String(cell?.text ?? cell?.value ?? '').trim();

// ---------------------------------------------------------------- tempo

const MONTHS = {
  jan: 1, janeiro: 1, january: 1, enero: 1, ene: 1,
  fev: 2, fevereiro: 2, feb: 2, february: 2, febrero: 2,
  mar: 3, marco: 3, march: 3, marzo: 3,
  abr: 4, abril: 4, apr: 4, april: 4,
  mai: 5, maio: 5, may: 5, mayo: 5,
  jun: 6, junho: 6, june: 6, junio: 6,
  jul: 7, julho: 7, july: 7, julio: 7,
  ago: 8, agosto: 8, aug: 8, august: 8,
  set: 9, setembro: 9, sep: 9, sept: 9, september: 9, septiembre: 9,
  out: 10, outubro: 10, oct: 10, october: 10, octubre: 10,
  nov: 11, novembro: 11, november: 11, noviembre: 11,
  dez: 12, dezembro: 12, dec: 12, december: 12, dic: 12, diciembre: 12,
};
const fullYear = (text) => (text.length === 2 ? 2000 + Number(text) : Number(text));
const makeKey = (y, m = 0, d = 0) => (m > 12 || d > 31 ? null : y * 10000 + m * 100 + d);

/** Chave ordenável (aaaammdd) de um rótulo de tempo, ou null se o texto não for tempo. */
export function timeKey(text, lang = 'pt-BR') {
  const t = norm(text).replace(/\.$/, '');
  let m;
  if ((m = t.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:[t ].*)?$/))) return makeKey(+m[1], +m[2], +(m[3] || 0));
  if ((m = t.match(/^(\d{4})-t([1-4])$/))) return makeKey(+m[1], m[2] * 3);
  if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) {
    const monthFirst = /^en(-us)?$/i.test(lang);
    return monthFirst ? makeKey(fullYear(m[3]), +m[1], +m[2]) : makeKey(fullYear(m[3]), +m[2], +m[1]);
  }
  if ((m = t.match(/^(\d{1,2})\/(\d{4})$/))) return makeKey(+m[2], +m[1]);
  if ((m = t.match(/^(?:(\d{1,2})(?:º|o)? (?:de )?)?([a-z]+)\.?(?:(?:\s*[/-]\s*|\s+(?:de |of )?)(\d{4}|\d{2}))?$/)) && MONTHS[m[2]]) {
    return makeKey(m[3] ? fullYear(m[3]) : 0, MONTHS[m[2]], +(m[1] || 0));
  }
  if ((m = t.match(/^(?:q|t)([1-4])[\s/-]*(\d{4}|\d{2})?$/))) return makeKey(m[2] ? fullYear(m[2]) : 0, m[1] * 3);
  if ((m = t.match(/^([1-4])(?:º|o|ª|a)?\s*(?:t|q|tri|trim|trimestre)\.?[\s/-]*(?:de )?(\d{4}|\d{2})?$/))) {
    return makeKey(m[2] ? fullYear(m[2]) : 0, m[1] * 3);
  }
  if ((m = t.match(/^([12])(?:º|o)?\s*(?:s|sem|semestre)\.?[\s/-]*(?:de )?(\d{4}|\d{2})?$/))) {
    return makeKey(m[2] ? fullYear(m[2]) : 0, m[1] * 6);
  }
  if ((m = t.match(/^(19|20)\d{2}$/))) return makeKey(+t);
  return null;
}

const isoValue = (cell) => (typeof cell?.value === 'string' && /^\d{4}-(\d{2}(-\d{2})?|T[1-4])/.test(cell.value) ? cell.value.slice(0, 10) : null);
const cellTimeKey = (cell, lang) => timeKey(isoValue(cell) || cellText(cell), lang);

const YEAR_NAME = /^(ano|year|ano fiscal|exercicio|fiscal year|anio)$/;
const PERIOD_NAME = /\b(ano|mes|data|periodo|trimestre|semestre|competencia|year|month|date|quarter|period|dia|fecha)\b/;

export function isTimeColumn(table, index, lang) {
  const column = table.columns[index];
  if (column.type === 'date') return true;
  const filled = table.rows.map((r) => r[index]).filter((c) => cellText(c));
  if (!filled.length) return false;
  const matches = filled.filter((c) => cellTimeKey(c, lang) !== null).length;
  if (matches / filled.length < 0.8) return false;
  if (!isNumericColumn(column)) return true;
  return YEAR_NAME.test(norm(column.name)) || PERIOD_NAME.test(norm(column.name));
}

const dayNumber = (key) => Date.UTC(Math.floor(key / 10000), Math.floor(key / 100) % 100 - 1, key % 100) / 864e5;
// Dias entre uma data e a seguinte: dia, semana, quinzena, mês, bimestre, trimestre, semestre, ano.
const PERIODS = [[1, 1], [7, 7], [14, 16], [28, 31], [59, 62], [89, 92], [181, 184], [365, 366]];
/**
 * As datas formam uma série? Mês, trimestre e ano são períodos por natureza. Dias só valem com intervalo regular: ocorrências
 * avulsas têm primeira e última, não têm evolução.
 */
function isRegular(keys) {
  if (!keys.every((k) => k !== null && k % 100)) return true;
  const days = [...new Set(keys)].sort((a, b) => a - b).map(dayNumber);
  const gaps = days.slice(1).map((d, i) => d - days[i]);
  if (!gaps.length) return false;
  const typical = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  const period = PERIODS.find(([low, high]) => typical >= low && typical <= high);
  // No registro diário, fim de semana e feriado são folga, não falha.
  return Boolean(period) && gaps.filter((g) => g >= period[0] && g <= (period[1] === 1 ? 5 : period[1])).length >= gaps.length * 0.8;
}

const SHORT_MONTHS = {
  pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
};
function monthLabel(key, lang) {
  const base = langBase(lang);
  const name = (SHORT_MONTHS[base] || SHORT_MONTHS.pt)[Math.floor(key / 100) % 100 - 1];
  const year = String(Math.floor(key / 10000)).slice(-2);
  return base === 'en' ? `${name} ${year}` : `${name}/${year}`;
}

/** "12/01/2026" quebra em duas linhas sob o ponto; o ano só fica se houver mais de um. */
function dayLabel(key, withYear, monthFirst) {
  const two = (n) => String(n).padStart(2, '0');
  const parts = [two(key % 100), two(Math.floor(key / 100) % 100)];
  if (monthFirst) parts.reverse();
  return [...parts, ...(withYear ? [two(Math.floor(key / 10000) % 100)] : [])].join('/');
}

// ---------------------------------------------------------------- natureza das colunas

const ID_NAME = /^(id|cod|codigo|code|sku|cnpj|cpf|cep|pedido|nota|nf|nfe|ordem|matricula|telefone|item|linha|numero|num|n|no|nº|n°|#)\b/;
const NOT_ADDITIVE = /(preco|unitari|\bmedi[ao]s?\b|\bmedian|ticket|\btaxa|indice|\bnotas?\b|saldo|estoque|\bprazo|\bidade|price|average|\bavg|\brate|score|balance|\bstock|\bage\b|precio|promedio|margem|margin|percent|%)/;
const ADDITIVE_NAME = /(valor|total|qtd|qtde|quantidade|volume|receita|custo|despesa|gasto|vendas?\b|compras?\b|comprad|fatur|pedidos|itens|unidades|clientes|lucro|horas|economia|orcad|previst|realizad|amount|value|revenue|sales|cost|quantity|\bqty|units|count|spend|orders|profit|hours|budget|actual|forecast|ventas|ingresos|cantidad|gastos)/;

export function isMeasure(table, index, lang) {
  const column = table.columns[index];
  if (!isNumericColumn(column) || isTimeColumn(table, index, lang)) return false;
  return column.type !== 'number' || !ID_NAME.test(norm(column.name));
}

/** Verdadeiro quando somar as linhas da coluna faz sentido (valor, quantidade), falso para preço, taxa, prazo. */
export function isAdditive(column) {
  const name = norm(column?.name);
  if (!isNumericColumn(column) || column.type === 'percent' || NOT_ADDITIVE.test(name)) return false;
  return column.type === 'currency' || ADDITIVE_NAME.test(name);
}

const CHOICE = /^(opcao|opcion|option|alternativa|alternative|cenario|escenario|scenario|proposta|propuesta|proposal|caminho|camino|path)$/;
const CHOICES = /\b(opcoes|opciones|options|alternativas|alternatives|cenarios|escenarios|scenarios|propostas|propuestas|proposals|caminhos|caminos|paths)\b/;
const alternativesCache = new WeakMap();
/**
 * Linhas que se excluem: opções, alternativas, cenários, propostas. Só uma será escolhida, então o total delas não é de ninguém.
 * Vale o nome de uma coluna de texto, o começo das células dela, o nome da tabela ou a seção em que ela está.
 */
export function areAlternatives(table) {
  if (alternativesCache.has(table)) return alternativesCache.get(table);
  const firstWord = (text) => norm(text).match(/[a-z]+/)?.[0] || '';
  const measured = table.columns.filter(isNumericColumn).map((c) => ` ${norm(c.name)} `);
  // "Cenários previstos: 104": ali os cenários são contados, não escolhidos.
  const place = norm([table.name, table.section].filter(Boolean).join(' / ')).match(CHOICES)?.[1];
  const result = Boolean(place && !measured.some((name) => name.includes(place)))
    || table.columns.some((c, i) => {
      if (isNumericColumn(c) || c.type === 'date') return false;
      const cells = table.rows.map((r) => cellText(r[i])).filter(Boolean);
      return CHOICE.test(firstWord(c.name)) || (cells.length > 1 && cells.filter((x) => CHOICE.test(firstWord(x))).length > cells.length / 2);
    });
  alternativesCache.set(table, result);
  return result;
}
/** Verdadeiro quando o total da coluna, nesta tabela, é uma quantia que existe. */
export const sumsUp = (table, column) => isAdditive(column) && !areAlternatives(table);

const TOTAL_LABEL = /^(sub-?total|total|total geral|grand total|totais|soma|total general)\b/;
export const isTotalRow = (table, row) => {
  const first = row.find((cell, i) => cellText(cell) && !isNumericColumn(table.columns[i]));
  return TOTAL_LABEL.test(norm(cellText(first)));
};

const FORECAST_NAME = /(previst|previs(ao|oes)|orcad|orcament|\bmetas?\b|forecast|budget|\btarget|proje(cao|coes|tad)|\bestimad|\bestimativ|planejad|\b(valor(es)?|horas?|volumes?) contratad|\bplano\b|planned|projected|projection|presupuest|proyec|objetivo)/;
export const looksForecast = (name) => FORECAST_NAME.test(norm(name));

// ---------------------------------------------------------------- filtros

function comparable(cell, column, lang) {
  if (isNumericColumn(column)) return numberOf(cell);
  const key = column.type === 'date' ? cellTimeKey(cell, lang) : null;
  return key ?? norm(cellText(cell));
}

function filterTarget(value, column, lang) {
  if (isNumericColumn(column)) {
    if (typeof value === 'number') return value;
    const text = String(value ?? '').trim();
    if (/^-?\d+(\.\d{1,2})?$/.test(text)) return Number(text);
    const parsed = parseNumber(text, lang);
    if (!parsed || typeof parsed.value !== 'number') throw new Error(`O filtro da coluna "${column.name}" pede um número, mas recebeu "${value}".`);
    return parsed.value;
  }
  const key = column.type === 'date' ? timeKey(value, lang) : null;
  return key ?? norm(value);
}

function rowPasses(row, filters, table, lang) {
  return filters.every(({ index, op, target }) => {
    const actual = comparable(row[index], table.columns[index], lang);
    if (actual === null || actual === '') return op === '!=';
    if (op === '=') return actual === target;
    if (op === '!=') return actual !== target;
    if (typeof actual !== typeof target) return false;
    if (op === '>') return actual > target;
    if (op === '<') return actual < target;
    if (op === '>=') return actual >= target;
    return actual <= target;
  });
}

function applyFilter(rows, filter, table, lang) {
  const list = Array.isArray(filter) ? filter : filter ? [filter] : [];
  const filters = list.map((f) => {
    const index = columnIndex(table, f.column);
    const op = f.op === '==' || f.op === undefined ? '=' : f.op;
    if (!['=', '!=', '>', '<', '>=', '<='].includes(op)) throw new Error(`O filtro usa um operador desconhecido: "${f.op}".`);
    return { index, op, target: filterTarget(f.value, table.columns[index], lang) };
  });
  const kept = filters.length ? rows.filter((r) => rowPasses(r, filters, table, lang)) : rows;
  if (!kept.length) throw new Error(`O filtro não deixou nenhuma linha na tabela "${table.name || 'sem nome'}".`);
  return kept;
}

// ---------------------------------------------------------------- gráfico

const add = (values) => {
  const present = values.filter((v) => v !== null);
  // Arredonda no 12º dígito para não carregar ruído de ponto flutuante (0,1 + 0,2).
  return present.length ? Number(present.reduce((a, b) => a + b, 0).toPrecision(12)) : null;
};
function aggregate(values, how) {
  const present = values.filter((v) => v !== null);
  if (how === 'count') return present.length;
  if (!present.length) return null;
  if (how === 'avg') return add(present) / present.length;
  if (how === 'last') return present[present.length - 1];
  return add(present);
}

export function seriesUnit(column) {
  if (column.type === 'percent') return column.unit || '%';
  if (column.unit) return column.unit;
  const inName = String(column.name).match(/[([]\s*([^)\]]{1,14})\s*[)\]]/);
  return inName ? inName[1].trim() : '';
}

const MONTH_AND_YEAR = /^(\d{1,2}[/-]\d{4}|\d{4}-\d{1,2}|[a-z]{3,9}\.?(\s*[/-]\s*|\s+(de |of )?)(\d{4}|\d{2}))$/;
const OTHERS = { pt: 'Outros', en: 'Others', es: 'Otros' };
const COUNT_NAME = { pt: 'Quantidade', en: 'Count', es: 'Cantidad' };

export function resolveChart(spec, sources, lang = 'pt-BR') {
  if (!spec || typeof spec !== 'object') throw new Error('O gráfico não foi descrito.');
  const { table, source, block } = findTable(spec.tableRef, sources);
  const kind = spec.kind || 'column';
  const base = langBase(lang);
  const sourceLang = source.lang || lang;
  const catIndex = columnIndex(table, spec.category);
  const names = (Array.isArray(spec.series) ? spec.series : [spec.series]).filter(Boolean);
  const countOnly = spec.agg === 'count' && !names.length;
  if (!names.length && !countOnly) throw new Error('O gráfico não diz qual coluna mostrar.');
  const seriesIndex = names.map((n) => columnIndex(table, n));
  for (const i of seriesIndex) {
    if (spec.agg !== 'count' && !isNumericColumn(table.columns[i])) {
      throw new Error(`A coluna "${table.columns[i].name}" não é numérica e não pode virar gráfico.`);
    }
  }
  const types = spec.agg === 'count' ? ['number'] : [...new Set(seriesIndex.map((i) => table.columns[i].type))];
  const units = spec.agg === 'count' ? [''] : [...new Set(seriesIndex.map((i) => seriesUnit(table.columns[i])))];
  if (types.length > 1 || units.filter(Boolean).length > 1) {
    throw new Error('O gráfico mistura unidades diferentes no mesmo eixo. Use um gráfico para cada unidade.');
  }

  const isTime = isTimeColumn(table, catIndex, sourceLang);
  let rows = applyFilter(table.rows, spec.filter, table, sourceLang).filter((r) => cellText(r[catIndex]));
  const filteredByCategory = (spec.filter || []).some?.((f) => norm(f.column) === norm(spec.category));
  if (!filteredByCategory) rows = rows.filter((r) => !TOTAL_LABEL.test(norm(cellText(r[catIndex]))));
  if (!rows.length) throw new Error(`A coluna "${spec.category}" está vazia na tabela "${table.name || 'sem nome'}".`);

  const additive = spec.agg === 'count' || (!areAlternatives(table) && (spec.agg === 'sum' || (!spec.agg && seriesIndex.every((i) => isAdditive(table.columns[i])))));
  const canAggregate = Boolean(spec.agg) || additive;

  // Datas diárias em excesso são somadas por mês; o resultado informa isso em `granularity`.
  const keyed = rows.map((r) => ({ row: r, label: cellText(r[catIndex]), key: isTime ? cellTimeKey(r[catIndex], sourceLang) : null }));
  let granularity;
  const days = new Set(keyed.map((k) => k.key));
  let regular = isTime && isRegular(keyed.map((k) => k.key));
  if (isTime && canAggregate && days.size > 12 && keyed.every((k) => k.key && k.key % 100)) {
    granularity = 'month';
    for (const k of keyed) {
      k.key = Math.floor(k.key / 100) * 100;
      k.label = monthLabel(k.key, lang);
    }
    const months = [...new Set(keyed.map((k) => Math.floor(k.key / 10000) * 12 + (Math.floor(k.key / 100) % 100)))];
    // Poucas ocorrências por mês continuam sendo ocorrências, mesmo somadas.
    regular = Math.max(...months) - Math.min(...months) === months.length - 1 && (regular || keyed.length >= months.length * 3);
  } else if (isTime && regular && days.size > 2 && keyed.every((k) => k.key >= 10000 && k.key % 100 === 1)) {
    // O Excel guarda "jan/26" como 01/01/2026: todo primeiro dia do mês é mês, não dia.
    for (const k of keyed) { k.label = monthLabel(k.key, lang); k.written = k.label; }
  } else if (isTime && keyed.every((k) => k.key >= 10000 && k.key % 100)) {
    const years = new Set(keyed.map((k) => Math.floor(k.key / 10000))).size > 1;
    for (const k of keyed) { k.written = k.label; k.label = dayLabel(k.key, years, /^en(-us)?$/i.test(lang)); }
  } else if (isTime && keyed.every((k) => k.key >= 10000 && k.key % 100 === 0 && MONTH_AND_YEAR.test(norm(k.label)))) {
    // "01/2026" e "jan/2026" em eixo estreito quebram na barra; "jan/26" cabe e é o formato do resto do slide.
    for (const k of keyed) { k.written = k.label; k.label = monthLabel(k.key, lang); }
  }

  const groups = new Map();
  for (const k of keyed) {
    const id = k.key !== null ? `t${k.key}` : norm(k.label);
    if (!groups.has(id)) groups.set(id, { label: k.label, written: k.written ?? k.label, key: k.key, rows: [] });
    groups.get(id).rows.push(k.row);
  }
  const repeated = groups.size < rows.length;
  if (repeated && !canAggregate) {
    throw new Error(`A coluna "${table.columns[catIndex].name}" repete valores e o gráfico não diz como juntar as linhas (soma, média, contagem ou último valor).`);
  }
  const how = spec.agg || (repeated ? 'sum' : 'last');
  let points = [...groups.values()].map((g) => ({
    label: g.label,
    written: g.written,
    key: g.key,
    values: countOnly ? [g.rows.length] : seriesIndex.map((i) => aggregate(g.rows.map((r) => (spec.agg === 'count' ? (cellText(r[i]) ? 1 : null) : numberOf(r[i]))), how)),
  }));
  if (points.every((p) => p.values.every((v) => v === null))) throw new Error('O gráfico não tem nenhum valor numérico para mostrar.');

  const sort = spec.sort || (isTime ? 'none' : kind === 'line' ? 'none' : 'desc');
  const size = (p) => (kind === 'stacked' ? add(p.values) : p.values[0]);
  if (sort === 'desc' || sort === 'asc') {
    const sign = sort === 'asc' ? 1 : -1;
    // Valor ausente vai sempre para o fim, em qualquer ordem.
    points.sort((a, b) => (size(a) === null) - (size(b) === null) || sign * (size(a) - size(b)));
  } else if (isTime && points.every((p) => p.key !== null)) {
    points.sort((a, b) => a.key - b.key);
  }

  const total = points.length;
  const seriesTotals = points[0].values.map((_, s) => add(points.map((p) => p.values[s])));
  let omitted = 0;
  let othersCount = 0;
  const ceiling = isTime ? Infinity : kind === 'pie' ? MAX_PIE_SLICES : MAX_CATEGORIES;
  const requested = Number.isInteger(spec.top) && spec.top > 0 ? spec.top : Infinity;
  const limit = Math.min(requested, ceiling);
  if (points.length > limit) {
    if (isTime) {
      omitted = points.length - limit;
      points = points.slice(-limit);
    } else {
      const partsOfWhole = types[0] === 'percent' && Math.abs(seriesTotals[0] - 100) < 1.5;
      const joinable = (additive || partsOfWhole) && how !== 'avg' && sort !== 'asc';
      const named = joinable ? Math.min(limit, ceiling - 1) : limit;
      const rest = points.slice(named);
      points = points.slice(0, named);
      if (joinable) {
        othersCount = rest.length;
        points.push({ label: OTHERS[base] || OTHERS.pt, key: null, others: true, values: rest[0].values.map((_, s) => add(rest.map((p) => p.values[s]))) });
      } else omitted = rest.length;
    }
  }

  if (kind === 'pie') {
    if (seriesIndex.length > 1) throw new Error('A pizza aceita uma só série de valores. Use barras para comparar séries.');
    if (points.some((p) => p.values[0] !== null && p.values[0] < 0)) throw new Error('A pizza não aceita valores negativos. Use barras.');
    points = points.filter((p) => p.values[0]);
  }

  const forecastSeries = (spec.forecastSeries || []).map(norm);
  let forecastStart = -1;
  if (spec.forecastFrom) {
    const wanted = norm(spec.forecastFrom);
    const wantedKey = timeKey(spec.forecastFrom, sourceLang);
    forecastStart = points.findIndex((p) => norm(p.label) === wanted || (wantedKey !== null && p.key === wantedKey));
    if (forecastStart < 0) throw new Error(`O início da previsão ("${spec.forecastFrom}") não aparece no gráfico.`);
  }
  const seriesNames = countOnly ? [COUNT_NAME[base] || COUNT_NAME.pt] : seriesIndex.map((i) => table.columns[i].name);
  const series = seriesNames.map((name, s) => {
    const whole = forecastSeries.includes(norm(name)) || forecastSeries.includes(withoutUnit(name));
    const out = { name, values: points.map((p) => p.values[s]) };
    if (whole || forecastStart >= 0) out.forecast = points.map((_, i) => whole || (forecastStart >= 0 && i >= forecastStart));
    return out;
  });

  const categories = points.map((p) => p.label);
  const findHighlight = (text) => {
    const wanted = norm(text);
    const wantedKey = timeKey(text, sourceLang);
    return categories.find((c) => norm(c) === wanted)
      ?? points.find((p) => wantedKey !== null && p.key === wantedKey)?.label
      ?? seriesNames.find((n) => norm(n) === wanted || withoutUnit(n) === wanted);
  };
  // Um nome só, ou vários separados por ponto e vírgula ("Fiscal; Estoque").
  let highlights = [];
  if (spec.highlight) {
    const whole = findHighlight(spec.highlight);
    highlights = whole !== undefined ? [whole] : String(spec.highlight).split(/\s*;\s*/).filter(Boolean).map(findHighlight).filter((h) => h !== undefined);
  }
  const [highlight] = highlights;

  return {
    kind, categories, series,
    labels: points.map((p) => p.written ?? p.label), // como está no arquivo, para citar no texto
    unit: spec.unit || units.find(Boolean) || '',
    type: types[0],
    isTime, regular, additive, total: additive ? seriesTotals : null,
    categoryCount: total, omitted, othersCount, granularity,
    aggregated: repeated || granularity ? how : undefined,
    highlight, highlights, annotation: spec.annotation || '',
    tableRef: block.id, tableName: table.name || '', truncated: table.truncated || 0,
  };
}

// ---------------------------------------------------------------- tabela

const looksNumeric = (text, lang) => {
  const t = String(text ?? '').trim();
  if (!t) return null;
  return /\d/.test(t) && !/[a-zA-ZÀ-ÿ]{4,}/.test(t) && parseNumber(t, lang) !== null;
};

export function resolveTable(spec, sources, lang = 'pt-BR') {
  if (!spec || typeof spec !== 'object') throw new Error('A tabela não foi descrita.');
  if (!spec.tableRef) {
    const header = (spec.header || []).map((h) => String(h ?? ''));
    if (!header.length) throw new Error('A tabela não tem cabeçalho nem aponta para uma tabela do arquivo.');
    const rows = (spec.rows || []).map((r) => header.map((_, i) => String(r?.[i] ?? '')));
    const align = header.map((_, i) => {
      const seen = rows.map((r) => looksNumeric(r[i], lang)).filter((v) => v !== null);
      return seen.length && seen.filter(Boolean).length / seen.length >= 0.7 ? 'right' : 'left';
    });
    return { header, rows, align, highlightRow: highlightRow(spec.highlight, rows), totalRows: rows.length, omitted: 0 };
  }
  const { table, source, block } = findTable(spec.tableRef, sources);
  const sourceLang = source.lang || lang;
  const wanted = spec.columns?.length ? spec.columns : table.columns.map((c) => c.name);
  const indexes = wanted.map((name) => columnIndex(table, name));
  let rows = applyFilter(table.rows, spec.filter, table, sourceLang);
  const totals = rows.filter((r) => isTotalRow(table, r));
  if (spec.sortBy) {
    const by = columnIndex(table, spec.sortBy);
    const sign = spec.sort === 'asc' ? 1 : -1;
    const value = (r) => comparable(r[by], table.columns[by], sourceLang);
    const empty = (v) => v === null || v === '';
    rows = rows.filter((r) => !totals.includes(r)).sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      return empty(x) - empty(y) || sign * (x < y ? -1 : x > y ? 1 : 0);
    });
    rows.push(...totals);
  }
  const totalRows = rows.length;
  if (Number.isInteger(spec.top) && spec.top > 0) rows = rows.slice(0, spec.top);
  // Planilha sem formato guarda 2310: na tela, 2.310, como no título.
  const grouped = new Set(indexes.filter((i) => ['number', 'currency'].includes(table.columns[i].type) && isMeasure(table, i, sourceLang) && table.rows.some((r) => Math.abs(numberOf(r[i])) >= 2100 || (numberOf(r[i]) && Math.abs(numberOf(r[i])) < 1900))));
  const texts = rows.map((r) => indexes.map((i) => (grouped.has(i) && /^-?\d{4,}$/.test(cellText(r[i])) && numberOf(r[i]) !== null ? formatNumber(r[i].value, sourceLang) : cellText(r[i]))));
  return {
    header: indexes.map((i) => table.columns[i].name),
    rows: texts,
    align: indexes.map((i) => (isNumericColumn(table.columns[i]) ? 'right' : 'left')),
    highlightRow: highlightRow(spec.highlight, texts),
    totalRows, omitted: totalRows - rows.length + (table.truncated || 0),
    tableRef: block.id, tableName: table.name || '',
  };
}

function highlightRow(highlight, rows) {
  if (!highlight) return undefined;
  const index = rows.findIndex((r) => r.some((text) => norm(text) === norm(highlight)));
  return index < 0 ? undefined : index;
}

// ---------------------------------------------------------------- aritmética

function tokenize(expr) {
  const text = String(expr ?? '').replace(/[×·]/g, '*').replace(/[÷:]/g, '/').replace(/[−–]/g, '-').trim();
  if (!text) throw new Error('A conta está vazia.');
  if (text.length > 4000) throw new Error('A conta é longa demais.');
  const tokens = [];
  const pattern = /\s*(\d[\d.,]*|\.\d+|[-+*/^()])/y;
  while (pattern.lastIndex < text.length) {
    const start = pattern.lastIndex;
    const match = pattern.exec(text);
    if (!match) {
      if (!text.slice(start).trim()) break;
      throw new Error(`A conta "${expr}" tem um trecho que não é número nem operação: "${text.slice(start).trim().slice(0, 20)}".`);
    }
    tokens.push(/[\d]/.test(match[1]) ? { number: readLiteral(match[1], expr) } : match[1]);
  }
  return tokens;
}

function readLiteral(text, expr) {
  let plain = text;
  const dots = (text.match(/\./g) || []).length;
  const commas = (text.match(/,/g) || []).length;
  if (dots && commas) plain = text.lastIndexOf(',') > text.lastIndexOf('.') ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  else if (commas === 1) plain = text.replace(',', '.');
  else if (dots > 1) plain = text.replace(/\./g, '');
  else if (commas > 1) plain = text.replace(/,/g, '');
  const value = Number(plain);
  if (!Number.isFinite(value)) throw new Error(`A conta "${expr}" tem um número que não consegui ler: "${text}".`);
  return value;
}

export function exprLiterals(expr) {
  return tokenize(expr).filter((t) => typeof t === 'object').map((t) => t.number);
}

/**
 * O analisador único da conta: devolve o valor e cada operação na ordem em que é feita.
 * Cada etapa é { left, op, right, value, uses: [etapa que deu o lado esquerdo, a que deu o direito] }.
 */
function runExpr(expr) {
  const tokens = tokenize(expr);
  const steps = [];
  const apply = (a, op, b, value) => { steps.push({ left: a.value, op, right: b.value, value, uses: [a.step ?? null, b.step ?? null] }); return { value, step: steps.length - 1 }; };
  let position = 0;
  let depth = 0;
  const fail = () => new Error(`A conta "${expr}" está malformada.`);
  function primary() {
    const token = tokens[position++];
    if (token === undefined) throw fail();
    if (typeof token === 'object') return { value: token.number };
    if (token === '-') {
      const of = power();
      return of.step === undefined ? { value: -of.value } : apply({ value: 0 }, '-', of, -of.value);
    }
    if (token === '+') return power();
    if (token === '(') {
      if (++depth > 100) throw fail();
      const value = sum();
      if (tokens[position++] !== ')') throw fail();
      depth--;
      return value;
    }
    throw fail();
  }
  function power() {
    const left = primary();
    if (tokens[position] !== '^') return left;
    position++;
    const right = power();
    return apply(left, '^', right, left.value ** right.value);
  }
  function product() {
    let left = power();
    while (tokens[position] === '*' || tokens[position] === '/') {
      const operator = tokens[position++];
      const right = power();
      if (operator === '/' && right.value === 0) throw new Error(`A conta "${expr}" divide por zero.`);
      left = apply(left, operator, right, operator === '*' ? left.value * right.value : left.value / right.value);
    }
    return left;
  }
  function sum() {
    let left = product();
    while (tokens[position] === '+' || tokens[position] === '-') {
      const operator = tokens[position++];
      const right = product();
      left = apply(left, operator, right, operator === '+' ? left.value + right.value : left.value - right.value);
    }
    return left;
  }
  const { value } = sum();
  if (position !== tokens.length) throw fail();
  if (!Number.isFinite(value)) throw new Error(`A conta "${expr}" não dá um número válido.`);
  return { value, steps };
}

/** Calcula + - * / ^ e parênteses. Ponto é decimal; vírgula sozinha também é aceita como decimal. */
export const evalExpr = (expr) => runExpr(expr).value;

/** As operações da conta, uma a uma, na ordem em que são feitas: [{ left, op, right, value, uses }]. */
export const stepsOf = (expr) => runExpr(expr).steps;

const SIGNS = { '+': '+', '-': '−', '*': '×', '/': '÷' };

/** O número que um texto curto afirma, com sinal; null se não houver exatamente um. */
function statedNumber(text, lang) {
  const found = findNumbers(text, lang).filter((n) => typeof n.value === 'number');
  if (found.length !== 1) return null;
  const [n] = found;
  const minus = /[-−]\s*(?:R\$|US\$|[$€£])?\s*$/.test(String(text).slice(0, n.index)) || /^[-−]/.test(n.text);
  return { ...n, value: minus ? -Math.abs(n.value) : n.value };
}

/**
 * A conta escrita para a plateia: uma linha por operação, [{ left, op, right, equals, value, uses, meaning }], tudo em texto.
 * `uses` diz de que linha veio cada lado. Null quando não há o que mostrar: a conta não fecha, tem potência ou não dá de 2 a 4 linhas.
 */
export function calcLines(calc, lang = 'pt-BR') {
  let steps;
  try { steps = stepsOf(calc?.expr); } catch { return null; }
  const said = statedNumber(calc.text, lang);
  if (!said || !steps.length || steps.some((s) => !SIGNS[s.op])) return null;
  // Meia unidade da última casa escrita, a mesma folga do verificador. O sinal também conta.
  const total = steps.at(-1).value;
  const half = (0.5 / 10 ** (said.decimals || 0)) * (said.scale || 1);
  if (Math.abs(total - said.value) > half * 1.0001 + Math.abs(said.value) * 1e-12) return null;

  // "x 100" só troca a escala: some da lista, e a etapa anterior já aparece em porcentagem.
  const lines = [];
  const at = []; // etapa -> linha
  steps.forEach((s, i) => {
    const from = s.uses[0];
    const last = i === steps.length - 1;
    if (said.type === 'percent' && s.op === '*' && s.right === 100 && s.uses[1] === null && from !== null && (last || steps[from].op === '/')) {
      at[i] = at[from];
      Object.assign(lines[at[i]], { result: s.value, percent: true });
      return;
    }
    at[i] = lines.length;
    lines.push({ ...s, result: s.value, uses: s.uses.map((u) => (u === null ? null : at[u])) });
  });
  if (lines.length < 2 || lines.length > 4) return null;

  const years = (s) => (s.op === '-') && [s.left, s.right].every((v) => Number.isInteger(v) && v >= 1900 && v <= 2100);
  const write = (v, { percent, literal, points, grouping = true } = {}) => {
    const size = Math.abs(v);
    // Resultado: duas casas, ou as que faltarem para um valor miúdo não virar zero. Parcela: como está na conta.
    const places = literal ? 10 : percent ? 1 : size > 0 && size < 0.1 ? Math.min(8, Math.ceil(-Math.log10(size)) + 1) : 2;
    const text = formatNumber(v, lang, { ...(percent || points ? { type: 'percent' } : {}), maxDecimals: places, grouping }).replace(/^-/, '−');
    return { text, rounded: Math.abs(Number(v.toFixed(places)) - v) > Math.max(1, size) * 1e-9 };
  };
  const shown = [];
  const sides = (s) => [s.left, s.right].map((v, k) => (s.uses[k] === null ? write(v, { literal: true, grouping: !years(s), points: '+-'.includes(s.op) && lines[s.uses[1 - k]]?.percent }) : shown[s.uses[k]]));
  const words = (t) => String(t).trim().split(/\s+/).length;
  const labels = Array.isArray(calc.labels) && calc.labels.length === lines.length && calc.labels.every((t) => String(t ?? '').trim() && words(t) <= 5) ? calc.labels.map((t) => String(t).trim()) : null;
  return lines.map((s, i) => {
    const [left, right] = sides(s);
    const last = i === lines.length - 1;
    shown[i] = last ? { text: String(calc.text).replace(/^-/, '−'), rounded: Math.abs(total - said.value) > Math.max(1, Math.abs(total)) * 1e-9 } : write(s.result, s);
    const near = left.rounded || right.rounded || shown[i].rounded;
    return { left: left.text, op: SIGNS[s.op], right: right.text, equals: near ? '≈' : '=', value: shown[i].text, uses: s.uses, meaning: labels ? labels[i] : last ? String(calc.note || '').trim() : '' };
  });
}

/** A conta que um slide de indicador único pode mostrar, já em linhas; null se não houver. */
export function slideCalc(slide, lang = 'pt-BR') {
  if (slide?.type !== 'kpi' || slide.kpis?.length !== 1) return null;
  const goal = statedNumber(slide.kpis[0]?.value, lang);
  if (!goal) return null;
  for (const calc of slide.calc || []) {
    const n = statedNumber(calc?.text, lang);
    if (!n || n.type !== goal.type || Math.abs(n.value - goal.value) > 1e-9 * Math.max(1, Math.abs(goal.value))) continue;
    const lines = calcLines(calc, lang);
    if (lines) return lines;
  }
  return null;
}

// ---------------------------------------------------------------- fatos calculados sobre a tabela

const factCache = new WeakMap();

/**
 * Totais, médias, extremos, participações e variações que o próprio aplicativo calcula.
 * Vão para o prompt (a IA não soma milhares de linhas) e valem como origem na verificação.
 * `needs(texto normalizado)` diz se o texto cita aquilo a que o número se refere.
 */
export function tableFacts(table, lang = 'pt-BR') {
  if (factCache.has(table)) return factCache.get(table);
  const rows = table.rows.filter((r) => !isTotalRow(table, r));
  const columns = table.columns;
  const facts = [];
  // `rank` é a posição do grupo na lista; o prompt mostra só os primeiros.
  const push = (label, value, type, unit, needs, rank = 0) => {
    if (typeof value === 'number' && Number.isFinite(value)) facts.push({ label, value, type, unit: unit || '', needs, rank });
  };
  push('número de linhas', rows.length, 'number', '');
  const measures = columns.map((_, i) => i).filter((i) => isMeasure(table, i, lang));
  for (const i of measures) {
    const c = columns[i];
    const values = rows.map((r) => numberOf(r[i])).filter((v) => v !== null);
    if (!values.length) continue;
    const unit = seriesUnit(c);
    if (sumsUp(table, c)) push(`soma de ${c.name}`, add(values), c.type, unit);
    if (!areAlternatives(table)) push(`média de ${c.name}`, add(values) / values.length, c.type, unit);
    push(`mínimo de ${c.name}`, values.reduce((a, b) => Math.min(a, b)), c.type, unit);
    push(`máximo de ${c.name}`, values.reduce((a, b) => Math.max(a, b)), c.type, unit);
  }

  const dimensions = columns.map((_, i) => i).filter((i) => !measures.includes(i) && !isNumericColumn(columns[i]) && !isTimeColumn(table, i, lang));
  for (const d of dimensions.slice(0, 4)) {
    const groups = new Map();
    for (const r of rows) {
      const label = cellText(r[d]);
      if (!label || label.length > 80) continue;
      const id = norm(label);
      if (!groups.has(id)) groups.set(id, { label, id, rows: [] });
      groups.get(id).rows.push(r);
      if (groups.size > 300) break;
    }
    if (groups.size < 2 || groups.size > 300) continue;
    const list = [...groups.values()];
    if (list.length < rows.length) {
      push(`quantidade de ${columns[d].name} diferentes`, list.length, 'number', '');
      [...list].sort((a, b) => b.rows.length - a.rows.length).slice(0, 60).forEach((g, rank) => push(`linhas com ${columns[d].name} = ${g.label}`, g.rows.length, 'number', '', (t) => cites(t, g.id), rank));
    }
    for (const m of measures.filter((i) => isAdditive(columns[i])).slice(0, 4)) {
      const c = columns[m];
      const totals = list.map((g) => ({ ...g, total: add(g.rows.map((r) => numberOf(r[m]))) })).filter((g) => g.total !== null).sort((a, b) => b.total - a.total);
      const whole = add(totals.map((g) => g.total));
      if (!whole || totals.some((g) => g.total < 0)) continue;
      const unit = seriesUnit(c);
      let running = 0;
      totals.slice(0, 60).forEach((g, position) => {
        running += g.total;
        push(`${c.name} de ${g.label}`, g.total, c.type, unit, (t) => cites(t, g.id), position);
        if (!sumsUp(table, c)) return;
        push(`participação de ${g.label} em ${c.name}`, (g.total / whole) * 100, 'percent', '%', (t) => cites(t, g.id), position);
        if ([2, 3, 4, 5, 10].includes(position + 1) && totals.length > position + 1) {
          const names = totals.slice(0, position + 1).map((x) => x.id);
          const together = (t) => /maiores|principais|primeir|lideres|\btop\b|largest|biggest|leading|mayores/.test(t) || names.every((n) => cites(t, n));
          push(`${c.name} dos ${position + 1} maiores em ${columns[d].name}`, add([running]), c.type, unit, together);
          push(`participação dos ${position + 1} maiores em ${columns[d].name} (${c.name})`, (running / whole) * 100, 'percent', '%', together);
        }
      });
    }
  }

  const timeIndex = columns.findIndex((_, i) => isTimeColumn(table, i, lang));
  if (timeIndex >= 0) {
    for (const m of measures.slice(0, 6)) {
      try {
        const series = timeSeries(table, timeIndex, m, lang);
        if (series.length < 2) continue;
        const [first, last] = [series[0], series[series.length - 1]];
        const c = columns[m];
        const moved = (t) => /aument|cresc|sub|cai|caiu|queda|redu|recu|diminu|varia|alta|baix|passou|ganh|perd|mais|menos|evolu|avanc|ating|cheg|rose|fell|grew|grow|drop|increas|decreas|change|up|down|more|less|declin|\+|-|crec|disminu/.test(t);
        push(`variação absoluta de ${c.name} entre ${first.label} e ${last.label}`, last.value - first.value, c.type === 'percent' ? 'points' : c.type, seriesUnit(c), moved);
        if (first.value > 0 && last.value >= 0 && c.type !== 'percent') push(`variação percentual de ${c.name} entre ${first.label} e ${last.label}`, (last.value / first.value - 1) * 100, 'percent', '%', moved);
      } catch { /* sem série temporal utilizável nesta coluna */ }
    }
  }
  factCache.set(table, facts);
  return facts;
}

function timeSeries(table, timeIndex, measureIndex, lang) {
  const block = { id: 'tmp', type: 'table', table };
  const chart = resolveChart({ kind: 'line', tableRef: 'tmp', category: table.columns[timeIndex].name, series: [table.columns[measureIndex].name] }, [{ lang, blocks: [block] }], lang);
  if (!chart.regular) return [];
  return chart.labels.map((label, i) => ({ label, value: chart.series[0].values[i] })).filter((p) => p.value !== null);
}
