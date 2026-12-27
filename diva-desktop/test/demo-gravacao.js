// Passeio gravável: modo offline, casos de estudo, ficha do Caio e o tocador da gravação de estúdio.
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("no-sandbox");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  w.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
  const js = c => w.webContents.executeJavaScript(c);
  await espera(5000);
  await js("document.getElementById('offline').click()"); await espera(4500);
  await js("S.bib.filtro='treino'; render(); scrollTo({top:0}); 1"); await espera(3000);
  await js("S.bib.aberto='va-caio'; render(); scrollTo({top:0}); 1"); await espera(3500);
  await js("document.querySelector('.grav-caso').scrollIntoView({block:'center', behavior:'smooth'}); 1"); await espera(2500);
  console.log("T_PLAY", Date.now());
  await js("document.querySelector('.grav-caso audio').play().then(()=>1)");
  await espera(14000);
  console.log("tocando:", await js("(()=>{const a=document.querySelector('.grav-caso audio');return !a.paused+' '+a.currentTime.toFixed(1)+'s de '+a.duration.toFixed(0)+'s'})()"));
  await js("document.querySelector('.leit').scrollIntoView({block:'start', behavior:'smooth'}); 1"); await espera(6000);
  console.log("tocando:", await js("(()=>{const a=document.querySelector('.grav-caso audio');return !a.paused+' '+a.currentTime.toFixed(1)+'s'})()"));
  app.exit(0);
});
