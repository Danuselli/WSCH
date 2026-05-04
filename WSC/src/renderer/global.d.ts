export {};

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

declare global {
  interface Window {
    wsch?: {
      getInfo: () => Promise<AppInfo>;
      getData: () => Promise<AppData>;
      createTeam: (payload: { name: string; coach: string }) => Promise<Team>;
      deleteTeam: (teamId: string) => Promise<AppData>;
      createPlayer: (payload: {
        firstName: string;
        lastName: string;
        position: string;
        teamId: string | null;
        rating: number;
      }) => Promise<Player>;
      updatePlayerTeam: (payload: { playerId: string; teamId: string | null }) => Promise<AppData>;
      deletePlayer: (playerId: string) => Promise<AppData>;
      updateSettings: (payload: Partial<Settings>) => Promise<Settings>;
    };
  }
}
