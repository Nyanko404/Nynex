const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  invoke: async (op, data) => {
    const res = await ipcRenderer.invoke("action", op, data);
    if (res.error) throw Error(res.error);
    return res.value;
  },
  listen: (fn) => {
    const handle = (e, v) => fn(v);
    ipcRenderer.on("update", handle);
    return () => ipcRenderer.removeListener("update", handle);
  },
});
