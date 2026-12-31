// Se a verificação do claude.ai ficar presa, o app abre o completo no navegador e passa ao modo offline.
// Uso: DIVA_URL_COMPLETO=http://127.0.0.1:PORTA/ xvfb-run -a npx electron --no-sandbox test/verificacao.js
const { app, BrowserWindow, shell, dialog } = require("electron");
app.commandLine.appendSwitch("no-sandbox");
const abertos = []; shell.openExternal = u => { abertos.push(u); return Promise.resolve(); };
dialog.showMessageBox = () => Promise.resolve({ response: 0 });
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  await espera(1500);
  const { Menu } = require("electron"); Menu.getApplicationMenu().items[0].submenu.items.find(i => /completo/.test(i.label)).click();
  await espera(3000); console.log("após 3 s:", w.webContents.getTitle(), "| navegador:", abertos.length);
  await espera(24000); console.log("após 27 s:", w.webContents.getURL().split("/").pop(), "| navegador:", abertos);
  app.exit(0);
});
