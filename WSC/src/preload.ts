import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("wsch", {
  // App
  getInfo: () => ipcRenderer.invoke("app:get-info"),
  openExternal: (url: string) => ipcRenderer.invoke("app:open-external", url),

  // Clubs
  getAllClubs: () => ipcRenderer.invoke("clubs:get-all"),
  createClub: (payload: { name: string }) => ipcRenderer.invoke("clubs:create", payload),
  getClubById: (clubId: string) => ipcRenderer.invoke("clubs:get-by-id", clubId),
  updateClubBalance: (payload: { amount: number; clubId: string }) => ipcRenderer.invoke("clubs:update-balance", payload),
  updateClubName: (payload: { name: string; clubId: string }) => ipcRenderer.invoke("clubs:update-name", payload),
  updateTakeoverDate: (payload: { clubId: string; takeoverDate: string }) => ipcRenderer.invoke("clubs:update-takeover-date", payload),
  deleteClub: (clubId: string) => ipcRenderer.invoke("clubs:delete", clubId),

  // Players
  createPlayer: (payload: any) => ipcRenderer.invoke("players:create", payload),
  getPlayersByClub: (clubId: string) => ipcRenderer.invoke("players:get-by-club", clubId),
  getAllPlayers: () => ipcRenderer.invoke("players:get-all"),
  getFirstTeam: (clubId: string) => ipcRenderer.invoke("players:get-first-team", clubId),
  getYouthTeam: (clubId: string) => ipcRenderer.invoke("players:get-youth", clubId),
  sellPlayer: (payload: { playerId: string; sellPrice: number; clubId: string }) => ipcRenderer.invoke("players:sell", payload),
  deletePlayer: (playerId: string) => ipcRenderer.invoke("players:delete", playerId),
  getPlayerById: (playerId: string) => ipcRenderer.invoke("players:get-by-id", playerId),
  updatePlayerPositions: (payload: any) => ipcRenderer.invoke("players:update-positions", payload),
  updatePlayerMarketValue: (payload: { playerId: string; newMarketValue: number }) => ipcRenderer.invoke("players:update-market-value", payload),
  promotePlayerToFirstTeam: (payload: { playerId: string }) => ipcRenderer.invoke("players:promote-to-first-team", payload),
  demotePlayerToYouth: (payload: { playerId: string }) => ipcRenderer.invoke("players:demote-to-youth", payload),
  findDuplicatePlayer: (payload: any) => ipcRenderer.invoke("players:find-duplicate", payload),
  updateExistingPlayer: (payload: any) => ipcRenderer.invoke("players:update-existing", payload),
  updateFullPlayer: (payload: any) => ipcRenderer.invoke("players:update-full", payload),

  // Seasons
  getOrCreateSeason: (clubId: string) => ipcRenderer.invoke("seasons:get-or-create", clubId),
  getSeasonsByClub: (clubId: string) => ipcRenderer.invoke("seasons:get-by-club", clubId),
  getNextSeasons: (clubId: string, count: number) => ipcRenderer.invoke("seasons:get-next", clubId, count),

  // Games
  createGame: (payload: any) => ipcRenderer.invoke("games:create", payload),
  getGamesBySeason: (seasonId: string) => ipcRenderer.invoke("games:get-by-season", seasonId),
  getGamesByClub: (clubId: string) => ipcRenderer.invoke("games:get-by-club", clubId),
  deleteGame: (gameId: string) => ipcRenderer.invoke("games:delete", gameId),

  // Game Stats
  addGameStat: (payload: any) => ipcRenderer.invoke("game-stats:add", payload),
  getGameStatsByGame: (gameId: string) => ipcRenderer.invoke("game-stats:get-by-game", gameId),
  getGameStatsByPlayer: (playerId: string) => ipcRenderer.invoke("game-stats:get-by-player", playerId),
  getGameStatsWithNames: (gameId: string) => ipcRenderer.invoke("game-stats:get-with-names", gameId),
  getScoutingStats: (clubId: string) => ipcRenderer.invoke("game-stats:scouting", clubId),

  // Analytics
  getPromotionEligible: (clubId: string) => ipcRenderer.invoke("analytics:promotion-eligible", clubId),
  getPromotionProjection: (clubId: string) => ipcRenderer.invoke("analytics:promotion-projection", clubId),
  getFinancialSummary: (clubId: string) => ipcRenderer.invoke("analytics:financial-summary", clubId),
  addRetroTransfer: (payload: any) => ipcRenderer.invoke("transfers:add-retro", payload),
  getAccountProjection: (payload: any) => ipcRenderer.invoke("analytics:account-projection", payload),
  getPlayerStats: (playerId: string) => ipcRenderer.invoke("analytics:player-stats", playerId),

  // Teams
  getAllTeams: () => ipcRenderer.invoke("teams:get-all"),
  getTeamsByCountry: (country: string) => ipcRenderer.invoke("teams:get-by-country", country),
  createTeam: (payload: { name: string; country: string }) => ipcRenderer.invoke("teams:create", payload),
  bulkImportTeams: (payload: { teams: { name: string; country: string }[] }) => ipcRenderer.invoke("teams:bulk-import", payload),
  deleteTeam: (teamId: string) => ipcRenderer.invoke("teams:delete", teamId),
  getTeamCountries: () => ipcRenderer.invoke("teams:get-countries"),

  // Loans
  getLoansByClub: (clubId: string) => ipcRenderer.invoke("loans:get-by-club", clubId),
  loanPlayerIn: (payload: any) => ipcRenderer.invoke("loans:create-in", payload),
  loanPlayerOut: (payload: { playerId: string; clubId: string; endDate: string }) => ipcRenderer.invoke("loans:create-out", payload),
  endLoan: (loanId: string) => ipcRenderer.invoke("loans:end", loanId),
  recallLoan: (loanId: string) => ipcRenderer.invoke("loans:recall", loanId),

  // Settings / Formations
  saveFormations: (payload: { clubId: string; formations: string }) => ipcRenderer.invoke("settings:save-formations", payload),
  getFormations: (clubId: string) => ipcRenderer.invoke("settings:get-formations", clubId),
});
