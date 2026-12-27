// Ponte mínima entre a tela inicial e o processo principal. Só a tela inicial local usa; as páginas do Claude não veem nada além disto.
const { contextBridge, ipcRenderer } = require("electron");
if (location.protocol === "file:" && /inicio\.html$/.test(location.pathname)) {
  contextBridge.exposeInMainWorld("diva", {
    abrir: (modo) => ipcRenderer.invoke("diva:abrir", modo),
    externo: (qual) => ipcRenderer.invoke("diva:externo", qual),
    ultimoModo: () => ipcRenderer.invoke("diva:ultimoModo"),
  });
}
// Modo offline: no Mac, a leitura em voz alta usa as vozes do sistema (inclusive Premium) pelo processo principal.
if (location.protocol === "file:" && /diva-offline\.html$/.test(location.pathname) && ipcRenderer.sendSync("voz:disponivel")) {
  contextBridge.exposeInMainWorld("divaVoz", {
    lista: () => ipcRenderer.invoke("voz:lista"),
    falar: (o) => ipcRenderer.invoke("voz:falar", { texto: String(o && o.texto || ""), voz: o && o.voz ? String(o.voz) : "", wpm: Number(o && o.wpm) || 0 }),
    parar: () => ipcRenderer.invoke("voz:parar"),
  });
}
