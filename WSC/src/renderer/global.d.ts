export {};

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
  mainPosition1: string;
  mainPosition2: string | null;
  sidePosition1: string | null;
  sidePosition2: string | null;
  wscPlayerId: number | null;
  createdAt: string;
  deletedAt: string | null;
  age?: number;
  positions?: string[];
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

declare global {
  interface Window {
    wsch?: {
      // App
      getInfo: () => Promise<{ name: string; version: string; platform: string }>;

      // Clubs
      getAllClubs: () => Promise<Club[]>;
      createClub: (payload: { name: string }) => Promise<Club>;
      getClubById: (clubId: string) => Promise<Club | null>;
      updateClubBalance: (payload: { clubId: string; amount: number }) => Promise<{ accountBalance: number }>;
      updateClubName: (payload: { name: string; clubId: string }) => Promise<Club | null>;
      deleteClub: (clubId: string) => Promise<{ ok: boolean }>;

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
        mainPosition1: string;
        mainPosition2?: string;
        sidePosition1?: string;
        sidePosition2?: string;
        wscPlayerId?: number | null;
      }) => Promise<Player & { age: number; positions: string[] }>;
      getPlayersByClub: (clubId: string) => Promise<(Player & { age: number; positions: string[] })[]>;
      getFirstTeam: (clubId: string) => Promise<(Player & { age: number; positions: string[] })[]>;
      getYouthTeam: (clubId: string) => Promise<(Player & { age: number; positions: string[] })[]>;
      sellPlayer: (payload: { playerId: string; sellPrice: number; clubId: string }) => Promise<void>;
      deletePlayer: (playerId: string) => Promise<void>;
      getPlayerById: (playerId: string) => Promise<(Player & { age: number; positions: string[] }) | null>;
      updatePlayerPositions: (payload: {
        playerId: string;
        mainPosition1: string;
        mainPosition2?: string | null;
        sidePosition1?: string | null;
        sidePosition2?: string | null;
      }) => Promise<Player & { age: number; positions: string[] }>;
      updatePlayerMarketValue: (payload: {
        playerId: string;
        newMarketValue: number;
      }) => Promise<Player & { age: number; positions: string[] }>;
      updateFullPlayer: (payload: {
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
      }) => Promise<Player & { age: number; positions: string[] }>;
      updateExistingPlayer: (payload: any) => Promise<Player & { age: number; positions: string[] }>;
      findDuplicatePlayer: (payload: any) => Promise<Player | null>;

      // Seasons
      getOrCreateSeason: (clubId: string) => Promise<Season>;
      getSeasonsByClub: (clubId: string) => Promise<Season[]>;
      getNextSeasons: (clubId: string, count: number) => Promise<Season[]>;

      // Games
      createGame: (payload: {
        clubId: string;
        seasonId: string;
        gameDate: string;
        gameType: string;
      }) => Promise<Game>;
      getGamesBySeason: (seasonId: string) => Promise<Game[]>;

      // Game Stats
      addGameStat: (payload: {
        playerId: string;
        gameId: string;
        rating: number | null;
        goals: number;
        assists: number;
        substitutionIn: number | null;
        substitutionOut: number | null;
      }) => Promise<GameStat>;
      getGameStatsByGame: (gameId: string) => Promise<GameStat[]>;
      getGameStatsByPlayer: (playerId: string) => Promise<GameStat[]>;

      // Analytics
      getPromotionEligible: (clubId: string) => Promise<PromotionCandidate[]>;
      getPromotionProjection: (clubId: string) => Promise<ProjectionData[]>;
      getFinancialSummary: (clubId: string) => Promise<FinancialRecord[]>;
      getAccountProjection: (payload: {
        clubId: string;
        currentBalance: number;
        homeGameRevenue: number;
        awayGameRevenue: number;
        targetBalance: number;
      }) => Promise<{ daysUntilTarget: number; weeksUntilTarget: number; message: string }>;
      getPlayerStats: (playerId: string) => Promise<{
        games: number;
        gamesWithGoals: number;
        totalGoals: number;
        totalAssists: number;
        avgRating: number;
      }>;

      // Teams
      getAllTeams: () => Promise<{ id: string; name: string; country: string; createdAt: string }[]>;
      getTeamsByCountry: (country: string) => Promise<{ id: string; name: string; country: string }[]>;

      // Settings / Formations
      saveFormations: (payload: { clubId: string; formations: string }) => Promise<{ ok: boolean }>;
      getFormations: (clubId: string) => Promise<string | null>;
    };
  }
}
