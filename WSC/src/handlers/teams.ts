import { ipcMain } from "electron";
import { getDatabase } from "../db/database";

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

export function registerTeamHandlers(): void {
  const db = getDatabase();

  ipcMain.handle("teams:get-all", () => {
    const rows = db
      .prepare("SELECT id, name, country, createdAt FROM teams ORDER BY name")
      .all();
    return rows;
  });

  ipcMain.handle("teams:get-by-country", (_event, country: string) => {
    const rows = db
      .prepare("SELECT id, name, country, createdAt FROM teams WHERE country = ? ORDER BY name")
      .all(country);
    return rows;
  });

  ipcMain.handle(
    "teams:create",
    (_event, payload: { name: string; country: string }) => {
      const name = payload.name.trim();
      const country = payload.country.trim();

      if (!name || !country) {
        throw new Error("Name and country are required.");
      }

      const id = createId("team");
      const createdAt = new Date().toISOString();

      const stmt = db.prepare(
        "INSERT INTO teams (id, name, country, createdAt) VALUES (?, ?, ?, ?)"
      );
      stmt.run(id, name, country, createdAt);

      return { id, name, country, createdAt };
    }
  );

  // Bulk import teams from array
  ipcMain.handle(
    "teams:bulk-import",
    (_event, payload: { teams: { name: string; country: string }[] }) => {
      const createdAt = new Date().toISOString();
      let imported = 0;

      for (const { name, country } of payload.teams) {
        const trimmedName = name.trim();
        const trimmedCountry = country.trim();
        if (!trimmedName || !trimmedCountry) continue;

        // Skip if already exists
        const existing = db
          .prepare("SELECT id FROM teams WHERE name = ? AND country = ?")
          .get(trimmedName, trimmedCountry);

        if (existing) continue;

        const id = createId("team");
        const stmt = db.prepare(
          "INSERT INTO teams (id, name, country, createdAt) VALUES (?, ?, ?, ?)"
        );
        stmt.run(id, trimmedName, trimmedCountry, createdAt);
        imported++;
      }

      return { imported };
    }
  );

  ipcMain.handle("teams:delete", (_event, teamId: string) => {
    const stmt = db.prepare("DELETE FROM teams WHERE id = ?");
    stmt.run(teamId);
  });

  // Get distinct countries
  ipcMain.handle("teams:get-countries", () => {
    const rows = db
      .prepare("SELECT DISTINCT country FROM teams ORDER BY country")
      .all();
    return (rows as any[]).map((r) => r.country);
  });
}
