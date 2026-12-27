// Grava o filme em MP4, quadro a quadro, no próprio aparelho. Nada é enviado a servidor.
import { FILM } from './film.js';

const SIZES = { 1080: [1920, 1080, 'avc1.640028', 5.5e6], 720: [1280, 720, 'avc1.64001f', 3e6] };

/** Tamanho aproximado do arquivo, em MB. */
export const weightOf = (seconds, size) => Math.round((seconds * (SIZES[size][3] + 160000)) / 8e6);

/** O que este navegador consegue gravar; null quando não grava vídeo. */
export async function videoSupport(size = 1080) {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined') return null;
  const [width, height, avc, bitrate] = SIZES[size];
  let video = null;
  for (const [codec, name] of [[avc, 'avc'], ['vp09.00.40.08', 'vp9']]) {
    const config = { codec, width, height, bitrate, framerate: FILM.fps, ...(name === 'avc' ? { avc: { format: 'avc' } } : {}) };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) { video = { name, config }; break; }
    } catch { /* este codificador não existe aqui */ }
  }
  let audio = null;
  for (const [codec, name] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
    const config = { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 };
    try {
      if ((await AudioEncoder.isConfigSupported(config)).supported) { audio = { name, config }; break; }
    } catch { /* idem */ }
  }
  return video && { video, audio, width, height, bitrate };
}

const pause = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = resolve; c.port2.postMessage(0); });

/** Leva os vídeos do usuário ao instante certo antes de cada quadro. */
async function seekMedia(film, t) {
  await Promise.all(film.shots.filter((s) => s.media?.kind === 'video' && t >= s.enter && t < s.end + 1.5).map(async ({ media: { el }, enter }) => {
    const target = (t - enter) % (el.duration || 1);
    if (Math.abs(el.currentTime - target) < 0.02) return;
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 2000);
      el.addEventListener('seeked', () => { clearTimeout(timer); resolve(); }, { once: true });
      el.currentTime = target;
    });
  }));
}

/** opts: { size, score: AudioBuffer|null, onProgress(0..1), signal } ; devolve { blob, audio, video } */
export async function recordFilm(film, { size = 1080, score = null, onProgress = () => {}, signal, to = film.duration } = {}) {
  const support = await videoSupport(size);
  if (!support) throw new Error('este navegador não grava vídeo. Use o Chrome ou o Edge atualizado no computador.');
  const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer.js');
  const { width, height, video, audio } = support;
  const sound = score && audio;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(), fastStart: 'in-memory',
    video: { codec: video.name, width, height, frameRate: FILM.fps },
    ...(sound ? { audio: { codec: audio.name, numberOfChannels: 2, sampleRate: 48000 } } : {}),
  });
  let failure = null;
  const fail = (error) => { failure ||= error; };
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: fail });
  let voice = null;
  const check = () => {
    if (signal?.aborted) throw new DOMException('Interrompido', 'AbortError');
    if (failure) throw failure;
  };
  try {
    encoder.configure(video.config);
    if (sound) {
      voice = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: fail });
      voice.configure(audio.config);
      const length = Math.min(score.length, Math.round(to * 48000));
      for (let at = 0; at < length; at += 48000) {
        const n = Math.min(48000, length - at);
        const data = new Float32Array(n * 2);
        data.set(score.getChannelData(0).subarray(at, at + n), 0);
        data.set(score.getChannelData(1).subarray(at, at + n), n);
        const chunk = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at / 48000) * 1e6), data });
        voice.encode(chunk);
        chunk.close();
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    const frames = Math.round(to * FILM.fps);
    for (let i = 0; i < frames; i += 1) {
      check();
      const t = i / FILM.fps;
      await seekMedia(film, t);
      film.draw(ctx, t);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i / FILM.fps) * 1e6), duration: Math.round(1e6 / FILM.fps) });
      encoder.encode(frame, { keyFrame: i % (FILM.fps * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 6) { check(); await new Promise((r) => { setTimeout(r, 4); }); }
      if (i % 6 === 0) { onProgress(i / frames); await pause(); }
    }
    await encoder.flush();
    await voice?.flush();
    check();
    muxer.finalize();
  } finally {
    for (const e of [encoder, voice]) if (e && e.state !== 'closed') e.close();
  }
  onProgress(1);
  return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), audio: sound ? audio.name : null, video: video.name };
}
