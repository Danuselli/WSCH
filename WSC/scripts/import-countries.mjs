/**
 * Import countries from länderr.md into the database.
 * Run: node scripts/import-countries.mjs
 *
 * Expects a pipe-separated table with header:
 *   country_id | iso2 | iso3 | ioc_code | fifa_code | un_code |
 *   bezeichnung_de | kurzform_de | vollform_de | einwohnerzahl |
 *   adjektiv | staatsangehörige_m | staatsangehörige_f | lat | lon |
 *   kontinent_id | eu_country | un_country |
 *   name_en | name_es | name_fr | name_it | name_ru | sprache_id
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";

async function main() {
  const initSqlJs = (await import("sql.js")).default;
  const SQL = await initSqlJs();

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

  // Create countries table + indices
  db.run(`CREATE TABLE IF NOT EXISTS countries (
    id TEXT PRIMARY KEY,
    iso2 TEXT NOT NULL,
    iso3 TEXT NOT NULL,
    iocCode TEXT,
    fifaCode TEXT,
    unCode INTEGER,
    nameDe TEXT NOT NULL,
    nameEn TEXT NOT NULL,
    continentId INTEGER,
    euCountry INTEGER DEFAULT 0,
    adjectiveDe TEXT,
    createdAt TEXT NOT NULL
  )`);
  db.run("CREATE INDEX IF NOT EXISTS idx_countries_iso3 ON countries(iso3)");
  db.run("CREATE INDEX IF NOT EXISTS idx_countries_nameDe ON countries(nameDe)");

  // Create player nationalities table
  db.run(`CREATE TABLE IF NOT EXISTS playerNationalities (
    id TEXT PRIMARY KEY,
    playerId TEXT NOT NULL,
    countryId TEXT NOT NULL,
    sortOrder INTEGER DEFAULT 0,
    createdAt TEXT NOT NULL,
    FOREIGN KEY (playerId) REFERENCES players(id),
    FOREIGN KEY (countryId) REFERENCES countries(id)
  )`);
  db.run("CREATE INDEX IF NOT EXISTS idx_playernat_playerId ON playerNationalities(playerId)");
  db.run("CREATE INDEX IF NOT EXISTS idx_playernat_countryId ON playerNationalities(countryId)");

  // Read the länderr.md file
  const srcPath = join(process.cwd(), "..", "länderr.md");
  const content = readFileSync(srcPath, "utf-8");

  // Parse pipe-separated table, skip header and separator lines
  const lines = content.split("\n").filter(l => {
    const t = l.trim();
    return t && !t.startsWith("|country_id") && !t.startsWith("|----------");
  });

  let imported = 0;
  let skipped = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.startsWith("|")) continue;

    // Split by pipe, remove leading/trailing pipes
    const cells = trimmed.split("|").map(c => c.trim()).filter(c => c !== "");

    if (cells.length < 10) continue;

    const countryId = String(cells[0]);
    const iso2 = cells[1];
    const iso3 = cells[2];
    const iocCode = cells[3] || null;
    const fifaCode = cells[4] || null;
    const unCode = parseInt(cells[5]) || null;
    const nameDe = cells[6];
    const kurzformDe = cells[7];
    const vollformDe = cells[8];
    const einwohnerzahl = parseInt(cells[9]) || 0;
    const adjektiv = cells[10] || null;
    // cells[11]: staatsangehörige_m
    // cells[12]: staatsangehörige_f
    // cells[13]: lat
    // cells[14]: lon
    const continentId = parseInt(cells[15]) || null;
    const euCountry = cells[16] === "true" ? 1 : 0;
    // cells[17]: un_country
    const nameEn = cells[18] || nameDe;
    // cells[19..23]: name_es, name_fr, name_it, name_ru, sprache_id

    // Check if already exists
    const existing = db.exec(`SELECT id FROM countries WHERE id = '${countryId}'`);
    if (existing.length > 0 && existing[0].values.length > 0) {
      // Update
      db.run(
        `UPDATE countries SET iso2=?, iso3=?, iocCode=?, fifaCode=?, unCode=?,
         nameDe=?, nameEn=?, continentId=?, euCountry=?, adjectiveDe=?
         WHERE id=?`,
        [iso2, iso3, iocCode, fifaCode, unCode, nameDe, nameEn, continentId, euCountry, adjektiv, countryId]
      );
      skipped++;
      continue;
    }

    const createdAt = new Date().toISOString();
    db.run(
      `INSERT INTO countries (id, iso2, iso3, iocCode, fifaCode, unCode,
       nameDe, nameEn, continentId, euCountry, adjectiveDe, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [countryId, iso2, iso3, iocCode, fifaCode, unCode, nameDe, nameEn, continentId, euCountry, adjektiv, createdAt]
    );
    imported++;
  }

  // Save
  const data = db.export();
  writeFileSync(dbPath, Buffer.from(data));
  console.log(`${imported} Länder importiert, ${skipped} aktualisiert.`);
  console.log("Datenbank gespeichert:", dbPath);
  db.close();
}

main().catch(err => {
  console.error("Fehler:", err.message);
  process.exit(1);
});
