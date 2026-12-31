// Divã Psicanalítico para computador.
// Uma janela própria com dois modos: o app completo, publicado no Claude e com IA pela conta do usuário,
// e o modo offline, a demonstração embutida que roda sem internet.
const { app, BrowserWindow, Menu, shell, ipcMain, session, dialog } = require("electron");
const path = require("path");
const fs = require("fs");

const URL_COMPLETO = process.env.DIVA_URL_COMPLETO || "https://claude.ai/artifact/FbGN3vidKQbuWVz8siAjNA"; // a variável serve só aos testes
const URL_APRESENTACAO = "https://claude.ai/artifact/MbBtAkDFchSNzptcqEcttC";
const ARQ_INICIO = path.join(__dirname, "inicio.html");
const ARQ_OFFLINE = path.join(__dirname, "offline", "diva-offline.html");
const PARTICAO = "persist:diva";

// Dentro da janela ficam só o Claude e as páginas de login; qualquer outro endereço abre no navegador do sistema.
const HOSTS_DENTRO = [/(^|\.)claude\.ai$/, /(^|\.)anthropic\.com$/, /(^|\.)claudeusercontent\.com$/, /^accounts\.google\.com$/, /^appleid\.apple\.com$/];
const pathUrl = (p) => new URL("file://" + (process.platform === "win32" ? "/" : "") + p.replace(/\\/g, "/")).pathname;
const dentro = (url) => {
  try {
    const u = new URL(url);
    if (u.protocol === "file:") return u.pathname.startsWith(pathUrl(__dirname));
    return u.protocol === "https:" && HOSTS_DENTRO.some((re) => re.test(u.hostname));
  } catch (e) { return false; }
};

// Preferências simples (tamanho da janela, último modo), em JSON na pasta de dados do app.
const ARQ_PREF = () => path.join(app.getPath("userData"), "preferencias.json");
const lerPref = () => { try { return JSON.parse(fs.readFileSync(ARQ_PREF(), "utf8")); } catch (e) { return {}; } };
const gravarPref = (p) => { try { fs.writeFileSync(ARQ_PREF(), JSON.stringify({ ...lerPref(), ...p }, null, 2)); } catch (e) {} };

let janela = null;

function abrir(modo) {
  if (!janela) return;
  if (modo === "completo" || modo === "offline") gravarPref({ ultimoModo: modo });
  if (modo === "completo") { janela.loadURL(URL_COMPLETO); vigiarVerificacao(); }
  else if (modo === "offline") janela.loadFile(ARQ_OFFLINE);
  else janela.loadFile(ARQ_INICIO);
}

// A verificação de segurança do claude.ai (Cloudflare) às vezes fica presa em ciclo dentro de apps.
// Se depois de 20 s a página ainda estiver nela, o Divã completo abre no navegador do sistema e o app passa ao modo offline.
let vigia = null;
const naVerificacao = () => {
  if (!janela) return false;
  const t = janela.webContents.getTitle() || "", u = janela.webContents.getURL() || "";
  return /um momento|just a moment|verifica|attention required|checking your browser/i.test(t) || /cdn-cgi\/challenge|__cf_chl/.test(u);
};
function vigiarVerificacao() {
  clearTimeout(vigia); const inicio = Date.now();
  const checar = () => {
    if (!janela || !String(janela.webContents.getURL()).startsWith(new URL(URL_COMPLETO).origin)) return;
    if (!naVerificacao()) { if (Date.now() - inicio < 8000) vigia = setTimeout(checar, 2000); return; }
    if (Date.now() - inicio < 20000) { vigia = setTimeout(checar, 2000); return; }
    shell.openExternal(URL_COMPLETO); gravarPref({ ultimoModo: "offline" }); janela.loadFile(ARQ_OFFLINE);
    dialog.showMessageBox(janela, { type: "info", title: "Divã completo no navegador", message: "A verificação de segurança do claude.ai travou dentro do app.", detail: "Abri o Divã completo (com IA) no seu navegador, onde ela passa sozinha. Aqui no app ficou o modo offline, com a paciente de cinema e as gravações. Para tentar de novo dentro do app: menu Divã → Divã completo (Cmd + 1).", buttons: ["Entendi"] });
  };
  vigia = setTimeout(checar, 4000);
}

function criarJanela() {
  const b = lerPref().janela || {};
  janela = new BrowserWindow({
    width: b.width || 1280, height: b.height || 860, x: b.x, y: b.y, minWidth: 380, minHeight: 520,
    title: "Divã Psicanalítico", backgroundColor: "#ECEFEA", icon: path.join(__dirname, "icone.png"), show: false,
    webPreferences: { partition: PARTICAO, preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  });
  janela.once("ready-to-show", () => { if (b.maximizada) janela.maximize(); janela.show(); });
  const lembrar = () => {
    if (janela.isMinimized()) return;
    if (janela.isMaximized()) gravarPref({ janela: { ...(lerPref().janela || {}), maximizada: true } });
    else gravarPref({ janela: { ...janela.getBounds(), maximizada: false } });
  };
  janela.on("resize", lembrar); janela.on("move", lembrar);
  janela.on("closed", () => { janela = null; });

  const wc = janela.webContents;
  wc.on("will-navigate", (ev, url) => { if (!dentro(url)) { ev.preventDefault(); shell.openExternal(url); } });
  wc.setWindowOpenHandler(({ url }) => {
    if (dentro(url)) return { action: "allow", overrideBrowserWindowOptions: { width: 560, height: 720, autoHideMenuBar: true, webPreferences: { partition: PARTICAO, contextIsolation: true, sandbox: true } } };
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  wc.on("did-fail-load", (ev, codigo, descricao, url, principal) => {
    if (!principal || codigo === -3) return; // -3 = navegação cancelada
    if (String(url).startsWith("https://claude.ai")) {
      dialog.showMessageBox(janela, { type: "warning", title: "Sem conexão", message: "Não foi possível abrir o Divã completo.", detail: "Verifique a internet. Enquanto isso, o modo offline funciona com os exemplos prontos.", buttons: ["Abrir o modo offline", "Voltar ao início"] })
        .then(({ response }) => abrir(response === 0 ? "offline" : "inicio"));
    }
  });
  abrir("inicio");
}

function montarMenu() {
  const mac = process.platform === "darwin";
  const nav = () => janela && janela.webContents.navigationHistory;
  const modelo = [
    ...(mac ? [{ role: "appMenu" }] : []),
    { label: "Divã", submenu: [
      { label: "Início", accelerator: "CmdOrCtrl+Shift+H", click: () => abrir("inicio") },
      { label: "Divã completo (com IA)", accelerator: "CmdOrCtrl+1", click: () => abrir("completo") },
      { label: "Modo offline (demonstração)", accelerator: "CmdOrCtrl+2", click: () => abrir("offline") },
      { type: "separator" },
      { label: "Abrir esta página no navegador", click: () => { const u = janela && janela.webContents.getURL(); if (u && u.startsWith("https://")) shell.openExternal(u); } },
      { label: "Apresentação do projeto", click: () => shell.openExternal(URL_APRESENTACAO) },
      { type: "separator" },
      mac ? { role: "close", label: "Fechar janela" } : { role: "quit", label: "Sair" },
    ] },
    { label: "Editar", submenu: [
      { role: "undo", label: "Desfazer" }, { role: "redo", label: "Refazer" }, { type: "separator" },
      { role: "cut", label: "Recortar" }, { role: "copy", label: "Copiar" }, { role: "paste", label: "Colar" }, { role: "selectAll", label: "Selecionar tudo" },
    ] },
    { label: "Ver", submenu: [
      { label: "Voltar", accelerator: "Alt+Left", click: () => { const h = nav(); if (h && h.canGoBack()) h.goBack(); } },
      { label: "Avançar", accelerator: "Alt+Right", click: () => { const h = nav(); if (h && h.canGoForward()) h.goForward(); } },
      { role: "reload", label: "Recarregar" }, { type: "separator" },
      { role: "resetZoom", label: "Tamanho normal" }, { role: "zoomIn", label: "Aumentar" }, { role: "zoomOut", label: "Diminuir" }, { type: "separator" },
      { role: "togglefullscreen", label: "Tela cheia" },
    ] },
    { label: "Ajuda", submenu: [
      { label: "Sobre o Divã Psicanalítico", click: () => dialog.showMessageBox(janela, { type: "info", title: "Sobre", message: "Divã Psicanalítico " + app.getVersion(), detail: "Ferramenta de estudo da escuta psicanalítica. Não atende paciente e não substitui supervisão nem análise pessoal.\n\nUm projeto de Fernando Ribeiro Rocha." }) },
      { label: "Abrir a pasta de dados do app", click: () => shell.openPath(app.getPath("userData")) },
      { label: "Ferramentas de desenvolvedor", accelerator: "CmdOrCtrl+Alt+I", click: () => janela && janela.webContents.toggleDevTools() },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(modelo));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
// Vozes do próprio macOS pelo comando "say". Ele alcança as vozes Premium e Melhoradas baixadas no Mac,
// que o motor de voz do Chromium nem sempre oferece. Só o modo offline (arquivo local) usa esta ponte.
const { execFile, spawn } = require("child_process");
const SAY = process.env.DIVA_SAY || "/usr/bin/say";
const VOZ_NATIVA = process.platform === "darwin" || !!process.env.DIVA_SAY;
let falaAtual = null;
function pararFala() { if (falaAtual) { try { falaAtual.kill(); } catch (e) {} falaAtual = null; } }
function registrarVozNativa() {
  ipcMain.on("voz:disponivel", ev => { ev.returnValue = VOZ_NATIVA; });
  if (!VOZ_NATIVA) return;
  ipcMain.handle("voz:lista", () => new Promise(r => execFile(SAY, ["-v", "?"], { timeout: 8000 }, (e, out) => r(e ? [] : String(out).split("\n")
    .map(l => l.match(/^(.+?)\s+([a-z]{2,3}_[A-Z0-9]{2,3})\s+#/)).filter(Boolean).map(m => ({ name: m[1].trim(), lang: m[2].replace("_", "-") }))))));
  ipcMain.handle("voz:falar", (ev, o) => new Promise(r => {
    pararFala();
    const args = [];
    if (o && o.voz) args.push("-v", String(o.voz));
    if (o && o.wpm) args.push("-r", String(Math.round(Math.min(400, Math.max(90, o.wpm)))));
    const p = spawn(SAY, args, { stdio: ["pipe", "ignore", "ignore"] });
    falaAtual = p;
    p.on("error", () => r("erro"));
    p.on("close", code => { if (falaAtual === p) falaAtual = null; r(code === 0 ? "fim" : "interrompido"); });
    p.stdin.on("error", () => {});
    p.stdin.end(String((o && o.texto) || "").slice(0, 5000));
  }));
  ipcMain.handle("voz:parar", () => { pararFala(); });
  app.on("before-quit", pararFala);
}

  app.on("second-instance", () => { if (janela) { if (janela.isMinimized()) janela.restore(); janela.focus(); } });
  app.whenReady().then(() => {
    // Sem a marca "Electron" no agente do navegador, as páginas de login tratam a janela como um navegador comum.
    app.userAgentFallback = app.userAgentFallback.replace(/ Electron\/\S+/, "").replace(/ diva-psicanalitico\/\S+/i, "").replace(/ Div\S* Psicanal\S*\/\S+/, "");
    const ses = session.fromPartition(PARTICAO);
    ses.setUserAgent(app.userAgentFallback);
    // Microfone (ditado), área de transferência e tela cheia, só para o próprio app e o Claude.
    const permitidas = new Set(["media", "clipboard-read", "clipboard-sanitized-write", "fullscreen", "notifications"]);
    ses.setPermissionRequestHandler((wc, perm, ok, det) => ok(permitidas.has(perm) && dentro((det && det.requestingUrl) || wc.getURL())));
    ipcMain.handle("diva:abrir", (ev, modo) => abrir(["completo", "offline", "inicio"].includes(modo) ? modo : "inicio"));
    ipcMain.handle("diva:externo", (ev, qual) => { if (qual === "apresentacao") shell.openExternal(URL_APRESENTACAO); });
    ipcMain.handle("diva:ultimoModo", () => lerPref().ultimoModo || "");
    registrarVozNativa();
    montarMenu();
    criarJanela();
    app.on("activate", () => { if (!janela) criarJanela(); });
  });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}
