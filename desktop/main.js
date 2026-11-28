// Nova AI computer app — opens your Nova website in its own window,
// and lets Nova use your computer. Every change pops up an "Allow?" box first.

const { app, BrowserWindow, shell, ipcMain, dialog, desktopCapturer, screen } = require("electron");
const path = require("path");
const fs = require("fs");
const fsp = fs.promises;
const { exec } = require("child_process");

const NOVA_SITE = "https://sorrymygame123-coder.github.io/nova-ai/";
const NOVA_URL = NOVA_SITE + "app.html";

const MAX_READ_BYTES = 200 * 1024; // Nova can read files up to 200 KB
const MAX_OUTPUT = 8000;           // keep command output short

// Only one Nova window at a time
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win = null;

// =========================================================
//  SETTINGS (which folder Nova can use)
// =========================================================
function configPath() {
  return path.join(app.getPath("userData"), "nova-settings.json");
}
function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), "utf8"));
  } catch (_) {
    return {};
  }
}
function saveConfig(config) {
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
}

// =========================================================
//  THE "ALLOW?" BOX
// =========================================================
async function ask(message, detail, warning = false) {
  const { response } = await dialog.showMessageBox(win, {
    type: warning ? "warning" : "question",
    title: "Nova AI",
    message,
    detail,
    buttons: ["Allow", "Don't allow"],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  return response === 0;
}

function denied() {
  return { ok: false, error: "You didn't allow it." };
}

// =========================================================
//  KEEP NOVA INSIDE YOUR FOLDER
// =========================================================
async function rootFolder() {
  const folder = loadConfig().folder;
  if (!folder) throw new Error("Pick a Nova folder first (in the sidebar).");
  return fsp.realpath(folder);
}

function isInside(root, target) {
  return target === root || target.startsWith(root + path.sep);
}

async function safeExisting(rel) {
  const root = await rootFolder();
  const full = path.resolve(root, rel || ".");
  if (!isInside(root, full)) throw new Error("Nova can only use files inside your Nova folder.");
  const real = await fsp.realpath(full); // also stops shortcuts that point outside
  if (!isInside(root, real)) throw new Error("Nova can only use files inside your Nova folder.");
  return real;
}

async function safeForWrite(rel) {
  const root = await rootFolder();
  if (!rel || !rel.trim()) throw new Error("No file name was given.");
  const full = path.resolve(root, rel.trim());
  if (!isInside(root, full) || full === root) throw new Error("Nova can only save files inside your Nova folder.");
  return { root, full };
}

// =========================================================
//  WHAT NOVA CAN DO
// =========================================================
const actions = {
  async getFolder() {
    return loadConfig().folder || null;
  },

  async pickFolder() {
    const res = await dialog.showOpenDialog(win, {
      title: "Pick the folder Nova AI can use",
      properties: ["openDirectory", "createDirectory"],
    });
    if (res.canceled || !res.filePaths[0]) return loadConfig().folder || null;
    const config = loadConfig();
    config.folder = res.filePaths[0];
    saveConfig(config);
    return config.folder;
  },

  async list(rel) {
    const dir = await safeExisting(rel);
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    const lines = [];
    for (const e of entries.slice(0, 300)) {
      if (e.isDirectory()) {
        lines.push("📁 " + e.name + "/");
      } else {
        let size = "";
        try {
          size = " (" + Math.ceil((await fsp.stat(path.join(dir, e.name))).size / 1024) + " KB)";
        } catch (_) {}
        lines.push("📄 " + e.name + size);
      }
    }
    if (entries.length > 300) lines.push("...and " + (entries.length - 300) + " more");
    return lines.length ? lines.join("\n") : "(this folder is empty)";
  },

  async read(rel) {
    const file = await safeExisting(rel);
    const stat = await fsp.stat(file);
    if (stat.isDirectory()) throw new Error("That's a folder, not a file.");
    if (stat.size > MAX_READ_BYTES) throw new Error("That file is too big for Nova to read (over 200 KB).");
    return fsp.readFile(file, "utf8");
  },

  async write(rel, content) {
    const { root, full } = await safeForWrite(rel);
    const text = String(content ?? "");
    let exists = false;
    try {
      exists = (await fsp.stat(full)).isFile();
    } catch (_) {}
    const preview = text.split("\n").slice(0, 8).join("\n");
    const ok = await ask(
      exists ? "Nova wants to REPLACE a file" : "Nova wants to create a file",
      full + "\n\n" + (exists ? "⚠️ The old file will be replaced.\n\n" : "") + "Start of the file:\n" + preview
    );
    if (!ok) return denied();
    await fsp.mkdir(path.dirname(full), { recursive: true });
    const realParent = await fsp.realpath(path.dirname(full));
    if (!isInside(root, realParent)) throw new Error("Nova can only save files inside your Nova folder.");
    await fsp.writeFile(full, text, "utf8");
    return (exists ? "Replaced " : "Created ") + full;
  },

  async open(target) {
    const t = String(target || "").trim();
    if (!t) throw new Error("Nothing to open.");

    if (/^https?:\/\//i.test(t)) {
      if (!(await ask("Nova wants to open a website", t))) return denied();
      await shell.openExternal(t);
      return "Opened " + t;
    }

    if (!(await ask("Nova wants to open something on your computer", t))) return denied();
    if (fs.existsSync(t)) {
      const err = await shell.openPath(t);
      if (err) throw new Error(err);
      return "Opened " + t;
    }
    if (process.platform !== "win32") throw new Error("Couldn't find " + t);
    if (!/^[\w .\-:\\/()+]+$/.test(t)) throw new Error("That app name has strange characters, so Nova won't open it.");
    await new Promise((resolve, reject) =>
      exec('start "" "' + t + '"', { windowsHide: true }, (err) => (err ? reject(new Error("Couldn't open " + t)) : resolve()))
    );
    return "Opened " + t;
  },

  async screenshot() {
    if (!(await ask("Nova wants to see your screen", "Nova AI will take one screenshot of your main screen and send it to Nova."))) {
      return denied();
    }
    const display = screen.getPrimaryDisplay();
    const scale = Math.min(1, 1280 / display.size.width);
    const size = {
      width: Math.round(display.size.width * scale),
      height: Math.round(display.size.height * scale),
    };

    // Hide Nova for a moment so the screenshot shows what's behind it
    win.minimize();
    await new Promise((r) => setTimeout(r, 500));
    try {
      const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: size });
      const source = sources.find((s) => s.display_id === String(display.id)) || sources[0];
      if (!source) throw new Error("Couldn't take a screenshot.");
      return "data:image/jpeg;base64," + source.thumbnail.toJPEG(70).toString("base64");
    } finally {
      win.restore();
      win.focus();
    }
  },

  async run(command) {
    const cmd = String(command || "").trim();
    if (!cmd) throw new Error("No command was given.");
    const folder = loadConfig().folder || app.getPath("home");
    const ok = await ask(
      "Nova wants to run a command",
      cmd + "\n\nFolder: " + folder + "\n\n⚠️ Only click Allow if you understand this. Commands can change or delete things on your computer.",
      true
    );
    if (!ok) return denied();
    return new Promise((resolve) => {
      exec(
        cmd,
        {
          cwd: folder,
          shell: process.platform === "win32" ? "powershell.exe" : "/bin/bash",
          timeout: 120000,
          maxBuffer: 2 * 1024 * 1024,
          windowsHide: true,
        },
        (err, stdout, stderr) => {
          let out = (String(stdout) + (stderr ? "\n" + String(stderr) : "")).trim();
          if (out.length > MAX_OUTPUT) out = "...\n" + out.slice(-MAX_OUTPUT);
          const code = err ? (err.killed ? "stopped (took too long)" : err.code ?? 1) : 0;
          resolve("Exit code: " + code + "\n" + (out || "(no output)"));
        }
      );
    });
  },
};

// Only the Nova website inside this window may use these
for (const [name, fn] of Object.entries(actions)) {
  ipcMain.handle("nova:" + name, async (event, ...args) => {
    const from = event.senderFrame && event.senderFrame.url;
    if (!from || !from.startsWith(NOVA_SITE)) return { ok: false, error: "Not allowed." };
    try {
      const result = await fn(...args);
      if (result && typeof result === "object" && result.ok === false) return result;
      return { ok: true, result };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  });
}

// =========================================================
//  WINDOW
// =========================================================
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
