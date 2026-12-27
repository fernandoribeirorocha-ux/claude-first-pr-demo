// O filme da apresentação: um plano-sequência. Os slides ficam numa parede escura, a câmera viaja de um ao outro e a luz para
// no que está sendo dito. Tudo é função do tempo: o mesmo quadro sai no player e no arquivo de vídeo.
import { iconFor, ICON_NAMES, saidByHeader } from './figures.js';
import { veilOf, coversPage } from './media.js';
import { SLIDE, FONTS, FILM_THEMES, getTheme, isBleed, contrast, mix } from './config.js';
import { readingLine, recallPlan, recallScene } from './lesson.js';
import { layoutDeck, approxMeasure } from './layout.js';
import { scenePieces } from './preview.js';
import { beatsOf, textOf, wordsIn } from './beats.js';

export const FILM = { bpm: 84, fps: 30 };
const W = SLIDE.w * 100;
const H = SLIDE.h * 100;
const GAP_X = W * 1.22;
const GAP_Y = H * 1.3;
const TICK = 60 / FILM.bpm / 2; // meio tempo da música: toda entrada cai nele
const onTick = (t) => Math.ceil(t / TICK - 1e-6) * TICK;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mixN = (a, b, t) => a + (b - a) * t;
const prog = (t, at, dur) => clamp((t - at) / dur);
const out3 = (t) => 1 - (1 - t) ** 3;
const out5 = (t) => 1 - (1 - t) ** 5;
const inOut = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - ((-2 * t + 2) ** 4) / 2);
const rgba = (hex, a) => { const n = parseInt(hex, 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
/** Sorteio com semente: o mesmo filme tem sempre a mesma poeira. */
function dice(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export const STYLES = {
  cinema: { name: 'Cinema', note: 'Sala escura, luz que segue o assunto e câmera que viaja.' },
  quadro: { name: 'Quadro', note: 'Papel claro, letra de mão e figuras desenhadas na hora. Para ensinar.' },
  lousa: { name: 'Lousa', note: 'Giz sobre quadro escuro, com as mesmas figuras desenhadas na hora. Para sala escura.' },
  sobrio: { name: 'Sóbrio', note: 'As cores do seu tema, com entradas discretas e sem efeitos de luz.' },
};
/** Quanto a luz baixa nas ideias já lidas. O Sóbrio não mexe na luz. */
const DIM = { cinema: 0.36, quadro: 0.45, lousa: 0.4 };
const THINK = 5; // segundos para lembrar antes da resposta
/** O modo aula vem ligado nos estilos feitos para ensinar. */
export const teaches = (style) => style === 'quadro' || style === 'lousa';

export const CUTS = {
  completo: { name: 'Completo', note: 'Todos os slides, com tempo de leitura.' },
  trailer: { name: 'Trailer', note: 'A capa, os títulos e os dados principais.' },
};

// ---------------------------------------------------------------- fontes e medida

let fonts;
/** As fontes do filme vêm com o app, para o vídeo sair igual em qualquer máquina. */
export function loadFilmFonts() {
  fonts ||= Promise.all([
    ['Filme Título', 'barlow-condensed-latin-600-normal', '700'], ['Filme Título', 'barlow-condensed-latin-600-normal', '400'],
    ['Filme Mão', 'kalam-latin-400-normal', '400'], ['Filme Mão', 'kalam-latin-700-normal', '700'],
    ['Filme Texto', 'barlow-latin-400-normal', '400'], ['Filme Texto', 'barlow-latin-600-normal', '700'],
  ].map(async ([family, file, weight]) => {
    const face = new FontFace(family, `url(${new URL(`../vendor/fonts/${file}.woff2`, import.meta.url).href})`, { weight });
    document.fonts.add(await face.load());
  })).catch((error) => console.warn('Fontes do filme não carregaram; valem as do sistema.', error));
  return fonts;
}

function canvasMeasure() {
  if (typeof document === 'undefined') return approxMeasure();
  const ctx = document.createElement('canvas').getContext('2d');
  const known = new Map();
  return (text, { font, size, bold = false }) => {
    const key = `${font}|${bold}|${text}`;
    let width = known.get(key);
    if (width === undefined) {
      ctx.font = `${bold ? 700 : 400} 100px ${FONTS[font]?.css || 'sans-serif'}`;
      width = ctx.measureText(text).width / 100;
      known.set(key, width);
    }
    return (width * size) / 72;
  };
}

// ---------------------------------------------------------------- roteiro de tempos

const REVEAL = { title: 0.9, item: 0.7, chart: 1.9, table: 1.4, source: 0.6 };
const read = (words, brisk) => (brisk ? 0.22 : 0.3) * words + 0.5;

const boxOf = (els) => {
  const x = Math.min(...els.map((e) => e.x));
  const y = Math.min(...els.map((e) => e.y));
  return { x: x * 100, y: y * 100, w: (Math.max(...els.map((e) => e.x + e.w)) - x) * 100, h: (Math.max(...els.map((e) => e.y + e.h)) - y) * 100 };
};

/** Onde a tinta está de fato, para enquadrar o título e não a caixa dele. */
function inkOf(pieces) {
  let box = null;
  const add = (x, y, w, h) => { box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x + w), Math.max(box[3], y + h)] : [x, y, x + w, y + h]; };
  const walk = ({ tag, a, children }) => {
    if (tag === 'text') add(a.x, a.y - a['font-size'] * 0.75, a.textLength || a['font-size'] * 0.6, a['font-size']);
    else if (tag === 'rect') add(a.x, a.y, a.width, a.height);
    else if (tag === 'ellipse') add(a.cx - a.rx, a.cy - a.ry, a.rx * 2, a.ry * 2);
    else if (tag === 'line') add(Math.min(a.x1, a.x2), Math.min(a.y1, a.y2), Math.abs(a.x2 - a.x1), Math.abs(a.y2 - a.y1));
    else if (tag === 'path' && a.d) { const f = flowOf({ a }); add(...f.box); } else if (tag === 'path') { const [cx, cy, radius] = a['data-arc'].split(' ').map(Number); add(cx - radius, cy - radius, radius * 2, radius * 2); }
    children?.forEach(walk);
  };
  pieces.forEach(walk);
  return box && { x: box[0], y: box[1], w: box[2] - box[0], h: box[3] - box[1] };
}

/** Ponto do gráfico que prova o título. */
function chartFocus(el, piece) {
  const flat = [];
  const walk = (p) => { flat.push(p); p.children?.forEach(walk); };
  piece.children.forEach(walk);
  const hit = flat.find((p) => ['bar', 'dot'].includes(p.a['data-part']) && p.a['data-i'] === el.hl?.i && p.a['data-s'] === el.hl?.s)
    || flat.find((p) => p.a['data-part'] === 'value' && p.a['data-i'] === el.hl?.i);
  if (!hit) return null;
  const { a } = hit;
  return { x: a.x ?? a.cx, y: a.y ?? a.cy, w: a.width || 0, h: a.height || 0 };
}

/** Cor de texto com 4,5:1 sobre o fundo: a do tema, se servir; senão, preto ou branco. */
export const readable = (under, ink) => (contrast(ink, under) >= 4.5 ? ink : contrast('FFFFFF', under) > contrast('000000', under) ? 'FFFFFF' : '000000');

/** Menor opacidade em que todo texto da ideia ainda tem 3:1, com o painel dele também esmaecido sobre a página. */
export function faintest(els, page) {
  for (let a = 0.5; a < 1; a += 0.05) {
    const ok = els.every((e) => {
      if (e.kind !== 'text') return true;
      const under = mix(e.bg || page, page, a);
      return e.paras.every((p) => p.runs.every((r) => contrast(mix(r.color || e.color, under, a), under) >= 3));
    });
    if (ok) return a;
  }
  return 1;
}

/** Troca a entrada do gráfico por três: a moldura com a frase de leitura, os dados e o ponto que prova o título. Devolve a frase. */
function chartInSteps(beats, slide, taught, lang) {
  const at = beats.findIndex((b) => b.kind === 'chart');
  const el = at < 0 ? null : beats[at].pieces.find((p) => p.el.kind === 'chart')?.el;
  if (!el) return null;
  const first = !taught.has(el.chartKind);
  taught.add(el.chartKind);
  const steps = [...(first ? ['frame'] : []), 'data', ...(el.hl?.i != null || el.data.series.length > 1 ? ['point'] : [])];
  if (steps.length === 1) return null;
  const lead = beats[at];
  lead.phases = {};
  beats.splice(at, 1, ...steps.map((phase, k) => Object.assign(k ? { kind: 'chart', els: [], pieces: [], words: 0 } : lead, { phase, lead, last: k === steps.length - 1 })));
  return first ? readingLine(slide, el, lang) : null;
}

function creditsScene(deck, sources, theme) {
  const used = new Set(deck.slides.flatMap((s) => s.refs || []).map((ref) => ref.split('.')[0]));
  const names = sources.filter((s) => used.has(s.id)).map((s) => s.name);
  if (!names.length) return null;
  const C = theme.colors;
  const text = (role, value, y, h, size, color, font, bold) => ({
    kind: 'text', role, x: 0.6, y, w: 12.13, h, size, color, font, bold, bg: C.bg, valign: 'top', lines: 1, overflow: false,
    paras: (Array.isArray(value) ? value : [value]).map((t) => ({ runs: [{ text: t }], spaceAfter: 6 })),
  });
  const shown = names.slice(0, 8);
  if (names.length > 8) shown.push(`e mais ${names.length - 8}`);
  const lang = String(deck.lang || 'pt').slice(0, 2);
  const label = { en: 'Sources', es: 'Fuentes' }[lang] || 'Fontes';
  return {
    slideId: null, type: 'credits', bg: C.bg, notes: '',
    elements: [text('title', label, 2.1, 0.7, 30, C.accent, theme.fonts.title, true), text('body', shown, 2.85, 3.8, 26, C.text, theme.fonts.body, false)],
  };
}

/** Trailer: de um diagrama ficam a figura e os rótulos; as explicações ficam para o filme completo. */
function shortFigures(deck) {
  return { ...deck, slides: deck.slides.map((slide) => {
    const key = { blocks: 'blocks', process: 'steps' }[slide.type];
    const items = slide[key];
    if (!items || items.length < 3 || slide.visual?.form === 'lista' || !items.every((i) => i.label)) return slide;
    const icons = { ...slide.visual?.icons };
    const used = new Set(Object.values(icons));
    items.forEach((item, i) => {
      const id = icons[i] ? null : [iconFor(item.label), iconFor(item.text)].find((x) => x && !used.has(x));
      if (id) { icons[i] = id; used.add(id); }
    });
    return { ...slide, visual: { ...slide.visual, icons }, [key]: items.map((i) => ({ ...i, text: slide.type === 'blocks' && saidByHeader(i.label) ? i.text : '' })) };
  }) };
}

/**
 * Prepara o filme. opts: { style, cut, media: Map(slideId -> { kind, el }), still, lesson } ; still = sem viagem de câmera; lesson = modo aula.
 */
export async function prepareFilm(deck, sources, options, { style = 'cinema', cut = 'completo', media = new Map(), still = false, lesson = false } = {}) {
  const teach = lesson && cut === 'completo';
  if (typeof document !== 'undefined') await loadFilmFonts();
  const cinema = style === 'cinema';
  const board = style === 'quadro' || style === 'lousa';
  const lively = cinema || board; // câmera ativa, números que contam
  const theme = cinema ? FILM_THEMES[`filme-${options.theme}`] || FILM_THEMES['filme-petroleo'] : board ? FILM_THEMES[`${style}-${options.theme}`] || FILM_THEMES[`${style}-petroleo`] : getTheme(options.theme);
  const measure = canvasMeasure();
  const scenes = layoutDeck(cut === 'trailer' && options.figures === 'auto' ? shortFigures(deck) : deck, sources, { ...options, theme: theme.id, mode: 'filme' }, measure).filter((s) => !s.error);
  const credits = creditsScene(deck, sources, theme);
  if (credits) scenes.push(credits);

  const slideOf = new Map(deck.slides.map((s) => [s.id, s]));
  if (teach) {
    // A pausa que cairia junto do recuo final, ou do fim, não entra: duas paradas seguidas cansam.
    for (const spot of recallPlan(scenes, deck)) {
      const at = scenes.findLastIndex((s) => s.slideId === spot.afterSlideId);
      if (at < 0 || at >= scenes.length - 1 || ['closing', 'credits'].includes(scenes[at + 1].type)) continue;
      scenes.splice(at + 1, 0, recallScene(scenes.find((s) => s.slideId === spot.sourceSlideId), spot, { lang: deck.lang, title: slideOf.get(spot.sourceSlideId).title, theme }));
    }
  }
  const taught = new Set(); // tipos de gráfico já explicados
  let shots = scenes.map((scene) => {
    const pieces = scenePieces(scene, measure);
    const pieceOf = new Map(pieces.map((p) => [p.el, p]));
    let beats = beatsOf(scene).map((b) => ({ ...b, pieces: b.els.map((e) => pieceOf.get(e)), words: b.els.reduce((n, e) => n + wordsIn(textOf(e)), 0) }));
    const line = teach ? chartInSteps(beats, slideOf.get(scene.slideId), taught, deck.lang) : null;
    const total = beats.reduce((n, b) => n + (b.kind === 'source' ? 0 : b.words), 0);
    const visual = beats.some((b) => b.kind === 'chart') || scene.type === 'kpi';
    const keepsBody = visual || ['cover', 'closing', 'credits', 'section'].includes(scene.type) || total <= 26;
    if (cut === 'trailer') {
      // Trailer: o título e a prova dele. O resto fica para o filme completo.
      const proof = (scene.form === 'conta' && beats.findLast((b) => b.group !== undefined)) || beats.find((b) => b.kind === 'chart') || beats.find((b) => b.kind !== 'title' && b.kind !== 'source');
      const figure = ((scene.form && scene.form !== 'conta') || scene.type === 'comparison') && total <= 34; // meia comparação não compara
      const keep = figure && scene.type !== 'closing' ? beats : scene.type === 'closing' && total > 45 ? [beats[0], beats.findLast((b) => b.kind !== 'source')] : ['cover', 'closing', 'credits'].includes(scene.type) ? beats : keepsBody && proof ? [beats[0], proof] : beats.slice(0, 1);
      beats = keep.filter((b) => b.kind !== 'source');
    }
    return { scene, beats, visual, line, brief: cut === 'trailer' && Boolean(scene.form) && scene.type !== 'closing', titleOnly: beats.length === 1, slide: slideOf.get(scene.slideId), media: media.get(scene.slideId), veil: media.has(scene.slideId) ? veilOf(scene, media.get(scene.slideId).tones) : null };
  });
  if (cut === 'trailer') {
    // Continuação de tabela e divisória não cabem num trailer; o anexo também não.
    const seen = new Set();
    shots = shots.filter((s) => s.scene.type === 'credits' || (!['agenda', 'appendix', 'section'].includes(s.scene.type) && !seen.has(s.scene.slideId) && seen.add(s.scene.slideId)));
  }

  if (cut === 'trailer') {
    // Título que é só um assunto ("Riscos") não diz nada sozinho.
    const bare = (s) => s.titleOnly && s.scene.type !== 'cover' && s.scene.type !== 'closing' && s.beats[0].els.filter((e) => e.role === 'title').every((e) => wordsIn(textOf(e)) <= 4 && !/\d/.test(textOf(e)));
    const said = shots.filter((s) => !bare(s));
    if (said.length >= 4) shots = said;
  }

  const cols = Math.ceil(Math.sqrt(shots.length));
  shots.forEach((shot, i) => {
    const row = Math.floor(i / cols);
    const col = row % 2 ? cols - 1 - (i % cols) : i % cols; // vai e volta, sem salto
    Object.assign(shot, { index: i, ox: col * GAP_X, oy: row * GAP_Y });
  });
  // Tempos, todos na grade da música.
  const travel = still ? TICK : TICK * 4;
  const keys = []; // câmera: { t, dur, x, y, z, kind }
  const cues = [];
  const closing = shots.findIndex((s) => s.scene.type === 'closing');
  const recap = lively && !still && shots.length >= 6 ? (closing > 0 ? closing : shots.length - 1) : -1;
  // O recuo enquadra só o que já foi visto.
  const seen = recap > 0 ? shots.slice(0, recap) : shots;
  const edge = (axis, size) => { const v = seen.map((s) => s[axis]); return [Math.min(...v), Math.max(...v) + size]; };
  const [wx, wy] = [edge('ox', W), edge('oy', H)];
  const wall = { x: (wx[0] + wx[1]) / 2, y: (wy[0] + wy[1]) / 2, z: Math.min(W / (wx[1] - wx[0] + 260), H / (wy[1] - wy[0] + 180)) };
  let t = 0;
  let recapAt = null;
  for (const shot of shots) {
    const { scene, beats, index } = shot;
    const ink = inkOf(beats[0].pieces) || { x: 0, y: 0, w: W, h: H };
    // O plano aberto enquadra o que o slide tem, não a folha: pouco conteúdo chega mais perto e fica no centro.
    const all = inkOf(beats.flatMap((b) => b.pieces)) || ink;
    const bleeds = scene.elements.some((e) => e.kind === 'shape' && e.shape === 'rect' && e.y <= 0) || all.x <= 1 || all.y <= 1 || all.x + all.w >= W - 1;
    let fit = bleeds ? 1 : clamp(Math.min((0.9 * W) / all.w, (0.86 * H) / all.h), 1, shot.titleOnly && scene.type !== 'credits' ? 1.9 : 1.4);
    if (shot.line) fit = 1; // a faixa de leitura ocupa o rodapé da tela
    const centre = !bleeds && !shot.line;
    if (shot.titleOnly && centre) {
      // Só o título: ele vira o plano inteiro, no centro e grande. A parede mostra o mesmo.
      shot.card = { x: all.x + all.w / 2, y: all.y + all.h / 2, z: fit };
      fit = 1;
    }
    const full = shot.card ? { x: shot.ox + W / 2, y: shot.oy + H / 2, z: 1 } : { x: shot.ox + (centre ? all.x + all.w / 2 : W / 2), y: shot.oy + (centre ? all.y + all.h / 2 : H / 2), z: fit };
    shot.full = full;
    const open = ['cover', 'section', 'credits', 'recall'].includes(scene.type) || beats.length === 1;
    const z = open || still || !lively ? 1 : clamp(Math.min((0.8 * W) / ink.w, (0.42 * H) / ink.h), 1, 1.9);
    const close = !open && z > fit * 1.06 ? { x: shot.ox + ink.x + ink.w / 2, y: shot.oy + ink.y + ink.h / 2, z } : full;
    if (index === 0) {
      keys.push({ t: 0, dur: 0, ...full, z: lively && !still ? fit * 1.14 : fit });
      if (lively && !still) keys.push({ t: 0.2, dur: 4.2, ...full, kind: 'drift' });
      t = onTick(cinema ? 0.9 : 0.35);
    } else {
      if (index === recap) {
        // A virada: silêncio, a câmera recua e mostra o caminho todo antes da conclusão.
        recapAt = t + TICK;
        keys.push({ t: recapAt, dur: TICK * 6, ...wall, kind: 'recap' });
        cues.push({ t: recapAt, type: 'recap' });
        t = recapAt + TICK * 11;
      }
      keys.push({ t, dur: travel, ...close, kind: 'travel' });
      cues.push({ t, type: 'travel', dur: travel });
      t += travel;
    }
    shot.enter = index === 0 ? 0 : t - travel;
    shot.start = t;
    let at = t - (index === 0 ? 0 : travel * (still ? 0.3 : board ? 0 : 0.5));
    beats.forEach((beat, k) => {
      beat.at = onTick(at);
      beat.dur = REVEAL[beat.kind] + (beat.kind === 'item' ? Math.min(0.6, beat.pieces.length * 0.07) : 0);
      // Número que conta só pode dar lugar à próxima ideia, ou parar, depois de chegar ao valor.
      const counted = lively ? beat.pieces.findLastIndex((p) => p.el.role === 'number') : -1;
      if (counted >= 0) beat.dur = Math.max(beat.dur, counted * 0.07 + COUNT + 0.1);
      const sum = beat.pieces.find((p) => p.el.step);
      if (sum) beat.dur = Math.max(beat.dur, stepTime(shot, sum, { lively, still, board }).done + 0.7);
      const chart = beat.pieces.find((p) => p.el.kind === 'chart');
      const others = beat.els.filter((e) => e.kind !== 'shape');
      beat.focus = (chart && chartFocus(chart.el, chart)) || (k === 0 ? ink : boxOf(others.length ? others : beat.els));
      if (shot.card) beat.focus = { x: W * 0.2, y: H * 0.4, w: W * 0.6, h: H * 0.2 };
      if (beat.phase) {
        beat.dur = beat.phase === 'frame' ? Math.max(2.4, read(wordsIn(shot.line || ''))) : beat.phase === 'data' ? 1.8 : 1.3;
        beat.lead.phases[beat.phase] = beat.at;
        if (beat === beat.lead) beat.phases.frame = beat.at;
        // Destaque que é uma série inteira não tem ponto para mirar: vale a caixa do gráfico, a da primeira fase.
        const drawn = beat.lead.pieces.find((p) => p.el.kind === 'chart');
        if (beat !== beat.lead) beat.focus = chartFocus(drawn.el, drawn) || beat.lead.focus;
      }
      if (!beat.phase || beat.last) cues.push({ t: beat.at, type: beat.kind === 'title' ? (scene.type === 'cover' ? 'opening' : 'title') : beat.kind, strong: beat.kind === 'chart' });
      const quiet = beat.kind === 'source' ? 0.3 : beat.kind === 'chart' ? (cut === 'trailer' ? 2.8 : 3.4) : beat.kind === 'table' ? Math.min(9, 2.2 + beat.words * 0.12) : shot.brief && k ? Math.max(k === beats.length - 1 ? 1.4 : 0.9, read(beat.words, true) - 0.5) : Math.max(1.4, read(beat.words, cut === 'trailer'));
      at = beat.at + Math.max(quiet, counted >= 0 ? beat.dur + 0.1 : beat.dur * 0.8);
      if (beat.phase && !beat.last) at = beat.at + beat.dur;
      if (scene.type === 'recall' && k === 0) {
        shot.ask = onTick(beat.at + 1.8);
        at = shot.ask + THINK;
        cues.push({ t: shot.ask, type: 'recall', dur: onTick(at) - shot.ask });
      }
      // "É ou não é": a pessoa decide antes de o selo do caso parecido aparecer.
      if (scene.form === 'contraste' && beat.group === 2 && cut !== 'trailer') at += 1.5;
      if (k === 0 && close !== full && beats.length > 1) {
        keys.push({ t: at, dur: TICK * 3, ...full, kind: 'pull' });
        at += TICK * 1.5;
      }
    });
    const rest = { cover: 1.6, closing: 3, credits: 3 }[scene.type] ?? (shot.titleOnly ? 0.5 : 1);
    shot.end = onTick(at + rest);
    t = shot.end;
  }
  for (const shot of shots) {
    const ideas = shot.beats.filter((b) => b.kind === 'item');
    if (!DIM[style] || (!cinema && (ideas.length < 2 || ['cover', 'section', 'credits', 'recall'].includes(shot.scene.type)))) continue;
    for (const beat of ideas) beat.dim = cinema ? DIM.cinema : Math.min(DIM[style], 1 - faintest(beat.els, shot.scene.bg));
  }
  const duration = onTick(t + 1.2);
  cues.push({ t: shots.at(-1).end - 1, type: 'end' });

  // Forma que a pessoa escolheu e que não coube na letra do filme: a tela avisa.
  const missed = [...new Set(scenes.filter((s) => s.formMissed).map((s) => slideOf.get(s.slideId)?.title).filter(Boolean))];
  const film = { missed, shots, keys, cues, duration, recapAt, wall, cinema, board, lively, still, theme, style, cut, tick: TICK, title: deck.title || shots[0]?.slide?.title || '' };
  film.draw = painter(film);
  /** Pontos em que quem apresenta para e fala: o fim de cada entrada, menos a da fonte. */
  film.stops = shots.flatMap((s) => {
    const last = s.beats.findLastIndex((b) => b.kind !== 'source');
    return s.beats.slice(0, last + 1).map((b, k) => ({ shot: s.index, ...(s.ask && !k ? { skip: s.beats[1].at } : {}), t: s.ask && !k ? s.ask : k === last ? s.end - 0.02 : Math.min(s.beats[k + 1].at - 0.02, b.at + Math.max(b.dur, k === 0 ? 1.2 : 0) + 0.3) }));
  });
  return film;
}

export const shotAt = (film, t) => film.shots.findLast((s) => t >= s.enter) || film.shots[0];

// ---------------------------------------------------------------- câmera

function cameraAt(film, t) {
  let pose = film.keys[0];
  let speed = 0;
  for (const key of film.keys) {
    if (key.t > t) break;
    if (!key.dur) { pose = key; continue; }
    const p = prog(t, key.t, key.dur);
    const e = key.kind === 'drift' ? out3(p) : inOut(p);
    const from = pose;
    // Na viagem a câmera recua um pouco no meio: dá altura ao percurso.
    const lift = key.kind === 'travel' && !film.still ? 1 - 0.2 * Math.sin(Math.PI * e) : 1;
    pose = { x: mixN(from.x, key.x, e), y: mixN(from.y, key.y, e), z: Math.exp(mixN(Math.log(from.z), Math.log(key.z), e)) * lift };
    speed = p > 0 && p < 1 && key.kind !== 'drift' ? Math.hypot(key.x - from.x, key.y - from.y) / key.dur : 0;
  }
  return { ...pose, speed };
}

// ---------------------------------------------------------------- pintura

function surface(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
}

function textAt(ctx, a, text) {
  ctx.font = `${a['font-weight']} ${a['font-size']}px ${a['font-family'] || 'sans-serif'}`;
  ctx.fillStyle = a.fill;
  ctx.textBaseline = 'alphabetic';
  const natural = a.textLength ? ctx.measureText(text).width : 0;
  const k = natural ? a.textLength / natural : 1;
  if (Math.abs(k - 1) > 0.004) {
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.scale(k, 1);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  } else ctx.fillText(text, a.x, a.y);
}

function stroke(ctx, a) {
  if (!a.stroke) return false;
  ctx.strokeStyle = a.stroke;
  ctx.lineWidth = a['stroke-width'];
  ctx.lineCap = a['stroke-linecap'] || 'butt';
  ctx.setLineDash(a['stroke-dasharray'] ? a['stroke-dasharray'].split(' ').map(Number) : []);
  return true;
}

/** Traço livre: caminho pronto para o canvas, comprimento e pontos ao longo dele. */
function flowOf(p) {
  if (p.flow) return p.flow;
  const points = [];
  for (const [, op, text] of p.a.d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const v = text.trim() ? text.trim().split(/\s+/).map(Number) : [];
    const [x, y] = points.at(-1) || [0, 0];
    if (op === 'C') for (let i = 1; i <= 10; i += 1) { const [t, u] = [i / 10, 1 - i / 10]; points.push([0, 1].map((k) => u ** 3 * [x, y][k] + 3 * u * u * t * v[k] + 3 * u * t * t * v[2 + k] + t ** 3 * v[4 + k])); }
    else points.push(op === 'Z' ? points[0] : v);
  }
  let length = 0;
  const run = points.map((q, i) => { if (i) length += Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1]); return length; });
  const [xs, ys] = [0, 1].map((k) => points.map((q) => q[k]));
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  p.flow = { path: typeof Path2D === 'undefined' ? null : new Path2D(p.a.d), length: Math.max(0.1, length), points, run, box };
  return p.flow;
}

const tipOf = ({ points, run, length }, grow) => points[Math.max(0, run.findIndex((r) => r >= length * grow))];

/** Figura entrando: o preenchido cresce do centro; o traço é desenhado, um pedaço depois do outro. */
function drawFree(ctx, root, t, at, film) {
  const { el } = root;
  if (el.dots) {
    // Cem pontos: o fundo aparece e a parte acesa se enche na ordem da leitura.
    const { lit } = el;
    const e = film.settled ? 1 : lit ? inOut(prog(t, at + 0.4, 1.8)) : out3(prog(t, at, 0.5));
    if (e <= 0) return;
    ctx.save();
    if (!lit) ctx.globalAlpha *= e;
    else if (e < 1) {
      const [x, y, cell] = [el.x * 100, el.y * 100, el.w * 10];
      const now = Math.floor(e * el.dots);
      const row = Math.floor(now / 10);
      ctx.beginPath();
      ctx.rect(x, y, cell * 10, cell * row);
      ctx.rect(x, y + cell * row, cell * (now - row * 10), cell);
      ctx.clip();
    }
    for (const p of root.children) piece(ctx, p, 1);
    ctx.restore();
    return;
  }
  if (!el.line) {
    const e = out3(prog(t, at, 0.5));
    if (e <= 0) return;
    const k = 0.7 + 0.3 * (e < 1 ? 1 + 1.4 * (e - 1) ** 3 + 1.4 * (e - 1) ** 2 : 1);
    ctx.save();
    ctx.globalAlpha *= e;
    ctx.translate((el.x + el.w / 2) * 100, (el.y + el.h / 2) * 100);
    ctx.scale(k, k);
    ctx.translate(-(el.x + el.w / 2) * 100, -(el.y + el.h / 2) * 100);
    const pulse = el.act && film.lively && !film.settled && !film.still && act(ctx, el, t - at - 0.9);
    for (const p of root.children) piece(ctx, p, 1);
    if (pulse) ctx.restore();
    ctx.restore();
    return;
  }
  const total = root.children.reduce((n, p) => n + flowOf(p).length, 0);
  const dur = film.settled ? 0.01 : film.board ? 1.1 : 0.8;
  const done = prog(t, at, dur) >= 1;
  let left = inOut(prog(t, at, dur)) * total;
  const moved = el.icon && film.lively && !film.settled && !film.still && done && act(ctx, el, t - at - dur - 0.1);
  for (const p of root.children) {
    const { length } = flowOf(p);
    if (left <= 0) break;
    const grow = done ? 1 : Math.min(1, left / length);
    piece(ctx, p, grow);
    if (grow < 1 && film.board) film.tip = tipOf(flowOf(p), grow);
    left -= length;
  }
  if (moved) ctx.restore();
}

// O que a figura faz uma vez, logo depois de desenhada: só o movimento que a coisa tem. As outras ficam paradas.
const ACTS = {
  anda: ['truck', 'ship', 'car', 'footprints', 'shopping-cart'], decola: ['rocket', 'trending-up', 'sprout'], desce: ['trending-down', 'anchor', 'droplet'],
  gira: ['settings', 'refresh-cw', 'repeat', 'recycle', 'hourglass', 'globe', 'atom'], balanca: ['bell', 'scale', 'gavel', 'hammer', 'wrench', 'key', 'megaphone', 'phone', 'compass', 'clock'],
  pulsa: ['heart', 'heart-pulse', 'brain', 'lightbulb', 'star', 'target', 'triangle-alert', 'zap', 'flame', 'sparkles'],
};
const ACT_OF = new Map(Object.entries(ACTS).flatMap(([act, ids]) => ids.map((id) => [ICON_NAMES[id], act])));
const ACT = 1.1;
function act(ctx, el, t) {
  const kind = el.act || ACT_OF.get(el.icon);
  if (!kind || t <= 0 || t >= ACT) return false;
  const p = t / ACT;
  const [cx, cy, size] = [(el.x + el.w / 2) * 100, (el.y + el.h / 2) * 100, el.w * 100];
  const wave = Math.sin(p * Math.PI * 2) * (1 - p); // vai, volta e assenta
  ctx.save();
  ctx.translate(cx, cy);
  if (kind === 'anda') ctx.translate(wave * size * 0.26, 0);
  else if (kind === 'decola' || kind === 'desce') ctx.translate(0, Math.sin(p * Math.PI) * size * (kind === 'decola' ? -0.2 : 0.2));
  else if (kind === 'gira') ctx.rotate(inOut(p) * Math.PI * 2);
  else if (kind === 'balanca') ctx.rotate(Math.sin(p * Math.PI * 4) * (1 - p) * 0.32);
  else { const k = 1 + 0.2 * Math.max(0, Math.sin(p * Math.PI * 4)) * (1 - p * 0.5); ctx.scale(k, k); }
  ctx.translate(-cx, -cy);
  return true;
}

/** Uma peça sem animação. grow: quanto da barra, do traço ou da fatia já existe. */
function piece(ctx, p, grow = 1) {
  const { a } = p;
  if (p.tag === 'text') textAt(ctx, a, p.text);
  else if (p.tag === 'line') {
    if (stroke(ctx, a)) { ctx.beginPath(); ctx.moveTo(a.x1, a.y1); ctx.lineTo(mixN(a.x1, a.x2, grow), mixN(a.y1, a.y2, grow)); ctx.stroke(); }
  } else if (p.tag === 'rect') {
    let { x, y, width: w, height: h } = a;
    const dir = a['data-grow'];
    if (dir === 'x+') w *= grow;
    else if (dir === 'x-') { x += w * (1 - grow); w *= grow; } else if (dir === 'y+') { y += h * (1 - grow); h *= grow; } else if (dir === 'y-') h *= grow;
    else w *= grow;
    if (a.fill && a.fill !== 'none') { ctx.fillStyle = a.fill; ctx.fillRect(x, y, w, h); }
    if (grow > 0.02 && stroke(ctx, a)) ctx.strokeRect(x, y, w, h);
  } else if (p.tag === 'ellipse' || p.tag === 'circle') {
    ctx.beginPath();
    ctx.ellipse(a.cx, a.cy, (a.rx ?? a.r) * grow, (a.ry ?? a.r) * grow, 0, 0, 7);
    if (a.fill && a.fill !== 'none') { ctx.fillStyle = a.fill; ctx.fill(); }
    if (stroke(ctx, a)) ctx.stroke();
  } else if (p.tag === 'path' && a.d) {
    const flow = flowOf(p);
    if (a.fill && a.fill !== 'none') { ctx.fillStyle = a.fill; ctx.fill(flow.path); }
    if (stroke(ctx, a)) {
      ctx.lineJoin = 'round';
      if (grow < 1) ctx.setLineDash([Math.max(0.01, flow.length * grow), flow.length * 2]);
      ctx.stroke(flow.path);
      ctx.setLineDash([]);
      ctx.lineJoin = 'miter';
    }
  } else if (p.tag === 'path') {
    const [cx, cy, r, from, to] = a['data-arc'].split(' ').map(Number);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, from, mixN(from, to, grow));
    ctx.closePath();
    ctx.fillStyle = a.fill;
    ctx.fill();
    if (stroke(ctx, a)) ctx.stroke();
  }
}

/** O número subindo até o valor; as casas decimais e o resto do texto não mudam. */
function counting(text, e) {
  if (e >= 1) return text;
  const m = /\d{1,3}(?:[.\u00a0 ]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?/.exec(text);
  if (!m || (text.match(/\d[\d.,]*/g) || []).length > 1 || /[/:]/.test(text)) return text;
  const digits = m[0].replace(/\D/g, '');
  const now = String(Math.round(Number(digits) * e)).padStart(digits.length, '0');
  let k = 0;
  let out = m[0].replace(/\d/g, () => now[k++]);
  // Zeros à esquerda somem, menos o que antecede a vírgula.
  out = out.replace(/^(?:0[.\u00a0 ]?)+(?=\d)/, '');
  return text.slice(0, m.index) + out + text.slice(m.index + m[0].length);
}

/** Texto que sobe por trás de uma linha invisível, uma linha depois da outra. */
const COUNT = 1.3; // segundos que um número leva até o valor

function risingText(ctx, root, t, at, { gap = 0.09, dur = 0.7, mask = true, count = 0 } = {}) {
  const walk = (p) => {
    if (p.tag !== 'text') { p.children?.forEach(walk); return; }
    const e = out5(prog(t, at + p.a['data-line'] * gap, dur));
    if (e <= 0) return;
    const size = p.a['font-size'];
    ctx.save();
    if (mask && e < 1) {
      ctx.beginPath();
      ctx.rect(p.a.x - size, p.a.y - size * 1.05, (p.a.textLength || size) + size * 2, size * 1.36);
      ctx.clip();
      ctx.translate(0, (1 - e) * size * 1.2);
    } else {
      ctx.globalAlpha *= e;
      ctx.translate(0, (1 - e) * size * 0.45);
    }
    const now = count ? counting(p.text, out3(prog(t, at, count))) : p.text;
    textAt(ctx, now === p.text ? p.a : { ...p.a, textLength: 0 }, now);
    ctx.restore();
  };
  root.children.forEach(walk);
}

/** Título escrito à mão: cada linha aparece da esquerda para a direita, com o lápis na ponta. */
function writtenText(ctx, root, t, at, film) {
  const texts = [];
  const walk = (p) => { if (p.tag === 'text') texts.push(p); else p.children?.forEach(walk); };
  root.children.forEach(walk);
  const total = texts.reduce((n, p) => n + (p.a.textLength || 10), 0);
  const e = film.settled ? 1 : prog(t, at, 1);
  let left = e * total;
  for (const p of texts) {
    const { x, y, 'font-size': size } = p.a;
    const width = p.a.textLength || 10;
    if (left <= 0) break;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - size, y - size * 1.2, size + (e < 1 ? Math.min(left, width + size) : width + size), size * 1.9);
    ctx.clip();
    textAt(ctx, p.a, p.text);
    ctx.restore();
    if (e < 1 && left < width) film.tip = [x + left, y - size * (0.25 + 0.2 * Math.sin(left / 9))];
    left -= e < 1 ? width : 0; // pronto: todas as linhas inteiras, sem sobra de arredondamento
  }
}

// Uma linha da conta: esquerda, sinal, direita, igual e resultado, um texto para cada.
const SLIDE_IN = 0.6; // segundos que um resultado leva até a linha seguinte
const partsOf = (root) => root.children.flatMap((p) => (p.tag === 'text' ? [p] : p.children || []));

/** Os resultados de outras linhas que esta usa: [{ from, to }], os textos de onde saem e aonde chegam. */
function carried(shot, root) {
  const parts = partsOf(root);
  return root.el.step.from.flatMap((line, side) => {
    const source = line === null ? null : shot.beats.find((b) => b.group === line)?.pieces.find((p) => p.el.step);
    const [from, to] = [source && partsOf(source).at(-1), parts[side * 2]];
    return from && to ? [{ from, to }] : [];
  });
}

/** Quando a linha começa a ser escrita, contando da entrada, e quando termina: só então entra o que a explica. */
function stepTime(shot, root, { lively, still, board, settled }) {
  if (settled) return { moves: [], start: 0, done: 0 };
  const moves = lively && !still ? carried(shot, root) : [];
  const start = moves.length ? SLIDE_IN : 0;
  return { moves, start, done: start + (board ? 1 : 0.4) };
}

/** Linha da conta: a cópia de cada resultado anterior desliza até o novo lugar, e o resto da linha se escreve em volta. */
function stepText(ctx, shot, root, t, at, film) {
  const { moves, start } = stepTime(shot, root, film);
  for (const { from, to } of moves) {
    // Desce primeiro e só depois corre para o lado: assim não passa por cima da própria linha.
    const down = inOut(prog(t, at, SLIDE_IN * 0.6));
    const e = inOut(prog(t, at + SLIDE_IN * 0.3, SLIDE_IN * 0.7));
    const size = mixN(from.a['font-size'], to.a['font-size'], e);
    textAt(ctx, { ...to.a, x: mixN(from.a.x, to.a.x, e), y: mixN(from.a.y, to.a.y, down), 'font-size': size, textLength: mixN(from.a.textLength || 0, to.a.textLength || 0, e) }, to.text);
  }
  const rest = { ...root, children: partsOf(root).filter((p) => !moves.some((m) => m.to === p)) };
  if (film.board) writtenText(ctx, rest, t, at + start, film);
  else risingText(ctx, rest, t, at + start, { mask: false, gap: 0.05, dur: 0.6 });
}

/** O lápis que acompanha o traço. */
function drawChalk(ctx, [x, y]) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.72);
  ctx.shadowColor = 'rgba(0,0,0,.4)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#F4F1E6';
  ctx.beginPath();
  [[0, -3], [7, -10], [92, -10], [95, -7], [95, 7], [92, 10], [5, 10], [0, 5]].forEach(([a, b]) => ctx.lineTo(a, b));
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(0,0,0,.12)';
  ctx.fillRect(6, 3, 89, 7);
  ctx.restore();
}

function drawPencil(ctx, [x, y], accent) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.72);
  const part = (color, points) => { ctx.fillStyle = color; ctx.beginPath(); points.forEach(([a, b]) => ctx.lineTo(a, b)); ctx.fill(); };
  ctx.shadowColor = 'rgba(31,42,48,.25)';
  ctx.shadowBlur = 12;
  part('#E9D3AC', [[0, 0], [30, -11], [30, 11]]);
  ctx.shadowColor = 'transparent';
  part('#1F2A30', [[0, 0], [10, -3.7], [10, 3.7]]);
  part(`#${accent}`, [[30, -11], [150, -11], [150, 11], [30, 11]]);
  part('rgba(255,255,255,.28)', [[30, -4], [150, -4], [150, 2], [30, 2]]);
  part('#C9C3B4', [[150, -11], [160, -11], [160, 11], [150, 11]]);
  part('#D98B8B', [[160, -11], [174, -11], [174, 11], [160, 11]]);
  ctx.restore();
}

function drawChart(ctx, root, t, beat, film) {
  const { el } = root;
  const flat = [];
  const walk = (p) => { if (p.tag !== 'g') flat.push(p); p.children?.forEach(walk); };
  root.children.forEach(walk);
  const n = el.data.categories.length;
  const step = Math.min(0.11, 0.8 / n);
  const { phases } = beat;
  const from = phases ? phases.data + (phases.frame === phases.data ? 0.25 : 0) : beat.at + 0.25;
  // Em etapas, o que prova o título nasce neutro e ganha a cor no fim. Se a cor diz qual é a série, o resto é que baixa.
  const proof = phases?.point;
  const byColour = el.data.series.length > 1 || el.chartKind === 'pie' || el.stacked;
  const tint = proof ? prog(t, proof, 0.5) : 1;
  const isHl = (a) => a['data-i'] === el.hl?.i && a['data-s'] === el.hl?.s;
  const sweep = 1.15; // tempo do traço inteiro de uma linha
  for (const p of flat) {
    const { a } = p;
    const name = a['data-part'];
    const i = a['data-i'];
    let grow = 1;
    let alpha = 1;
    if (name === 'grid' || name === 'axis') alpha = out3(prog(t, beat.at, 0.5));
    else if (name === 'cat') alpha = out3(prog(t, beat.at + 0.1 + i * step * 0.6, 0.45));
    else if (name === 'bar') grow = out5(prog(t, from + i * step + a['data-s'] * 0.05, 0.85));
    else if (name === 'slice') { grow = inOut(prog(t, from + i * 0.16, 0.6)); alpha = grow > 0 ? 1 : 0; } else if (name === 'segment') grow = clamp(inOut(prog(t, from, sweep)) * (n - 1) - (i - 1));
    else if (name === 'dot') grow = out5(prog(inOut(prog(t, from, sweep)) * (n - 1) >= i - 0.02 ? 1 : 0, 0, 1)) * out3(prog(t, from + 0.1, 0.3));
    else if (name === 'value') {
      const base = el.chartKind === 'line' ? from + sweep * (0.25 + (0.7 * i) / n) : el.chartKind === 'pie' ? from + i * 0.16 + 0.35 : from + i * step + 0.5;
      alpha = out3(prog(t, phases ? (proof ? proof + (isHl(a) ? 0.5 : 0.8) : from + 1.4) : base + (isHl(a) ? 0.12 : 0), 0.4));
    }
    if (!alpha || !grow) continue;
    if (phases && film.still && ['bar', 'slice', 'segment', 'dot'].includes(name)) { alpha *= grow; grow = 1; }
    const mine = a['data-s'] === el.hl?.s && (el.hl?.i == null || el.chartKind === 'line' && !byColour || a['data-i'] === el.hl.i || el.hl.also?.includes(a['data-i']));
    let shown = p;
    if (proof && ['bar', 'segment', 'dot', 'slice'].includes(name)) {
      if (byColour && !mine) alpha *= 1 - 0.55 * tint;
      // Com várias séries, a coluna de destaque nasce na cor da série dela.
      const plain = !byColour ? film.theme.colors.neutrals[0] : el.data.series.length > 1 && el.hl?.i != null ? el.colors.series[a['data-s']] : null;
      if (mine && plain && tint < 1) {
        const dye = (key) => (a[key] && a[key] !== 'none' ? { [key]: `#${mix(a[key].slice(1), plain, tint)}` } : {});
        shown = { ...p, flow: undefined, a: { ...a, ...dye('fill'), ...dye('stroke') } };
      }
    }
    if (proof && el.stacked && name === 'value' && !mine) {
      // O número fica dentro da parte que baixou: a cor dele acompanha o fundo que resultou.
      const page = film.theme.colors.bg;
      const under = mix(el.marks[a['data-s']][a['data-i']].fill, page, 0.45);
      shown = { ...p, a: { ...a, fill: `#${readable(under, film.theme.colors.ink)}` } };
    }
    ctx.save();
    ctx.globalAlpha *= alpha;
    const lit = film.cinema && (((name === 'bar' || name === 'dot') && isHl(a)) || (name === 'segment' && a['data-s'] === el.hl?.s));
    if (lit) { ctx.shadowColor = a.fill && a.fill !== 'none' ? a.fill : a.stroke; ctx.shadowBlur = 26 * tint * (0.45 + 0.55 * Math.sin(Math.PI * clamp((t - (proof || from + 0.6)) / 1.6))) * ctx.getTransform().a; }
    piece(ctx, shown, grow);
    ctx.restore();
  }
  // A ponta acesa que puxa a linha.
  if (el.chartKind === 'line' && film.cinema && !(phases && film.still)) {
    const e = inOut(prog(t, from, sweep)) * (n - 1);
    const seg = flat.find((p) => p.a['data-part'] === 'segment' && p.a['data-s'] === el.hl?.s && p.a['data-i'] - 1 <= e && p.a['data-i'] > e);
    if (seg && e > 0) {
      const k = e - seg.a['data-i'] + 1;
      const [x, y] = [mixN(seg.a.x1, seg.a.x2, k), mixN(seg.a.y1, seg.a.y2, k)];
      const g = ctx.createRadialGradient(x, y, 0, x, y, 34);
      g.addColorStop(0, rgba('FFFFFF', 0.9));
      g.addColorStop(0.18, rgba(film.theme.colors.accent, 0.75));
      g.addColorStop(1, rgba(film.theme.colors.accent, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - 34, y - 34, 68, 68);
    }
  }
}

function drawTable(ctx, root, t, beat) {
  const rows = root.children[0].children;
  const step = Math.min(0.12, 0.9 / rows.length);
  rows.forEach((row, i) => {
    const e = out3(prog(t, beat.at + i * step, 0.5));
    if (!e) return;
    for (const p of row.children) {
      if (p.a['data-part'] === 'band') piece(ctx, p, inOut(prog(t, beat.at + rows.length * step + 0.2, 0.6)));
      else if (p.tag === 'line') piece(ctx, p, e);
      else {
        ctx.save();
        ctx.globalAlpha *= e;
        ctx.translate(0, (1 - e) * 10);
        const walk = (q) => { if (q.tag === 'text') textAt(ctx, q.a, q.text); q.children?.forEach(walk); };
        walk(p);
        ctx.restore();
      }
    }
  });
}

/** O tempo de pensar: um anel fino que se fecha em volta da interrogação, ou um número, para quem pediu menos movimento. */
function countdown(ctx, el, p, film) {
  if (p <= 0 || p >= 1) return;
  const [cx, cy] = [(el.x + el.w / 2) * 100, (el.y + el.h / 2) * 100];
  const r = Math.min(el.h * 50 - 4, el.size * 1.1);
  ctx.save();
  if (film.still) {
    ctx.font = `700 24px ${FONTS[film.theme.fonts.body]?.css || 'sans-serif'}`;
    ctx.fillStyle = `#${film.theme.colors.muted}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.ceil((1 - p) * THINK)), cx + r + 8, cy);
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.strokeStyle = `#${film.theme.colors.accent}`;
    ctx.stroke();
  }
  ctx.restore();
}

/** Faixa no rodapé da tela com a frase que ensina a ler o gráfico. */
function drawReading(ctx, shot, t, film) {
  const { phases } = shot.beats.find((b) => b.phases);
  const until = phases.point ?? shot.end - 1;
  const alpha = Math.min(prog(t, phases.frame, 0.3), 1 - prog(t, until - 0.3, 0.3));
  if (alpha <= 0) return;
  const { width: w, height: h } = ctx.canvas;
  const C = film.theme.colors;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = rgba(shot.scene.bg, 0.92);
  ctx.fillRect(0, h * 0.9, w, h * 0.1);
  ctx.fillStyle = `#${C.accent}`;
  ctx.fillRect(0, h * 0.9, w, Math.max(1, h * 0.003));
  const font = (size) => { ctx.font = `400 ${size}px ${FONTS[film.theme.fonts.body]?.css || 'sans-serif'}`; };
  let size = h * 0.038;
  font(size);
  const wide = ctx.measureText(shot.line).width;
  if (wide > w * 0.92) font(size *= (w * 0.92) / wide);
  ctx.fillStyle = `#${C.ink}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shot.line, w / 2, h * 0.952);
  ctx.restore();
}

function drawShot(ctx, shot, t, film) {
  if (shot.card) {
    ctx.translate(W / 2, H / 2);
    ctx.scale(shot.card.z, shot.card.z);
    ctx.translate(-shot.card.x, -shot.card.y);
  }
  const { beats } = shot;
  film.tip = null;
  const reading = beats.findLast((b) => b.kind !== 'source' && t >= b.at);
  const last = beats.findLast((b) => b.kind !== 'source');
  for (const beat of beats) {
    if (t < beat.at) continue;
    ctx.save();
    // Enquanto uma ideia é lida, as anteriores baixam a luz; no fim todas voltam.
    if (beat.dim && reading !== beat) {
      const down = out3(prog(t, reading.at, 0.5));
      const back = reading === last ? out3(prog(t, shot.end - 1.3, 0.6)) : 0;
      ctx.globalAlpha *= 1 - beat.dim * down * (1 - back);
    }
    const sum = beat.pieces.find((p) => p.el.step);
    const wait = sum ? stepTime(shot, sum, film).done : 0;
    beat.pieces.forEach((root, k) => {
      const { el } = root;
      const at = beat.at + (el.step ? 0 : wait) + (beat.kind === 'item' && !el.step ? k * 0.07 : 0);
      if (el.mask) {
        const gone = prog(t, beats[1].at, 0.3);
        if (gone >= 1) return;
        ctx.save();
        ctx.globalAlpha *= out3(prog(t, beat.at + 0.5, 0.4)) * (1 - gone);
        for (const p of root.children) { const walk = (q) => { if (q.tag !== 'g') piece(ctx, q, 1); q.children?.forEach(walk); }; walk(p); }
        ctx.restore();
        if (el.kind === 'text') countdown(ctx, el, prog(t, shot.ask, beats[1].at - shot.ask), film);
        return;
      }
      if (el.kind === 'chart') drawChart(ctx, root, t, beat, film);
      else if (el.kind === 'table') drawTable(ctx, root, t, beat);
      else if (el.kind === 'shape' && el.shape === 'path') drawFree(ctx, root, t, beat.at + 0.15 + Math.min(0.5, k * 0.07), film);
      else if (el.kind === 'shape' && el.shape === 'ellipse') drawFree(ctx, root, t, beat.at, film);
      else if (el.kind === 'shape') {
        const e = out5(prog(t, beat.at, 0.8));
        for (const p of root.children) {
          if (el.shape === 'line') piece(ctx, p, e);
          else { ctx.save(); ctx.globalAlpha *= (film.cinema ? e : out3(prog(t, beat.at, 0.4))) * (shot.media && isBleed(el) ? shot.veil.field : 1); piece(ctx, p, 1); ctx.restore(); }
        }
      } else if (el.step) stepText(ctx, shot, root, t, at, film);
      else if ((el.role === 'title' || (shot.scene.type === 'recall' && k !== undefined && beat === beats[1])) && film.board) writtenText(ctx, root, t, at, film);
      else if (el.role === 'title') risingText(ctx, root, t, at, { gap: 0.12, dur: shot.scene.type === 'cover' ? 1.1 : 0.8 });
      else if (el.role === 'number') risingText(ctx, root, t, at, { dur: 0.7, count: film.lively && !film.settled ? COUNT : 0 });
      else risingText(ctx, root, t, at, { mask: false, gap: 0.05, dur: 0.6 });
    });
    ctx.restore();
  }
  if (film.tip && t < shot.end - 0.05) (film.theme.dark ? drawChalk : drawPencil)(ctx, film.tip, film.theme.colors.accent);
}

/** Marcas do apagador, presas à parede: dizem lousa e mostram a câmera andando. */
function smudge(ctx, w, h, k, cam) {
  const z = k * cam.z;
  const gap = 760;
  const [x0, y0] = [cam.x - w / 2 / z, cam.y - h / 2 / z];
  for (let i = Math.floor(x0 / gap) - 1; i * gap < x0 + w / z + gap; i += 1) for (let j = Math.floor(y0 / gap) - 1; j * gap < y0 + h / z + gap; j += 1) {
    const r = dice(((i * 73856093) ^ (j * 19349663)) >>> 0);
    const [x, y] = [((i + r()) * gap - x0) * z, ((j + r()) * gap - y0) * z];
    const size = (320 + 300 * r()) * z;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.5 + r() * 0.5);
    ctx.scale(1, 0.34);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
    g.addColorStop(0, 'rgba(255,255,255,.05)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-size, -size, size * 2, size * 2);
    ctx.restore();
  }
}

function painter(film) {
  const { cinema, theme, shots } = film;
  const C = theme.colors;
  const random = dice(7);
  const dust = Array.from({ length: cinema ? 110 : 0 }, () => ({ x: random(), y: random(), d: 0.15 + 0.85 * random() ** 2, s: random(), p: random() * 6.28 }));
  let cache = null; // depende do tamanho da tela
  const stills = new Map();

  const setup = (w, h) => {
    if (cache?.w === w && cache.h === h) return cache;
    stills.clear();
    const vignette = surface(w / 4, h / 4);
    const v = vignette.getContext('2d');
    const g = v.createRadialGradient(w / 8, h / 8, h / 9, w / 8, h / 8, w / 6.4);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,.55)');
    v.fillStyle = g;
    v.fillRect(0, 0, w, h);
    const grain = [0, 1, 2].map(() => {
      const tile = surface(256, 256);
      const c = tile.getContext('2d');
      const img = c.createImageData(256, 256);
      for (let i = 0; i < img.data.length; i += 4) { img.data[i] = img.data[i + 1] = img.data[i + 2] = random() * 255; img.data[i + 3] = 255; }
      c.putImageData(img, 0, 0);
      return tile;
    });
    cache = { w, h, vignette, grain, blur: surface(w, h), layer: surface(w, h), glow: surface(w / 6, h / 6), soft: surface(w / 6, h / 6) };
    return cache;
  };

  /** O slide pronto, em imagem: a câmera em viagem não precisa redesenhar cada letra. */
  const stillOf = (shot, scale) => {
    const key = `${shot.index}|${scale}`;
    let image = stills.get(key);
    if (!image) {
      image = surface(cache.w * scale, cache.h * scale);
      const c = image.getContext('2d');
      c.scale(image.width / W, image.height / H);
      drawShot(c, shot, shot.end, film);
      stills.set(key, image);
      if (stills.size > shots.length + 4) stills.delete(stills.keys().next().value);
    }
    return image;
  };

  // Lugar para onde a luz aponta, no mundo.
  const lightAt = (t) => {
    let from = null;
    let to = null;
    for (const shot of shots) for (const beat of shot.beats) {
      if (beat.at > t) break;
      if (beat.kind === 'source') continue;
      from = to;
      to = { x: shot.ox + beat.focus.x + beat.focus.w / 2, y: shot.oy + beat.focus.y + beat.focus.h / 2, r: Math.max(beat.focus.w * 0.62, beat.focus.h, 260), at: beat.at };
    }
    if (!to) return { x: W * 0.3, y: H * 0.72, r: 420, on: prog(t, 0, 1.4) };
    const e = inOut(prog(t, to.at - 0.1, 0.9));
    const a = from || { ...to };
    return { x: mixN(a.x, to.x, e), y: mixN(a.y, to.y, e), r: mixN(a.r, to.r, e), on: 1 };
  };

  return function draw(ctx, t, ambient = t) {
    const { width: w, height: h } = ctx.canvas;
    const k = w / W;
    const { vignette, grain, blur, layer, glow, soft } = setup(w, h);
    const cam = cameraAt(film, t);
    const shot = shotAt(film, t);
    const recap = film.recapAt === null ? 0 : prog(t, film.recapAt, TICK * 4) * (1 - prog(t, film.recapAt + TICK * 11, TICK * 3));
    const place = (c, pose) => c.setTransform(k * pose.z, 0, 0, k * pose.z, w / 2 - pose.x * k * pose.z, h / 2 - pose.y * k * pose.z);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // Fundo
    if (cinema) {
      ctx.fillStyle = `#${C.bg}`;
      ctx.fillRect(0, 0, w, h);
      const lamp = lightAt(t);
      const lx = w / 2 + (lamp.x - cam.x) * k * cam.z;
      const ly = h / 2 + (lamp.y - cam.y) * k * cam.z;
      const breathe = 1 + 0.05 * Math.sin(ambient * 0.7);
      const r = Math.max(lamp.r * k * cam.z * 1.9, w * 0.3) * breathe;
      const power = lamp.on * (1 - 0.6 * recap);
      const pool = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
      pool.addColorStop(0, rgba(C.accent, 0.17 * power));
      pool.addColorStop(0.45, rgba(C.accent, 0.07 * power));
      pool.addColorStop(1, rgba(C.accent, 0));
      ctx.fillStyle = pool;
      ctx.fillRect(0, 0, w, h);
      if (shot.media && !recap) drawMedia(ctx, shot, t, w, h);
      // Feixe do projetor, pintado pequeno e ampliado: a borda fica macia.
      // A lâmpada muda de lugar a cada dois slides, junto com a câmera.
      const post = (i) => [0.88, 0.7, 0.98, 0.79][Math.floor(Math.max(0, i) / 2) % 4];
      const swing = inOut(prog(t, shot.enter, Math.max(0.01, shot.start - shot.enter)));
      const sx = w * (mixN(post(shot.index - 1), post(shot.index), swing) - 0.05 * Math.sin(ambient * 0.11));
      const sy = -h * 0.3;
      const angle = Math.atan2(ly - sy, lx - sx);
      const reach = Math.hypot(lx - sx, ly - sy) * 1.25;
      const s = glow.getContext('2d');
      s.setTransform(1, 0, 0, 1, 0, 0);
      s.clearRect(0, 0, glow.width, glow.height);
      s.scale(glow.width / w, glow.height / h);
      const beam = s.createRadialGradient(sx, sy, 0, sx, sy, reach);
      beam.addColorStop(0, rgba(C.accent, 0.05 * power));
      beam.addColorStop(0.5, rgba(C.accent, 0.022 * power));
      beam.addColorStop(1, rgba(C.accent, 0));
      s.fillStyle = beam;
      s.globalCompositeOperation = 'lighter';
      for (let i = 1; i <= 14; i += 1) {
        const spread = 0.34 * (i / 14) ** 1.4;
        s.beginPath();
        s.moveTo(sx, sy);
        s.arc(sx, sy, reach, angle - spread, angle + spread);
        s.fill();
      }
      // O navegador pontilha degradês fracos; sem este desfoque, a ampliação mostraria a trama.
      const m = soft.getContext('2d');
      m.clearRect(0, 0, soft.width, soft.height);
      m.filter = 'blur(4px)';
      m.drawImage(glow, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(soft, 0, 0, w, h);
      ctx.restore();
      ctx.drawImage(vignette, 0, 0, w, h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Poeira, em profundidades diferentes: é ela que mostra a câmera andando.
      for (const p of dust) {
        const mod = (v, m) => ((v % m) + m) % m;
        const x = mod(p.x * w * 1.2 + ambient * (6 + 14 * p.s) * k * p.d - (cam.x * k) * p.d * 0.9, w * 1.2) - w * 0.1;
        const y = mod(p.y * h * 1.2 - ambient * (3 + 8 * p.s) * k * p.d - (cam.y * k) * p.d * 0.9, h * 1.2) - h * 0.1;
        const near = Math.exp(-(((x - lx) ** 2 + (y - ly) ** 2) / (r * r * 0.35)));
        const size = (0.8 + 3.6 * p.d * p.s) * k;
        ctx.globalAlpha = (0.05 + 0.5 * near) * (0.55 + 0.45 * Math.sin(ambient * (0.6 + p.s) + p.p)) * power;
        ctx.fillStyle = `#${C.accent}`;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    } else {
      const prev = shots[shot.index - 1];
      ctx.fillStyle = `#${shot.scene.bg}`;
      ctx.fillRect(0, 0, w, h);
      if (prev && t < shot.start && prev.scene.bg !== shot.scene.bg) {
        ctx.globalAlpha = 1 - inOut(prog(t, shot.enter, shot.start - shot.enter));
        ctx.fillStyle = `#${prev.scene.bg}`;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      }
      if (shot.media) drawMedia(ctx, shot, t, w, h);
      else if (film.board) {
        if (theme.dark) { smudge(ctx, w, h, k, cam); } else {
        // Pontos do papel: presos à parede, mostram a câmera andando.
        const gap = 62 * k * Math.max(0.6, cam.z);
        const from = (c) => ((-c * k * cam.z) % gap + gap) % gap;
        ctx.fillStyle = rgba('1F2A30', 0.1);
        for (let x = from(cam.x - W / 2 / cam.z); x < w; x += gap) for (let y = from(cam.y - H / 2 / cam.z); y < h; y += gap) ctx.fillRect(x, y, 2.2 * k, 2.2 * k);
        }
      }
    }

    // Slides na parede
    const halfW = W / 2 / cam.z;
    const halfH = H / 2 / cam.z;
    const visible = shots.filter((s) => s.index <= shot.index && Math.abs(s.ox + W / 2 - cam.x) < halfW + W / 2 && Math.abs(s.oy + H / 2 - cam.y) < halfH + H / 2);
    if (film.still) {
      // Sem viagem: um slide esmaece, o outro aparece.
      const p = prog(t, shot.enter, Math.max(0.01, shot.start - shot.enter));
      const previous = shots[shot.index - 1];
      if (previous && p < 0.5) {
        place(ctx, previous.full);
        ctx.globalAlpha = 1 - p * 2;
        ctx.drawImage(stillOf(previous, 1), previous.ox, previous.oy, W, H);
        ctx.globalAlpha = 1;
      }
      place(ctx, shot.full);
      ctx.translate(shot.ox, shot.oy);
      drawShot(ctx, shot, t, film);
    } else if (cam.speed > 250 && !recap) {
      // Borrão de movimento: média de várias posições dentro do mesmo quadro.
      const b = blur.getContext('2d');
      const samples = clamp(Math.round(cam.speed / 90), 8, 20);
      b.setTransform(1, 0, 0, 1, 0, 0);
      b.globalCompositeOperation = 'source-over';
      b.clearRect(0, 0, w, h);
      const images = visible.map((s) => {
        if (s !== shot) return [s, stillOf(s, 1)];
        const c = layer.getContext('2d');
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, w, h);
        c.scale(w / W, h / H);
        drawShot(c, s, t, film);
        return [s, layer];
      });
      b.globalCompositeOperation = 'lighter';
      b.globalAlpha = 1 / samples;
      for (let i = 0; i < samples; i += 1) {
        const pose = cameraAt(film, t + (i / samples - 0.5) * (0.6 / FILM.fps));
        place(b, pose);
        for (const [s, image] of images) b.drawImage(image, s.ox, s.oy, W, H);
      }
      b.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(blur, 0, 0);
    } else {
      for (const s of visible) {
        place(ctx, cam);
        ctx.translate(s.ox, s.oy);
        // Parado num slide, o vizinho não aparece pela borda.
        if (s !== shot && !recap) ctx.globalAlpha = 1 - prog(t, shot.start - 0.35, 0.35);
        if (s === shot) drawShot(ctx, s, t, film);
        else ctx.drawImage(stillOf(s, cam.z < 0.6 ? 0.5 : 1), 0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }
    if (recap) {
      // Moldura de cada parada e a linha do percurso.
      place(ctx, cam);
      ctx.lineWidth = 2.2 / cam.z;
      const reach = prog(t, film.recapAt + TICK * 3, TICK * 6);
      const path = visible.filter((s) => s.index < shotAt(film, film.recapAt + TICK * 12).index);
      path.forEach((s, i) => {
        ctx.globalAlpha = recap * 0.55;
        ctx.strokeStyle = `#${C.rule}`;
        ctx.strokeRect(s.ox - 20, s.oy - 20, W + 40, H + 40);
        const lit = clamp(reach * path.length - i);
        if (!lit) return;
        ctx.globalAlpha = recap * lit;
        ctx.strokeStyle = `#${C.accent}`;
        ctx.strokeRect(s.ox - 20, s.oy - 20, W + 40, H + 40);
      });
      ctx.globalAlpha = 1;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (shot.line) drawReading(ctx, shot, t, film);
    if (cinema) {
      // Tarjas de cinema: fecham no título e na viagem, abrem quando o slide inteiro precisa ser lido.
      const wide = film.still ? 0 : clamp((cam.z / shot.full.z - 1.04) / 0.2) || (cam.speed > 0 && !recap ? 0.5 * Math.sin(Math.PI * prog(t, shot.enter, shot.start - shot.enter)) : 0);
      const bar = h * 0.095 * Math.min(1, wide);
      ctx.fillStyle = '#000';
      if (bar > 0.5) { ctx.fillRect(0, 0, w, bar); ctx.fillRect(0, h - bar, w, bar); }
      const frame = Math.floor(ambient * 24);
      ctx.globalAlpha = 0.035;
      const pattern = ctx.createPattern(grain[frame % 3], 'repeat');
      pattern.setTransform(new DOMMatrix().translate((frame * 97) % 256, (frame * 61) % 256));
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    // Abre do preto e volta a ele.
    const dark = Math.max(1 - prog(t, 0, cinema ? 0.9 : 0.35), prog(t, film.duration - 0.9, 0.8));
    if (dark > 0) {
      ctx.fillStyle = cinema ? rgba('000000', dark) : rgba(shots[0].scene.bg, dark);
      ctx.fillRect(0, 0, w, h);
    }
  };

  function drawMedia(ctx, shot, t, w, h) {
    const { el } = shot.media;
    const mw = el.videoWidth || el.naturalWidth || el.width;
    const mh = el.videoHeight || el.naturalHeight || el.height;
    if (!mw || !mh) return;
    const p = prog(t, shot.start, shot.end - shot.start);
    const zoom = Math.max(w / mw, h / mh) * (1.1 - 0.08 * p);
    ctx.save();
    ctx.globalAlpha = inOut(prog(t, shot.enter + 0.2, 1));
    ctx.drawImage(el, (w - mw * zoom) / 2, (h - mh * zoom) / 2, mw * zoom, mh * zoom);
    // Véu: o texto continua legível sobre qualquer imagem.
    // No cinema ele fecha um pouco mais, porque o feixe soma luz por cima.
    if (!coversPage(shot.scene)) {
      ctx.fillStyle = rgba(shot.scene.bg, Math.min(0.94, shot.veil.veil + (cinema ? 0.08 : 0)));
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }
}
