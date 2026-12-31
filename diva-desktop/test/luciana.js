// No app do Mac, a melhor Luciana instalada fala em todas as falas (com um "say" simulado em DIVA_SAY).
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("no-sandbox");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  const js = c => w.webContents.executeJavaScript(c);
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4500);
  console.log("voz escolhida:", await js("vozBase() && vozBase().name"), "| todas as falas:", await js("String(!!TTS.pref.unica)"));
  console.log("paciente:", await js("(vozPaciente({ficha:{genero:'Homem'}})||{}).name"), "| autor 2:", await js("(vozPara(2).voz||{}).name"));
  await js("tocar([{texto:'Teste da Luciana.'}], 'Teste'); 1"); await espera(1500);
  app.exit(0);
});
