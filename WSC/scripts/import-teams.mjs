// Import teams from text files into the database
// Run: node scripts/import-teams.mjs

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";

const COUNTRY_MAP = {
  "englische_Vereine": "England",
  "französische_Vereine": "Frankreich",
  "italienische_Vereine": "Italien",
  "niederländische_Vereine": "Niederlande",
  "österreichische_Vereine": "Österreich",
  "portugiesische_Vereine": "Portugal",
  "schottische_Vereine": "Schottland",
  "schweizer_Vereine": "Schweiz",
  "spanische_Vereine": "Spanien",
  "deutsche_Vereine": "Deutschland",
};

async function main() {
  // Load sql.js
  const initSqlJs = (await import("sql.js")).default;
  const SQL = await initSqlJs();

  // Find the database file (must match Electron's app.getPath("userData"))
  const appData = join(homedir(), "AppData", "Roaming", "wsch");
  const dbPath = join(appData, "wsc.db");

  let db;
  if (existsSync(dbPath)) {
    const buffer = readFileSync(dbPath);
    db = new SQL.Database(buffer);
    console.log("Datenbank geladen:", dbPath);
  } else {
    mkdirSync(appData, { recursive: true });
    db = new SQL.Database();
    console.log("Neue Datenbank erstellt:", dbPath);
  }

  // Create teams table if not exists
  db.run(`CREATE TABLE IF NOT EXISTS teams (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    country TEXT NOT NULL,
    createdAt TEXT NOT NULL
  )`);

  // Get the import files directory (same dir as this script)
  const importDir = join(process.cwd(), "..", "..");
  // Actually, files are in c:\Users\Danuselli\Documents\
  const filesDir = "c:\\Users\\Danuselli\\Documents";

  const allTeams = [];
  for (const [filename, country] of Object.entries(COUNTRY_MAP)) {
    const filePath = join(filesDir, filename + ".txt");
    if (!existsSync(filePath)) {
      console.warn(`File not found: ${filePath}`);
      continue;
    }
    const content = readFileSync(filePath, "utf-8");
    const names = content.split("\n").map(l => l.trim()).filter(l => l.length > 0);
    for (const name of names) {
      allTeams.push({ name, country });
    }
    console.log(`  ${country}: ${names.length} Vereine gelesen`);
  }

  console.log(`\nInsgesamt ${allTeams.length} Vereine zum Importieren...`);

  const createdAt = new Date().toISOString();
  let imported = 0;
  let skipped = 0;

  const insertStmt = db.prepare(
    "INSERT INTO teams (id, name, country, createdAt) VALUES (?, ?, ?, ?)"
  );

  for (const { name, country } of allTeams) {
    // Skip if already exists
    const checkStmt = db.prepare("SELECT id FROM teams WHERE name = ? AND country = ?");
    checkStmt.bind([name, country]);
    if (checkStmt.step()) {
      skipped++;
      checkStmt.free();
      continue;
    }
    checkStmt.free();

    const id = `team-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    insertStmt.bind([id, name, country, createdAt]);
    insertStmt.step();
    insertStmt.reset();
    imported++;
  }
  insertStmt.free();

  // Save
  const data = db.export();
  const outBuffer = Buffer.from(data);
  writeFileSync(dbPath, outBuffer);

  console.log(`\nImport abgeschlossen:`);
  console.log(`  ${imported} Vereine importiert`);
  console.log(`  ${skipped} bereits vorhanden (übersprungen)`);

  db.close();
}

main().catch(console.error);
