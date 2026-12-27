// A sala de cinema: assiste ao filme, conduz a apresentação parada a parada e grava o vídeo.
import { prepareFilm, shotAt, teaches, STYLES, CUTS } from './film.js';
import { renderScore } from './score.js';
import { recordFilm, videoSupport, weightOf } from './video.js';

const $ = (id) => document.getElementById(id);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

let session = null;

/** opts: { deck, sources, options, prefs, setPrefs, media: Map, fileName, save(blob, filename) -> Promise<string> } */
export async function openCinema(opts) {
  const dialog = $('cinema');
  const canvas = $('cinema-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const status = (text) => { $('cinema-status').textContent = text; };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const me = { film: null, score: null, t: 0, playing: false, stop: null, closed: false, recording: null, build: 0, ready: null };
  session = me;
  const prefs = opts.prefs;
  let audio = null;
  let source = null;
  let origin = 0;       // instante do relógio em que t = 0
  let slow = 0;
  let scale = 1;
  let idle = 0;
  let composing = null;
  let composer = null;

  // A escolha da pessoa vale em todo estilo; sem escolha, vale o padrão do estilo.
  const lesson = () => prefs.cut === 'completo' && (prefs.lesson ?? teaches(prefs.style));
  const say = (id, text) => { $(id).textContent = text; };
  const now = () => (source ? audio.currentTime : performance.now() / 1000);

  function size() {
    const box = $('cinema-screen').getBoundingClientRect();
    const width = Math.max(320, Math.min(1920, Math.round(Math.min(box.width, (box.height * 16) / 9) * Math.min(2, devicePixelRatio) * scale)));
    const even = width - (width % 2);
    if (Math.abs(canvas.width - even) > 2) { canvas.width = even; canvas.height = Math.round((even * 9) / 16); }
  }

  function paint(ambient = me.t) {
    if (!me.film) return;
    // Parado, todo número aparece no valor final, nunca no meio da contagem.
    me.film.settled = !me.playing;
    me.film.draw(ctx, me.t, ambient);
    const shot = shotAt(me.film, me.t);
    $('cinema-seek').value = String(me.t);
    say('cinema-time', `${clock(me.t)} de ${clock(me.film.duration)}`);
    const label = shot.slide?.title || (shot.ask ? 'Pausa para lembrar: o que falta aqui?' : 'Fontes');
    if (canvas.getAttribute('aria-label') !== label) canvas.setAttribute('aria-label', label);
    for (const s of me.film.shots) {
      const el = s.media?.kind === 'video' ? s.media.el : null;
      if (!el) continue;
      if (s === shot && (me.playing || me.stop)) { if (el.paused) el.play().catch(() => {}); } else if (!el.paused) el.pause();
    }
  }

  /** Antes do play, a tela mostra o quadro do título, não o preto da abertura. */
  function cover() {
    me.t = me.film.shots[0].end - 0.3;
    paint();
    me.t = 0;
    $('cinema-seek').value = '0';
    say('cinema-time', `0:00 de ${clock(me.film.duration)}`);
  }

  function silence() {
    if (!source) return;
    source.onended = null;
    try { source.stop(); } catch { /* já parou */ }
    source = null;
  }

  function startClock() {
    silence();
    if (prefs.sound && !prefs.conduct && me.score) {
      audio ||= new AudioContext();
      audio.resume?.();
      source = audio.createBufferSource();
      source.buffer = me.score;
      source.connect(audio.destination);
      source.start(0, me.t);
      origin = audio.currentTime - me.t;
    } else origin = performance.now() / 1000 - me.t;
  }

  function render() {
    const running = me.playing;
    say('cinema-play', prefs.conduct ? (me.stop || running ? 'Avançar' : 'Começar') : running ? 'Pausar' : 'Assistir');
    $('cinema-sound').checked = prefs.sound && !prefs.conduct;
    $('cinema-sound').disabled = prefs.conduct;
    $('cinema-conduct').checked = prefs.conduct;
    $('cinema-style').value = prefs.style;
    $('cinema-cut').value = prefs.cut;
    $('cinema-size').value = prefs.size;
    $('cinema-lesson').checked = lesson();
    const recording = Boolean(me.recording);
    for (const id of ['cinema-play', 'cinema-prev', 'cinema-next', 'cinema-seek', 'cinema-style', 'cinema-cut', 'cinema-conduct', 'cinema-size', 'cinema-save', 'cinema-lesson']) $(id).disabled = recording || !me.film;
    if (prefs.cut !== 'completo') $('cinema-lesson').disabled = true;
    if (!me.canRecord) $('cinema-save').disabled = true;
    $('cinema-cancel').hidden = !recording;
    say('cinema-save', me.pending && !recording ? 'Salvar o vídeo pronto' : 'Gravar vídeo .mp4');
    dialog.classList.toggle('running', running || Boolean(me.stop));
  }

  function halt() {
    me.playing = false;
    me.stop = null;
    silence();
    render();
    paint();
  }

  async function play() {
    if (!me.film || me.recording) return;
    if (me.t >= me.film.duration - 0.05) me.t = 0;
    if (prefs.sound && !prefs.conduct) {
      // O contexto de áudio precisa nascer dentro do clique.
      audio ||= new AudioContext();
      audio.resume?.();
      if (!me.score) join();
    }
    me.playing = true;
    me.stop = null;
    startClock();
    render();
  }

  const stopAfter = (t) => me.film.stops.find((s) => s.t > t + 0.05);
  function advance() {
    if (!me.film || me.recording) return;
    if (me.playing) {
      // Clique antes do fim da entrada: completa a entrada na hora.
      const next = stopAfter(me.t);
      if (next) { me.t = next.t; hold(next); }
      return;
    }
    if (me.stop?.skip) me.t = me.stop.skip; // na pausa, o clique já traz a resposta
    if (!stopAfter(me.t)) { if (me.t > me.film.duration - 3) return; me.t = me.t || 0; }
    play();
  }
  function hold(stop) {
    me.playing = false;
    me.stop = { ...stop, since: performance.now() / 1000 };
    silence();
    render();
  }
  function step(way) {
    if (!me.film || me.recording) return;
    const { film } = me;
    if (prefs.conduct && way > 0) { advance(); return; }
    if (prefs.conduct) {
      const before = film.stops.findLast((s) => s.t < me.t - 0.05);
      me.t = before ? before.t : 0;
      if (before) hold(before); else halt();
      paint();
      return;
    }
    const shot = shotAt(film, me.t);
    const target = film.shots[shot.index + (way > 0 ? 1 : me.t - shot.start > 1.5 ? 0 : -1)];
    me.t = target ? target.start : way > 0 ? film.duration - 0.01 : 0;
    if (me.playing) startClock();
    paint();
  }

  /** O filme não espera a trilha: ela entra no ponto certo quando fica pronta. */
  async function join() {
    const { film } = me;
    status('Compondo a trilha. O filme já pode começar, e o som entra em instantes.');
    await compose();
    if (me.closed || film !== me.film || me.recording) return;
    if (me.score) status(summary());
    if (me.playing) startClock();
  }

  const summary = () => `${me.film.shots.length} planos.${me.canRecord ? ` O vídeo terá perto de ${weightOf(me.film.duration, prefs.size)} MB.` : ''}${calm ? ' Seu aparelho pede menos movimento: a câmera fica parada.' : ''}${me.film.missed.length ? ` ${me.film.missed.length === 1 ? 'Uma figura não coube' : `${me.film.missed.length} figuras não couberam`} na letra do filme e ${me.film.missed.length === 1 ? 'mudou' : 'mudaram'} de forma: ${me.film.missed.map((t) => `"${t.length > 40 ? `${t.slice(0, 38).trimEnd()}…` : t}"`).slice(0, 2).join(', ')}${me.film.missed.length > 2 ? ' e outras' : ''}. Encurte as frases.` : ''}`;

  function compose() {
    const film = me.film;
    if (!composing) composer = new AbortController();
    composing ||= renderScore(film, { signal: composer.signal }).then((score) => { if (film === me.film) me.score = score; }, (error) => {
      if (error.name === 'AbortError') return;
      console.warn(error);
      status('A trilha não pôde ser composta neste navegador. O filme segue sem som.');
      prefs.sound = false;
      render();
    }).finally(() => { if (film === me.film) composing = null; });
    return composing;
  }

  async function build() {
    const number = me.build += 1;
    halt();
    me.film = null;
    me.score = null;
    me.pending = null;
    composer?.abort();
    composing = null;
    render();
    status('Preparando o filme.');
    try {
      const film = await prepareFilm(opts.deck, opts.sources, opts.options, { style: prefs.style, cut: prefs.cut, media: opts.media, still: calm, lesson: lesson() });
      if (me.closed || number !== me.build) return;
      me.film = film;
      me.t = 0;
      $('cinema-seek').max = String(film.duration);
      size();
      cover();
      status(summary());
      render();
      // Aberto a partir de um slide, o filme começa nele.
      const from = opts.slideId && film.shots.find((s) => s.scene.slideId === opts.slideId);
      opts.slideId = null;
      if (from) { me.t = from.enter; render(); play(); }
      if (prefs.sound && !prefs.conduct) join();
    } catch (error) {
      console.error(error);
      status(`O filme não pôde ser montado: ${error.message}.`);
    }
  }

  let last = 0;
  function loop(stamp) {
    if (me.closed) return;
    requestAnimationFrame(loop);
    if (!me.film || me.recording) return;
    if (me.playing) {
      const before = me.t;
      me.t = Math.min(me.film.duration, now() - origin);
      if (prefs.conduct) {
        const stop = me.film.stops.find((s) => s.t > before + 0.001 && s.t <= me.t);
        if (stop) { me.t = stop.t; hold(stop); }
      }
      const began = performance.now();
      paint();
      const cost = performance.now() - began;
      // Aparelho lento: baixa a resolução em vez de engasgar.
      slow = cost > 26 || stamp - last > 60 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 25 && scale > 0.5) { scale *= 0.75; slow = 0; size(); }
      if (me.t >= me.film.duration) halt();
    } else if (me.stop) paint(me.t + performance.now() / 1000 - me.stop.since);
    last = stamp;
    if ((me.playing || me.stop) && performance.now() > idle) dialog.classList.add('hush');
  }

  async function record() {
    if (!me.film || me.recording) return;
    halt();
    const controller = new AbortController();
    me.recording = controller;
    me.film.settled = false;
    render();
    const began = performance.now();
    try {
      if (prefs.sound && !me.score) { status('Compondo a trilha.'); await compose(); }
      const result = await recordFilm(me.film, {
        size: Number(prefs.size), score: prefs.sound ? me.score : null, signal: controller.signal,
        onProgress: (p) => {
          const left = p > 0.03 ? ((performance.now() - began) / p) * (1 - p) / 1000 : null;
          status(`Gravando o vídeo: ${Math.round(p * 100)}%${left === null ? '' : `, faltam cerca de ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.max(1, Math.round(left))} s`}`}. Deixe esta aba à frente.`);
        },
      });
      const name = opts.fileName.replace(/\.pptx$/i, `${prefs.cut === 'trailer' ? ' (trailer)' : ''}.mp4`);
      me.pending = { ...result, name };
      await deliver();
    } catch (error) {
      if (error.name === 'AbortError') status('Gravação interrompida.');
      else { console.error(error); status(`O vídeo não foi gravado: ${error.message}`); }
    } finally {
      me.recording = null;
      render();
      if (!me.closed) paint();
    }
  }

  // O vídeo pronto fica guardado até ser salvo: um download recusado não custa outra gravação.
  async function deliver() {
    const { pending: result } = me;
    try {
      const said = await opts.save(result.blob, result.name);
      const old = result.video === 'vp9' ? ' Este navegador só grava imagem em VP9: abra no Chrome, no Edge ou no VLC, porque o PowerPoint e o QuickTime podem não aceitar.' : '';
      const mb = (result.blob.size / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
      status(`${said} ${mb} MB.${old}${result.audio === 'opus' ? ' Este navegador só grava som em Opus: toca no Chrome, no Edge e no VLC, mas pode ficar mudo no PowerPoint e no QuickTime.' : ''}`);
      me.pending = null;
    } catch (error) {
      console.error(error);
      status(`O vídeo não foi salvo: ${error.message}`);
    }
    render();
  }

  const wake = () => { idle = performance.now() + 2600; dialog.classList.remove('hush'); };
  const set = (key, value, rebuild) => { prefs[key] = value; opts.setPrefs(prefs); if (rebuild) build(); else render(); };
  const primary = () => { if (prefs.conduct) advance(); else if (me.playing) halt(); else play(); };

  const events = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: events.signal });
  on($('cinema-play'), 'click', primary);
  on(canvas, 'click', primary);
  on($('cinema-prev'), 'click', () => step(-1));
  on($('cinema-next'), 'click', () => step(1));
  on($('cinema-seek'), 'input', (e) => { me.t = Number(e.target.value); me.stop = null; if (me.playing) startClock(); render(); paint(); });
  on($('cinema-style'), 'change', (e) => set('style', e.target.value, true));
  on($('cinema-cut'), 'change', (e) => set('cut', e.target.value, true));
  on($('cinema-lesson'), 'change', (e) => set('lesson', e.target.checked, true));
  on($('cinema-size'), 'change', (e) => { me.pending = null; set('size', e.target.value); if (me.film && !me.recording) status(summary()); });
  on($('cinema-sound'), 'change', async (e) => {
    me.pending = null;
    set('sound', e.target.checked);
    if (prefs.sound && !me.score && me.film) join();
    if (me.playing) startClock();
  });
  on($('cinema-conduct'), 'change', (e) => { set('conduct', e.target.checked); halt(); if (me.film && !prefs.conduct && prefs.sound && !me.score) join(); });
  on($('cinema-full'), 'click', async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('cinema-room').requestFullscreen(); } catch { status('A tela cheia não está disponível aqui. O filme ocupa a janela.'); }
  });
  on(document, 'fullscreenchange', () => { say('cinema-full', document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia'); });
  on($('cinema-save'), 'click', () => (me.pending ? deliver() : record()));
  on($('cinema-cancel'), 'click', () => me.recording?.abort());
  on($('cinema-close'), 'click', () => dialog.close());
  on(dialog, 'pointermove', wake);
  on(dialog, 'focusin', wake);
  on(dialog, 'keydown', (e) => {
    wake();
    if (e.target.matches?.('select, input') && !(e.target.type === 'checkbox' && e.key.startsWith('Arrow'))) return;
    const back = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key);
    const forth = ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key);
    if (back || forth) { e.preventDefault(); step(back ? -1 : 1); } else if (e.key === ' ' && !e.target.closest('button, input')) { e.preventDefault(); primary(); } else if (e.key === 'f') $('cinema-full').click();
  });
  on(document, 'visibilitychange', () => { if (document.hidden && me.playing) halt(); });
  const watcher = new ResizeObserver(() => { size(); if (me.film && !me.recording && !me.playing) { if (me.t) paint(); else cover(); } });
  watcher.observe($('cinema-screen'));
  // Esc durante a gravação interrompe a gravação, não a sala.
  on(dialog, 'cancel', (e) => { if (me.recording) { e.preventDefault(); me.recording.abort(); } });
  on(dialog, 'close', () => {
    me.closed = true;
    composer?.abort();
    me.recording?.abort();
    halt();
    audio?.close();
    watcher.disconnect();
    events.abort();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (session === me) session = null;
    opts.onClose?.();
  });

  for (const [id, table] of [['cinema-style', STYLES], ['cinema-cut', CUTS]]) {
    $(id).replaceChildren(...Object.entries(table).map(([value, { name }]) => { const o = document.createElement('option'); o.value = value; o.textContent = name; return o; }));
  }
  status('');
  dialog.showModal();
  $('cinema-play').focus();
  wake();
  size();
  requestAnimationFrame(loop);
  me.canRecord = Boolean(await videoSupport(Number(prefs.size)));
  $('cinema-norec').hidden = me.canRecord;
  await build();
}
