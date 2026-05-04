import { BrowserWindow, app, ipcMain } from "electron";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { platform } from "node:os";

type Team = {
  id: string;
  name: string;
  coach: string;
  createdAt: string;
};

type Player = {
  id: string;
  firstName: string;
  lastName: string;
  position: string;
  teamId: string | null;
  rating: number;
  createdAt: string;
};

type Settings = {
  clubName: string;
  season: string;
  note: string;
};

type AppData = {
  teams: Team[];
  players: Player[];
  settings: Settings;
};

const defaultData: AppData = {
  teams: [],
  players: [],
  settings: {
    clubName: "WSCH",
    season: "2026",
    note: ""
  }
};

let appData: AppData = structuredClone(defaultData);

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

function getDataPath(): string {
  const userDataPath = app.getPath("userData");
  mkdirSync(userDataPath, { recursive: true });
  return join(userDataPath, "wsch-data.json");
}

function loadData(): void {
  const path = getDataPath();

  if (!existsSync(path)) {
    appData = structuredClone(defaultData);
    saveData();
    return;
  }

  try {
    const raw = readFileSync(path, "utf8");
    const parsed = JSON.parse(raw) as Partial<AppData>;

    appData = {
      teams: Array.isArray(parsed.teams) ? parsed.teams : [],
      players: Array.isArray(parsed.players) ? parsed.players : [],
      settings: {
        clubName: parsed.settings?.clubName ?? defaultData.settings.clubName,
        season: parsed.settings?.season ?? defaultData.settings.season,
        note: parsed.settings?.note ?? defaultData.settings.note
      }
    };
  } catch {
    appData = structuredClone(defaultData);
    saveData();
  }
}

function saveData(): void {
  const path = getDataPath();
  writeFileSync(path, JSON.stringify(appData, null, 2), "utf8");
}

function createMainWindow(): void {
  const win = new BrowserWindow({
    width: 1100,
    height: 740,
    minWidth: 900,
    minHeight: 600,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.loadFile(join(__dirname, "renderer", "index.html"));
}

ipcMain.handle("app:get-info", () => {
  return {
    name: app.getName(),
    version: app.getVersion(),
    platform: platform()
  };
});

ipcMain.handle("data:get", () => {
  return appData;
});

ipcMain.handle("teams:create", (_event, payload: { name: string; coach: string }) => {
  const name = payload.name.trim();
  const coach = payload.coach.trim();

  if (!name) {
    throw new Error("Team name is required.");
  }

  const team: Team = {
    id: createId("team"),
    name,
    coach,
    createdAt: new Date().toISOString()
  };

  appData.teams.push(team);
  saveData();
  return team;
});

ipcMain.handle("teams:delete", (_event, teamId: string) => {
  appData.teams = appData.teams.filter((team) => team.id !== teamId);
  appData.players = appData.players.map((player) => {
    if (player.teamId === teamId) {
      return { ...player, teamId: null };
    }

    return player;
  });

  saveData();
  return appData;
});

ipcMain.handle(
  "players:create",
  (_event, payload: { firstName: string; lastName: string; position: string; teamId: string | null; rating: number }) => {
    const firstName = payload.firstName.trim();
    const lastName = payload.lastName.trim();
    const position = payload.position.trim();
    const rating = Number(payload.rating);

    if (!firstName || !lastName || !position) {
      throw new Error("Player first name, last name and position are required.");
    }

    if (Number.isNaN(rating) || rating < 1 || rating > 100) {
      throw new Error("Rating must be between 1 and 100.");
    }

    const player: Player = {
      id: createId("player"),
      firstName,
      lastName,
      position,
      teamId: payload.teamId,
      rating,
      createdAt: new Date().toISOString()
    };

    appData.players.push(player);
    saveData();
    return player;
  }
);

ipcMain.handle(
  "players:update-team",
  (_event, payload: { playerId: string; teamId: string | null }) => {
    appData.players = appData.players.map((player) => {
      if (player.id !== payload.playerId) {
        return player;
      }

      return {
        ...player,
        teamId: payload.teamId
      };
    });

    saveData();
    return appData;
  }
);

ipcMain.handle("players:delete", (_event, playerId: string) => {
  appData.players = appData.players.filter((player) => player.id !== playerId);
  saveData();
  return appData;
});

ipcMain.handle("settings:update", (_event, payload: Partial<Settings>) => {
  appData.settings = {
    clubName: (payload.clubName ?? appData.settings.clubName).trim(),
    season: (payload.season ?? appData.settings.season).trim(),
    note: (payload.note ?? appData.settings.note).trim()
  };

  saveData();
  return appData.settings;
});

app.whenReady().then(() => {
  loadData();
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
