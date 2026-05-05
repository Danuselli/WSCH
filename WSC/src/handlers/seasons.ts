import { ipcMain } from "electron";
import { getDatabase } from "../db/database";

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

function getSeasonBoundary(date: Date): {
  start: Date;
  end: Date;
  name: string;
} {
  const year = date.getFullYear();
  const month = date.getMonth();

  if (month < 6) {
    // Jan-Jun = first season
    return {
      start: new Date(year, 0, 1),
      end: new Date(year, 5, 30),
      name: `${year}/1`,
    };
  } else {
    // Jul-Dec = second season
    return {
      start: new Date(year, 6, 1),
      end: new Date(year, 11, 31),
      name: `${year}/2`,
    };
  }
}

export function registerSeasonHandlers(): void {
  const db = getDatabase();

  ipcMain.handle("seasons:get-or-create", (_event, clubId: string) => {
    const now = new Date();
    const boundary = getSeasonBoundary(now);

    const existing = db
      .prepare("SELECT * FROM seasons WHERE clubId = ? AND name = ?")
      .get(clubId, boundary.name);

    if (existing) {
      return existing;
    }

    const id = createId("season");
    const createdAt = new Date().toISOString();

    const stmt = db.prepare(
      `INSERT INTO seasons (id, clubId, name, startDate, endDate, createdAt)
        VALUES (?, ?, ?, ?, ?, ?)`
    );
    stmt.run(
      id,
      clubId,
      boundary.name,
      boundary.start.toISOString(),
      boundary.end.toISOString(),
      createdAt
    );

    return {
      id,
      clubId,
      name: boundary.name,
      startDate: boundary.start.toISOString(),
      endDate: boundary.end.toISOString(),
      createdAt,
    };
  });

  ipcMain.handle("seasons:get-by-club", (_event, clubId: string) => {
    const rows = db
      .prepare(
        "SELECT id, clubId, name, startDate, endDate, createdAt FROM seasons WHERE clubId = ? ORDER BY startDate DESC"
      )
      .all(clubId);
    return rows;
  });

  ipcMain.handle(
    "seasons:get-next",
    (_event, clubId: string, count: number) => {
      const seasons: any[] = [];
      const now = new Date();

      for (let i = 0; i < count; i++) {
        const futureDate = new Date(now);
        futureDate.setMonth(futureDate.getMonth() + i * 6);
        const boundary = getSeasonBoundary(futureDate);

        const existing = db
          .prepare("SELECT * FROM seasons WHERE clubId = ? AND name = ?")
          .get(clubId, boundary.name);

        if (existing) {
          seasons.push(existing);
        } else {
          const id = createId("season");
          const createdAt = new Date().toISOString();

          const stmt = db.prepare(
            `INSERT INTO seasons (id, clubId, name, startDate, endDate, createdAt)
            VALUES (?, ?, ?, ?, ?, ?)`
          );
          stmt.run(
            id,
            clubId,
            boundary.name,
            boundary.start.toISOString(),
            boundary.end.toISOString(),
            createdAt
          );

          seasons.push({
            id,
            clubId,
            name: boundary.name,
            startDate: boundary.start.toISOString(),
            endDate: boundary.end.toISOString(),
            createdAt,
          });
        }
      }

      return seasons;
    }
  );
}
