const state = {
  teams: [],
  players: [],
  settings: {
    clubName: "WSCH",
    season: "2026",
    note: ""
  },
  appInfo: null
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function setStatus(message, type = "ok") {
  const bar = document.getElementById("statusBar");
  if (!bar) return;
  bar.textContent = message;
  bar.dataset.type = type;
}

function teamNameById(teamId) {
  if (!teamId) return "-";
  const team = state.teams.find((entry) => entry.id === teamId);
  return team ? team.name : "-";
}

function wireTabs() {
  const tabButtons = Array.from(document.querySelectorAll(".tab"));
  const panels = Array.from(document.querySelectorAll(".tab-panel"));

  tabButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const target = button.dataset.tab;
      tabButtons.forEach((item) => item.classList.toggle("is-active", item === button));
      panels.forEach((panel) => panel.classList.toggle("is-active", panel.id === `tab-${target}`));
    });
  });
}

function renderDashboard() {
  const teamsCount = state.teams.length;
  const playersCount = state.players.length;
  const averageRating =
    playersCount === 0
      ? 0
      : Math.round(state.players.reduce((sum, player) => sum + Number(player.rating || 0), 0) / playersCount);

  const metricTeams = document.getElementById("metricTeams");
  const metricPlayers = document.getElementById("metricPlayers");
  const metricRating = document.getElementById("metricRating");
  const recentPlayers = document.getElementById("recentPlayers");

  if (metricTeams) metricTeams.textContent = String(teamsCount);
  if (metricPlayers) metricPlayers.textContent = String(playersCount);
  if (metricRating) metricRating.textContent = String(averageRating);

  if (recentPlayers) {
    const latest = [...state.players].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);

    recentPlayers.innerHTML = latest.length
      ? latest
          .map(
            (player) =>
              `<li>${escapeHtml(player.firstName)} ${escapeHtml(player.lastName)} (${escapeHtml(player.position)})</li>`
          )
          .join("")
      : "<li>Noch keine Spieler vorhanden.</li>";
  }
}

function renderTeamSelect() {
  const select = document.getElementById("playerTeam");
  if (!select) return;

  const options = [
    '<option value="">Kein Team</option>',
    ...state.teams.map((team) => `<option value="${escapeHtml(team.id)}">${escapeHtml(team.name)}</option>`)
  ];

  select.innerHTML = options.join("");
}

function renderTeams() {
  const list = document.getElementById("teamList");
  if (!list) return;

  if (state.teams.length === 0) {
    list.innerHTML = "<li>Noch keine Teams vorhanden.</li>";
    return;
  }

  list.innerHTML = state.teams
    .map(
      (team) =>
        `<li><div><strong>${escapeHtml(team.name)}</strong><span class="muted">${escapeHtml(team.coach || "Kein Trainer")}</span></div><button class="btn btn-danger" data-team-delete="${escapeHtml(team.id)}">Loeschen</button></li>`
    )
    .join("");
}

function renderPlayers() {
  const body = document.getElementById("playersTableBody");
  if (!body) return;

  if (state.players.length === 0) {
    body.innerHTML = '<tr><td colspan="5">Noch keine Spieler vorhanden.</td></tr>';
    return;
  }

  body.innerHTML = state.players
    .map((player) => {
      const teamOptions = [
        '<option value="">-</option>',
        ...state.teams.map(
          (team) => `<option value="${escapeHtml(team.id)}" ${player.teamId === team.id ? "selected" : ""}>${escapeHtml(team.name)}</option>`
        )
      ].join("");

      return `<tr>
        <td>${escapeHtml(player.firstName)} ${escapeHtml(player.lastName)}</td>
        <td>${escapeHtml(player.position)}</td>
        <td><select data-player-team="${escapeHtml(player.id)}">${teamOptions}</select></td>
        <td>${escapeHtml(String(player.rating))}</td>
        <td><button class="btn btn-danger" data-player-delete="${escapeHtml(player.id)}">Loeschen</button></td>
      </tr>`;
    })
    .join("");
}

function renderSettings() {
  const clubName = document.getElementById("clubName");
  const season = document.getElementById("season");
  const note = document.getElementById("note");

  if (clubName) clubName.value = state.settings.clubName || "";
  if (season) season.value = state.settings.season || "";
  if (note) note.value = state.settings.note || "";
}

function renderMeta() {
  const chip = document.getElementById("appMeta");
  if (!chip || !state.appInfo) return;
  chip.textContent = `${state.appInfo.name} v${state.appInfo.version} - ${state.appInfo.platform}`;
}

function renderAll() {
  renderMeta();
  renderDashboard();
  renderTeamSelect();
  renderTeams();
  renderPlayers();
  renderSettings();
}

async function loadInitialData() {
  if (!window.wsch) {
    setStatus("Preload API nicht verfuegbar.", "error");
    return;
  }

  state.appInfo = await window.wsch.getInfo();
  const data = await window.wsch.getData();
  state.teams = data.teams;
  state.players = data.players;
  state.settings = data.settings;
  renderAll();
  setStatus("Daten geladen.");
}

function wireForms() {
  const teamForm = document.getElementById("teamForm");
  const playerForm = document.getElementById("playerForm");
  const settingsForm = document.getElementById("settingsForm");

  teamForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(teamForm);

    try {
      await window.wsch.createTeam({
        name: String(form.get("name") || ""),
        coach: String(form.get("coach") || "")
      });

      const data = await window.wsch.getData();
      state.teams = data.teams;
      state.players = data.players;
      renderAll();
      teamForm.reset();
      setStatus("Team gespeichert.");
    } catch (error) {
      setStatus(error.message || "Team konnte nicht gespeichert werden.", "error");
    }
  });

  playerForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(playerForm);

    try {
      await window.wsch.createPlayer({
        firstName: String(form.get("firstName") || ""),
        lastName: String(form.get("lastName") || ""),
        position: String(form.get("position") || ""),
        teamId: String(form.get("teamId") || "") || null,
        rating: Number(form.get("rating") || 0)
      });

      const data = await window.wsch.getData();
      state.players = data.players;
      renderAll();
      playerForm.reset();
      setStatus("Spieler gespeichert.");
    } catch (error) {
      setStatus(error.message || "Spieler konnte nicht gespeichert werden.", "error");
    }
  });

  settingsForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(settingsForm);

    try {
      state.settings = await window.wsch.updateSettings({
        clubName: String(form.get("clubName") || ""),
        season: String(form.get("season") || ""),
        note: String(form.get("note") || "")
      });

      renderAll();
      setStatus("Settings gespeichert.");
    } catch (error) {
      setStatus(error.message || "Settings konnten nicht gespeichert werden.", "error");
    }
  });
}

function wireListActions() {
  document.addEventListener("click", async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    const teamId = target.dataset.teamDelete;
    if (teamId) {
      try {
        const data = await window.wsch.deleteTeam(teamId);
        state.teams = data.teams;
        state.players = data.players;
        renderAll();
        setStatus("Team geloescht.");
      } catch (error) {
        setStatus(error.message || "Team konnte nicht geloescht werden.", "error");
      }
      return;
    }

    const playerId = target.dataset.playerDelete;
    if (playerId) {
      try {
        const data = await window.wsch.deletePlayer(playerId);
        state.players = data.players;
        renderAll();
        setStatus("Spieler geloescht.");
      } catch (error) {
        setStatus(error.message || "Spieler konnte nicht geloescht werden.", "error");
      }
    }
  });

  document.addEventListener("change", async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) return;

    const playerId = target.dataset.playerTeam;
    if (!playerId) return;

    try {
      const data = await window.wsch.updatePlayerTeam({
        playerId,
        teamId: target.value || null
      });

      state.players = data.players;
      renderAll();
      setStatus(`Team von Spieler aktualisiert: ${teamNameById(target.value)}`);
    } catch (error) {
      setStatus(error.message || "Team konnte nicht aktualisiert werden.", "error");
    }
  });
}

async function boot() {
  wireTabs();
  wireForms();
  wireListActions();
  await loadInitialData();
}

boot().catch(() => {
  setStatus("App konnte nicht initialisiert werden.", "error");
});
