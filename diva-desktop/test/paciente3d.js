// Paciente 3D: abre a tela de configuração da sessão simulada (onde a figura aparece), confere F3.ok,
// percorre estados e emoções e falha se houver erro no console da página.
// Uso: xvfb-run -a npx electron --no-sandbox test/paciente3d.js   (FOTO=/caminho.png grava um quadro)
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
app.commandLine.appendSwitch("no-sandbox");
require("../app/main.js");
const espera = ms => new Promise(r => setTimeout(r, ms));
const erros = [];
app.whenReady().then(async () => { try {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await espera(50);
  w.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
  w.webContents.on("console-message", (e, nivel, msg, linha, fonte) => { if (nivel >= 3) erros.push(msg + " @" + fonte + ":" + linha); });
  const js = c => Promise.race([w.webContents.executeJavaScript(c), espera(15000).then(() => { throw new Error("tempo esgotado: " + c.slice(0, 60)); })]);
  await espera(3000);
  await js("document.getElementById('offline').click()"); await espera(4000);
  await js("document.querySelector('[data-a=\"tab\"][data-v=\"treino\"]').click(); 1"); await espera(1000);
  await js("S.tr.aberto = null; S.tr.modo = 'sim'; render(); 1"); await espera(1500);
  await js("document.getElementById('fig-pac') && document.getElementById('fig-pac').scrollIntoView({block:'center'}); 1");
  let ok = false; for (let i = 0; i < 40 && !ok; i++) { await espera(250); ok = await js("!!(window.F3 ? F3.ok : (typeof F3 !== 'undefined' && F3.ok))"); }
  const info = await js("JSON.stringify({ok: F3.ok, st: F3.st, erro: F3.erro || '', fig: !!document.getElementById('fig-pac'), cv: !!document.querySelector('#fig-pac canvas')})");
  console.log("estado inicial:", info);
  // Percorre estados/emoções chamando a sincronização diretamente.
  const seq = [["silencio", "neutro"], ["falando", "tristeza"], ["falando", "ansiedade"], ["falando", "alegria"], ["escutando", "vergonha"], ["falando", "choro"], ["silencio", "raiva"], ["silencio", "desconfianca"], ["silencio", "apatia"]];
  for (const [est, emo] of seq) {
    await js(`F3.est='${est}'; F3.emo='${emo}'; F3.suja=true; ${est === "falando" ? "f3Palavra('palavra',1);" : ""} 1`); await espera(700);
  }
  // fps aproximado: conta quadros renderizados em 3 s
  const fps = await js(`new Promise(r => { let n = 0; const ren = F3.R.render.bind(F3.R); F3.R.render = (a, b) => { n++; ren(a, b); }; setTimeout(() => { F3.R.render = ren; r((n / 3).toFixed(1)); }, 3000); })`);
  console.log("fps aproximado (xvfb, render por software):", fps);
  // Movimento reduzido (prefers-reduced-motion): a câmera deve ficar no enquadramento base e nada pode quebrar.
  try { w.webContents.debugger.attach("1.3"); await w.webContents.debugger.sendCommand("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }); } catch (e) { console.log("sem emulação de movimento reduzido:", e.message); }
  await js("F3.est='falando'; F3.emo='tristeza'; F3.suja=true; 1"); await espera(1500);
  const red = await js("JSON.stringify({reduz: figReduz(), ok: F3.ok, camParada: !!F3.camB && F3.cam.position.distanceTo(F3.camB.p) < 1e-6})");
  console.log("movimento reduzido:", red);
  const R = JSON.parse(red); if (R.reduz && !R.camParada) erros.push("câmera se moveu com movimento reduzido");
  try { await w.webContents.debugger.sendCommand("Emulation.setEmulatedMedia", { features: [] }); } catch (e) {}
  if (process.env.FOTO) fs.writeFileSync(process.env.FOTO, (await w.webContents.capturePage()).toPNG());
  const fim = await js("JSON.stringify({ok: F3.ok, st: F3.st, erro: F3.erro || ''})");
  console.log("estado final:", fim);
  console.log("erros de console:", erros.length ? erros : "nenhum");
  const passou = JSON.parse(fim).ok && !erros.length;
  console.log(passou ? "PASSOU" : "FALHOU");
  app.exit(passou ? 0 : 1);
  } catch (e) { console.log("FALHOU:", e.message); app.exit(1); }
});
