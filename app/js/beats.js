// Ordem em que um slide se explica: título, depois cada ideia, depois a fonte. O filme e as animações do .pptx usam a mesma ordem.
// Módulo puro: não toca em document nem window.

const FIXED = ['title', 'footer', 'pagenum', 'source'];
const SIDE_BY_SIDE = ['kpi', 'comparison', 'process'];

export const textOf = (el) => (el.kind === 'text' ? el.paras.map((p) => p.runs.map((r) => r.text).join('')).join(' ')
  : el.kind === 'table' ? [el.header, ...el.rows].flat().join(' ')
    : el.kind === 'chart' ? el.data.categories.join(' ') : '');
export const wordsIn = (text) => String(text).split(/\s+/).filter(Boolean).length;

/** Altura ou largura que o texto ocupa de fato; a caixa costuma ser maior que ele. */
export const span = (el, axis) => {
  const [from, size] = axis === 'y' ? [el.y, el.h] : [el.x, el.w];
  if (axis === 'y' && el.kind === 'text') {
    const need = Math.min(size, ((el.lines || 1) * el.size * 1.2) / 72);
    const start = el.valign === 'bottom' ? from + size - need : el.valign === 'middle' ? from + (size - need) / 2 : from;
    return [start, start + need];
  }
  return [from, from + size];
};

/** Junta os elementos cujas faixas se sobrepõem num eixo. */
function bands(list, axis) {
  const sorted = [...list].sort((a, b) => span(a, axis)[0] - span(b, axis)[0]);
  const out = [];
  for (const el of sorted) {
    const [from, to] = span(el, axis);
    const last = out.at(-1);
    if (last && from < last.to - 0.06) { last.els.push(el); last.to = Math.max(last.to, to); } else out.push({ from, to, els: [el] });
  }
  return out;
}

/**
 * [{ kind:'title'|'item'|'chart'|'table'|'source', els:[El] }]. Fio e fundo entram com o conteúdo de que estão mais perto.
 */
export function beatsOf(scene) {
  if (scene.type === 'recall') {
    // Pausa para lembrar: a figura inteira com a pergunta; a peça que falta vem depois.
    const answer = scene.elements.filter((e) => e.group === 1);
    return [{ kind: 'title', els: scene.elements.filter((e) => e.group !== 1) }, ...(answer.length ? [{ kind: 'item', els: answer }] : [])];
  }
  const title = scene.elements.find((e) => e.role === 'title');
  const loose = scene.elements.filter((e) => !FIXED.includes(e.role));
  const top = title ? span(title, 'y')[0] : 0;
  // O chapéu fica acima do título e entra com ele.
  const kicker = loose.filter((e) => e.kind === 'text' && title && scene.type !== 'cover' && span(e, 'y')[1] <= top + 0.12);
  // O painel que sangra a página (próximo passo, no fecho) é uma ideia à parte e entra por último.
  const panel = scene.type === 'cover' ? null : loose.find((e) => e.kind === 'shape' && e.shape === 'rect' && e.y <= 0 && e.x > 1);
  const aside = panel ? loose.filter((e) => e.kind !== 'shape' && e.x >= panel.x) : [];
  const body = loose.filter((e) => e.kind !== 'shape' && !kicker.includes(e) && !aside.includes(e));
  const wide = body.filter((e) => e.w > 7.2);
  let groups = [];
  const visuals = body.filter((e) => e.kind !== 'text');
  const tagged = body.filter((e) => e.group !== undefined);
  if (tagged.length) {
    // Figura com ordem própria: cada ideia entra com o seu desenho; faixas de fecho vêm depois.
    const order = [...new Set(tagged.map((e) => e.group))].sort((a, b) => a - b);
    groups = [...order.map((g) => ({ group: g, els: tagged.filter((e) => e.group === g) })), ...bands(body.filter((e) => e.group === undefined), 'y')];
  } else if (visuals.length === 1) {
    // Unidade e legenda ficam logo acima do gráfico e entram com ele; número e leitura ao lado vêm depois.
    const [v] = visuals;
    const across = (e) => e.x < v.x + v.w - 0.1 && e.x + e.w > v.x + 0.1;
    const own = body.filter((e) => e !== v && across(e) && e.y < v.y + 0.1 && v.y - span(e, 'y')[1] < 0.9);
    const aloneOnRow = body.filter((e) => e !== v && !own.includes(e) && across(e));
    const beside = body.filter((e) => e !== v && !own.includes(e) && !across(e));
    const rows = bands(aloneOnRow, 'y');
    groups = [...rows.filter((r) => r.from < v.y), { els: [...own, v] }, ...(beside.length ? [{ els: beside }] : []), ...rows.filter((r) => r.from >= v.y)];
  }
  if (!groups.length && SIDE_BY_SIDE.includes(scene.type)) {
    const cols = bands(body.filter((e) => !wide.includes(e)), 'x');
    if (cols.length > 1) groups = [...cols, ...bands(wide, 'y')];
  }
  if (!groups.length) groups = bands(body, 'y').flatMap((g) => {
    // Gráfico ou tabela ao lado de um texto: primeiro o dado, depois a leitura dele.
    const visual = g.els.filter((e) => e.kind !== 'text');
    if (!visual.length) return [g];
    const rest = g.els.filter((e) => e.kind === 'text');
    const before = rest.filter((e) => visual.some((v) => e.x < v.x + v.w - 0.1 && e.x + e.w > v.x + 0.1));
    const after = rest.filter((e) => !before.includes(e));
    return [{ els: [...before, ...visual] }, ...(after.length ? [{ els: after }] : [])];
  });
  const beats = groups.map((g) => ({ kind: g.els.some((e) => e.kind === 'chart') ? 'chart' : g.els.some((e) => e.kind === 'table') ? 'table' : 'item', els: g.els, group: g.group }));
  if (aside.length) beats.push({ kind: 'item', els: aside });
  const far = (shape, el) => {
    const [cx, cy] = [Math.max(el.x, Math.min(shape.x + shape.w / 2, el.x + el.w)), Math.max(span(el, 'y')[0], Math.min(shape.y + shape.h / 2, span(el, 'y')[1]))];
    return Math.hypot(cx - shape.x - shape.w / 2, cy - shape.y - shape.h / 2);
  };
  const head = { kind: 'title', els: [...(title ? [title] : []), ...kicker] };
  for (const shape of loose.filter((e) => e.kind === 'shape')) {
    // Fundo que cobre vários blocos entra com o primeiro deles; fio, com o mais próximo.
    const inside = beats.find((b) => b.els.some((e) => e.kind !== 'shape' && e.x >= shape.x - 0.05 && e.x < shape.x + shape.w && e.y >= shape.y - 0.05 && e.y < shape.y + shape.h));
    const nearest = [...beats].sort((a, b) => Math.min(...a.els.filter((e) => e.kind !== 'shape').map((e) => far(shape, e))) - Math.min(...b.els.filter((e) => e.kind !== 'shape').map((e) => far(shape, e))))[0];
    if (shape.group !== undefined) {
      const own = beats.find((b) => b.group === shape.group);
      if (own) { own.shapes ||= []; own.shapes.push(shape); } else head.els.push(shape);
      continue;
    }
    if (shape.dots) { (beats.find((b) => b.els.some((e) => e.role === 'number')) || head).els.push(shape); continue; } // entram com o número; os acesos, por cima
    if (shape === panel && aside.length) { beats.at(-1).els.unshift(shape); continue; }
    const at = shape.y <= 0 || shape.x <= 0 ? head : (shape.shape !== 'line' && inside) || nearest || head;
    at.els.unshift(shape);
  }
  for (const beat of beats) if (beat.shapes) { beat.els = [...beat.shapes, ...beat.els]; delete beat.shapes; }
  // Dentro de uma ideia, as formas seguem a ordem do slide: o disco atrás, o desenho por cima.
  const order = new Map(scene.elements.map((e, i) => [e, i]));
  for (const beat of [head, ...beats]) {
    const under = beat.els.filter((e) => e.kind === 'shape' && !e.dots);
    beat.els = [...under.sort((a, b) => order.get(a) - order.get(b)), ...beat.els.filter((e) => !under.includes(e))];
  }
  const source = scene.elements.filter((e) => e.role === 'source');
  return [...(head.els.length ? [head] : []), ...beats, ...(source.length ? [{ kind: 'source', els: source }] : [])];
}
