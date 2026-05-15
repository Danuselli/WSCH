import { ipcMain } from "electron";
import { getDatabase } from "../db/database";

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

function calculateMonthsAtClub(purchaseDate: string): number {
  const today = new Date();
  const purchase = new Date(purchaseDate);
  const months =
    (today.getFullYear() - purchase.getFullYear()) * 12 +
    (today.getMonth() - purchase.getMonth());
  return Math.max(0, months);
}

function getCurrentSeasonStart(): Date {
  const now = new Date();
  const month = now.getMonth();
  if (month < 6) return new Date(now.getFullYear(), 0, 1);
  return new Date(now.getFullYear(), 6, 1);
}

/**
 * Returns the start dates and names for the next `count` seasons.
 * Season boundaries are fixed: 1.1. (first half) and 1.7. (second half).
 */
function getNextSeasonStarts(count: number): { date: Date; name: string }[] {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0 = January

  // First upcoming half (1 = Jan–Jun, 2 = Jul–Dec)
  let half = currentMonth < 6 ? 2 : 1;
  let year = half === 1 ? currentYear + 1 : currentYear;

  const starts: { date: Date; name: string }[] = [];
  for (let i = 0; i < count; i++) {
    const month = half === 1 ? 0 : 6; // 0 = January, 6 = July
    starts.push({
      date: new Date(year, month, 1),
      name: `${year}/${half}`,
    });

    if (half === 1) {
      half = 2;
    } else {
      half = 1;
      year++;
    }
  }

  return starts;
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
          p.marketValue >= 100000 &&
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
      // Only youth-team players (exclude loaned-in, classify in JS)
      const allPlayers = db
        .prepare(
          `SELECT id, firstName, lastName, birthDate, marketValue, assignedTeam
          FROM players WHERE clubId = ? AND deletedAt IS NULL AND marketValue < 5000000
          AND (assignedTeam IS NULL OR assignedTeam != 'first')
          AND id NOT IN (SELECT playerId FROM loans WHERE loanType = 'in' AND endDate >= date('now'))`
        )
        .all(clubId) as any[];

      // Filter to youth only using JS age at season start (same as get-youth)
      const seasonStart = getCurrentSeasonStart();
      const players = allPlayers.filter((p: any) => {
        if (p.assignedTeam === 'youth') return true;
        // NULL: auto-classify as youth if age at season start < 22
        return calculateAge(p.birthDate, seasonStart) < 22;
      });

      const seasonStarts = getNextSeasonStarts(4);

      const allPromoted = new Set<string>();
      const projections = seasonStarts.map(({ date: futureDate, name: seasonName }) => {
        // New promotions this season
        const newPromotions = (players as any[])
          .filter((p) => {
            if (allPromoted.has(p.id)) return false;
            const futureAge = calculateAge(p.birthDate, futureDate);
            return futureAge >= 22;
          })
          .map((p) => {
            allPromoted.add(p.id);
            return {
              playerId: p.id,
              firstName: p.firstName,
              lastName: p.lastName,
              age: calculateAge(p.birthDate, futureDate),
            };
          });

        // Cumulative: all players promoted up to and including this season
        const cumulative = (players as any[])
          .filter((p) => allPromoted.has(p.id))
          .map((p) => ({
            playerId: p.id,
            firstName: p.firstName,
            lastName: p.lastName,
            age: calculateAge(p.birthDate, futureDate),
          }));

        return { season: seasonName, promotions: cumulative, newCount: newPromotions.length };
      });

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

    const club = db
      .prepare("SELECT accountBalance, takeoverDate FROM clubs WHERE id = ?")
      .get(clubId) as any;

    const players = db
      .prepare(`SELECT id, firstName, lastName, wscPlayerId FROM players`)
      .all();

    const playerMap = new Map(
      (players as any[]).map((p) => [p.id, { name: `${p.firstName} ${p.lastName}`, wscId: p.wscPlayerId }])
    );

    // Filter out purchases before takeover date
    const filtered = (transfers as any[]).filter((t) => {
      if (club?.takeoverDate && t.transferType === "purchase" && t.transferDate < club.takeoverDate) {
        return false;
      }
      return true;
    });

    let balance = 0;

    return filtered.map((t) => {
      const amount = t.transferType === "sale" ? t.price : -t.price;
      balance += amount;

      const playerInfo = playerMap.get(t.playerId);
      const playerName = playerInfo ? playerInfo.name : "Unknown";
      const wscLink = playerInfo?.wscId
        ? `<a href="#" onclick="event.preventDefault();window.wsch.openExternal('https://www.websoccer.ch/wsc/spieler.php?id=${playerInfo.wscId}')" title="In WSC öffnen">${playerName}</a>`
        : playerName;

      return {
        transferDate: t.transferDate,
        playerName: playerName,
        playerNameHtml: wscLink,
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

  // Add retroactive transfer (past income/expense without player link)
  ipcMain.handle(
    "transfers:add-retro",
    (_event, payload: {
      clubId: string;
      transferType: string;
      price: number;
      transferDate: string;
      playerName: string;
      playerId?: string | null;
    }) => {
      const id = `retro-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
      const createdAt = new Date().toISOString();
      db.prepare(
        "INSERT INTO transfers (id, playerId, clubId, transferType, price, playerName, transferDate, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(id, payload.playerId || null, payload.clubId, payload.transferType, payload.price, payload.playerName.trim(), payload.transferDate, createdAt);
      return { ok: true };
    }
  );
}
