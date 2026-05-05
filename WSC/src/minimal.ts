import { app, BrowserWindow } from "electron";
import { join } from "node:path";
import { appendFileSync } from "node:fs";

const logFile = "C:\\Users\\Danuselli\\Documents\\WSCH\\WSC\\minimal-test.log";

function log(msg: string) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  console.log(msg);
  appendFileSync(logFile, line, "utf8");
}

log("✓ Minimal test app starting");

function createWindow() {
  const win = new BrowserWindow({ width: 400, height: 300 });
  log("✓ Window created");

  win.loadURL(`data:text/html,<h1>WSCH Test</h1><p>If you see this, Electron works!</p>`);
  log("✓ Content loaded");

  win.show();
  log("✓ Window shown");
}

app.whenReady().then(() => {
  log("✓ app.whenReady() called successfully");
  createWindow();
  log("✓ Minimal test complete");
});

app.on("window-all-closed", () => {
  log("✗ Windows closed");
  app.quit();
});
