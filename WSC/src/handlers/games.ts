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
        opponentTeamId?: string | null;
        teamType?: string;
        competition?: string;
        matchday?: string | null;
      }
    ) => {
      const gameDate = payload.gameDate.trim();
      const gameType = payload.gameType.trim();
      const opponentName = (payload.opponentName || "").trim();
      const opponentTeamId = payload.opponentTeamId || null;
      const competition = (payload.competition || "").trim();
      const matchday = (payload.matchday || null) as string | null;
      const teamType = payload.teamType || "first";

      if (!gameDate || !gameType) {
        throw new Error("Game date and type are required.");
      }

      if (!["home", "away"].includes(gameType)) {
        throw new Error("Game type must be 'home' or 'away'.");
      }

      const id = createId("game");
      const createdAt = new Date().toISOString();

      const stmt = db.prepare(
        `INSERT INTO games (id, clubId, seasonId, gameDate, gameType, competition, opponentName, opponentTeamId, matchday, teamType, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      stmt.run(id, payload.clubId, payload.seasonId, gameDate, gameType, competition || null, opponentName || null, opponentTeamId, matchday, teamType, createdAt);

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
          `SELECT gs.id, gs.playerId, gs.gameId, gs.rating, gs.goals, gs.assists,
            gs.shots, gs.duelsWon, gs.duelsTotal,
            gs.successfulPasses, gs.passesTotal,
            gs.yellowCards, gs.yellowRedCards, gs.redCards,
            gs.minutesPlayed, gs.substitutionIn, gs.substitutionOut, gs.createdAt,
            g.gameDate, g.opponentName, g.competition
          FROM gameStats gs
          JOIN games g ON gs.gameId = g.id
          WHERE gs.playerId = ? ORDER BY g.gameDate DESC`
        )
        .all(playerId);
      return rows;
    }
  );

  // Get all games for a club (across seasons), optionally filtered by team type
  ipcMain.handle("games:get-by-club", (_event, clubId: string, teamType?: string) => {
    const typeFilter = teamType ? `AND g.teamType = '${teamType}'` : "";
    const rows = db.prepare(
      `SELECT g.id, g.clubId, g.seasonId, g.gameDate, g.gameType, g.competition, g.opponentTeamId, g.opponentName,
        g.resultHome, g.resultAway, g.tactic, g.formation, g.attendance, g.matchday,
        s.name as seasonName, g.createdAt
      FROM games g LEFT JOIN seasons s ON g.seasonId = s.id
      WHERE g.clubId = ? ${typeFilter} ORDER BY g.gameDate DESC`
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
        gs.shots, gs.substitutionIn, gs.substitutionOut, gs.duelsWon, gs.successfulPasses,
        gs.isOpponent, gs.opponentPlayerName, gs.createdAt,
        p.firstName, p.lastName
      FROM gameStats gs LEFT JOIN players p ON gs.playerId = p.id
      WHERE gs.gameId = ? ORDER BY gs.createdAt`
    ).all(gameId);
    return rows;
  });

  // Get aggregated scouting stats — all players (own + opponents), filterable
  ipcMain.handle("game-stats:scouting", (_event, payload: { clubId: string; position?: string; minGames?: number }) => {
    const posFilter = payload.position
      ? `AND (p.mainPosition1 = '${payload.position}' OR p.mainPosition2 = '${payload.position}' OR p.sidePosition1 = '${payload.position}' OR p.sidePosition2 = '${payload.position}')`
      : "";
    const minGames = payload.minGames || 0;
    const rows = db.prepare(
      `SELECT p.id as playerId, p.firstName, p.lastName, p.marketValue,
        p.mainPosition1, p.mainPosition2, p.sidePosition1, p.sidePosition2, p.clubId,
        p.deletedAt, p.birthDate,
        COUNT(gs.id) as games, SUM(gs.goals) as totalGoals, SUM(gs.assists) as totalAssists,
        SUM(gs.shots) as totalShots, SUM(gs.duelsWon) as totalDuelsWon,
        SUM(gs.duelsTotal) as totalDuelsTotal, SUM(gs.successfulPasses) as totalPassesOk,
        SUM(gs.passesTotal) as totalPassesTotal, ROUND(AVG(gs.rating), 1) as avgRating,
        SUM(gs.yellowCards) as totalYellowCards, SUM(gs.yellowRedCards) as totalYellowRedCards,
        SUM(gs.redCards) as totalRedCards, SUM(gs.minutesPlayed) as totalMinutesPlayed
      FROM players p
      INNER JOIN gameStats gs ON p.id = gs.playerId
      WHERE 1=1 ${posFilter}
      GROUP BY p.id
      HAVING games >= ${minGames}
      ORDER BY avgRating ASC, totalGoals DESC
      LIMIT 50`
    ).all();
    return rows;
  });
}
