// Quick test to verify electron loads correctly
try {
  const electron = require('electron');
  console.log("✓ Electron loaded successfully");
  console.log("  - app:", typeof electron.app);
  console.log("  - BrowserWindow:", typeof electron.BrowserWindow);
} catch (e) {
  console.error("✗ Failed to load electron:", e.message);
}

try {
  const db = require('better-sqlite3');
  console.log("✓ better-sqlite3 loaded successfully");
} catch (e) {
  console.error("✗ Failed to load better-sqlite3:", e.message);
}
