import { ipcMain } from "electron";
import { getDatabase } from "../db/database";

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

export function registerLoanHandlers(): void {
  const db = getDatabase();

  // List all active loans for a club
  ipcMain.handle("loans:get-by-club", (_event, clubId: string) => {
    const rows = db
      .prepare(
        `SELECT l.id, l.playerId, l.clubId, l.loanType, l.startDate, l.endDate, l.createdAt,
          p.firstName, p.lastName, p.birthDate, p.marketValue, p.mainPosition1,
          p.purchaseDate, p.wscPlayerId
        FROM loans l
        JOIN players p ON l.playerId = p.id
        WHERE l.clubId = ? AND l.endDate >= date('now')
        ORDER BY l.loanType, p.lastName`
      )
      .all(clubId);
    return rows;
  });

  // Loan a player IN (max 5)
  ipcMain.handle(
    "loans:create-in",
    (_event, payload: {
      clubId: string;
      firstName: string;
      lastName: string;
      birthDate: string;
      marketValue: number;
      mainPosition1: string;
      mainPosition2?: string | null;
      sidePosition1?: string | null;
      sidePosition2?: string | null;
      wasUnemployed?: boolean;
      endDate: string;
      wscPlayerId?: number | null;
    }) => {
      // Check limit
      const count = db
        .prepare("SELECT COUNT(*) as cnt FROM loans WHERE clubId = ? AND loanType = 'in' AND endDate >= date('now')")
        .get(payload.clubId) as any;
      if (count?.cnt >= 5) {
        throw new Error("Maximal 5 geliehene Spieler erlaubt.");
      }

      const playerId = createId("player");
      const loanId = createId("loan");
      const createdAt = new Date().toISOString();
      const today = new Date().toISOString().split("T")[0];

      // Create minimal player record
      db.prepare(
        `INSERT INTO players (id, clubId, firstName, lastName, birthDate, marketValue,
        purchaseDate, wasUnemployed, purchasePrice, mainPosition1, mainPosition2,
        sidePosition1, sidePosition2, wscPlayerId, assignedTeam, createdAt, deletedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        playerId, payload.clubId,
        payload.firstName.trim(), payload.lastName.trim(),
        payload.birthDate, payload.marketValue,
        today, payload.wasUnemployed ? 1 : 0, 0,
        payload.mainPosition1,
        payload.mainPosition2?.trim() || null,
        payload.sidePosition1?.trim() || null,
        payload.sidePosition2?.trim() || null,
        payload.wscPlayerId || null,
        null,
        createdAt, null
      );

      // Create loan record
      db.prepare(
        "INSERT INTO loans (id, playerId, clubId, loanType, startDate, endDate, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(loanId, playerId, payload.clubId, "in", today, payload.endDate, createdAt);

      return { playerId, loanId, loanType: "in" };
    }
  );

  // Loan a player OUT (max 8)
  ipcMain.handle(
    "loans:create-out",
    (_event, payload: { playerId: string; clubId: string; endDate: string }) => {
      const count = db
        .prepare("SELECT COUNT(*) as cnt FROM loans WHERE clubId = ? AND loanType = 'out' AND endDate >= date('now')")
        .get(payload.clubId) as any;
      if (count?.cnt >= 8) {
        throw new Error("Maximal 8 verliehene Spieler erlaubt.");
      }

      // Check player exists, belongs to club, and market value ≤ 20M
      const player = db
        .prepare("SELECT id, firstName, lastName, marketValue FROM players WHERE id = ? AND clubId = ? AND deletedAt IS NULL")
        .get(payload.playerId, payload.clubId) as any;
      if (!player) {
        throw new Error("Spieler nicht gefunden.");
      }
      if (player.marketValue > 20000000) {
        throw new Error(`${player.firstName} ${player.lastName} ist zu wertvoll zum Verleihen (max. 20 Mio. €).`);
      }

      // Check not already loaned
      const existingLoan = db
        .prepare("SELECT id FROM loans WHERE playerId = ? AND endDate >= date('now')")
        .get(payload.playerId) as any;
      if (existingLoan) {
        throw new Error("Spieler ist bereits verliehen.");
      }

      const loanId = createId("loan");
      const createdAt = new Date().toISOString();
      const today = new Date().toISOString().split("T")[0];

      db.prepare(
        "INSERT INTO loans (id, playerId, clubId, loanType, startDate, endDate, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(loanId, payload.playerId, payload.clubId, "out", today, payload.endDate, createdAt);

      return { loanId, loanType: "out" };
    }
  );

  // End loan early (both in and out)
  ipcMain.handle("loans:end", (_event, loanId: string) => {
    const today = new Date().toISOString().split("T")[0];
    db.prepare("UPDATE loans SET endDate = ? WHERE id = ?").run(today, loanId);
    return { ok: true };
  });

  // Recall loaned-out player (same as end loan)
  ipcMain.handle("loans:recall", (_event, loanId: string) => {
    const today = new Date().toISOString().split("T")[0];
    db.prepare("UPDATE loans SET endDate = ? WHERE id = ?").run(today, loanId);
    return { ok: true };
  });

  // Get active loans for a player
  ipcMain.handle("loans:get-by-player", (_event, playerId: string) => {
    const row = db
      .prepare("SELECT id, loanType, startDate, endDate FROM loans WHERE playerId = ? AND endDate >= date('now') LIMIT 1")
      .get(playerId);
    return row || null;
  });
}
