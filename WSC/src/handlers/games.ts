import { ipcMain } from "electron";
import { getDatabase } from "../db/database";

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

export function registerGameHandlers(): void {
  const db = getDatabase();

  ipcMain.handle(
    "games:create",
    (
      _event,
      payload: {
        clubId: string;
        seasonId: string;
        gameDate: string;
        gameType: string;
      }
    ) => {
      const gameDate = payload.gameDate.trim();
      const gameType = payload.gameType.trim();

      if (!gameDate || !gameType) {
        throw new Error("Game date and type are required.");
      }

      if (!["home", "away"].includes(gameType)) {
        throw new Error("Game type must be 'home' or 'away'.");
      }

      const id = createId("game");
      const createdAt = new Date().toISOString();

      const stmt = db.prepare(
        `INSERT INTO games (id, clubId, seasonId, gameDate, gameType, createdAt)
        VALUES (?, ?, ?, ?, ?, ?)`
      );
      stmt.run(id, payload.clubId, payload.seasonId, gameDate, gameType, createdAt);

      return {
        id,
        clubId: payload.clubId,
        seasonId: payload.seasonId,
        gameDate,
        gameType,
        createdAt,
      };
    }
  );

  ipcMain.handle("games:get-by-season", (_event, seasonId: string) => {
    const rows = db
      .prepare(
        "SELECT id, clubId, seasonId, gameDate, gameType, createdAt FROM games WHERE seasonId = ? ORDER BY gameDate DESC"
      )
      .all(seasonId);
    return rows;
  });

  ipcMain.handle(
    "game-stats:add",
    (
      _event,
      payload: {
        playerId: string;
        gameId: string;
        rating: number | null;
        goals: number;
        assists: number;
        substitutionIn: number | null;
        substitutionOut: number | null;
      }
    ) => {
      const rating =
        payload.rating !== null ? Number(payload.rating) : null;
      const goals = Number(payload.goals) || 0;
      const assists = Number(payload.assists) || 0;
      const substitutionIn =
        payload.substitutionIn !== null
          ? Number(payload.substitutionIn)
          : null;
      const substitutionOut =
        payload.substitutionOut !== null
          ? Number(payload.substitutionOut)
          : null;

      if (
        rating !== null &&
        (Number.isNaN(rating) || rating < 0 || rating > 10)
      ) {
        throw new Error("Rating must be between 0 and 10 or null.");
      }

      if (Number.isNaN(goals) || goals < 0) {
        throw new Error("Goals must be a non-negative number.");
      }

      if (Number.isNaN(assists) || assists < 0) {
        throw new Error("Assists must be a non-negative number.");
      }

      const id = createId("gamestat");
      const createdAt = new Date().toISOString();

      const stmt = db.prepare(
        `INSERT INTO gameStats (id, playerId, gameId, rating, goals, assists, substitutionIn, substitutionOut, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      stmt.run(
        id,
        payload.playerId,
        payload.gameId,
        rating,
        goals,
        assists,
        substitutionIn,
        substitutionOut,
        createdAt
      );

      return {
        id,
        playerId: payload.playerId,
        gameId: payload.gameId,
        rating,
        goals,
        assists,
        substitutionIn,
        substitutionOut,
        createdAt,
      };
    }
  );

  ipcMain.handle("game-stats:get-by-game", (_event, gameId: string) => {
    const rows = db
      .prepare(
        "SELECT id, playerId, gameId, rating, goals, assists, substitutionIn, substitutionOut, createdAt FROM gameStats WHERE gameId = ?"
      )
      .all(gameId);
    return rows;
  });

  ipcMain.handle(
    "game-stats:get-by-player",
    (_event, playerId: string) => {
      const rows = db
        .prepare(
          "SELECT id, playerId, gameId, rating, goals, assists, substitutionIn, substitutionOut, createdAt FROM gameStats WHERE playerId = ? ORDER BY createdAt DESC"
        )
        .all(playerId);
      return rows;
    }
  );
}
