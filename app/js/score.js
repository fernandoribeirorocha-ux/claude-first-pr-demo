// Trilha original do filme, sintetizada a partir da mesma tabela de tempos da imagem: cada viagem, título e barra tem o seu som.
const RATE = 48000;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
// Ré menor até a virada; a conclusão chega em fá maior. Cada acorde dura oito tempos.
const TENSE = [[38, 57, 60, 64, 65], [34, 57, 58, 62, 65], [41, 57, 60, 64, 67], [36, 55, 60, 62, 67]];
const OPEN = [[41, 57, 60, 65, 69], [36, 55, 60, 64, 67], [34, 58, 62, 65, 69], [41, 57, 60, 67, 72]];

const ramp = (param, points) => points.forEach(([t, v], i) => (i ? param.linearRampToValueAtTime(v, t) : param.setValueAtTime(v, t)));

function impulse(seconds) {
  const buffer = new AudioBuffer({ numberOfChannels: 2, length: RATE * seconds, sampleRate: RATE });
  let seed = 11;
  for (const c of [0, 1]) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 2147483648 - 1) * (1 - i / data.length) ** 3.2;
    }
  }
  return buffer;
}

const STEP = 16;  // segundos de filme por trecho
const TAIL = 13;  // a nota mais longa mais a reverberação: o fim de um trecho soma no começo do outro

/**
 * Monta a trilha. Devolve AudioBuffer estéreo com a duração do filme, a -16 LUFS e pico abaixo de -1,5 dB.
 * As notas são só uma lista até o fim. Cada trecho é tocado num contexto próprio, com as notas que começam nele:
 * num contexto único, o custo cresce com o quadrado da duração.
 */
export async function renderScore(film, { signal } = {}) {
  const { duration, cues, cinema, recapAt, tick } = film;
  const events = []; // { t, play(k) } ; k = o trecho: ctx, at(t), saídas
  const hall = impulse(cinema ? 3.4 : 1.8);
  const hiss = new AudioBuffer({ numberOfChannels: 1, length: RATE * 2, sampleRate: RATE });
  let seed = 5;
  hiss.getChannelData(0).forEach((_, i, d) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; d[i] = seed / 2147483648 - 1; });

  const beat = tick * 2;
  const opens = recapAt === null ? cues.find((c) => c.type === 'end').t - beat * 8 : recapAt + tick * 11;
  const chordAt = (t) => {
    const set = t >= opens - 0.01 ? OPEN : TENSE;
    const from = t >= opens - 0.01 ? t - opens : t;
    return set[Math.floor(Math.max(0, from) / (beat * 8) + 1e-6) % 4];
  };
  const hushed = (t) => (recapAt !== null && t > recapAt - tick && t < opens - tick) || cues.some((c) => c.type === 'recall' && t > c.t - 0.5 && t < c.t + c.dur - 0.01);

  /** dest: nomes de saída do trecho ('out', 'room', 'bed', 'bedGain') ou um número, que é a posição no estéreo. */
  const tone = (type, f, t, dur, points, dest, { detune = 0, glide = null } = {}) => {
    if (t < 0 || t >= duration - 0.02) return;
    events.push({ t, play: (k) => {
      const o = k.ctx.createOscillator();
      const g = k.ctx.createGain();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = detune;
      if (glide) { o.frequency.setValueAtTime(f, k.at(t)); o.frequency.exponentialRampToValueAtTime(glide[0], k.at(t + glide[1])); }
      ramp(g.gain, points.map(([at, v]) => [k.at(t + at), v]));
      o.connect(g);
      dest.forEach((d) => g.connect(k.to(d)));
      o.start(k.at(t));
      o.stop(k.at(Math.min(duration, t + dur)));
    } });
  };

  // Leito
  const level = 0.05;
  const curve = [[0, 0], [2, level]];
  if (recapAt !== null) curve.push([Math.max(2.1, recapAt - tick * 2), level], [recapAt, 0], [opens - tick, 0], [opens + 0.4, level * 1.35]);
  curve.push([Math.max(curve.at(-1)[0] + 0.1, duration - 3), curve.at(-1)[1]], [Math.max(curve.at(-1)[0] + 0.2, duration - 0.1), 0]);
  // Tempo de pensar: o leito baixa e nenhuma nota toca.
  const pauses = cues.filter((c) => c.type === 'recall');
  for (const { t, dur } of pauses) {
    const next = curve.findIndex(([at]) => at > t);
    if (next > 0) curve.splice(next, 0, [t - 0.4, level], [t, level * 0.4], [t + dur - 0.4, level * 0.4], [t + dur, level]);
  }
  const bedAt = (t) => {
    const next = curve.findIndex(([at]) => at > t);
    if (next < 0) return 0;
    if (!next) return curve[0][1];
    const [[a, u], [b, v]] = [curve[next - 1], curve[next]];
    return u + ((v - u) * (t - a)) / (b - a);
  };
  const spans = [];
  for (let t = 0; t < opens - 0.01; t += beat * 8) spans.push([t, Math.min(beat * 8, opens - t)]);
  for (let t = opens; t < duration; t += beat * 8) spans.push([t, Math.min(beat * 8, duration - t)]);
  for (const [t, len] of spans) {
    const [root, ...rest] = chordAt(t + 0.001);
    const hold = [[0, 0.0001], [Math.min(1.1, len / 3), 1], [Math.max(len - 0.2, len / 2), 0.85], [len + 1, 0.0001]];
    rest.forEach((n, i) => {
      tone('sawtooth', hz(n), t, len + 1.1, hold, ['bed'], { detune: i % 2 ? 7 : -7 });
      tone('triangle', hz(n), t, len + 1.1, hold, ['bed'], { detune: i % 2 ? -4 : 5 });
    });
    tone('sine', hz(root), t, len + 1.1, hold.map(([a, v]) => [a, v * 2]), ['bedGain']);
  }

  const pluck = (midi, t, gain, side = 0, long = 0.9) => {
    if (t >= duration - 0.05) return;
    tone('triangle', hz(midi), t, long + 0.05, [[0, 0.0001], [0.006, gain], [long * 0.3, gain * 0.28], [long, 0.0001]], [side]);
    tone('sine', hz(midi + 12), t, long * 0.6, [[0, 0.0001], [0.004, gain * 0.35], [long * 0.5, 0.0001]], [side]);
  };
  const boom = (t, gain) => tone('sine', 82, t, 1.8, [[0, 0.0001], [0.012, gain], [0.5, gain * 0.45], [1.7, 0.0001]], ['out', 'room'], { glide: [37, 0.35] });
  const air = (t, dur, gain, [from, peak], side = 0) => events.push({ t, play: (k) => {
    const { ctx } = k;
    const src = ctx.createBufferSource();
    src.buffer = hiss;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.8;
    const at = k.at(t);
    ramp(f.frequency, [[at, from], [at + dur * 0.55, peak], [at + dur, from]]);
    const g = ctx.createGain();
    ramp(g.gain, [[at, 0.0001], [at + dur * 0.55, gain], [at + dur, 0.0001]]);
    const p = ctx.createStereoPanner();
    ramp(p.pan, [[at, -side], [at + dur, side]]);
    src.connect(f).connect(g).connect(p);
    p.connect(k.to('out'));
    p.connect(k.to('room'));
    src.start(at);
    src.stop(at + dur + 0.02);
  } });

  // Pulso: uma nota por meio tempo, baixinha, que respira de oito em oito tempos e some na virada.
  if (cinema) {
    for (let i = 0; i * tick < duration - 3; i += 1) {
      const t = i * tick;
      if (t < 3 || hushed(t) || i % 8 === 7) continue;
      const chord = chordAt(t + 0.001);
      const swell = 0.5 + 0.5 * Math.sin((t / (beat * 16)) * Math.PI * 2 - 1);
      pluck(chord[1 + ((i * 3) % 4)] + (i % 4 === 2 ? 12 : 0), t, 0.02 + 0.022 * swell, i % 2 ? 0.4 : -0.4, 0.5);
    }
  }

  let side = 1;
  for (const cue of cues) {
    const { t, type } = cue;
    const chord = chordAt(t + 0.001);
    if (type === 'travel') { side = -side; air(t, cue.dur * 1.05, cinema ? 0.12 : 0.035, [220, cinema ? 1700 : 900], 0.7 * side); }
    else if (type === 'opening') { if (cinema) boom(t, 0.5); [1, 2, 3, 4].forEach((k) => pluck(chord[k] + 12, t + k * 0.09, 0.07, k * 0.2 - 0.5, 2.4)); }
    else if (type === 'title') { if (cinema) boom(t, t >= opens ? 0.42 : 0.26); pluck(chord[2] + 12, t, 0.09, 0, 1.6); pluck(chord[4] + 12, t + 0.12, 0.06, 0.2, 1.6); }
    else if (type === 'item' || type === 'table') pluck(chord[1 + (Math.round(t / tick) % 4)] + 12, t, 0.075, -0.15, 1.1);
    else if (type === 'chart') { for (let k = 0; k < 6; k += 1) pluck(chord[1 + (k % 4)] + 12 * (1 + Math.floor(k / 4)), t + 0.25 + k * 0.13, 0.045 + k * 0.007, k * 0.16 - 0.4, 1); if (cinema) air(t + 0.2, 1.2, 0.03, [500, 3200], 0.3); }
    else if (type === 'recap') { tone('sine', hz(29), t, tick * 12, [[0, 0.0001], [tick * 9, 0.16], [tick * 11.5, 0.0001]], ['out']); air(opens - tick * 5, tick * 9, 0.07, [180, 2400], 0.1); }
    else if (type === 'end') [1, 2, 3, 4].forEach((k) => pluck(chord[k], t + k * 0.12, 0.06, 0, 2));
  }

  /** Toca as notas que começam entre from e from + STEP. */
  const part = async (from) => {
    const length = Math.min(STEP + TAIL, duration - from + 0.05);
    const ctx = new OfflineAudioContext(2, Math.ceil(length * RATE), RATE);
    const out = ctx.createGain();
    out.connect(ctx.destination);
    const room = ctx.createConvolver();
    room.buffer = hall;
    const wet = ctx.createGain();
    wet.gain.value = cinema ? 0.5 : 0.3;
    room.connect(wet).connect(out);
    const bedGain = ctx.createGain();
    ramp(bedGain.gain, [[0, bedAt(from)], ...curve.filter(([t]) => t > from && t < from + length).map(([t, v]) => [t - from, v]), [length, bedAt(from + length)]]);
    bedGain.connect(out);
    bedGain.connect(room);
    const bed = ctx.createBiquadFilter();
    bed.type = 'lowpass';
    bed.frequency.value = cinema ? 620 : 900;
    bed.Q.value = 0.4;
    bed.connect(bedGain);
    const outs = new Map(Object.entries({ out, room, bed, bedGain }));
    const to = (name) => {
      const key = typeof name === 'number' ? Math.round(name * 10) / 10 : name;
      if (!outs.has(key)) {
        const p = ctx.createStereoPanner();
        p.pan.value = key;
        p.connect(out);
        p.connect(room);
        outs.set(key, p);
      }
      return outs.get(key);
    };
    for (const e of events) if (e.t >= from && e.t < from + STEP) e.play({ ctx, at: (t) => Math.max(0, t - from), to });
    return ctx.startRendering();
  };

  const whole = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(duration * RATE), sampleRate: RATE });
  const starts = Array.from({ length: Math.ceil(duration / STEP) }, (_, i) => i * STEP);
  const hands = Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency || 2) - 1));
  await Promise.all(Array.from({ length: hands }, async () => {
    while (starts.length) {
      signal?.throwIfAborted();
      const from = starts.shift();
      const buffer = await part(from);
      for (const c of [0, 1]) {
        const data = whole.getChannelData(c);
        const add = buffer.getChannelData(c);
        const base = from * RATE;
        const n = Math.min(add.length, data.length - base);
        for (let i = 0; i < n; i += 1) data[base + i] += add[i];
      }
    }
  }));
  return master(whole);
}

/** Volume integrado (ITU-R BS.1770, sem o portão relativo), pico e ajuste final. */
export function loudness(buffer) {
  const coef = [
    [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
    [1, -2, 1, -1.99004745483398, 0.99007225036621],
  ];
  const block = Math.round(0.4 * RATE);
  const energy = new Float64Array(Math.floor(buffer.length / block));
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    const z = [[0, 0], [0, 0]];
    for (let i = 0; i < data.length; i += 1) {
      let x = data[i];
      peak = Math.max(peak, Math.abs(x));
      coef.forEach(([b0, b1, b2, a1, a2], k) => {
        const y = b0 * x + z[k][0];
        z[k][0] = b1 * x - a1 * y + z[k][1];
        z[k][1] = b2 * x - a2 * y;
        x = y;
      });
      const b = Math.floor(i / block);
      if (b < energy.length) energy[b] += (x * x) / block;
    }
  }
  const heard = [...energy].filter((e) => -0.691 + 10 * Math.log10(e + 1e-12) > -50);
  const mean = heard.reduce((a, b) => a + b, 0) / Math.max(1, heard.length);
  return { lufs: -0.691 + 10 * Math.log10(mean + 1e-12), peak };
}

function master(buffer) {
  const { lufs } = loudness(buffer);
  const gain = 10 ** ((-16 - lufs) / 20);
  const ceiling = 10 ** (-1.9 / 20);
  const channels = [0, 1].map((c) => buffer.getChannelData(c));
  // Limitador com antecipação de 3 ms: segura o pico sem distorcer.
  const ahead = 144;
  let hold = 1;
  const wanted = new Float32Array(buffer.length);
  for (let i = 0; i < buffer.length; i += 1) wanted[i] = Math.min(1, ceiling / (Math.max(Math.abs(channels[0][i]), Math.abs(channels[1][i])) * gain + 1e-9));
  for (let i = buffer.length - 2; i >= 0; i -= 1) wanted[i] = Math.min(wanted[i], wanted[i + 1] + 1 / ahead);
  for (let i = 0; i < buffer.length; i += 1) {
    hold = Math.min(wanted[i], hold + 1 / (RATE * 0.25));
    channels[0][i] *= gain * hold;
    channels[1][i] *= gain * hold;
  }
  return buffer;
}
