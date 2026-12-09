import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, session, Tray } from "electron";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const isDev = !app.isPackaged;

app.setAppUserModelId("org.aamoghtech.taskman");
app.setPath("userData", path.join(app.getPath("appData"), "TaskMan"));

let appOrigin = null;
let mainWindow = null;
let tray = null;
let stopEmbedded = null;
let shuttingDown = false;
let notedTray = false;

const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:8787",
  "http://127.0.0.1:8787",
]);

const legacyFile = () => path.join(app.getPath("appData"), "local-tasks", "data.json");
const oldConnectionFile = () => path.join(app.getPath("userData"), "connection.json");

const isAllowedUrl = (url) => {
  if (
    url.startsWith("file://") ||
    url.startsWith("devtools://") ||
    url.startsWith("blob:") ||
    url.startsWith("data:")
  ) {
    return true;
  }
  try {
    const origin = new URL(url).origin;
    if (appOrigin && origin === appOrigin) return true;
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
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
};

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    focusWindow();
  });

  app.whenReady().then(async () => {
    await unlink(oldConnectionFile()).catch(() => undefined);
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
    } catch (error) {
      dialog.showErrorBox("TaskMan could not start", error?.message ?? "TaskMan could not start.");
      app.quit();
    }
  });
}

app.on("before-quit", (event) => {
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
