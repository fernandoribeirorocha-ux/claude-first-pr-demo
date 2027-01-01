const { app, BrowserWindow } = require("electron");
const fs = require("fs");
app.commandLine.appendSwitch("no-sandbox"); app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
require("/home/user/claude-first-pr-demo/diva-desktop/app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
const D = "/tmp/claude-0/s/462070227040/scratchpad/reels/tela/";
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  w.setBounds({ x: 0, y: 0, width: 480, height: 860 }); w.webContents.setZoomFactor(1);
  const js = c => w.webContents.executeJavaScript(c).catch(e => "ERRO " + e.message);
  const foto = async n => { await espera(1200); fs.writeFileSync(D + n + ".png", (await w.webContents.capturePage()).toPNG()); };
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4500);
  await foto("01-inicio");
  for (const t of ["biblioteca", "mesa", "supervisor", "estudo", "escutar", "treino"]) { await js(`document.querySelector('[data-a="tab"][data-v="${t}"]').click(); window.scrollTo(0,0); 1`); await foto("02-" + t); }
  await js("S.tr.aberto = null; S.tr.modo = 'sim'; render(); 1"); await espera(1500); await foto("03-sim");
  await js("document.getElementById('fig-pac') && document.getElementById('fig-pac').scrollIntoView({block:'center'}); 1"); await foto("04-sim-pac");
  console.log(await js("document.title"));
  app.exit(0);
});
