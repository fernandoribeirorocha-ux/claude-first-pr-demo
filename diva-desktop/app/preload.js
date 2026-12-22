// Ponte mínima entre a tela inicial e o processo principal. Só a tela inicial local usa; as páginas do Claude não veem nada além disto.
const { contextBridge, ipcRenderer } = require("electron");
if (location.protocol === "file:" && /inicio\.html$/.test(location.pathname)) {
  contextBridge.exposeInMainWorld("diva", {
    abrir: (modo) => ipcRenderer.invoke("diva:abrir", modo),
    externo: (qual) => ipcRenderer.invoke("diva:externo", qual),
    ultimoModo: () => ipcRenderer.invoke("diva:ultimoModo"),
  });
}
