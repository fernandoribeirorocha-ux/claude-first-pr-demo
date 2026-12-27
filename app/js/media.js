import { SLIDE, contrast, isBleed } from './config.js';
import { span } from './beats.js';

// Imagem e vídeo de fundo escolhidos pela pessoa. Ficam no navegador e entram no arquivo; nada é enviado a servidor.

export const MEDIA_ACCEPT = 'image/png,image/jpeg,image/webp,image/avif,video/mp4,video/webm,video/quicktime';
const VIDEO_LIMIT = 80e6;
const VEIL_MIN = 0.3;
const VEIL_MAX = 0.92;

const drawn = (source, width, height, quality = 0.86) => new Promise((resolve, reject) => {
  const k = Math.min(1, 1920 / width, 1920 / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * k));
  canvas.height = Math.max(1, Math.round(height * k));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  canvas.toBlob((blob) => (blob ? resolve({ blob, width: canvas.width, height: canvas.height }) : reject(new Error('a imagem não pôde ser convertida.'))), 'image/jpeg', quality);
});

/** Tons extremos da imagem, sem contar 2% dos pontos em cada ponta: [escuro, claro], de 0 a 255. */
function tonesOf(source) {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 54;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, 96, 54);
  const { data } = ctx.getImageData(0, 0, 96, 54);
  const light = [];
  for (let i = 0; i < data.length; i += 4) light.push(Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]));
  light.sort((a, b) => a - b);
  return [light[Math.floor(light.length * 0.02)], light[Math.floor(light.length * 0.98)]];
}

const grey = (v) => Math.round(v).toString(16).padStart(2, '0').repeat(3);
const mix = (over, under, share) => [0, 2, 4].map((i) => Math.round(parseInt(over.slice(i, i + 2), 16) * share + parseInt(under.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, '0')).join('');

/** O véu mais leve que mantém cada texto do slide legível: 4,5:1, ou 3:1 em letra grande. { veil, field } */
export function veilOf(scene, tones = [0, 255]) {
  const fields = scene.elements.filter(isBleed);
  const on = (el) => fields.find((f) => el.x >= f.x - 0.01 && el.x < f.x + f.w);
  const lightest = (color, texts) => {
    const need = texts.flatMap((el) => {
      const colors = el.kind === 'text' ? el.paras.flatMap((p) => p.runs.map((r) => r.color || el.color)) : Object.values(el.colors || {}).filter((c) => /^[0-9a-f]{6}$/i.test(c) && contrast(c, color) >= 4.5);
      const large = el.size >= 24 || (el.bold && el.size >= 18.7);
      return [...new Set(colors)].map((c) => ({ c, min: Math.min(large ? 3 : 4.5, contrast(c, color) - 0.05) }));
    });
    for (let v = VEIL_MIN; v < VEIL_MAX; v += 0.02) if (tones.every((t) => { const back = mix(color, grey(t), v); return need.every(({ c, min }) => contrast(c, back) >= min); })) return Math.round(v * 100) / 100;
    return VEIL_MAX;
  };
  const texts = scene.elements.filter((el) => el.kind !== 'shape');
  return { veil: lightest(scene.bg, texts.filter((el) => !on(el))), field: fields.length ? lightest(fields[0].fill, texts.filter(on)) : 1 };
}

/** O campo que cobre o slide inteiro dispensa o véu do fundo: dois véus apagariam a imagem. */
export const coversPage = (scene) => scene.elements.some((el) => isBleed(el) && el.x <= 0 && el.w >= SLIDE.w - 0.01);

/** File -> { id, name, kind, blob, poster: Blob JPEG, width, height, tones, note? } */
export async function readMedia(file) {
  const id = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  if (file.type.startsWith('image/')) {
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { throw new Error(`a imagem ${file.name} não pôde ser aberta. Use PNG, JPEG ou WebP.`); }
    const { blob, width, height } = await drawn(bitmap, bitmap.width, bitmap.height);
    const tones = tonesOf(bitmap);
    bitmap.close();
    return { id, name: file.name, kind: 'image', blob, poster: blob, width, height, tones };
  }
  if (!file.type.startsWith('video/')) throw new Error(`${file.name} não é imagem nem vídeo.`);
  if (file.size > VIDEO_LIMIT) throw new Error(`o vídeo tem ${Math.round(file.size / 1e6)} MB, e o limite é 80 MB. Corte um trecho ou reduza a resolução.`);
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  try {
    Object.assign(video, { muted: true, preload: 'auto', playsInline: true, src: url });
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = () => reject(new Error(`este navegador não abre o vídeo ${file.name}. Use MP4 com H.264.`));
      setTimeout(() => reject(new Error(`o vídeo ${file.name} demorou demais para abrir.`)), 15000);
    });
    // O vídeo muda de luz: o véu é calculado sobre quatro pontos dele, e o último serve de imagem parada.
    const tones = [255, 0];
    for (const at of [0.9, 0.6, 0.05, 0.3]) {
      await new Promise((resolve) => { video.onseeked = resolve; setTimeout(resolve, 3000); video.currentTime = (Number.isFinite(video.duration) ? video.duration : 1) * at; });
      const [dark, light] = tonesOf(video);
      tones[0] = Math.min(tones[0], dark);
      tones[1] = Math.max(tones[1], light);
    }
    const { blob: poster, width, height } = await drawn(video, video.videoWidth, video.videoHeight);
    const native = file.type === 'video/mp4';
    return { id, name: file.name, kind: 'video', native, blob: file, poster, width, height, tones, ...(native ? {} : { note: 'No PowerPoint este vídeo entra como imagem parada, porque só MP4 toca com segurança lá. No filme ele roda.' }) };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Na capa e na divisória, a parte acima do texto fica quase sem véu: { top, until }, em fração da altura. */
function clearing(scene) {
  const texts = scene.elements.filter((el) => el.kind === 'text');
  const until = Math.min(...texts.map((el) => span(el, 'y')[0])) / SLIDE.h - 0.03;
  return until > 0.2 ? { top: 0.25, until } : null;
}

/** Recorte que cobre o slide sem distorcer, e os véus que mantêm o texto legível. */
export function mediaLayer(scene, item) {
  const ratio = item.width / item.height;
  const target = 16 / 9;
  const crop = ratio > target ? { x: (1 - target / ratio) / 2, y: 0 } : { x: 0, y: (1 - ratio / target) / 2 };
  return { id: item.id, kind: item.kind, name: item.name, href: item.posterUrl, crop, ...veilOf(scene, item.tones), ...(coversPage(scene) ? { veil: 0, clear: clearing(scene) } : {}) };
}
