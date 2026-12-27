// O alto-falante do painel "Leituras de estudo" deve tocar a gravação de estúdio, não a voz do sistema.
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("no-sandbox");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  const js = c => w.webContents.executeJavaScript(c);
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4000);
  await js("S.bib.aberto='va-caio'; render(); 1"); await espera(1000);
  console.log("título do botão:", await js("document.querySelector('.leit-estudo .ouvir-btn').title"));
  await js("document.querySelector('.leit-estudo .ouvir-btn').click(); 1"); await espera(3000);
  console.log("após 1º clique:", await js("(()=>{const a=document.querySelector('.grav-caso audio');return (a.paused?'pausado':'tocando')+' '+a.currentTime.toFixed(1)+'s | voz do sistema: '+TTS.estado})()"));
  await js("document.querySelector('.leit-estudo .ouvir-btn').click(); 1"); await espera(500);
  console.log("após 2º clique:", await js("document.querySelector('.grav-caso audio').paused ? 'pausado' : 'tocando'"));
  app.exit(0);
});
