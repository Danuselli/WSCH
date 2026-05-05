import { ipcMain } from "electron";
import { getDatabase } from "../db/database";
import { calculateVirtualPositions } from "../utils/positions";

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

function calculateAge(birthDate: string): number {
  const today = new Date();
  const birth = new Date(birthDate);
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }

  return age;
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
         mainPosition1, mainPosition2, sidePosition1, sidePosition2, createdAt, deletedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        createdAt,
        null
      );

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
        createdAt,
        deletedAt: null,
        age: calculateAge(birthDate),
        positions,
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

  ipcMain.handle("players:get-first-team", (_event, clubId: string) => {
    const rows = db
      .prepare(
        `SELECT id, clubId, firstName, lastName, birthDate, marketValue,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, createdAt, deletedAt
          FROM players WHERE clubId = ? AND deletedAt IS NULL AND
          ((strftime('%Y', 'now') - strftime('%Y', birthDate)) > 22 OR marketValue >= 5000000)`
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

  ipcMain.handle("players:get-youth", (_event, clubId: string) => {
    const rows = db
      .prepare(
        `SELECT id, clubId, firstName, lastName, birthDate, marketValue,
          purchaseDate, wasUnemployed, purchasePrice, sellPrice, mainPosition1, mainPosition2,
          sidePosition1, sidePosition2, createdAt, deletedAt
          FROM players WHERE clubId = ? AND deletedAt IS NULL AND
          ((strftime('%Y', 'now') - strftime('%Y', birthDate)) <= 22 AND marketValue < 5000000)`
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
          sidePosition1, sidePosition2, createdAt, deletedAt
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
