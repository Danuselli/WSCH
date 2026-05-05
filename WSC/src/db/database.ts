import Database from "better-sqlite3";
import { join } from "node:path";
import { app } from "electron";
import { SQL_SCHEMA } from "./schema";

let dbInstance: Database.Database | null = null;

function getDbPath(): string {
  const userDataPath = app.getPath("userData");
  return join(userDataPath, "wsch.db");
}

export function initializeDatabase(): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = getDbPath();
  dbInstance = new Database(dbPath);

  // Enable foreign keys
  dbInstance.pragma("foreign_keys = ON");

  // Create tables
  const statements = SQL_SCHEMA.split(";").filter((s) => s.trim());
  for (const statement of statements) {
    if (statement.trim()) {
      dbInstance.exec(statement + ";");
    }
  }

  return dbInstance;
}

export function getDatabase(): Database.Database {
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
