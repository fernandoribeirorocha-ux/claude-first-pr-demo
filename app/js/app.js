// Interface do Apresentador. Guarda o estado, liga os módulos e desenha a tela.
// Todo texto vindo de arquivo ou de IA entra na página por textContent (função h) ou .value.

import { extractFiles, ACCEPT } from './extract.js';
import * as plan from './plan.js';
import { checkDeck } from './check.js';
import { THEMES, DEFAULT_THEME, getTheme } from './config.js';
import { slideCalc } from './data.js';
import { layoutDeck, browserMeasure } from './layout.js';
import { renderScene } from './preview.js';
import { buildPptx, auditPptx, MOTIONS } from './pptx.js';
import { recallPlan, withRecalls } from './lesson.js';
import { FORMS, ICON_NAMES, lanesOf } from './figures.js';
import { appIcon, generate, login, materialFrom } from './notebook.js';
import { readMedia, mediaLayer, MEDIA_ACCEPT } from './media.js';

const $ = (id) => document.getElementById(id);

const TYPES = {
  cover: 'Capa', summary: 'Sumário executivo', agenda: 'Agenda', section: 'Divisória', chart: 'Gráfico',
  table: 'Tabela', kpi: 'Número em destaque', comparison: 'Comparação', process: 'Processo', blocks: 'Blocos de texto',
  closing: 'Fecho', appendix: 'Anexo',
};
const KINDS = { docx: 'Word', pdf: 'PDF', xlsx: 'Excel', csv: 'CSV', pptx: 'PowerPoint', md: 'Markdown', txt: 'Texto' };
const CHART_KINDS = { bar: 'Barras horizontais', column: 'Colunas', line: 'Linha', pie: 'Pizza', stacked: 'Empilhado' };
const BODY_KEYS = ['bullets', 'blocks', 'steps', 'columns', 'kpis', 'chart', 'table', 'takeaway', 'nextStep'];
const TITLE_WORDS = 15; // alvo da regra R4
const DRAFT = 'Rascunho sem IA: trechos do arquivo, na ordem do arquivo.';
const UNDO_LIMIT = 60;
const UNDO_MERGE_MS = 2500; // digitação contínua no mesmo campo vira um só passo de desfazer

const firstTheme = THEMES[DEFAULT_THEME] ? DEFAULT_THEME : Object.keys(THEMES)[0];

const state = {
  sources: [],
  options: {
    mode: 'read', structure: 'auto', audience: '', objective: '', instructions: '',
    slideCount: null, theme: firstTheme, author: '', date: '', thanks: false, motion: null, figures: 'auto', recall: false,
  },
  film: { style: 'quadro', cut: 'completo', sound: true, conduct: false, size: '1080' },
  deck: null,
  origin: null,     // 'ai' | 'rules' | 'chat': de onde veio o roteiro
  approved: false,
  view: 'material',
  slideId: null,
  part: 0,          // um slide pode gerar mais de uma cena (continuação)
};
let scenes = [];
let findings = [];
let layoutError = null;
let builtFile = null; // { blob, filename } do último arquivo gerado, enquanto o deck não muda
let busy = null;      // AbortController da tarefa em curso
let measure = null;

/* ---------- Utilidades de DOM ---------- */

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'value' || key === 'checked' || key === 'selected' || key === 'disabled') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return el;
}

const ICONS = { up: 'M10 16V4M5 9l5-5 5 5', down: 'M10 4v12M5 11l5 5 5-5', remove: 'M5 5l10 10M15 5L5 15' };
function iconButton(icon, label, onclick, disabled = false) {
  const button = h('button', { type: 'button', class: 'quiet icon', 'aria-label': label, title: label, onclick, disabled });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[icon]);
  svg.append(path);
  button.append(svg);
  return button;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const words = (text) => (text || '').trim().split(/\s+/).filter(Boolean).length;
const clone = (value) => JSON.parse(JSON.stringify(value));

function notify(text) {
  $('notice-text').textContent = text;
  $('notice').hidden = !text;
}

function ask({ title, body, ok }) {
  const dialog = $('dialog');
  $('dialog-title').textContent = title;
  $('dialog-body').replaceChildren(...body);
  $('dialog-ok').textContent = ok;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  });
}

// Navegador sem field-sizing: a altura dos campos acompanha o texto por aqui.
const needsAutosize = !CSS.supports('field-sizing', 'content');
function autosize(container) {
  if (!needsAutosize) return;
  for (const area of container.querySelectorAll('textarea')) {
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight + 2}px`;
  }
}

/* ---------- Tarefas longas ---------- */

const AI_ERRORS = {
  not_granted: 'O uso da IA não foi autorizado nesta página. Clique de novo para autorizar, ou faça o rascunho sem IA.',
  rate_limited: 'O limite de uso da IA foi atingido por enquanto. Espere alguns minutos e tente de novo, ou faça o rascunho sem IA.',
  sampling_disabled: 'A IA está desativada para esta conta ou organização. Faça o rascunho sem IA ou use outro chat.',
  invalid_json: 'A resposta da IA veio incompleta ou fora do formato. Tente de novo; reduzir o número de slides ajuda.',
  refused: 'A IA se recusou a responder a este pedido. Revise o material e as instruções.',
  upstream_error: 'O serviço de IA falhou. Tente de novo em instantes.',
  session_expired: 'A sessão do Claude expirou. Recarregue a página; o trabalho está guardado neste navegador.',
  cancelled: 'Interrompido. Nada foi alterado.',
  prompt_too_large: 'O material é grande demais para um pedido só. Retire um arquivo ou divida o documento.',
  no_ai: 'A IA não está disponível nesta visualização. Faça o rascunho sem IA ou use outro chat.',
};

function explain(error) {
  if (error?.name === 'AbortError') return AI_ERRORS.cancelled;
  if (AI_ERRORS[error?.code]) return AI_ERRORS[error.code];
  // Resposta ruim da IA ou texto colado errado é esperado: a tela explica. Com pilha, só defeito do programa.
  if (error instanceof TypeError || error instanceof ReferenceError || error instanceof RangeError) console.error(error);
  else console.warn(error?.message || String(error));
  return error?.message ? `Não deu certo: ${error.message}` : 'Não deu certo, e o motivo não foi informado. Tente de novo.';
}

const aborted = (signal) => new Promise((_, reject) => {
  const fail = () => reject(Object.assign(new Error('Interrompido'), { code: 'cancelled' }));
  if (signal.aborted) fail();
  else signal.addEventListener('abort', fail, { once: true });
});

// Executa uma tarefa com progresso e botão Parar. Devolve undefined se falhou ou foi interrompida.
async function run(firstStage, work) {
  if (busy) return undefined;
  const controller = new AbortController();
  busy = controller;
  notify('');
  const onProgress = (message) => {
    if (busy !== controller) return;
    $('progress-text').textContent = typeof message === 'string' ? message : message?.message || '';
    $('progress-detail').textContent = '';
  };
  $('progress').hidden = false;
  onProgress(firstStage);
  renderBusy();
  try {
    // A corrida garante que Parar funcione mesmo em módulo que ignore o signal.
    return await Promise.race([work({ onProgress, signal: controller.signal }), aborted(controller.signal)]);
  } catch (error) {
    notify(explain(error));
    return undefined;
  } finally {
    busy = null;
    $('progress').hidden = true;
    renderBusy();
  }
}

function renderBusy() {
  for (const id of ['setup', 'story', 'panel-edit']) $(id).inert = Boolean(busy);
  renderNav();
  renderGenerate();
  renderApprove();
  if (state.view === 'slides') renderExport();
  $('revise-go').disabled = Boolean(busy);
}

/* ---------- Recursos do claude.ai ---------- */

const inArtifact = typeof window.claude?.use === 'function';
let aiStatus = inArtifact ? 'checking' : 'absent'; // 'checking' | 'ready' | 'absent'
// use() pode levar mais de um minuto para responder null, por isso ninguém espera por ele na abertura.
const useSafely = (name) => (inArtifact ? Promise.resolve(window.claude.use(name)).catch(() => null) : Promise.resolve(null));
const samplePromise = useSafely('sample');
const downloadsPromise = useSafely('downloads');
const desktopPromise = useSafely('desktop');
desktopPromise.then(async (desktop) => {
  desktop?.app?.dock.setIcon(appIcon()).catch(console.warn);
  if (desktop?.childProcess) return;
  // Fora do app instalado o botão não gera nada: o nome diz o que ele faz aqui.
  const place = await desktop?.install?.state().catch(() => '');
  if (place === 'available') $('notebook').textContent = 'Instalar o app para gerar no NotebookLM';
  if (place === 'installed') $('notebook').textContent = 'Abrir o app para gerar no NotebookLM';
});
samplePromise.then((sample) => {
  aiStatus = sample ? 'ready' : 'absent';
  renderGenerate();
  renderApprove();
  $('revise').hidden = aiStatus === 'absent';
});

const ai = {
  async json(prompt, { onText, signal } = {}) {
    if (aiStatus === 'checking') $('progress-detail').textContent = 'Conectando ao Claude';
    const sample = await samplePromise;
    if (busy) $('progress-detail').textContent = '';
    if (!sample) throw Object.assign(new Error('Sem IA'), { code: 'no_ai' });
    return sample.json(prompt, {
      signal,
      cache: false,
      onText: (update) => {
        const length = (update?.text ?? String(update ?? '')).length;
        if (busy) $('progress-detail').textContent = `${length.toLocaleString('pt-BR')} caracteres recebidos`;
        onText?.(update);
      },
    });
  },
};

/* ---------- Persistência ---------- */

const store = {
  open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('apresentador', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('trabalho');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },
  async transact(mode, action) {
    const db = await this.open();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction('trabalho', mode);
        const result = action(transaction.objectStore('trabalho'));
        transaction.oncomplete = () => resolve(result?.result);
        transaction.onerror = transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  },
  get(key) { return this.transact('readonly', (objects) => objects.get(key)); },
  set(entries) {
    return this.transact('readwrite', (objects) => {
      for (const [key, value] of Object.entries(entries)) objects.put(value, key);
    });
  },
  clear() { return this.transact('readwrite', (objects) => objects.clear()); },
};

const workState = () => {
  const { sources, ...rest } = state;
  return rest;
};
let saveTimer = 0;
let sourcesDirty = false;
let restored = false;

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 350);
}
async function saveNow() {
  clearTimeout(saveTimer);
  if (!restored) return; // nunca gravar o estado vazio por cima do guardado
  const entries = { estado: clone(workState()) };
  if (sourcesDirty) entries.fontes = clone(state.sources);
  sourcesDirty = false;
  try {
    await store.set(entries);
  } catch (error) {
    // Navegação privada ou cota cheia: a página continua, só não guarda entre visitas.
    console.warn('Não foi possível guardar o trabalho neste navegador.', error);
  }
}

async function restore(live) {
  let saved = null;
  let sources = null;
  try {
    [saved, sources] = await Promise.all([store.get('estado'), store.get('fontes')]);
  } catch (error) {
    console.warn('Sem trabalho guardado disponível.', error);
  }
  const base = live?.options ? live : saved;
  if (base) {
    Object.assign(state, base, { options: { ...state.options, ...base.options }, film: { ...state.film, ...base.film } });
    if (!THEMES[state.options.theme]) state.options.theme = firstTheme;
  }
  // Se a pessoa já soltou arquivos enquanto a leitura corria, eles valem.
  if (Array.isArray(sources) && !state.sources.length) state.sources = sources;
  await loadMedia();
  restored = true;
}

/* ---------- Imagens e vídeos do usuário ---------- */

const mediaFiles = new Map(); // id -> { id, name, kind, blob, poster, url, posterUrl }

function keepMedia(item) {
  mediaFiles.set(item.id, { ...item, url: URL.createObjectURL(item.blob), posterUrl: URL.createObjectURL(item.poster) });
}

async function loadMedia() {
  const ids = [...new Set((state.deck?.slides || []).map((slide) => slide.media?.id).filter(Boolean))];
  await Promise.all(ids.map(async (id) => {
    try {
      const item = await store.get(`midia:${id}`);
      if (item) keepMedia(item);
    } catch (error) { console.warn(error); }
  }));
}

async function addMedia(file) {
  const slide = currentSlide();
  const item = await run(`Lendo ${file.name}`, () => readMedia(file));
  if (!item) return;
  keepMedia(item);
  edit(null, () => { slide.media = { id: item.id, name: item.name, kind: item.kind }; });
  store.set({ [`midia:${item.id}`]: item }).catch(() => notify('O navegador não guardou a mídia: ela vale até você fechar esta página.'));
  if (item.note) notify(item.note);
}

function mediaEditor(slide) {
  const item = slide.media && mediaFiles.get(slide.media.id);
  const input = h('input', {
    type: 'file', accept: MEDIA_ACCEPT, hidden: true,
    onchange: (event) => { const [file] = event.target.files; event.target.value = ''; if (file) addMedia(file); },
  });
  return h('fieldset', { class: 'media' }, h('legend', {}, 'Imagem ou vídeo de fundo'),
    item ? h('img', { src: item.posterUrl, alt: '' }) : null,
    h('p', { class: 'hint' }, item ? `${item.name}${item.kind === 'video' ? ', vídeo' : ''}`
      : slide.media ? `O arquivo ${slide.media.name} não está mais neste navegador. Escolha de novo.`
        : 'Fica atrás do texto, sob um véu da cor do slide. Vídeo roda no filme e no PowerPoint, sem som.'),
    h('div', { class: 'row' }, input,
      h('button', { type: 'button', onclick: () => input.click() }, slide.media ? 'Trocar' : 'Escolher arquivo'),
      slide.media ? h('button', { type: 'button', class: 'quiet', onclick: () => edit(null, () => { delete slide.media; }) }, 'Retirar') : null));
}

let galleryOpen = false;
/** As figuras com o texto deste slide. Só aparecem as que comportam o texto inteiro. */
function gallery(slide, forms, choose) {
  const box = h('div', { class: 'gallery' });
  const fill = () => {
    const now = scenes.find((s) => s.slideId === slide.id)?.form;
    const measure = browserMeasure();
    const options = { ...state.options, figures: 'auto' };
    const cards = forms.filter(([id]) => id !== 'lista').flatMap(([id, f]) => {
      const { media, ...plainSlide } = slide;
      const [scene] = layoutDeck({ ...state.deck, slides: [{ ...plainSlide, visual: { ...slide.visual, form: id } }] }, state.sources, options, measure);
      if (!scene || scene.form !== id) return [];
      const card = h('button', { type: 'button', 'aria-pressed': String(id === now), onclick: () => choose(id) });
      card.append(renderScene(scene, { ...options, lang: deckLang() }), h('span', {}, f.name));
      return [card];
    });
    box.replaceChildren(...(cards.length ? cards : [h('p', { class: 'hint' }, 'Com este texto, só a lista cabe. Encurte as frases ou dê um rótulo a cada ideia.')]));
  };
  if (galleryOpen) queueMicrotask(fill);
  return h('details', { open: galleryOpen, ontoggle: (event) => { if (event.target.open !== galleryOpen) { galleryOpen = event.target.open; if (galleryOpen) fill(); } } },
    h('summary', {}, 'Ver as figuras com este texto'), box);
}

// Forma do slide e figura de cada ideia. Vazio = o app escolhe pelo assunto.
function figureEditor(slide) {
  const items = slide.type === 'comparison' ? slide.columns : slide.blocks || slide.steps || slide.bullets;
  const art = ['cover', 'section'].includes(slide.type);
  if (!art && !(['blocks', 'process', 'closing', 'summary', 'comparison'].includes(slide.type) && items?.length)) return null;
  const visual = slide.visual || {};
  const save = (next) => {
    if (next.icons && !Object.keys(next.icons).length) delete next.icons;
    if (!next.form) delete next.form;
    if (Object.keys(next).length) slide.visual = next; else delete slide.visual;
  };
  const scene = scenes.find((s) => s.slideId === slide.id);
  const forms = Object.entries(FORMS).filter(([id, f]) => id === 'lista' || id === visual.form || (items && items.length >= f.min && items.length <= f.max && (id !== 'raias' || (slide.type === 'process' && lanesOf(items)))));
  const icons = [['', 'Automática'], ...Object.entries(ICON_NAMES).sort((a, b) => a[1].localeCompare(b[1], 'pt'))];
  const pick = (label, index) => choice(label, visual.icons?.[index], icons, (value) => {
    const next = { ...visual, icons: { ...visual.icons } };
    if (value) next.icons[index] = value; else delete next.icons[index];
    save(next);
  });
  const nameOf = (item, i) => (typeof item === 'string' ? item : item.label || item.title || item.text || `Ideia ${i + 1}`);
  const short = (text) => (text.length > 34 ? `${text.slice(0, 32).trimEnd()}…` : text);
  return h('fieldset', { class: 'figures' }, h('legend', {}, 'Figura'),
    art || slide.type === 'comparison' ? null : choice('Forma', visual.form, [['', 'Automática'], ...forms.map(([id, f]) => [id, f.name])], (value) => save({ ...visual, form: value })),
    art || slide.type === 'comparison' ? null : gallery(slide, forms, (form) => edit(null, () => save({ ...visual, form }))),
    visual.form === 'contraste' ? h('p', { class: 'hint' }, 'Ordem dos blocos: 1. Conceito; 2. É; 3. Não é; 4. O que decide (se houver).') : null,
    scene?.formMissed === 'raias' && !lanesOf(items) ? h('p', { class: 'hint' }, 'Para as raias, preencha "Quem faz" em todas as etapas, com 2 a 5 responsáveis.')
      : scene?.formMissed ? h('p', { class: 'hint' }, `O texto não cabe em "${FORMS[scene.formMissed].name}" neste modo. Encurte as frases, e a figura aparece.`) : null,
    visual.form === 'lista' ? null : art ? pick('Desenho', 0)
      : h('details', { open: Boolean(visual.icons) }, h('summary', {}, 'Trocar os desenhos'), items.map((item, i) => pick(short(nameOf(item, i)), i))));
}

// Indicador único com a conta registrada: a pessoa escolhe entre o número grande e a conta passo a passo.
function calcEditor(slide) {
  if (!slideCalc(slide, state.deck.lang)) return null;
  const on = slide.visual?.form === 'conta';
  const missed = scenes.find((s) => s.slideId === slide.id)?.formMissed === 'conta';
  return h('fieldset', { class: 'figures' }, h('legend', {}, 'Conta'),
    h('label', { class: 'check' }, h('input', {
      type: 'checkbox', id: 'show-calc', checked: on,
      onchange: (event) => edit(null, () => {
        const { form, own, ...rest } = slide.visual || {};
        const next = event.target.checked ? { ...rest, form: 'conta', own: true } : rest;
        if (Object.keys(next).length) slide.visual = next; else delete slide.visual;
      }),
    }), 'Mostrar a conta'),
    h('p', { class: 'hint' }, missed ? 'A conta não cabe neste modo. Encurte os textos, e ela aparece no lugar do número.' : 'O slide mostra cada passo até chegar ao número.'));
}

/* ---------- Desfazer ---------- */

let past = [];
let future = [];
let lastEdit = { key: null, at: 0 };
const snapshot = () => clone({ deck: state.deck, origin: state.origin, approved: state.approved });

function remember(key = null) {
  const now = Date.now();
  const sameEdit = key && key === lastEdit.key && now - lastEdit.at < UNDO_MERGE_MS;
  lastEdit = { key, at: now };
  if (sameEdit) return;
  past.push(snapshot());
  if (past.length > UNDO_LIMIT) past.shift();
  future = [];
}

function travel(from, to) {
  if (!from.length || busy) return;
  to.push(snapshot());
  Object.assign(state, from.pop());
  lastEdit = { key: null, at: 0 };
  syncOptionsFromDeck();
  if (!state.deck) state.view = 'material';
  else if (state.view === 'slides' && !state.approved) state.view = 'roteiro';
  render();
}

function syncOptionsFromDeck() {
  if (!state.deck) return;
  for (const key of ['mode', 'author', 'date']) {
    if (state.deck[key] !== undefined && state.deck[key] !== null) state.options[key] = state.deck[key];
  }
  fillOptions();
}

// Toda alteração do deck passa por aqui. rebuild:false preserva o campo em que se está digitando.
function edit(key, mutate, { rebuild = true } = {}) {
  remember(key);
  mutate();
  builtFile = null;
  if (rebuild) render();
  else {
    renderHistory();
    layoutSoon();
    saveSoon();
  }
}

/* ---------- Deck ---------- */

const slideById = (id) => state.deck?.slides.find((slide) => slide.id === id);
const currentSlide = () => slideById(state.slideId) || state.deck?.slides[0];
const hasBody = (slide) => BODY_KEYS.some((key) => (Array.isArray(slide[key]) ? slide[key].length : slide[key]));
const deckLang = () => state.deck?.lang || state.sources[0]?.lang || 'pt-BR';

function newSlideId() {
  const numbers = state.deck.slides.map((slide) => Number(/\d+$/.exec(slide.id)?.[0] || 0));
  return `s${Math.max(0, ...numbers) + 1}`;
}

function moveSlide(id, delta) {
  const from = state.deck.slides.findIndex((slide) => slide.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= state.deck.slides.length) return;
  edit(null, () => {
    const [slide] = state.deck.slides.splice(from, 1);
    state.deck.slides.splice(to, 0, slide);
  });
}

function deleteSlide(id) {
  const index = state.deck.slides.findIndex((slide) => slide.id === id);
  if (index < 0 || state.deck.slides.length === 1) return;
  edit(null, () => {
    state.deck.slides.splice(index, 1);
    if (state.slideId === id) {
      state.slideId = state.deck.slides[Math.min(index, state.deck.slides.length - 1)].id;
      state.part = 0;
    }
  });
}

function duplicateSlide(id) {
  const index = state.deck.slides.findIndex((slide) => slide.id === id);
  edit(null, () => {
    const copy = { ...clone(state.deck.slides[index]), id: newSlideId() };
    state.deck.slides.splice(index + 1, 0, copy);
    state.slideId = copy.id;
    state.part = 0;
  });
}

let layoutTimer = 0;
function layoutSoon() {
  clearTimeout(layoutTimer);
  layoutTimer = setTimeout(() => {
    if (state.view === 'slides') renderDeck();
  }, 180);
}

function computeScenes() {
  layoutError = null;
  try {
    measure ||= browserMeasure();
    scenes = layoutDeck(state.deck, state.sources, state.options, measure);
    findings = checkDeck(state.deck, state.sources, scenes, state.options);
    for (const scene of scenes) {
      const item = mediaFiles.get(slideById(scene.slideId)?.media?.id);
      if (item) scene.media = mediaLayer(scene, item);
    }
  } catch (error) {
    console.error(error);
    layoutError = error;
  }
}

/* ---------- Navegação geral ---------- */

function render() {
  document.body.dataset.view = state.view;
  document.body.classList.toggle('has-files', state.sources.length > 0);
  renderNav();
  renderHistory();
  renderFiles();
  renderGenerate();
  if (state.view === 'material') renderReadout();
  if (state.view === 'roteiro') renderStory();
  if (state.view === 'slides') {
    renderInspector();
    renderDeck();
  }
  saveSoon();
}

function goTo(view) {
  if (view === state.view) return;
  state.view = view;
  render();
  window.scrollTo(0, 0);
}

function renderNav() {
  const available = { material: true, roteiro: Boolean(state.deck), slides: Boolean(state.deck && state.approved) };
  for (const button of document.querySelectorAll('[data-goto]')) {
    const view = button.dataset.goto;
    button.disabled = !available[view] || Boolean(busy && view !== state.view);
    if (view === state.view) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
  $('reset').hidden = !state.sources.length && !state.deck;
  $('reset').disabled = Boolean(busy);
}

function renderHistory() {
  $('undo').disabled = !past.length || Boolean(busy);
  $('redo').disabled = !future.length || Boolean(busy);
}

/* ---------- Material ---------- */

function describe(source) {
  const count = (type) => source.blocks.filter((block) => block.type === type).length;
  const places = (pattern) => new Set(source.blocks.map((block) => pattern.exec(block.loc || '')?.[1]).filter(Boolean)).size;
  const parts = [];
  const pages = places(/^p\. ?(\d+)/);
  const sheets = places(/^aba (.+?)(?:!|$)/);
  const slides = places(/^slide (\d+)/i);
  if (pages) parts.push(plural(pages, 'página', 'páginas'));
  if (sheets) parts.push(plural(sheets, 'aba', 'abas'));
  if (slides) parts.push(plural(slides, 'slide', 'slides'));
  if (count('heading')) parts.push(plural(count('heading'), 'seção', 'seções'));
  if (count('table')) parts.push(plural(count('table'), 'tabela', 'tabelas'));
  if (!parts.length && source.blocks.length) parts.push(plural(source.blocks.length, 'trecho', 'trechos'));
  return parts.length ? parts.join(', ') : 'nada aproveitável';
}

function renderFiles() {
  $('file-list').replaceChildren(...state.sources.map((source) => h('li', {},
    h('div', {},
      h('b', {}, source.name),
      h('small', {}, `${KINDS[source.kind] || source.kind || 'Arquivo'}: ${describe(source)}`,
        source.warnings.length ? `; ${plural(source.warnings.length, 'aviso', 'avisos')}` : '')),
    iconButton('remove', `Retirar ${source.name}`, () => removeSource(source.id)),
  )));
  $('file-label').textContent = state.sources.length ? 'Juntar arquivos' : 'Escolher arquivos';
  $('use-example').hidden = state.sources.length > 0;
}

function renderReadout() {
  $('readout').hidden = !state.sources.length;
  $('dropzone').hidden = state.sources.length > 0;
  $('readout-list').replaceChildren(...state.sources.map((source) => {
    const outline = source.blocks.filter((block) => block.type === 'heading' || block.type === 'table');
    const shown = outline.slice(0, 14);
    const ambiguous = outline.flatMap((block) => (block.table?.columns || [])
      .filter((column) => column.ambiguous)
      .map((column) => `Coluna "${column.name}": ${column.ambiguous}`));
    return h('article', {},
      h('h3', {}, source.name),
      h('p', { class: 'hint' }, describe(source)),
      ...[...source.warnings, ...ambiguous].map((warning) => h('p', { class: 'warning' }, warning)),
      shown.length > 0 && h('ul', { class: 'outline' }, shown.map((block) => (block.type === 'heading'
        ? h('li', { class: block.level > 1 ? 'deep' : null }, block.text, h('small', {}, block.loc))
        : h('li', { class: 'deep' }, tableName(block), h('small', {},
          `${plural(block.table.rows.length, 'linha', 'linhas')}: ${block.table.columns.map((column) => column.name).join(', ')}`))))),
      outline.length > shown.length && h('p', { class: 'hint' }, `e mais ${outline.length - shown.length}`),
    );
  }));
}

const tableName = (block) => (block.table?.name ? `Tabela ${block.table.name}` : `Tabela em ${block.loc}`);

// extractFiles numera a partir de A1 a cada chamada; aqui os lotes seguintes recebem números livres.
function renumber(newSources) {
  let next = Math.max(0, ...state.sources.map((source) => Number(source.id.slice(1)) || 0));
  return newSources.map((source) => {
    const id = `A${++next}`;
    return {
      ...source,
      id,
      warnings: source.warnings || [],
      blocks: (source.blocks || []).map((block) => ({ ...block, id: block.id.replace(/^[^.]+/, id) })),
    };
  });
}

async function addFiles(files) {
  const list = [...files];
  if (!list.length) return;
  const read = await run(`Lendo ${list.length === 1 ? list[0].name : plural(list.length, 'arquivo', 'arquivos')}`,
    ({ onProgress }) => extractFiles(list, onProgress));
  if (!read) return;
  const added = renumber(read);
  if (added.length === list.length) added.forEach((source, i) => originals.set(source.id, list[i]));
  state.sources.push(...added);
  sourcesDirty = true;
  builtFile = null;
  state.view = 'material';
  render();
}

function removeSource(id) {
  const inUse = state.deck?.slides.some((slide) => slide.refs?.some((ref) => ref.startsWith(`${id}.`)));
  state.sources = state.sources.filter((source) => source.id !== id);
  originals.delete(id);
  sourcesDirty = true;
  builtFile = null;
  render();
  if (inUse) notify('Este arquivo sustentava slides do trabalho atual. Refaça o roteiro, ou os números dele ficarão sem origem.');
}

const originals = new Map(); // id da fonte -> File, só enquanto a página está aberta

async function useExample() {
  const files = await run('Buscando os arquivos de exemplo', () => Promise.all(
    ['relatorio-compras.docx', 'indicadores-compras.xlsx'].map(async (name) => {
      const response = await fetch(`exemplo/${name}`);
      if (!response.ok) throw new Error(`o arquivo de exemplo ${name} não foi encontrado.`);
      return new File([await response.blob()], name);
    }),
  ));
  if (files) await addFiles(files);
}

/* ---------- Opções ---------- */

function themeColors(theme) {
  const hex = (value) => `#${String(value).replace('#', '')}`;
  const colors = theme.colors || theme;
  const pick = (...names) => hex(names.map((name) => colors[name]).find((value) => typeof value === 'string') || 'ffffff');
  return { bg: pick('bg', 'background', 'paper'), ink: pick('ink', 'text', 'fg', 'title'), accent: pick('accent', 'primary') };
}
const themeName = (id) => THEMES[id].name || THEMES[id].label || THEMES[id].nome || id;

function buildThemes() {
  $('themes').replaceChildren(...Object.keys(THEMES).map((id) => {
    const colors = themeColors(THEMES[id]);
    const lines = [colors.ink, colors.accent, colors.ink].map((color) => {
      const line = h('i');
      line.style.background = color;
      return line;
    });
    const swatch = h('span', { class: 'swatch', 'aria-hidden': 'true' }, lines);
    swatch.style.background = colors.bg;
    return h('label', {},
      h('input', { type: 'radio', name: 'theme', id: `theme-${id}`, value: id, checked: id === state.options.theme }),
      swatch, h('span', {}, themeName(id)));
  }));
  $('deck-theme').replaceChildren(...Object.keys(THEMES).map((id) => h('option', { value: id }, themeName(id))));
}

function fillOptions() {
  const form = $('options');
  for (const [key, value] of Object.entries(state.options)) {
    const field = form.elements[key];
    if (!field) continue;
    if (key === 'thanks') field.checked = Boolean(value);
    else field.value = value ?? '';
  }
  $('deck-mode').value = state.options.mode;
  $('deck-theme').value = state.options.theme;
}

function setOption(key, value) {
  if (state.options[key] === value) return;
  // Modo, autor e data também moram no deck, então entram no desfazer.
  if (state.deck && ['mode', 'author', 'date'].includes(key)) {
    remember(`option-${key}`);
    state.deck[key] = value;
    // O rascunho sem IA reparte o texto entre tela e notas conforme o modo; trocar depois não refaz essa divisão.
    if (key === 'mode' && state.origin === 'rules') notify('O roteiro foi montado para o outro modo. Para refazer tela e notas neste, volte ao material e use "Fazer rascunho sem IA". O roteiro atual será trocado, e Desfazer o recupera.');
  }
  state.options[key] = value;
  builtFile = null;
  fillOptions();
  renderHistory();
  if (state.view === 'slides') renderDeck();
  saveSoon();
}

function onOptionInput(event) {
  const field = event.target;
  if (!field.name) return;
  let value = field.type === 'checkbox' ? field.checked : field.value;
  if (field.name === 'slideCount') {
    if (event.type === 'input') return; // valor parcial de número não vale ainda
    value = field.value ? Math.min(60, Math.max(3, Math.round(Number(field.value)))) : null;
  }
  setOption(field.name, value);
}

/* ---------- Gerar roteiro ---------- */

function usableSources() {
  return state.sources.some((source) => source.blocks.length);
}

const GOOGLE = 'NotebookLM: o material vai para a sua conta Google, e os slides voltam em .pptx e .pdf.';
function renderGenerate() {
  const ready = usableSources() && !busy;
  const withAi = $('generate-ai');
  const byRules = $('generate-rules');
  withAi.hidden = aiStatus === 'absent';
  withAi.disabled = byRules.disabled = !ready;
  withAi.textContent = state.deck ? 'Refazer roteiro com IA (recomendado)' : 'Gerar roteiro com IA (recomendado)';
  byRules.classList.toggle('primary', aiStatus === 'absent');
  $('chat-story').inert = !ready;
  $('notebook').disabled = !ready;
  $('generate-hint').textContent = !state.sources.length ? 'Junte pelo menos um arquivo para começar.'
    : !usableSources() ? 'Nenhum dos arquivos trouxe conteúdo aproveitável.'
      : aiStatus === 'absent' ? `${DRAFT} É ponto de partida para você editar, e nada sai deste navegador. ${GOOGLE}`
        : `Com IA, o conteúdo é enviado ao Claude, que escreve os títulos. ${DRAFT} Nada sai deste navegador. ${GOOGLE}`;
}

/* ---------- NotebookLM ---------- */

/** Só o app instalado no computador alcança o NotebookLM. Fora dele, a tela oferece instalar ou abrir o app. */
async function offerApp(desktop) {
  const place = await desktop?.install?.state().catch(() => 'unavailable');
  const can = place === 'available' || (place === 'installed' && desktop.install.open);
  // A instalação tem de partir direto do clique; por isso o botão é da própria janela.
  const act = can && h('button', { type: 'button', class: 'primary', onclick: async () => {
    const answer = await desktop.install[place === 'installed' ? 'open' : 'request']().catch(() => 'failed');
    if (answer !== 'cancelled') $('dialog').close('');
    if (answer === 'installed') notify('O Apresentador está sendo instalado. Abra-o pela pasta Aplicativos, junte os arquivos e clique em "Gerar no NotebookLM".');
    if (answer === 'failed' || answer === 'unavailable') notify('O Claude não conseguiu concluir. Abra esta página no Claude do computador e use "Instalar como app" (Install as app) no menu dela.');
  } }, place === 'installed' ? 'Abrir o app Apresentador' : 'Instalar o app Apresentador');
  await ask({
    title: 'O NotebookLM precisa do app no computador',
    body: [
      h('p', {}, 'Aqui, dentro do Claude, a geração automática não funciona: ela usa o login do Google do seu computador, e só o app Apresentador instalado chega até ele.'),
      act && h('p', {}, 'No app, junte os arquivos e clique em "Gerar no NotebookLM". Os slides vão para a pasta Downloads.'),
      act || h('p', {}, 'Abra esta página no Claude do computador (Mac ou Windows) e, no menu dela, use "Instalar como app" (Install as app). Depois abra o app e clique neste mesmo botão.'),
    ].filter(Boolean),
    ok: 'Entendi',
  });
}

async function generateInNotebook({ entered = false } = {}) {
  const desktop = await run('Procurando o NotebookLM', async () => ({ api: await desktopPromise }));
  if (!desktop) return;
  if (!desktop.api?.childProcess) { await offerApp(desktop.api); return; }
  const material = materialFrom({ sources: state.sources, originals, options: state.options, title: state.deck?.title, lang: state.deck?.lang });
  const done = await run('Preparando o material', (hooks) => generate(desktop.api, material, hooks).catch((error) => {
    if (!error.login) throw error;
    return { login: true };
  }));
  if (!done) return;
  if (done.login && entered) {
    notify('Você entrou no Google, mas o NotebookLM ainda recusou o acesso. Abra notebooklm.google.com no Chrome com essa mesma conta, aceite os termos se aparecerem e clique de novo.');
    return;
  }
  if (done.login) {
    const go = await ask({
      title: 'Entrar na conta do Google',
      body: [h('p', {}, 'O NotebookLM pede o seu login. Uma janela do Chrome vai abrir: entre na conta e espere. Ela se fecha sozinha quando o login termina, e os slides começam em seguida. Não é preciso criar nada no NotebookLM.')],
      ok: 'Abrir o Chrome',
    });
    if (go && await run('Esperando você entrar no Google, na janela do Chrome', (hooks) => login(desktop.api, hooks))) await generateInNotebook({ entered: true });
    return;
  }
  const open = (path, how) => () => desktop.api.shell[how](path).catch((error) => notify(`Não abriu: ${error.message}. O arquivo está em ${path}.`));
  await ask({
    title: 'Os slides do NotebookLM estão prontos',
    body: [
      h('p', {}, done.pptx),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'primary', onclick: open(done.pptx, 'openPath') }, 'Abrir o .pptx'),
        h('button', { type: 'button', onclick: open(done.pdf, 'openPath') }, 'Abrir o .pdf'),
        h('button', { type: 'button', onclick: open(done.pptx, 'showItemInFolder') }, 'Mostrar na pasta')),
      material.asText.length ? h('p', { class: 'hint' }, `Foi como texto, sem o arquivo original: ${material.asText.join(', ')}.`) : null,
    ].filter(Boolean),
    ok: 'Fechar',
  });
}

function adoptStory(deck, origin) {
  remember();
  state.deck = deck;
  state.origin = origin;
  state.approved = false;
  state.slideId = deck.slides[0]?.id ?? null;
  state.part = 0;
  builtFile = null;
  // Data e autor informados pela pessoa valem mais que os inferidos.
  for (const key of ['author', 'date']) {
    if (state.options[key]) deck[key] = state.options[key];
  }
  deck.mode = state.options.mode;
  state.view = 'roteiro';
  render();
  window.scrollTo(0, 0);
}

async function generateWithAi() {
  const deck = await run('Escrevendo a sequência de títulos',
    (hooks) => plan.storyline(ai, state.sources, state.options, hooks));
  if (deck) adoptStory(deck, 'ai');
}

async function generateByRules() {
  const deck = await run('Montando o rascunho', async () => plan.heuristicDeck(state.sources, state.options));
  if (deck) adoptStory(deck, 'rules');
}

/* ---------- Outro chat ---------- */

function parseAnswer(text) {
  const start = text.search(/[{[]/);
  const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (start < 0 || end <= start) throw new Error('não há JSON no texto colado. Copie a resposta inteira do outro chat.');
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error('o JSON colado está incompleto ou com erro. Peça ao outro chat para repetir só o JSON, sem comentários.');
  }
}

function chatPrompt(kind) {
  return kind === 'storyline'
    ? plan.promptStoryline(state.sources, state.options)
    : plan.promptBodies(state.deck, state.sources, state.options);
}

async function copyChatPrompt(panel) {
  const status = panel.querySelector('[data-chat-status]');
  let prompt;
  try {
    prompt = chatPrompt(panel.dataset.chat);
  } catch (error) {
    notify(explain(error));
    return;
  }
  try {
    await navigator.clipboard.writeText(prompt);
    status.textContent = `Pedido copiado (${prompt.length.toLocaleString('pt-BR')} caracteres). Cole no outro chat.`;
  } catch {
    const manual = panel.querySelector('[data-chat-manual]');
    const field = panel.querySelector('[data-chat-prompt]');
    manual.hidden = false;
    field.value = prompt;
    field.select();
    status.textContent = 'O navegador não deixou copiar. O pedido está selecionado abaixo: use Ctrl+C.';
  }
}

function useChatAnswer(panel) {
  const field = panel.querySelector('[data-chat-answer]');
  notify('');
  try {
    const raw = parseAnswer(field.value);
    if (panel.dataset.chat === 'storyline') {
      const deck = plan.normalizeDeck(raw, { ...state.options, answered: true }, state.sources);
      if (!deck?.slides?.length) throw new Error('a resposta não traz nenhum slide.');
      field.value = '';
      adoptStory(deck, 'chat');
    } else {
      const deck = mergeBodies(raw);
      field.value = '';
      adoptBodies(deck);
    }
  } catch (error) {
    notify(explain(error));
  }
}

// O outro chat devolve corpos por id. Título, tipo e ordem ficam como a pessoa aprovou.
function mergeBodies(raw) {
  const answers = Array.isArray(raw) ? raw : raw.slides || [];
  if (!answers.length) throw new Error('a resposta não traz nenhum slide.');
  const byId = new Map(answers.map((slide) => [slide.id, slide]));
  const matched = state.deck.slides.filter((slide) => byId.has(slide.id)).length;
  if (!matched) throw new Error('os identificadores dos slides na resposta não batem com o roteiro aprovado.');
  const merged = {
    ...clone(state.deck),
    slides: state.deck.slides.map((slide) => ({
      ...clone(slide), ...byId.get(slide.id), id: slide.id, type: slide.type, title: slide.title,
    })),
  };
  return plan.normalizeDeck(merged, { ...state.options, answered: [...byId.keys()], ownWho: state.deck.slides.flatMap((s) => (s.steps || []).map((step) => step.who).filter(Boolean)) }, state.sources);
}

/* ---------- Roteiro ---------- */

function renderStory() {
  const slides = state.deck.slides;
  $('story').replaceChildren(...slides.map((slide, index) => storyRow(slide, index, slides.length)));
  const gaps = state.deck.gaps || [];
  $('gaps').hidden = !gaps.length;
  $('gaps-list').replaceChildren(...gaps.map((gap) => h('li', {}, gap)));
  renderApprove();
  autosize($('story'));
}

function storyRow(slide, index, total) {
  const count = h('span', { class: 'hint' });
  const showCount = () => {
    const n = words(slide.title);
    count.textContent = n > TITLE_WORDS ? `${n} palavras; o alvo é até ${TITLE_WORDS}` : '';
  };
  showCount();
  const step = (delta, action) => {
    moveSlide(slide.id, delta);
    focusStory(slide.id, action);
  };
  const title = h('textarea', {
    rows: 1, value: slide.title || '', 'aria-label': `Título do slide ${index + 1}`,
    'aria-keyshortcuts': 'Alt+ArrowUp Alt+ArrowDown', 'data-role': 'title', placeholder: 'Escreva a afirmação deste slide',
    oninput: (event) => edit(`title-${slide.id}`, () => {
      slide.title = event.target.value.replace(/\n/g, ' ');
      if (slide.type === 'cover') state.deck.title = slide.title;
      showCount();
      renderApprove();
    }, { rebuild: false }),
    onkeydown: (event) => {
      if (event.key === 'Enter') event.preventDefault();
      if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        step(event.key === 'ArrowUp' ? -1 : 1, 'title');
      }
    },
  });
  // Com corpo pronto, trocar o tipo perderia o conteúdo; o tipo então só aparece escrito.
  const type = hasBody(slide)
    ? h('span', { class: 'hint' }, TYPES[slide.type] || slide.type)
    : h('select', {
      'aria-label': `Tipo do slide ${index + 1}`,
      onchange: (event) => edit(null, () => { slide.type = event.target.value; }),
    }, Object.entries(TYPES).map(([value, label]) => h('option', { value, selected: value === slide.type }, label)));

  const refs = slide.refs?.length || 0;
  return h('li', { 'data-slide': slide.id },
    h('span', { class: 'order', 'aria-hidden': 'true' }, String(index + 1)),
    title,
    h('div', { class: 'tools' },
      Object.assign(iconButton('up', `Subir slide ${index + 1}`, () => step(-1, 'up'), index === 0), { id: `up-${slide.id}` }),
      Object.assign(iconButton('down', `Descer slide ${index + 1}`, () => step(1, 'down'), index === total - 1), { id: `down-${slide.id}` }),
      iconButton('remove', `Excluir slide ${index + 1}`, () => {
        const next = slides[index + 1] || slides[index - 1];
        deleteSlide(slide.id);
        focusStory(next.id, 'title');
      }, total === 1)),
    h('div', { class: 'meta' },
      type,
      refs > 0 && h('span', { class: 'hint' }, plural(refs, 'trecho de origem', 'trechos de origem')),
      count));
}

function focusStory(id, action) {
  const row = document.querySelector(`#story [data-slide="${CSS.escape(id)}"]`);
  const button = action === 'title' ? null : document.getElementById(`${action}-${id}`);
  (button && !button.disabled ? button : row?.querySelector('[data-role=title]'))?.focus();
}

function addSlide() {
  const slide = { id: newSlideId(), type: 'blocks', title: '', refs: [], notes: '' };
  edit(null, () => {
    const closing = state.deck.slides.findIndex((item) => item.type === 'closing' || item.type === 'appendix');
    state.deck.slides.splice(closing < 0 ? state.deck.slides.length : closing, 0, slide);
  });
  focusStory(slide.id, 'title');
}

function renderApprove() {
  if (!state.deck) return;
  const untitled = state.deck.slides.filter((slide) => !slide.title?.trim()).length;
  const ready = state.approved || state.origin === 'rules';
  $('approve').textContent = state.approved ? 'Ver os slides' : 'Aprovar e montar os slides';
  $('approve').disabled = Boolean(busy) || untitled > 0;
  $('story-add').disabled = Boolean(busy);
  $('approve-hint').textContent = untitled ? `${plural(untitled, 'slide está', 'slides estão')} sem título.`
    : state.origin === 'rules' ? `${DRAFT} Edite os títulos antes de apresentar.${aiStatus === 'absent' ? '' : ' Para títulos escritos a partir do conteúdo, volte ao material e gere com IA.'}`
      : state.approved ? 'O que você muda aqui já vale nos slides.'
        : aiStatus === 'absent' ? 'Sem IA nesta visualização: o conteúdo dos slides vem do outro chat.' : '';
  $('chat-bodies').hidden = ready;
}

async function approve() {
  if (state.approved || state.origin === 'rules') {
    if (!state.approved) {
      remember();
      state.approved = true;
    }
    goTo('slides');
    return;
  }
  if (aiStatus === 'absent') {
    $('chat-bodies').open = true;
    $('chat-bodies').querySelector('[data-chat-copy]').focus();
    return;
  }
  const deck = await run('Escrevendo o conteúdo dos slides',
    (hooks) => plan.bodies(ai, clone(state.deck), state.sources, state.options, hooks));
  if (deck) adoptBodies(deck);
}

function adoptBodies(deck) {
  remember();
  state.deck = deck;
  state.approved = true;
  state.slideId = deck.slides[0]?.id ?? null;
  state.part = 0;
  builtFile = null;
  state.view = 'slides';
  render();
  window.scrollTo(0, 0);
}

/* ---------- Slides: miniaturas e prévia ---------- */

const svgCache = new Map(); // JSON da cena -> SVG, para redesenhar só o que mudou

function sceneSvg(scene, usage) {
  const key = `${usage}${JSON.stringify(scene)}`;
  let svg = svgCache.get(key);
  if (!svg) {
    svg = renderScene(scene, { ...state.options, lang: deckLang() });
    svgCache.set(key, svg);
    if (svgCache.size > 300) svgCache.delete(svgCache.keys().next().value);
  }
  return svg;
}

function position() {
  const index = scenes.findIndex((scene) => scene.slideId === state.slideId);
  if (index < 0) return 0;
  const parts = scenes.filter((scene) => scene.slideId === state.slideId).length;
  state.part = Math.min(state.part, parts - 1);
  return index + state.part;
}

function selectScene(index, { focusThumb = false } = {}) {
  const scene = scenes[Math.max(0, Math.min(scenes.length - 1, index))];
  if (!scene) return;
  const changed = scene.slideId !== state.slideId;
  state.slideId = scene.slideId;
  state.part = scenes.slice(0, scenes.indexOf(scene)).filter((other) => other.slideId === scene.slideId).length;
  if (changed) renderInspector();
  renderSelection();
  if (focusThumb) $('thumbs').querySelector('[aria-current]')?.focus();
  saveSoon();
}

function levelOf(slideId) {
  const levels = findings.filter((finding) => finding.slideId === slideId).map((finding) => finding.level);
  return levels.includes('block') ? 'block' : levels.includes('warn') ? 'warn' : null;
}

function renderDeck() {
  if (!currentSlide()) return;
  state.slideId = currentSlide().id;
  computeScenes();
  const hadFocus = $('thumbs').contains(document.activeElement);
  const seen = new Set();
  $('thumbs').replaceChildren(...scenes.map((scene, index) => {
    const continuation = seen.has(scene.slideId);
    seen.add(scene.slideId);
    const level = continuation ? null : levelOf(scene.slideId);
    const title = slideById(scene.slideId)?.title || 'Sem título';
    const picture = h('span', { class: 'pic', 'aria-hidden': 'true' });
    try {
      picture.append(sceneSvg(scene, 'thumb'));
    } catch (error) {
      console.error(error);
    }
    return h('li', {}, h('button', {
      type: 'button', tabindex: '-1',
      'aria-label': `Slide ${index + 1}${continuation ? ', continuação' : ''}: ${title}${level === 'block' ? '. Impede a exportação' : level === 'warn' ? '. Vale revisar' : ''}`,
      onclick: () => selectScene(index),
    }, h('span', {}, String(index + 1)), picture,
    level && h('span', { class: `flag ${level}` }, level === 'block' ? 'Impede' : 'Revisar')));
  }));
  renderSelection();
  if (hadFocus) $('thumbs').querySelector('[aria-current]')?.focus();
  renderQuality();
  renderExport();
}

function renderSelection() {
  const index = position();
  const preview = $('preview');
  if (layoutError) {
    preview.replaceChildren(h('p', { class: 'broken' }, `Não foi possível montar os slides: ${layoutError.message}. Desfaça a última alteração.`));
  } else if (scenes[index]) {
    try {
      preview.replaceChildren(sceneSvg(scenes[index], 'main'));
    } catch (error) {
      console.error(error);
      preview.replaceChildren(h('p', { class: 'broken' }, 'Não foi possível desenhar a prévia deste slide.'));
    }
  }
  const thumbs = $('thumbs');
  thumbs.querySelectorAll('button').forEach((button, i) => {
    button.tabIndex = i === index ? 0 : -1;
    if (i === index) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
  // Rola só a lista, sem arrastar a página junto.
  const active = thumbs.querySelector('[aria-current]')?.parentElement;
  if (active) {
    const list = thumbs.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.top < list.top || item.bottom > list.bottom) thumbs.scrollTop += item.top - list.top - list.height / 3;
    if (item.left < list.left || item.right > list.right) thumbs.scrollLeft += item.left - list.left - list.width / 3;
  }
  const slides = state.deck.slides;
  const order = slides.findIndex((slide) => slide.id === state.slideId);
  $('slide-position').textContent = `${index + 1} de ${scenes.length}`;
  $('prev-slide').disabled = index === 0;
  $('next-slide').disabled = index >= scenes.length - 1;
  $('move-up').disabled = order <= 0;
  $('move-down').disabled = order >= slides.length - 1;
  $('delete').disabled = slides.length === 1;
}

function onThumbKey(event) {
  const back = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
  const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
  const index = position();
  if (back || forward) {
    event.preventDefault();
    if (event.altKey) moveSlide(state.slideId, back ? -1 : 1);
    else selectScene(index + (back ? -1 : 1), { focusThumb: true });
  } else if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    selectScene(event.key === 'Home' ? 0 : scenes.length - 1, { focusThumb: true });
  } else if (event.key === 'Delete') {
    event.preventDefault();
    deleteSlide(state.slideId);
  }
}

/* ---------- Slides: edição por campos ---------- */

function field(label, value, onInput, { rows = 0, type = 'text', key, hint } = {}) {
  const slide = currentSlide();
  const props = {
    value: value ?? '',
    oninput: (event) => edit(`${key || label}-${slide.id}`, () => onInput(event.target.value), { rebuild: false }),
  };
  return h('label', {}, label, hint && h('span', { class: 'hint' }, ` ${hint}`),
    rows ? h('textarea', { ...props, rows }) : h('input', { ...props, type }));
}

function choice(label, value, options, onChange) {
  return h('label', {}, label, h('select', { onchange: (event) => edit(null, () => onChange(event.target.value)) },
    options.map(([option, text]) => h('option', { value: option, selected: option === (value ?? '') }, text))));
}

// Excluída uma ideia, os desenhos escolhidos continuam com as outras.
function dropIcon(index) {
  const { visual } = currentSlide();
  if (!visual?.icons) return;
  visual.icons = Object.fromEntries(Object.entries(visual.icons).filter(([i]) => Number(i) !== index).map(([i, id]) => [Number(i) > index ? i - 1 : i, id]));
}

// Lista editável de itens. fields(item, index) devolve os campos de cada um.
function listEditor(legend, items, { fields, create, addLabel }) {
  return h('fieldset', {},
    h('legend', {}, legend),
    items.map((item, index) => h('div', { class: 'item' },
      h('div', {}, fields(item, index)),
      iconButton('remove', `Excluir item ${index + 1} de ${legend.toLowerCase()}`, () => edit(null, () => { items.splice(index, 1); dropIcon(index); })))),
    h('div', {}, h('button', { type: 'button', onclick: () => edit(null, () => items.push(create())) }, addLabel)));
}

const labelledFields = (item, index, name) => [
  field(`Rótulo ${index + 1}`, item.label, (value) => { item.label = value; }, { key: `${name}-label-${index}` }),
  field('Texto', item.text, (value) => { item.text = value; }, { rows: 2, key: `${name}-text-${index}` }),
];

function renderInspector() {
  const slide = currentSlide();
  if (!slide) return;
  const parts = [h('p', { class: 'hint' }, TYPES[slide.type] || slide.type)];
  parts.push(field('Título', slide.title, (value) => {
    slide.title = value.replace(/\n/g, ' ');
    if (slide.type === 'cover') state.deck.title = slide.title;
  }, { rows: 3, key: 'title' }));

  if (slide.type === 'cover') {
    parts.push(field('Subtítulo', state.deck.subtitle, (value) => { state.deck.subtitle = value; }, { rows: 2 }));
    for (const [key, label] of [['author', 'Autor'], ['date', 'Data']]) {
      parts.push(field(label, state.deck[key], (value) => {
        state.deck[key] = state.options[key] = value;
        fillOptions();
      }));
    }
  }
  if (slide.kicker !== undefined && slide.kicker !== null) {
    parts.push(field('Linha acima do título', slide.kicker, (value) => { slide.kicker = value; }));
  }
  const lists = {
    summary: ['bullets'], agenda: ['bullets'], closing: ['bullets'], kpi: ['kpis'],
    comparison: ['columns'], process: ['steps'], blocks: ['blocks'],
  };
  // Mostra as listas que o slide já tem e, se estiver vazio, a que o tipo dele pede.
  const present = ['bullets', 'blocks', 'steps', 'columns', 'kpis'].filter((key) => slide[key]?.length);
  const wanted = hasBody(slide) ? present : [...new Set([...present, ...(lists[slide.type] || [])])];
  for (const key of wanted) parts.push(bodyList(slide, key));
  if (slide.chart) parts.push(chartEditor(slide.chart));
  if (slide.table) parts.push(tableEditor(slide.table));
  if (['chart', 'table', 'kpi', 'comparison'].includes(slide.type) || slide.takeaway) {
    parts.push(field('Leitura do dado', slide.takeaway, (value) => { slide.takeaway = value; }, { rows: 2 }));
  }
  if (slide.type === 'closing' || slide.nextStep) {
    parts.push(field('Próximo passo', slide.nextStep, (value) => { slide.nextStep = value; }, { rows: 2 }));
  }
  const figure = figureEditor(slide);
  if (figure) parts.push(figure);
  const solved = calcEditor(slide);
  if (solved) parts.push(solved);
  parts.push(mediaEditor(slide));
  $('panel-edit').replaceChildren(...parts);
  autosize($('panel-edit'));
  $('notes').value = slide.notes || '';
  renderOrigin(slide);
}

function bodyList(slide, key) {
  slide[key] ||= [];
  const items = slide[key];
  switch (key) {
    case 'bullets':
      return listEditor('Tópicos', items, {
        fields: (item, index) => [field(`Tópico ${index + 1}`, item, (value) => { items[index] = value; }, { rows: 2, key: `bullet-${index}` })],
        create: () => '', addLabel: 'Adicionar tópico',
      });
    case 'blocks':
      return listEditor('Blocos', items, {
        fields: (item, index) => {
          const role = currentSlide()?.visual?.form === 'contraste' && ['Conceito', 'É', 'Não é', 'O que decide'][index];
          return [role ? h('p', { class: 'hint' }, `Função na figura: ${role}`) : null, ...labelledFields(item, index, 'block')];
        },
        create: () => ({ label: '', text: '' }), addLabel: 'Adicionar bloco',
      });
    case 'steps':
      return listEditor('Etapas', items, {
        fields: (item, index) => [...labelledFields(item, index, 'step'),
          field('Quem faz', item.who || '', (value) => { if (value.trim()) item.who = value; else delete item.who; }, { key: `step-who-${index}`, hint: '(área ou papel; em todas as etapas, vira raias)' })],
        create: () => ({ label: '', text: '' }), addLabel: 'Adicionar etapa',
      });
    case 'columns':
      return listEditor('Colunas', items, {
        fields: (item, index) => [
          field(`Título da coluna ${index + 1}`, item.title, (value) => { item.title = value; }, { key: `column-title-${index}` }),
          field('Itens', (item.items || []).join('\n'), (value) => {
            item.items = value.split('\n').map((line) => line.trim()).filter(Boolean);
          }, { rows: 4, key: `column-items-${index}`, hint: '(um por linha)' }),
        ],
        create: () => ({ title: '', items: [] }), addLabel: 'Adicionar coluna',
      });
    default:
      return listEditor('Números', items, {
        fields: (item, index) => [
          field(`Número ${index + 1}`, item.value, (value) => { item.value = value; }, { key: `kpi-value-${index}` }),
          field('O que ele mede', item.label, (value) => { item.label = value; }, { key: `kpi-label-${index}` }),
          field('Contexto', item.context, (value) => { item.context = value; }, { rows: 2, key: `kpi-context-${index}` }),
        ],
        create: () => ({ value: '', label: '', context: '' }), addLabel: 'Adicionar número',
      });
  }
}

function findBlock(id) {
  for (const source of state.sources) {
    const block = source.blocks.find((item) => item.id === id);
    if (block) return { source, block };
  }
  return null;
}

const isNumeric = (column) => ['number', 'percent', 'currency'].includes(column.type);

function checkList(legend, columns, chosen, onChange) {
  return h('div', { role: 'group', 'aria-label': legend, class: 'checks' },
    h('span', { class: 'hint' }, legend),
    columns.map((column) => h('label', { class: 'check' },
      h('input', {
        type: 'checkbox', checked: chosen.includes(column.name),
        onchange: (event) => edit(null, () => onChange(event.target.checked
          ? columns.map((item) => item.name).filter((name) => name === column.name || chosen.includes(name))
          : chosen.filter((name) => name !== column.name))),
      }), column.name)));
}

function filterNote(spec) {
  if (!spec.filter?.length) return null;
  const text = spec.filter.map((rule) => `${rule.column} ${rule.op} ${rule.value}`).join('; ');
  return h('p', { class: 'hint' }, `Filtro: ${text}. `,
    h('button', { type: 'button', class: 'quiet', onclick: () => edit(null, () => { delete spec.filter; }) }, 'Retirar filtro'));
}

const setOrDelete = (object, key, value) => {
  if (value === '' || value === null || Number.isNaN(value)) delete object[key];
  else object[key] = value;
};
const SORTS = [['', 'Como está na fonte'], ['desc', 'Maior para o menor'], ['asc', 'Menor para o maior']];

function chartEditor(chart) {
  const found = findBlock(chart.tableRef);
  const columns = found?.block.table?.columns || [];
  return h('fieldset', {},
    h('legend', {}, 'Gráfico'),
    h('p', { class: 'hint' }, found
      ? `Os valores vêm de ${found.source.name}, ${found.block.loc}. Para mudá-los, corrija o arquivo.`
      : 'A tabela de origem não está entre os arquivos.'),
    choice('Forma', chart.kind, Object.entries(CHART_KINDS), (value) => { chart.kind = value; }),
    columns.length > 0 && choice('Categorias', chart.category, columns.map((column) => [column.name, column.name]), (value) => {
      chart.category = value;
      delete chart.highlight;
    }),
    columns.length > 0 && checkList('Valores', columns.filter(isNumeric), chart.series || [], (value) => { chart.series = value; }),
    filterNote(chart),
    choice('Ordem', chart.sort === 'none' ? '' : chart.sort, SORTS, (value) => { chart.sort = value || 'none'; }),
    field('Mostrar só os primeiros', chart.top, (value) => setOrDelete(chart, 'top', value === '' ? '' : Math.max(1, Math.round(Number(value)))), { type: 'number', key: 'chart-top' }),
    field('Destaque', chart.highlight, (value) => setOrDelete(chart, 'highlight', value), { key: 'chart-highlight', hint: '(nome da categoria ou série; várias, separe por ponto e vírgula)' }),
    field('Anotação', chart.annotation, (value) => setOrDelete(chart, 'annotation', value), { rows: 2, key: 'chart-annotation' }));
}

function tableEditor(table) {
  if (!table.tableRef) {
    const toText = (cells) => cells.join(' | ');
    const toCells = (line) => line.split('|').map((cell) => cell.trim());
    return h('fieldset', {},
      h('legend', {}, 'Tabela'),
      field('Cabeçalho', toText(table.header || []), (value) => { table.header = toCells(value); }, { key: 'table-header', hint: '(separe com |)' }),
      field('Linhas', (table.rows || []).map(toText).join('\n'), (value) => {
        table.rows = value.split('\n').filter((line) => line.trim()).map(toCells);
      }, { rows: 6, key: 'table-rows', hint: '(uma por linha, separe com |)' }));
  }
  const found = findBlock(table.tableRef);
  const columns = found?.block.table?.columns || [];
  return h('fieldset', {},
    h('legend', {}, 'Tabela'),
    h('p', { class: 'hint' }, found
      ? `Os valores vêm de ${found.source.name}, ${found.block.loc}. Para mudá-los, corrija o arquivo.`
      : 'A tabela de origem não está entre os arquivos.'),
    columns.length > 0 && checkList('Colunas', columns, table.columns || [], (value) => { table.columns = value; }),
    filterNote(table),
    columns.length > 0 && choice('Ordenar por', table.sortBy, [['', 'Como está na fonte'], ...columns.map((column) => [column.name, column.name])],
      (value) => {
        setOrDelete(table, 'sortBy', value);
        if (value) table.sort ||= 'desc';
      }),
    table.sortBy && choice('Ordem', table.sort, SORTS.slice(1), (value) => { table.sort = value; }),
    field('Mostrar só as primeiras linhas', table.top, (value) => setOrDelete(table, 'top', value === '' ? '' : Math.max(1, Math.round(Number(value)))), { type: 'number', key: 'table-top' }),
    field('Linha em destaque', table.highlight, (value) => setOrDelete(table, 'highlight', value), { key: 'table-highlight' }));
}

/* ---------- Slides: origem e qualidade ---------- */

function excerpt(block) {
  const text = block.type === 'table'
    ? `${tableName(block)}: ${block.table.columns.map((column) => column.name).join(', ')}`
    : block.type === 'list' ? (block.items || []).join('; ') : block.text || '';
  return text.length > 280 ? `${text.slice(0, 277)}...` : text;
}

function renderOrigin(slide) {
  const refs = [...new Set([...(slide.refs || []), slide.chart?.tableRef, slide.table?.tableRef].filter(Boolean))];
  const items = refs.map((ref) => {
    const found = findBlock(ref);
    if (!found) return h('div', { class: 'origin' }, h('p', { class: 'warning' }, `O trecho ${ref} não está mais entre os arquivos.`));
    return h('div', { class: 'origin' },
      h('b', {}, found.source.name), h('small', {}, found.block.loc), h('p', {}, excerpt(found.block)));
  });
  const calcs = (slide.calc || []).map((calc) => h('div', { class: 'origin' },
    h('b', {}, `Conta: ${calc.text}`), h('small', {}, calc.expr), calc.note && h('p', {}, calc.note)));
  $('panel-origin').replaceChildren(...(items.length || calcs.length ? [...items, ...calcs]
    : [h('p', { class: 'hint' }, 'Este slide não aponta para nenhum trecho dos arquivos.')]));
}

const blockers = () => findings.filter((finding) => finding.level === 'block');
const LEVELS = { block: 'Impede a exportação', warn: 'Vale revisar', report: 'Registro' };

function slideHeading(slideId) {
  const index = scenes.findIndex((scene) => scene.slideId === slideId);
  return index < 0 ? 'Apresentação inteira' : `${index + 1}. ${slideById(slideId)?.title || 'Sem título'}`;
}

function renderQuality() {
  const blocking = blockers().length;
  $('tab-quality').textContent = findings.length ? `Qualidade (${findings.length})` : 'Qualidade';
  const weight = { block: 0, warn: 1, report: 2 };
  const order = [...state.deck.slides.map((slide) => slide.id), undefined];
  const groups = order.map((id) => [id, findings
    .filter((finding) => (slideById(finding.slideId) ? finding.slideId : undefined) === id)
    .sort((a, b) => weight[a.level] - weight[b.level])]).filter(([, list]) => list.length);
  const summary = !findings.length ? 'Nenhum ponto a corrigir.'
    : blocking ? `${plural(blocking, 'ponto impede', 'pontos impedem')} a exportação. Os demais são para você avaliar.`
      : 'Nada impede a exportação. Os pontos abaixo são para você avaliar.';
  $('panel-quality').replaceChildren(
    h('p', {}, summary),
    h('div', { class: 'issues' }, groups.map(([id, list]) => h('section', {},
      h('h3', {}, slideHeading(id)),
      h('ul', {}, list.map((finding) => h('li', {}, h('button', {
        type: 'button', class: finding.level,
        onclick: () => {
          if (!id) return;
          selectScene(scenes.findIndex((scene) => scene.slideId === id));
          if (matchMedia('(max-width: 1279px)').matches) $('preview').scrollIntoView({ block: 'center' });
        },
      }, h('small', {}, finding.kind === 'gap' ? 'O que falta nos arquivos' : `${LEVELS[finding.level]} (${finding.rule})`), finding.msg))))))));
}

function showTab(name, { focus = false } = {}) {
  for (const tab of document.querySelectorAll('[role=tab]')) {
    const active = tab.id === `tab-${name}`;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !active;
    if (active && focus) tab.focus();
  }
}

/* ---------- Ajuste por IA ---------- */

async function requestRevision(event) {
  event.preventDefault();
  const request = $('revise-text').value.trim();
  if (!request) {
    $('revise-text').focus();
    return;
  }
  const slideId = state.slideId;
  const lost = [];
  const revised = await run('Refazendo este slide', ({ signal, onProgress }) => plan.reviseSlide(
    { json: (prompt, options = {}) => ai.json(prompt, { signal, ...options }) },
    clone(state.deck), slideId, request, state.sources, state.options, { signal, onProgress, onGap: (text) => lost.push(text) },
  ));
  const index = state.deck.slides.findIndex((slide) => slide.id === slideId);
  if (!revised || index < 0) return;
  $('revise-text').value = '';
  state.slideId = slideId;
  const { media } = state.deck.slides[index];
  edit(null, () => { if (lost.length) state.deck.gaps = [...(state.deck.gaps || []), ...lost]; state.deck.slides[index] = { ...revised, id: slideId, ...(media ? { media } : {}) }; });
}

/* ---------- Exportação ---------- */

function renderExport() {
  const blocking = blockers().length;
  $('export').disabled = Boolean(busy || layoutError || blocking);
  $('watch').disabled = Boolean(busy || layoutError);
  $('deck-motion').value = motionOf();
  $('deck-figures').value = state.options.figures;
  const pauses = layoutError ? 0 : recallPlan(scenes, state.deck).length;
  $('deck-recall').checked = Boolean(state.options.recall && pauses);
  $('deck-recall').disabled = !pauses;
  $('deck-recall-text').textContent = pauses ? `Incluir pausas para lembrar no .pptx (mais ${pauses * 2} slides)` : 'Incluir pausas para lembrar no .pptx (não cabem nesta apresentação)';
  $('export-anyway').hidden = !blocking || Boolean(layoutError);
  $('export-anyway').disabled = Boolean(busy);
  $('save-again').hidden = !builtFile;
  $('export-status').textContent = layoutError ? 'Os slides não puderam ser montados.'
    : blocking ? `${plural(blocking, 'ponto impede', 'pontos impedem')} a exportação.` : '';
}

function fileName() {
  const base = (state.deck.title || state.deck.slides[0]?.title || 'apresentacao')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '');
  return `${base || 'apresentacao'}.pptx`;
}

// Ao vivo pede uma ideia por clique; documento é lido, e só a passagem entre slides se anima.
const motionOf = () => state.options.motion || ((state.options.mode || state.deck?.mode) === 'live' ? 'desenho' : 'fade');

/* ---------- Filme ---------- */

async function watchFilm(slideId = null) {
  clearTimeout(layoutTimer);
  renderDeck();
  if (layoutError) return;
  const { openCinema } = await import('./cinema.js');
  const media = new Map();
  await Promise.all(state.deck.slides.map(async (slide) => {
    const item = mediaFiles.get(slide.media?.id);
    if (!item) return;
    const video = item.kind === 'video';
    const el = document.createElement(video ? 'video' : 'img');
    if (video) Object.assign(el, { muted: true, loop: true, playsInline: true, preload: 'auto' });
    el.src = item.url;
    await (video ? new Promise((resolve) => { el.onloadeddata = el.onerror = resolve; setTimeout(resolve, 8000); }) : el.decode().catch(() => {}));
    media.set(slide.id, { kind: item.kind, el, tones: item.tones });
  }));
  await openCinema({
    slideId, deck: clone(state.deck), sources: state.sources, options: { ...state.options }, media, prefs: { ...state.film }, fileName: fileName(),
    setPrefs: (prefs) => { state.film = { ...prefs }; saveSoon(); },
    save: (blob, filename) => deliver(blob, filename, 'Use "Salvar o vídeo pronto" para tentar de novo.'),
  });
}

async function exportDeck() {
  clearTimeout(layoutTimer);
  renderDeck(); // garante que o arquivo saia do que está na tela, inclusive da última tecla
  const result = await run('Montando o arquivo .pptx', async ({ onProgress }) => {
    await document.fonts?.ready;
    const pages = state.options.recall ? withRecalls(scenes, state.deck, getTheme(state.options.theme)) : scenes;
    const blob = await buildPptx(pages, state.deck, { ...state.options, motion: motionOf(), media: mediaFiles });
    onProgress('Conferindo a estrutura do arquivo');
    return { blob, problems: await auditPptx(blob) };
  });
  if (!result) return;
  if (result.problems.length) {
    const accepted = await ask({
      title: 'O arquivo saiu com defeito de estrutura',
      body: [
        h('p', {}, 'O PowerPoint pode pedir para reparar a apresentação ao abrir.'),
        h('ul', {}, result.problems.map((problem) => h('li', {}, typeof problem === 'string' ? problem : problem.msg || JSON.stringify(problem)))),
      ],
      ok: 'Salvar mesmo assim',
    });
    if (!accepted) return;
  }
  builtFile = { blob: result.blob, filename: fileName() };
  renderExport();
  await saveFile();
}

async function exportAnyway() {
  const open = blockers();
  const accepted = await ask({
    title: `Exportar com ${plural(open.length, 'ponto sem resolver', 'pontos sem resolver')}`,
    body: [
      h('p', {}, 'O arquivo sairá como está na prévia. Confira estes pontos antes de circular:'),
      h('ul', {}, open.map((finding) => h('li', {}, `${slideHeading(finding.slideId)}: ${finding.msg}`))),
    ],
    ok: 'Exportar assim',
  });
  if (accepted) await exportDeck();
}

function reportSaved(message) {
  const open = blockers().length;
  $('export-status').textContent = open ? `${message} ${plural(open, 'ponto ficou aberto', 'pontos ficaram abertos')}.` : message;
}

/** Entrega o arquivo à pessoa; devolve a frase que diz o que aconteceu. */
async function deliver(blob, filename, retry = 'Use "Salvar arquivo" para tentar de novo.') {
  if (!inArtifact) {
    const url = URL.createObjectURL(blob);
    h('a', { href: url, download: filename }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return 'Arquivo gerado.';
  }
  const downloads = await downloadsPromise;
  if (!downloads) throw new Error('esta visualização não permite baixar arquivos. Abra a página na sua conta do claude.ai.');
  try {
    await downloads.save({ filename, data: blob });
  } catch (error) {
    console.warn(error);
    throw new Error(`o arquivo está pronto, mas o download não foi concluído. ${retry}`);
  }
  return 'Arquivo salvo.';
}

async function saveFile() {
  if (!builtFile) return;
  const { blob, filename } = builtFile;
  const said = inArtifact ? await run('Entregando o arquivo', () => deliver(blob, filename)) : await deliver(blob, filename);
  if (said) reportSaved(said);
}

/* ---------- Começar de novo ---------- */

async function resetAll() {
  const accepted = await ask({
    title: 'Começar de novo?',
    body: [h('p', {}, 'Os arquivos lidos, o roteiro e os slides saem deste navegador. As opções de tema e autor ficam.')],
    ok: 'Apagar e começar',
  });
  if (!accepted) return;
  const { theme, author, mode } = state.options;
  Object.assign(state, {
    sources: [], deck: null, origin: null, approved: false, view: 'material', slideId: null, part: 0,
    options: { ...state.options, structure: 'auto', audience: '', objective: '', instructions: '', slideCount: null, date: '', thanks: false, theme, author, mode },
  });
  past = [];
  future = [];
  builtFile = null;
  sourcesDirty = true;
  originals.clear();
  svgCache.clear();
  notify('');
  try {
    await store.clear();
  } catch { /* nada guardado para apagar */ }
  fillOptions();
  render();
}

/* ---------- Eventos ---------- */

function bind() {
  const input = $('file-input');
  input.accept = Array.isArray(ACCEPT) ? ACCEPT.join(',') : ACCEPT;
  input.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    addFiles(files);
  });
  $('use-example').addEventListener('click', useExample);
  $('dropzone').addEventListener('click', () => { if (!busy) input.click(); });

  let depth = 0;
  const carriesFiles = (event) => [...(event.dataTransfer?.types || [])].includes('Files');
  const highlight = (on) => document.body.classList.toggle('dragging', on);
  addEventListener('dragenter', (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth += 1;
    highlight(true);
  });
  addEventListener('dragover', (event) => { if (carriesFiles(event)) event.preventDefault(); });
  addEventListener('dragleave', (event) => {
    if (!carriesFiles(event)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) highlight(false);
  });
  addEventListener('drop', (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth = 0;
    highlight(false);
    addFiles(event.dataTransfer.files);
  });

  $('options').addEventListener('input', onOptionInput);
  $('options').addEventListener('change', onOptionInput);
  $('options').addEventListener('submit', (event) => event.preventDefault());
  $('generate-ai').addEventListener('click', generateWithAi);
  $('generate-rules').addEventListener('click', generateByRules);
  $('notebook').addEventListener('click', () => generateInNotebook());
  for (const panel of document.querySelectorAll('[data-chat]')) {
    panel.querySelector('[data-chat-copy]').addEventListener('click', () => copyChatPrompt(panel));
    panel.querySelector('[data-chat-use]').addEventListener('click', () => useChatAnswer(panel));
  }

  for (const button of document.querySelectorAll('[data-goto]')) button.addEventListener('click', () => goTo(button.dataset.goto));
  for (const id of ['story', 'panel-edit']) {
    $(id).addEventListener('input', (event) => { if (event.target.tagName === 'TEXTAREA') autosize(event.target.parentElement); });
  }
  $('undo').addEventListener('click', () => travel(past, future));
  $('redo').addEventListener('click', () => travel(future, past));
  $('reset').addEventListener('click', resetAll);
  $('stop').addEventListener('click', () => busy?.abort());
  $('notice-close').addEventListener('click', () => notify(''));
  $('dialog-ok').addEventListener('click', () => $('dialog').close('ok'));
  $('dialog-cancel').addEventListener('click', () => $('dialog').close(''));

  $('story-add').addEventListener('click', addSlide);
  $('approve').addEventListener('click', approve);

  $('deck-mode').addEventListener('change', (event) => setOption('mode', event.target.value));
  $('deck-theme').addEventListener('change', (event) => setOption('theme', event.target.value));
  $('thumbs').addEventListener('keydown', onThumbKey);
  $('prev-slide').addEventListener('click', () => selectScene(position() - 1));
  $('next-slide').addEventListener('click', () => selectScene(position() + 1));
  $('move-up').addEventListener('click', () => moveSlide(state.slideId, -1));
  $('move-down').addEventListener('click', () => moveSlide(state.slideId, 1));
  $('duplicate').addEventListener('click', () => duplicateSlide(state.slideId));
  $('delete').addEventListener('click', () => deleteSlide(state.slideId));
  $('notes').addEventListener('input', (event) => {
    const slide = currentSlide();
    edit(`notes-${slide.id}`, () => { slide.notes = event.target.value; }, { rebuild: false });
  });
  $('revise').addEventListener('submit', requestRevision);
  const movements = (entry) => Object.entries(MOTIONS).filter(([id, m]) => id !== 'none' && Boolean(m.entry) === entry).map(([id, m]) => h('option', { value: id }, m.name));
  $('deck-motion').replaceChildren(h('option', { value: 'none' }, MOTIONS.none.name),
    h('optgroup', { label: 'Só entre slides' }, movements(false)), h('optgroup', { label: 'Uma ideia por clique' }, movements(true)));
  $('deck-motion').addEventListener('change', (event) => setOption('motion', event.target.value));
  $('deck-figures').addEventListener('change', (event) => setOption('figures', event.target.value));
  $('deck-recall').addEventListener('change', (event) => setOption('recall', event.target.checked));
  $('see-slide').addEventListener('click', () => watchFilm(state.slideId));
  $('watch').addEventListener('click', () => watchFilm());
  $('export').addEventListener('click', exportDeck);
  $('export-anyway').addEventListener('click', exportAnyway);
  $('save-again').addEventListener('click', saveFile);

  const tabs = ['edit', 'quality', 'origin'];
  for (const name of tabs) {
    $(`tab-${name}`).addEventListener('click', () => showTab(name));
    $(`tab-${name}`).addEventListener('keydown', (event) => {
      const delta = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (delta) showTab(tabs[(tabs.indexOf(name) + delta + tabs.length) % tabs.length], { focus: true });
    });
  }

  addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
    // Dentro de um campo vale o desfazer do próprio navegador.
    if (event.target.closest?.('input, textarea, select, dialog')) return;
    event.preventDefault();
    if (event.shiftKey) travel(future, past);
    else travel(past, future);
  });
  addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
}

/* ---------- Início ---------- */

let started = false;
async function start(live) {
  if (started) return;
  started = true;
  await restore(live);
  if (state.view === 'slides' && !(state.deck && state.approved)) state.view = 'material';
  if (state.view === 'roteiro' && !state.deck) state.view = 'material';
  fillOptions();
  render();
  // As larguras mudam quando as fontes terminam de carregar.
  document.fonts?.ready.then(() => { if (state.view === 'slides') renderDeck(); });
}

buildThemes();
bind();
$('revise').hidden = aiStatus === 'absent';
renderGenerate();

const hot = window.claude?.hot;
hot?.snapshot?.(() => clone(workState()));
if (typeof hot?.ready === 'function') {
  hot.ready(start);
  setTimeout(start, 1500, hot.data); // se o aviso não vier, abre assim mesmo
} else {
  start(hot?.data);
}
