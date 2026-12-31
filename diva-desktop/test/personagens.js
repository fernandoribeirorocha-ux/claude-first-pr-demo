// Cada caso da sessão simulada mostra o personagem certo (gênero e idade) e usa o vídeo dele.
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("no-sandbox"); app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
const erros = [];
app.whenReady().then(async () => { try {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  w.webContents.on("console-message", (e, nivel, msg) => { if (nivel >= 3) erros.push(msg.slice(0, 160)); });
  const js = c => w.webContents.executeJavaScript(c);
  await espera(3000); await js("document.getElementById('offline').click()"); await espera(4000);
  const tab = await js(`JSON.stringify([...(typeof CASOS_TREINO!=='undefined'?CASOS_TREINO:[]), ...bibSim()].map(c => personagemCaso(c) + ' · ' + (c.titulo||'').slice(0,28)))`);
  const L = [...new Set(JSON.parse(tab))]; const cont = {}; L.forEach(x => { const p = x.split(' · ')[0]; cont[p] = (cont[p] || 0) + 1; });
  console.log("contagem:", JSON.stringify(cont)); console.log(L.join("\n"));
  await js("document.querySelector('[data-a=\"tab\"][data-v=\"treino\"]').click(); 1"); await espera(1000);
  await js("S.tr.aberto = null; S.tr.modo = 'sim'; render(); 1"); await espera(2500);
  const st = () => js("(()=>{const v=document.querySelector('#fig-pac video.cine');return v?(v.getAttribute('src')||'').split('/').pop()+' pronto='+v.readyState:'sem video'})()");
  for (const [pers, emo, fala] of [["homem","raiva",0],["homem","vergonha",1],["menino","choro",0],["menina","ansiedade",1],["adolescente","tristeza",1],["idosa","neutro",0],["mulher","alegria",1]]) {
    await js(`personagemAtual = () => '${pers}'; figEmoDe = () => '${emo}'; figEstado = () => '${fala ? "falando" : "silencio"}'; window.DIVA_SOANDO = ${!!fala}; S.sim.iniciada = true; S.sim.turnos = [{quem:'paciente', texto:'x'}]; figAtualizar(); 1`); await espera(1200);
    console.log(pers, emo, fala ? "falando" : "calado", "=>", await st());
  }
  console.log("erros:", erros.length ? erros.slice(0, 3) : "nenhum");
  app.exit(0);
} catch (e) { console.log("FALHOU:", e.message); app.exit(1); } });
