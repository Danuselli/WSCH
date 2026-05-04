import { contextBridge, ipcRenderer } from "electron";

type AppInfo = {
  name: string;
  version: string;
  platform: string;
};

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

contextBridge.exposeInMainWorld("wsch", {
  getInfo: (): Promise<AppInfo> => ipcRenderer.invoke("app:get-info"),
  getData: (): Promise<AppData> => ipcRenderer.invoke("data:get"),
  createTeam: (payload: { name: string; coach: string }): Promise<Team> => ipcRenderer.invoke("teams:create", payload),
  deleteTeam: (teamId: string): Promise<AppData> => ipcRenderer.invoke("teams:delete", teamId),
  createPlayer: (payload: { firstName: string; lastName: string; position: string; teamId: string | null; rating: number }): Promise<Player> =>
    ipcRenderer.invoke("players:create", payload),
  updatePlayerTeam: (payload: { playerId: string; teamId: string | null }): Promise<AppData> =>
    ipcRenderer.invoke("players:update-team", payload),
  deletePlayer: (playerId: string): Promise<AppData> => ipcRenderer.invoke("players:delete", playerId),
  updateSettings: (payload: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke("settings:update", payload)
});
