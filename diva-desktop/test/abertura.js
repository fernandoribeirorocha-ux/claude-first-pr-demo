const { app, BrowserWindow } = require("electron");
const path = require("path"), fs = require("fs");
const saida = process.env.SAIDA; fs.mkdirSync(saida, { recursive: true });
app.commandLine.appendSwitch("no-sandbox");
require("../app/main.js");
app.whenReady().then(async () => {
  let w; while (!(w = BrowserWindow.getAllWindows()[0])) await new Promise(r => setTimeout(r, 50));
  await new Promise(r => w.webContents.once("did-finish-load", r));
  const t0 = Date.now();
  for (const t of [800, 1500, 2400, 3300, 4300, 6000, 7600]) {
    await new Promise(r => setTimeout(r, Math.max(0, t - (Date.now() - t0))));
    fs.writeFileSync(path.join(saida, "q-" + t + ".png"), (await w.webContents.capturePage()).toPNG());
  }
  console.log("abertura ainda presente no fim:", await w.webContents.executeJavaScript("!!document.getElementById('abertura')"), "| main inert:", await w.webContents.executeJavaScript("document.querySelector('main').inert"));
  await w.webContents.executeJavaScript("location.reload()"); await new Promise(r => setTimeout(r, 1200));
  console.log("ao voltar ao início, abertura reaparece?", await w.webContents.executeJavaScript("!!document.getElementById('abertura')"));
  app.exit(0);
});
