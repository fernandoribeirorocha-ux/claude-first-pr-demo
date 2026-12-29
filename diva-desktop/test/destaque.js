// O painel que está tocando a gravação fica destacado; o botão do topo fica marcado durante a sequência.
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
app.commandLine.appendSwitch("no-sandbox");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  w.setBounds({ x: 0, y: 0, width: 1280, height: 900 });
  const js = c => w.webContents.executeJavaScript(c);
  const st = () => js("[...document.querySelectorAll('.tocando-grav')].map(x => (x.querySelector('.label')||{}).textContent).join(',') + ' | topo=' + document.getElementById('ouvir-tela').classList.contains('ativo')");
  const pular = async () => { await js("GRAV.currentTime = Math.max(0, GRAV.duration - 0.3); 1"); await espera(1500); };
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4000);
  await js("S.bib.aberto='va-caio'; render(); 1"); await espera(500);
  await js("document.querySelector('[data-a=\"ouvir-tela\"]').click(); 1"); await espera(1200); console.log("1:", await st());
  fs.writeFileSync(process.env.FOTO, (await w.webContents.capturePage()).toPNG());
  await pular(); console.log("2:", await st());
  await pular(); console.log("3:", await st());
  await js("render(); 1"); await espera(400); console.log("após render:", await st());
  await js("document.querySelector('[data-a=\"ouvir-tela\"]').click(); 1"); await espera(300); console.log("pausa:", await st());
  await js("document.querySelectorAll('[data-grav]')[1].querySelector('.ouvir-btn').click(); 1"); await espera(1000); console.log("só a fala:", await st());
  app.exit(0);
});
