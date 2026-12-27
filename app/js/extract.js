// Lê os arquivos do usuário no navegador e devolve Source[] (ver docs/ARQUITETURA.md).
// O conteúdo é tratado como dado: o HTML do mammoth e os XMLs são só percorridos, nunca inseridos na página.
import { detectDecimalStyle, detectLang, formatDate, formatNumber, inferColumn, parseDate, parseNumber } from './numbers.js';

export const ACCEPT = '.docx,.pdf,.xlsx,.xlsm,.csv,.tsv,.pptx,.md,.markdown,.txt';

export const LIMITS = {
  files: 30,
  fileBytes: 50 * 1024 * 1024,
  zipEntries: 10000,
  zipEntryBytes: 60 * 1024 * 1024,
  zipTotalBytes: 250 * 1024 * 1024,
  textChars: 5_000_000,
  pdfPages: 300,
  tableRows: 5000,
  tableColumns: 200,
  blocks: 8000,
};

const KINDS = { docx: 'docx', pdf: 'pdf', xlsx: 'xlsx', xlsm: 'xlsx', csv: 'csv', tsv: 'csv', pptx: 'pptx', md: 'md', markdown: 'md', txt: 'txt' };
const OLD_FORMATS = { doc: '.docx', xls: '.xlsx', ppt: '.pptx', rtf: '.docx', odt: '.docx', ods: '.xlsx', odp: '.pptx', xlsb: '.xlsx' };

/** Erro cuja mensagem pode ser mostrada ao usuário. */
class ReadError extends Error {}

/**
 * @param files lista de File
 * @param onProgress recebe uma mensagem pronta para a tela
 * @param options.startIndex primeiro número dos ids, para somar arquivos a uma leitura anterior (padrão 1)
 */
export async function extractFiles(files, onProgress = () => {}, { startIndex = 1 } = {}) {
  const list = [...files];
  const sources = [];
  for (const [i, file] of list.entries()) {
    const source = { id: `A${startIndex + i}`, name: file.name, kind: 'txt', lang: 'pt-BR', warnings: [], blocks: [] };
    sources.push(source);
    if (i >= LIMITS.files) {
      source.warnings.push(`Arquivo não lido: o limite é de ${LIMITS.files} arquivos por vez.`);
      continue;
    }
    onProgress(list.length > 1 ? `Lendo ${file.name} (${i + 1} de ${list.length})` : `Lendo ${file.name}`);
    const ctx = createContext(source, onProgress);
    try {
      await readFile(file, ctx);
      if (!source.blocks.length && !source.warnings.length) source.warnings.push('O arquivo não tem conteúdo de texto para usar.');
    } catch (error) {
      source.blocks = [];
      source.warnings.push(error instanceof ReadError ? error.message : `Não foi possível ler o arquivo. Ele pode estar danificado. (${error?.message || error})`);
    }
  }
  return sources;
}

function createContext(source, onProgress) {
  let dropped = 0;
  let headings = [];
  return {
    source,
    onProgress,
    get lang() { return source.lang; },
    /** Separador decimal que o próprio arquivo prova ("12,5"), para não tratar "1.234" como ambíguo. */
    decimalStyle: null,
    setLanguage(text) {
      source.lang = detectLang(text);
      this.decimalStyle = detectDecimalStyle(text);
    },
    warn(message) {
      if (!source.warnings.includes(message)) source.warnings.push(message);
    },
    add(block) {
      if (source.blocks.length >= LIMITS.blocks) {
        if (!dropped++) this.warn(`Conteúdo muito longo: só os primeiros ${LIMITS.blocks} trechos foram lidos.`);
        return null;
      }
      const { type, loc, ...rest } = block;
      const added = { id: `${source.id}.b${source.blocks.length + 1}`, type, loc, ...rest };
      if (type === 'heading') headings = [...headings.filter((h) => h.level < (rest.level || 1)), { level: rest.level || 1, text: rest.text }];
      // A tabela sabe sob que títulos está: "Opções" muda o que se pode fazer com os valores dela.
      else if (rest.table && headings.length) rest.table.section = headings.map((h) => h.text).join(' / ');
      source.blocks.push(added);
      return added;
    },
  };
}

async function readFile(file, ctx) {
  const extension = (file.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
  if (OLD_FORMATS[extension]) {
    throw new ReadError(`O formato .${extension} não é lido. Abra o arquivo no programa de origem e salve como ${OLD_FORMATS[extension]}.`);
  }
  const kind = KINDS[extension];
  if (!kind) throw new ReadError(`Formato não aceito${extension ? ` (.${extension})` : ''}. Use Word, PDF, Excel, PowerPoint, CSV, Markdown ou texto.`);
  ctx.source.kind = kind;
  if (file.size > LIMITS.fileBytes) {
    throw new ReadError(`Arquivo grande demais (${megabytes(file.size)}). O limite é de ${megabytes(LIMITS.fileBytes)}.`);
  }
  if (file.size === 0) throw new ReadError('O arquivo está vazio.');

  const bytes = new Uint8Array(await file.arrayBuffer());
  const readers = { docx: readDocx, pdf: readPdf, xlsx: readXlsx, csv: readCsv, pptx: readPptx, md: readMarkdown, txt: readText };
  await readers[kind](bytes, ctx);
}

const megabytes = (n) => `${Math.round(n / 1024 / 1024)} MB`;
const clean = (text) => String(text ?? '').replace(/\u00AD/g, '').replace(/[ \t\u00A0\u202F]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Lista curta de números para avisos: "2, 3, 4 e mais 5". */
function shortList(items, max = 8) {
  return items.length <= max ? items.join(', ') : `${items.slice(0, max).join(', ')} e mais ${items.length - max}`;
}

// ---------------------------------------------------------------- ZIP e XML

async function openZip(bytes) {
  if (!globalThis.JSZip) throw new ReadError('A biblioteca de leitura (JSZip) não foi carregada. Recarregue a página.');
  if (bytes[0] === 0xD0 && bytes[1] === 0xCF) {
    throw new ReadError('O arquivo está protegido por senha ou em formato antigo do Office. Remova a senha ou salve no formato atual.');
  }
  let zip;
  try {
    zip = await globalThis.JSZip.loadAsync(bytes);
  } catch {
    throw new ReadError('O arquivo está danificado ou não é um documento do Office.');
  }
  const names = Object.keys(zip.files);
  if (names.length > LIMITS.zipEntries) throw new ReadError(`O arquivo tem partes internas demais (${names.length}) e não foi aberto por segurança.`);
  let total = 0;

  /** Descompacta contando os bytes de verdade: o tamanho declarado no zip pode mentir. */
  function readBytes(name) {
    const entry = zip.files[name];
    if (!entry) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      const stream = entry.internalStream('uint8array');
      stream.on('data', (chunk) => {
        size += chunk.length;
        total += chunk.length;
        if (size > LIMITS.zipEntryBytes || total > LIMITS.zipTotalBytes) {
          stream.pause();
          reject(new ReadError(`O conteúdo descompactado passa do limite de segurança (${megabytes(size > LIMITS.zipEntryBytes ? LIMITS.zipEntryBytes : LIMITS.zipTotalBytes)}). Divida o arquivo ou remova o que não for necessário.`));
          return;
        }
        chunks.push(chunk);
      });
      stream.on('error', () => reject(new ReadError('O arquivo está danificado: uma parte interna não pôde ser aberta.')));
      stream.on('end', () => {
        const out = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
        resolve(out);
      });
      stream.resume();
    });
  }

  async function readXml(name) {
    const content = await readBytes(name);
    return content && parseXml(new TextDecoder(xmlEncoding(content)).decode(content), name);
  }

  /** Relações de uma parte: id => {type, target absoluto}. */
  async function relations(part) {
    const cut = part.lastIndexOf('/');
    const folder = part.slice(0, cut + 1);
    const doc = await readXml(`${folder}_rels/${part.slice(cut + 1)}.rels`);
    const map = new Map();
    for (const rel of doc ? all(doc, 'Relationship') : []) {
      if (rel.getAttribute('TargetMode') === 'External') continue;
      map.set(rel.getAttribute('Id'), { type: (rel.getAttribute('Type') || '').split('/').pop(), target: resolvePath(folder, rel.getAttribute('Target') || '') });
    }
    return map;
  }
  return { names, readBytes, readXml, relations };
}

function xmlEncoding(bytes) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return 'utf-16le';
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return 'utf-16be';
  return 'utf-8';
}

function parseXml(text, name) {
  // Documentos do Office não usam DTD; ela só serviria para expandir entidades sem limite.
  if (/<!DOCTYPE/i.test(text.slice(0, 2000))) throw new ReadError('O arquivo contém uma definição XML não permitida e não foi aberto.');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new ReadError(`O arquivo está danificado (parte ${name}).`);
  return doc;
}

function resolvePath(folder, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = folder.split('/').filter(Boolean);
  for (const piece of target.split('/')) {
    if (piece === '..') parts.pop();
    else if (piece && piece !== '.') parts.push(piece);
  }
  return parts.join('/');
}

// Busca por nome local: os prefixos e até os namespaces variam entre os programas que gravam o arquivo.
const all = (node, name) => [...node.getElementsByTagNameNS('*', name)];
const first = (node, name) => node.getElementsByTagNameNS('*', name)[0] || null;
const children = (node, name) => [...node.children].filter((c) => !name || c.localName === name);
const child = (node, name) => children(node, name)[0] || null;
/** Atributo com namespace (r:id), qualquer que seja o prefixo. */
const nsAttribute = (node, name) => [...node.attributes].find((a) => a.localName === name && a.prefix)?.value || null;

// ---------------------------------------------------------------- Tabelas

// Uma grade é uma lista de linhas; cada célula é null ou
// { text, value?, type?, unit?, bold?, copy? }. `copy` marca a repetição de uma célula mesclada.

const hasText = (cell) => Boolean(cell && String(cell.text ?? '').trim());
const hasContent = (cell) => hasText(cell) && !cell.copy;
const isYear = (cell) => /^(?:19|20)\d{2}$/.test(String(cell.text).trim());

/** 'empty' | 'text' | 'date' (inclui ano solto) | 'number' */
function cellKind(cell, lang) {
  if (!hasText(cell)) return 'empty';
  if (cell.type === 'date' || isYear(cell)) return 'date';
  if (cell.type && cell.type !== 'text') return 'number';
  if (parseDate(cell.text, lang)) return 'date';
  return parseNumber(cell.text, lang) ? 'number' : 'text';
}

/** A linha parece cabeçalho? Números de verdade não; anos e datas sim, se a coluna abaixo não for de datas. */
function looksLikeHeader(rows, index, lang) {
  const row = rows[index];
  const kinds = row.map((cell) => cellKind(cell, lang));
  const filled = kinds.filter((k) => k !== 'empty').length;
  if (!filled || kinds.includes('number') || !kinds.includes('text')) {
    const onlyDates = filled >= 2 && !kinds.includes('number') && kinds[0] === 'empty';
    if (!onlyDates) return false;
  }
  // "2025" pode ser título de uma coluna de datas completas, mas não de uma coluna de anos.
  const below = rows.slice(index + 1, index + 6);
  return kinds.every((kind, c) => kind !== 'date' || !below.some((r) => cellKind(r[c], lang) === 'date' && isYear(r[c]) === isYear(row[c])));
}

/** A segunda linha completa a primeira: há vãos entre as duas e ela só tem texto em cima de colunas de números. */
function continuesHeader(grid, lang) {
  if (grid.length < 4 || (grid[0].every(hasText) && grid[1].every(hasText))) return false;
  const below = grid.slice(2, 7);
  const filled = grid[1].map((cell, c) => c).filter((c) => hasText(grid[1][c]));
  return filled.every((c) => /\p{L}{3}|%/u.test(grid[1][c].text) && cellKind(grid[1][c], lang) === 'text' &&
    below.filter((r) => ['number', 'date'].includes(cellKind(r[c], lang))).length >= below.length / 2);
}

function headerText(cell, lang) {
  if (!cell) return '';
  return clean(cell.type === 'date' ? cell.text || formatDate(cell.value, lang) : cell.text).replace(/\n/g, ' ');
}

/** Letra da coluna: 0 => A, 26 => AA. */
function columnLetter(index) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/**
 * Transforma uma grade retangular em tabela. Devolve null se não houver ao menos 2 colunas e 1 linha de dados.
 * options: name, header (true: a primeira linha é cabeçalho com certeza), truncated.
 */
function buildTable(rows, ctx, { name = '', header, truncated = 0 } = {}) {
  const { lang } = ctx;
  const width = Math.max(0, ...rows.map((r) => r.length));
  let used = [];
  for (let c = 0; c < width; c++) if (rows.some((r) => hasText(r[c]))) used.push(c);
  if (used.length > LIMITS.tableColumns) {
    ctx.warn(`Tabela ${name ? `"${name}" ` : ''}com ${used.length} colunas: só as ${LIMITS.tableColumns} primeiras foram lidas.`);
    used = used.slice(0, LIMITS.tableColumns);
  }
  let grid = rows.map((r) => used.map((c) => r[c] || null)).filter((r) => r.some(hasText));
  if (used.length < 2 || grid.length < 2) return null;

  let headerRows = 0;
  let joiner = ' – ';
  if (header || looksLikeHeader(grid, 0, lang)) {
    headerRows = 1;
    // Cabeçalho em dois níveis: a primeira linha tem células mescladas na horizontal.
    if (grid.length > 2 && grid[0].some((cell) => cell?.copy && !cell.vertical) && looksLikeHeader(grid, 1, lang)) headerRows = 2;
    else if (continuesHeader(grid, lang)) { headerRows = 2; joiner = ' '; }
  }
  let names;
  if (headerRows) {
    names = used.map((_, c) => {
      const parts = grid.slice(0, headerRows).map((r) => headerText(r[c], lang)).filter(Boolean);
      return [...new Set(parts)].join(joiner);
    });
  } else {
    names = used.map(() => '');
    ctx.warn(`Tabela ${name ? `"${name}" ` : ''}sem linha de cabeçalho: as colunas receberam nomes genéricos.`);
  }
  if (headerRows && names.includes('')) {
    ctx.warn(`Tabela ${name ? `"${name}" ` : ''}com coluna sem título: confira os nomes das colunas.`);
  }
  const seen = new Map();
  names = names.map((text, c) => {
    const base = text || `Coluna ${columnLetter(c)}`;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });

  let body = grid.slice(headerRows);
  if (body.length > LIMITS.tableRows) {
    truncated += body.length - LIMITS.tableRows;
    body = body.slice(0, LIMITS.tableRows);
  }
  if (!body.length) return null;
  // Número repetido por mesclagem seria somado duas vezes; só o texto se repete.
  body = body.map((row) => row.map((cell) => (cell?.copy && (!cell.vertical || cellKind(cell, lang) === 'number') ? null : cell)));

  const columns = [];
  const cells = body.map(() => []);
  names.forEach((columnName, c) => {
    const { values, ...column } = inferColumn(body.map((r) => r[c] || { text: '', value: null }), lang, columnName, { style: ctx.decimalStyle });
    columns.push(column);
    values.forEach((value, r) => {
      const text = clean(body[r][c]?.text);
      cells[r].push({ text, value: typeof value === 'string' ? clean(value) : value });
    });
  });
  const table = { name, columns, rows: cells };
  if (truncated) {
    table.truncated = truncated;
    ctx.warn(`Tabela ${name ? `"${name}" ` : ''}longa: ${plural(truncated, 'linha não foi lida', 'linhas não foram lidas')} (limite de ${LIMITS.tableRows}).`);
  }
  for (const column of columns) {
    if (column.ambiguous) ctx.warn(`Confira a coluna "${column.name}"${name ? ` de "${name}"` : ''}: ${column.ambiguous}`);
  }
  return table;
}

/** Texto de uma grade que não é tabela. */
function gridText(rows) {
  return rows.map((r) => r.filter(hasContent).map((c) => clean(c.text)).join(' | ')).filter(Boolean).join('\n');
}

/**
 * Separa uma planilha ou CSV em tabelas (por linhas e colunas vazias) e textos soltos.
 * `rows[i]` é a grade e `locate(r1, c1, r2, c2)` monta a localização legível.
 */
function addGrid(rows, ctx, { name, locate, truncated = 0 }) {
  const { lang } = ctx;
  const regions = [];
  let current = null;
  rows.forEach((row, r) => {
    let left = -1;
    let right = -1;
    row.forEach((cell, c) => { if (hasText(cell)) { if (left < 0) left = c; right = c; } });
    if (left < 0) { current = null; return; }
    if (!current) { current = { top: r, bottom: r, left, right }; regions.push(current); }
    current.bottom = r;
    current.left = Math.min(current.left, left);
    current.right = Math.max(current.right, right);
  });
  const slice = (g) => rows.slice(g.top, g.bottom + 1).map((r) => Array.from({ length: g.right - g.left + 1 }, (_, i) => r[g.left + i] || null));

  // Tabelas lado a lado: colunas vazias de cima a baixo separam blocos que tenham cada um 2 colunas e cabeçalho.
  const split = regions.flatMap((region) => {
    const grid = slice(region);
    const parts = [];
    let start = null;
    for (let c = 0; c <= region.right - region.left + 1; c++) {
      const empty = c > region.right - region.left || !grid.some((r) => hasText(r[c]));
      if (!empty && start === null) start = c;
      if (empty && start !== null) { parts.push([start, c - 1]); start = null; }
    }
    const pieces = parts.map(([a, b]) => trimRows({ ...region, left: region.left + a, right: region.left + b }, slice));
    const separate = pieces.length > 1 && pieces.every((p) => p.right > p.left && p.bottom > p.top && looksLikeHeader(slice(p), 0, lang));
    return separate ? pieces : [region];
  });

  // Título em cima da tabela, sem linha em branco: a primeira linha tem uma célula só e as seguintes têm mais.
  const parts = [];
  for (const region of split) {
    let top = region.top;
    while (top < region.bottom && region.right > region.left && rowCount(rows[top], region) === 1 && maxCount(rows, top + 1, region) > 1) {
      parts.push({ ...region, top, bottom: top });
      top++;
    }
    // Nota colada embaixo da tabela ("Fonte: ERP"): só a primeira coluna preenchida, em tabela de 3 ou mais.
    let bottom = region.bottom;
    const isNote = (row) => rowCount(row, region) === 1 && hasContent(row[region.left]) &&
      (/^(?:fonte|notas?|obs|observaç|source|\*)/i.test(row[region.left].text.trim()) || row[region.left].text.length > 60);
    while (bottom > top + 1 && region.right - region.left >= 1 && isNote(rows[bottom])) bottom--;
    parts.push({ ...region, top, bottom });
    for (let r = bottom + 1; r <= region.bottom; r++) parts.push({ ...region, top: r, bottom: r });
  }

  // Linha em branco no meio de uma tabela: o pedaço de baixo não tem cabeçalho e ocupa as mesmas colunas.
  const merged = [];
  for (const part of parts) {
    const last = merged[merged.length - 1];
    const isSingleLine = (p) => p.top === p.bottom && rowCount(rows[p.top], p) === 1;
    if (last && !isSingleLine(last) && !isSingleLine(part) && last.left === part.left && part.right <= last.right && part.right - part.left >= (last.right - last.left) / 2 &&
        last.bottom > last.top && looksLikeHeader(slice(last), 0, lang) && !looksLikeHeader(slice(part), 0, lang)) {
      last.bottom = part.bottom;
    } else {
      merged.push({ ...part });
    }
  }

  let title = '';
  let tables = 0;
  merged.forEach((part, i) => {
    const grid = slice(part);
    const loc = locate(part.top, part.left, part.bottom, part.right);
    const isLast = i === merged.length - 1;
    const table = buildTable(grid, ctx, { name: title || (tables ? `${name} ${tables + 1}` : name), truncated: isLast ? truncated : 0 });
    if (table) {
      ctx.add({ type: 'table', loc, table });
      tables++;
      title = '';
      return;
    }
    const text = gridText(grid);
    if (!text) return;
    const next = merged[i + 1];
    const isTitle = part.top === part.bottom && text.length <= 120 && next && next.bottom > next.top;
    title = isTitle ? text : '';
    ctx.add(isTitle ? { type: 'heading', level: 2, loc, text } : { type: 'para', loc, text });
  });
  return tables;
}

const rowCount = (row, region) => row.slice(region.left, region.right + 1).filter(hasContent).length;
const maxCount = (rows, from, region) => Math.max(0, ...rows.slice(from, Math.min(from + 5, region.bottom + 1)).map((r) => rowCount(r, region)));

function trimRows(region, slice) {
  const grid = slice(region);
  const filled = grid.map((r) => r.some(hasText));
  return { ...region, top: region.top + filled.indexOf(true), bottom: region.top + filled.lastIndexOf(true) };
}

// ---------------------------------------------------------------- DOCX

async function readDocx(bytes, ctx) {
  if (!globalThis.mammoth) throw new ReadError('A biblioteca de leitura do Word (mammoth) não foi carregada. Recarregue a página.');
  const zip = await openZip(bytes);
  // O mammoth descompacta por conta própria: cada parte passa antes pela contagem de bytes e pela checagem de DTD.
  for (const name of zip.names) {
    const content = await zip.readBytes(name);
    if (content && /\.(xml|rels)$/i.test(name) && /<!DOCTYPE/i.test(new TextDecoder(xmlEncoding(content)).decode(content.subarray(0, 4000)))) {
      throw new ReadError('O arquivo contém uma definição XML não permitida e não foi aberto.');
    }
  }
  if (!zip.names.includes('word/document.xml') && !zip.names.includes('_rels/.rels')) throw new ReadError('O arquivo não é um documento do Word válido.');

  let images = 0;
  const { value: html } = await globalThis.mammoth.convertToHtml({ arrayBuffer: bytes.buffer }, {
    styleMap: [
      "p[style-name='Title'] => h1:fresh",
      "p[style-name='Título'] => h1:fresh",
      "p[style-name='Título 1'] => h1:fresh",
      "p[style-name='Título 2'] => h2:fresh",
      "p[style-name='Título 3'] => h3:fresh",
    ],
    convertImage: globalThis.mammoth.images.imgElement(async () => { images++; return { src: '' }; }),
  });
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  ctx.setLanguage(body.textContent);

  const nodes = [...body.children];
  const hasHeadings = nodes.some((n) => /^H[1-6]$/.test(n.tagName));
  let promoted = 0;
  let section = '';
  const loc = () => (section ? `seção ${section}` : 'início do documento');

  for (const node of nodes) {
    if (/^H[1-6]$/.test(node.tagName)) {
      const text = htmlText(node).replace(/\n/g, ' ');
      if (!text) continue;
      section = shorten(text);
      ctx.add({ type: 'heading', level: Number(node.tagName[1]), loc: loc(), text });
    } else if (node.tagName === 'UL' || node.tagName === 'OL') {
      const items = listItems(node);
      if (items.length) ctx.add({ type: 'list', loc: loc(), items });
    } else if (node.tagName === 'TABLE') {
      addHtmlTable(node, ctx, loc(), section);
    } else {
      const text = htmlText(node);
      if (!text) continue;
      if (!hasHeadings && looksLikeTitle(node, text)) {
        promoted++;
        section = shorten(text);
        ctx.add({ type: 'heading', level: 2, loc: loc(), text });
      } else {
        ctx.add({ type: 'para', loc: loc(), text });
      }
    }
  }
  if (promoted) ctx.warn(`O documento não usa estilos de título: ${plural(promoted, 'linha curta em destaque foi tratada', 'linhas curtas em destaque foram tratadas')} como título.`);
  else if (!hasHeadings && ctx.source.blocks.length > 5) ctx.warn('O documento não tem títulos; a divisão em seções foi deduzida só do texto.');
  if (images) ctx.warn(`${plural(images, 'imagem não foi lida', 'imagens não foram lidas')}: só texto e tabelas são usados.`);
}

const shorten = (text, max = 90) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);

function htmlText(node) {
  const copy = node.cloneNode(true);
  for (const br of copy.querySelectorAll('br')) br.replaceWith('\n');
  // As chamadas de nota de rodapé ("[1]") virariam números sem sentido no meio da frase.
  for (const ref of copy.querySelectorAll('sup a[href^="#"], a[href^="#footnote-ref"], a[href^="#endnote-ref"]')) ref.remove();
  return clean(copy.textContent);
}

function listItems(list) {
  const items = [];
  for (const li of list.children) {
    const own = li.cloneNode(true);
    for (const nested of own.querySelectorAll('ul, ol')) nested.remove();
    const text = htmlText(own);
    if (text) items.push(text);
    for (const nested of li.querySelectorAll(':scope > ul, :scope > ol')) items.push(...listItems(nested));
  }
  return items;
}

function looksLikeTitle(node, text) {
  if (text.length > 100 || text.includes('\n') || /[.;:,!?]$/.test(text) || !/\p{L}/u.test(text)) return false;
  const strong = [...node.querySelectorAll('strong')].map((s) => s.textContent).join('');
  const allBold = clean(strong).replace(/\s/g, '') === text.replace(/\s/g, '');
  const letters = text.replace(/[^\p{L}]/gu, '');
  return allBold || (letters.length >= 4 && letters === letters.toUpperCase());
}

function addHtmlTable(node, ctx, loc, section) {
  const grid = [];
  let headerRows = 0;
  const rows = [...node.querySelectorAll('tr')].filter((tr) => tr.closest('table') === node);
  rows.forEach((tr, r) => {
    grid[r] ||= [];
    if (tr.closest('thead')) headerRows++;
    let c = 0;
    for (const td of tr.children) {
      while (grid[r][c]) c++;
      const cell = { text: htmlText(td), bold: Boolean(td.querySelector('strong')) };
      const colspan = Math.min(Number(td.getAttribute('colspan')) || 1, LIMITS.tableColumns);
      const rowspan = Math.min(Number(td.getAttribute('rowspan')) || 1, rows.length - r);
      for (let y = 0; y < rowspan; y++) {
        grid[r + y] ||= [];
        for (let x = 0; x < colspan; x++) grid[r + y][c + x] = x || y ? { ...cell, copy: true, vertical: x === 0 } : cell;
      }
      c += colspan;
    }
  });
  addTableOrText(grid.map((r) => Array.from(r, (cell) => cell || null)), ctx, { loc, name: section, header: headerRows > 0 });
}

function addTableOrText(grid, ctx, { loc, name, header }) {
  const table = buildTable(grid, ctx, { name, header });
  if (table) { ctx.add({ type: 'table', loc, table }); return; }
  const text = gridText(grid);
  if (text) ctx.add({ type: 'para', loc, text });
}

// ---------------------------------------------------------------- XLSX

const BUILTIN_FORMATS = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '$#,##0', 6: '$#,##0', 7: '$#,##0.00', 8: '$#,##0.00',
  9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy',
  18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd/mm/yyyy h:mm',
  37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00', 41: '#,##0', 42: '$#,##0', 43: '#,##0.00', 44: '$#,##0.00',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss', 48: '0.00E+00', 49: '@',
};

/** Resume um código de formato do Excel: tipo, casas decimais, milhar, unidade. */
function readFormat(id, code) {
  const isBuiltin = code === undefined;
  let format = isBuiltin ? BUILTIN_FORMATS[id] ?? 'General' : code;
  format = format.split(';')[0];
  // Em formatos internos o símbolo é o da moeda do computador, que não está gravado no arquivo.
  const localeCurrency = isBuiltin && format.startsWith('$');
  let currency = '';
  format = format.replace(/\[\$([^\]-]*)(?:-[^\]]*)?\]/g, (_, symbol) => { currency = symbol.trim() || currency; return ''; });
  const literals = [];
  format = format.replace(/"([^"]*)"/g, (_, text) => { literals.push(text); return ''; }).replace(/\\(.)/g, (_, c) => { literals.push(c); return ''; }).replace(/_./g, '').replace(/\*./g, '');
  const elapsed = /\[h+\]|\[m+\]|\[s+\]/i.test(format);
  format = format.replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '');
  const literal = literals.join('').trim();
  currency ||= literal.match(/R\$|US\$|€|£|\$/)?.[0] || format.match(/R\$|US\$|€|£|\$/)?.[0] || '';
  if (!/general|geral|standard/i.test(format) && (elapsed || /[ymdhs]/i.test(format))) {
    const lower = format.toLowerCase();
    const hour = /h|s|\[/.test(lower);
    return { type: 'date', elapsed, year: /y/.test(lower), day: /d/.test(lower), month: /m/.test(hour ? lower.replace(/h+:?m+|m+:?s+/g, '') : lower), hour };
  }
  const digits = format.split('.');
  const decimals = digits[1] ? (digits[1].match(/[0#?]/g) || []).length : 0;
  const base = { decimals, grouping: /[#0],[#0]/.test(format), general: /general|geral|standard/i.test(format) || format.trim() === '@' };
  if (format.includes('%') || literal === '%') return { ...base, type: 'percent', unit: '%' };
  if (currency) return { ...base, type: 'currency', unit: localeCurrency ? '' : currency, localeCurrency };
  return { ...base, type: 'number', unit: /^\p{L}[\p{L}²³/. ]{0,14}$/u.test(literal) ? literal : '' };
}

/** Número de série do Excel => ISO. O calendário de 1900 conta um 29/02/1900 que não existiu. */
function serialToIso(serial, format, date1904) {
  let days = Math.floor(serial);
  const seconds = Math.round((serial - days) * 86400);
  if (date1904) days += 1462;
  else if (days < 60) days += 1;
  const date = new Date(Date.UTC(1899, 11, 30) + days * 86400000 + seconds * 1000).toISOString();
  if (!format.day && format.month && format.year) return date.slice(0, 7);
  if (!format.day && !format.month && format.year) return date.slice(0, 4);
  return format.hour && seconds ? date.slice(0, 16) : date.slice(0, 10);
}

async function readXlsx(bytes, ctx) {
  const zip = await openZip(bytes);
  const root = [...(await zip.relations('')).values()].find((r) => r.type === 'officeDocument')?.target || 'xl/workbook.xml';
  const workbook = await zip.readXml(root);
  if (!workbook || !first(workbook, 'sheets')) throw new ReadError('O arquivo não é uma planilha do Excel válida.');
  const rels = await zip.relations(root);
  const partOf = (type) => [...rels.values()].find((r) => r.type === type)?.target;
  const date1904 = /^(1|true)$/i.test(first(workbook, 'workbookPr')?.getAttribute('date1904') || '');

  const stringsPart = partOf('sharedStrings');
  const stringsDoc = stringsPart && (await zip.readXml(stringsPart));
  const strings = stringsDoc ? all(stringsDoc, 'si').map(richText) : [];
  const formats = await readCellFormats(zip, partOf('styles'));

  const sheets = all(first(workbook, 'sheets'), 'sheet').map((s) => ({ name: s.getAttribute('name') || 'sem nome', state: s.getAttribute('state') || 'visible', rel: rels.get(nsAttribute(s, 'id')) }));
  ctx.setLanguage([...sheets.map((s) => s.name), ...strings.slice(0, 5000)].join(' \n'));

  const hidden = sheets.filter((s) => s.state !== 'visible').map((s) => `"${s.name}"`);
  if (hidden.length) ctx.warn(`${plural(hidden.length, 'aba oculta não foi lida', 'abas ocultas não foram lidas')}: ${shortList(hidden)}.`);

  const shared = { zip, strings, formats, date1904 };
  for (const sheet of sheets) {
    if (sheet.state !== 'visible') continue;
    if (sheet.rel?.type !== 'worksheet') {
      ctx.warn(`A aba "${sheet.name}" só tem gráfico e não foi lida.`);
      continue;
    }
    ctx.onProgress(`Lendo ${ctx.source.name}, aba ${sheet.name}`);
    await pause();
    const doc = await zip.readXml(sheet.rel.target);
    if (doc) readSheet(doc, sheet.name, shared, ctx);
  }
}

/** Texto de um <si> ou <is>, sem a fonética japonesa (rPh). */
function richText(node) {
  return children(node).map((c) => (c.localName === 't' ? c.textContent : c.localName === 'r' ? children(c, 't').map((t) => t.textContent).join('') : '')).join('');
}

async function readCellFormats(zip, part) {
  const doc = part && (await zip.readXml(part));
  if (!doc) return [];
  const custom = new Map(all(doc, 'numFmt').filter((n) => n.parentNode.localName === 'numFmts').map((n) => [n.getAttribute('numFmtId'), n.getAttribute('formatCode') || 'General']));
  const cellXfs = first(doc, 'cellXfs');
  return (cellXfs ? children(cellXfs, 'xf') : []).map((xf) => {
    const id = xf.getAttribute('numFmtId') || '0';
    return readFormat(Number(id), custom.get(id));
  });
}

function parseRef(ref) {
  const m = String(ref).match(/^\$?([A-Z]+)\$?(\d+)$/i);
  if (!m) return null;
  return { col: [...m[1].toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1, row: Number(m[2]) - 1 };
}

function readSheet(doc, name, { strings, formats, date1904 }, ctx) {
  const { lang } = ctx;
  const hiddenColumns = new Set();
  let hiddenColumnsUsed = 0;
  for (const col of all(doc, 'col')) {
    if (!/^(1|true)$/.test(col.getAttribute('hidden') || '')) continue;
    // Ocultar "até o fim" grava max=16384.
    for (let c = Number(col.getAttribute('min')); c <= Math.min(Number(col.getAttribute('max')), 16384); c++) hiddenColumns.add(c - 1);
  }

  const cells = new Map(); // linha => Map(coluna => célula)
  const seenHiddenColumns = new Set();
  let hiddenRows = 0;
  let missingResults = 0;
  let errors = 0;
  let localeCurrency = false;
  let truncated = 0;
  let nextRow = 0;
  const rowNodes = first(doc, 'sheetData') ? children(first(doc, 'sheetData'), 'row') : [];
  for (const rowNode of rowNodes) {
    const r = rowNode.getAttribute('r') ? Number(rowNode.getAttribute('r')) - 1 : nextRow;
    nextRow = r + 1;
    const isHidden = /^(1|true)$/.test(rowNode.getAttribute('hidden') || '');
    const row = new Map();
    let nextColumn = 0;
    for (const node of rowNode.children) {
      if (node.localName !== 'c') continue;
      const c = parseRef(node.getAttribute('r'))?.col ?? nextColumn;
      nextColumn = c + 1;
      const cell = readCell(node);
      if (!cell) continue;
      if (hiddenColumns.has(c)) { seenHiddenColumns.add(c); continue; }
      row.set(c, cell);
    }
    if (!row.size) continue;
    if (isHidden) { hiddenRows++; continue; }
    // Folga acima do limite por tabela: a aba pode ter mais de uma.
    if (cells.size >= LIMITS.tableRows * 2) { truncated++; continue; }
    cells.set(r, row);
  }

  function readCell(node) {
    const type = node.getAttribute('t') || 'n';
    if (type === 'inlineStr') {
      const inline = child(node, 'is');
      const text = inline ? clean(richText(inline)) : '';
      return text ? { text, type: 'text' } : null;
    }
    const raw = child(node, 'v')?.textContent;
    if (raw === undefined || raw === '') {
      if (child(node, 'f')) missingResults++;
      return null;
    }
    if (type === 's') { const text = clean(strings[Number(raw)]); return text ? { text } : null; }
    if (type === 'str') { const text = clean(raw); return text ? { text } : null; }
    if (type === 'b') return { text: lang.startsWith('en') ? (raw === '1' ? 'TRUE' : 'FALSE') : raw === '1' ? 'Sim' : 'Não' };
    if (type === 'e') { errors++; return { text: raw, value: null }; }
    const format = formats[Number(node.getAttribute('s') || 0)] || readFormat(0);
    if (type === 'd') {
      const iso = raw.slice(0, 10);
      return { text: formatDate(iso, lang), value: iso, type: 'date' };
    }
    const number = Number(raw);
    if (!Number.isFinite(number)) return { text: raw };
    return numberCell(number, format);
  }

  function numberCell(number, format) {
    if (format.type === 'date') {
      if (format.elapsed || (number >= 0 && number < 1 && format.hour)) {
        const minutes = Math.round(number * 1440);
        return { text: `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}` };
      }
      if (number < 1 || number > 2958465) return { text: String(number), value: number, type: 'number' };
      const iso = serialToIso(number, format, date1904);
      return { text: formatDate(iso, lang), value: iso, type: 'date' };
    }
    const value = Number((format.type === 'percent' ? number * 100 : number).toPrecision(15));
    let { unit } = format;
    if (format.localeCurrency) { localeCurrency = true; unit = /^pt/.test(lang) ? 'R$' : /^en/.test(lang) ? '$' : '€'; }
    const decimals = format.general ? { maxDecimals: 10, grouping: false } : { decimals: format.decimals, grouping: format.grouping };
    return { text: formatNumber(value, lang, { type: format.type, unit, ...decimals }), value, type: format.type, unit };
  }

  for (const merge of all(doc, 'mergeCell')) {
    const [from, to] = (merge.getAttribute('ref') || '').split(':').map(parseRef);
    const origin = from && to && cells.get(from.row)?.get(from.col);
    if (!origin) continue;
    for (let r = from.row; r <= Math.min(to.row, from.row + LIMITS.tableRows); r++) {
      if (!cells.has(r)) continue;
      for (let c = from.col; c <= Math.min(to.col, from.col + LIMITS.tableColumns); c++) {
        if ((r !== from.row || c !== from.col) && !hiddenColumns.has(c)) cells.get(r).set(c, { ...origin, copy: true, vertical: c === from.col });
      }
    }
  }

  if (hiddenRows) ctx.warn(`Aba "${name}": ${plural(hiddenRows, 'linha oculta ou filtrada não foi lida', 'linhas ocultas ou filtradas não foram lidas')}.`);
  if (seenHiddenColumns.size) ctx.warn(`Aba "${name}": ${plural(seenHiddenColumns.size, 'coluna oculta não foi lida', 'colunas ocultas não foram lidas')}.`);
  if (missingResults) ctx.warn(`Aba "${name}": ${plural(missingResults, 'fórmula sem resultado gravado ficou vazia', 'fórmulas sem resultado gravado ficaram vazias')}. Abra e salve a planilha no Excel para gravar os resultados.`);
  if (errors) ctx.warn(`Aba "${name}": ${plural(errors, 'célula com erro de fórmula ficou vazia', 'células com erro de fórmula ficaram vazias')}.`);
  if (localeCurrency) ctx.warn(`Aba "${name}": a planilha usa a moeda padrão do computador; os valores foram lidos na moeda do idioma do arquivo. Confira.`);
  if (!cells.size) { ctx.warn(`Aba "${name}" está vazia.`); return; }

  // Linhas e colunas compactadas: uma célula perdida na linha 1.000.000 não pode criar uma grade enorme.
  const usedColumns = [...new Set([...cells.values()].flatMap((row) => [...row.keys()]))].sort((a, b) => a - b);
  const columnIndex = compact(usedColumns.filter((c) => c <= usedColumns[0] + 1000));
  const rowIndex = compact([...cells.keys()].sort((a, b) => a - b));
  if (usedColumns[usedColumns.length - 1] > usedColumns[0] + 1000) ctx.warn(`Aba "${name}": as colunas muito à direita não foram lidas.`);
  const grid = rowIndex.map((r) => columnIndex.map((c) => (r === null || c === null ? null : cells.get(r).get(c) || null)));
  addGrid(grid, ctx, {
    name,
    truncated,
    locate: (r1, c1, r2, c2) => `aba ${name}!${columnLetter(columnIndex[c1])}${rowIndex[r1] + 1}:${columnLetter(columnIndex[c2])}${rowIndex[r2] + 1}`,
  });
}

/** Troca cada salto na numeração por um único null: [0,1,7] => [0,1,null,7]. */
function compact(sorted) {
  const out = [];
  sorted.forEach((n, i) => {
    if (i && n > sorted[i - 1] + 1) out.push(null);
    out.push(n);
  });
  return out;
}

// ---------------------------------------------------------------- CSV e textos

/** UTF-8 estrito; se falhar, windows-1252. */
function decodeText(bytes, ctx) {
  let text;
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) text = new TextDecoder('utf-16le').decode(bytes);
  else if (bytes[0] === 0xFE && bytes[1] === 0xFF) text = new TextDecoder('utf-16be').decode(bytes);
  else {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder('windows-1252').decode(bytes);
      ctx.warn('O arquivo não está em UTF-8 e foi lido como Windows-1252. Confira os acentos.');
    }
  }
  if ((text.slice(0, 5000).match(/\u0000/g) || []).length > 5) throw new ReadError('O arquivo não é de texto.');
  if (text.length > LIMITS.textChars) {
    text = text.slice(0, text.lastIndexOf('\n', LIMITS.textChars) + 1 || LIMITS.textChars);
    ctx.warn(`Arquivo muito longo: só os primeiros ${LIMITS.textChars / 1e6} milhões de caracteres foram lidos.`);
  }
  return text.replace(/\r\n?/g, '\n');
}

/**
 * Separa registros respeitando aspas. Devolve [{line, fields}] e se as aspas ficaram abertas.
 * Aspas só abrem campo no começo dele: `Tubo 3/4" aço` continua inteiro.
 */
function parseDelimited(text, delimiter, { quotes = true, maxRecords = Infinity } = {}) {
  const records = [];
  let fields = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRecord = () => {
    fields.push(field);
    records.push({ line: startLine, fields });
    fields = [];
    field = '';
    startLine = line;
  };
  let i = 0;
  for (; i < text.length && records.length < maxRecords; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else { if (ch === '\n') line++; field += ch; }
    } else if (ch === '"' && quotes && !field.trim()) { quoted = true; field = ''; }
    else if (ch === delimiter) { fields.push(field); field = ''; }
    else if (ch === '\n') { line++; endRecord(); }
    else field += ch;
  }
  if (records.length < maxRecords && (field || fields.length)) endRecord();
  return { records, unclosed: quoted };
}

/** O separador é o que divide mais linhas no mesmo número de campos. */
function sniffDelimiter(text) {
  let best = { delimiter: ';', score: 0 };
  for (const delimiter of [';', '\t', ',', '|']) {
    const records = parseDelimited(text.slice(0, 100000), delimiter, { maxRecords: 60 }).records.filter((r) => r.fields.some((f) => f.trim()));
    const counts = new Map();
    for (const { fields } of records) if (fields.length > 1) counts.set(fields.length, (counts.get(fields.length) || 0) + 1);
    const [width, hits] = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] || [1, 0];
    const score = records.length ? hits / records.length + Math.min(width, 20) / 1000 : 0;
    if (score > best.score + 0.02) best = { delimiter, score };
  }
  return best.delimiter;
}

async function readCsv(bytes, ctx) {
  let text = decodeText(bytes, ctx);
  let firstLine = 0;
  let delimiter;
  const directive = text.match(/^sep=(.)\n/i);
  if (directive) { delimiter = directive[1]; text = text.slice(directive[0].length); firstLine = 1; }
  delimiter ||= sniffDelimiter(text);
  let { records, unclosed } = parseDelimited(text, delimiter);
  if (unclosed) {
    ({ records } = parseDelimited(text, delimiter, { quotes: false }));
    ctx.warn('Há aspas abertas que não fecham; elas foram tratadas como texto comum.');
  }
  ctx.setLanguage(records.slice(0, 20000).map((r) => r.fields.join('\n')).join('\n'));
  const main = records.map((r) => r.fields.length);
  const usual = mode(main.filter((n) => n > 1));
  const uneven = records.filter((r) => r.fields.length > 1 && r.fields.length !== usual).map((r) => r.line + firstLine);
  if (usual && uneven.length && uneven.length < records.length / 2) ctx.warn(`${plural(uneven.length, 'linha tem', 'linhas têm')} número de colunas diferente do restante: ${shortList(uneven)}.`);

  let truncated = 0;
  const limit = LIMITS.tableRows * 2;
  if (records.length > limit) { truncated = records.length - limit; records = records.slice(0, limit); }
  const grid = records.map((r) => r.fields.map((f) => (f.trim() ? { text: clean(f) } : null)));
  addGrid(grid, ctx, {
    name: ctx.source.name.replace(/\.[^.]+$/, ''),
    truncated,
    locate: (r1, _c1, r2) => `linhas ${records[r1].line + firstLine} a ${records[r2].line + firstLine}`,
  });
}

function mode(values) {
  const counts = new Map();
  let best;
  for (const v of values) {
    counts.set(v, (counts.get(v) || 0) + 1);
    if (best === undefined || counts.get(v) > counts.get(best)) best = v;
  }
  return best;
}

// Os códigos \uF0xx são os marcadores que o Word grava com as fontes Symbol e Wingdings.
const BULLET = /^\s*(?:[-*+•●▪■◦‣·–—\uF0B7\uF0A7\uF0D8\uF076\uF0FC]|[a-zA-Z]\))\s+(?=\S)/;
const NUMBERED = /^\s*(\d{1,2})[.)]\s+(?=\S)/;

async function readText(bytes, ctx) {
  const text = decodeText(bytes, ctx);
  ctx.setLanguage(text);
  const lines = text.split('\n');
  let section = '';
  let i = 0;
  // "1. Andamento" colado ao parágrafo: título, desde que o arquivo repita esse padrão.
  const glued = (n) => !lines[n - 1]?.trim() && /^\s*(?:\d+(?:\.\d+)*[.)]|\d+(?:\.\d+)+)\s+\p{Lu}/u.test(lines[n]) && isPlainTitle(lines[n].trim()) && lines[n].trim().split(/\s+/).length <= 9
    && Boolean(lines[n + 1]?.trim()) && !NUMBERED.test(lines[n + 1]) && /^\s*(?:\p{Lu}|[-*•]|\d[\d./]{2,}(?:\s\p{L}+){0,2}\s?:\s)/u.test(lines[n + 1]); // "1900: A interpretação…" também é conteúdo
  const withTitles = lines.filter((_, n) => glued(n)).length > 1;
  const width = proseWidth(lines);
  // Quebra feita pelo autor: a palavra seguinte caberia na linha, a linha de baixo começa como item novo e a de cima não para no meio da frase.
  const startsItem = (n) => /^\s*["“(]?[\p{Lu}\d]/u.test(lines[n + 1] || '') && !UNFINISHED.test(lines[n]);
  const ownBreak = (n) => startsItem(n) && lines[n].trimEnd().length + 1 + lines[n + 1].trim().split(/\s/)[0].length <= width;
  /** Linhas soltas: todas as quebras são do autor. Uma só no meio de frase mostra que o trecho é um parágrafo quebrado. */
  const separate = (from, to) => {
    if (lowerNotes(lines.slice(from, to + 1))) return true;
    const open = lines.slice(from, to + 1).map((l) => !/[.!?;:,]["”)]?$/.test(l.trim()));
    // Sem nenhum ponto final e com toda linha em maiúscula, é lista mesmo que a linha encoste na margem.
    const fits = open.every(Boolean) ? startsItem : ownBreak;
    for (let n = from; n < to; n++) if (!fits(n)) return false;
    return to > from && open.slice(0, -1).some(Boolean) && (open.at(-1) || to - from > 1);
  };
  /** "2.1 Itens" fica dentro de "2. Achados". */
  const depth = (line) => 1 + Math.min(3, (line.trim().match(/^\d+(?:\.\d+)*/)?.[0].split('.').length || 1));
  let signed = false;
  const leftOut = [];
  const first = lines.findIndex((l) => l.trim());
  /** A linha anterior é um título sozinho, que não é o nome do documento: o que vem abaixo é o conteúdo dele. */
  const headed = (n) => {
    let above = n - 1;
    while (above >= 0 && !lines[above].trim()) above--;
    return above > first && !lines[above - 1]?.trim() && !BULLET.test(lines[above]) && !/[.!?;,]$/.test(lines[above].trim());
  };
  // "Situação" em linha própria, depois de uma linha em branco e antes do texto que ela nomeia.
  const subtitle = (n) => {
    const line = lines[n].trim();
    if (lines[n - 1]?.trim() || LABELLED.test(line) || PLACE_AND_DATE.test(line) || line.length > 60 || line.split(/\s+/).length > 8 || !/^\p{Lu}/u.test(line) || !/[\p{L}\d)]$/u.test(line)) return false;
    let next = n + 1;
    while (next < lines.length && !lines[next].trim()) next++;
    if (next === lines.length) return false;
    const below = lines[next].trim();
    if (BULLET.test(below) || NUMBERED.test(below)) return true;
    // Abaixo tem de vir frase; nome e cargo de uma assinatura não são título e texto.
    let end = next;
    while (end + 1 < lines.length && lines[end + 1].trim()) end++;
    if (!/^[\p{Lu}\d"“]/u.test(below) && !lowerNotes(lines.slice(next, end + 1))) return false;
    // Linhas soltas, uma embaixo da outra, também são o conteúdo do subtítulo; nome de pessoa sobre cargo é assinatura.
    if (!/[.!?;:]["”)]?$/.test(lines[end].trim())) {
      if ((PERSON.test(line) && ROLE.test(below)) || lines.slice(next, end + 1).some((l) => ADDRESS.test(l.trim()))) return false;
      if (end > next && !separate(next, end)) return false;
      // "Frete sobe para R$ 850 em fevereiro" sobre outras linhas iguais é o primeiro item, não o nome delas.
      if (next === n + 1 && (/\d/.test(line) || line.split(/\s+/).length > 5 || headed(n))) return false;
    }
    // Num parágrafo quebrado por largura, a palavra seguinte não caberia na linha.
    return next > n + 1 || line.length + 1 + below.split(/\s/)[0].length <= width;
  };
  while (i < lines.length) {
    if (!lines[i].trim()) { i++; continue; }
    const start = i;
    while (i < lines.length && lines[i].trim()) i++;
    let chunk = lines.slice(start, i);
    // Saudação, despedida e assinatura não são conteúdo de slide. Só saem quando o texto as identifica, e o aviso repete o que saiu.
    if (chunk.length === 1 && GREETING.test(chunk[0].trim())) { leftOut.push(chunk[0].trim()); continue; }
    const last = !lines.slice(i).some((l) => l.trim());
    const cue = FAREWELL.test(chunk[0].trim()) || (PLACE_AND_DATE.test(chunk[0].trim()) && start !== first && lines.slice(i).filter((l) => l.trim()).length <= 6) ? 1 : 0;
    const name = chunk.slice(cue).map((l) => l.trim());
    const roles = name.slice(1).filter((l) => ROLE.test(l)).length;
    const signature = name.length > 0 && name.length <= 6 && PERSON.test(name[0]) && !name.some((l) => /[!?;:]$/.test(l) || BULLET.test(l) || NUMBERED.test(l))
      && (name.length === 1 ? cue || (signed && last) : roles === 1 && ROLE.test(name[1]) && (cue || signed || (last && !headed(start))));
    if (cue || signature) {
      const out = signature ? chunk.length : cue;
      leftOut.push(...chunk.slice(0, out).map((l) => l.trim()));
      signed = true;
      i = start + out;
      continue;
    }
    signed = false;
    if (start === first && namesText(lines, start)) {
      ctx.add({ type: 'heading', level: 1, loc: `linha ${start + 1}`, text: clean(chunk[0]) });
      i = start + 1;
      continue;
    }
    const named = (withTitles && glued(start)) || (chunk.length > 1 && subtitle(start));
    if (named) {
      section = shorten(clean(chunk[0]));
      ctx.add({ type: 'heading', level: depth(chunk[0]), loc: `seção ${section}`, text: clean(chunk[0]) });
      chunk = chunk.slice(1);
    }
    const loc = () => (section ? `seção ${section}` : `linha ${start + 1}`);
    let paragraph = [];
    let items = [];
    const flush = () => {
      if (paragraph.length) ctx.add({ type: 'para', loc: loc(), text: clean(paragraph.join(' ')) });
      if (items.length) ctx.add({ type: 'list', loc: loc(), items: items.map(clean) });
      paragraph = [];
      items = [];
    };
    if (chunk.length === 1 && (isPlainTitle(chunk[0].trim()) || (!named && subtitle(start)))) {
      section = shorten(clean(chunk[0]));
      ctx.add({ type: 'heading', level: depth(chunk[0]), loc: loc(), text: clean(chunk[0]) });
      continue;
    }
    const isNumberedList = chunk.filter((l) => NUMBERED.test(l)).length > 1;
    for (const line of chunk) {
      const marker = BULLET.test(line) ? BULLET : isNumberedList && NUMBERED.test(line) ? NUMBERED : null;
      // "Data: ..." e "Participantes: ..." são linhas do autor, não a continuação da frase.
      if (!marker && !items.length && paragraph.length && LABELLED.test(line)) flush();
      if (marker) {
        if (paragraph.length) flush();
        items.push(line.replace(marker, ''));
      } else if (items.length) items[items.length - 1] += ` ${line.trim()}`;
      else paragraph.push(line);
    }
    // "Joana Prestes", "Ivo Sampaio", cada um na sua linha e sem ponto final: são itens, não uma frase só.
    if (paragraph.length > 1 && !items.length) {
      const from = start + (i - start - paragraph.length);
      if (separate(from, i - 1)) {
        items = paragraph.map((l) => l.trim());
        paragraph = [];
        // Equipe em linhas alternadas, nome e cargo: um item por pessoa.
        if (items.length % 2 === 0 && items.every((t, k) => (k % 2 ? ROLE : PERSON).test(t))) items = items.flatMap((t, k) => (k % 2 ? [] : [`${t}, ${items[k + 1]}`]));
      }
    }
    flush();
  }
  if (leftOut.length) ctx.warn(`Ficou fora dos slides, por ser saudação, despedida ou assinatura: "${leftOut.join(' / ')}".`);
  // Subtítulo, endereço, data e autor logo abaixo do título identificam o documento; quem monta os slides os leva à capa.
  const { blocks } = ctx.source;
  if (blocks[0]?.type === 'heading') for (const b of blocks.slice(1)) {
    if (b.type === 'heading' || !(b.items || [b.text]).every(namesOnly)) break;
    b.front = true;
  }
}

const PERSON = /^\p{Lu}\p{Ll}+(?: (?:d[aeo]s? |e )?\p{Lu}\p{Ll}+)+$/u;
const ROLE = /^(?:vice-)?(?:diretora?|gerente|coordenadora?|supervisora?|consultora?|analista|presidente|sóci[oa]|chefe|líder|engenheir[oa]|contadora?|advogad[oa]|assistente|secretári[oa]|especialista|director|manager|head|lead|analyst|consultant|partner|ceo|cfo|cio|coo)(?:(?: d[aeo]s?| e| of| and) \p{L}+| \p{Lu}\p{L}*)*(?:, .+)?$/iu;
const FAREWELL = /^(?:atenciosamente|cordialmente|respeitosamente|obrigad[oa](?: (?:a tod[oa]s|pela (?:atenção|confiança|parceria|presença)))?|grat[oa]|(?:um )?abraços?|att|saudações|(?:best |kind )?regards|sincerely|thank you|thanks|saludos|gracias)[,.!]*$/i;
const GREETING = /^(?:prezad[oa]s?|car[oa]s?|bom dia|boa tarde|boa noite|olá|dear|hello|hi|estimad[oa]s?)(?: [\p{L}. ]{1,40})?[,:!]$/iu;
/** A linha para no meio da frase: preposição, artigo, conjunção ou vírgula. */
const UNFINISHED = /(?:,|(?:^|\s)(?:[aeo]|as|os|ao|aos|à|às|d[aeo]s?|n[ao]s?|em|por|pel[ao]s?|para|com|sem|sob|sobre|entre|até|que|se|ou|um|uma|como|mas|seu|sua|the|of|and|to|in|for|with|or|an|el|la|los|las|del|y|con|para))\s*$/i;
const ADDRESS = /^(?:rua|av\.|avenida|rodovia|alameda|travessa|praça|estrada|cep)\s.*\d/i;
const FRONT = /^(?:data|autora?|cliente|local|projeto|versão|elaborado por|preparado por|responsável|participantes|date|author|prepared by)\b/i;
/** Linha que só nomeia: pessoa, empresa, endereço, data. "Frete mínimo sobe em fevereiro" não é. */
const namesOnly = (text) => !/[.!?;:]$/.test(text) && (FRONT.test(text) || PLACE_AND_DATE.test(text) || text.split(/\s+/).every((w) => /^(?:[\p{Lu}\d(–-]|d[aeo]s?$|n[ao]$|e$|em$|por$|of$|and$|the$)/u.test(w)));
/** Notas que começam em minúscula, sem ponto: cada linha é um item, porque um parágrafo começaria com maiúscula. */
const lowerNotes = (chunk) => chunk.length > 1 && /^\s*\p{Ll}/u.test(chunk[0]) && chunk.every((l) => !BULLET.test(l) && !/[.!?;:,]\s*$/.test(l) && !UNFINISHED.test(l));
/**
 * Largura em que o texto foi quebrado, medida só nos trechos que mostram quebra no meio da frase. Sem nenhum, não há margem:
 * num status de linhas curtas toda quebra é do autor. Link e item de lista não seguem a margem do parágrafo.
 */
function proseWidth(lines) {
  let width = 0;
  for (const block of lines.join('\n').split(/\n\s*\n/)) {
    const chunk = block.split('\n').filter((l) => l.trim());
    if (lowerNotes(chunk) || chunk.some((l) => BULLET.test(l)) || FAREWELL.test(chunk[0]?.trim()) || GREETING.test(chunk[0]?.trim())) continue;
    if (!chunk.some((l, k) => k && (/^\s*\p{Ll}/u.test(l) || /[^,]\s*$/.test(chunk[k - 1]) && UNFINISHED.test(chunk[k - 1])))) continue;
    width = Math.max(width, ...chunk.filter((l) => !/\S{40,}|https?:/.test(l)).map((l) => l.trimEnd().length));
  }
  return width || Infinity;
}
const PLACE_AND_DATE = /^\p{Lu}[\p{L} ]+(?:[-/] ?\p{Lu}{2})?, \d{1,2}º? de \p{L}+ de \d{4}\.?$/u;
const LABELLED = /^\s*\p{Lu}[\p{L} ]{1,30}: \S/u;
/**
 * A primeira linha dá nome ao texto: curta, sem ponto final, e a quebra depois dela é do autor. Num parágrafo quebrado por largura,
 * a palavra seguinte não caberia na linha.
 */
function namesText(lines, at) {
  const line = lines[at].trim();
  if (line.length > 90 || /[.;,:]$/.test(line) || LABELLED.test(line) || BULLET.test(line) || NUMBERED.test(line) || !lines.slice(at + 1).some((l) => l.trim())) return false;
  const next = lines[at + 1]?.trim();
  if (!next || LABELLED.test(next) || isPlainTitle(line)) return true;
  const width = proseWidth(lines);
  return !/^\p{Ll}/u.test(next) && !UNFINISHED.test(line) && line.length + 1 + next.split(/\s/)[0].length <= width;
}

/** Título em texto puro: linha isolada, curta, em maiúsculas ou numerada ("2. Escopo"). */
function isPlainTitle(line) {
  if (line.length > 90 || /[.;,]$/.test(line)) return false;
  const letters = line.replace(/[^\p{L}]/gu, '');
  return (letters.length >= 4 && letters === letters.toUpperCase()) || /^\d+(?:\.\d+)*[.)]?\s+\p{Lu}/u.test(line);
}

/** Tira a marcação de dentro da linha e guarda só o texto. */
function plainMarkdown(text) {
  return clean(text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\^[^\]]+\]/g, '')
    .replace(/(`+)(.+?)\1/g, '$2')
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\p{L}\d*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\p{L}\d*])/gu, '$1')
    .replace(/(?<![\p{L}\d_])_(?=\S)([^_]+?)(?<=\S)_(?![\p{L}\d_])/gu, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\\([\\`*_{}[\]()#+.!|-])/g, '$1'));
}

async function readMarkdown(bytes, ctx) {
  let text = decodeText(bytes, ctx);
  text = text.replace(/^---\n[\s\S]*?\n---\n/, (m) => '\n'.repeat(m.split('\n').length - 1)).replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ''));
  ctx.setLanguage(text);
  const lines = text.split('\n');
  let section = '';
  const loc = (line) => (section ? `seção ${section}` : `linha ${line + 1}`);
  const addHeading = (level, raw) => {
    const title = plainMarkdown(raw);
    if (!title) return;
    section = shorten(title);
    ctx.add({ type: 'heading', level, loc: loc(0), text: title });
  };
  const isRule = (line) => /^\s*([-*_])(\s*\1){2,}\s*$/.test(line);
  const isTableDivider = (line) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line || '') && line.includes('|');
  const splitRow = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => ({ text: plainMarkdown(c) }));
  const startsBlock = (line, next) => /^ {0,3}#{1,6}\s/.test(line) || /^\s*(```|~~~)/.test(line) || BULLET.test(line) || NUMBERED.test(line) || isRule(line) || (line.includes('|') && isTableDivider(next));

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || isRule(line)) { i++; continue; }
    const heading = line.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) { addHeading(heading[1].length, heading[2]); i++; continue; }
    const fence = line.match(/^\s*(```|~~~)/);
    if (fence) {
      const start = ++i;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) i++;
      const code = lines.slice(start, i++).join('\n').trim();
      if (code) ctx.add({ type: 'para', loc: loc(start), text: code });
      continue;
    }
    if (line.includes('|') && isTableDivider(lines[i + 1])) {
      const start = i;
      const grid = [splitRow(line)];
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) grid.push(splitRow(lines[i]));
      addTableOrText(grid, ctx, { loc: loc(start), name: section, header: true });
      continue;
    }
    if (BULLET.test(line) || NUMBERED.test(line)) {
      const start = i;
      const items = [];
      for (; i < lines.length; i++) {
        const marker = BULLET.test(lines[i]) ? BULLET : NUMBERED.test(lines[i]) ? NUMBERED : null;
        if (isRule(lines[i])) break;
        if (marker) items.push(lines[i].replace(marker, '').replace(/^\[[ xX]\]\s+/, ''));
        else if (lines[i].trim() && !startsBlock(lines[i], lines[i + 1])) items[items.length - 1] += ` ${lines[i].trim()}`;
        else if (!lines[i].trim() && (BULLET.test(lines[i + 1] || '') || NUMBERED.test(lines[i + 1] || ''))) continue;
        else break;
      }
      ctx.add({ type: 'list', loc: loc(start), items: items.map(plainMarkdown).filter(Boolean) });
      continue;
    }
    const start = i;
    const paragraph = [];
    let level = 0;
    for (; i < lines.length && lines[i].trim(); i++) {
      const underline = paragraph.length && lines[i].match(/^ {0,3}(=+|-+)\s*$/);
      if (underline) { level = underline[1][0] === '=' ? 1 : 2; i++; break; }
      if (paragraph.length && startsBlock(lines[i], lines[i + 1])) break;
      paragraph.push(lines[i].replace(/^\s*(?:>\s?)+/, ''));
    }
    if (level) addHeading(level, paragraph.join(' '));
    else {
      const content = plainMarkdown(paragraph.join(' '));
      if (content) ctx.add({ type: 'para', loc: loc(start), text: content });
    }
  }
}

// ---------------------------------------------------------------- PPTX

async function readPptx(bytes, ctx) {
  const zip = await openZip(bytes);
  const root = [...(await zip.relations('')).values()].find((r) => r.type === 'officeDocument')?.target || 'ppt/presentation.xml';
  const presentation = await zip.readXml(root);
  if (!presentation || presentation.documentElement.localName !== 'presentation') throw new ReadError('O arquivo não é uma apresentação do PowerPoint válida.');
  const rels = await zip.relations(root);
  const slides = all(presentation, 'sldId').map((s) => rels.get(nsAttribute(s, 'id'))?.target).filter(Boolean);

  const loaded = [];
  for (const target of slides) loaded.push({ target, doc: await zip.readXml(target) });
  ctx.setLanguage(loaded.map(({ doc }) => (doc ? all(doc, 't').map((t) => t.textContent).join(' ') : '')).join('\n'));

  const hidden = [];
  const pictures = [];
  let diagrams = 0;
  for (const [i, { target, doc }] of loaded.entries()) {
    if (!doc) continue;
    if (/^(0|false)$/.test(doc.documentElement.getAttribute('show') || '')) { hidden.push(i + 1); continue; }
    const loc = `slide ${i + 1}`;
    const slideRels = await zip.relations(target);
    const tree = first(doc, 'spTree');
    const shapes = tree ? flattenShapes(tree) : [];
    const isTitle = (shape) => /^(title|ctrTitle)$/.test(placeholderType(shape));
    const titleShape = shapes.find((s) => s.localName === 'sp' && isTitle(s) && shapeText(s));
    const title = titleShape ? shapeText(titleShape).replace(/\n/g, ' ') : '';
    const before = ctx.source.blocks.length;
    if (title) ctx.add({ type: 'heading', level: placeholderType(titleShape) === 'ctrTitle' ? 1 : 2, loc, text: title });

    for (const shape of shapes) {
      if (shape === titleShape) continue;
      if (shape.localName === 'graphicFrame') {
        const table = first(shape, 'tbl');
        const chart = [...shape.getElementsByTagNameNS('*', 'chart')].find((c) => nsAttribute(c, 'id'));
        if (table) addTableOrText(slideTable(table), ctx, { loc, name: title, header: /^(1|true)$/.test(child(table, 'tblPr')?.getAttribute('firstRow') || '') });
        else if (chart) await addChart(zip, slideRels.get(nsAttribute(chart, 'id'))?.target, ctx, `${loc}, gráfico`, title);
        else diagrams++;
      } else if (shape.localName === 'sp' && !/^(dt|ftr|sldNum|hdr)$/.test(placeholderType(shape))) {
        addShapeText(shape, ctx, loc);
      }
    }
    if (ctx.source.blocks.length === before && shapes.some((s) => s.localName === 'pic')) pictures.push(i + 1);

    const notesPart = [...slideRels.values()].find((r) => r.type === 'notesSlide')?.target;
    const notes = notesPart && (await zip.readXml(notesPart));
    if (notes) {
      for (const shape of all(notes, 'sp')) {
        const text = placeholderType(shape) === 'body' ? shapeText(shape) : '';
        if (text) ctx.add({ type: 'para', loc: `${loc}, notas`, text });
      }
    }
  }
  if (hidden.length) ctx.warn(`${plural(hidden.length, 'slide oculto não foi lido', 'slides ocultos não foram lidos')}: ${shortList(hidden)}.`);
  if (pictures.length) ctx.warn(`Slides só com imagem, sem texto para ler: ${shortList(pictures)}.`);
  if (diagrams) ctx.warn(`${plural(diagrams, 'diagrama ou objeto incorporado não foi lido', 'diagramas ou objetos incorporados não foram lidos')}.`);
}

function flattenShapes(node) {
  return children(node).flatMap((s) => {
    if (s.localName === 'grpSp') return flattenShapes(s);
    // Recursos novos vêm em AlternateContent; Choice e Fallback repetem o mesmo conteúdo.
    if (s.localName === 'AlternateContent') return flattenShapes(child(s, 'Choice') || child(s, 'Fallback') || s);
    return ['sp', 'pic', 'graphicFrame'].includes(s.localName) ? [s] : [];
  });
}

function placeholderType(shape) {
  const ph = first(shape, 'ph');
  return ph ? ph.getAttribute('type') || 'obj' : '';
}

function paragraphText(p) {
  return clean(children(p).map((n) => (n.localName === 'br' ? '\n' : n.localName === 'r' || n.localName === 'fld' ? child(n, 't')?.textContent || '' : '')).join(''));
}

function shapeText(shape) {
  const body = child(shape, 'txBody');
  return body ? children(body, 'p').map(paragraphText).filter(Boolean).join('\n') : '';
}

function addShapeText(shape, ctx, loc) {
  const body = child(shape, 'txBody');
  if (!body) return;
  const paragraphs = children(body, 'p').map((p) => {
    const props = child(p, 'pPr');
    const bullet = props && (child(props, 'buChar') || child(props, 'buAutoNum'));
    return { text: paragraphText(p), bullet: Boolean(bullet), none: Boolean(props && child(props, 'buNone')) };
  }).filter((p) => p.text);
  if (!paragraphs.length) return;
  // No corpo do slide o marcador vem do layout, não do parágrafo.
  const inBody = /^(body|obj)$/.test(placeholderType(shape));
  const isList = paragraphs.length > 1 && paragraphs.every((p) => p.bullet || (inBody && !p.none));
  if (isList) ctx.add({ type: 'list', loc, items: paragraphs.map((p) => p.text) });
  else ctx.add({ type: 'para', loc, text: paragraphs.map((p) => p.text).join('\n') });
}

function slideTable(table) {
  const grid = children(table, 'tr').map((tr) => children(tr, 'tc').map((tc) => {
    const text = shapeText(tc);
    return { text, h: /^(1|true)$/.test(tc.getAttribute('hMerge') || ''), v: /^(1|true)$/.test(tc.getAttribute('vMerge') || '') };
  }));
  grid.forEach((row, r) => row.forEach((cell, c) => {
    if (cell.h && row[c - 1]) grid[r][c] = { ...row[c - 1], copy: true, vertical: false };
    else if (cell.v && grid[r - 1]?.[c]) grid[r][c] = { ...grid[r - 1][c], copy: true, vertical: true };
  }));
  return grid;
}

/** Os valores de um gráfico ficam em cache no XML dele e viram uma tabela. */
async function addChart(zip, part, ctx, loc, name) {
  const doc = part && (await zip.readXml(part));
  if (!doc) return;
  const points = (node) => {
    const map = new Map();
    for (const pt of node ? all(node, 'pt') : []) map.set(Number(pt.getAttribute('idx')), child(pt, 'v')?.textContent ?? '');
    return map;
  };
  const series = all(doc, 'ser');
  if (!series.length) return;
  const categories = points(child(series[0], 'cat') || child(series[0], 'xVal'));
  const values = series.map((s) => points(child(s, 'val') || child(s, 'yVal')));
  const count = Math.max(categories.size, ...values.map((v) => v.size));
  if (!count) { ctx.warn(`Gráfico sem valores gravados em ${loc.split(',')[0]}.`); return; }
  const grid = [[{ text: 'Categoria' }, ...series.map((s, i) => ({ text: clean(child(s, 'tx') ? all(child(s, 'tx'), 'v')[0]?.textContent : '') || `Série ${i + 1}` }))]];
  const formats = series.map((s) => readFormat(-1, first(child(s, 'val') || s, 'formatCode')?.textContent || 'General'));
  for (let i = 0; i < Math.min(count, LIMITS.tableRows + 1); i++) {
    grid.push([{ text: clean(categories.get(i)) || String(i + 1) }, ...values.map((v, s) => {
      const raw = v.get(i);
      if (raw === undefined || raw === '' || !Number.isFinite(Number(raw))) return null;
      const { type, unit = '', decimals, grouping, general } = formats[s];
      const isPercent = type === 'percent';
      const value = Number((Number(raw) * (isPercent ? 100 : 1)).toPrecision(15));
      const kind = type === 'date' ? 'number' : type;
      return { value, type: kind, unit, text: formatNumber(value, ctx.lang, { type: kind, unit, ...(general || type === 'date' ? { maxDecimals: 10, grouping: false } : { decimals, grouping }) }) };
    })]);
  }
  addTableOrText(grid, ctx, { loc, name, header: true });
}

// ---------------------------------------------------------------- PDF

let pdfLibrary;
function loadPdfLibrary() {
  pdfLibrary ||= import('../vendor/pdf.min.js').then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.js', import.meta.url).href;
    return lib;
  }).catch((error) => {
    pdfLibrary = null;
    throw new ReadError(`A biblioteca de leitura de PDF não foi carregada. Recarregue a página. (${error.message})`);
  });
  return pdfLibrary;
}

async function readPdf(bytes, ctx) {
  const pdfjs = await loadPdfLibrary();
  const task = pdfjs.getDocument({ data: bytes, useWasm: false, isEvalSupported: false, disableFontFace: true, fontExtraProperties: true, verbosity: 0 });
  let pdf;
  try {
    pdf = await task.promise;
  } catch (error) {
    if (error?.name === 'PasswordException') throw new ReadError('O PDF está protegido por senha. Salve uma cópia sem senha.');
    throw new ReadError('O PDF está danificado ou não pôde ser aberto.');
  }
  try {
    const total = pdf.numPages;
    const count = Math.min(total, LIMITS.pdfPages);
    if (count < total) ctx.warn(`PDF com ${total} páginas: só as primeiras ${count} foram lidas.`);
    const pages = [];
    for (let n = 1; n <= count; n++) {
      if (n === 1 || n % 10 === 0) { ctx.onProgress(`Lendo ${ctx.source.name}, página ${n} de ${count}`); await pause(); }
      pages.push(await readPdfPage(pdfjs, await pdf.getPage(n), n));
    }
    pagesToBlocks(pages, ctx);
  } finally {
    await task.destroy();
  }
}

// O peso da fonte só fica disponível depois de interpretar a página inteira, o que é lento em arquivos longos.
const BOLD_PAGES = 80;
async function boldFonts(page) {
  try {
    await page.getOperatorList();
  } catch {
    return () => false;
  }
  const known = new Map();
  return (id) => {
    if (!known.has(id)) {
      const font = page.commonObjs.has(id) ? page.commonObjs.get(id) : null;
      known.set(id, Boolean(font && (font.bold || font.black || /bold|black|heavy/i.test(font.name || ''))));
    }
    return known.get(id);
  };
}

/** Trechos da página com caixa em pontos, y crescendo para baixo. */
async function readPdfPage(pdfjs, page, number) {
  const viewport = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  const isBold = number <= BOLD_PAGES ? await boldFonts(page) : () => false;
  const pieces = [];
  let rotated = 0;
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [a, b, c, d, x, y] = pdfjs.Util.transform(viewport.transform, item.transform);
    const size = Math.hypot(c, d);
    // Marca d'água e rótulos na vertical atrapalham a ordem de leitura.
    if (Math.abs(b) > Math.abs(a) * 0.1) { rotated += item.str.trim().length; continue; }
    if (size < 1) continue;
    pieces.push({ text: item.str, x0: x, x1: x + item.width, y, size, bold: isBold(item.fontName) });
  }
  page.cleanup();
  return { number, width: viewport.width, height: viewport.height, rotated, segments: toSegments(pieces) };
}

/** Junta os trechos da mesma linha de base e corta onde há um vão de coluna. */
function toSegments(pieces) {
  const lines = [];
  for (const piece of [...pieces].sort((p, q) => p.y - q.y || p.x0 - q.x0)) {
    // Sobrescritos e pequenas variações de base ficam na mesma linha.
    const line = lines.slice(-4).find((l) => Math.abs(l.y - piece.y) <= 0.35 * Math.max(l.size, piece.size));
    if (line) {
      line.pieces.push(piece);
      if (piece.size > line.size) { line.size = piece.size; line.y = piece.y; }
    } else lines.push({ y: piece.y, size: piece.size, pieces: [piece] });
  }
  const segments = [];
  for (const line of lines) {
    let current = null;
    for (const piece of line.pieces.sort((p, q) => p.x0 - q.x0)) {
      const gap = current ? piece.x0 - current.x1 : 0;
      // Texto duplicado no mesmo lugar é negrito simulado.
      if (current && piece.text === current.last.text && Math.abs(piece.x0 - current.last.x0) < 1) continue;
      const isMarker = current && gap < 4 * line.size && /^(?:[•●▪■◦‣·–—\uF0B7\uF0A7\uF0D8\uF076\uF0FC-]|\d{1,2}[.)]|[a-z]\))$/.test(current.text.trim());
      if (!current || (gap > 0.95 * line.size && !isMarker)) {
        current = { text: piece.text, x0: piece.x0, x1: piece.x1, y: line.y, size: piece.size, chars: piece.text.length, last: piece, bold: true, pieces: [] };
        segments.push(current);
      } else {
        const space = gap > 0.15 * line.size && !/\s$/.test(current.text) && !/^\s/.test(piece.text);
        current.text += (space ? ' ' : '') + piece.text;
        current.x1 = Math.max(current.x1, piece.x1);
        // O tamanho do segmento é o do trecho com mais letras.
        if (piece.text.length > current.chars) { current.size = piece.size; current.chars = piece.text.length; }
        current.last = piece;
      }
      current.bold &&= piece.bold;
      current.pieces.push(piece);
    }
  }
  return segments.map(({ text, x0, x1, y, size, bold, pieces: own }) => ({ text: text.trim(), x0, x1, y, size, bold, pieces: own }));
}

function pagesToBlocks(pages, ctx) {
  const textSize = (page) => page.segments.reduce((n, s) => n + s.text.length, 0);
  removeRepeatedLines(pages, ctx);
  const poor = pages.filter((p) => textSize(p) < 20).map((p) => p.number);
  if (poor.length === pages.length) {
    ctx.warn('O PDF quase não tem texto: provavelmente é digitalizado (imagem). Passe por um programa de reconhecimento de texto (OCR) e envie de novo.');
  } else if (poor.length) {
    ctx.warn(`Páginas quase sem texto, talvez digitalizadas ou só com imagem: ${shortList(poor)}.`);
  }
  const everything = pages.flatMap((p) => p.segments.map((s) => s.text)).join('\n');
  if (!everything) return;
  ctx.setLanguage(everything);
  if ((everything.match(/[\uFFFD\uE000-\uF8FF]/g) || []).length > everything.length * 0.05) ctx.warn('Parte do texto do PDF usa uma fonte sem tabela de letras e pode sair ilegível. Confira os trechos.');
  if (pages.some((p) => p.rotated > 40)) ctx.warn('Texto na vertical ou inclinado do PDF não foi lido.');

  const bodySize = weightedMedian(pages.flatMap((p) => p.segments.map((s) => [s.size, s.text.length])));
  const compounds = new Set((everything.match(/\p{L}+-\p{L}+/gu) || []).map((w) => w.toLowerCase()));
  const parts = [];
  for (const page of pages) {
    for (const part of orderRegion(page.segments, 0)) parts.push({ ...part, page: page.number });
  }
  if (parts.some((p) => p.uncertain)) ctx.warn('Há trechos alinhados em colunas que não puderam ser lidos como tabela com segurança e ficaram como texto.');
  emitPdfBlocks(parts, ctx, bodySize, compounds);
}

function weightedMedian(pairs) {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0]);
  const half = sorted.reduce((n, p) => n + p[1], 0) / 2;
  let sum = 0;
  for (const [value, weight] of sorted) { sum += weight; if (sum >= half) return value; }
  return 0;
}

/** Tira cabeçalhos e rodapés: linhas nas faixas de cima e de baixo que se repetem, trocando os dígitos. */
function removeRepeatedLines(pages, ctx) {
  const inBand = (page, s) => s.y < page.height * 0.1 || s.y > page.height * 0.9;
  const key = (page, s) => `${s.y < page.height / 2 ? 'topo' : 'base'}|${Math.round(s.y / 6)}|${s.text.replace(/\d+/g, '#').toLowerCase()}`;
  const count = new Map();
  for (const page of pages) {
    for (const k of new Set(page.segments.filter((s) => inBand(page, s)).map((s) => key(page, s)))) count.set(k, (count.get(k) || 0) + 1);
  }
  const needed = Math.max(2, Math.ceil(pages.length / 2));
  const removed = new Set();
  for (const page of pages) {
    page.segments = page.segments.filter((s) => {
      const isPageNumber = inBand(page, s) && /^(?:p(?:á|a)g(?:ina|e|\.)?\s*)?[-–]?\s*\d{1,4}\s*[-–]?(?:\s*(?:de|of|\/)\s*\d{1,4})?$/i.test(s.text) && pages.length > 1;
      const repeats = pages.length > 1 && inBand(page, s) && count.get(key(page, s)) >= needed;
      if (repeats && !isPageNumber) removed.add(s.text.replace(/\d+/g, '#'));
      return !isPageNumber && !repeats;
    });
  }
  if (removed.size) ctx.warn(`Cabeçalho ou rodapé repetido foi ignorado: ${shortList([...removed].map((t) => `"${shorten(t, 50)}"`), 3)}.`);
}

/**
 * Ordem de leitura: primeiro as tabelas, depois as colunas.
 * Devolve partes {kind:'line', segment, right} ou {kind:'table', rows}.
 */
function orderRegion(segments, depth) {
  const lines = groupLines(segments);
  if (!lines.length) return [];
  const out = [];
  let pending = [];
  const flush = () => {
    if (pending.length) out.push(...orderText(pending.flat(), depth));
    pending = [];
  };
  let i = 0;
  while (i < lines.length) {
    const table = findTable(lines, i);
    if (table) {
      flush();
      out.push(...table.parts);
      i = table.end;
    } else pending.push(lines[i++]);
  }
  flush();
  return out;
}

function groupLines(segments) {
  const lines = [];
  for (const s of [...segments].sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last[0].y - s.y) < 0.35 * Math.max(last[0].size, s.size)) last.push(s);
    else lines.push([s]);
  }
  for (const line of lines) line.sort((a, b) => a.x0 - b.x0);
  return lines;
}

const overlaps = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);

/** Quanto da linha é tinta: texto em colunas enche a linha, tabela deixa vãos. */
function fillRatio(line) {
  const span = line[line.length - 1].x1 - line[0].x0;
  return line.reduce((n, s) => n + s.x1 - s.x0, 0) / span;
}

/** Tabela a partir da linha `start`: ao menos 3 linhas cujos trechos caem nas mesmas faixas verticais. */
function findTable(lines, start) {
  if (lines[start].length < 2) return null;
  const rows = [lines[start]];
  let end = start + 1;
  const pitch = () => 2.8 * Math.max(...rows[rows.length - 1].map((s) => s.size));
  while (end < lines.length) {
    const line = lines[end];
    const previous = rows[rows.length - 1];
    if (line[0].y - previous[0].y > pitch() + 6) break;
    const bands = toBands(rows);
    const fits = line.every((s) => bands.filter((b) => overlaps(s, b) > 0).length <= 1);
    // Uma célula sozinha só pertence à tabela se for continuação dentro de uma coluna que não é a primeira.
    if (line.length === 1) {
      const isContinuation = fits && bands.slice(1).some((b) => overlaps(line[0], b) > 0) && line[0].y - previous[0].y < 1.7 * line[0].size;
      // Ou é uma linha só com o rótulo, no meio da tabela.
      const next = lines[end + 1];
      const isLabelRow = fits && overlaps(line[0], bands[0]) > 0 && next?.length >= 2 && next[0].y - line[0].y <= pitch() + 6 &&
        next.every((s) => bands.filter((b) => overlaps(s, b) > 0).length === 1);
      if (!isContinuation && !isLabelRow) break;
    } else if (!fits) {
      // As faixas podem se fundir (cabeçalho à esquerda, números à direita), mas não a ponto de juntar células da mesma linha.
      const usual = median([...rows, line].map((r) => r.length));
      if (toBands([...rows, line]).length < Math.max(2, usual)) break;
    }
    rows.push(line);
    end++;
  }
  const full = rows.filter((r) => r.length >= 2);
  if (full.length < 3) return null;
  const numeric = full.flat().filter((s) => /^[^\p{L}]*\d[^\p{L}]*$/u.test(s.text) || parseNumber(s.text)).length / full.flat().length;
  const fill = median(full.map(fillRatio));
  // Duas colunas de prosa também se alinham; elas enchem a linha e quase não têm números.
  if (fill > 0.8 && numeric < 0.3) return null;
  const words = full.flat().reduce((n, s) => n + s.text.split(/\s+/).length, 0) / full.flat().length;
  if (words > 6 && numeric < 0.2) return null;

  splitGluedCells(rows);
  const bands = joinLooseBands(toBands(rows), rows);
  const widest = Math.max(...full.map((r) => r.length));
  if (bands.length < 2 || (widest > 2 && bands.length < widest)) {
    // Alinhamento duvidoso: vira texto, uma linha por fileira.
    return { end, parts: rows.map((r) => ({ kind: 'row', y: r[0].y, text: r.map((s) => s.text).join(' | '), uncertain: true })) };
  }
  const grid = [];
  rows.forEach((row, r) => {
    const cells = bands.map(() => null);
    for (const s of row) {
      const at = bands.reduce((best, b, c) => (overlaps(s, b) > overlaps(s, bands[best]) ? c : best), 0);
      cells[at] = { text: cells[at] ? `${cells[at].text} ${s.text}` : s.text };
    }
    // Célula que quebrou de linha: a primeira coluna vem vazia e a linha está colada na de cima.
    const above = grid[grid.length - 1];
    const isWrap = above && !cells[0] && r > 0 && row[0].y - rows[r - 1][0].y < 1.45 * row[0].size && cells.every((c) => !c || !parseNumber(c.text));
    if (isWrap) cells.forEach((c, k) => { if (c) above[k] = { text: above[k] ? `${above[k].text} ${c.text}` : c.text }; });
    else grid.push(cells);
  });
  return { end, parts: [{ kind: 'table', y: rows[0][0].y, rows: grid }] };
}

/** Títulos vizinhos quase encostados viram um trecho só; as linhas de números mostram onde cortar. */
function splitGluedCells(rows) {
  const dataRows = rows.filter((r) => r.filter((s) => parseNumber(s.text)).length >= 2);
  if (dataRows.length < 2) return;
  const bands = toBands(dataRows);
  // Os números alinham à direita: cada título termina perto do fim da sua coluna ou começa no começo dela.
  const bandOf = (p) => {
    const distance = (b) => (overlaps(p, b) > 0 ? 0 : Math.max(b.x0 - p.x1, p.x0 - b.x1));
    return bands.reduce((best, b, i) => (distance(b) < distance(bands[best]) ? i : best), 0);
  };
  rows.forEach((row, r) => {
    if (dataRows.includes(row)) return;
    rows[r] = row.flatMap((s) => {
      const groups = [];
      for (const p of s.pieces) {
        const last = groups[groups.length - 1];
        const isGap = last && p.x0 - last.x1 > 0.4 * s.size;
        if (!last || (isGap && bandOf(p) !== bandOf(last))) groups.push({ ...s, text: p.text.trim(), x0: p.x0, x1: p.x1, pieces: [p] });
        else { last.text = `${last.text}${/^\s/.test(p.text) || p.x0 - last.x1 > 0.15 * s.size ? ' ' : ''}${p.text.trim()}`; last.x1 = p.x1; last.pieces.push(p); }
      }
      return groups.length > 1 ? groups : [s];
    });
  });
}

/** Junta faixas vizinhas que nunca aparecem na mesma linha: título alinhado à esquerda e números à direita. */
function joinLooseBands(bands, rows) {
  const out = bands.map((b) => ({ ...b }));
  const has = (row, b) => row.some((s) => overlaps(s, b) > 0);
  for (let i = 0; i + 1 < out.length;) {
    if (rows.some((row) => has(row, out[i]) && has(row, out[i + 1]))) i++;
    else { out[i].x1 = out[i + 1].x1; out.splice(i + 1, 1); }
  }
  return out;
}

/** Faixas verticais ocupadas: união dos intervalos que se sobrepõem. */
function toBands(rows) {
  const bands = [];
  for (const s of rows.flat().sort((a, b) => a.x0 - b.x0)) {
    const last = bands[bands.length - 1];
    if (last && s.x0 < last.x1 - 0.5) last.x1 = Math.max(last.x1, s.x1);
    else bands.push({ x0: s.x0, x1: s.x1 });
  }
  return bands;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Texto corrido: acha a calha entre colunas e lê cada coluna de cima a baixo, entre os trechos de largura total. */
function orderText(segments, depth) {
  const gutter = depth < 3 ? findGutter(segments) : null;
  if (gutter === null) {
    const right = Math.max(...segments.map((s) => s.x1));
    const left = Math.min(...segments.map((s) => s.x0));
    return groupLines(segments).map((line) => ({
      kind: 'line', y: line[0].y, size: line[0].size, bold: line.every((s) => s.bold), x0: line[0].x0, x1: line[line.length - 1].x1, left, right, text: line.map((s) => s.text).join(' '),
    }));
  }
  const out = [];
  let leftSide = [];
  let rightSide = [];
  const flush = () => {
    if (leftSide.length) out.push(...orderRegion(leftSide, depth + 1));
    if (rightSide.length) out.push(...orderRegion(rightSide, depth + 1));
    leftSide = [];
    rightSide = [];
  };
  for (const s of [...segments].sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
    if (s.x1 <= gutter) leftSide.push(s);
    else if (s.x0 >= gutter) rightSide.push(s);
    else { flush(); out.push(...orderText([s], 3)); }
  }
  flush();
  return out;
}

/** Posição x da calha entre duas colunas de prosa, ou null. */
function findGutter(segments) {
  if (segments.length < 8) return null;
  const x0 = Math.min(...segments.map((s) => s.x0));
  const x1 = Math.max(...segments.map((s) => s.x1));
  const width = x1 - x0;
  let best = null;
  const candidates = [...new Set(segments.map((s) => Math.round(s.x0)))].filter((x) => x > x0 + width * 0.2 && x < x1 - width * 0.2);
  for (const start of candidates) {
    const x = start - 1;
    const left = segments.filter((s) => s.x1 <= x);
    const right = segments.filter((s) => s.x0 >= x);
    const crossing = segments.length - left.length - right.length;
    if (left.length < 4 || right.length < 4 || crossing > segments.length * 0.3) continue;
    // Prosa enche a coluna; rótulos soltos à esquerda não.
    const leftEdge = Math.max(...left.map((s) => s.x1));
    const fullness = Math.min(median(left.map((s) => (s.x1 - s.x0) / (leftEdge - x0))), median(right.map((s) => (s.x1 - s.x0) / (x1 - x))));
    if (fullness < 0.45) continue;
    // Entre calhas possíveis vence a que corta menos linhas; no empate, a que tem mais trechos começando nela.
    const starts = right.filter((s) => Math.abs(s.x0 - start) < 2).length;
    const score = starts - crossing * 2;
    if (!best || score > best.score) best = { x, score };
  }
  return best && best.x;
}

const KEEP_HYPHEN_BEFORE = /^(?:se|me|te|nos|vos|lhe|lhes|lo|la|los|las|o|a|os|as|no|na)$/i;

/** Junta duas linhas do mesmo parágrafo, desfazendo a hifenização de fim de linha. */
function joinLines(a, b, compounds) {
  const head = a.match(/(\p{L}+)[-\u00AD\u2010]$/u);
  const tail = b.match(/^\p{Ll}+/u);
  if (!head || !tail) return `${a} ${b}`;
  const keep = !a.endsWith('\u00AD') && (compounds.has(`${head[1]}-${tail[0]}`.toLowerCase()) || KEEP_HYPHEN_BEFORE.test(tail[0]));
  return keep ? a + b : a.slice(0, -1) + b;
}

function emitPdfBlocks(parts, ctx, bodySize, compounds) {
  // Tamanhos maiores que o corpo viram níveis de título, do maior para o menor.
  const large = parts.filter((p) => p.kind === 'line' && p.size >= bodySize * 1.15 && p.text.length <= 160).map((p) => Math.round(p.size * 2) / 2);
  const levels = [...new Set(large)].sort((a, b) => b - a);
  const levelOf = (part) => {
    if (part.kind !== 'line' || part.size < bodySize * 1.15 || part.text.length > 160 || !/\p{L}/u.test(part.text)) return 0;
    return Math.min(levels.indexOf(Math.round(part.size * 2) / 2) + 1, 4);
  };
  // Linha curta toda em negrito, no tamanho do texto. Se quase tudo é negrito, o negrito não diz nada.
  const lineParts = parts.filter((p) => p.kind === 'line');
  const letters = (list) => list.reduce((n, p) => n + p.text.length, 0);
  const boldMeans = letters(lineParts.filter((p) => p.bold)) < letters(lineParts) * 0.4;
  const isBoldTitle = (p) => p.kind === 'line' && boldMeans && p.bold && p.size >= bodySize * 0.95 && p.text.length <= 100 &&
    /\p{L}{2}/u.test(p.text) && !/[.;,:]$/.test(p.text) && !BULLET.test(p.text);

  const paragraphs = []; // {type, text, page, level?, rows?}
  let previous = null;
  const pitches = [];
  for (let i = 1; i < parts.length; i++) {
    const gap = parts[i].y - parts[i - 1].y;
    if (parts[i].kind === 'line' && parts[i - 1].kind === 'line' && gap > 0 && gap < 3 * parts[i].size) pitches.push(gap / parts[i].size);
  }
  const usualPitch = median(pitches) || 1.2;

  for (const part of parts) {
    const current = paragraphs[paragraphs.length - 1];
    if (part.kind === 'table') {
      paragraphs.push({ type: 'table', rows: part.rows, page: part.page });
      previous = null;
      continue;
    }
    if (part.kind === 'row') {
      paragraphs.push({ type: 'para', text: part.text, page: part.page });
      previous = null;
      continue;
    }
    const level = levelOf(part) || (isBoldTitle(part) ? Math.min(levels.length + 1, 4) : 0);
    const isBullet = BULLET.test(part.text);
    const isNumbered = NUMBERED.test(part.text);
    const gap = previous ? part.y - previous.y : 0;
    const sameFlow = previous && gap > 0 && gap <= Math.max(usualPitch * 1.3, usualPitch + 0.25) * part.size && previous.page === part.page;
    // A linha de cima parou bem antes da margem: ali acabou o parágrafo.
    const slack = previous ? (previous.right - previous.x1) / (previous.right - previous.left || 1) : 0;
    const endedShort = previous && (slack > 0.4 || (slack > 0.2 && /[.!?:;]$/.test(previous.text)));
    const indented = previous && part.x0 > part.left + 0.8 * part.size && Math.abs(previous.x0 - previous.left) < 2 && current?.type === 'para';
    let joins = false;
    if (level) joins = sameFlow && current?.type === 'heading' && current.level === level;
    else if (current?.type === 'para' || current?.type === 'item') {
      if (isBullet || isNumbered) joins = false;
      else if (sameFlow) joins = !endedShort && !indented;
      // Parágrafo que continua na outra coluna ou página: frase aberta e reinício em minúscula.
      else joins = previous && (gap <= 0 || previous.page !== part.page) && !/[.!?:]$/.test(current.text) && /^[\p{Ll}\d(]/u.test(part.text);
    }
    if (joins) current.text = joinLines(current.text, part.text, compounds);
    else if (level) paragraphs.push({ type: 'heading', level, text: part.text, page: part.page });
    else paragraphs.push({ type: isBullet || isNumbered ? 'item' : 'para', numbered: isNumbered, text: part.text, page: part.page });
    previous = part;
  }

  let section = '';
  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    const loc = `p. ${p.page}`;
    if (p.type === 'table') addTableOrText(p.rows, ctx, { loc, name: section });
    else if (p.type === 'heading') { section = shorten(clean(p.text)); ctx.add({ type: 'heading', level: p.level, loc, text: clean(p.text) }); }
    else if (p.type === 'item') {
      const items = [p];
      while (paragraphs[i + 1]?.type === 'item' && paragraphs[i + 1].numbered === p.numbered) items.push(paragraphs[++i]);
      const text = clean(p.text);
      if (p.numbered && items.length === 1) {
        // "2. Escopo" sozinho e curto é título de seção; mais longo é parágrafo.
        const isTitle = text.length <= 80 && !/[.;,:]$/.test(text);
        if (isTitle) section = text;
        ctx.add(isTitle ? { type: 'heading', level: Math.min(levels.length + 1, 4), loc, text } : { type: 'para', loc, text });
      } else {
        ctx.add({ type: 'list', loc, items: items.map((it) => clean(it.text.replace(p.numbered ? NUMBERED : BULLET, ''))) });
      }
    } else if (clean(p.text)) ctx.add({ type: 'para', loc, text: clean(p.text) });
  }
}
