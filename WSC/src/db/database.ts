import { join, dirname } from "node:path";
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from "node:fs";
import { app } from "electron";
import { SQL_SCHEMA } from "./schema";

// Config file path: %APPDATA%/wsch/config.json
function getConfigPath(): string {
  const userData = app.getPath("userData");
  return join(userData, "config.json");
}

function readConfig(): { dbPath?: string } | null {
  const cfgPath = getConfigPath();
  if (!existsSync(cfgPath)) return null;
  try {
    return JSON.parse(readFileSync(cfgPath, "utf-8"));
  } catch {
    return null;
  }
}

function writeConfig(cfg: { dbPath?: string }): void {
  const cfgPath = getConfigPath();
  const dir = dirname(cfgPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), "utf-8");
}

let currentDbPath = "";

function getDefaultDbPath(): string {
  try {
    return join(app.getPath("userData"), "wsc.db");
  } catch {
    // Fallback: use process.cwd() if app is not ready yet
    return join(process.cwd(), "wsc.db");
  }
}

function getDbPath(): string {
  if (currentDbPath) return currentDbPath;
  let config: { dbPath?: string } | null = null;
  try {
    config = readConfig();
  } catch {
    // config.json might not be readable yet
  }
  if (config?.dbPath) {
    const parentDir = dirname(config.dbPath);
    try {
      if (!existsSync(parentDir)) mkdirSync(parentDir, { recursive: true });
    } catch { /* can't create, will fail on DB init */ }
    currentDbPath = config.dbPath;
    return currentDbPath;
  }
  currentDbPath = getDefaultDbPath();
  return currentDbPath;
}

/** Get the configured DB path (for IPC) */
export function getConfiguredDbPath(): string {
  return getDbPath();
}

/** Change the DB path: move file, update config, re-init required */
export function setDbPath(newPath: string): { success: boolean; error?: string } {
  try {
    const dir = dirname(newPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const oldPath = getDbPath();
    if (existsSync(oldPath) && oldPath !== newPath) {
      renameSync(oldPath, newPath);
    }
    writeConfig({ dbPath: newPath });
    currentDbPath = newPath;
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

// Load sql.js dynamically
let SQL: any = null;

class SqlJsDatabase {
  private db: any = null;
  private dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  private ensureDir(): void {
    const dir = this.dbPath.substring(0, this.dbPath.lastIndexOf("\\"));
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }

  async init(): Promise<void> {
    const initSqlJs = (await import("sql.js")).default;
    SQL = await initSqlJs();

    this.ensureDir();

    if (existsSync(this.dbPath)) {
      const buffer = readFileSync(this.dbPath);
      this.db = new SQL.Database(buffer);
      console.log("[DB] Loaded existing database");
    } else {
      this.db = new SQL.Database();
      console.log("[DB] Created new database");
    }

    // Enable foreign keys
    this.db.run("PRAGMA foreign_keys = ON");

    // Create schema
    this.db.run(SQL_SCHEMA);

    // Run safe migrations (ignore errors for already-existing columns/tables)
    const migrations = [
      "ALTER TABLE settings ADD COLUMN formations TEXT DEFAULT NULL",
      "ALTER TABLE clubs ADD COLUMN takeoverDate TEXT DEFAULT NULL",
      "ALTER TABLE transfers ADD COLUMN playerName TEXT DEFAULT NULL",
      "ALTER TABLE games ADD COLUMN competition TEXT DEFAULT NULL",
      "ALTER TABLE games ADD COLUMN resultHome INTEGER",
      "ALTER TABLE games ADD COLUMN resultAway INTEGER",
      "ALTER TABLE games ADD COLUMN tactic TEXT",
      "ALTER TABLE games ADD COLUMN formation TEXT",
      "ALTER TABLE games ADD COLUMN attendance INTEGER",
      "ALTER TABLE games ADD COLUMN matchday TEXT",
      "ALTER TABLE games ADD COLUMN teamType TEXT DEFAULT 'first'",
      "ALTER TABLE games ADD COLUMN sourceFile TEXT",
      "ALTER TABLE gameStats ADD COLUMN duelsWon INTEGER DEFAULT 0",
      "ALTER TABLE gameStats ADD COLUMN successfulPasses INTEGER DEFAULT 0",
      "ALTER TABLE gameStats ADD COLUMN duelsTotal INTEGER DEFAULT 0",
      "ALTER TABLE gameStats ADD COLUMN passesTotal INTEGER DEFAULT 0",
      "ALTER TABLE gameStats ADD COLUMN isOpponent INTEGER DEFAULT 0",
      "ALTER TABLE gameStats ADD COLUMN opponentPlayerName TEXT",
      "ALTER TABLE gameStats ADD COLUMN shots INTEGER DEFAULT 0",
      "ALTER TABLE gameStats ADD COLUMN cards INTEGER DEFAULT 0",
      "ALTER TABLE gameStats ADD COLUMN yellowCards INTEGER DEFAULT 0",
      "ALTER TABLE gameStats ADD COLUMN yellowRedCards INTEGER DEFAULT 0",
      "ALTER TABLE gameStats ADD COLUMN redCards INTEGER DEFAULT 0",
      "ALTER TABLE gameStats ADD COLUMN minutesPlayed INTEGER DEFAULT 0",
      // Make clubId nullable for opponent/scouting players
      "UPDATE transfers SET playerId = NULL WHERE playerId = 'retro'",
      "UPDATE players SET clubId = NULL WHERE clubId = ''",
      "UPDATE players SET assignedTeam = NULL WHERE assignedTeam = 'youth'",
    ];
    for (const sql of migrations) {
      try {
        this.db.run(sql);
        console.log("[DB] Migration applied:", sql);
      } catch (_err) {
        // Column likely already exists – skip silently
      }
    }

    // Save after initialization
    this.save();

    console.log("[DB] SQLite ready at:", this.dbPath);
  }

  exec(_sql: string): void {
    // Compatibility no-op
  }

  pragma(_pragma: string): void {
    // Compatibility no-op
  }

  prepare(sql: string) {
    const self = this;

    return {
      run: (...params: (string | number | null)[]) => {
        try {
          self.db.run(sql, params);
          self.save();
        } catch (err) {
          console.error("[DB] run error:", (err as Error).message);
          throw err;
        }
        return { changes: 1 };
      },

      all: (...params: (string | number | null)[]) => {
        try {
          const stmt = self.db.prepare(sql);
          if (params.length > 0 && params[0] !== undefined) {
            stmt.bind(params);
          }
          const rows: any[] = [];
          while (stmt.step()) {
            rows.push(stmt.getAsObject());
          }
          stmt.free();
          return rows;
        } catch (err) {
          console.error("[DB] all error:", (err as Error).message);
          throw err;
        }
      },

      get: (...params: (string | number | null)[]) => {
        try {
          const stmt = self.db.prepare(sql);
          if (params.length > 0 && params[0] !== undefined) {
            stmt.bind(params);
          }
          let row: any = null;
          if (stmt.step()) {
            row = stmt.getAsObject();
          }
          stmt.free();
          return row;
        } catch (err) {
          console.error("[DB] get error:", (err as Error).message);
          throw err;
        }
      },
    };
  }

  save(): void {
    if (this.db) {
      const data = this.db.export();
      const buffer = Buffer.from(data);
      writeFileSync(this.dbPath, buffer);
    }
  }

  close(): void {
    if (this.db) {
      this.save();
      this.db.close();
      this.db = null;
    }
  }
}

let dbInstance: SqlJsDatabase | null = null;

export async function initializeDatabase(): Promise<SqlJsDatabase> {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = getDbPath();
  dbInstance = new SqlJsDatabase(dbPath);
  await dbInstance.init();
  return dbInstance;
}

export function getDatabase(): SqlJsDatabase {
  if (!dbInstance) {
    throw new Error("Database not initialized. Call initializeDatabase() first.");
  }
  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

