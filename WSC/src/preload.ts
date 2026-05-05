import { contextBridge, ipcRenderer } from "electron";

type AppInfo = {
  name: string;
  version: string;
  platform: string;
};

type Club = {
  id: string;
  name: string;
  accountBalance: number;
  createdAt: string;
};

type Player = {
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
  createdAt: string;
  deletedAt: string | null;
  age?: number;
};

type Season = {
  id: string;
  clubId: string;
  name: string;
  startDate: string;
  endDate: string;
  createdAt: string;
};

type Game = {
  id: string;
  clubId: string;
  seasonId: string;
  gameDate: string;
  gameType: string;
  createdAt: string;
};

type GameStat = {
  id: string;
  playerId: string;
  gameId: string;
  rating: number | null;
  goals: number;
  assists: number;
  substitutionIn: number | null;
  substitutionOut: number | null;
  createdAt: string;
};

type PromotionCandidate = {
  playerId: string;
  firstName: string;
  lastName: string;
  monthsAtClub: number;
  marketValue: number;
  age: number;
};

type ProjectionData = {
  season: string;
  promotions: {
    playerId: string;
    firstName: string;
    lastName: string;
    age: number;
  }[];
};

type FinancialRecord = {
  transferDate: string;
  playerName: string;
  transferType: string;
  price: number;
  balance: number;
};

contextBridge.exposeInMainWorld("wsch", {
  // App
  getInfo: (): Promise<AppInfo> => ipcRenderer.invoke("app:get-info"),

  // Clubs
  getAllClubs: (): Promise<Club[]> => ipcRenderer.invoke("clubs:get-all"),
  createClub: (payload: { name: string }): Promise<Club> =>
    ipcRenderer.invoke("clubs:create", payload),
  getClubById: (clubId: string): Promise<Club | null> =>
    ipcRenderer.invoke("clubs:get-by-id", clubId),
  updateClubBalance: (payload: { clubId: string; amount: number }): Promise<{ accountBalance: number }> =>
    ipcRenderer.invoke("clubs:update-balance", payload),

  // Players
  createPlayer: (payload: {
    clubId: string;
    firstName: string;
    lastName: string;
    birthDate: string;
    marketValue: number;
    purchaseDate: string;
    wasUnemployed: boolean;
    purchasePrice: number;
  }): Promise<Player> =>
    ipcRenderer.invoke("players:create", payload),
  getPlayersByClub: (clubId: string): Promise<(Player & { age: number })[]> =>
    ipcRenderer.invoke("players:get-by-club", clubId),
  getFirstTeam: (clubId: string): Promise<(Player & { age: number })[]> =>
    ipcRenderer.invoke("players:get-first-team", clubId),
  getYouthTeam: (clubId: string): Promise<(Player & { age: number })[]> =>
    ipcRenderer.invoke("players:get-youth", clubId),
  sellPlayer: (payload: { playerId: string; sellPrice: number; clubId: string }): Promise<void> =>
    ipcRenderer.invoke("players:sell", payload),
  deletePlayer: (playerId: string): Promise<void> =>
    ipcRenderer.invoke("players:delete", playerId),
  getPlayerById: (playerId: string): Promise<(Player & { age: number }) | null> =>
    ipcRenderer.invoke("players:get-by-id", playerId),

  // Seasons
  getOrCreateSeason: (clubId: string): Promise<Season> =>
    ipcRenderer.invoke("seasons:get-or-create", clubId),
  getSeasonsByClub: (clubId: string): Promise<Season[]> =>
    ipcRenderer.invoke("seasons:get-by-club", clubId),
  getNextSeasons: (clubId: string, count: number): Promise<Season[]> =>
    ipcRenderer.invoke("seasons:get-next", clubId, count),

  // Games
  createGame: (payload: {
    clubId: string;
    seasonId: string;
    gameDate: string;
    gameType: string;
  }): Promise<Game> =>
    ipcRenderer.invoke("games:create", payload),
  getGamesBySeason: (seasonId: string): Promise<Game[]> =>
    ipcRenderer.invoke("games:get-by-season", seasonId),

  // Game Stats
  addGameStat: (payload: {
    playerId: string;
    gameId: string;
    rating: number | null;
    goals: number;
    assists: number;
    substitutionIn: number | null;
    substitutionOut: number | null;
  }): Promise<GameStat> =>
    ipcRenderer.invoke("game-stats:add", payload),
  getGameStatsByGame: (gameId: string): Promise<GameStat[]> =>
    ipcRenderer.invoke("game-stats:get-by-game", gameId),
  getGameStatsByPlayer: (playerId: string): Promise<GameStat[]> =>
    ipcRenderer.invoke("game-stats:get-by-player", playerId),

  // Analytics
  getPromotionEligible: (clubId: string): Promise<PromotionCandidate[]> =>
    ipcRenderer.invoke("analytics:promotion-eligible", clubId),
  getPromotionProjection: (clubId: string): Promise<ProjectionData[]> =>
    ipcRenderer.invoke("analytics:promotion-projection", clubId),
  getFinancialSummary: (clubId: string): Promise<FinancialRecord[]> =>
    ipcRenderer.invoke("analytics:financial-summary", clubId),
  getAccountProjection: (payload: {
    clubId: string;
    currentBalance: number;
    homeGameRevenue: number;
    awayGameRevenue: number;
    targetBalance: number;
  }): Promise<{ daysUntilTarget: number; weeksUntilTarget: number; message: string }> =>
    ipcRenderer.invoke("analytics:account-projection", payload),
  getPlayerStats: (playerId: string): Promise<any> =>
    ipcRenderer.invoke("analytics:player-stats", playerId)
});

declare global {
  interface Window {
    wsch: typeof window.wsch;
  }
}
