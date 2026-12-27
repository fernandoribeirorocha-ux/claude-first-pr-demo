// Converte os ícones do Lucide usados em app/js/figures.js para um formato só de M, L, C e Z absolutos, que o SVG, o canvas e o
// PowerPoint desenham igual. Uso: node tools/icones.mjs <pasta icons do pacote lucide-static>
import { readFile, writeFile } from 'node:fs/promises';
import { ICONS } from '../app/js/icon-words.js';

const dir = process.argv[2];
const n = (v) => String(Math.round(v * 100) / 100);

function arc(x0, y0, rx, ry, phi, large, sweep, x, y) {
  if (!rx || !ry) return [['L', x, y]];
  const r = (phi * Math.PI) / 180;
  const [c, s] = [Math.cos(r), Math.sin(r)];
  const [dx, dy] = [(x0 - x) / 2, (y0 - y) / 2];
  const [px, py] = [c * dx + s * dy, -s * dx + c * dy];
  const grow = Math.max(1, Math.sqrt((px / rx) ** 2 + (py / ry) ** 2));
  rx *= grow; ry *= grow;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px) / (rx * rx * py * py + ry * ry * px * px)));
  const [ux, uy] = [(k * rx * py) / ry, (-k * ry * px) / rx];
  const [cx, cy] = [c * ux - s * uy + (x0 + x) / 2, s * ux + c * uy + (y0 + y) / 2];
  const from = Math.atan2((py - uy) / ry, (px - ux) / rx);
  let turn = Math.atan2((-py - uy) / ry, (-px - ux) / rx) - from;
  if (sweep && turn < 0) turn += 2 * Math.PI;
  if (!sweep && turn > 0) turn -= 2 * Math.PI;
  const parts = Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-9);
  const step = turn / parts;
  const h = (4 / 3) * Math.tan(step / 4);
  const at = (u, v) => [cx + c * rx * u - s * ry * v, cy + s * rx * u + c * ry * v];
  return Array.from({ length: parts }, (_, i) => {
    const [a, b] = [from + i * step, from + (i + 1) * step];
    return ['C', ...at(Math.cos(a) - h * Math.sin(a), Math.sin(a) + h * Math.cos(a)), ...at(Math.cos(b) + h * Math.sin(b), Math.sin(b) - h * Math.cos(b)), ...at(Math.cos(b), Math.sin(b))];
  });
}

function flatten(d) {
  const out = [];
  let [x, y, sx, sy, qx, qy, last] = [0, 0, 0, 0, 0, 0, ''];
  for (const [, op, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const T = op.toUpperCase();
    const size = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[T];
    // As bandeiras do arco podem vir coladas ao número seguinte.
    const nums = [];
    let text = rest;
    while (text.trim()) {
      const flag = T === 'A' && [3, 4].includes(nums.length % 7);
      const m = /^[\s,]*/.exec(text)[0].length;
      const v = (flag ? /^[01]/ : /^[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/i).exec(text.slice(m));
      if (!v) break;
      nums.push(Number(v[0]));
      text = text.slice(m + v[0].length);
    }
    if (T === 'Z') { out.push(['Z']); [x, y] = [sx, sy]; last = T; continue; }
    for (let i = 0; i < nums.length; i += size) {
      const a = nums.slice(i, i + size);
      const rel = op !== T;
      const [bx, by] = rel ? [x, y] : [0, 0];
      const p = (k) => [a[k] + bx, a[k + 1] + by];
      const cubic = 'CS'.includes(last);
      if (T === 'M' && !i) { [x, y] = p(0); [sx, sy] = [x, y]; out.push(['M', x, y]); } else if (T === 'M' || T === 'L') { [x, y] = p(0); out.push(['L', x, y]); } else if (T === 'H') { x = a[0] + bx; out.push(['L', x, y]); } else if (T === 'V') { y = a[0] + by; out.push(['L', x, y]); } else if (T === 'C' || T === 'S') {
        const one = T === 'C' ? p(0) : cubic ? [2 * x - qx, 2 * y - qy] : [x, y];
        const two = p(T === 'C' ? 2 : 0);
        const end = p(T === 'C' ? 4 : 2);
        out.push(['C', ...one, ...two, ...end]);
        [qx, qy] = two; [x, y] = end;
      } else if (T === 'Q' || T === 'T') {
        const q = T === 'Q' ? p(0) : 'QT'.includes(last) ? [2 * x - qx, 2 * y - qy] : [x, y];
        const end = p(T === 'Q' ? 2 : 0);
        const near = (from) => [from[0] + (2 / 3) * (q[0] - from[0]), from[1] + (2 / 3) * (q[1] - from[1])];
        out.push(['C', ...near([x, y]), ...near(end), ...end]);
        [qx, qy] = q; [x, y] = end;
      } else if (T === 'A') {
        const end = p(5);
        out.push(...arc(x, y, a[0], a[1], a[2], a[3], a[4], ...end));
        [x, y] = end;
      } else throw new Error(`Comando ${op} não previsto`);
      last = T;
    }
  }
  return out;
}

const circle = (cx, cy, rx, ry = rx) => `M${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}Z`;
const shapes = {
  path: (a) => a.d,
  line: (a) => `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`,
  circle: (a) => circle(+a.cx, +a.cy, +a.r),
  ellipse: (a) => circle(+a.cx, +a.cy, +a.rx, +a.ry),
  polyline: (a) => `M${a.points}`,
  polygon: (a) => `M${a.points}Z`,
  rect: ({ x = 0, y = 0, width: w, height: h, rx = 0, ry = rx }) => {
    [x, y, w, h, rx, ry] = [x, y, w, h, rx, ry].map(Number);
    return rx ? `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z` : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  },
};

const lines = [];
for (const name of Object.keys(ICONS)) {
  const svg = await readFile(`${dir}/${name}.svg`, 'utf8');
  const d = [...svg.matchAll(/<(path|line|circle|ellipse|polyline|polygon|rect)\s([^>]*?)\/>/g)]
    .map(([, tag, attrs]) => shapes[tag](Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]))))
    .flatMap(flatten).map(([op, ...v]) => op + v.map(n).join(' ')).join('');
  lines.push(`  '${name}': '${d}',`);
}
await writeFile(new URL('../app/vendor/icones.js', import.meta.url), `// Gerado por tools/icones.mjs a partir do Lucide 1.96.0 (licença ISC; parte derivada do Feather, MIT). Quadro de 24 x 24.\nexport const PATHS = {\n${lines.join('\n')}\n};\n`);
console.log(lines.length, 'ícones');
