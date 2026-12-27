// Do material ao arquivo do NotebookLM, pelo app instalado no computador (recurso "desktop" do claude.ai).
// O programa que conversa com o Google é o mesmo do MCP: mcp-notebooklm/servidor.py, publicado junto em notebooklm/servidor.txt.

export const NOTEBOOK = 'https://notebooklm.google.com';
const HOME = '~/.notebooklm-slides';
const DIRECT = /\.(pdf|docx|pptx|txt|md|csv)$/i; // o que o NotebookLM lê; planilha vai como texto
const UV = ['~/.local/bin/uv', '~/.cargo/bin/uv', '/opt/homebrew/bin/uv', '/usr/local/bin/uv', '~/.local/bin/uv.exe'];
const LANGS = { en: 'en', es: 'es', fr: 'fr', de: 'de', it: 'it' };

const cell = (text) => String(text ?? '').replace(/\s+/g, ' ').replace(/\|/g, '/').trim();
/** Um bloco lido, em Markdown: tabela com todas as linhas. */
function markdown(block) {
  if (block.table) {
    const { name, columns, rows } = block.table;
    const line = (cells) => `| ${cells.join(' | ')} |`;
    return [name && `## ${cell(name)}\n`, line(columns.map((c) => cell(c.name))), line(columns.map(() => '---')), ...rows.map((r) => line(r.map((c) => cell(c?.text ?? c?.value))))].filter(Boolean).join('\n');
  }
  if (block.type === 'heading') return `${'#'.repeat(Math.min(6, (block.level || 1) + 1))} ${cell(block.text)}`;
  if (block.type === 'list') return (block.items || []).map((i) => `- ${cell(typeof i === 'string' ? i : i?.text)}`).join('\n');
  return String(block.text || '');
}

/** O arquivo original quando ainda está na página; senão, o texto que o Apresentador leu dele. */
export function materialFrom({ sources, originals, options, title, lang }) {
  const files = [];
  const asText = [];
  const used = new Set();
  for (const source of sources.filter((s) => s.blocks?.length)) {
    const file = originals.get(source.id);
    const direct = file && DIRECT.test(file.name);
    const base = (direct ? file.name : `${source.name}.md`).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/^\.+/, '').trim();
    const dot = base.lastIndexOf('.');
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${base.slice(0, dot)} (${n})${base.slice(dot)}`;
    used.add(name.toLowerCase());
    if (direct) files.push({ name, data: file });
    else { files.push({ name, data: `# ${source.name}\n\n${source.blocks.map(markdown).join('\n\n')}` }); asText.push(source.name); }
  }
  const o = options;
  const language = String(lang || sources[0]?.lang || 'pt-BR');
  return {
    files, asText,
    order: {
      titulo: (title || sources[0]?.name.replace(/\.[^.]+$/, '') || 'Apresentação').slice(0, 80),
      formato: o.mode === 'live' ? 'apresentador' : 'detalhado',
      idioma: LANGS[language.slice(0, 2)] || 'pt_BR',
      instrucoes: [
        o.audience && `Público: ${o.audience}.`, o.objective && `O que o público deve decidir ou entender: ${o.objective}.`,
        o.slideCount && `Cerca de ${o.slideCount} slides.`, o.figures !== 'none' && 'Explique com diagramas e gráficos sempre que o conteúdo permitir.',
        'Use só números que estão nas fontes.', o.instructions,
      ].filter(Boolean).join(' '),
    },
  };
}

const fault = (message, extra) => Object.assign(new Error(message), extra);

async function findUv(desktop) {
  const home = await desktop.os.homedir();
  for (const path of UV) if (await desktop.fs.exists(path)) return path.replace(/^~/, home);
  throw fault('falta no computador o programa "uv", que roda o NotebookLM. Instale por https://docs.astral.sh/uv/ e clique de novo.');
}

/** Roda e entrega cada linha da saída; Parar encerra o programa. */
function follow(desktop, command, args, { signal, onLine = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    const child = desktop.childProcess.spawn(command, args);
    let rest = '';
    let errors = '';
    const stop = () => { child.kill().catch(() => {}); reject(fault('Interrompido', { code: 'cancelled' })); };
    if (signal?.aborted) { stop(); return; }
    signal?.addEventListener('abort', stop, { once: true });
    child.stdout.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      lines.forEach(onLine);
    });
    child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-2000); });
    child.on('error', (error) => reject(fault(/^EPERM/.test(error.message) ? 'o app não tem permissão para rodar o NotebookLM. Abra o menu do Apresentador, em Permissions, e libere o acesso.' : error.message)));
    child.on('close', (code) => { signal?.removeEventListener('abort', stop); if (rest) onLine(rest); resolve({ code, errors: errors.trim() }); });
  });
}

/** Gera no NotebookLM e devolve { pptx, pdf }, os caminhos em Downloads. Erro com login: true pede a entrada no Google. */
export async function generate(desktop, { files, order }, { onProgress = () => {}, signal } = {}) {
  const { fs } = desktop;
  const home = await desktop.os.homedir();
  const uv = await findUv(desktop);
  const program = await fetch('notebooklm/servidor.txt');
  if (!program.ok) throw fault('o programa do NotebookLM não veio com a página. Recarregue o app.');
  const folder = `${HOME}/pedido-${Date.now()}`.replace(/^~/, home);
  await fs.mkdir(folder, { recursive: true });
  try {
    // Nome próprio: o servidor instalado no Claude Desktop não é trocado sem a pessoa pedir.
    const script = `${home}/.notebooklm-slides/apresentador.py`;
    await fs.writeFile(script, await program.text(), 'utf8');
    for (const { name, data } of files) await fs.writeFile(`${folder}/${name}`, typeof data === 'string' ? data : new Uint8Array(await data.arrayBuffer()), ...(typeof data === 'string' ? ['utf8'] : []));
    await fs.writeFile(`${folder}/pedido.json`, JSON.stringify({ ...order, arquivos: files.map((f) => `${folder}/${f.name}`) }), 'utf8');
    onProgress('Abrindo o NotebookLM (na primeira vez, baixa o programa)');
    let last = {};
    const { code, errors } = await follow(desktop, uv, ['run', '--script', script, '--pedido', `${folder}/pedido.json`], {
      signal,
      onLine: (line) => {
        try { last = JSON.parse(line); } catch { return; } // aviso solto de alguma biblioteca
        if (last.etapa) onProgress(last.etapa === 'O NotebookLM está montando os slides' ? `${last.etapa}. Costuma levar alguns minutos` : last.etapa);
      },
    });
    if (last.pronta) return last.pronta;
    throw fault(last.erro || `o programa do NotebookLM parou (código ${code}). ${errors.split('\n').at(-1)}`, { login: Boolean(last.login) });
  } finally {
    await fs.rm(folder, { recursive: true, force: true }).catch(() => {}); // só a cópia de trabalho criada aqui
  }
}

export async function login(desktop, { signal } = {}) {
  const uv = await findUv(desktop);
  const { code, errors } = await follow(desktop, uv, ['tool', 'run', '--from', 'notebooklm-py[browser]==0.8.7', 'notebooklm', 'login', '--browser', 'chrome'], { signal });
  if (code !== 0) throw fault(`o login não foi concluído. ${errors.split('\n').at(-1)}`);
  return true;
}

/** Ícone do app: um slide com três barras. */
export function appIcon() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const c = canvas.getContext('2d');
  const box = (color, x, y, w, h, r) => { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
  box('#00625A', 12, 12, 232, 232, 52);
  box('#FFFFFF', 48, 66, 160, 112, 8);
  [[66, 40], [104, 62], [142, 84]].forEach(([x, h], i) => box(i === 2 ? '#00625A' : '#9CC3BE', x, 166 - h, 28, h, 3));
  box('#FFFFFF', 122, 178, 12, 26, 0);
  box('#FFFFFF', 92, 200, 72, 10, 5);
  return canvas.toDataURL('image/png');
}
