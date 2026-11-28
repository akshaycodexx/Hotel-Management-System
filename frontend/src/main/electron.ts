import { app, BrowserWindow, screen, ipcMain, shell } from "electron";
import path from "path";

// ─── Configuration ───────────────────────────────────────────────────────────
const isDev = process.env.NODE_ENV === "development" || !app.isPackaged;
const DEV_URL = "http://localhost:5173";

let mainWindow: BrowserWindow | null = null;

// ─── Create Main Window ─────────────────────────────────────────────────────
function createWindow(): void {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    width: Math.min(1440, width),
    height: Math.min(900, height),
    minWidth: 1024,
    minHeight: 680,
    title: "Restaurant Management System",
    icon: path.join(__dirname, "../../public/favicon.svg"),
    backgroundColor: "#0f172a",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: !isDev,
      preload: path.join(__dirname, "preload.js"),
    },
  });

  // ─── Load Content ──────────────────────────────────────────────────────────
  if (isDev) {
    mainWindow.loadURL(DEV_URL);
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    const indexPath = path.join(__dirname, "../renderer/index.html");
    mainWindow.loadFile(indexPath);
  }

  // ─── Window Events ────────────────────────────────────────────────────────
  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // ─── Handle External Links ────────────────────────────────────────────────
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Open external links in system browser
    if (url.startsWith("http")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  // ─── Prevent Navigation Away from App ─────────────────────────────────────
  mainWindow.webContents.on("will-navigate", (event, navigationUrl) => {
    const parsedUrl = new URL(navigationUrl);
    const appUrl = isDev ? new URL(DEV_URL) : null;

    if (appUrl && parsedUrl.origin !== appUrl.origin) {
      event.preventDefault();
    }
  });
}

// ─── App Lifecycle ───────────────────────────────────────────────────────────
app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    // macOS: recreate window when dock icon clicked
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// ─── Security: Limit new window creation ─────────────────────────────────────
app.on("web-contents-created", (_, contents) => {
  contents.on("new-window" as any, (event: Event) => {
    event.preventDefault();
  });
});

// ─── IPC Handlers ────────────────────────────────────────────────────────────

// App info
ipcMain.handle("get-app-info", () => {
  return {
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
    chromeVersion: process.versions.chrome,
  };
});

// Window controls
ipcMain.handle("window-minimize", () => {
  mainWindow?.minimize();
});

ipcMain.handle("window-maximize", () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
});

ipcMain.handle("window-close", () => {
  mainWindow?.close();
});

ipcMain.handle("window-toggle-fullscreen", () => {
  if (mainWindow) {
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
  }
});

// Print support
ipcMain.handle("print-receipt", (_, html: string) => {
  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

  printWindow.webContents.on("did-finish-load", () => {
    printWindow.webContents.print(
      {
        silent: false,
        printBackground: true,
        margins: { marginType: "none" },
      },
      (success, failureReason) => {
        if (!success) {
          console.error("Print failed:", failureReason);
        }
        printWindow.close();
      }
    );
  });
});

// ─── Dev Tools Shortcut ──────────────────────────────────────────────────────
if (isDev) {
  app.whenReady().then(() => {
    const { globalShortcut } = require("electron");
    globalShortcut.register("F12", () => {
      mainWindow?.webContents.toggleDevTools();
    });
    globalShortcut.register("CommandOrControl+Shift+I", () => {
      mainWindow?.webContents.toggleDevTools();
    });
    globalShortcut.register("CommandOrControl+R", () => {
      mainWindow?.webContents.reload();
    });
  });
}

// ─── Unhandled Errors ────────────────────────────────────────────────────────
process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Rejection:", reason);
});