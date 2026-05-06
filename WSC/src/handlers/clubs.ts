import { ipcMain } from "electron";
import { getDatabase } from "../db/database";

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

export function registerClubHandlers(): void {
  const db = getDatabase();

  ipcMain.handle("clubs:get-all", () => {
    const rows = db
      .prepare("SELECT id, name, country, accountBalance, createdAt FROM clubs")
      .all();
    return rows;
  });

  ipcMain.handle("clubs:create", (_event, payload: { name: string; country?: string }) => {
    const name = payload.name.trim();
    const country = (payload.country || "").trim();

    if (!name) {
      throw new Error("Club name is required.");
    }

    // Max 2 clubs
    const existing = db.prepare("SELECT COUNT(*) as count FROM clubs").get() as any;
    if (existing && existing.count >= 2) {
      throw new Error("Maximal 2 Vereine erlaubt.");
    }

    const id = createId("club");
    const createdAt = new Date().toISOString();
    const stmt = db.prepare(
      "INSERT INTO clubs (id, name, country, createdAt, accountBalance) VALUES (?, ?, ?, ?, ?)"
    );
    stmt.run(id, name, country, createdAt, 0);

    const settingsId = createId("settings");
    const settingsStmt = db.prepare(
      "INSERT INTO settings (id, clubId, createdAt) VALUES (?, ?, ?)"
    );
    settingsStmt.run(settingsId, id, createdAt);

    return {
      id,
      name,
      country,
      accountBalance: 0,
      createdAt,
    };
  });

  ipcMain.handle(
    "clubs:update-balance",
    (_event, payload: { amount: number; clubId: string }) => {
      const stmt = db.prepare(
        "UPDATE clubs SET accountBalance = accountBalance + ? WHERE id = ?"
      );
      stmt.run(payload.amount, payload.clubId);

      const result = db
        .prepare("SELECT accountBalance FROM clubs WHERE id = ?")
        .get(payload.clubId);
      return result;
    }
  );

  ipcMain.handle("clubs:get-by-id", (_event, clubId: string) => {
    const row = db
      .prepare(
        "SELECT id, name, accountBalance, createdAt FROM clubs WHERE id = ?"
      )
      .get(clubId);
    return row || null;
  });

  ipcMain.handle(
    "clubs:update-name",
    (_event, payload: { name: string; clubId: string }) => {
      const name = payload.name.trim();

      if (!name) {
        throw new Error("Club name is required.");
      }

      const stmt = db.prepare("UPDATE clubs SET name = ? WHERE id = ?");
      stmt.run(name, payload.clubId);

      const row = db
        .prepare(
          "SELECT id, name, accountBalance, createdAt FROM clubs WHERE id = ?"
        )
        .get(payload.clubId);
      return row || null;
    }
  );
}
