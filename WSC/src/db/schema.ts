export const SQL_SCHEMA = `
-- Clubs (user's own clubs, max 2)
CREATE TABLE IF NOT EXISTS clubs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country TEXT DEFAULT '',
  createdAt TEXT NOT NULL,
  accountBalance REAL DEFAULT 0
);

-- Players (all player attributes)
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  clubId TEXT NOT NULL DEFAULT '',
  firstName TEXT NOT NULL,
  lastName TEXT NOT NULL,
  birthDate TEXT NOT NULL,
  marketValue REAL NOT NULL,
  purchaseDate TEXT NOT NULL,
  wasUnemployed INTEGER NOT NULL,
  purchasePrice REAL NOT NULL,
  sellPrice REAL,
  mainPosition1 TEXT NOT NULL,
  mainPosition2 TEXT,
  sidePosition1 TEXT,
  sidePosition2 TEXT,
  wscPlayerId INTEGER,
  createdAt TEXT NOT NULL,
  deletedAt TEXT,
  assignedTeam TEXT DEFAULT NULL,
  FOREIGN KEY (clubId) REFERENCES clubs(id)
);

-- Seasons (with 6-month cycles: 1.1 and 1.7)
CREATE TABLE IF NOT EXISTS seasons (
  id TEXT PRIMARY KEY,
  clubId TEXT NOT NULL,
  name TEXT NOT NULL,
  startDate TEXT NOT NULL,
  endDate TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  FOREIGN KEY (clubId) REFERENCES clubs(id)
);

-- Teams (all football clubs worldwide as opponents)
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  createdAt TEXT NOT NULL
);

-- Games (match records)
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  clubId TEXT NOT NULL,
  seasonId TEXT NOT NULL,
  gameDate TEXT NOT NULL,
  gameType TEXT NOT NULL,
  competition TEXT DEFAULT NULL,
  opponentTeamId TEXT,
  opponentName TEXT,
  resultHome INTEGER,
  resultAway INTEGER,
  tactic TEXT,
  formation TEXT,
  attendance INTEGER,
  matchday TEXT,
  teamType TEXT DEFAULT 'first',
  sourceFile TEXT,
  createdAt TEXT NOT NULL,
  FOREIGN KEY (clubId) REFERENCES clubs(id),
  FOREIGN KEY (seasonId) REFERENCES seasons(id),
  FOREIGN KEY (opponentTeamId) REFERENCES teams(id)
);

-- GameStats (per-player game performance)
CREATE TABLE IF NOT EXISTS gameStats (
  id TEXT PRIMARY KEY,
  playerId TEXT NOT NULL,
  gameId TEXT NOT NULL,
  rating REAL,
  goals INTEGER,
  assists INTEGER,
  shots INTEGER DEFAULT 0,
  substitutionIn INTEGER,
  substitutionOut INTEGER,
  duelsWon INTEGER DEFAULT 0,
  duelsTotal INTEGER DEFAULT 0,
  successfulPasses INTEGER DEFAULT 0,
  passesTotal INTEGER DEFAULT 0,
  isOpponent INTEGER DEFAULT 0,
  opponentPlayerName TEXT,
  cards INTEGER DEFAULT 0,
  yellowCards INTEGER DEFAULT 0,
  yellowRedCards INTEGER DEFAULT 0,
  redCards INTEGER DEFAULT 0,
  minutesPlayed INTEGER DEFAULT 0,
  createdAt TEXT NOT NULL,
  FOREIGN KEY (playerId) REFERENCES players(id),
  FOREIGN KEY (gameId) REFERENCES games(id)
);

-- Transfers (buy/sell history)
CREATE TABLE IF NOT EXISTS transfers (
  id TEXT PRIMARY KEY,
  playerId TEXT,
  clubId TEXT NOT NULL,
  transferType TEXT NOT NULL,
  price REAL NOT NULL,
  playerName TEXT,
  transferDate TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  FOREIGN KEY (playerId) REFERENCES players(id),
  FOREIGN KEY (clubId) REFERENCES clubs(id)
);

-- Settings (app-level config per club)
CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY,
  clubId TEXT NOT NULL UNIQUE,
  currentSeasonId TEXT,
  note TEXT,
  formations TEXT DEFAULT NULL,
  createdAt TEXT NOT NULL,
  FOREIGN KEY (clubId) REFERENCES clubs(id),
  FOREIGN KEY (currentSeasonId) REFERENCES seasons(id)
);

-- Loans (players loaned in/out, max 5 in / 8 out per club)
CREATE TABLE IF NOT EXISTS loans (
  id TEXT PRIMARY KEY,
  playerId TEXT NOT NULL,
  clubId TEXT NOT NULL,
  loanType TEXT NOT NULL CHECK(loanType IN ('in', 'out')),
  startDate TEXT NOT NULL,
  endDate TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  FOREIGN KEY (playerId) REFERENCES players(id),
  FOREIGN KEY (clubId) REFERENCES clubs(id)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_players_clubId ON players(clubId);
CREATE INDEX IF NOT EXISTS idx_players_deletedAt ON players(deletedAt);
CREATE INDEX IF NOT EXISTS idx_gameStats_playerId ON gameStats(playerId);
CREATE INDEX IF NOT EXISTS idx_gameStats_gameId ON gameStats(gameId);
CREATE INDEX IF NOT EXISTS idx_teams_country ON teams(country);
CREATE INDEX IF NOT EXISTS idx_teams_name ON teams(name);
CREATE INDEX IF NOT EXISTS idx_loans_playerId ON loans(playerId);
CREATE INDEX IF NOT EXISTS idx_loans_clubId ON loans(clubId);

-- Countries (for player nationalities)
CREATE TABLE IF NOT EXISTS countries (
  id TEXT PRIMARY KEY,
  iso2 TEXT NOT NULL,
  iso3 TEXT NOT NULL,
  iocCode TEXT,
  fifaCode TEXT,
  unCode INTEGER,
  nameDe TEXT NOT NULL,
  nameEn TEXT NOT NULL,
  continentId INTEGER,
  euCountry INTEGER DEFAULT 0,
  adjectiveDe TEXT,
  createdAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_countries_iso3 ON countries(iso3);
CREATE INDEX IF NOT EXISTS idx_countries_nameDe ON countries(nameDe);

-- Player nationalities (many-to-many, max 2 per player)
CREATE TABLE IF NOT EXISTS playerNationalities (
  id TEXT PRIMARY KEY,
  playerId TEXT NOT NULL,
  countryId TEXT NOT NULL,
  sortOrder INTEGER DEFAULT 0,
  createdAt TEXT NOT NULL,
  FOREIGN KEY (playerId) REFERENCES players(id),
  FOREIGN KEY (countryId) REFERENCES countries(id)
);
CREATE INDEX IF NOT EXISTS idx_playernat_playerId ON playerNationalities(playerId);
CREATE INDEX IF NOT EXISTS idx_playernat_countryId ON playerNationalities(countryId);
`;
