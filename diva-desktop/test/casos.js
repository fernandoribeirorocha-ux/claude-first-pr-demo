// Confere os casos novos: biblioteca, filtro "Casos de estudo", ficha com leituras e sessão simulada.
const { app, BrowserWindow } = require("electron");
const path = require("path"), fs = require("fs");
const saida = process.env.SAIDA; fs.mkdirSync(saida, { recursive: true });
app.commandLine.appendSwitch("no-sandbox");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  w.setBounds({ x: 0, y: 0, width: 1280, height: 900 });
  const erros = []; w.webContents.on("console-message", (e, n, m) => { if (n >= 3) erros.push(m.slice(0, 200)); });
  const js = c => w.webContents.executeJavaScript(c);
  const foto = async n => fs.writeFileSync(path.join(saida, n + ".png"), (await w.webContents.capturePage()).toPNG());
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4000);
  console.log(await js(`JSON.stringify({bib: BIB.length, estudo: BIB.filter(c=>c.escola==='treino').length, treinoSim: CASOS_TREINO.length, bibSim: bibSim().length, filtros: FILTROS.map(f=>f[1]).join(',')})`));
  await js("S.bib.filtro='treino'; render(); 1"); await espera(800); await foto("1-filtro");
  await js("S.bib.aberto='va-renata'; render(); scrollTo(0,0); 1"); await espera(800); await foto("2-renata");
  await js("document.querySelector('.leit-estudo').scrollIntoView(); 1"); await espera(500); await foto("3-renata-leituras");
  await js("S.bib.aberto='cl-jovem'; S.bib.filtro='todos'; render(); document.querySelector('.leit-estudo').scrollIntoView(); 1"); await espera(800); await foto("4-jovem-leituras");
  await js("S.bib.aberto='au-presente'; render(); scrollTo(0,0); 1"); await espera(800); await foto("5-aula");
  await js("S.bib.aberto=null; render(); irPara('treino'); 1"); await espera(1500);
  console.log("sim ok:", await js("typeof casoPorId('ia-davi')==='object' && !!casoPorId('ia-davi') && origemCasoTxt(casoPorId('ia-davi')).slice(0,40)"));
  console.log("erros:", erros.length, erros.slice(0, 4));
  app.exit(0);
});
