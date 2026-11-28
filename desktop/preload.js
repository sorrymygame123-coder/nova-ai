// Tells the Nova page "you're inside the computer app" and gives it the computer tools.
// Every tool that changes something asks you with an "Allow?" box first (see main.js).
const { contextBridge, ipcRenderer } = require("electron");

const call = (name, ...args) => ipcRenderer.invoke("nova:" + name, ...args);

contextBridge.exposeInMainWorld("novaDesktop", {
  version: "1.1.0",
  platform: process.platform,
  computer: {
    getFolder: () => call("getFolder"),
    pickFolder: () => call("pickFolder"),
    list: (folder) => call("list", folder),
    read: (file) => call("read", file),
    write: (file, content) => call("write", file, content),
    open: (target) => call("open", target),
    screenshot: () => call("screenshot"),
    run: (command) => call("run", command),
  },
});
