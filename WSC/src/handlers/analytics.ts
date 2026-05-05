import { ipcMain } from "electron";
import { getDatabase } from "../db/database";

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

function calculateMonthsAtClub(purchaseDate: string): number {
  const today = new Date();
  const purchase = new Date(purchaseDate);
  const months =
    (today.getFullYear() - purchase.getFullYear()) * 12 +
    (today.getMonth() - purchase.getMonth());
  return Math.max(0, months);
}

export function registerAnalyticsHandlers(): void {
  const db = getDatabase();

  ipcMain.handle("analytics:promotion-eligible", (_event, clubId: string) => {
    const players = db
      .prepare(
        `SELECT id, firstName, lastName, birthDate, marketValue, purchaseDate, wasUnemployed
          FROM players WHERE clubId = ? AND deletedAt IS NULL`
      )
      .all(clubId);

    const candidates = (players as any[])
      .filter((p) => {
        const monthsAtClub = calculateMonthsAtClub(p.purchaseDate);
        return (
          p.wasUnemployed === 0 &&
          monthsAtClub >= 6 &&
          p.marketValue < 2000000
        );
      })
      .map((p) => ({
        playerId: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        monthsAtClub: calculateMonthsAtClub(p.purchaseDate),
        marketValue: p.marketValue,
        age: calculateAge(p.birthDate),
      }))
      .sort((a, b) => b.monthsAtClub - a.monthsAtClub)
      .slice(0, 5);

    return candidates;
  });

  ipcMain.handle(
    "analytics:promotion-projection",
    (_event, clubId: string) => {
      const projections: {
        season: string;
        promotions: {
          playerId: string;
          firstName: string;
          lastName: string;
          age: number;
        }[];
      }[] = [];
      const now = new Date();

      const players = db
        .prepare(
          `SELECT id, firstName, lastName, birthDate, marketValue
          FROM players WHERE clubId = ? AND deletedAt IS NULL AND marketValue < 5000000`
        )
        .all(clubId);

      for (let i = 1; i <= 4; i++) {
        const futureDate = new Date(now);
        futureDate.setMonth(futureDate.getMonth() + i * 6);
        const year = futureDate.getFullYear();
        const month = futureDate.getMonth();
        const seasonName = month < 6 ? `${year}/1` : `${year}/2`;

        const promotions = (players as any[])
          .filter((p) => {
            const currentAge = calculateAge(p.birthDate);
            const futureAge = currentAge + i;
            return futureAge > 22 && futureAge <= 25;
          })
          .map((p) => ({
            playerId: p.id,
            firstName: p.firstName,
            lastName: p.lastName,
            age: calculateAge(p.birthDate) + i,
          }));

        projections.push({
          season: seasonName,
          promotions,
        });
      }

      return projections;
    }
  );

  ipcMain.handle("analytics:financial-summary", (_event, clubId: string) => {
    const transfers = db
      .prepare(
        `SELECT id, playerId, transferType, price, transferDate
          FROM transfers WHERE clubId = ? ORDER BY transferDate DESC`
      )
      .all(clubId);

    const players = db
      .prepare(`SELECT id, firstName, lastName FROM players`)
      .all();

    const playerMap = new Map(
      (players as any[]).map((p) => [p.id, `${p.firstName} ${p.lastName}`])
    );

    let balance = 0;

    return (transfers as any[]).map((t) => {
      const amount = t.transferType === "sale" ? t.price : -t.price;
      balance += amount;

      return {
        transferDate: t.transferDate,
        playerName: playerMap.get(t.playerId) || "Unknown",
        transferType: t.transferType,
        price: t.price,
        balance,
      };
    });
  });

  ipcMain.handle(
    "analytics:account-projection",
    (
      _event,
      payload: {
        currentBalance: number;
        homeGameRevenue: number;
        awayGameRevenue: number;
        targetBalance: number;
      }
    ) => {
      const { currentBalance, homeGameRevenue, awayGameRevenue, targetBalance } =
        payload;

      if (currentBalance >= targetBalance) {
        return {
          daysUntilTarget: 0,
          weeksUntilTarget: 0,
          message: `Zielkonto bereits erreicht! (Aktuell: €${currentBalance.toLocaleString()})`,
        };
      }

      const weeklyRevenue = homeGameRevenue * 2 + awayGameRevenue * 2;

      if (weeklyRevenue <= 0) {
        return {
          daysUntilTarget: -1,
          weeksUntilTarget: -1,
          message: "Keine Spieleinnahmen pro Woche konfiguriert.",
        };
      }

      const balanceDifference = targetBalance - currentBalance;
      const weeksNeeded = Math.ceil(balanceDifference / weeklyRevenue);
      const daysNeeded = weeksNeeded * 7;

      const projectionDate = new Date();
      projectionDate.setDate(projectionDate.getDate() + daysNeeded);

      return {
        daysUntilTarget: daysNeeded,
        weeksUntilTarget: weeksNeeded,
        message: `Geschätzt ${weeksNeeded} Wochen bis €${targetBalance.toLocaleString()} (${projectionDate.toLocaleDateString(
          "de-DE"
        )})`,
      };
    }
  );

  ipcMain.handle("analytics:player-stats", (_event, playerId: string) => {
    const gameStats = db
      .prepare(
        `SELECT rating, goals, assists FROM gameStats WHERE playerId = ?`
      )
      .all(playerId);

    if (gameStats.length === 0) {
      return {
        games: 0,
        gamesWithGoals: 0,
        totalGoals: 0,
        totalAssists: 0,
        avgRating: 0,
      };
    }

    const totalGoals = (gameStats as any[]).reduce(
      (sum, s) => sum + (s.goals || 0),
      0
    );
    const totalAssists = (gameStats as any[]).reduce(
      (sum, s) => sum + (s.assists || 0),
      0
    );
    const gamesWithGoals = (gameStats as any[]).filter(
      (s) => s.goals && s.goals > 0
    ).length;
    const avgRating =
      (gameStats as any[]).reduce(
        (sum, s) => sum + (s.rating || 0),
        0
      ) / gameStats.length;

    return {
      games: gameStats.length,
      gamesWithGoals,
      totalGoals,
      totalAssists,
      avgRating: avgRating.toFixed(2),
    };
  });
}
