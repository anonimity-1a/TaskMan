import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, session, Tray } from "electron";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const isDev = !app.isPackaged;

const UPDATE_FEED = "https://taskman.aamoghtech.org/updates";
const DEFAULT_SERVER = "https://taskman.aamoghtech.org";
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

app.setAppUserModelId("org.aamoghtech.taskman");
app.setPath("userData", path.join(app.getPath("appData"), "TaskMan"));

let appOrigin = null;
let mainWindow = null;
let tray = null;
let stopEmbedded = null;
let shuttingDown = false;
let notedTray = false;
let autoUpdater = null;
let installRequested = false;
let updateTimer = null;
let network = { enabled: false, server: DEFAULT_SERVER };
let updateState = {
  phase: "idle",
  version: null,
  percent: null,
  dismissed: false,
  message: null,
};

const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:8787",
  "http://127.0.0.1:8787",
]);

const legacyFile = () => path.join(app.getPath("appData"), "local-tasks", "data.json");
const connectionFile = () => path.join(app.getPath("userData"), "connection.json");

const normalizeServer = (value) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password || url.search || url.hash) return null;
  const pathname = url.pathname.replace(/\/+$/, "");
  if (pathname && pathname !== "/api") return null;
  return url.origin;
};

const publicNetwork = () => ({
  enabled: network.enabled,
  server: network.server,
  apiUrl: network.enabled ? `${network.server}/api` : "",
});

const loadConnection = async () => {
  try {
    const parsed = JSON.parse(await readFile(connectionFile(), "utf8"));
    network = {
      enabled: parsed?.network === true,
      server: normalizeServer(parsed?.server) ?? DEFAULT_SERVER,
    };
  } catch {
    network = { enabled: false, server: DEFAULT_SERVER };
  }
};

const isUpdateFeed = (url) => {
  try {
    const parsed = new URL(url);
    const feed = new URL(UPDATE_FEED);
    if (parsed.origin !== feed.origin) return false;
    const pathName = parsed.pathname.replace(/\/+$/, "") || "/";
    const feedPath = feed.pathname.replace(/\/+$/, "") || "/";
    return pathName === feedPath || pathName.startsWith(`${feedPath}/`);
  } catch {
    return false;
  }
};

const isAllowedUrl = (url) => {
  if (
    url.startsWith("file://") ||
    url.startsWith("devtools://") ||
    url.startsWith("blob:") ||
    url.startsWith("data:")
  ) {
    return true;
  }
  if (isUpdateFeed(url)) return true;
  try {
    const origin = new URL(url).origin;
    if (appOrigin && origin === appOrigin) return true;
    if (network.enabled) {
      const serverOrigin = new URL(network.server).origin;
      if (origin === serverOrigin) return true;
    }
    return allowedOrigins.has(origin);
  } catch {
    return false;
  }
};

const installRequestGuard = () => {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ["*://*/*"] }, (details, callback) => {
    callback({ cancel: !isAllowedUrl(details.url) });
  });
};

const createWindow = (url) => {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    title: "TaskMan",
    backgroundColor: "#fafaf9",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(root, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => window.show());
  window.webContents.on("did-fail-load", () => window.show());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (!isAllowedUrl(url)) event.preventDefault();
  });

  window.on("close", (event) => {
    if (isDev || shuttingDown) return;
    event.preventDefault();
    window.hide();
    if (notedTray || !tray) return;
    notedTray = true;
    try {
      tray.displayBalloon({
        iconType: "info",
        title: "TaskMan is still running",
        content: "TaskMan stays in the system tray. Right-click the icon and choose Quit to close it.",
      });
    } catch {
      /* The window is already hidden. */
    }
  });

  window.loadURL(url);
  mainWindow = window;
};

const createTray = () => {
  const image = nativeImage.createFromPath(path.join(root, "tray.png"));
  tray = new Tray(image.isEmpty() ? nativeImage.createFromPath(path.join(root, "icon.ico")) : image);
  tray.setToolTip("TaskMan");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open TaskMan", click: () => focusWindow() },
      { type: "separator" },
      { label: "Quit", click: () => app.quit() },
    ]),
  );
  tray.on("click", () => focusWindow());
  tray.on("double-click", () => focusWindow());
};

const ensureSecret = async (userData) => {
  const file = path.join(userData, "jwt-secret");
  try {
    const existing = (await readFile(file, "utf8")).trim();
    if (existing.length >= 32) return existing;
  } catch {
    /* A new install has no secret yet. */
  }
  const secret = randomBytes(32).toString("hex");
  await mkdir(userData, { recursive: true });
  await writeFile(file, secret, { encoding: "utf8", mode: 0o600 });
  return secret;
};

const distDirectory = () => {
  const unpacked = path.join(process.resourcesPath, "app.asar.unpacked", "dist");
  if (existsSync(unpacked)) return unpacked;
  return path.join(app.getAppPath(), "dist");
};

const startEmbeddedServer = async () => {
  const userData = app.getPath("userData");
  await mkdir(userData, { recursive: true });
  process.env.TASKMAN_EMBEDDED = "1";
  process.env.TASKMAN_HOST = "127.0.0.1";
  process.env.TASKMAN_JWT_SECRET = await ensureSecret(userData);
  process.env.TASKMAN_DATA = path.join(userData, "taskman.json");
  process.env.TASKMAN_DIST = distDirectory();
  process.env.NODE_ENV = "production";
  delete process.env.TASKMAN_LEGACY;

  const server = await import("../server/index.mjs");
  stopEmbedded = server.stopServer;
  for (let port = 8791; port < 8811; port += 1) {
    process.env.PORT = String(port);
    try {
      await server.startServer();
      return port;
    } catch (error) {
      if (error?.code !== "EADDRINUSE") throw error;
    }
  }
  throw new Error("TaskMan could not find a free port.");
};

const focusWindow = () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
};

const sendUpdate = () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send("updater:status", updateState);
};

const canUpdate = () =>
  app.isPackaged &&
  process.platform === "win32" &&
  !process.env.PORTABLE_EXECUTABLE_DIR &&
  !process.env.PORTABLE_EXECUTABLE_FILE;

const loadAutoUpdater = () => {
  if (!autoUpdater) autoUpdater = require("electron-updater").autoUpdater;
  return autoUpdater;
};

const beginInstall = () => {
  if (shuttingDown) return;
  installRequested = false;
  loadAutoUpdater().quitAndInstall(true, true);
};

const startUpdater = () => {
  if (!canUpdate() || updateTimer) return;
  const updater = loadAutoUpdater();
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.verifyUpdateCodeSignature = async () => null;
  updater.setFeedURL({ provider: "generic", url: UPDATE_FEED });

  updater.on("update-available", (info) => {
    updateState = {
      phase: updateState.phase === "downloading" || updateState.phase === "downloaded" ? updateState.phase : "available",
      version: info?.version ?? updateState.version,
      percent: updateState.percent,
      dismissed: updateState.dismissed,
      message: null,
    };
    sendUpdate();
  });

  updater.on("download-progress", (progress) => {
    const percent = Number.isFinite(progress?.percent) ? progress.percent : updateState.percent;
    updateState = { ...updateState, phase: "downloading", percent, message: null };
    sendUpdate();
  });

  updater.on("update-downloaded", (info) => {
    updateState = {
      phase: "downloaded",
      version: info?.version ?? updateState.version,
      percent: 100,
      dismissed: updateState.dismissed,
      message: null,
    };
    sendUpdate();
    if (installRequested && !updateState.dismissed) beginInstall();
  });

  updater.on("error", () => {
    if (updateState.phase === "downloading" || installRequested) {
      installRequested = false;
      updateState = {
        phase: updateState.version ? "available" : "idle",
        version: updateState.version,
        percent: null,
        dismissed: updateState.dismissed,
        message: "Could not download the update.",
      };
      sendUpdate();
    }
  });

  const check = () => {
    updater.checkForUpdates().catch(() => undefined);
  };
  check();
  updateTimer = setInterval(check, CHECK_INTERVAL_MS);
};

ipcMain.on("network:getSync", (event) => {
  event.returnValue = publicNetwork();
});

ipcMain.handle("network:set", async (_event, payload) => {
  const server = normalizeServer(payload?.server);
  if (!server) {
    return { ok: false, error: "Enter a server address like https://taskman.aamoghtech.org." };
  }
  const enabled = payload?.enabled === true;
  if (enabled === network.enabled && server === network.server) {
    return { ok: true, unchanged: true, ...publicNetwork() };
  }
  network = { enabled, server };
  const userData = app.getPath("userData");
  await mkdir(userData, { recursive: true });
  await writeFile(connectionFile(), `${JSON.stringify({ network: enabled, server }, null, 2)}\n`, "utf8");
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.reload();
  return { ok: true, ...publicNetwork() };
});

ipcMain.handle("updater:status", () => updateState);
ipcMain.handle("updater:later", () => {
  installRequested = false;
  updateState = { ...updateState, dismissed: true };
  sendUpdate();
  return updateState;
});
ipcMain.handle("updater:install", async () => {
  if (!canUpdate()) return updateState;
  updateState = { ...updateState, dismissed: false, message: null };
  if (updateState.phase === "downloaded") {
    sendUpdate();
    beginInstall();
    return updateState;
  }
  installRequested = true;
  updateState = { ...updateState, phase: "downloading", percent: updateState.percent ?? 0 };
  sendUpdate();
  try {
    await loadAutoUpdater().downloadUpdate();
  } catch {
    installRequested = false;
    updateState = {
      ...updateState,
      phase: updateState.version ? "available" : "idle",
      message: "Could not download the update.",
    };
    sendUpdate();
  }
  return updateState;
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    focusWindow();
  });

  app.whenReady().then(async () => {
    await loadConnection();
    ipcMain.handle("store:legacy", async () => {
      try {
        return JSON.parse(await readFile(legacyFile(), "utf8"));
      } catch {
        return null;
      }
    });

    if (isDev) {
      installRequestGuard();
      createWindow("http://localhost:5173/");
      return;
    }

    Menu.setApplicationMenu(null);
    try {
      const port = await startEmbeddedServer();
      appOrigin = `http://127.0.0.1:${port}`;
      allowedOrigins.add(appOrigin);
      installRequestGuard();
      createTray();
      createWindow(`${appOrigin}/`);
      startUpdater();
    } catch (error) {
      dialog.showErrorBox("TaskMan could not start", error?.message ?? "TaskMan could not start.");
      app.quit();
    }
  });
}

app.on("before-quit", (event) => {
  if (updateTimer) {
    clearInterval(updateTimer);
    updateTimer = null;
  }
  if (tray) {
    tray.destroy();
    tray = null;
  }
  if (!stopEmbedded || shuttingDown) return;
  shuttingDown = true;
  event.preventDefault();
  const stop = stopEmbedded;
  stopEmbedded = null;
  Promise.race([stop(), new Promise((resolve) => setTimeout(resolve, 1500))]).finally(() => app.quit());
});

app.on("window-all-closed", () => {
  if (isDev) app.quit();
});
