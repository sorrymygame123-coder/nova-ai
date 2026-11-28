// Tells the Nova page "you're inside the computer app".
// Later, the Roblox Studio and computer connections get added here.
const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("novaDesktop", {
  version: "1.0.0",
  platform: process.platform,
});
