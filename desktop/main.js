// Nova AI computer app — opens your Nova website in its own window.
// Because this is the computer app, Nova knows it's allowed to connect to things
// (the web notice doesn't show here).

const { app, BrowserWindow, shell } = require("electron");
const path = require("path");

const NOVA_SITE = "https://sorrymygame123-coder.github.io/nova-ai/";
const NOVA_URL = NOVA_SITE + "app.html";

// Only one Nova window at a time
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 400,
    minHeight: 500,
    title: "Nova AI",
    backgroundColor: "#0f1117",
    icon: path.join(__dirname, "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.loadURL(NOVA_URL);

  // Links to other websites open in the normal browser, not inside Nova
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(NOVA_SITE)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // No internet? Show a friendly message
  win.webContents.on("did-fail-load", (_e, code, _desc, url) => {
    if (code === -3 || !url.startsWith(NOVA_SITE)) return; // -3 = cancelled, ignore
    win.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(`
        <body style="background:#0f1117;color:#e8e8ee;font-family:system-ui;display:flex;
          align-items:center;justify-content:center;height:100vh;margin:0;text-align:center">
          <div><h2>Nova AI can't connect 😕</h2>
          <p>Check your internet, then click below.</p>
          <button onclick="location.href='${NOVA_URL}'" style="padding:10px 20px;border:none;
            border-radius:10px;background:#6b7cff;color:#fff;font-size:15px;cursor:pointer">Try again</button></div>
        </body>`)
    );
  });
}

app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(createWindow);

app.on("window-all-closed", () => app.quit());
