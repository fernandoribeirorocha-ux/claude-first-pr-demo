// Confere a ponte de vozes nativas do Mac no modo offline, com um "say" simulado (DIVA_SAY).
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("no-sandbox");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  const erros = []; w.webContents.on("console-message", (e, n, m) => { if (n >= 3) erros.push(m.slice(0, 200)); });
  const js = c => w.webContents.executeJavaScript(c);
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4000);
  console.log("ponte:", await js("String(!!window.DIVA_VOZ_MAC)"), "| vozes pt:", await js("vozesPt().map(v=>v.name).join(', ')"), "| escolhida:", await js("vozBase() && vozBase().name"));
  console.log("limpa:", await js("limparFala('Winnicott, Freud e Klein; Lacan e Bion falam do setting e do holding.')"));
  await js("tocar([{texto:'Primeira frase do teste. Segunda frase sobre Winnicott.'}], 'Teste'); 1"); await espera(2500);
  console.log("estado após fala:", await js("TTS.estado"));
  await js("tocar([{texto:'Frase longa que será interrompida no meio. Outra frase.'}], 'Teste'); setTimeout(pararTTS, 100); 1"); await espera(1500);
  console.log("estado após parar:", await js("TTS.estado"), "| erros:", erros.length, erros.slice(0,3));
  app.exit(0);
});
