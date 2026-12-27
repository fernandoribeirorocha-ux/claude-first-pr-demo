// Grava as cenas num .pptx nativo e confere o resultado.
// O pacote é escrito aqui, peça por peça, só com JSZip: a biblioteca de slides produzia
// identificadores repetidos, peças inexistentes e <a:pPr> duplicado no mesmo parágrafo.
import { beatsOf } from './beats.js';
import { SLIDE, FONTS, getTheme, getMode, isBleed } from './config.js';
import { BULLET_INDENT } from './layout.js';

const EMU = 914400;
const emu = (inches) => Math.round(inches * EMU);
const W = 12192000;
const H = 6858000;
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const CT = 'application/vnd.openxmlformats-officedocument.';

// Caracteres de controle são inválidos em XML 1.0 e aparecem em texto extraído de PDF.
// eslint-disable-next-line no-control-regex
const clean = (text) => String(text ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
const esc = (text) => clean(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const LAYOUT_NAMES = {
  cover: 'Capa', section: 'Divisória', agenda: 'Agenda', summary: 'Sumário executivo', chart: 'Gráfico e leitura', table: 'Tabela',
  kpi: 'Indicadores', comparison: 'Comparação', process: 'Processo', blocks: 'Blocos de texto', closing: 'Fecho', appendix: 'Anexo',
};

// ---------------------------------------------------------------- cores e texto

// Cada cor da paleta aponta para uma posição do tema: trocar o tema no PowerPoint recolore tudo.
function colorScheme(theme) {
  const c = theme.colors;
  const slots = theme.dark
    ? { dk1: c.bg, lt1: c.ink, dk2: c.panel, lt2: c.text }
    : { dk1: c.ink, lt1: c.bg, dk2: c.text, lt2: c.panel };
  Object.assign(slots, { accent1: c.accent, accent2: c.neutrals[0], accent3: c.neutrals[1], accent4: c.neutrals[2], accent5: c.muted, accent6: c.rule, hlink: c.accent, folHlink: c.muted });
  const refs = new Map();
  const put = (hex, name) => { if (!refs.has(hex)) refs.set(hex, name); };
  put(c.bg, 'bg1'); put(c.ink, 'tx1'); put(c.panel, 'bg2'); put(c.text, 'tx2');
  put(c.accent, 'accent1'); c.neutrals.forEach((n, i) => put(n, `accent${i + 2}`)); put(c.muted, 'accent5'); put(c.rule, 'accent6');
  const map = theme.dark ? 'bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2"' : 'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2"';
  return { slots, clr: (hex) => (refs.has(hex) ? `<a:schemeClr val="${refs.get(hex)}"/>` : `<a:srgbClr val="${hex}"/>`), map: `<p:clrMap ${map} accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` };
}

const solid = (ctx, hex) => `<a:solidFill>${ctx.clr(hex)}</a:solidFill>`;
const box = (el, tag = 'a:xfrm') => `<${tag}><a:off x="${emu(el.x)}" y="${emu(el.y)}"/><a:ext cx="${emu(el.w)}" cy="${emu(el.h)}"/></${tag}>`;

function runXml(ctx, el, run, tag = 'a:r') {
  const bold = run.bold ?? el.bold ?? false;
  const major = el.font === ctx.theme.fonts.title && el.font !== ctx.theme.fonts.body;
  const pr = `<a:rPr lang="${ctx.lang}" sz="${Math.round(el.size * 100)}" b="${bold ? 1 : 0}" dirty="0">${solid(ctx, run.color || el.color)}<a:latin typeface="${major ? '+mj-lt' : '+mn-lt'}"/></a:rPr>`;
  if (tag === 'a:fld') return `<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum">${pr}<a:t>${esc(run.text)}</a:t></a:fld>`;
  return `<a:r>${pr}<a:t>${esc(run.text)}</a:t></a:r>`;
}

const ALIGN = { left: 'l', right: 'r', center: 'ctr' };

function paraXml(ctx, el, para, field) {
  const indent = emu((BULLET_INDENT * el.size) / 72);
  const after = para.spaceAfter ? `<a:spcAft><a:spcPts val="${Math.round(para.spaceAfter * 100)}"/></a:spcAft>` : '';
  const pr = para.bullet
    ? `<a:pPr marL="${indent}" indent="-${indent}" algn="${ALIGN[para.align] || 'l'}"><a:spcBef><a:spcPts val="0"/></a:spcBef>${after}<a:buFont typeface="Arial"/><a:buChar char="•"/></a:pPr>`
    : `<a:pPr marL="0" indent="0" algn="${ALIGN[para.align] || 'l'}"><a:spcBef><a:spcPts val="0"/></a:spcBef>${after}<a:buNone/></a:pPr>`;
  return `<a:p>${pr}${para.runs.map((r) => runXml(ctx, el, r, field ? 'a:fld' : 'a:r')).join('')}</a:p>`;
}

const ANCHOR = { top: 't', middle: 'ctr', bottom: 'b' };
const bodyPr = (valign) => `<a:bodyPr vert="horz" wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="${ANCHOR[valign] || 't'}"><a:noAutofit/></a:bodyPr>`;

const PLACEHOLDER = { title: 'type="title"', footer: 'type="ftr" sz="quarter" idx="11"', pagenum: 'type="sldNum" sz="quarter" idx="12"', source: 'type="body" sz="quarter" idx="13"', subtitle: 'type="subTitle" idx="1"' };
const PH_NAME = { title: 'Título', footer: 'Rodapé', pagenum: 'Número do slide', source: 'Fonte', subtitle: 'Subtítulo' };
const ROLE_NAME = { body: 'Texto', label: 'Rótulo', number: 'Número', source: 'Nota da tabela' };

function textXml(ctx, el, id, ph) {
  const name = ph ? PH_NAME[ph] : ROLE_NAME[el.role] || 'Texto';
  const nv = ph
    ? `<p:cNvPr id="${id}" name="${name} ${id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph ${PLACEHOLDER[ph]}/></p:nvPr>`
    : `<p:cNvPr id="${id}" name="${name} ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/>`;
  return `<p:sp><p:nvSpPr>${nv}</p:nvSpPr><p:spPr>${box(el)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>`
    + `<p:txBody>${bodyPr(el.valign)}<a:lstStyle/>${el.paras.map((p) => paraXml(ctx, el, p, ph === 'pagenum')).join('')}</p:txBody></p:sp>`;
}

const DECORATIVE = '<a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative" val="1"/></a:ext></a:extLst>';
const strokeXml = (ctx, color, width, dash, round = false) => (color ? `<a:ln w="${Math.round(width * 12700)}" cap="${round ? 'rnd' : 'flat'}">${solid(ctx, color)}<a:prstDash val="${dash ? 'dash' : 'solid'}"/>${round ? '<a:round/>' : ''}</a:ln>` : '<a:ln><a:noFill/></a:ln>');

/** O mesmo desenho da prévia, em forma livre: no PowerPoint dá para mudar cor e tamanho. */
function freeform(el) {
  const k = 100;
  const point = (x, y) => `<a:pt x="${Math.round(x * k)}" y="${Math.round(y * k)}"/>`;
  const ops = [...el.d.matchAll(/([MLCZ])([^MLCZ]*)/g)].map(([, op, text]) => {
    const v = text.trim() ? text.trim().split(/[\s,]+/).map(Number) : [];
    if (op === 'M') return `<a:moveTo>${point(v[0], v[1])}</a:moveTo>`;
    if (op === 'L') return `<a:lnTo>${point(v[0], v[1])}</a:lnTo>`;
    if (op === 'C') return `<a:cubicBezTo>${point(v[0], v[1])}${point(v[2], v[3])}${point(v[4], v[5])}</a:cubicBezTo>`;
    return '<a:close/>';
  }).join('');
  return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${Math.round(el.vb[0] * k)}" h="${Math.round(el.vb[1] * k)}"${el.fill ? '' : ' fill="none"'}>${ops}</a:path></a:pathLst></a:custGeom>`;
}

function shapeXml(ctx, el, id) {
  const free = el.shape === 'path';
  const line = el.shape === 'line';
  const tag = line ? 'p:cxnSp' : 'p:sp';
  const nv = line ? 'p:nvCxnSpPr' : 'p:nvSpPr';
  const c = line ? '<p:cNvCxnSpPr/>' : '<p:cNvSpPr/>';
  const body = line ? '' : `<p:txBody>${bodyPr('middle')}<a:lstStyle/><a:p><a:endParaRPr lang="${ctx.lang}" dirty="0"/></a:p></p:txBody>`;
  return `<${tag}><${nv}><p:cNvPr id="${id}" name="${line ? 'Filete' : free ? (el.icon ? `Figura ${esc(el.icon)}` : 'Figura') : 'Campo'} ${id}"${el.alt ? ` descr="${esc(el.alt)}"/>` : `>${DECORATIVE}</p:cNvPr>`}${c}<p:nvPr/></${nv}>`
    + `<p:spPr>${box(el)}${free ? freeform(el) : `<a:prstGeom prst="${el.shape === 'ellipse' ? 'ellipse' : line ? 'line' : 'rect'}"><a:avLst/></a:prstGeom>`}${el.fill ? solid(ctx, el.fill) : line ? '' : '<a:noFill/>'}${strokeXml(ctx, el.line, el.lineW || 0.75, el.dash, free)}</p:spPr>${body}</${tag}>`;
}

function tableXml(ctx, el, id) {
  const { colors } = el;
  const none = ['L', 'R', 'T'].map((s) => `<a:ln${s} w="0"><a:noFill/></a:ln${s}>`).join('');
  const rows = [el.header, ...el.rows].map((row, r) => {
    const strong = r === 0 || r - 1 === el.highlightRow;
    const color = r === 0 ? colors.head : strong ? colors.highlight : colors.text;
    const cells = row.map((text, c) => {
      const cell = { font: el.font, size: el.size, bold: strong, color };
      const rule = `<a:lnB w="${r ? 6350 : 12700}" cap="flat" cmpd="sng" algn="ctr">${solid(ctx, r ? colors.rule : colors.headRule)}<a:prstDash val="solid"/></a:lnB>`;
      const fill = r && strong ? solid(ctx, colors.highlightBg) : '<a:noFill/>';
      const para = text
        ? paraXml(ctx, cell, { runs: [{ text }], align: el.align[c] })
        : `<a:p><a:endParaRPr lang="${ctx.lang}" sz="${el.size * 100}" dirty="0"/></a:p>`;
      return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${para}</a:txBody><a:tcPr marL="${emu(el.padL[c])}" marR="${emu(0.1)}" marT="${emu(0.03)}" marB="${emu(0.03)}" anchor="ctr">${none}${rule}${fill}</a:tcPr></a:tc>`;
    });
    return `<a:tr h="${emu(el.rowH[r])}">${cells.join('')}</a:tr>`;
  });
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Tabela ${id}" descr="${esc(el.alt)}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${box(el, 'p:xfrm')}`
    + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${el.colW.map((w) => `<a:gridCol w="${emu(w)}"/>`).join('')}</a:tblGrid>${rows.join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

const chartFrameXml = (el, id, rid) => `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Gráfico ${id}" descr="${esc(el.alt)}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${box(el, 'p:xfrm')}`
  + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rid}"/></a:graphicData></a:graphic></p:graphicFrame>`;

// ---------------------------------------------------------------- gráfico nativo

const LCID = { 'pt-br': '416', 'pt-pt': '816', pt: '416', 'en-us': '409', 'en-gb': '809', en: '409', 'es-es': 'C0A', 'es-mx': '80A', es: 'C0A', 'fr-fr': '40C', fr: '40C', 'de-de': '407', de: '407', 'it-it': '410', it: '410' };

export function numberCode(fmt) {
  const key = String(fmt.lang || '').toLowerCase();
  const lcid = LCID[key] || LCID[key.slice(0, 2)];
  const quote = (t) => (t ? `"${t.replace(/"/g, '')}"` : '');
  const fixed = (t) => quote((t || '').replace(/ /g, '\u00a0'));
  return `${lcid ? `[$-${lcid}]` : ''}${fixed(fmt.prefix)}#,##0${fmt.decimals ? `.${'0'.repeat(fmt.decimals)}` : ''}${','.repeat(fmt.scale)}${fixed(fmt.suffix)}`;
}

// Sem entradas de pasta: alguns serviços de nuvem recusam pacotes que as trazem.
function newZip() {
  const zip = new globalThis.JSZip();
  return {
    file: (path, data) => zip.file(path, data, { createFolders: false }),
    bytes: () => zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }),
  };
}

const colName = (i) => (i < 26 ? String.fromCharCode(65 + i) : colName(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

const MONTHS = ['jan|ene', 'fev|feb', 'mar', 'abr|apr', 'mai|may', 'jun', 'jul', 'ago|aug', 'set|sep', 'out|oct', 'nov', 'dez|dec|dic'].map((m) => new RegExp(`^(${m})$`, 'i'));

// Meses seguidos ("jan/24", "fev/24") viram datas de verdade quando nem todo rótulo cabe no eixo:
// o eixo de datas espaça os rótulos em qualquer programa; o de texto, só no PowerPoint.
function monthSerials(categories) {
  const months = categories.map((c) => {
    const m = /^(\p{L}{3})[/ ](\d{2})$/u.exec(c);
    const month = m ? MONTHS.findIndex((q) => q.test(m[1])) : -1;
    return month < 0 ? null : (2000 + Number(m[2])) * 12 + month;
  });
  if (months.some((m, i) => m === null || (i && m !== months[i - 1] + 1))) return null;
  return months.map((m) => Date.UTC(Math.floor(m / 12), m % 12, 1) / 86400000 + 25569);
}

// Numa linha, realizado e previsto viram duas séries que se encontram no último ponto real:
// é o único jeito de o tracejado sobreviver em qualquer programa e continuar editável.
function chartSeries(el) {
  const out = [];
  el.data.series.forEach((serie, s) => {
    const { forecast, values } = serie;
    const partial = el.chartKind === 'line' && forecast?.some(Boolean) && !forecast.every(Boolean);
    if (!partial) { out.push({ s, name: el.endNames?.[s] || serie.name, values, dash: Boolean(forecast?.some(Boolean)), owns: () => true }); return; }
    const cut = forecast.indexOf(true);
    out.push({ s, name: serie.name, values: values.map((v, i) => (i < cut ? v : null)), dash: false, owns: (i) => i < cut });
    out.push({ s, name: el.endNames[s], values: values.map((v, i) => (i >= cut - 1 ? v : null)), dash: true, owns: (i) => i >= cut });
  });
  return out;
}

const textProps = (ctx, size, color, bold = false, wrap = '') => `<c:txPr><a:bodyPr rot="0" vert="horz"${wrap}/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size * 100}" b="${bold ? 1 : 0}">${solid(ctx, color)}<a:latin typeface="+mn-lt"/></a:defRPr></a:pPr><a:endParaRPr lang="${ctx.lang}"/></a:p></c:txPr>`;
const NO_LABELS = '<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>';

function chartXml(ctx, el) {
  const { colors, size, plot } = el;
  const { categories } = el.data;
  const code = esc(numberCode(el.labelFmt || el.fmt));
  const series = chartSeries(el);
  const n = categories.length;
  const kind = el.chartKind;
  const isPie = kind === 'pie';
  const isLine = kind === 'line';
  const frac = (v) => Number(v.toFixed(5));

  const dates = (isLine || !el.horizontal) && el.skip > 1 ? monthSerials(categories) : null;
  const dateCode = `${numberCode({ lang: el.fmt.lang, decimals: 0, scale: 0 }).split('#')[0]}mmm${categories[0]?.includes(' ') ? ' ' : '/'}yy`;
  const catXml = dates
    ? `<c:cat><c:numRef><c:f>Sheet1!$A$2:$A$${n + 1}</c:f><c:numCache><c:formatCode>${dateCode}</c:formatCode><c:ptCount val="${n}"/>${dates.map((d, i) => `<c:pt idx="${i}"><c:v>${d}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:cat>`
    : `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$${n + 1}</c:f><c:strCache><c:ptCount val="${n}"/>${categories.map((c, i) => `<c:pt idx="${i}"><c:v>${esc(c)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`;
  const seriesXml = series.map((q, order) => {
    const col = colName(order + 1);
    const strong = q.s === el.hl.s;
    const color = colors.series[q.s];
    const labels = el.labelPoints.filter((p) => p.s === q.s && q.owns(p.i) && q.values[p.i] !== null).sort((a, b) => a.i - b.i).map(({ i }) => {
      const st = el.labelStyle[`${q.s}:${i}`];
      const move = st.dy || st.dx ? `<c:layout><c:manualLayout><c:x val="${frac((st.dx || 0) / el.w)}"/><c:y val="${frac((st.dy || 0) / el.h)}"/></c:manualLayout></c:layout>` : '';
      const named = isLine && st.pos === 'r' && el.nameOnEnd;
      const shows = isPie
        ? `<c:showLegendKey val="0"/><c:showVal val="${el.piePercent ? 0 : 1}"/><c:showCatName val="1"/><c:showSerName val="0"/><c:showPercent val="${el.piePercent ? 1 : 0}"/><c:showBubbleSize val="0"/><c:separator>\n</c:separator>`
        : `<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="${named ? 1 : 0}"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>${named ? '<c:separator> </c:separator>' : ''}`;
      const pos = isPie ? 'outEnd' : st.pos;
      return `<c:dLbl><c:idx val="${i}"/>${move}<c:numFmt formatCode="${isPie && el.piePercent ? '0%' : code}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${textProps(ctx, size, st.color, st.bold, isPie ? '' : ' wrap="none"')}<c:dLblPos val="${pos}"/>${shows}</c:dLbl>`;
    }).join('');
    const values = `<c:val><c:numRef><c:f>Sheet1!$${col}$2:$${col}$${n + 1}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${n}"/>${q.values.map((v, i) => (v === null ? '' : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)).join('')}</c:numCache></c:numRef></c:val>`;
    const head = `<c:idx val="${order}"/><c:order val="${order}"/><c:tx><c:strRef><c:f>Sheet1!$${col}$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${esc(q.name)}</c:v></c:pt></c:strCache></c:strRef></c:tx>`;
    const dLbls = `<c:dLbls>${labels}${NO_LABELS}</c:dLbls>`;
    if (isLine) {
      const ln = `<a:ln w="${(strong ? 3 : 2) * 12700}" cap="rnd">${solid(ctx, color)}<a:prstDash val="${q.dash ? 'dash' : 'solid'}"/><a:round/></a:ln>`;
      const dot = `<c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr>${solid(ctx, color)}<a:ln><a:noFill/></a:ln></c:spPr></c:marker>`;
      const dots = q.values.map((v, i) => {
        const lonely = (q.values[i - 1] ?? null) === null && (q.values[i + 1] ?? null) === null;
        if (v === null || !q.owns(i) || !(el.labelStyle[`${q.s}:${i}`]?.dot || lonely)) return '';
        return `<c:dPt><c:idx val="${i}"/>${dot}<c:bubble3D val="0"/><c:spPr>${ln}</c:spPr></c:dPt>`;
      }).join('');
      return `<c:ser>${head}<c:spPr>${ln}</c:spPr><c:marker><c:symbol val="none"/></c:marker>${dots}${dLbls}${catXml}${values}<c:smooth val="0"/></c:ser>`;
    }
    const fillOf = (mark) => `<c:spPr>${solid(ctx, mark.fill)}${mark.dash ? strokeXml(ctx, mark.line, 1, true) : el.stacked || isPie ? strokeXml(ctx, colors.bg, isPie ? 1.5 : 0.75) : '<a:ln><a:noFill/></a:ln>'}</c:spPr>`;
    const base = { fill: color };
    const points = el.marks[q.s].map((mark, i) => (isPie || mark.fill !== base.fill || mark.dash
      ? `<c:dPt><c:idx val="${i}"/>${isPie ? '' : '<c:invertIfNegative val="0"/>'}<c:bubble3D val="0"/>${fillOf(mark)}</c:dPt>` : '')).join('');
    return `<c:ser>${head}${fillOf(base)}${isPie ? '' : '<c:invertIfNegative val="0"/>'}${points}${dLbls}${catXml}${values}</c:ser>`;
  }).join('');

  let body;
  if (isPie) body = `<c:pieChart><c:varyColors val="0"/>${seriesXml}<c:dLbls>${NO_LABELS}</c:dLbls><c:firstSliceAng val="0"/></c:pieChart>`;
  else {
    const chart = isLine
      ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${seriesXml}<c:dLbls>${NO_LABELS}</c:dLbls><c:marker val="1"/><c:axId val="111111111"/><c:axId val="222222222"/></c:lineChart>`
      : `<c:barChart><c:barDir val="${el.horizontal ? 'bar' : 'col'}"/><c:grouping val="${el.stacked ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${seriesXml}<c:dLbls>${NO_LABELS}</c:dLbls><c:gapWidth val="${el.gapWidth}"/><c:overlap val="${el.stacked ? 100 : 0}"/><c:axId val="111111111"/><c:axId val="222222222"/></c:barChart>`;
    const skip = !el.horizontal && el.skip > 1 ? `<c:tickLblSkip val="${el.skip}"/>` : '<c:tickLblSkip val="1"/>';
    const catLine = isLine ? '<a:ln><a:noFill/></a:ln>' : strokeXml(ctx, colors.axis, 0.75);
    const catHead = `<c:axId val="111111111"/><c:scaling><c:orientation val="${el.horizontal ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${el.horizontal ? 'l' : 'b'}"/><c:numFmt formatCode="${dates ? dateCode : 'General'}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr>${catLine}</c:spPr>${textProps(ctx, size, isLine ? colors.muted : colors.text)}<c:crossAx val="222222222"/><c:crosses val="autoZero"/>`;
    const cat = dates
      ? `<c:dateAx>${catHead}<c:auto val="0"/><c:lblOffset val="40"/><c:baseTimeUnit val="months"/><c:majorUnit val="${el.skip}"/><c:majorTimeUnit val="months"/></c:dateAx>`
      : `<c:catAx>${catHead}<c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="40"/>${skip}<c:noMultiLvlLbl val="1"/></c:catAx>`;
    const grid = el.axis.visible ? `<c:majorGridlines><c:spPr>${strokeXml(ctx, colors.grid, 0.75)}</c:spPr></c:majorGridlines>` : '';
    const val = `<c:valAx><c:axId val="222222222"/><c:scaling><c:orientation val="minMax"/><c:max val="${el.axis.max}"/><c:min val="${el.axis.min}"/></c:scaling><c:delete val="${el.axis.visible ? 0 : 1}"/><c:axPos val="${el.horizontal ? 't' : 'l'}"/>${grid}<c:numFmt formatCode="${el.tickFmt ? esc(numberCode(el.tickFmt)) : code}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${textProps(ctx, size, colors.muted)}<c:crossAx val="111111111"/><c:crosses val="${isLine ? 'min' : 'autoZero'}"/><c:crossBetween val="between"/>${el.axis.step ? `<c:majorUnit val="${el.axis.step}"/>` : ''}</c:valAx>`;
    body = chart + cat + val;
  }
  const layout = `<c:layout><c:manualLayout><c:layoutTarget val="inner"/><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="${frac(plot.x / el.w)}"/><c:y val="${frac(plot.y / el.h)}"/><c:w val="${frac(plot.w / el.w)}"/><c:h val="${frac(plot.h / el.h)}"/></c:manualLayout></c:layout>`;
  const xml = `${HEAD}<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}"><c:date1904 val="0"/><c:lang val="${ctx.lang}"/><c:roundedCorners val="0"/>`
    + `<c:chart><c:autoTitleDeleted val="1"/><c:plotArea>${layout}${body}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>`
    + `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${textProps(ctx, size, colors.text)}<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
  return { xml, dateCode: dates && dateCode, sheet: [['', ...series.map((q) => q.name)], ...categories.map((c, i) => [dates ? dates[i] : c, ...series.map((q) => q.values[i])])] };
}

// Planilha mínima embutida: é ela que abre em "Editar dados" no PowerPoint.
async function workbook(rows, dateCode) {
  const zip = newZip();
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const cells = rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => {
    const ref = `${colName(c)}${r + 1}`;
    if (v === null || v === undefined || v === '') return '';
    return typeof v === 'number' ? `<c r="${ref}"${dateCode && c === 0 ? ' s="1"' : ''}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const last = `${colName(rows[0].length - 1)}${rows.length}`;
  zip.file('[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CT}spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}spreadsheetml.styles+xml"/></Types>`);
  zip.file('_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `${HEAD}<workbook xmlns="${main}" xmlns:r="${REL}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`);
  zip.file('xl/styles.xml', `${HEAD}<styleSheet xmlns="${main}">${dateCode ? `<numFmts count="1"><numFmt numFmtId="164" formatCode="${dateCode}"/></numFmts>` : ''}<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="${dateCode ? 164 : 0}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  zip.file('xl/worksheets/sheet1.xml', `${HEAD}<worksheet xmlns="${main}"><dimension ref="A1:${last}"/><cols><col min="1" max="1" width="28" customWidth="1"/></cols><sheetData>${cells}</sheetData></worksheet>`);
  return zip.bytes();
}

// ---------------------------------------------------------------- tema, mestre e layouts

function themeXml(ctx, name) {
  const { slots } = ctx.scheme;
  const { fonts } = ctx.theme;
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const font = (tag, face) => `<a:${tag}><a:latin typeface="${face}"/><a:ea typeface=""/><a:cs typeface=""/></a:${tag}>`;
  return `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${esc(name)}"><a:themeElements><a:clrScheme name="${esc(name)}">${Object.entries(slots).map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`).join('')}</a:clrScheme>`
    + `<a:fontScheme name="${esc(name)}">${font('majorFont', fonts.title)}${font('minorFont', fonts.body)}</a:fontScheme>`
    + `<a:fmtScheme name="Office"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${[6350, 12700, 19050].map((w) => `<a:ln w="${w}">${fill}<a:prstDash val="solid"/></a:ln>`).join('')}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

const TREE_HEAD = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const background = (ctx, hex) => `<p:bg><p:bgPr>${solid(ctx, hex)}<a:effectLst/></p:bgPr></p:bg>`;

// Espaço reservado do mestre ou do layout, com o estilo que os slides herdam.
function placeholderXml(ctx, { ph, attrs, name, el, prompt, field }, id) {
  const { size, color, bold } = el;
  const style = `<a:lstStyle><a:lvl1pPr marL="0" indent="0" algn="${ALIGN[el.align] || 'l'}"><a:spcBef><a:spcPts val="0"/></a:spcBef><a:buNone/><a:defRPr sz="${size * 100}" b="${bold ? 1 : 0}">${solid(ctx, color)}<a:latin typeface="${ph === 'title' ? '+mj-lt' : '+mn-lt'}"/></a:defRPr></a:lvl1pPr></a:lstStyle>`;
  const text = field
    ? `<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="${ctx.lang}"/><a:t>‹#›</a:t></a:fld>`
    : prompt ? `<a:r><a:rPr lang="${ctx.lang}"/><a:t>${esc(prompt)}</a:t></a:r>` : `<a:endParaRPr lang="${ctx.lang}"/>`;
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name} ${id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph ${attrs || PLACEHOLDER[ph]}/></p:nvPr></p:nvSpPr><p:spPr>${box(el)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody>${bodyPr(el.valign)}${style}<a:p>${text}</a:p></p:txBody></p:sp>`;
}

function defaultPlaceholders(ctx) {
  const { theme: { colors: C }, M } = ctx;
  const right = SLIDE.w - SLIDE.margin;
  const small = { size: M.source.size, color: C.muted, h: 0.2, y: 6.8 };
  return {
    title: { x: SLIDE.margin, y: 0.5, w: 11.4, h: (M.title.size * 2.5) / 72, size: M.title.size, color: C.ink, bold: true, valign: 'top' },
    body: { x: SLIDE.margin, y: 2, w: SLIDE.w - 2 * SLIDE.margin, h: 4.5, size: M.body.size, color: C.text, valign: 'top' },
    footer: { ...small, x: right - 3.5, w: 2.9, align: 'right' },
    pagenum: { ...small, x: right - 0.5, w: 0.5, align: 'right' },
    source: { ...small, x: SLIDE.margin, w: 8.2 },
  };
}

function masterXml(ctx, layoutCount) {
  const D = defaultPlaceholders(ctx);
  const level = (n, extra) => `<a:lvl${n}pPr marL="${(n - 1) * 228600 + (extra ? 228600 : 0)}" indent="${extra ? -228600 : 0}" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">`;
  const body = [1, 2, 3, 4, 5].map((n) => `${level(n, n > 1)}<a:spcBef><a:spcPts val="600"/></a:spcBef>${n > 1 ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : '<a:buNone/>'}<a:defRPr sz="${(n === 1 ? ctx.M.body.size : ctx.M.body.min) * 100}" kern="1200"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${n}pPr>`).join('');
  const shapes = [
    { ph: 'title', name: 'Título', el: D.title, prompt: 'Clique para editar o título' },
    { ph: 'body', attrs: 'type="body" idx="1"', name: 'Texto', el: D.body, prompt: 'Clique para editar o texto' },
    { ph: 'footer', attrs: 'type="ftr" sz="quarter" idx="3"', name: 'Rodapé', el: D.footer },
    { ph: 'pagenum', attrs: 'type="sldNum" sz="quarter" idx="4"', name: 'Número do slide', el: D.pagenum, field: true },
  ].map((p, i) => placeholderXml(ctx, p, i + 2)).join('');
  const ids = Array.from({ length: layoutCount }, (_, i) => `<p:sldLayoutId id="${2147483649 + i}" r:id="rId${i + 1}"/>`).join('');
  return `${HEAD}<p:sldMaster ${NS}><p:cSld>${background(ctx, ctx.theme.colors.bg)}<p:spTree>${TREE_HEAD}${shapes}</p:spTree></p:cSld>${ctx.scheme.map}<p:sldLayoutIdLst>${ids}</p:sldLayoutIdLst><p:hf hdr="0" dt="0"/>`
    + `<p:txStyles><p:titleStyle>${level(1, false)}<a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/><a:defRPr sz="${ctx.M.title.size * 100}" b="1" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle>${body}</p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="${ctx.lang}"/></a:defPPr></p:otherStyle></p:txStyles></p:sldMaster>`;
}

const titleOf = (scene) => scene.elements.find((e) => e.role === 'title');
const subtitleOf = (scene) => (scene.layout === 'cover' ? scene.elements.find((e) => e.role === 'body') : undefined);

// Um layout por desenho de slide. Os campos de cor que sangram a página ficam no layout, não no slide.
function collectLayouts(ctx, scenes) {
  const layouts = new Map();
  for (const scene of scenes) {
    const fields = scene.elements.filter(isBleed);
    const key = `${scene.layout}|${scene.bg}|${JSON.stringify(fields)}`;
    if (!layouts.has(key)) {
      const same = [...layouts.values()].filter((l) => l.kind === scene.layout).length;
      const name = `${LAYOUT_NAMES[scene.layout] || 'Conteúdo'}${same ? ` ${same + 1}` : ''}`;
      layouts.set(key, { kind: scene.layout, name, bg: scene.bg, fields, title: titleOf(scene), sub: subtitleOf(scene), scene });
    }
    ctx.layoutOf.set(scene, layouts.get(key));
  }
  const list = [...layouts.values()];
  list.push({ kind: 'content', name: 'Título e conteúdo', bg: ctx.theme.colors.bg, fields: [], free: true });
  list.forEach((l, i) => { l.number = i + 1; });
  return list;
}

function layoutXml(ctx, layout) {
  const D = defaultPlaceholders(ctx);
  const fromScene = (el, fallback) => (el ? { x: el.x, y: el.y, w: el.w, h: el.h, size: el.size, color: el.color, bold: el.bold, valign: el.valign, align: el.paras[0].align } : fallback);
  const find = (role) => layout.scene?.elements.find((e) => e.role === role);
  const title = fromScene(layout.title, D.title);
  const list = [{ ph: 'title', name: 'Título', el: title, prompt: 'Título: uma frase com a conclusão' }];
  if (layout.kind === 'cover') {
    if (layout.sub) list.push({ ph: 'subtitle', name: 'Subtítulo', el: fromScene(layout.sub), prompt: 'Subtítulo' });
  } else if (layout.free) list.push({ ph: 'body', attrs: 'idx="1"', name: 'Conteúdo', el: D.body, prompt: 'Texto, tabela ou gráfico' });
  if (find('source')) list.push({ ph: 'source', name: 'Fonte', el: fromScene(find('source')), prompt: 'Fonte: arquivo e local' });
  if (layout.free || find('footer')) list.push({ ph: 'footer', name: 'Rodapé', el: fromScene(find('footer'), D.footer) });
  if (layout.free || find('pagenum')) list.push({ ph: 'pagenum', name: 'Número do slide', el: fromScene(find('pagenum'), D.pagenum), field: true });
  const fields = layout.fields.map((f, i) => shapeXml(ctx, f, i + 2)).join('');
  const shapes = list.map((p, i) => placeholderXml(ctx, p, i + 2 + layout.fields.length)).join('');
  const type = layout.kind === 'cover' && layout.sub ? 'title' : layout.free ? 'obj' : layout.kind === 'section' ? 'secHead' : 'titleOnly';
  return `${HEAD}<p:sldLayout ${NS} type="${type}" preserve="1"${layout.kind === 'cover' ? ' showMasterSp="0"' : ''}><p:cSld name="${esc(layout.name)}">${layout.bg !== ctx.theme.colors.bg ? background(ctx, layout.bg) : ''}<p:spTree>${TREE_HEAD}${fields}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
}

// ---------------------------------------------------------------- slide e notas

const alpha = (ctx, hex, share) => { const fill = solid(ctx, hex); return fill.replace(/<a:(schemeClr|srgbClr) val="([^"]+)"\/>/, `<a:$1 val="$2"><a:alpha val="${Math.round(share * 100000)}"/></a:$1>`); };

/** Imagem ou vídeo da pessoa cobrindo o slide, com os véus que deixam o texto legível. */
function mediaXml(ctx, scene, nextId, link) {
  const { media } = scene;
  const id = nextId();
  const { crop } = media;
  const cut = (v) => Math.round(v * 100000);
  const video = link.video ? `<a:videoFile r:link="${link.video}"/><p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="${link.media}"/></p:ext></p:extLst>` : '';
  const page = { x: 0, y: 0, w: SLIDE.w, h: SLIDE.h };
  const shade = (color, share) => {
    const { clear } = media;
    if (!clear || share !== media.field) return alpha(ctx, color, share);
    const stop = (pos, a) => `<a:gs pos="${Math.round(pos * 100000)}">${alpha(ctx, color, a).replace(/<\/?a:solidFill>/g, '')}</a:gs>`;
    return `<a:gradFill rotWithShape="1"><a:gsLst>${stop(0, clear.top)}${stop(clear.until, share)}${stop(1, share)}</a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill>`;
  };
  const veil = (el, color, share) => {
    const n = nextId();
    return `<p:sp><p:nvSpPr><p:cNvPr id="${n}" name="Véu ${n}">${DECORATIVE}</p:cNvPr><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${box(el)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${shade(color, share)}<a:ln><a:noFill/></a:ln></p:spPr><p:txBody>${bodyPr('middle')}<a:lstStyle/><a:p><a:endParaRPr lang="${ctx.lang}" dirty="0"/></a:p></p:txBody></p:sp>`;
  };
  const xml = `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${media.kind === 'video' ? 'Vídeo' : 'Imagem'} de fundo ${id}" descr="${esc(`Fundo: ${media.name}`)}">${link.video ? '<a:hlinkClick r:id="" action="ppaction://media"/>' : ''}</p:cNvPr><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr>${video}</p:nvPr></p:nvPicPr>`
    + `<p:blipFill><a:blip r:embed="${link.image}"/><a:srcRect l="${cut(crop.x)}" t="${cut(crop.y)}" r="${cut(crop.x)}" b="${cut(crop.y)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${box(page)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
    + (media.veil ? veil(page, scene.bg, media.veil) : '') + scene.elements.filter(isBleed).map((el) => veil(el, el.fill, media.field)).join('');
  return { xml, id: link.video ? id : null };
}

// Movimentos do arquivo: a passagem entre slides e, por clique, o jeito de cada ideia entrar.
export const MOTIONS = {
  none: { name: 'Nenhuma' },
  fade: { name: 'Esmaecer', pass: '<p:fade/>' },
  push: { name: 'Empurrar', pass: '<p:push dir="u"/>' },
  wipe: { name: 'Varrer', pass: '<p:wipe dir="r"/>' },
  clicks: { name: 'Por clique: esmaecer', pass: '<p:fade/>', entry: 'fade' },
  desenho: { name: 'Por clique: desenhar a figura', pass: '<p:fade/>', entry: 'desenho' },
  subir: { name: 'Por clique: subir', pass: '<p:fade/>', entry: 'subir' },
  zoom: { name: 'Por clique: crescer', pass: '<p:fade/>', entry: 'zoom' },
  revelar: { name: 'Por clique: revelar', pass: '<p:fade/>', entry: 'revelar' },
};
const transitionXml = (pass) => TRANSITION.replaceAll('<p:fade/>', pass);
const TRANSITION = '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14"><p:transition spd="med" p14:dur="700"><p:fade/></p:transition></mc:Choice><mc:Fallback><p:transition spd="med"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>';
const MAX_CLICKS = 4;
const MAX_STEPS = 8; // nas raias, um clique por passo

/**
 * Entradas por clique, na mesma ordem do filme. O título e a fonte já estão na tela; do quinto grupo em diante, tudo entra com o quarto (nas raias, do nono em diante).
 * Impresso ou em PDF, o slide sai completo.
 */
function timingXml(scene, ids, video, entry) {
  let n = 2;
  const id = () => { n += 1; return n; };
  const target = (spid) => `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>`;
  const start = (delay) => `<p:stCondLst><p:cond delay="${delay}"/></p:stCondLst>`;
  const builds = [];
  // Animações de propriedade: posição ou tamanho de partida até o valor do slide.
  const move = (spid, name, from, dur) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${id()}" dur="${dur}" decel="100000" fill="hold"/>${target(spid)}<p:attrNameLst><p:attrName>${name}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="#${name}"/></p:val></p:tav></p:tavLst></p:anim>`;
  const effect = (el, node, wait) => {
    const spid = ids.get(el);
    const data = el.kind === 'chart' || el.kind === 'table';
    const drawn = el.kind === 'shape' && el.shape === 'path' && el.line;
    const how = data ? 'fade' : entry === 'desenho' ? (drawn ? 'revelar' : el.kind === 'shape' && ['ellipse', 'path'].includes(el.shape) ? 'zoom' : 'fade') : entry;
    // No modo Desenhar, o disco abre, o traço corre e só então o texto aparece.
    const delay = wait + (entry === 'desenho' && el.group !== undefined ? (drawn ? 250 : el.kind === 'text' ? 700 : 0) : 0);
    const [preset, subtype, filter, dur] = !data && el.shape !== 'line' && how === 'subir' ? [42, 0, 'fade', 600] : !data && el.shape !== 'line' && how === 'zoom' ? [53, 16, 'fade', 500] : !data && how === 'revelar' ? [22, 8, 'wipe(left)', 600] : el.kind === 'chart' ? [22, 8, 'wipe(left)', 900] : el.kind === 'table' ? [22, 1, 'wipe(up)', 700] : el.kind === 'shape' && el.shape === 'line' ? [22, 8, 'wipe(left)', 500] : [10, 0, 'fade', 500];
    const grouped = el.kind === 'text' || el.kind === 'chart' || (el.kind === 'shape' && el.shape !== 'line');
    if (el.kind === 'text') builds.push(`<p:bldP spid="${spid}" grpId="0"/>`);
    else if (el.kind === 'chart') builds.push(`<p:bldGraphic spid="${spid}" grpId="0"><p:bldAsOne/></p:bldGraphic>`);
    else if (grouped) builds.push(`<p:bldP spid="${spid}" grpId="0" animBg="1"/>`);
    return `<p:par><p:cTn id="${id()}" presetID="${preset}" presetClass="entr" presetSubtype="${subtype}" fill="hold"${grouped ? ' grpId="0"' : ''} nodeType="${node}">${start(delay)}<p:childTnLst>`
      + `<p:set><p:cBhvr><p:cTn id="${id()}" dur="1" fill="hold">${start(0)}</p:cTn>${target(spid)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`
      + `<p:animEffect transition="in" filter="${filter}"><p:cBhvr><p:cTn id="${id()}" dur="${dur}"/>${target(spid)}</p:cBhvr></p:animEffect>`
      + `${preset === 42 ? move(spid, 'ppt_y', '#ppt_y+.08', dur) : preset === 53 ? move(spid, 'ppt_w', '0', dur) + move(spid, 'ppt_h', '0', dur) : ''}</p:childTnLst></p:cTn></p:par>`;
  };
  const group = (delay, inner) => `<p:par><p:cTn id="${id()}" fill="hold">${start(delay)}<p:childTnLst><p:par><p:cTn id="${id()}" fill="hold">${start(0)}<p:childTnLst>${inner()}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
  const parts = [];
  if (video) {
    parts.push(group('indefinite" evt="REPLACE', () => `<p:par><p:cTn id="${id()}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="afterEffect">${start(0)}<p:childTnLst><p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="${id()}" dur="1" fill="hold"/>${target(video)}</p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>`)
      .replace('<p:cond delay="indefinite" evt="REPLACE"/>', '<p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>'));
  }
  if (entry) {
    const beats = beatsOf(scene).filter((b) => !['title', 'source'].includes(b.kind)).map((b) => b.els.filter((el) => ids.has(el))).filter((els) => els.length);
    const most = scene.form === 'raias' ? MAX_STEPS : MAX_CLICKS;
    const groups = beats.slice(0, most).map((els) => [els]);
    for (const els of beats.slice(most)) groups.at(-1).push(els);
    for (const steps of groups) parts.push(group('indefinite', () => steps.flatMap((els, k) => els.map((el, i) => effect(el, k || i ? 'withEffect' : 'clickEffect', k * 400))).join('')));
  }
  if (!parts.length) return '';
  const main = `<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${parts.join('')}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>`;
  const player = video ? `<p:video><p:cMediaNode mute="1"><p:cTn id="${id()}" repeatCount="indefinite" fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn>${target(video)}</p:cMediaNode></p:video>` : '';
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>${main}${player}</p:childTnLst></p:cTn></p:par></p:tnLst>${builds.length ? `<p:bldLst>${builds.join('')}</p:bldLst>` : ''}</p:timing>`;
}

function slideXml(ctx, scene, addChart, addMedia) {
  let id = 1;
  let chart = 0;
  const seen = new Set();
  const ids = new Map();
  const sub = subtitleOf(scene);
  const behind = scene.media && addMedia ? mediaXml(ctx, scene, () => { id += 1; return id; }, addMedia(scene.media)) : { xml: '', id: null };
  const shapes = scene.elements.filter((el) => !isBleed(el)).map((el) => {
    id += 1;
    ids.set(el, id);
    if (el.kind === 'shape') return shapeXml(ctx, el, id);
    if (el.kind === 'table') return tableXml(ctx, el, id);
    if (el.kind === 'chart') { chart += 1; return chartFrameXml(el, id, addChart(el, chart)); }
    let ph = el === sub ? 'subtitle' : ['title', 'footer', 'pagenum', 'source'].includes(el.role) ? el.role : null;
    if (ph && seen.has(ph)) ph = null;
    // A nota sob a tabela tem o papel de fonte, mas não é a linha de fonte do layout.
    if (ph === 'source' && el.y < 6.7) ph = null;
    if (ph) seen.add(ph);
    return textXml(ctx, el, id, ph);
  }).join('');
  const still = ['cover', 'section', 'recall'].includes(scene.type);
  return `${HEAD}<p:sld ${NS}><p:cSld><p:spTree>${TREE_HEAD}${behind.xml}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>`
    + `${ctx.motion.pass ? transitionXml(ctx.motion.pass) : ''}${timingXml(scene, ids, behind.id, still ? null : ctx.motion.entry)}</p:sld>`;
}

function notesXml(ctx, text) {
  const paras = String(text).split('\n').map((line) => (line.trim()
    ? `<a:p><a:r><a:rPr lang="${ctx.lang}" dirty="0"/><a:t>${esc(line)}</a:t></a:r></a:p>` : `<a:p><a:endParaRPr lang="${ctx.lang}" dirty="0"/></a:p>`)).join('');
  return `${HEAD}<p:notes ${NS}><p:cSld><p:spTree>${TREE_HEAD}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Imagem do slide"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>`
    + `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Anotações"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
}

function notesMasterXml(ctx) {
  const sp = (id, name, ph, x, y, w, h, body) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"${body ? '' : ' noRot="1" noChangeAspect="1"'}/></p:cNvSpPr><p:nvPr><p:ph ${ph}/></p:nvPr></p:nvSpPr><p:spPr>${box({ x, y, w, h })}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${body ? '' : '<a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln>'}</p:spPr>${body || ''}</p:sp>`;
  return `${HEAD}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${TREE_HEAD}${sp(2, 'Imagem do slide', 'type="sldImg" idx="2"', 0.75, 1.25, 6, 3.375)}`
    + `${sp(3, 'Anotações', 'type="body" sz="quarter" idx="3"', 0.75, 4.81, 6, 3.94, `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="${ctx.lang}"/><a:t>Anotações</a:t></a:r></a:p></p:txBody>`)}</p:spTree></p:cSld>`
    + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
    + '<p:notesStyle><a:lvl1pPr marL="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:defRPr sz="1200" kern="1200"><a:solidFill><a:srgbClr val="1A1A1A"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>';
}

// ---------------------------------------------------------------- pacote

const relsXml = (list) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type.startsWith('http') ? type : `${REL}/${type}`}" Target="${target}"/>`).join('')}</Relationships>`;

// Usa JSZip global, carregado por index.html. Devolve um Blob pronto para baixar.
export async function buildPptx(scenes, deck, opts = {}) {
  if (!globalThis.JSZip) throw new Error('A biblioteca de compactação não foi carregada. Recarregue a página e tente de novo.');
  if (!scenes?.length) throw new Error('Não há slides para gravar.');
  const theme = getTheme(opts.theme);
  const M = getMode(opts.mode || deck.mode);
  const scheme = colorScheme(theme);
  const lang = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/i.test(deck.lang || '') ? deck.lang : 'pt-BR';
  const ctx = { theme, M, scheme, clr: scheme.clr, lang, layoutOf: new Map(), motion: MOTIONS[opts.motion] || MOTIONS.none };
  const zip = newZip();
  const types = [];
  const extensions = new Map();
  const add = (path, xml, type) => { zip.file(path, xml); if (type) types.push([`/${path}`, type]); };
  const PML = `${CT}presentationml.`;

  const layouts = collectLayouts(ctx, scenes);
  add('ppt/theme/theme1.xml', themeXml(ctx, `Apresentador ${theme.name}`), `${CT}theme+xml`);
  add('ppt/slideMasters/slideMaster1.xml', masterXml(ctx, layouts.length), `${PML}slideMaster+xml`);
  add('ppt/slideMasters/_rels/slideMaster1.xml.rels', relsXml([...layouts.map((l) => [`rId${l.number}`, 'slideLayout', `../slideLayouts/slideLayout${l.number}.xml`]), [`rId${layouts.length + 1}`, 'theme', '../theme/theme1.xml']]));
  for (const layout of layouts) {
    add(`ppt/slideLayouts/slideLayout${layout.number}.xml`, layoutXml(ctx, layout), `${PML}slideLayout+xml`);
    add(`ppt/slideLayouts/_rels/slideLayout${layout.number}.xml.rels`, relsXml([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]));
  }
  // O mestre de notas é sempre claro, mesmo no tema de palco: notas são impressas.
  const light = { ...ctx, scheme: { slots: { ...scheme.slots, dk1: '1A1A1A', lt1: 'FFFFFF', dk2: '444444', lt2: 'EEEEEE' } } };
  add('ppt/theme/theme2.xml', themeXml(light, 'Anotações'), `${CT}theme+xml`);
  add('ppt/notesMasters/notesMaster1.xml', notesMasterXml(ctx), `${PML}notesMaster+xml`);
  add('ppt/notesMasters/_rels/notesMaster1.xml.rels', relsXml([['rId1', 'theme', '../theme/theme2.xml']]));

  let charts = 0;
  for (const [index, scene] of scenes.entries()) {
    const n = index + 1;
    const rels = [['rId1', 'slideLayout', `../slideLayouts/slideLayout${ctx.layoutOf.get(scene).number}.xml`]];
    const pending = [];
    const xml = slideXml(ctx, scene, (el) => {
      charts += 1;
      const rid = `rId${rels.length + 1}`;
      rels.push([rid, 'chart', `../charts/chart${charts}.xml`]);
      pending.push({ el, number: charts });
      return rid;
    }, (media) => {
      const file = opts.media?.get(media.id);
      const link = (type, name) => { const rid = `rId${rels.length + 1}`; rels.push([rid, type, `../media/${name}`]); return rid; };
      zip.file(`ppt/media/${media.id}.jpg`, file.poster);
      extensions.set('jpg', 'image/jpeg');
      const image = link('image', `${media.id}.jpg`);
      if (!file.native) return { image };
      zip.file(`ppt/media/${media.id}.mp4`, file.blob);
      extensions.set('mp4', 'video/mp4');
      return { image, video: link('video', `${media.id}.mp4`), media: link('http://schemas.microsoft.com/office/2007/relationships/media', `${media.id}.mp4`) };
    });
    for (const { el, number } of pending) {
      const { xml: chart, sheet, dateCode } = chartXml(ctx, el);
      add(`ppt/charts/chart${number}.xml`, chart, `${CT}drawingml.chart+xml`);
      add(`ppt/charts/_rels/chart${number}.xml.rels`, relsXml([['rId1', 'package', `../embeddings/Microsoft_Excel_Sheet${number}.xlsx`]]));
      zip.file(`ppt/embeddings/Microsoft_Excel_Sheet${number}.xlsx`, await workbook(sheet, dateCode));
    }
    if (scene.notes) {
      rels.push([`rId${rels.length + 1}`, 'notesSlide', `../notesSlides/notesSlide${n}.xml`]);
      add(`ppt/notesSlides/notesSlide${n}.xml`, notesXml(ctx, scene.notes), `${PML}notesSlide+xml`);
      add(`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`, relsXml([['rId1', 'notesMaster', '../notesMasters/notesMaster1.xml'], ['rId2', 'slide', `../slides/slide${n}.xml`]]));
    }
    add(`ppt/slides/slide${n}.xml`, xml, `${PML}slide+xml`);
    add(`ppt/slides/_rels/slide${n}.xml.rels`, relsXml(rels));
  }

  const count = scenes.length;
  const levels = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<a:lvl${n}pPr marL="${(n - 1) * 457200}" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:defRPr sz="1800" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${n}pPr>`).join('');
  add('ppt/presentation.xml', `${HEAD}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>${scenes.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="${lang}"/></a:defPPr>${levels}</p:defaultTextStyle></p:presentation>`, `${PML}presentation.main+xml`);
  add('ppt/_rels/presentation.xml.rels', relsXml([
    ['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'notesMaster', 'notesMasters/notesMaster1.xml'],
    ...scenes.map((_, i) => [`rId${i + 3}`, 'slide', `slides/slide${i + 1}.xml`]),
    [`rId${count + 3}`, 'presProps', 'presProps.xml'], [`rId${count + 4}`, 'viewProps', 'viewProps.xml'], [`rId${count + 5}`, 'theme', 'theme/theme1.xml'], [`rId${count + 6}`, 'tableStyles', 'tableStyles.xml'],
  ]));
  add('ppt/presProps.xml', `${HEAD}<p:presentationPr ${NS}/>`, `${PML}presProps+xml`);
  add('ppt/viewProps.xml', `${HEAD}<p:viewPr ${NS}/>`, `${PML}viewProps+xml`);
  add('ppt/tableStyles.xml', `${HEAD}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`, `${PML}tableStyles+xml`);

  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const author = deck.author || opts.author || 'Apresentador';
  add('docProps/core.xml', `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(deck.title || 'Apresentação')}</dc:title><dc:subject>${esc(deck.subtitle || '')}</dc:subject><dc:creator>${esc(author)}</dc:creator><cp:keywords>modo: ${M.name} (${M.id}); tema: ${esc(theme.name)}</cp:keywords><cp:lastModifiedBy>${esc(author)}</cp:lastModifiedBy><cp:revision>1</cp:revision><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified><dc:language>${lang}</dc:language></cp:coreProperties>`, 'application/vnd.openxmlformats-package.core-properties+xml');
  add('docProps/app.xml', `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Office PowerPoint</Application><Slides>${count}</Slides></Properties>`, `${CT}extended-properties+xml`);
  zip.file('_rels/.rels', relsXml([['rId1', 'officeDocument', 'ppt/presentation.xml'], ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'], ['rId3', 'extended-properties', 'docProps/app.xml']]));
  zip.file('[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="xlsx" ContentType="${CT}spreadsheetml.sheet"/>${[...extensions].map(([ext, type]) => `<Default Extension="${ext}" ContentType="${type}"/>`).join('')}${types.map(([part, type]) => `<Override PartName="${part}" ContentType="${type}"/>`).join('')}</Types>`);

  const bytes = await zip.bytes();
  return new Blob([bytes], { type: MIME });
}

// ---------------------------------------------------------------- conferência

// Leitor mínimo de XML: confere aninhamento e devolve as marcas. Funciona também no Node, sem DOMParser.
function scanXml(xml) {
  const tags = [];
  const stack = [];
  const pattern = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|[<]/g;
  let match;
  let cursor = 0;
  const badText = (text) => /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(text);
  while ((match = pattern.exec(xml))) {
    if (badText(xml.slice(cursor, match.index))) return { error: 'caractere & sem escape' };
    cursor = pattern.lastIndex;
    if (match[0] === '<') return { error: `marca malformada perto de "${xml.slice(match.index, match.index + 40)}"` };
    if (!match[2]) continue;
    const [, close, name, attrText, self] = match;
    if (close) {
      if (stack.pop()?.name !== name) return { error: `fechamento inesperado de ${name}` };
      continue;
    }
    const attrs = {};
    for (const [, key, a, b] of (attrText || '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      if (key in attrs) return { error: `atributo ${key} repetido em ${name}` };
      attrs[key] = a ?? b;
    }
    if (badText(attrText || '')) return { error: `caractere & sem escape em ${name}` };
    const tag = { name, attrs, parent: stack.at(-1) || null, start: pattern.lastIndex };
    tags.push(tag);
    if (!self) stack.push(tag);
  }
  if (stack.length) return { error: `${stack.at(-1).name} não foi fechado` };
  return { tags };
}

const within = (tag, name) => { for (let t = tag.parent; t; t = t.parent) if (t.name === name) return t; return null; };
const unesc = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function resolvePath(from, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = from.split('/').slice(0, -1);
  for (const piece of target.split('/')) { if (piece === '..') parts.pop(); else if (piece !== '.') parts.push(piece); }
  return parts.join('/');
}

// Devolve a lista de problemas em português; lista vazia quer dizer arquivo íntegro.
export async function auditPptx(blob) {
  const problems = [];
  let zip;
  try {
    zip = await globalThis.JSZip.loadAsync(blob.arrayBuffer ? await blob.arrayBuffer() : blob);
  } catch { return ['O arquivo não é um pacote .pptx válido.']; }
  const files = Object.keys(zip.files).filter((f) => !zip.files[f].dir);
  const has = new Set(files);
  const parsed = new Map();
  const source = new Map();
  for (const path of files.filter((f) => /\.(xml|rels)$/.test(f))) {
    const xml = await zip.file(path).async('string');
    const result = scanXml(xml);
    if (result.error) problems.push(`${path}: XML inválido (${result.error}).`);
    parsed.set(path, result.tags || []);
    source.set(path, xml);
  }

  const types = parsed.get('[Content_Types].xml');
  if (!types) return [...problems, 'Falta a lista de tipos do pacote.'];
  const overrides = new Set();
  const defaults = new Set();
  for (const { name, attrs } of types) {
    if (name === 'Override') {
      if (overrides.has(attrs.PartName)) problems.push(`Tipo declarado duas vezes: ${attrs.PartName}.`);
      overrides.add(attrs.PartName);
      if (!has.has(attrs.PartName.slice(1))) problems.push(`O pacote cita uma peça que não existe: ${attrs.PartName}.`);
    } else if (name === 'Default') defaults.add(attrs.Extension);
  }
  for (const f of files) {
    if (f === '[Content_Types].xml') continue;
    if (!overrides.has(`/${f}`) && (!defaults.has(f.split('.').pop()) || (f.endsWith('.xml')))) problems.push(`Peça sem tipo declarado: ${f}.`);
  }
  for (const [path, tags] of parsed) {
    if (!path.endsWith('.rels')) continue;
    const owner = path.replace('_rels/', '').replace(/\.rels$/, '');
    const ids = new Set();
    for (const { name, attrs } of tags) {
      if (name !== 'Relationship') continue;
      ids.add(attrs.Id);
      if (attrs.TargetMode !== 'External' && !has.has(resolvePath(owner, attrs.Target))) problems.push(`${owner || 'pacote'}: referência a peça ausente (${attrs.Target}).`);
    }
    for (const { attrs } of parsed.get(owner) || []) for (const [key, value] of Object.entries(attrs)) if (/^r:(id|embed|link)$/.test(key) && value && !ids.has(value)) problems.push(`${owner}: usa a relação ${value}, que não existe.`);
  }

  const slideFiles = files.filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
  if (!slideFiles.length) problems.push('O arquivo não tem slides.');
  const titles = new Map();
  for (const path of [...slideFiles, ...files.filter((f) => /^ppt\/(slideLayouts|slideMasters)\/[^/]+\.xml$/.test(f))]) {
    const tags = parsed.get(path);
    const ids = new Set();
    for (const t of tags) {
      if (t.name !== 'p:cNvPr') continue;
      if (ids.has(t.attrs.id)) problems.push(`${path}: identificador ${t.attrs.id} repetido.`);
      ids.add(t.attrs.id);
    }
    if (!tags.some((t) => t.name === 'p:ph' && /^(title|ctrTitle)$/.test(t.attrs.type || ''))) problems.push(`${path}: sem marcador de título.`);
  }
  slideFiles.forEach((path, index) => {
    const where = `Slide ${index + 1}`;
    const tags = parsed.get(path);
    const xml = source.get(path);
    const textOf = (shape) => tags.filter((t) => t.name === 'a:t' && within(t, 'p:sp') === shape).map((t) => unesc(xml.slice(t.start, xml.indexOf('</a:t>', t.start)))).join('').trim();
    for (const ph of tags.filter((t) => t.name === 'p:ph')) {
      const text = textOf(within(ph, 'p:sp'));
      if (!text) problems.push(`${where}: marcador ${ph.attrs.type || 'de conteúdo'} vazio.`);
      if (ph.attrs.type === 'title' && text) {
        if (titles.has(text)) problems.push(`${where}: título igual ao do slide ${titles.get(text)}.`);
        else titles.set(text, index + 1);
      }
    }
    const shapeIds = new Set(tags.filter((t) => t.name === 'p:cNvPr').map((t) => t.attrs.id));
    if (tags.some((t) => /^p:(spTgt|bldP|bldGraphic)$/.test(t.name) && !shapeIds.has(t.attrs.spid))) problems.push(`${where}: animação de um objeto que não existe.`);
    const nodes = tags.filter((t) => t.name === 'p:cTn').map((t) => t.attrs.id);
    if (new Set(nodes).size !== nodes.length) problems.push(`${where}: passo de animação com identificador repetido.`);
    for (const t of tags) {
      if ((t.name === 'a:r' || t.name === 'a:fld') && !tags.some((q) => q.name === 'a:rPr' && q.parent === t && q.attrs.lang)) problems.push(`${where}: trecho de texto sem idioma.`);
      if (t.name === 'p:graphicFrame' && !tags.some((q) => q.name === 'p:cNvPr' && within(q, 'p:graphicFrame') === t && q.attrs.descr?.trim())) problems.push(`${where}: gráfico ou tabela sem texto alternativo.`);
      if (t.name === 'p:pic' && !tags.some((q) => q.name === 'p:cNvPr' && within(q, 'p:pic') === t && q.attrs.descr?.trim())) problems.push(`${where}: imagem sem texto alternativo.`);
      if (t.name === 'a:tblPr' && t.attrs.firstRow !== '1') problems.push(`${where}: tabela sem linha de cabeçalho marcada.`);
    }
  });
  for (const [path, tags] of parsed) {
    if (/^ppt\/charts\/chart\d+\.xml$/.test(path)) {
      if (!tags.some((t) => t.name === 'c:externalData')) problems.push(`${path}: gráfico sem planilha embutida.`);
      if (tags.some((t) => t.name === 'c:barChart')) {
        const min = tags.find((t) => t.name === 'c:min');
        if (min && Number(min.attrs.val) > 0) problems.push(`${path}: eixo das barras não começa em zero.`);
      }
    }
  }
  const themeTags = parsed.get('ppt/theme/theme1.xml') || [];
  if (themeTags.some((t) => t.name === 'a:srgbClr' && t.parent?.name === 'a:accent1' && t.attrs.val === '4472C4')) problems.push('O tema ainda usa as cores padrão do Office.');
  for (const t of themeTags) if (t.name === 'a:latin' && t.attrs.typeface && !FONTS[t.attrs.typeface]) problems.push(`Fonte fora da lista segura: ${t.attrs.typeface}.`);

  const core = source.get('docProps/core.xml') || '';
  for (const [tag, label] of [['dc:title', 'título'], ['dc:creator', 'autor'], ['cp:keywords', 'modo de entrega']]) {
    if (!new RegExp(`<${tag}>[^<]+</${tag}>`).test(core)) problems.push(`As propriedades do arquivo não trazem o ${label}.`);
  }
  return problems;
}
