// O que o filme e o arquivo fazem para ensinar: a frase que diz como ler um gráfico e a pausa para lembrar.
// Nada aqui escreve conteúdo novo: a frase usa os nomes das colunas, e a pausa esconde um rótulo do próprio slide.
import { span, textOf } from './beats.js';

const plain = (text) => String(text || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const say = (table, lang) => table[String(lang || 'pt').slice(0, 2)] || table.pt;

// ---------------------------------------------------------------- como ler o gráfico

const READING = {
  pt: {
    bar: (c, v, u) => `Cada barra é um item de "${c}". O comprimento mostra "${v}"${u}.`, column: (c, v, u) => `Cada barra é um item de "${c}". A altura mostra "${v}"${u}.`,
    line: (c, v, u) => `Cada ponto é um período de "${c}", da esquerda para a direita. A altura mostra "${v}"${u}.`,
    pie: (c, v) => `O círculo inteiro é o total de "${v}". Cada fatia é um item de "${c}".`, stacked: (c) => `Cada barra é um item de "${c}". As cores mostram as partes.`, unit: (u) => `, em ${u}`,
  },
  en: {
    bar: (c, v, u) => `Each bar is one item of "${c}". Its length shows "${v}"${u}.`, column: (c, v, u) => `Each bar is one item of "${c}". Its height shows "${v}"${u}.`,
    line: (c, v, u) => `Each point is one period of "${c}", from left to right. Its height shows "${v}"${u}.`,
    pie: (c, v) => `The whole circle is the total of "${v}". Each slice is one item of "${c}".`, stacked: (c) => `Each bar is one item of "${c}". The colours show the parts.`, unit: (u) => `, in ${u}`,
  },
  es: {
    bar: (c, v, u) => `Cada barra es un elemento de "${c}". La longitud muestra "${v}"${u}.`, column: (c, v, u) => `Cada barra es un elemento de "${c}". La altura muestra "${v}"${u}.`,
    line: (c, v, u) => `Cada punto es un período de "${c}", de izquierda a derecha. La altura muestra "${v}"${u}.`,
    pie: (c, v) => `El círculo entero es el total de "${v}". Cada porción es un elemento de "${c}".`, stacked: (c) => `Cada barra es un elemento de "${c}". Los colores muestran las partes.`, unit: (u) => `, en ${u}`,
  },
};
const named = (name) => { const text = String(name || '').trim(); return text && text.length <= 30 && /[aeiouy]/.test(plain(text)) && !/^(coluna|column|columna) ?\w{0,2}$/.test(plain(text)) ? text : null; };

/** Frase que ensina a ler o gráfico, ou null quando a coluna não tem nome que se leia em voz alta. */
export function readingLine(slide, el, lang) {
  const kind = el.chartKind;
  const category = named(slide?.chart?.category);
  const serie = el.data.series.length > 1 && kind !== 'stacked' ? null : named(el.data.series[0]?.name);
  if (!category || (kind !== 'stacked' && !serie)) return null;
  const words = say(READING, lang);
  const unit = String(el.unit || '').trim();
  return words[kind]?.(category, serie, unit && !plain(serie).includes(plain(unit)) ? words.unit(unit) : '') || null;
}

// ---------------------------------------------------------------- pausa para lembrar

const ASK = { pt: 'O que falta aqui?', en: 'What is missing here?', es: '¿Qué falta aquí?' };
const ANSWER = { pt: 'Resposta', en: 'Answer', es: 'Respuesta' };
const OF = { pt: 'de', en: 'of', es: 'de' };
const NOTE = { pt: (a) => `Espere alguns segundos antes de avançar. Resposta: ${a}.`, en: (a) => `Wait a few seconds before moving on. Answer: ${a}.`, es: (a) => `Espere unos segundos antes de avanzar. Respuesta: ${a}.` };
const SOURCES = ['trilha', 'degraus', 'ciclo', 'funil', 'piramide', 'base', 'tempo', 'iceberg', 'espinha', 'mapa', 'arvore', 'cartoes', 'raias', 'camadas', 'espectro', 'ponte', 'engrenagens'];
const FRAME = ['cover', 'agenda', 'section', 'closing', 'appendix', 'credits'];
const itemsOf = (slide) => (slide.type === 'process' ? slide.steps : slide.type === 'blocks' ? slide.blocks : null) || [];

/** Rótulo de cada grupo da figura: { group, label }. Null se algum grupo não tem rótulo do slide. */
function labelsOf(scene, slide) {
  const groups = [...new Set(scene.elements.map((e) => e.group).filter((g) => g !== undefined))].sort((a, b) => a - b);
  const items = itemsOf(slide).filter((i) => i.label);
  const out = groups.map((group) => {
    const texts = scene.elements.filter((e) => e.group === group && e.kind === 'text').map((e) => plain(textOf(e)));
    const item = items.find((i) => texts.some((t) => t === plain(i.label))) || items.find((i) => texts.some((t) => t.startsWith(plain(i.label))));
    return { group, label: item?.label, whole: plain(`${item?.label} ${item?.text || ''}`) };
  });
  return out.length >= 3 && out.length <= 6 && out.every((o) => o.label) ? out : null;
}

/** Onde cabem pausas: [{ afterSlideId, sourceSlideId, group, label, whole }], em que whole é o texto inteiro da peça escondida. No máximo três, e nenhuma em apresentação curta. */
export function recallPlan(scenes, deck) {
  const content = deck.slides.filter((s) => !FRAME.includes(s.type));
  if (content.length < 6) return [];
  let blocks = [[]];
  const sections = deck.slides.some((s) => s.type === 'section');
  for (const slide of deck.slides) {
    if (slide.type === 'section') blocks.push([]);
    else if (!FRAME.includes(slide.type)) { if (!sections && blocks.at(-1).length === 4) blocks.push([]); blocks.at(-1).push(slide); }
  }
  blocks = blocks.filter((b) => b.length > 1);
  const plan = blocks.flatMap((block, order) => {
    const options = block.slice(0, -1).flatMap((slide) => {
      const own = scenes.filter((s) => s.slideId === slide.id);
      const labels = own.length === 1 && SOURCES.includes(own[0].form) ? labelsOf(own[0], slide) : null;
      if (!labels) return [];
      const [scene] = own;
      const hidden = labels.findLast(({ group, label }) => {
        const rest = plain([slide.title, slide.kicker, ...scene.elements.filter((e) => e.group !== group && e.kind === 'text').map(textOf)].join(' '));
        return !rest.includes(plain(label));
      });
      return hidden ? [{ afterSlideId: block.at(-1).id, sourceSlideId: slide.id, ...hidden, size: labels.length }] : [];
    });
    const best = options.reduce((a, b) => (!a || b.size > a.size ? b : a), null);
    return best ? [{ ...best, order, weight: block.length }] : [];
  });
  return [...plan].sort((a, b) => b.weight - a.weight || a.order - b.order).slice(0, 3).sort((a, b) => a.order - b.order)
    .map(({ afterSlideId, sourceSlideId, group, label, whole }) => ({ afterSlideId, sourceSlideId, group, label, whole }));
}

/** A mesma figura com uma peça a menos. show: 'both' (filme), 'question' ou 'answer' (dois slides do .pptx). */
export function recallScene(scene, { group, label, whole }, { lang = 'pt', title = '', theme, show = 'both', part = null }) {
  // No arquivo, cada slide tem título próprio: o leitor de tela e a lista de tópicos dependem disso.
  const place = part && part[1] > 1 ? `${part[0]} ${say(OF, lang)} ${part[1]}` : '';
  const heading = show === 'answer' ? `${say(ANSWER, lang)}${place && ` ${place}`}: ${label}` : `${say(ASK, lang)}${place && ` (${place})`}`;
  const say1 = (el, text, align) => ({ ...el, paras: [{ ...el.paras[0], runs: [{ text }], ...(align ? { align } : {}) }], lines: 1, overflow: false });
  // Só o texto da peça se esconde: o número, o desenho e uma legenda que entre junto ficam.
  const secret = (e) => { const text = plain(textOf(e)); return e.group === group && e.kind === 'text' && !/^\d+$/.test(text) && (whole.includes(text) || text.includes(whole)); };
  const answers = scene.elements.filter(secret);
  const head = scene.elements.find((e) => e.role === 'title');
  const C = theme.colors;
  const size = Math.max(16, Math.min(20, head.size * 0.6));
  const lh = (size * 1.3) / 72;
  const origin = { ...say1(head, title.length > 80 ? `${title.slice(0, 78).trimEnd()}…` : title), role: 'kicker', size, bold: false, font: theme.fonts.body, color: C.muted, y: Math.max(0.12, head.y - lh - 0.02), h: lh };
  const kicker = scene.elements.filter((e) => e.kind === 'text' && e.group === undefined && e !== head && span(e, 'y')[1] <= head.y + 0.12);
  const out = scene.elements.filter((e) => e !== head && !kicker.includes(e) && !['source', 'pagenum', 'footer'].includes(e.role) && !answers.includes(e))
    .map(({ group: _, ...e }) => ({ ...e, group: 0, ...(e.alt && show !== 'answer' ? { alt: e.alt.replaceAll(label, '?') } : {}) })); // o texto alternativo também não entrega a resposta
  const box = answers.map((e) => ({ x: e.x, right: e.x + e.w, y: span(e, 'y')[0], bottom: span(e, 'y')[1] }));
  const [x, y] = [Math.min(...box.map((b) => b.x)), Math.min(...box.map((b) => b.y))];
  const [w, h] = [Math.max(...box.map((b) => b.right)) - x, Math.max(...box.map((b) => b.bottom)) - y];
  const mark = Math.round(Math.max(18, Math.min(40, h * 72 * 0.55)));
  const bg = answers[0].bg || scene.bg;
  const mask = [
    { kind: 'shape', shape: 'rect', x, y, w, h, line: C.muted, lineW: 1.5, dash: 'dash', decorative: true, group: 0, mask: true },
    { ...say1(answers[0], '?', 'center'), role: 'body', x, y, w, h, size: mark, bold: true, valign: 'middle', color: answers[0].color, bg, group: 0, mask: true },
  ];
  return {
    ...scene, slideId: null, recallOf: scene.slideId, type: 'recall', notes: show === 'question' ? say(NOTE, lang)(label) : '',
    elements: [say1(head, heading), ...(title ? [origin] : []), ...out, ...(show === 'answer' ? [] : mask), ...(show === 'question' ? [] : answers.map((e) => ({ ...e, group: 1 })))],
  };
}

/** Cenas do .pptx com as pausas: a pergunta e, no slide seguinte, a figura completa. */
export function withRecalls(scenes, deck, theme) {
  const plan = recallPlan(scenes, deck);
  return scenes.flatMap((scene, i) => {
    const here = scenes[i + 1]?.slideId === scene.slideId ? null : plan.find((p) => p.afterSlideId === scene.slideId);
    if (!here) return [scene];
    const source = scenes.find((s) => s.slideId === here.sourceSlideId);
    const { title } = deck.slides.find((s) => s.id === here.sourceSlideId);
    return [scene, ...['question', 'answer'].map((show) => recallScene(source, here, { lang: deck.lang, title, theme, show, part: [plan.indexOf(here) + 1, plan.length] }))];
  });
}
