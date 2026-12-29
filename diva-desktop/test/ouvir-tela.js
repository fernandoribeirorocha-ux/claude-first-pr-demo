// O botão "Ouvir esta tela" numa ficha com gravação toca história, fala e leituras em sequência.
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("no-sandbox");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  const js = c => w.webContents.executeJavaScript(c);
  const st = () => js("(GRAV.paused?'parado':'tocando')+' '+(GRAV.getAttribute('src')||'').split('/').pop()+' tts='+TTS.estado");
  const pular = async () => { await js("GRAV.currentTime = Math.max(0, GRAV.duration - 0.3); 1"); await espera(1500); };
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4000);
  for (const id of ["va-caio", "dora", "au-presente"]) {
    await js(`S.bib.aberto='${id}'; render(); 1`); await espera(500);
    const r = [];
    await js("document.querySelector('[data-a=\"ouvir-tela\"]').click(); 1"); await espera(1500); r.push(await st());
    await pular(); r.push(await st());
    await pular(); r.push(await st());
    await js("document.querySelector('[data-a=\"ouvir-tela\"]').click(); 1"); await espera(300); r.push("clique: " + await st());
    await js("document.querySelector('[data-a=\"ouvir-tela\"]').click(); 1"); await espera(800); r.push("clique: " + await st());
    await js("pararGrav(); 1");
    console.log(id, "|", r.join(" | "));
  }
  app.exit(0);
});
