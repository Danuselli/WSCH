import { ipcMain } from "electron";
import { getDatabase } from "../db/database";
import { calculateVirtualPositions } from "../utils/positions";

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

function calculateAge(birthDate: string, referenceDate?: Date): number {
  const ref = referenceDate || new Date();
  const birth = new Date(birthDate);
  let age = ref.getFullYear() - birth.getFullYear();
  const monthDiff = ref.getMonth() - birth.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && ref.getDate() < birth.getDate())) {
    age--;
  }

  return age;
}

function getCurrentSeasonStart(): Date {
  const now = new Date();
  const month = now.getMonth(); // 0=Jan
  // Season halves: 1.1. (first half) and 1.7. (second half)
  if (month < 6) return new Date(now.getFullYear(), 0, 1); // January 1
  return new Date(now.getFullYear(), 6, 1); // July 1
}

export function registerPlayerHandlers(): void {
  const db = getDatabase();

  ipcMain.handle(
    "players:create",
    (
      _event,
      payload: {
        clubId: string;
        firstName: string;
        lastName: string;
        birthDate: string;
        purchaseDate: string;
        marketValue: number;
        purchasePrice: number;
        wasUnemployed: boolean;
        mainPosition1: string;
        mainPosition2?: string | null;
        sidePosition1?: string | null;
        sidePosition2?: string | null;
        wscPlayerId?: number | null;
      }
    ) => {
      const firstName = payload.firstName.trim();
      const lastName = payload.lastName.trim();
      const birthDate = payload.birthDate.trim();
      const marketValue = Number(payload.marketValue);
      const purchaseDate = payload.purchaseDate.trim();
      const wasUnemployed = payload.wasUnemployed ? 1 : 0;
      const purchasePrice = Number(payload.purchasePrice);
      const mainPosition1 = payload.mainPosition1.trim();
      const mainPosition2 = payload.mainPosition2?.trim() || null;
      const sidePosition1 = payload.sidePosition1?.trim() || null;
      const sidePosition2 = payload.sidePosition2?.trim() || null;
      const wscPlayerId = payload.wscPlayerId ? Number(payload.wscPlayerId) : null;

      if (!firstName || !lastName || !birthDate || !purchaseDate) {
        throw new Error(
          "First name, last name, birth date, and purchase date are required."
        );
      }

      if (!mainPosition1) {
        throw new Error("Main position is required.");
      }

      if (Number.isNaN(marketValue) || marketValue < 0) {
        throw new Error("Market value must be a non-negative number.");
      }

      if (Number.isNaN(purchasePrice) || purchasePrice < 0) {
        throw new Error("Purchase price must be a non-negative number.");
      }

      const id = createId("player");
      const createdAt = new Date().toISOString();

      const stmt = db.prepare(
        `INSERT INTO players
        (id, clubId, firstName, lastName, birthDate, marketValue, purchaseDate, wasUnemployed, purchasePrice,
         mainPosition1, mainPosition2, sidePosition1, sidePosition2, wscPlayerId, assignedTeam, createdAt, deletedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      stmt.run(
        id,
        payload.clubId,
        firstName,
        lastName,
        birthDate,
        marketValue,
        purchaseDate,
        wasUnemployed,
        purchasePrice,
        mainPosition1,
        mainPosition2,
        sidePosition1,
        sidePosition2,
        wscPlayerId,
        null,
        createdAt,
        null
      );

      // Record purchase transfer for financial tracking
      if (purchasePrice > 0) {
        const transferId = createId("transfer");
        const transferStmt = db.prepare(
          `INSERT INTO transfers (id, playerId, clubId, transferType, price, transferDate, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        transferStmt.run(
          transferId,
          id,
          payload.clubId,
          "purchase",
          purchasePrice,
          purchaseDate,
          createdAt
        );
      }

      const positions = calculateVirtualPositions(
        mainPosition1,
        mainPosition2,
        sidePosition1,
        sidePosition2
      );

      return {
        id,
        clubId: payload.clubId,
        firstName,
        lastName,
        birthDate,
        marketValue,
        purchaseDate,
        wasUnemployed,
        purchasePrice,
        sellPrice: null,
        mainPosition1,
        mainPosition2,
        sidePosition1,
        sidePosition2,
        wscPlayerId,
        createdAt,
        deletedAt: null,
        age: calculateAge(birthDate),
        positions,
      };
    }
  );

  // Duplicate check: by wscPlayerId or by name+birthDate
  ipcMain.handle(
    "players:find-duplicate",
    (_event, payload: { clubId: string; wscPlayerId?: number | null; firstName: string; lastName: string; birthDate: string }) => {
      const allPlayers = db
        .prepare(`SELECT id, firstName, lastName, birthDate, wscPlayerId FROM players`)
        .all() as any[];

      // Search by WSC-ID first (if provided)
      if (payload.wscPlayerId) {
        const matchById = allPlayers.find((p) => p.wscPlayerId === payload.wscPlayerId);
        if (matchById) return matchById;
      }

      // Fallback: search by name + birthDate (always)
      const matchByName = allPlayers.find(
        (p) =>
          p.firstName.toLowerCase() === payload.firstName.toLowerCase() &&
          p.lastName.toLowerCase() === payload.lastName.toLowerCase() &&
          p.birthDate === payload.birthDate
      );
      return matchByName || null;
    }
  );

  // Update existing player with new data
  ipcMain.handle(
    "players:update-existing",
    (_event, payload: {
      playerId: string;
      clubId: string;
      firstName: string;
      lastName: string;
      birthDate: string;
      purchaseDate: string;
      marketValue: number;
      purchasePrice: number;
      wasUnemployed: boolean;
      mainPosition1: string;
      mainPosition2?: string | null;
      sidePosition1?: string | null;
      sidePosition2?: string | null;
      wscPlayerId?: number | null;
    }) => {
      const firstName = payload.firstName.trim();
      const lastName = payload.lastName.trim();
      const birthDate = payload.birthDate.trim();
      const marketValue = Number(payload.marketValue);
      const purchaseDate = payload.purchaseDate.trim();
      const wasUnemployed = payload.wasUnemployed ? 1 : 0;
      const purchasePrice = Number(payload.purchasePrice);
      const mainPosition1 = payload.mainPosition1.trim();
      const mainPosition2 = payload.mainPosition2?.trim() || null;
      const sidePosition1 = payload.sidePosition1?.trim() || null;
      const sidePosition2 = payload.sidePosition2?.trim() || null;
      const wscPlayerId = payload.wscPlayerId ? Number(payload.wscPlayerId) : null;

      const stmt = db.prepare(
        `UPDATE players SET clubId = ?, firstName = ?, lastName = ?, birthDate = ?,
          marketValue = ?, purchaseDate = ?, wasUnemployed = ?, purchasePrice = ?,
          mainPosition1 = ?, mainPosition2 = ?, sidePosition1 = ?, sidePosition2 = ?,
          wscPlayerId = ?, sellPrice = NULL, deletedAt = NULL
          WHERE id = ?`
      );
      stmt.run(
        payload.clubId,
        firstName, lastName, birthDate,
        marketValue, purchaseDate, wasUnemployed, purchasePrice,
        mainPosition1, mainPosition2, sidePosition1, sidePosition2,
        wscPlayerId,
        payload.playerId
      );

      const row = db
        .prepare(`SELECT id, clubId, firstName, lastName, birthDate, marketValue,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, createdAt, deletedAt, wscPlayerId
          FROM players WHERE id = ?`)
        .get(payload.playerId);

      return {
        ...(row as any),
        age: calculateAge((row as any).birthDate),
        positions: calculateVirtualPositions(
          (row as any).mainPosition1, (row as any).mainPosition2,
          (row as any).sidePosition1, (row as any).sidePosition2
        ),
      };
    }
  );

  ipcMain.handle("players:get-by-club", (_event, clubId: string) => {
    const rows = db
      .prepare(
        `SELECT id, clubId, firstName, lastName, birthDate, marketValue,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, createdAt, deletedAt
          FROM players WHERE clubId = ? AND deletedAt IS NULL`
      )
      .all(clubId);

    return (rows as any[]).map((p) => ({
      ...p,
      age: calculateAge(p.birthDate),
      positions: calculateVirtualPositions(
        p.mainPosition1,
        p.mainPosition2,
        p.sidePosition1,
        p.sidePosition2
      ),
    }));
  });

  // Get ALL players across all clubs (for combined player list)
  ipcMain.handle("players:get-all", () => {
    const rows = db
      .prepare(
        `SELECT p.id, p.clubId, c.name as clubName, p.firstName, p.lastName,
          p.birthDate, p.marketValue, p.purchaseDate, p.wasUnemployed, p.purchasePrice,
          p.sellPrice, p.mainPosition1, p.mainPosition2, p.sidePosition1, p.sidePosition2,
          p.createdAt, p.deletedAt
          FROM players p LEFT JOIN clubs c ON p.clubId = c.id
          WHERE p.deletedAt IS NULL
          ORDER BY p.createdAt DESC`
      )
      .all();

    return (rows as any[]).map((p) => ({
      ...p,
      age: calculateAge(p.birthDate),
      positions: calculateVirtualPositions(
        p.mainPosition1,
        p.mainPosition2,
        p.sidePosition1,
        p.sidePosition2
      ),
    }));
  });

  ipcMain.handle("players:get-first-team", (_event, clubId: string) => {
    // Load all active players, classify in JS – avoids SQL date math quirks
    const rows = db
      .prepare(
        `SELECT id, clubId, firstName, lastName, birthDate, marketValue, assignedTeam,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, createdAt, deletedAt
          FROM players WHERE clubId = ? AND deletedAt IS NULL
          AND id NOT IN (SELECT playerId FROM loans WHERE loanType = 'out' AND endDate >= date('now'))`
      )
      .all(clubId) as any[];

    // Get loaned-in player IDs for forced-first-team treatment
    const loanInIds = new Set(
      (db.prepare("SELECT playerId FROM loans WHERE loanType = 'in' AND endDate >= date('now')")
        .all() as any[]).map((r: any) => r.playerId)
    );

    const seasonStart = getCurrentSeasonStart();

    return rows
      .filter((p: any) => {
        if (loanInIds.has(p.id)) return true; // loaned-in always first team
        if (p.assignedTeam === 'first') return true;
        if (p.assignedTeam === 'youth') return false;
        // NULL assignedTeam: auto-classify by age at season start
        return calculateAge(p.birthDate, seasonStart) >= 22 || p.marketValue >= 5000000;
      })
      .map((p: any) => ({
        ...p,
        age: calculateAge(p.birthDate),
        positions: calculateVirtualPositions(p.mainPosition1, p.mainPosition2, p.sidePosition1, p.sidePosition2),
      }));
  });

  ipcMain.handle("players:get-youth", (_event, clubId: string) => {
    const seasonStart = getCurrentSeasonStart();
    const rows = db
      .prepare(
        `SELECT id, clubId, firstName, lastName, birthDate, marketValue, assignedTeam,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, createdAt, deletedAt
          FROM players WHERE clubId = ? AND deletedAt IS NULL
          AND id NOT IN (SELECT playerId FROM loans WHERE loanType = 'out' AND endDate >= date('now'))
          AND id NOT IN (SELECT playerId FROM loans WHERE loanType = 'in' AND endDate >= date('now'))`
      )
      .all(clubId) as any[];

    return rows
      .filter((p: any) => {
        if (p.assignedTeam === 'youth') return true;
        if (p.assignedTeam === 'first') return false;
        // NULL assignedTeam: auto-classify by age at season start
        return calculateAge(p.birthDate, seasonStart) < 22 && p.marketValue < 5000000;
      })
      .map((p: any) => ({
        ...p,
        age: calculateAge(p.birthDate),
        positions: calculateVirtualPositions(p.mainPosition1, p.mainPosition2, p.sidePosition1, p.sidePosition2),
      }));
  });

  ipcMain.handle(
    "players:sell",
    (_event, payload: { playerId: string; sellPrice: number; clubId: string }) => {
      const sellPrice = Number(payload.sellPrice);

      if (Number.isNaN(sellPrice) || sellPrice < 0) {
        throw new Error("Sell price must be a non-negative number.");
      }

      const stmt = db.prepare(
        "UPDATE players SET sellPrice = ?, deletedAt = ? WHERE id = ?"
      );
      stmt.run(sellPrice, new Date().toISOString(), payload.playerId);

      // Record transfer
      const transferId = createId("transfer");
      const transferStmt = db.prepare(
        `INSERT INTO transfers (id, playerId, clubId, transferType, price, transferDate, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      transferStmt.run(
        transferId,
        payload.playerId,
        payload.clubId,
        "sale",
        sellPrice,
        new Date().toISOString(),
        new Date().toISOString()
      );

      // Update club balance
      const balanceStmt = db.prepare(
        "UPDATE clubs SET accountBalance = accountBalance + ? WHERE id = ?"
      );
      balanceStmt.run(sellPrice, payload.clubId);

      return { success: true };
    }
  );

  ipcMain.handle("players:delete", (_event, playerId: string) => {
    const stmt = db.prepare(
      "UPDATE players SET deletedAt = ? WHERE id = ?"
    );
    stmt.run(new Date().toISOString(), playerId);
  });

  ipcMain.handle("players:get-by-id", (_event, playerId: string) => {
    const row = db
      .prepare(
        `SELECT id, clubId, firstName, lastName, birthDate, marketValue,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, wscPlayerId, createdAt, deletedAt
          FROM players WHERE id = ?`
      )
      .get(playerId);

    return row
      ? {
          ...(row as any),
          age: calculateAge((row as any).birthDate),
          positions: calculateVirtualPositions(
            (row as any).mainPosition1,
            (row as any).mainPosition2,
            (row as any).sidePosition1,
            (row as any).sidePosition2
          ),
        }
      : null;
  });

  ipcMain.handle(
    "players:update-full",
    (_event, payload: {
      playerId: string;
      firstName: string;
      lastName: string;
      birthDate: string;
      purchaseDate: string;
      marketValue: number;
      purchasePrice: number;
      wasUnemployed: boolean;
      mainPosition1: string;
      mainPosition2?: string | null;
      sidePosition1?: string | null;
      sidePosition2?: string | null;
      wscPlayerId?: number | null;
    }) => {
      const firstName = payload.firstName.trim();
      const lastName = payload.lastName.trim();
      const birthDate = payload.birthDate.trim();
      const marketValue = Number(payload.marketValue);
      const purchaseDate = payload.purchaseDate.trim();
      const wasUnemployed = payload.wasUnemployed ? 1 : 0;
      const purchasePrice = Number(payload.purchasePrice);
      const mainPosition1 = payload.mainPosition1.trim();
      const mainPosition2 = payload.mainPosition2?.trim() || null;
      const sidePosition1 = payload.sidePosition1?.trim() || null;
      const sidePosition2 = payload.sidePosition2?.trim() || null;
      const wscPlayerId = payload.wscPlayerId ? Number(payload.wscPlayerId) : null;

      if (!firstName || !lastName || !birthDate || !purchaseDate || !mainPosition1) {
        throw new Error("First name, last name, birth date, purchase date, and main position are required.");
      }

      const stmt = db.prepare(
        `UPDATE players SET firstName = ?, lastName = ?, birthDate = ?,
          marketValue = ?, purchaseDate = ?, wasUnemployed = ?, purchasePrice = ?,
          mainPosition1 = ?, mainPosition2 = ?, sidePosition1 = ?, sidePosition2 = ?,
          wscPlayerId = ?
          WHERE id = ?`
      );
      stmt.run(
        firstName, lastName, birthDate,
        marketValue, purchaseDate, wasUnemployed, purchasePrice,
        mainPosition1, mainPosition2, sidePosition1, sidePosition2,
        wscPlayerId,
        payload.playerId
      );

      const row = db
        .prepare(
          `SELECT id, clubId, firstName, lastName, birthDate, marketValue,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, wscPlayerId, createdAt, deletedAt
          FROM players WHERE id = ?`
        )
        .get(payload.playerId);

      return {
        ...(row as any),
        age: calculateAge((row as any).birthDate),
        positions: calculateVirtualPositions(
          (row as any).mainPosition1,
          (row as any).mainPosition2,
          (row as any).sidePosition1,
          (row as any).sidePosition2
        ),
      };
    }
  );

  ipcMain.handle(
    "players:update-positions",
    (
      _event,
      payload: {
        playerId: string;
        mainPosition1: string;
        mainPosition2?: string | null;
        sidePosition1?: string | null;
        sidePosition2?: string | null;
      }
    ) => {
      const mainPosition1 = payload.mainPosition1.trim();

      if (!mainPosition1) {
        throw new Error("Main position 1 is required.");
      }

      const mainPosition2 = payload.mainPosition2?.trim() || null;
      const sidePosition1 = payload.sidePosition1?.trim() || null;
      const sidePosition2 = payload.sidePosition2?.trim() || null;

      const stmt = db.prepare(
        `UPDATE players SET mainPosition1 = ?, mainPosition2 = ?, sidePosition1 = ?, sidePosition2 = ?
        WHERE id = ?`
      );
      stmt.run(
        mainPosition1,
        mainPosition2,
        sidePosition1,
        sidePosition2,
        payload.playerId
      );

      const row = db
        .prepare(
          `SELECT id, clubId, firstName, lastName, birthDate, marketValue,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, createdAt, deletedAt
          FROM players WHERE id = ?`
        )
        .get(payload.playerId);

      return {
        ...(row as any),
        age: calculateAge((row as any).birthDate),
        positions: calculateVirtualPositions(
          (row as any).mainPosition1,
          (row as any).mainPosition2,
          (row as any).sidePosition1,
          (row as any).sidePosition2
        ),
      };
    }
  );

  ipcMain.handle("players:update-market-value", (_event, payload: { playerId: string; newMarketValue: number }) => {
    const stmt = db.prepare(
      "UPDATE players SET marketValue = ? WHERE id = ?"
    );
    stmt.run(payload.newMarketValue, payload.playerId);
  });

  ipcMain.handle(
    "players:promote-to-first-team",
    (_event, payload: { playerId: string }) => {
      const stmt = db.prepare(
        "UPDATE players SET assignedTeam = ? WHERE id = ?"
      );
      stmt.run("first", payload.playerId);

      const row = db
        .prepare(
          `SELECT id, clubId, firstName, lastName, birthDate, marketValue,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, createdAt, deletedAt
          FROM players WHERE id = ?`
        )
        .get(payload.playerId);

      return {
        ...(row as any),
        age: calculateAge((row as any).birthDate),
        positions: calculateVirtualPositions(
          (row as any).mainPosition1,
          (row as any).mainPosition2,
          (row as any).sidePosition1,
          (row as any).sidePosition2
        ),
      };
    }
  );

  ipcMain.handle(
    "players:demote-to-youth",
    (_event, payload: { playerId: string }) => {
      // Block demotion for players aged 22+
      const player = db
        .prepare("SELECT id, firstName, lastName, birthDate FROM players WHERE id = ?")
        .get(payload.playerId) as any;
      if (player && calculateAge(player.birthDate) >= 22) {
        throw new Error(`${player.firstName} ${player.lastName} ist 22+ und kann nicht zurückgestuft werden.`);
      }

      const stmt = db.prepare(
        "UPDATE players SET assignedTeam = ? WHERE id = ?"
      );
      stmt.run("youth", payload.playerId);

      const row = db
        .prepare(
          `SELECT id, clubId, firstName, lastName, birthDate, marketValue,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, createdAt, deletedAt
          FROM players WHERE id = ?`
        )
        .get(payload.playerId);

      return {
        ...(row as any),
        age: calculateAge((row as any).birthDate),
        positions: calculateVirtualPositions(
          (row as any).mainPosition1,
          (row as any).mainPosition2,
          (row as any).sidePosition1,
          (row as any).sidePosition2
        ),
      };
    }
  );
}
