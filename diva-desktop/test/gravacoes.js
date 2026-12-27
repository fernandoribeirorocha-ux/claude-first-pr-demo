// Confere que cada um dos 12 casos de estudo tem a gravação e que o arquivo carrega no modo offline.
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
app.commandLine.appendSwitch("no-sandbox");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  w.setBounds({ x: 0, y: 0, width: 1280, height: 900 });
  const js = c => w.webContents.executeJavaScript(c);
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4000);
  const ids = await js("BIB.filter(c => c.leituras).map(c => c.id)");
  for (const id of ids) {
    await js(`S.bib.aberto='${id}'; render(); 1`); await espera(300);
    const d = await js(`new Promise(r => { const a = document.querySelector('.grav-caso audio'); if (!a) return r('sem tocador'); if (a.readyState >= 1) return r(a.duration); a.onloadedmetadata = () => r(a.duration); a.onerror = () => r('erro ao carregar'); setTimeout(() => r('demorou'), 5000); })`);
    console.log(id, typeof d === "number" ? Math.round(d) + " s" : d);
  }
  await js("S.bib.aberto='va-caio'; render(); document.querySelector('.grav-caso').scrollIntoView({block:'center'}); 1"); await espera(600);
  fs.writeFileSync(process.env.FOTO, (await w.webContents.capturePage()).toPNG());
  app.exit(0);
});
