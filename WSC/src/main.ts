import { BrowserWindow, app } from "electron";
import { join } from "node:path";
import { initializeDatabase, closeDatabase } from "./db/database";
import { registerClubHandlers } from "./handlers/clubs";
import { registerPlayerHandlers } from "./handlers/players";
import { registerSeasonHandlers } from "./handlers/seasons";
import { registerGameHandlers } from "./handlers/games";
import { registerAnalyticsHandlers } from "./handlers/analytics";

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 740,
    minWidth: 900,
    minHeight: 600,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const htmlPath = join(__dirname, "renderer", "index.html");
  win.loadFile(htmlPath);
  win.show();
}

app.whenReady().then(() => {
  initializeDatabase();
  registerClubHandlers();
  registerPlayerHandlers();
  registerSeasonHandlers();
  registerGameHandlers();
  registerAnalyticsHandlers();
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
