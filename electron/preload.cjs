const { contextBridge, ipcRenderer } = require("electron");

const network = ipcRenderer.sendSync("network:getSync");
let updaterListener = null;

contextBridge.exposeInMainWorld("desktop", {
  legacyLoad: () => ipcRenderer.invoke("store:legacy"),
  apiUrl: typeof network?.apiUrl === "string" ? network.apiUrl : "",
  network: {
    enabled: network?.enabled === true,
    server: typeof network?.server === "string" ? network.server : "https://taskman.aamoghtech.org",
  },
  setNetwork: (value) => ipcRenderer.invoke("network:set", value),
  updaterStatus: () => ipcRenderer.invoke("updater:status"),
  installUpdate: () => ipcRenderer.invoke("updater:install"),
  dismissUpdate: () => ipcRenderer.invoke("updater:later"),
  onUpdater: (callback) => {
    if (updaterListener) ipcRenderer.removeListener("updater:status", updaterListener);
    updaterListener = (_event, status) => callback(status);
    ipcRenderer.on("updater:status", updaterListener);
  },
  clearUpdater: () => {
    if (!updaterListener) return;
    ipcRenderer.removeListener("updater:status", updaterListener);
    updaterListener = null;
  },
});
