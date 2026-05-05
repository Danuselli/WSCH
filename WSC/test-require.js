console.log("Attempting to require electron...");
const electron = require("electron");
console.log("electron:", electron);
console.log("electron.app:", typeof electron.app);
console.log("electron.ipcMain:", typeof electron.ipcMain);
