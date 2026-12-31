// No app do Mac, cada paciente fala com uma voz do macOS que combina com o personagem, mesmo com a Luciana em "todas as falas".
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("no-sandbox");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  const js = c => w.webContents.executeJavaScript(c);
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4500);
  console.log("base:", await js("vozBase() && vozBase().name"), "| todas as falas:", await js("String(!!TTS.pref.unica)"));
  const casos = [["Homem 41", "{ficha:{genero:'Homem',idade:'41 anos'}}"], ["Menino 6", "{ficha:{genero:'Menino',idade:'6 anos'}}"], ["Adolescente 14", "{ficha:{genero:'Masculino',idade:'14 anos'}}"],
    ["Homem 58", "{ficha:{genero:'Homem',idade:'58 anos'}}"], ["Homem 70", "{ficha:{genero:'Homem',idade:'70 anos'}}"], ["Senhora 67", "{ficha:{genero:'Mulher',idade:'67 anos'}}"], ["Mulher 34", "{ficha:{genero:'Mulher',idade:'34 anos'}}"], ["Menina 9", "{ficha:{genero:'Menina',idade:'9 anos'}}"]];
  for (const [n, c] of casos) console.log(n, "=>", await js(`(vozPaciente(${c})||{}).name`));
  console.log("leitura (narradora):", await js("(vozPara(0).voz||{}).name"));
  app.exit(0);
});
