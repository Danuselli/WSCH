// In-memory database that stores data in collections
// Provides a SQLite-like interface for compatibility

interface Club {
  id: string;
  name: string;
  createdAt: string;
  accountBalance: number;
}

interface Player {
  id: string;
  clubId: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  marketValue: number;
  purchaseDate: string;
  wasUnemployed: number;
  purchasePrice: number;
  sellPrice: number | null;
  mainPosition1: string;
  mainPosition2: string | null;
  sidePosition1: string | null;
  sidePosition2: string | null;
  wscPlayerId: number | null;
  createdAt: string;
  deletedAt: string | null;
  assignedTeam: string | null;
}

interface Season {
  id: string;
  clubId: string;
  name: string;
  startDate: string;
  endDate: string;
  createdAt: string;
}

interface Game {
  id: string;
  clubId: string;
  seasonId: string;
  gameDate: string;
  gameType: string;
  createdAt: string;
}

interface GameStat {
  id: string;
  playerId: string;
  gameId: string;
  rating: number | null;
  goals: number;
  assists: number;
  substitutionIn: number | null;
  substitutionOut: number | null;
  createdAt: string;
}

interface Transfer {
  id: string;
  playerId: string;
  clubId: string;
  transferType: string;
  price: number;
  transferDate: string;
  createdAt: string;
}

interface Settings {
  id: string;
  clubId: string;
  createdAt: string;
}

type Collection = Club[] | Player[] | Season[] | Game[] | GameStat[] | Transfer[] | Settings[];

class MemoryDatabase {
  collections = new Map<string, Collection>();

  constructor() {
    this.collections.set("clubs", [] as Club[]);
    this.collections.set("players", [] as Player[]);
    this.collections.set("seasons", [] as Season[]);
    this.collections.set("games", [] as Game[]);
    this.collections.set("gameStats", [] as GameStat[]);
    this.collections.set("transfers", [] as Transfer[]);
    this.collections.set("settings", [] as Settings[]);
  }

  exec(_sql: string): void {
    // No-op for compatibility
  }

  pragma(_pragma: string): void {
    // No-op for compatibility
  }

  prepare(sql: string) {
    const self = this;
    const sqlLower = sql.toLowerCase();

    return {
      run: (...params: (string | number | null)[]) => {
        if (sqlLower.includes("insert into clubs")) {
          const club: Club = {
            id: params[0] as string,
            name: params[1] as string,
            createdAt: params[2] as string,
            accountBalance: params[3] as number,
          };
          (self.collections.get("clubs") as Club[]).push(club);
        } else if (sqlLower.includes("insert into players")) {
          const player: Player = {
            id: params[0] as string,
            clubId: params[1] as string,
            firstName: params[2] as string,
            lastName: params[3] as string,
            birthDate: params[4] as string,
            marketValue: params[5] as number,
            purchaseDate: params[6] as string,
            wasUnemployed: params[7] as number,
            purchasePrice: params[8] as number,
            mainPosition1: params[9] as string,
            mainPosition2: (params[10] as string) || null,
            sidePosition1: (params[11] as string) || null,
            sidePosition2: (params[12] as string) || null,
            wscPlayerId: (params[13] as number) || null,
            createdAt: params[14] as string,
            deletedAt: (params[15] as string) || null,
            sellPrice: null,
            assignedTeam: null,
          };
          (self.collections.get("players") as Player[]).push(player);
        } else if (sqlLower.includes("insert into seasons")) {
          const season: Season = {
            id: params[0] as string,
            clubId: params[1] as string,
            name: params[2] as string,
            startDate: params[3] as string,
            endDate: params[4] as string,
            createdAt: params[5] as string,
          };
          (self.collections.get("seasons") as Season[]).push(season);
        } else if (sqlLower.includes("insert into transfers")) {
          const transfer: Transfer = {
            id: params[0] as string,
            playerId: params[1] as string,
            clubId: params[2] as string,
            transferType: params[3] as string,
            price: params[4] as number,
            transferDate: params[5] as string,
            createdAt: params[6] as string,
          };
          (self.collections.get("transfers") as Transfer[]).push(transfer);
        } else if (sqlLower.includes("insert into settings")) {
          const settings: Settings = {
            id: params[0] as string,
            clubId: params[1] as string,
            createdAt: params[2] as string,
          };
          (self.collections.get("settings") as Settings[]).push(settings);
        } else if (sqlLower.includes("insert into games")) {
          const game: Game = {
            id: params[0] as string,
            clubId: params[1] as string,
            seasonId: params[2] as string,
            gameDate: params[3] as string,
            gameType: params[4] as string,
            createdAt: params[5] as string,
          };
          (self.collections.get("games") as Game[]).push(game);
        } else if (sqlLower.includes("insert into gamestats")) {
          const stats: GameStat = {
            id: params[0] as string,
            playerId: params[1] as string,
            gameId: params[2] as string,
            rating: params[3] as number | null,
            goals: params[4] as number,
            assists: params[5] as number,
            substitutionIn: params[6] as number | null,
            substitutionOut: params[7] as number | null,
            createdAt: params[8] as string,
          };
          (self.collections.get("gameStats") as GameStat[]).push(stats);
        } else if (sqlLower.includes("update clubs set name")) {
          const club = (self.collections.get("clubs") as Club[]).find((c) => c.id === params[1]);
          if (club) club.name = params[0] as string;
        } else if (sqlLower.includes("update clubs set accountbalance")) {
          const club = (self.collections.get("clubs") as Club[]).find((c) => c.id === params[1]);
          if (club) club.accountBalance += params[0] as number;
        } else if (sqlLower.includes("update players set")) {
          const playerId = params[params.length - 1] as string;
          const player = (self.collections.get("players") as Player[]).find((p) => p.id === playerId);
          if (player) {
            if (sqlLower.includes("firstname") && sqlLower.includes("lastname")) {
              // Full update (duplicate found, re-activate player)
              player.firstName = params[0] as string;
              player.lastName = params[1] as string;
              player.birthDate = params[2] as string;
              player.marketValue = params[3] as number;
              player.purchaseDate = params[4] as string;
              player.wasUnemployed = params[5] as number;
              player.purchasePrice = params[6] as number;
              player.mainPosition1 = params[7] as string;
              player.mainPosition2 = (params[8] as string) || null;
              player.sidePosition1 = (params[9] as string) || null;
              player.sidePosition2 = (params[10] as string) || null;
              player.wscPlayerId = (params[11] as number) || null;
              player.sellPrice = null;
              player.deletedAt = null;
            } else if (sqlLower.includes("mainposition1")) {
              player.mainPosition1 = params[0] as string;
              player.mainPosition2 = (params[1] as string) || null;
              player.sidePosition1 = (params[2] as string) || null;
              player.sidePosition2 = (params[3] as string) || null;
            } else if (sqlLower.includes("marketvalue")) {
              player.marketValue = params[0] as number;
            } else if (sqlLower.includes("sellprice")) {
              player.sellPrice = params[0] as number;
              player.deletedAt = params[1] as string;
            } else if (sqlLower.includes("deletedat") && !sqlLower.includes("sellprice")) {
              player.deletedAt = params[0] as string;
            } else if (sqlLower.includes("assignedteam")) {
              player.assignedTeam = params[0] as string;
            }
          }
        }
        return { changes: 1 };
      },

      all: (...params: (string | number | null)[]) => {
        const clubId = params[0] as string;

        if (sqlLower.includes("select") && sqlLower.includes("from clubs")) {
          if (sqlLower.includes("where")) {
            return (self.collections.get("clubs") as Club[]).filter((c) => c.id === clubId);
          }
          return self.collections.get("clubs") as Club[];
        }

        if (sqlLower.includes("select") && sqlLower.includes("from players")) {
          const now = new Date();
          const currentYear = now.getFullYear();
          let result = (self.collections.get("players") as Player[]).filter(
            (p) => p.clubId === clubId
          );
          // Only exclude deleted players when the SQL explicitly requests it
          if (sqlLower.includes("deletedat is null")) {
            result = result.filter((p) => p.deletedAt === null);
          }

          // Age at current season start (1.1. or 1.7.) – players age into
          // the first team only at season boundaries, not mid-season.
          const seasonStart = new Date(currentYear, now.getMonth() < 6 ? 0 : 6, 1);

          const calculateAge = (birthDate: string, referenceDate?: Date): number => {
            const ref = referenceDate || now;
            const birth = new Date(birthDate);
            let age = ref.getFullYear() - birth.getFullYear();
            const monthDiff = ref.getMonth() - birth.getMonth();
            if (monthDiff < 0 || (monthDiff === 0 && ref.getDate() < birth.getDate())) age--;
            return age;
          };

          if (sqlLower.includes(">= 22")) {
            result = result.filter((p) => {
              if (p.assignedTeam === "first") return true;
              if (p.assignedTeam === "youth") return false;
              const age = calculateAge(p.birthDate, seasonStart);
              return age >= 22 || p.marketValue >= 5000000;
            });
          } else if (sqlLower.includes("< 22")) {
            result = result.filter((p) => {
              if (p.assignedTeam === "youth") return true;
              if (p.assignedTeam === "first") return false;
              const age = calculateAge(p.birthDate, seasonStart);
              return age < 22 && p.marketValue < 5000000;
            });
          }

          return result;
        }

        if (sqlLower.includes("select") && sqlLower.includes("from games")) {
          return (self.collections.get("games") as Game[]).filter((g) => g.clubId === clubId);
        }

        if (sqlLower.includes("select") && sqlLower.includes("from gamestats")) {
          return self.collections.get("gameStats") as GameStat[];
        }

        if (sqlLower.includes("select") && sqlLower.includes("from seasons")) {
          return (self.collections.get("seasons") as Season[]).filter((s) => s.clubId === clubId);
        }

        if (sqlLower.includes("select") && sqlLower.includes("from transfers")) {
          return (self.collections.get("transfers") as Transfer[]).filter((t) => t.clubId === clubId);
        }

        return [];
      },

      get: (...params: (string | number | null)[]) => {
        if (sqlLower.includes("select") && sqlLower.includes("from clubs")) {
          return (self.collections.get("clubs") as Club[]).find((c) => c.id === params[0]) || null;
        } else if (sqlLower.includes("select") && sqlLower.includes("from players")) {
          return (self.collections.get("players") as Player[]).find((p) => p.id === params[0]) || null;
        } else if (sqlLower.includes("select") && sqlLower.includes("from seasons")) {
          return (self.collections.get("seasons") as Season[]).find((s) => s.id === params[0]) || null;
        } else if (sqlLower.includes("select") && sqlLower.includes("from games")) {
          return (self.collections.get("games") as Game[]).find((g) => g.id === params[0]) || null;
        }

        return null;
      },
    };
  }

  close(): void {
    // No-op
  }
}

let dbInstance: MemoryDatabase | null = null;

export function initializeDatabase(): MemoryDatabase {
  if (dbInstance) {
    return dbInstance;
  }

  dbInstance = new MemoryDatabase();
  dbInstance.pragma("foreign_keys = ON");
  console.log("[DB] Memory database initialized");
  return dbInstance;
}

export function getDatabase(): MemoryDatabase {
  if (!dbInstance) {
    throw new Error("Database not initialized. Call initializeDatabase() first.");
  }

  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
