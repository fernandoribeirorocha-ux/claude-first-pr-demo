// No app do Mac, "Ajustar a voz do paciente" deixa escolher a voz do macOS de cada personagem, e a escolha vale na sessão.
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("no-sandbox");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  const erros = []; w.webContents.on("console-message", (e, l, m) => { if (l >= 3) erros.push(m.slice(0, 150)); });
  const js = c => w.webContents.executeJavaScript(c);
  await espera(2500); await js("document.getElementById('offline').click()"); await espera(4500);
  await js("document.querySelector('[data-a=\"tab\"][data-v=\"treino\"]').click(); 1"); await espera(800);
  await js("S.tr.aberto = null; S.tr.modo = 'sim'; S.sim.labAberto = true; render(); 1"); await espera(1500);
  console.log("listas:", await js("[...document.querySelectorAll('select[id^=mv-]')].map(s=>s.id+'='+s.selectedOptions[0].text).join(' | ')"));
  await js("const s=document.getElementById('mv-homem'); s.value=[...s.options].find(o=>/Rocko/.test(o.value)).value; s.dispatchEvent(new Event('change',{bubbles:true})); 1"); await espera(1500);
  console.log("homem agora:", await js("(vozPaciente({ficha:{genero:'Homem',idade:'41 anos'}})||{}).name"), "| menino:", await js("(vozPaciente({ficha:{genero:'Menino',idade:'6 anos'}})||{}).name"));
  await js("document.querySelector('[data-a=mv-ouvir][data-v=idosa]').click(); 1"); await espera(1500);
  console.log("erros:", erros.length ? erros.slice(0, 3) : "nenhum");
  app.exit(0);
});
