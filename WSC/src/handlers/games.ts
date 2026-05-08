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
        opponentName?: string;
        competition?: string;
      }
    ) => {
      const gameDate = payload.gameDate.trim();
      const gameType = payload.gameType.trim();
      const opponentName = (payload.opponentName || "").trim();
      const competition = (payload.competition || "").trim();

      if (!gameDate || !gameType) {
        throw new Error("Game date and type are required.");
      }

      if (!["home", "away"].includes(gameType)) {
        throw new Error("Game type must be 'home' or 'away'.");
      }

      const id = createId("game");
      const createdAt = new Date().toISOString();

      const stmt = db.prepare(
        `INSERT INTO games (id, clubId, seasonId, gameDate, gameType, competition, opponentName, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      stmt.run(id, payload.clubId, payload.seasonId, gameDate, gameType, competition || null, opponentName || null, createdAt);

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

  // Get all games for a club (across seasons)
  ipcMain.handle("games:get-by-club", (_event, clubId: string) => {
    const rows = db.prepare(
      `SELECT g.id, g.clubId, g.seasonId, g.gameDate, g.gameType, g.competition, g.opponentTeamId, g.opponentName,
        s.name as seasonName, g.createdAt
      FROM games g LEFT JOIN seasons s ON g.seasonId = s.id
      WHERE g.clubId = ? ORDER BY g.gameDate DESC`
    ).all(clubId);
    return rows;
  });

  // Delete a game and its stats
  ipcMain.handle("games:delete", (_event, gameId: string) => {
    db.prepare("DELETE FROM gameStats WHERE gameId = ?").run(gameId);
    db.prepare("DELETE FROM games WHERE id = ?").run(gameId);
    return { ok: true };
  });

  // Get game stats with player names
  ipcMain.handle("game-stats:get-with-names", (_event, gameId: string) => {
    const rows = db.prepare(
      `SELECT gs.id, gs.playerId, gs.gameId, gs.rating, gs.goals, gs.assists,
        gs.substitutionIn, gs.substitutionOut, gs.createdAt,
        p.firstName, p.lastName
      FROM gameStats gs LEFT JOIN players p ON gs.playerId = p.id
      WHERE gs.gameId = ? ORDER BY gs.createdAt`
    ).all(gameId);
    return rows;
  });

  // Get aggregated scouting stats per player for a club
  ipcMain.handle("game-stats:scouting", (_event, clubId: string) => {
    const rows = db.prepare(
      `SELECT p.id as playerId, p.firstName, p.lastName, p.marketValue, p.mainPosition1,
        COUNT(gs.id) as games, SUM(gs.goals) as totalGoals, SUM(gs.assists) as totalAssists,
        ROUND(AVG(gs.rating), 1) as avgRating
      FROM players p
      LEFT JOIN gameStats gs ON p.id = gs.playerId
      WHERE p.clubId = ? AND p.deletedAt IS NULL
      GROUP BY p.id ORDER BY avgRating DESC, totalGoals DESC`
    ).all(clubId);
    return rows;
  });
}
