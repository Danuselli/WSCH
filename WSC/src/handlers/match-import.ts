/**
 * Match Import Handler
 *
 * IPC handlers for:
 *   - Parsing & importing match schedules from text files
 *   - Enhanced game statistics (duelsWon, successfulPasses, opponent stats)
 *   - Game result updates
 */

import { ipcMain } from "electron";
import { getDatabase } from "../db/database";
import {
  parseSchedule,
  parseYouthSchedule,
  toImportFormat,
  CompetitionMatch,
  ImportMatch,
} from "../utils/spielplan-parser";
import {
  parseShots,
  parseDuels,
  parsePasses,
  mergePlayerStats,
} from "../utils/stats-parser";

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

export function registerMatchImportHandlers(): void {
  const db = getDatabase();

  // ── Parse a schedule text file ────────────────────────────────────────
  ipcMain.handle(
    "match-import:parse",
    (
      _event,
      payload: { text: string; continentalCompetition?: string }
    ) => {
      const result = parseSchedule(payload.text, payload.continentalCompetition);
      return {
        matches: result.matches,
        continentalCompetition: result.continentalCompetition,
        errors: result.errors,
        count: result.matches.length,
      };
    }
  );

  // ── Parse a youth schedule text file ──────────────────────────────────
  ipcMain.handle(
    "match-import:parse-youth",
    (_event, payload: { text: string; leagueNumber: number }) => {
      const result = parseYouthSchedule(payload.text, payload.leagueNumber);
      return {
        matches: result.matches,
        errors: result.errors,
        count: result.matches.length,
      };
    }
  );

  // ── Import parsed matches into the database ──────────────────────────
  ipcMain.handle(
    "match-import:import",
    async (
      _event,
      payload: {
        clubId: string;
        matches: CompetitionMatch[];
        continentalCompetition?: string;
        overwriteExisting?: boolean;
        teamType?: string;
      }
    ) => {
      const imports = toImportFormat(payload.matches, payload.clubId);
      // Override competition for European & Quali matches
      if (payload.continentalCompetition) {
        for (const imp of imports) {
          if (
            imp.competition === "Europapokal" ||
            imp.competition === "Europapokal-Quali"
          ) {
            imp.competition = payload.continentalCompetition;
          }
        }
      }

      let imported = 0;
      let skipped = 0;
      let updated = 0;
      const errors: string[] = [];

      for (const imp of imports) {
        try {
          // Build a unique key: clubId + gameDate + opponent
          const existing = db
            .prepare(
              `SELECT id, competition, resultHome, resultAway, tactic, formation,
                      attendance, matchday
               FROM games
               WHERE clubId = ? AND gameDate = ? AND opponentName = ?`
            )
            .get(payload.clubId, imp.gameDate, imp.opponentName) as any;

          if (existing) {
            if (!payload.overwriteExisting) {
              skipped++;
              continue;
            }
            // Update existing game — also try to link opponent
            let opponentTeamId: string | null = null;
            try {
              const team = db
                .prepare("SELECT id FROM teams WHERE name = ?")
                .get(imp.opponentName) as any;
              if (team) opponentTeamId = team.id;
            } catch (_) { /* ignore */ }

            db.prepare(
              `UPDATE games SET
                competition = ?, resultHome = ?, resultAway = ?,
                tactic = ?, formation = ?, attendance = ?, matchday = ?,
                opponentTeamId = ?, teamType = ?
               WHERE id = ?`
            ).run(
              imp.competition, imp.resultHome, imp.resultAway,
              imp.tactic, imp.formation, imp.attendance, imp.matchday,
              opponentTeamId, payload.teamType || "first",
              existing.id
            );
            updated++;
            continue;
          }

          // Get or create season
          const seasonDate = new Date(imp.gameDate);
          const month = seasonDate.getMonth();
          let seasonStart: Date;
          let seasonName: string;
          if (month < 6) {
            seasonStart = new Date(seasonDate.getFullYear(), 0, 1);
            seasonName = `${seasonDate.getFullYear()}/1`;
          } else {
            seasonStart = new Date(seasonDate.getFullYear(), 6, 1);
            seasonName = `${seasonDate.getFullYear()}/2`;
          }

          let season = db
            .prepare("SELECT id FROM seasons WHERE clubId = ? AND name = ?")
            .get(payload.clubId, seasonName) as any;

          if (!season) {
            const seasonId = createId("season");
            const createdAt = new Date().toISOString();
            db.prepare(
              `INSERT INTO seasons (id, clubId, name, startDate, endDate, createdAt)
               VALUES (?, ?, ?, ?, ?, ?)`
            ).run(
              seasonId,
              payload.clubId,
              seasonName,
              seasonStart.toISOString(),
              new Date(
                seasonStart.getFullYear(),
                seasonStart.getMonth() + 6,
                0
              ).toISOString(),
              createdAt
            );
            season = { id: seasonId };
          }

          const gameId = createId("game");
          const createdAt = new Date().toISOString();

          // Try to link opponent to teams table
          let opponentTeamId: string | null = null;
          try {
            const team = db
              .prepare("SELECT id FROM teams WHERE name = ?")
              .get(imp.opponentName) as any;
            if (team) opponentTeamId = team.id;
          } catch (_) { /* ignore lookup failures */ }

          db.prepare(
            `INSERT INTO games
               (id, clubId, seasonId, gameDate, gameType, competition,
                opponentName, opponentTeamId, resultHome, resultAway, tactic,
                formation, attendance, matchday, teamType, createdAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            gameId,
            payload.clubId,
            season.id,
            imp.gameDate,
            imp.gameType,
            imp.competition,
            imp.opponentName,
            opponentTeamId,
            imp.resultHome,
            imp.resultAway,
            imp.tactic,
            imp.formation,
            imp.attendance,
            imp.matchday,
            payload.teamType || "first",
            createdAt
          );

          imported++;
        } catch (err) {
          errors.push(
            `${imp.gameDate} vs ${imp.opponentName}: ${(err as Error).message}`
          );
        }
      }

      return { imported, skipped, updated, errors };
    }
  );

  // ── Get games with results (for stats button) ────────────────────────
  ipcMain.handle("games:get-with-results", (_event, clubId: string) => {
    const rows = db
      .prepare(
        `SELECT id, clubId, seasonId, gameDate, gameType, competition,
                opponentName, resultHome, resultAway, tactic, formation,
                attendance, matchday, createdAt
         FROM games
         WHERE clubId = ? AND resultHome IS NOT NULL
         ORDER BY gameDate DESC`
      )
      .all(clubId);
    return rows;
  });

  // ── Update game result ───────────────────────────────────────────────
  ipcMain.handle(
    "games:update-result",
    (
      _event,
      payload: {
        gameId: string;
        resultHome: number;
        resultAway: number;
        resultNote?: string | null;
      }
    ) => {
      db.prepare(
        `UPDATE games SET resultHome = ?, resultAway = ? WHERE id = ?`
      ).run(payload.resultHome, payload.resultAway, payload.gameId);
      return { success: true };
    }
  );

  // ── Get game stats for both teams ────────────────────────────────────
  ipcMain.handle("game-stats:get-match-stats", (_event, gameId: string) => {
    // Get the game to know home/away and opponent
    const game = db
      .prepare(
        `SELECT id, gameType, opponentName, resultHome, resultAway
         FROM games WHERE id = ?`
      )
      .get(gameId) as any;

    if (!game) throw new Error("Spiel nicht gefunden.");

    // Get stats for own team
    const ownStats = db
      .prepare(
        `SELECT gs.id, gs.playerId, gs.rating, gs.goals, gs.assists,
                gs.shots, gs.cards, gs.yellowCards, gs.yellowRedCards, gs.redCards,
                gs.minutesPlayed,
                gs.duelsWon, gs.duelsTotal,
                gs.successfulPasses, gs.passesTotal,
                gs.isOpponent,
                gs.substitutionIn, gs.substitutionOut,
                p.firstName, p.lastName, p.mainPosition1
         FROM gameStats gs
         LEFT JOIN players p ON gs.playerId = p.id
         WHERE gs.gameId = ? AND gs.isOpponent = 0
         ORDER BY p.lastName`
      )
      .all(gameId);

    // Get stats for opponent team
    const oppStats = db
      .prepare(
        `SELECT gs.id, gs.playerId, gs.rating, gs.goals, gs.assists,
                gs.shots, gs.cards, gs.yellowCards, gs.yellowRedCards, gs.redCards,
                gs.minutesPlayed,
                gs.duelsWon, gs.duelsTotal,
                gs.successfulPasses, gs.passesTotal,
                gs.isOpponent,
                gs.substitutionIn, gs.substitutionOut,
                gs.opponentPlayerName,
                p.firstName, p.lastName, p.mainPosition1
         FROM gameStats gs
         LEFT JOIN players p ON gs.playerId = p.id
         WHERE gs.gameId = ? AND gs.isOpponent = 1
         ORDER BY gs.opponentPlayerName`
      )
      .all(gameId);

    return { game, ownStats, oppStats };
  });

  // ── Upsert game stat (for match stats modal) ─────────────────────────
  ipcMain.handle(
    "game-stats:upsert",
    (
      _event,
      payload: {
        gameId: string;
        playerId?: string | null;
        isOpponent: boolean;
        opponentPlayerName?: string | null;
        goals: number;
        assists?: number;
        shots?: number;
        cards?: number;
        yellowCards?: number;
        yellowRedCards?: number;
        redCards?: number;
        minutesPlayed?: number;
        duelsWon: number;
        duelsTotal?: number | null;
        successfulPasses: number;
        passesTotal?: number | null;
        rating?: number | null;
      }
    ) => {
      const existing = db
        .prepare(
          `SELECT id FROM gameStats
           WHERE gameId = ? AND playerId = ? AND isOpponent = ?`
        )
        .get(payload.gameId, payload.playerId || null, payload.isOpponent ? 1 : 0) as any;

      const goals = Number(payload.goals) || 0;
      const assists = Number(payload.assists || 0);
      const shots = Number(payload.shots || 0);
      const yellowCards = Number(payload.yellowCards || 0);
      const yellowRedCards = Number(payload.yellowRedCards || 0);
      const redCards = Number(payload.redCards || 0);
      const cards = Number(payload.cards || 0);
      const minutesPlayed = Number(payload.minutesPlayed || 0);
      const duelsWon = Number(payload.duelsWon) || 0;
      const duelsTotal = payload.duelsTotal != null ? Number(payload.duelsTotal) : null;
      const successfulPasses = Number(payload.successfulPasses) || 0;
      const passesTotal = payload.passesTotal != null ? Number(payload.passesTotal) : null;
      const rating = payload.rating != null ? Number(payload.rating) : null;

      if (existing) {
        db.prepare(
          `UPDATE gameStats SET goals = ?, assists = ?, shots = ?,
           yellowCards = ?, yellowRedCards = ?, redCards = ?,
           minutesPlayed = ?,
           duelsWon = ?, duelsTotal = ?,
           successfulPasses = ?, passesTotal = ?,
           rating = ?, opponentPlayerName = ?
           WHERE id = ?`
        ).run(goals, assists, shots, yellowCards, yellowRedCards, redCards, minutesPlayed, duelsWon, duelsTotal, successfulPasses, passesTotal, rating, payload.opponentPlayerName || null, existing.id);
        return { id: existing.id, updated: true };
      }

      const id = createId("gamestat");
      const createdAt = new Date().toISOString();
      db.prepare(
        `INSERT INTO gameStats
           (id, playerId, gameId, rating, goals, assists, shots, yellowCards, yellowRedCards, redCards, minutesPlayed,
            duelsWon, duelsTotal, successfulPasses, passesTotal,
            isOpponent, opponentPlayerName, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id, payload.playerId || null, payload.gameId, rating,
        goals, assists, shots, yellowCards, yellowRedCards, redCards, minutesPlayed,
        duelsWon, duelsTotal, successfulPasses, passesTotal,
        payload.isOpponent ? 1 : 0, payload.opponentPlayerName || null, createdAt
      );
    }
  );

  // ── Delete a game stat entry ─────────────────────────────────────────
  ipcMain.handle("game-stats:delete", (_event, statId: string) => {
    db.prepare("DELETE FROM gameStats WHERE id = ?").run(statId);
    return { success: true };
  });

  // ── Update a single game's competition ───────────────────────────────
  ipcMain.handle(
    "games:update-competition",
    (_event, payload: { gameId: string; competition: string }) => {
      db.prepare("UPDATE games SET competition = ? WHERE id = ?").run(
        payload.competition,
        payload.gameId
      );
      return { success: true };
    }
  );

  // ── Parse match stats text ──────────────────────────────────────────
  ipcMain.handle(
    "game-stats:parse-text",
    (
      _event,
      payload: {
        shotsOwn: string;
        shotsOpp: string;
        duelsOwn: string;
        duelsOpp: string;
        passesOwn: string;
        passesOpp: string;
      }
    ) => {
      const ownShots = parseShots(payload.shotsOwn);
      const ownDuels = parseDuels(payload.duelsOwn);
      const ownPasses = parsePasses(payload.passesOwn);
      const oppShots = parseShots(payload.shotsOpp);
      const oppDuels = parseDuels(payload.duelsOpp);
      const oppPasses = parsePasses(payload.passesOpp);

      return {
        own: mergePlayerStats(ownShots, ownDuels, ownPasses),
        opp: mergePlayerStats(oppShots, oppDuels, oppPasses),
      };
    }
  );
}
