// Nos casos de estudo, o alto-falante da história, da fala e das leituras toca a gravação de estúdio.
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("no-sandbox");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  const js = c => w.webContents.executeJavaScript(c);
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4000);
  const ids = await js("BIB.filter(c => c.leituras).map(c => c.id)");
  for (const id of ids) {
    await js(`S.bib.aberto='${id}'; render(); 1`); await espera(400);
    const r = [];
    for (const sel of ["[data-grav]:nth-of-type(1)", "A"]) {}
    const paineis = await js("[...document.querySelectorAll('[data-grav]')].length");
    for (let i = 0; i < paineis; i++) {
      await js(`document.querySelectorAll('[data-grav]')[${i}].querySelector('.ouvir-btn').click(); 1`);
      await espera(1500);
      r.push(await js("(GRAV.paused ? 'parado' : 'tocando') + ' ' + GRAV.getAttribute('src').split('/').pop() + ' ' + GRAV.currentTime.toFixed(1) + 's tts=' + TTS.estado"));
    }
    await js("document.querySelectorAll('[data-grav]')[1].querySelector('.ouvir-btn').click(); 1"); await espera(200);
    r.push("2º clique: " + await js("GRAV.paused ? 'pausou' : 'continua'"));
    console.log(id, "|", r.join(" | "));
  }
  app.exit(0);
});
