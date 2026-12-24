// Passeio pelo app: abertura, tela inicial, modo offline, cena 3D. Usado para gravar a tela.
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("no-sandbox");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  w.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
  const js = c => w.webContents.executeJavaScript(c).catch(e => console.log("erro:", e.message));
  await espera(9500);                       // abertura + tela inicial
  await js("document.getElementById('offline').focus(); 1"); await espera(900);
  await js("document.getElementById('offline').click(); 1"); await espera(4500);   // biblioteca do modo offline
  await js("window.scrollTo({top:600,behavior:'smooth'}); 1"); await espera(2500);
  await js("irPara('treino'); 1"); await espera(2500);
  await js("document.querySelector('[data-a=\"tr-modo\"][data-v=\"sim\"]').click(); 1"); await espera(4000);
  await js("document.getElementById('fig-pac').scrollIntoView({block:'center',behavior:'smooth'}); 1"); await espera(6000); // cena 3D
  await js("history.length"); 
  app.exit(0);
});
