// Paciente de cinema: na sessão simulada, o vídeo da emoção certa toca no lugar do 3D (e o 3D volta se o vídeo falhar).
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
app.commandLine.appendSwitch("no-sandbox"); app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
const erros = [];
app.whenReady().then(async () => { try {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  w.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
  w.webContents.on("console-message", (e, nivel, msg) => { if (nivel >= 3) erros.push(msg.slice(0, 160)); });
  const js = c => w.webContents.executeJavaScript(c);
  await espera(3000); await js("document.getElementById('offline').click()"); await espera(4000);
  await js("document.querySelector('[data-a=\"tab\"][data-v=\"treino\"]').click(); 1"); await espera(1000);
  await js("S.tr.aberto = null; S.tr.modo = 'sim'; render(); 1"); await espera(2500);
  await js("document.getElementById('fig-pac').scrollIntoView({block:'center'}); 1"); await espera(800);
  const st = () => js("(()=>{const v=document.querySelector('#fig-pac video.cine');return v?(v.getAttribute('src')||'').split('/').pop()+' tocando='+!v.paused+' pronto='+v.readyState:'sem video'})()");
  console.log("inicio:", await st());
  for (const e of ["tristeza", "ansiedade", "vergonha", "choro", "alegria", "raiva", "desconfianca", "apatia"]) {
    await js(`figEmoDe = () => '${e}'; S.sim.iniciada = true; S.sim.turnos = [{quem:'paciente', texto:'x'}]; figAtualizar(); 1`); await espera(900);
    console.log(e + ":", await st());
    if (e === "tristeza" && process.env.FOTO) fs.writeFileSync(process.env.FOTO, (await w.webContents.capturePage()).toPNG());
  }
  await js("figEstado = () => 'falando'; figAtualizar(); 1"); await espera(900); console.log("falando:", await st());
  await js("window.DIVA_SOANDO = false; figAtualizar(); 1"); await espera(900); console.log("falando mas voz ainda não soa:", await st());
  await js("window.DIVA_SOANDO = true; figAtualizar(); 1"); await espera(900); console.log("voz soando:", await st());
  await js("delete window.DIVA_SOANDO; figEstado = () => 'silencio'; figAtualizar(); 1"); await espera(900); console.log("silêncio:", await st());
  console.log("erros:", erros.length ? erros.slice(0, 3) : "nenhum");
  app.exit(0);
} catch (e) { console.log("FALHOU:", e.message); app.exit(1); } });
