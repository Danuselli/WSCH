// Browser-compatible API client – only loads when NOT in Electron
(function () {
  if (typeof window.wsch !== "undefined") {
    console.log("✓ WSCH API already provided by Electron preload");
    return;
  }

  const wsch = {};

  // Helper to make HTTP API calls
  async function apiCall(channel, ...args) {
  try {
    const response = await fetch(`/api/ipc/${channel}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args)
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    if (data.error) throw new Error(data.error);
    return data.result;
  } catch (error) {
    console.error(`[${channel}] Error:`, error.message);
    throw error;
  }
}

// App
wsch.getInfo = () => apiCall("app:get-info");
wsch.openExternal = (url) => apiCall("app:open-external", url);

// Clubs
wsch.getAllClubs = () => apiCall("clubs:get-all");
wsch.createClub = (payload) => apiCall("clubs:create", payload);
wsch.getClubById = (clubId) => apiCall("clubs:get-by-id", clubId);
wsch.updateClubBalance = (payload) => apiCall("clubs:update-balance", payload);
wsch.updateClubName = (payload) => apiCall("clubs:update-name", payload);
wsch.updateTakeoverDate = (payload) => apiCall("clubs:update-takeover-date", payload);
wsch.deleteClub = (clubId) => apiCall("clubs:delete", clubId);

// Players
wsch.createPlayer = (payload) => apiCall("players:create", payload);
wsch.getPlayersByClub = (clubId) => apiCall("players:get-by-club", clubId);
wsch.getAllPlayers = () => apiCall("players:get-all");
wsch.getFirstTeam = (clubId) => apiCall("players:get-first-team", clubId);
wsch.getYouthTeam = (clubId) => apiCall("players:get-youth", clubId);
wsch.sellPlayer = (payload) => apiCall("players:sell", payload);
wsch.deletePlayer = (playerId) => apiCall("players:delete", playerId);
wsch.getPlayerById = (playerId) => apiCall("players:get-by-id", playerId);
wsch.updatePlayerPositions = (payload) => apiCall("players:update-positions", payload);
wsch.updatePlayerMarketValue = (payload) => apiCall("players:update-market-value", payload);
wsch.promotePlayerToFirstTeam = (payload) => apiCall("players:promote-to-first-team", payload);
wsch.demotePlayerToYouth = (payload) => apiCall("players:demote-to-youth", payload);
wsch.findDuplicatePlayer = (payload) => apiCall("players:find-duplicate", payload);
wsch.updateExistingPlayer = (payload) => apiCall("players:update-existing", payload);
wsch.updateFullPlayer = (payload) => apiCall("players:update-full", payload);

// Seasons
wsch.getOrCreateSeason = (clubId) => apiCall("seasons:get-or-create", clubId);
wsch.getSeasonsByClub = (clubId) => apiCall("seasons:get-by-club", clubId);
wsch.getNextSeasons = (clubId, count) => apiCall("seasons:get-next", clubId, count);

// Games
wsch.createGame = (payload) => apiCall("games:create", payload);
wsch.getGamesBySeason = (seasonId) => apiCall("games:get-by-season", seasonId);
wsch.getGamesByClub = (clubId) => apiCall("games:get-by-club", clubId);
wsch.deleteGame = (gameId) => apiCall("games:delete", gameId);

// Game Stats
wsch.addGameStat = (payload) => apiCall("game-stats:add", payload);
wsch.getGameStatsByGame = (gameId) => apiCall("game-stats:get-by-game", gameId);
wsch.getGameStatsByPlayer = (playerId) => apiCall("game-stats:get-by-player", playerId);
wsch.getGameStatsWithNames = (gameId) => apiCall("game-stats:get-with-names", gameId);
wsch.getScoutingStats = (clubId) => apiCall("game-stats:scouting", clubId);

// Analytics
wsch.getPromotionEligible = (clubId) => apiCall("analytics:promotion-eligible", clubId);
wsch.getPromotionProjection = (clubId) => apiCall("analytics:promotion-projection", clubId);
wsch.getFinancialSummary = (clubId) => apiCall("analytics:financial-summary", clubId);
wsch.addRetroTransfer = (payload) => apiCall("transfers:add-retro", payload);
wsch.getAccountProjection = (payload) => apiCall("analytics:account-projection", payload);
wsch.getPlayerStats = (playerId) => apiCall("analytics:player-stats", playerId);

// Teams
wsch.getAllTeams = () => apiCall("teams:get-all");
wsch.getTeamsByCountry = (country) => apiCall("teams:get-by-country", country);
wsch.createTeam = (payload) => apiCall("teams:create", payload);
wsch.bulkImportTeams = (payload) => apiCall("teams:bulk-import", payload);
wsch.deleteTeam = (teamId) => apiCall("teams:delete", teamId);
wsch.getTeamCountries = () => apiCall("teams:get-countries");

// Loans
wsch.getLoansByClub = (clubId) => apiCall("loans:get-by-club", clubId);
wsch.loanPlayerIn = (payload) => apiCall("loans:create-in", payload);
wsch.loanPlayerOut = (payload) => apiCall("loans:create-out", payload);
wsch.endLoan = (loanId) => apiCall("loans:end", loanId);
wsch.recallLoan = (loanId) => apiCall("loans:recall", loanId);

// Settings / Formations
wsch.saveFormations = (payload) => apiCall("settings:save-formations", payload);
wsch.getFormations = (clubId) => apiCall("settings:get-formations", clubId);

// Match Import & Stats
wsch.parseSchedule = (payload) => apiCall("match-import:parse", payload);
wsch.parseYouthSchedule = (payload) => apiCall("match-import:parse-youth", payload);
wsch.importMatches = (payload) => apiCall("match-import:import", payload);
wsch.getGamesWithResults = (clubId) => apiCall("games:get-with-results", clubId);
wsch.updateGameResult = (payload) => apiCall("games:update-result", payload);
wsch.updateGameCompetition = (payload) => apiCall("games:update-competition", payload);
wsch.getMatchStats = (gameId) => apiCall("game-stats:get-match-stats", gameId);
wsch.upsertGameStat = (payload) => apiCall("game-stats:upsert", payload);
wsch.deleteGameStat = (statId) => apiCall("game-stats:delete", statId);

// Expose globally for browser usage
window.wsch = wsch;
console.log("✓ WSCH API (browser fallback) loaded");
})();

