import { ipcMain } from "electron";
import { getDatabase } from "../db/database";

export function registerCountryHandlers(): void {
  const db = getDatabase();

  // Search countries by iso3 code or German name (autocomplete)
  ipcMain.handle(
    "countries:search",
    (_event, query: string) => {
      if (!query || query.trim().length < 2) return [];

      const q = `%${query.trim()}%`;
      const rows = db
        .prepare(
          `SELECT id, iso2, iso3, nameDe, nameEn, iocCode, fifaCode, continentId, euCountry
           FROM countries
           WHERE iso3 LIKE ? OR nameDe LIKE ? OR iso2 LIKE ?
           ORDER BY
             CASE WHEN iso3 = ? THEN 0
                  WHEN nameDe LIKE ? THEN 1
                  ELSE 2 END,
             nameDe
           LIMIT 20`
        )
        .all(q, q, q, query.trim().toUpperCase(), `${query.trim()}%`);

      return rows;
    }
  );

  // Get a single country by id
  ipcMain.handle("countries:get-by-id", (_event, countryId: string) => {
    return db
      .prepare(
        `SELECT id, iso2, iso3, nameDe, nameEn, iocCode, fifaCode, continentId, euCountry
         FROM countries WHERE id = ?`
      )
      .get(countryId);
  });

  // Get all nationalities for a player
  ipcMain.handle("players:get-nationalities", (_event, playerId: string) => {
    return db
      .prepare(
        `SELECT pn.id, pn.playerId, pn.countryId, pn.sortOrder,
                c.iso3, c.nameDe, c.nameEn
         FROM playerNationalities pn
         JOIN countries c ON pn.countryId = c.id
         WHERE pn.playerId = ?
         ORDER BY pn.sortOrder`
      )
      .all(playerId);
  });

  // Set nationalities for a player (replaces existing, max 2)
  ipcMain.handle(
    "players:set-nationalities",
    (
      _event,
      payload: { playerId: string; countryIds: string[] }
    ) => {
      // Delete existing
      db.prepare("DELETE FROM playerNationalities WHERE playerId = ?").run(
        payload.playerId
      );

      // Insert new (max 2)
      const ids = payload.countryIds.slice(0, 2);
      for (let i = 0; i < ids.length; i++) {
        const id = `pn-${Date.now()}-${Math.floor(Math.random() * 100000)}-${i}`;
        const createdAt = new Date().toISOString();
        db.prepare(
          `INSERT INTO playerNationalities (id, playerId, countryId, sortOrder, createdAt)
           VALUES (?, ?, ?, ?, ?)`
        ).run(id, payload.playerId, ids[i], i, createdAt);
      }

      return { success: true, count: ids.length };
    }
  );

  // Get all countries (for dropdown)
  ipcMain.handle("countries:get-all", () => {
    return db
      .prepare(
        `SELECT id, iso3, nameDe, nameEn
         FROM countries ORDER BY nameDe`
      )
      .all();
  });
}
