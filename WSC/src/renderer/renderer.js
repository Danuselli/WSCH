// ============================================================================
// STATE & UTILITIES
// ============================================================================

const POSITIONS = ["TW", "RV", "IV", "LV", "DM", "ZM", "OM", "LM", "RM", "LA", "RA", "MS"];

const state = {
  clubs: [],
  activeClubId: null,
  players: [],
  seasons: [],
  games: [],
  appInfo: null
};

let currentEditingPlayer = null;

function setStatus(message, type = "ok") {
  const bar = document.getElementById("status");
  if (!bar) return;
  bar.textContent = message;
  bar.className = "status-bar";
  if (type === "error") bar.classList.add("error");
  if (type === "success") bar.classList.add("success");
}

function formatCurrency(value) {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0
  }).format(value);
}

function formatDate(dateString) {
  return new Date(dateString).toLocaleDateString("de-DE");
}

// ============================================================================
// CLUB MANAGEMENT
// ============================================================================

async function loadClubs() {
  try {
    console.log("Loading clubs...");
    state.clubs = await window.wsch.getAllClubs();
    console.log("Clubs loaded:", state.clubs);
    console.log("Clubs length:", state.clubs.length);
    console.log("Active club ID:", state.activeClubId);

    renderClubSelector();

    if (state.clubs.length > 0) {
      console.log("Clubs found, count:", state.clubs.length);
      if (!state.activeClubId) {
        state.activeClubId = state.clubs[0].id;
        console.log("✓ Active club set to:", state.activeClubId);
        await loadClubData();
      }
    } else {
      console.warn("No clubs found!");
      setStatus("Keine Vereine vorhanden. Bitte füge einen hinzu.", "error");
    }
  } catch (error) {
    console.error("Error loading clubs:", error);
    setStatus(`Fehler beim Laden der Clubs: ${error.message}`, "error");
  }
}

function renderClubSelector() {
  const select = document.getElementById("club-select");
  select.innerHTML = state.clubs.map((club) => `<option value="${club.id}">${club.name}</option>`).join("");
  if (state.activeClubId) {
    select.value = state.activeClubId;
  }
}

async function switchClub(clubId) {
  state.activeClubId = clubId;
  await loadClubData();
  renderAllTabs();
}

async function loadClubData() {
  if (!state.activeClubId) return;

  try {
    // Load players, seasons, games for this club
    state.players = await window.wsch.getPlayersByClub(state.activeClubId);
    state.seasons = await window.wsch.getSeasonsByClub(state.activeClubId);

    const club = await window.wsch.getClubById(state.activeClubId);
    if (club) {
      document.getElementById("club-name-input").value = club.name;
      document.getElementById("account-balance-input").value = club.accountBalance;
    }
  } catch (error) {
    setStatus(`Fehler beim Laden der Clubdaten: ${error.message}`, "error");
  }
}

async function createClub() {
  const name = document.getElementById("new-club-name").value.trim();
  if (!name) {
    setStatus("Vereinsname erforderlich", "error");
    return;
  }

  try {
    const newClub = await window.wsch.createClub({ name });
    state.clubs.push(newClub);
    renderClubSelector();
    await switchClub(newClub.id);
    closeModal("club-modal");
    document.getElementById("new-club-name").value = "";
    setStatus(`Verein "${name}" erstellt`, "success");
  } catch (error) {
    setStatus(`Fehler beim Erstellen des Clubs: ${error.message}`, "error");
  }
}

async function saveSettings() {
  if (!state.activeClubId) {
    setStatus("Kein Verein ausgewählt", "error");
    return;
  }

  try {
    const name = document.getElementById("club-name-input").value.trim();
    const balance = Number(document.getElementById("account-balance-input").value) || 0;

    if (!name) {
      setStatus("Vereinsname erforderlich", "error");
      return;
    }

    setStatus("Einstellungen werden gespeichert...");

    // Update club name
    const updatedClub = await window.wsch.updateClubName({ clubId: state.activeClubId, name });
    if (updatedClub) {
      const club = state.clubs.find(c => c.id === state.activeClubId);
      if (club) {
        club.name = updatedClub.name;
      }
    }

    // Update balance if changed
    const currentClub = state.clubs.find(c => c.id === state.activeClubId);
    if (currentClub) {
      const diff = balance - currentClub.accountBalance;
      if (diff !== 0) {
        await window.wsch.updateClubBalance({ clubId: state.activeClubId, amount: diff });
        currentClub.accountBalance = balance;
      }
    }

    // Reload data
    await loadClubData();
    renderClubSelector();
    setStatus("Einstellungen gespeichert", "success");
  } catch (error) {
    console.error("Error saving settings:", error);
    setStatus(`Fehler beim Speichern: ${error.message}`, "error");
  }
}

// ============================================================================
// PLAYER MANAGEMENT
// ============================================================================

function populatePositionSelects() {
  const selects = [
    "player-main-pos-1",
    "player-main-pos-2",
    "player-side-pos-1",
    "player-side-pos-2"
  ];

  selects.forEach((selectId) => {
    const select = document.getElementById(selectId);
    const emptyOption = selectId.includes("main-pos-1") ? "" : '<option value="">- Keine -</option>';
    select.innerHTML =
      emptyOption +
      POSITIONS.map((pos) => `<option value="${pos}">${pos}</option>`).join("");
  });
}

async function addPlayer() {
  if (!state.activeClubId) {
    setStatus("Kein Verein ausgewählt", "error");
    return;
  }

  const firstName = document.getElementById("player-first-name").value.trim();
  const lastName = document.getElementById("player-last-name").value.trim();
  const birthDate = document.getElementById("player-birth-date").value;
  const purchaseDate = document.getElementById("player-purchase-date").value;
  const marketValue = Number(document.getElementById("player-market-value").value) || 0;
  const purchasePrice = Number(document.getElementById("player-purchase-price").value) || 0;
  const mainPosition1 = document.getElementById("player-main-pos-1").value;
  const mainPosition2 = document.getElementById("player-main-pos-2").value || undefined;
  const sidePosition1 = document.getElementById("player-side-pos-1").value || undefined;
  const sidePosition2 = document.getElementById("player-side-pos-2").value || undefined;
  const wasUnemployed = document.getElementById("player-was-unemployed").checked;

  if (!firstName || !lastName || !birthDate || !purchaseDate || !mainPosition1) {
    setStatus("Alle erforderlichen Felder müssen ausgefüllt werden", "error");
    console.error("Missing fields:", { firstName, lastName, birthDate, purchaseDate, mainPosition1 });
    return;
  }

  try {
    setStatus("Spieler wird hinzugefügt...");
    console.log("Calling window.wsch.createPlayer with:", {
      clubId: state.activeClubId,
      firstName,
      lastName,
      birthDate,
      purchaseDate,
      marketValue,
      purchasePrice,
      mainPosition1,
      mainPosition2,
      sidePosition1,
      sidePosition2,
      wasUnemployed
    });

    const newPlayer = await window.wsch.createPlayer({
      clubId: state.activeClubId,
      firstName,
      lastName,
      birthDate,
      purchaseDate,
      marketValue,
      purchasePrice,
      mainPosition1,
      mainPosition2,
      sidePosition1,
      sidePosition2,
      wasUnemployed
    });

    console.log("Player created:", newPlayer);

    if (!newPlayer) {
      setStatus("Fehler: Leere Antwort vom Server", "error");
      return;
    }

    state.players.push(newPlayer);
    clearPlayerForm();
    renderPlayersList();
    setStatus(`Spieler "${firstName} ${lastName}" hinzugefügt`, "success");
  } catch (error) {
    console.error("Error creating player:", error);
    setStatus(`Fehler beim Hinzufügen: ${error.message}`, "error");
  }
}

function clearPlayerForm() {
  document.getElementById("player-first-name").value = "";
  document.getElementById("player-last-name").value = "";
  document.getElementById("player-birth-date").value = "";
  document.getElementById("player-purchase-date").value = "";
  document.getElementById("player-market-value").value = "";
  document.getElementById("player-purchase-price").value = "";
  document.getElementById("player-main-pos-1").value = "";
  document.getElementById("player-main-pos-2").value = "";
  document.getElementById("player-side-pos-1").value = "";
  document.getElementById("player-side-pos-2").value = "";
  document.getElementById("player-was-unemployed").checked = false;
}

async function deletePlayer(playerId) {
  if (!confirm("Spieler wirklich löschen?")) return;

  try {
    await window.wsch.deletePlayer(playerId);
    state.players = state.players.filter((p) => p.id !== playerId);
    renderPlayersList();
    setStatus("Spieler gelöscht", "success");
  } catch (error) {
    setStatus(`Fehler beim Löschen: ${error.message}`, "error");
  }
}

async function sellPlayer(playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return;

  const sellPrice = prompt(`Verkaufspreis für ${player.firstName} ${player.lastName}:`, player.marketValue);
  if (sellPrice === null) return;

  const price = Number(sellPrice);
  if (isNaN(price) || price < 0) {
    setStatus("Ungültiger Preis", "error");
    return;
  }

  try {
    await window.wsch.sellPlayer({
      playerId,
      sellPrice: price,
      clubId: state.activeClubId
    });
    state.players = state.players.filter((p) => p.id !== playerId);
    renderPlayersList();
    setStatus(`Spieler verkauft für ${formatCurrency(price)}`, "success");
  } catch (error) {
    setStatus(`Fehler beim Verkauf: ${error.message}`, "error");
  }
}

async function editPlayerModal(playerId) {
  const player = await window.wsch.getPlayerById(playerId);
  if (!player) return;

  currentEditingPlayer = player;
  const modalBody = document.getElementById("modal-body");
  modalBody.innerHTML = `
    <div class="form-grid">
      <div class="form-group">
        <label>Marktwert (€):</label>
        <input type="number" id="edit-market-value" value="${player.marketValue}" />
      </div>
      <div class="form-group">
        <label>Hauptposition 1:</label>
        <select id="edit-main-pos-1">
          ${POSITIONS.map((pos) => `<option value="${pos}" ${pos === player.mainPosition1 ? "selected" : ""}>${pos}</option>`).join("")}
        </select>
      </div>
      <div class="form-group">
        <label>Hauptposition 2:</label>
        <select id="edit-main-pos-2">
          <option value="">- Keine -</option>
          ${POSITIONS.map((pos) => `<option value="${pos}" ${pos === player.mainPosition2 ? "selected" : ""}>${pos}</option>`).join("")}
        </select>
      </div>
      <div class="form-group">
        <label>Nebenposition 1:</label>
        <select id="edit-side-pos-1">
          <option value="">- Keine -</option>
          ${POSITIONS.map((pos) => `<option value="${pos}" ${pos === player.sidePosition1 ? "selected" : ""}>${pos}</option>`).join("")}
        </select>
      </div>
      <div class="form-group">
        <label>Nebenposition 2:</label>
        <select id="edit-side-pos-2">
          <option value="">- Keine -</option>
          ${POSITIONS.map((pos) => `<option value="${pos}" ${pos === player.sidePosition2 ? "selected" : ""}>${pos}</option>`).join("")}
        </select>
      </div>
    </div>
  `;
  openModal("player-modal");
}

async function savePlayerChanges() {
  if (!currentEditingPlayer) return;

  try {
    const newMarketValue = Number(document.getElementById("edit-market-value").value);
    const mainPosition1 = document.getElementById("edit-main-pos-1").value;
    const mainPosition2 = document.getElementById("edit-main-pos-2").value || null;
    const sidePosition1 = document.getElementById("edit-side-pos-1").value || null;
    const sidePosition2 = document.getElementById("edit-side-pos-2").value || null;

    if (newMarketValue !== currentEditingPlayer.marketValue) {
      await window.wsch.updatePlayerMarketValue({
        playerId: currentEditingPlayer.id,
        newMarketValue
      });
    }

    if (
      mainPosition1 !== currentEditingPlayer.mainPosition1 ||
      mainPosition2 !== currentEditingPlayer.mainPosition2 ||
      sidePosition1 !== currentEditingPlayer.sidePosition1 ||
      sidePosition2 !== currentEditingPlayer.sidePosition2
    ) {
      await window.wsch.updatePlayerPositions({
        playerId: currentEditingPlayer.id,
        mainPosition1,
        mainPosition2,
        sidePosition1,
        sidePosition2
      });
    }

    await loadClubData();
    renderPlayersList();
    closeModal("player-modal");
    setStatus("Spieler aktualisiert", "success");
  } catch (error) {
    setStatus(`Fehler beim Speichern: ${error.message}`, "error");
  }
}

// ============================================================================
// RENDERING FUNCTIONS
// ============================================================================

function renderPlayersList() {
  const tbody = document.getElementById("all-players-list");
  tbody.innerHTML = state.players
    .filter((p) => !p.deletedAt)
    .map(
      (player) => `
    <tr>
      <td>${player.firstName} ${player.lastName}</td>
      <td>${player.age || "?"}</td>
      <td>${(player.positions || []).join(", ")}</td>
      <td>${formatCurrency(player.marketValue)}</td>
      <td>
        <button class="btn-small" onclick="editPlayerModal('${player.id}')">Bearbeiten</button>
        <button class="btn-small" onclick="sellPlayer('${player.id}')">Verkaufen</button>
        <button class="btn-small btn-danger" onclick="deletePlayer('${player.id}')">Löschen</button>
      </td>
    </tr>
  `
    )
    .join("");
}

async function renderFirstTeam() {
  const tbody = document.getElementById("first-team-list");
  try {
    const players = await window.wsch.getFirstTeam(state.activeClubId);
    console.log("First team players:", players);
    if (!players || players.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center">Keine Spieler in der Ersten Mannschaft</td></tr>`;
      return;
    }
    tbody.innerHTML = players
      .map(
        (player) => `
      <tr>
        <td>${player.firstName} ${player.lastName}</td>
        <td>${player.age}</td>
        <td>${(player.positions || []).join(", ")}</td>
        <td>${formatCurrency(player.marketValue)}</td>
        <td>
          <button class="btn-small" onclick="editPlayerModal('${player.id}')">Bearbeiten</button>
          <button class="btn-small" onclick="sellPlayer('${player.id}')">Verkaufen</button>
        </td>
      </tr>
    `
      )
      .join("");
  } catch (error) {
    console.error("Error in renderFirstTeam:", error);
    tbody.innerHTML = `<tr><td colspan="5">Fehler beim Laden: ${error.message}</td></tr>`;
  }
}

async function renderYouthTeam() {
  const tbody = document.getElementById("youth-team-list");
  try {
    const players = await window.wsch.getYouthTeam(state.activeClubId);
    tbody.innerHTML = players
      .map(
        (player) => `
      <tr>
        <td>${player.firstName} ${player.lastName}</td>
        <td>${player.age}</td>
        <td>${(player.positions || []).join(", ")}</td>
        <td>${formatCurrency(player.marketValue)}</td>
        <td>
          <button class="btn-small" onclick="editPlayerModal('${player.id}')">Bearbeiten</button>
          <button class="btn-small" onclick="sellPlayer('${player.id}')">Verkaufen</button>
        </td>
      </tr>
    `
      )
      .join("");
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="5">Fehler beim Laden: ${error.message}</td></tr>`;
  }
}

// ============================================================================
// MODALS
// ============================================================================

function openModal(modalId) {
  document.getElementById(modalId).style.display = "flex";
  document.getElementById(modalId).classList.add("is-open");
}

function closeModal(modalId) {
  document.getElementById(modalId).style.display = "none";
  document.getElementById(modalId).classList.remove("is-open");
}

// ============================================================================
// BOOTSTRAP & EVENT LISTENERS
// ============================================================================

async function initApp() {
  try {
    populatePositionSelects();
    await loadClubs();

    // Tab navigation
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tabName = btn.dataset.tab;
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("is-active"));
        document.querySelectorAll(".tab-section").forEach((s) => s.classList.remove("is-active"));
        btn.classList.add("is-active");
        document.getElementById(tabName).classList.add("is-active");
      });
    });

    // Club selector
    document.getElementById("club-select").addEventListener("change", (e) => switchClub(e.target.value));
    document.getElementById("club-create-btn").addEventListener("click", () => openModal("club-modal"));

    // Settings
    document.getElementById("save-settings-btn").addEventListener("click", saveSettings);

    // Players
    document.getElementById("add-player-btn").addEventListener("click", addPlayer);

    // Modals
    document.querySelectorAll(".modal-close").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        closeModal(e.target.closest(".modal").id);
      });
    });

    document.getElementById("modal-cancel-btn").addEventListener("click", () => closeModal("player-modal"));
    document.getElementById("modal-save-btn").addEventListener("click", savePlayerChanges);

    document.getElementById("cancel-club-btn").addEventListener("click", () => closeModal("club-modal"));
    document.getElementById("create-club-btn").addEventListener("click", createClub);

    setStatus("App bereit", "success");
  } catch (error) {
    setStatus(`Fehler beim Initialisieren: ${error.message}`, "error");
  }
}

function renderAllTabs() {
  renderPlayersList();
  renderFirstTeam();
  renderYouthTeam();
  renderPromotionCandidates();
  renderProjection(0, "projection-1-content");
  renderProjection(1, "projection-2-content");
  renderProjection(2, "projection-3-content");
  renderProjection(3, "projection-4-content");
  renderFinancialSummary();
}

// ============================================================================
// ANALYTICS & PROMOTIONS
// ============================================================================

async function renderPromotionCandidates() {
  const container = document.getElementById("promotion-candidates");
  try {
    const candidates = await window.wsch.getPromotionEligible(state.activeClubId);

    if (candidates.length === 0) {
      container.innerHTML = "<p>Keine Spieler erfüllen die Kriterien für Ausberufung.</p>";
      return;
    }

    container.innerHTML = candidates
      .map(
        (c) => `
      <div class="promotion-item">
        <div class="promotion-info">
          <strong>${c.firstName} ${c.lastName}</strong><br>
          <small>Alter: ${c.age} Jahre | Beim Verein: ${c.monthsAtClub} Monate | Marktwert: ${formatCurrency(c.marketValue)}</small>
        </div>
        <span class="promotion-countdown">${c.monthsAtClub < 12 ? "~" + (12 - c.monthsAtClub) + " Monate" : "Bereit!"}</span>
      </div>
    `
      )
      .join("");
  } catch (error) {
    container.innerHTML = `<p>Fehler: ${error.message}</p>`;
  }
}

async function renderProjection(seasonIndex, containerId) {
  const container = document.getElementById(containerId);
  try {
    const projections = await window.wsch.getPromotionProjection(state.activeClubId);

    if (projections.length === 0 || !projections[seasonIndex]) {
      container.innerHTML = "<p>Keine Daten für diese Saison.</p>";
      return;
    }

    const projection = projections[seasonIndex];
    if (projection.promotions.length === 0) {
      container.innerHTML = `<p>Saison ${projection.season}: Keine Aufsteiger erwartet.</p>`;
      return;
    }

    container.innerHTML = `
      <h3>Saison ${projection.season}</h3>
      <div style="display: flex; flex-wrap: wrap; gap: 8px;">
        ${projection.promotions
          .map(
            (p) => `
          <div class="projection-item">
            ${p.firstName} ${p.lastName} (${p.age} Jahre)
          </div>
        `
          )
          .join("")}
      </div>
    `;
  } catch (error) {
    container.innerHTML = `<p>Fehler: ${error.message}</p>`;
  }
}

async function renderFinancialSummary() {
  const listContainer = document.getElementById("financial-list");
  const statsContainer = document.getElementById("financial-stats");

  try {
    const records = await window.wsch.getFinancialSummary(state.activeClubId);

    if (records.length === 0) {
      listContainer.innerHTML = "<tr><td colspan='5'>Keine Transaktionen.</td></tr>";
      statsContainer.innerHTML = "";
      return;
    }

    const totalSales = records
      .filter((r) => r.transferType === "sale")
      .reduce((sum, r) => sum + r.price, 0);
    const totalPurchases = records
      .filter((r) => r.transferType === "purchase")
      .reduce((sum, r) => sum + r.price, 0);
    const profit = totalSales - totalPurchases;

    statsContainer.innerHTML = `
      <div class="stat-item">
        <div class="stat-item-value">${formatCurrency(totalSales)}</div>
        <div class="stat-item-label">Verkäufe</div>
      </div>
      <div class="stat-item">
        <div class="stat-item-value">${formatCurrency(totalPurchases)}</div>
        <div class="stat-item-label">Käufe</div>
      </div>
      <div class="stat-item" style="background: ${profit >= 0 ? "#e8f5e9" : "#ffebee"}; color: ${profit >= 0 ? "var(--success)" : "var(--danger)"};">
        <div class="stat-item-value">${formatCurrency(profit)}</div>
        <div class="stat-item-label">Gewinn/Verlust</div>
      </div>
    `;

    listContainer.innerHTML = records
      .map(
        (r) => `
      <tr>
        <td>${formatDate(r.transferDate)}</td>
        <td>${r.playerName}</td>
        <td>${r.transferType === "sale" ? "Verkauf" : "Kauf"}</td>
        <td>${formatCurrency(r.price)}</td>
        <td style="font-weight: 600; color: ${r.balance >= 0 ? "var(--success)" : "var(--danger)"};">${formatCurrency(r.balance)}</td>
      </tr>
    `
      )
      .join("");
  } catch (error) {
    listContainer.innerHTML = `<tr><td colspan='5'>Fehler: ${error.message}</td></tr>`;
  }
}

async function calculateAccountProjection() {
  const currentBalance = Number(document.getElementById("proj-current-balance").value) || 0;
  const homeRevenue = Number(document.getElementById("proj-home-revenue").value) || 0;
  const awayRevenue = Number(document.getElementById("proj-away-revenue").value) || 0;
  const targetBalance = Number(document.getElementById("proj-target-balance").value) || 0;

  if (homeRevenue === 0 && awayRevenue === 0) {
    setStatus("Spieleinnahmen erforderlich", "error");
    return;
  }

  try {
    const result = await window.wsch.getAccountProjection({
      clubId: state.activeClubId,
      currentBalance,
      homeGameRevenue: homeRevenue,
      awayGameRevenue: awayRevenue,
      targetBalance
    });

    const resultBox = document.getElementById("projection-result");
    resultBox.textContent = result.message;
    resultBox.className = "result-box " + (result.daysUntilTarget === 0 ? "success" : result.daysUntilTarget < 0 ? "error" : "");
  } catch (error) {
    setStatus(`Fehler: ${error.message}`, "error");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  // Initialize app first
  initApp();

  // Financial & Projections Event Listeners (added after initApp)
  setTimeout(() => {
    const calcBtn = document.getElementById("calc-projection-btn");
    if (calcBtn) {
      calcBtn.addEventListener("click", calculateAccountProjection);
    }
  }, 100);
});
