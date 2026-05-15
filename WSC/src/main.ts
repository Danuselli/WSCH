import { BrowserWindow, app, ipcMain, shell } from "electron";
import { join } from "node:path";
import { platform } from "node:os";
import { initializeDatabase, closeDatabase, getConfiguredDbPath, setDbPath } from "./db/database";
import { registerClubHandlers } from "./handlers/clubs";
import { registerPlayerHandlers } from "./handlers/players";
import { registerSeasonHandlers } from "./handlers/seasons";
import { registerGameHandlers } from "./handlers/games";
import { registerAnalyticsHandlers } from "./handlers/analytics";
import { registerTeamHandlers } from "./handlers/teams";
import { registerLoanHandlers } from "./handlers/loans";
import { registerMatchImportHandlers } from "./handlers/match-import";
import { registerCountryHandlers } from "./handlers/countries";

function createMainWindow(): void {
  const win = new BrowserWindow({
    width: 1100,
    height: 740,
    minWidth: 900,
    minHeight: 600,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const htmlPath = join(__dirname, "renderer", "index.html");
  win.loadFile(htmlPath);
  win.show();
}

// App info handler
ipcMain.handle("app:get-info", () => {
  return {
    name: app.getName(),
    version: app.getVersion(),
    platform: platform(),
  };
});

// Open URL in external browser
ipcMain.handle("app:open-external", (_event, url: string) => {
  shell.openExternal(url);
});

// DB path management
ipcMain.handle("app:get-db-path", () => {
  return getConfiguredDbPath();
});

ipcMain.handle("app:set-db-path", (_event, newPath: string) => {
  const result = setDbPath(newPath);
  return result;
});

app.whenReady().then(async () => {
  await initializeDatabase();
  registerClubHandlers();
  registerPlayerHandlers();
  registerSeasonHandlers();
  registerGameHandlers();
  registerAnalyticsHandlers();
  registerTeamHandlers();
  registerLoanHandlers();
  registerMatchImportHandlers();
  registerCountryHandlers();
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  closeDatabase();

  if (process.platform !== "darwin") {
    app.quit();
  }
});
