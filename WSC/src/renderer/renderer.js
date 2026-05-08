// ============================================================================
// STATE & UTILITIES
// ============================================================================

const POSITIONS = ["TW", "RV", "IV", "LV", "DM", "ZM", "OM", "LM", "RM", "LA", "RA", "MS"];

// Cache for teams loaded from DB (populated by initClubAutocomplete)
let teamCache = [];

const state = {
  clubs: [],
  activeClubId: null,
  players: [],
  seasons: [],
  games: [],
  appInfo: null,
  formationFirstTeam: "4n-2-3-1-2",
  formationYouthTeam: "4n-2-3-1-2",
  // Per-season projections (index 0–3 = season +1 … +4)
  formationProjection: [
    { first: "4n-2-3-1-2", youth: "4n-2-3-1-2" },
    { first: "4n-2-3-1-2", youth: "4n-2-3-1-2" },
    { first: "4n-2-3-1-2", youth: "4n-2-3-1-2" },
    { first: "4n-2-3-1-2", youth: "4n-2-3-1-2" },
  ],
};

// Formation position aliases
const POSITION_ALIASES = {
  "LOV": ["LV"], "ROV": ["RV"],
  "ROM": ["RM", "RA"], "LOM": ["LM", "LA"],
};

const FORMATION_DEF = {
  "3e": ["IV","IV","IV"],
  "3n": ["LV","IV","RV"],
  "3o": ["LOV","IV","ROV"],
  "4n": ["LV","IV","IV","RV"],
  "4o": ["LOV","IV","IV","ROV"],
  "5n": ["LV","IV","IV","IV","RV"],
  "5o": ["LOV","IV","IV","IV","ROV"],
};
const FORMATION_DM = { "0":[], "1":["DM"], "2":["DM","DM"], "3":["DM","DM","DM"] };
const FORMATION_CM = {
  "0":[],
  "1":["ZM"],
  "2":["LM","RM"],
  "3":["LM","ZM","RM"],
  "4":["LM","ZM","ZM","RM"],
  "5":["LM","ZM","ZM","ZM","RM"],
};
const FORMATION_OM = { "0":[], "1":["OM"], "2":["OM","OM"], "3":["LOM","OM","ROM"] };
const FORMATION_ATT = { "1":["MS"], "2":["MS","MS"], "3":["LA","MS","RA"] };

const FORMATION_DEF_LABELS = {
  "3e":"3er (eng)","3n":"3er (normal)","3o":"3er (offensiv)",
  "4n":"4er (normal)","4o":"4er (offensiv)",
  "5n":"5er (normal)","5o":"5er (offensiv)",
};
const FORMATION_CM_LABELS = {"0":"0 ZM","1":"1 ZM","2":"RM+LM","3":"1ZM+RM+LM","4":"2ZM+RM+LM","5":"3ZM+RM+LM"};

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

function parseCurrency(str) {
  if (!str) return 0;
  // Remove "€", spaces, and convert German dots (thousands) to nothing, comma to dot
  const cleaned = str.replace(/€/g, "").replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
  return Number(cleaned) || 0;
}

function formatInputNumber(value) {
  if (value === null || value === undefined || value === "") return "";
  return new Intl.NumberFormat("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Number(value));
}

function readMoneyInput(id) {
  const el = document.getElementById(id);
  if (!el) return 0;
  return parseCurrency(el.value);
}

function formatDate(dateString) {
  return new Date(dateString).toLocaleDateString("de-DE");
}

// ============================================================================
// FORMATION ENGINE
// ============================================================================

function parseFormationKey(key) {
  const parts = key.split("-");
  return { def: parts[0], dm: parts[1], cm: parts[2], om: parts[3], att: parts[4] };
}

/** Count total slots (including TW) */
function countFormationSlots(key) {
  const cols = getFormationColumns(key);
  let total = 0;
  for (const col of cols) total += col.length;
  return total;
}

function isFormationComplete(key) {
  return countFormationSlots(key) === 11;
}

function getFormationColumns(key) {
  const cfg = parseFormationKey(key);
  return [
    ["TW"],
    FORMATION_DEF[cfg.def] || [],
    FORMATION_DM[cfg.dm] || [],
    FORMATION_CM[cfg.cm] || [],
    FORMATION_OM[cfg.om] || [],
    FORMATION_ATT[cfg.att] || [],
  ];
}

/** Returns match type: "primary" | "secondary" | "side" | null */
function getPositionMatchType(player, pos) {
  if (!player || !player.positions || player.positions.length === 0) return null;
  // Direct matches
  if (player.mainPosition1 === pos) return "primary";
  if (player.mainPosition2 === pos) return "secondary";
  if (player.sidePosition1 === pos) return "side";
  if (player.sidePosition2 === pos) return "side";
  // Virtual / alias matches: check player.positions (includes computed virtuals)
  if (player.positions.includes(pos)) {
    // Determine type by checking which underlying position matches
    const aliases = POSITION_ALIASES[pos];
    if (aliases) {
      for (const alias of aliases) {
        if (player.mainPosition1 === alias) return "primary";
        if (player.mainPosition2 === alias) return "secondary";
        if (player.sidePosition1 === alias || player.sidePosition2 === alias) return "side";
      }
    }
    return "primary"; // fallback for pure virtual positions
  }
  return null;
}

/**
 * Group players into formation columns.
 * Within a column, slots with the SAME position label (e.g. IV, IV) share
 * players round-robin by market value: highest MW → leftmost, 2nd → next, etc.
 * Slots with DIFFERENT labels (e.g. LV, IV, RV) are independent.
 */
function groupPlayersByPosition(players, formationKey) {
  const columns = getFormationColumns(formationKey);
  const result = [];

  for (const colSlots of columns) {
    // Group slot indices by their position label
    const labelToSlotIndices = new Map();
    for (let i = 0; i < colSlots.length; i++) {
      const label = colSlots[i];
      if (!labelToSlotIndices.has(label)) {
        labelToSlotIndices.set(label, []);
      }
      labelToSlotIndices.get(label).push(i);
    }

    // Build per-slot player arrays (empty initially)
    const slotPlayers = colSlots.map(() => []);

    // For each distinct label, collect matches & distribute round-robin
    for (const [label, slotIndices] of labelToSlotIndices) {
      const allMatches = [];
      for (const p of players) {
        const mt = getPositionMatchType(p, label);
        if (mt) {
          allMatches.push({ player: p, matchType: mt });
        }
      }

      // Sort: primary → secondary → side; each group by marketValue desc
      const order = { primary: 0, secondary: 1, side: 2 };
      allMatches.sort((a, b) =>
        order[a.matchType] - order[b.matchType] || (b.player.marketValue || 0) - (a.player.marketValue || 0)
      );

      // Round-robin: highest MW → leftmost slot, 2nd → next slot, …
      const n = slotIndices.length;
      for (let i = 0; i < allMatches.length; i++) {
        const slotIdx = slotIndices[i % n];
        slotPlayers[slotIdx].push(allMatches[i]);
      }
    }

    for (let i = 0; i < colSlots.length; i++) {
      result.push({ slot: colSlots[i], players: slotPlayers[i] });
    }
  }
  return result;
}

/** Build horizontal pitch HTML: TW left → ST right. Skips empty columns. */
function buildFormationHTML(groups, formationKey, teamLabel, teamType, loanMap) {
  if (!groups || groups.length === 0) {
    return `<div class="formation-empty">Keine Spieler für ${teamLabel}</div>`;
  }
  const columns = getFormationColumns(formationKey);
  const colLabels = ["Tor", "Abwehr", "Def. MF", "Zen. MF", "Off. MF", "Sturm"];
  let gi = 0;
  let html = '<div class="formation-pitch-h">';

  for (let ci = 0; ci < columns.length; ci++) {
    const colSlots = columns[ci];
    if (colSlots.length === 0) continue;
    html += `<div class="fp-col"><div class="fp-col-label">${colLabels[ci] || ""}</div>`;

    for (let si = 0; si < colSlots.length; si++) {
      const group = groups[gi++];
      html += `<div class="fp-slot-group"><span class="fp-slot-label">${colSlots[si]}</span>`;

      if (group && group.players && group.players.length > 0) {
        for (const entry of group.players) {
          const p = entry.player;
          const shadeClass = entry.matchType === "secondary" ? "fp-secondary" : entry.matchType === "side" ? "fp-side" : "";
          // Loan coloring
          const loan = loanMap ? loanMap.get(p.id) : null;
          const loanClass = loan ? (loan.loanType === "in" ? "fp-loan-in" : loan.loanType === "return" ? "fp-loan-return" : loan.loanType === "promoted" ? "fp-promoted" : "fp-loan-out") : "";

          let actionBtn = "";
          if (teamType === "youth") {
            actionBtn = `<button class="fp-action fp-promote" onclick="event.stopPropagation();promotePlayer('${p.id}')" title="In Erste Mannschaft befördern">↑</button>`;
          } else if (teamType === "first") {
            if (p.age < 22) {
              actionBtn = `<button class="fp-action fp-demote" onclick="event.stopPropagation();demotePlayer('${p.id}')" title="In Jugendmannschaft verschieben">↓</button>`;
            }
          }
          html += `<div class="formation-player-h ${shadeClass} ${loanClass}" title="${p.firstName} ${p.lastName} — ${formatCurrency(p.marketValue)} [${entry.matchType}]${loan ? ' | ' + (loan.loanType === 'in' ? 'Geliehen' : 'Verliehen') + ' bis ' + formatDate(loan.endDate) : ''}">
            ${actionBtn}
            <span class="fp-name">${p.firstName} ${p.lastName}</span>
            <span class="fp-value">${formatCurrency(p.marketValue)}</span></div>`;
        }
      } else {
        html += `<div class="formation-player-h empty"><span class="fp-name">—</span></div>`;
      }
      html += '</div>';
    }
    html += '</div>';
  }
  html += '</div>';
  return html;
}

function handleFormationChange(select) {
  try {
    const prefix = select.dataset.fs;
    const part = select.dataset.fsPart;
    const value = select.value;

    const keyMap = { first: "formationFirstTeam", youth: "formationYouthTeam" };
    const stateKey = keyMap[prefix];
    if (stateKey) {
      const currentKey = state[stateKey];
      const parts = currentKey.split("-");
      const partIdx = { def: 0, dm: 1, cm: 2, om: 3, att: 4 }[part];
      if (partIdx === undefined) return;
      parts[partIdx] = value;
      const newKey = parts.join("-");
      state[stateKey] = newKey;
      if (!isFormationComplete(newKey)) {
        setStatus(`⚠ Formation hat ${countFormationSlots(newKey)} Spieler (sollte 11 sein)`, "error");
      }
      if (prefix === "first") renderFirstTeam();
      else if (prefix === "youth") renderYouthTeam();
      saveFormationsToDb();
      return;
    }

    const projMatch = prefix.match(/^proj-(\d)-(first|youth)$/);
    if (projMatch) {
      const seasonIdx = parseInt(projMatch[1]);
      const team = projMatch[2];
      if (seasonIdx >= 0 && seasonIdx < 4) {
        const proj = state.formationProjection[seasonIdx];
        if (!proj) return;
        const currentKey = proj[team];
        const parts = currentKey.split("-");
        const partIdx = { def: 0, dm: 1, cm: 2, om: 3, att: 4 }[part];
        if (partIdx === undefined) return;
        parts[partIdx] = value;
        const newKey = parts.join("-");
        proj[team] = newKey;
        if (!isFormationComplete(newKey)) {
          setStatus(`⚠ Prognose S${seasonIdx+1} ${team}: ${countFormationSlots(newKey)} Spieler`, "error");
        } else {
          setStatus(`Prognose S${seasonIdx+1} ${team}: ${newKey}`, "success");
        }
        refreshCurrentTab();
        saveFormationsToDb();
      }
      return;
    }
  } catch (err) {
    setStatus("Formation error: " + err.message, "error");
  }
}

async function saveFormationsToDb() {
  if (!state.activeClubId) return;
  try {
    const data = JSON.stringify({
      first: state.formationFirstTeam,
      youth: state.formationYouthTeam,
      projections: state.formationProjection,
    });
    await window.wsch.saveFormations({ clubId: state.activeClubId, formations: data });
  } catch (err) {
    console.error("Fehler beim Speichern der Formationen:", err);
  }
}

async function loadFormationsFromDb() {
  if (!state.activeClubId) return;
  try {
    const json = await window.wsch.getFormations(state.activeClubId);
    if (!json) return;
    const data = JSON.parse(json);
    if (data.first) state.formationFirstTeam = data.first;
    if (data.youth) state.formationYouthTeam = data.youth;
    if (data.projections && Array.isArray(data.projections)) {
      for (let i = 0; i < Math.min(data.projections.length, 4); i++) {
        const p = data.projections[i];
        if (p.first) state.formationProjection[i].first = p.first;
        if (p.youth) state.formationProjection[i].youth = p.youth;
      }
    }
  } catch (err) {
    console.error("Fehler beim Laden der Formationen:", err);
  }
}

function buildFormationSelector(prefix, currentKey) {
  const cfg = parseFormationKey(currentKey);
  const slots = countFormationSlots(currentKey);
  const complete = slots === 11;
  const indicator = `<span class="formation-11-indicator ${complete ? "is-11" : "not-11"}" title="${slots} Feldspieler (${complete ? "komplett" : "unvollständig"})">● ${slots}</span>`;

  const defOpts = Object.keys(FORMATION_DEF).map(k =>
    `<option value="${k}" ${currentKey.startsWith(k + "-") ? "selected" : ""}>${FORMATION_DEF_LABELS[k] || k}</option>`).join("");
  const dmOpts = [0,1,2,3].map(n => `<option value="${n}" ${cfg.dm === String(n) ? "selected" : ""}>${n} DM</option>`).join("");
  const cmOpts = Object.keys(FORMATION_CM).map(k =>
    `<option value="${k}" ${cfg.cm === k ? "selected" : ""}>${FORMATION_CM_LABELS[k] || k}</option>`).join("");
  const omOpts = [0,1,2,3].map(n => `<option value="${n}" ${cfg.om === String(n) ? "selected" : ""}>${n} OM</option>`).join("");
  const attOpts = [1,2,3].map(n => `<option value="${n}" ${cfg.att === String(n) ? "selected" : ""}>${n} MS</option>`).join("");

  return `<div class="formation-selector">
    <label>Abwehr <select data-fs="${prefix}" data-fs-part="def" onchange="handleFormationChange(this)">${defOpts}</select></label>
    <label>DM <select data-fs="${prefix}" data-fs-part="dm" onchange="handleFormationChange(this)">${dmOpts}</select></label>
    <label>ZM <select data-fs="${prefix}" data-fs-part="cm" onchange="handleFormationChange(this)">${cmOpts}</select></label>
    <label>OM <select data-fs="${prefix}" data-fs-part="om" onchange="handleFormationChange(this)">${omOpts}</select></label>
    <label>Sturm <select data-fs="${prefix}" data-fs-part="att" onchange="handleFormationChange(this)">${attOpts}</select></label>
    ${indicator}
  </div>`;
}

// ============================================================================
// CLUB MANAGEMENT
// ============================================================================

async function loadClubs() {
  try {
    state.clubs = await window.wsch.getAllClubs();
    renderClubSelector();

    if (state.clubs.length > 0) {
      if (!state.activeClubId) {
        state.activeClubId = state.clubs[0].id;
        await loadClubData();
      }
    } else {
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
  // Max 2 clubs
  const btn = document.getElementById("club-create-btn");
  if (btn) {
    btn.disabled = state.clubs.length >= 2;
    btn.title = state.clubs.length >= 2 ? "Maximal 2 Vereine" : "Neuen Verein anlegen";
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
      document.getElementById("account-balance-input").value = formatInputNumber(club.accountBalance);
      document.getElementById("takeover-date-input").value = club.takeoverDate || "";
    }

    // Load persisted formations
    await loadFormationsFromDb();
  } catch (error) {
    setStatus(`Fehler beim Laden der Clubdaten: ${error.message}`, "error");
  }
}

async function createClub() {
  const name = document.getElementById("new-club-name").value.trim();
  const country = document.getElementById("new-club-country").value.trim();
  if (!name) {
    setStatus("Vereinsname erforderlich", "error");
    return;
  }

  if (state.clubs.length >= 2) {
    setStatus("Maximal 2 Vereine erlaubt.", "error");
    return;
  }

  try {
    const newClub = await window.wsch.createClub({ name, country });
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
    const balance = readMoneyInput("account-balance-input");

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

    // Save takeover date
    const takeoverDate = document.getElementById("takeover-date-input").value;
    if (takeoverDate !== (currentClub?.takeoverDate || "")) {
      await window.wsch.updateTakeoverDate({ clubId: state.activeClubId, takeoverDate });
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

function toggleLoanFields() {
  const checked = document.getElementById("player-is-loan").checked;
  document.getElementById("loan-end-group").style.display = checked ? "" : "none";
  // Hide purchase-only fields for loans
  document.getElementById("player-purchase-date").parentElement.style.display = checked ? "none" : "";
  document.getElementById("player-purchase-price").parentElement.style.display = checked ? "none" : "";
}

async function addPlayer() {
  if (!state.activeClubId) {
    setStatus("Kein Verein ausgewählt", "error");
    return;
  }

  const firstName = document.getElementById("player-first-name").value.trim();
  const lastName = document.getElementById("player-last-name").value.trim();
  const birthDate = document.getElementById("player-birth-date").value;
  const marketValue = readMoneyInput("player-market-value");
  const mainPosition1 = document.getElementById("player-main-pos-1").value;
  const wscPlayerId = Number(document.getElementById("player-wsc-id").value) || null;
  const isLoan = document.getElementById("player-is-loan").checked;

  if (!firstName || !lastName || !birthDate || !mainPosition1) {
    setStatus("Alle erforderlichen Felder müssen ausgefüllt werden", "error");
    return;
  }

  if (isLoan) {
    const loanEndDate = document.getElementById("player-loan-end-date").value;
    const mainPosition2 = document.getElementById("player-main-pos-2").value || null;
    const sidePosition1 = document.getElementById("player-side-pos-1").value || null;
    const sidePosition2 = document.getElementById("player-side-pos-2").value || null;
    const wasUnemployed = document.getElementById("player-was-unemployed").checked;
    if (!loanEndDate) {
      setStatus("Leih-Ende erforderlich", "error");
      return;
    }
    try {
      await window.wsch.loanPlayerIn({
        clubId: state.activeClubId, firstName, lastName, birthDate,
        marketValue, mainPosition1, mainPosition2, sidePosition1, sidePosition2,
        wasUnemployed, endDate: loanEndDate, wscPlayerId
      });
      clearPlayerForm();
      await loadClubData();
      renderPlayersList();
      setStatus(`Leihspieler "${firstName} ${lastName}" hinzugefügt`, "success");
    } catch (err) {
      setStatus(`Fehler: ${err.message}`, "error");
    }
    return;
  }

  const purchaseDate = document.getElementById("player-purchase-date").value;
  const purchasePrice = readMoneyInput("player-purchase-price");
  const mainPosition2 = document.getElementById("player-main-pos-2").value || undefined;
  const sidePosition1 = document.getElementById("player-side-pos-1").value || undefined;
  const sidePosition2 = document.getElementById("player-side-pos-2").value || undefined;
  const wasUnemployed = document.getElementById("player-was-unemployed").checked;

  if (!purchaseDate) {
    setStatus("Kaufdatum erforderlich", "error");
    return;
  }

  const playerData = {
    clubId: state.activeClubId, firstName, lastName, birthDate, purchaseDate,
    marketValue, purchasePrice, mainPosition1, mainPosition2,
    sidePosition1, sidePosition2, wasUnemployed, wscPlayerId
  };

  try {
    setStatus("Prüfe auf Duplikate...");

    // Check for existing player
    const duplicate = await window.wsch.findDuplicatePlayer({
      clubId: state.activeClubId,
      wscPlayerId,
      firstName,
      lastName,
      birthDate
    });

    if (duplicate) {
      const dupInfo = duplicate.wscPlayerId
        ? `WSC-ID ${duplicate.wscPlayerId}: ${duplicate.firstName} ${duplicate.lastName} (${duplicate.birthDate})`
        : `${duplicate.firstName} ${duplicate.lastName} (${duplicate.birthDate})`;

      const action = confirm(
        `Ein ähnlicher Spieler existiert bereits:\n\n${dupInfo}\n\n` +
        `Ist das derselbe Spieler?\n\n` +
        `[OK] = Vorhandenen Spieler aktualisieren\n[Abbrechen] = Trotzdem neuen Spieler anlegen`
      );

      if (action) {
        // Update existing player
        setStatus("Aktualisiere vorhandenen Spieler...");
        const updated = await window.wsch.updateExistingPlayer({
          playerId: duplicate.id,
          ...playerData
        });

        if (!updated) {
          setStatus("Fehler: Leere Antwort vom Server", "error");
          return;
        }

        // Replace in local state
        const idx = state.players.findIndex(p => p.id === duplicate.id);
        if (idx >= 0) {
          state.players[idx] = updated;
        } else {
          state.players.push(updated);
        }

        clearPlayerForm();
        renderAllTabs();
        setStatus(`Spieler "${updated.firstName} ${updated.lastName}" aktualisiert`, "success");
        return;
      }
      // Fall through to create new
    }

    // Create new player
    setStatus("Spieler wird hinzugefügt...");
    const newPlayer = await window.wsch.createPlayer(playerData);

    if (!newPlayer) {
      setStatus("Fehler: Leere Antwort vom Server", "error");
      return;
    }

    state.players.push(newPlayer);
    clearPlayerForm();
    renderAllTabs();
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
  document.getElementById("player-is-loan").checked = false;
  document.getElementById("player-loan-end-date").value = "";
  document.getElementById("player-wsc-id").value = "";
  toggleLoanFields();
}

async function deletePlayer(playerId) {
  if (!confirm("Spieler wirklich löschen?")) return;

  try {
    await window.wsch.deletePlayer(playerId);
    state.players = state.players.filter((p) => p.id !== playerId);
    renderAllTabs();
    setStatus("Spieler gelöscht", "success");
  } catch (error) {
    setStatus(`Fehler beim Löschen: ${error.message}`, "error");
  }
}

let pendingSellPlayerId = null;
let pendingLoanOutPlayerId = null;
let pendingGameStatsGameId = null;

function openSellModal(playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return;
  pendingSellPlayerId = playerId;
  document.getElementById("sell-player-name").textContent = `${player.firstName} ${player.lastName}`;
  document.getElementById("sell-price-input").value = formatInputNumber(player.marketValue || 0);
  openModal("sell-modal");
  document.getElementById("sell-price-input").focus();
  document.getElementById("sell-price-input").select();
}

async function confirmSell() {
  const playerId = pendingSellPlayerId;
  if (!playerId) return;

  const player = state.players.find((p) => p.id === playerId);
  if (!player) return;

  const price = parseCurrency(document.getElementById("sell-price-input").value);
  if (price <= 0) {
    setStatus("Ungültiger Preis", "error");
    return;
  }

  closeModal("sell-modal");
  pendingSellPlayerId = null;

  try {
    const result = await window.wsch.sellPlayer({
      playerId,
      sellPrice: price,
      clubId: state.activeClubId
    });
    state.players = state.players.filter((p) => p.id !== playerId);
    renderAllTabs();
    setStatus(`Spieler verkauft für ${formatCurrency(price)}`, "success");
  } catch (error) {
    console.error("[sellPlayer] Error:", error);
    setStatus(`Fehler beim Verkauf: ${error.message}`, "error");
  }
}

function cancelSell() {
  pendingSellPlayerId = null;
  closeModal("sell-modal");
}

async function sellPlayer(playerId) {
  // Replaced by modal flow – kept for backwards compat
  openSellModal(playerId);
}

function canBeDemoted(player) {
  if (!player) return { ok: false, reason: "Spieler nicht gefunden." };
  if (player.age >= 22) return { ok: false, reason: `Alter ${player.age} ≥ 22 – keine Rückstufung möglich.` };
  if (player.marketValue > 5000000) return { ok: false, reason: `Marktwert ${formatCurrency(player.marketValue)} > 5 Mio. – keine Rückstufung.` };
  return { ok: true, reason: "" };
}

async function promotePlayer(playerId) {
  const player = state.players.find(p => p.id === playerId);
  if (!player) return;
  try {
    await window.wsch.promotePlayerToFirstTeam({ playerId });
    await loadClubData();
    renderAllTabs();
    setStatus(`${player.firstName} ${player.lastName} in Erste Mannschaft befördert.`, "success");
  } catch (error) {
    setStatus(`Fehler: ${error.message}`, "error");
  }
}

async function demotePlayer(playerId) {
  const player = state.players.find(p => p.id === playerId);
  const check = canBeDemoted(player);
  if (!check.ok) {
    setStatus(`Rückstufung verweigert: ${check.reason}`, "error");
    return;
  }
  try {
    await window.wsch.demotePlayerToYouth({ playerId });
    await loadClubData();
    renderAllTabs();
    setStatus(`${player.firstName} ${player.lastName} in Jugendmannschaft verschoben.`, "success");
  } catch (error) {
    setStatus(`Fehler: ${error.message}`, "error");
  }
}

async function editPlayerModal(playerId) {
  const player = await window.wsch.getPlayerById(playerId);
  if (!player) return;

  currentEditingPlayer = player;
  const modalBody = document.getElementById("modal-body");
  document.getElementById("modal-title").textContent =
    `${player.firstName} ${player.lastName} bearbeiten`;

  modalBody.innerHTML = `
    <div class="form-grid">
      <div class="form-group">
        <label>Vorname:</label>
        <input type="text" id="edit-first-name" value="${escapeHtml(player.firstName)}" />
      </div>
      <div class="form-group">
        <label>Nachname:</label>
        <input type="text" id="edit-last-name" value="${escapeHtml(player.lastName)}" />
      </div>
      <div class="form-group">
        <label>Geburtsdatum:</label>
        <input type="date" id="edit-birth-date" value="${player.birthDate}" />
      </div>
      <div class="form-group">
        <label>Kaufdatum:</label>
        <input type="date" id="edit-purchase-date" value="${player.purchaseDate}" />
      </div>
      <div class="form-group">
        <label>Marktwert (€):</label>
        <input type="text" class="money-input" id="edit-market-value" value="${formatInputNumber(player.marketValue)}" />
      </div>
      <div class="form-group">
        <label>Einkaufswert (€):</label>
        <input type="text" class="money-input" id="edit-purchase-price" value="${formatInputNumber(player.purchasePrice || 0)}" />
      </div>
      <div class="form-group">
        <label>WSC-Spieler-ID:</label>
        <input type="number" id="edit-wsc-id" value="${player.wscPlayerId || ""}" placeholder="z.B. 49264" />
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
      <div class="form-group checkbox">
        <input type="checkbox" id="edit-was-unemployed" ${player.wasUnemployed ? "checked" : ""} />
        <label for="edit-was-unemployed">War arbeitslos</label>
      </div>
    </div>
  `;
  openModal("player-modal");
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

async function savePlayerChanges() {
  if (!currentEditingPlayer) return;

  try {
    const firstName = document.getElementById("edit-first-name").value.trim();
    const lastName = document.getElementById("edit-last-name").value.trim();
    const birthDate = document.getElementById("edit-birth-date").value;
    const purchaseDate = document.getElementById("edit-purchase-date").value;
    const newMarketValue = readMoneyInput("edit-market-value");
    const purchasePrice = readMoneyInput("edit-purchase-price");
    const wscPlayerId = Number(document.getElementById("edit-wsc-id").value) || null;
    const mainPosition1 = document.getElementById("edit-main-pos-1").value;
    const mainPosition2 = document.getElementById("edit-main-pos-2").value || null;
    const sidePosition1 = document.getElementById("edit-side-pos-1").value || null;
    const sidePosition2 = document.getElementById("edit-side-pos-2").value || null;
    const wasUnemployed = document.getElementById("edit-was-unemployed").checked;

    if (!firstName || !lastName || !birthDate || !purchaseDate || !mainPosition1) {
      setStatus("Vorname, Nachname, Geburtsdatum, Kaufdatum und Hauptposition sind erforderlich", "error");
      return;
    }

    setStatus("Spieler wird gespeichert...");

    await window.wsch.updateFullPlayer({
      playerId: currentEditingPlayer.id,
      firstName,
      lastName,
      birthDate,
      purchaseDate,
      marketValue: newMarketValue,
      purchasePrice,
      wscPlayerId,
      mainPosition1,
      mainPosition2,
      sidePosition1,
      sidePosition2,
      wasUnemployed,
    });

    await loadClubData();
    renderAllTabs();
    closeModal("player-modal");
    setStatus("Spieler aktualisiert", "success");
  } catch (error) {
    setStatus(`Fehler beim Speichern: ${error.message}`, "error");
  }
}

// ============================================================================
// RENDERING FUNCTIONS
// ============================================================================

async function renderPlayersList() {
  const tbody = document.getElementById("all-players-list");
  try {
    const allPlayers = await window.wsch.getAllPlayers();
    let loans = [];
    if (state.activeClubId) {
      try { loans = await window.wsch.getLoansByClub(state.activeClubId); } catch (_) {}
    }
    const loanMap = new Map();
    loans.forEach((l) => loanMap.set(l.playerId, l));

    // Update loan-in counter in checkbox label
    const loansInCount = loans.filter((l) => l.loanType === "in").length;
    const counter = document.getElementById("loan-counter");
    if (counter) counter.textContent = `(${loansInCount}/5)`;

    tbody.innerHTML = allPlayers
      .filter((p) => !p.deletedAt)
      .map(
        (player) => {
          const loan = loanMap.get(player.id);
          let loanStatus = "—";
          let loanActions = "";

          if (loan) {
            if (loan.loanType === "in") {
              loanStatus = `⬅ Bis ${formatDate(loan.endDate)}`;
              loanActions = `<button class="btn-small btn-danger" onclick="endLoan('${loan.id}')">Beenden</button>`;
            } else {
              loanStatus = `➡ Bis ${formatDate(loan.endDate)}`;
              loanActions = `<button class="btn-small" onclick="recallLoan('${loan.id}')">↩ Zurück</button>`;
            }
          } else if (player.marketValue <= 20000000 && player.clubId === state.activeClubId && !loanMap.has(player.id)) {
            loanActions = `<button class="btn-small" onclick="showLoanOutDate('${player.id}')">Verleihen</button>`;
          }

          return `
    <tr>
      <td>${player.clubName || "—"}</td>
      <td>${player.firstName} ${player.lastName}</td>
      <td>${player.age || "?"}</td>
      <td>${(player.positions || []).join(", ")}</td>
      <td>${formatCurrency(player.marketValue)}</td>
      <td>${loanStatus}</td>
      <td>
        <button class="btn-small" onclick="editPlayerModal('${player.id}')">Bearbeiten</button>
        <button class="btn-small" onclick="openSellModal('${player.id}')">Verkaufen</button>
        <button class="btn-small btn-danger" onclick="deletePlayer('${player.id}')">Löschen</button>
        ${loanActions}
      </td>
    </tr>`;
        }
      )
      .join("");
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="7">Fehler: ${error.message}</td></tr>`;
  }
}

async function renderFirstTeam() {
  const container = document.getElementById("first-team-list");
  try {
    const players = await window.wsch.getFirstTeam(state.activeClubId);
    const loanMap = await getLoanMap();
    if (!players || players.length === 0) {
      container.innerHTML = '<div class="formation-empty">Keine Spieler in der Ersten Mannschaft</div>';
      return;
    }
    const groups = groupPlayersByPosition(players, state.formationFirstTeam);
    container.innerHTML =
      buildFormationSelector("first", state.formationFirstTeam) +
      buildFormationHTML(groups, state.formationFirstTeam, "Erste Mannschaft", "first", loanMap);
  } catch (error) {
    container.innerHTML = `<div class="formation-empty">Fehler: ${error.message}</div>`;
  }
}

async function renderYouthTeam() {
  const container = document.getElementById("youth-team-list");
  try {
    const players = await window.wsch.getYouthTeam(state.activeClubId);
    const loanMap = await getLoanMap();
    if (!players || players.length === 0) {
      container.innerHTML = '<div class="formation-empty">Keine Spieler in der Jugendmannschaft</div>';
      return;
    }
    const groups = groupPlayersByPosition(players, state.formationYouthTeam);
    container.innerHTML =
      buildFormationSelector("youth", state.formationYouthTeam) +
      buildFormationHTML(groups, state.formationYouthTeam, "Jugendmannschaft", "youth", loanMap);
  } catch (error) {
    container.innerHTML = `<div class="formation-empty">Fehler: ${error.message}</div>`;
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
// CLUB AUTOCOMPLETE
// ============================================================================

async function loadTeamCache() {
  if (teamCache.length > 0) return; // already loaded
  try {
    const teams = await window.wsch.getAllTeams();
    teamCache = teams.map((t) => ({ name: t.name, country: t.country }));
  } catch (err) {
    console.error("Fehler beim Laden der Teams:", err);
    teamCache = [];
  }
}

function initClubAutocomplete() {
  const input = document.getElementById("new-club-name");
  const list = document.getElementById("club-autocomplete-list");
  const countryInput = document.getElementById("new-club-country");
  let activeIndex = -1;

  if (!input || !list) return;

  function filterClubs(query) {
    const q = query.toLowerCase().trim();
    if (!q) return teamCache;
    return teamCache.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q)
    );
  }

  function renderList(items) {
    list.innerHTML = "";
    activeIndex = -1;

    if (items.length === 0) {
      list.innerHTML = '<li class="no-results">Kein Verein gefunden</li>';
      list.classList.add("is-visible");
      return;
    }

    items.forEach((club, i) => {
      const li = document.createElement("li");
      li.innerHTML = `<span>${club.name}</span><span class="club-country">${club.country}</span>`;
      li.addEventListener("mousedown", (e) => {
        e.preventDefault();
        selectClub(club);
      });
      li.addEventListener("mouseenter", () => {
        setActive(i);
      });
      list.appendChild(li);
    });

    list.classList.add("is-visible");
  }

  function setActive(index) {
    const items = list.querySelectorAll("li:not(.no-results)");
    items.forEach((li) => li.classList.remove("is-active"));
    if (index >= 0 && index < items.length) {
      items[index].classList.add("is-active");
      activeIndex = index;
    }
  }

  function selectClub(club) {
    input.value = club.name;
    countryInput.value = club.country;
    list.classList.remove("is-visible");
    activeIndex = -1;
  }

  function hideList() {
    // Delay to allow mousedown on list items to fire first
    setTimeout(() => {
      list.classList.remove("is-visible");
      activeIndex = -1;
    }, 150);
  }

  input.addEventListener("focus", async () => {
    await loadTeamCache();
    const items = filterClubs(input.value);
    renderList(items);
  });

  input.addEventListener("input", async () => {
    await loadTeamCache();
    const items = filterClubs(input.value);
    renderList(items);
  });

  input.addEventListener("keydown", (e) => {
    const items = list.querySelectorAll("li:not(.no-results)");

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!list.classList.contains("is-visible")) {
        loadTeamCache().then(() => {
          const items2 = filterClubs(input.value);
          renderList(items2);
          setActive(0);
        });
      } else {
        const next = Math.min(activeIndex + 1, items.length - 1);
        setActive(next);
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = Math.max(activeIndex - 1, 0);
      setActive(prev);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (activeIndex >= 0 && activeIndex < items.length) {
        const club = filterClubs(input.value)[activeIndex];
        if (club) selectClub(club);
      }
      return;
    }

    if (e.key === "Escape") {
      list.classList.remove("is-visible");
      activeIndex = -1;
      return;
    }
  });

  input.addEventListener("blur", hideList);

  // Close list when clicking outside
  document.addEventListener("click", (e) => {
    if (!input.parentElement.contains(e.target)) {
      list.classList.remove("is-visible");
    }
  });
}

async function deleteClub() {
  if (!state.activeClubId) {
    setStatus("Kein Verein ausgewählt", "error");
    return;
  }

  const club = state.clubs.find((c) => c.id === state.activeClubId);
  const clubName = club ? club.name : "diesen Verein";

  if (!confirm(`ACHTUNG: "${clubName}" als Mandant auflösen?\n\nDer Vereinsslot wird freigegeben. Spieler, Spiele und Statistiken bleiben in der Datenbank erhalten.`)) {
    return;
  }

  if (!confirm("Wirklich endgültig auflösen?")) {
    return;
  }

  try {
    setStatus("Verein wird aufgelöst...");
    await window.wsch.deleteClub(state.activeClubId);

    // Remove from local state
    state.clubs = state.clubs.filter((c) => c.id !== state.activeClubId);
    state.players = [];
    state.seasons = [];
    state.games = [];

    // Switch to remaining club or clear
    if (state.clubs.length > 0) {
      state.activeClubId = state.clubs[0].id;
      await loadClubData();
    } else {
      state.activeClubId = null;
      document.getElementById("club-name-input").value = "";
      document.getElementById("account-balance-input").value = "";
    }

    renderClubSelector();
    renderAllTabs();
    setStatus("Verein aufgelöst – Slot wieder frei", "success");
  } catch (err) {
    setStatus(`Fehler beim Auflösen: ${err.message}`, "error");
  }
}

// ============================================================================
// ANALYTICS & PROMOTIONS
// ============================================================================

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

function refreshCurrentTab() {
  const activeTab = document.querySelector(".tab-section.is-active");
  if (!activeTab) return;
  const tabId = activeTab.id;
  if (tabId === "first-team") renderFirstTeam();
  else if (tabId === "youth-team") renderYouthTeam();
  else if (tabId === "add-player") renderPlayersList();
  else if (tabId === "promotion") renderPromotionCandidates();
  else if (tabId.startsWith("projection-")) {
    const idx = parseInt(tabId.replace("projection-", "")) - 1;
    if (idx >= 0 && idx < 4) renderProjection(idx, tabId + "-content");
  }
  else if (tabId === "financial") renderFinancialSummary();
  else if (tabId === "season") renderSeasonGames();
  else if (tabId === "youth-season") renderYouthSeasonGames();
  else if (tabId === "scouting") renderScouting();
}

// ============================================================================
// BOOTSTRAP & EVENT LISTENERS
// ============================================================================

async function initApp() {
  try {
    populatePositionSelects();
    await loadClubs();

    // Tab navigation – triggers re-render on switch
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tabName = btn.dataset.tab;
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("is-active"));
        document.querySelectorAll(".tab-section").forEach((s) => s.classList.remove("is-active"));
        btn.classList.add("is-active");
        document.getElementById(tabName).classList.add("is-active");

        // Sync balance: Konfiguration → Kontoprognose (first time or if not manually changed)
        if (tabName === "projection-account") {
          const configBalance = document.getElementById("account-balance-input");
          const projBalance = document.getElementById("proj-current-balance");
          if (configBalance && projBalance && projBalance.dataset.userEdited !== "true") {
            projBalance.value = configBalance.value;
            projBalance.dataset.autoFilled = "true";
          }
        }

        refreshCurrentTab();
      });
    });

    // Formation selector delegation
    document.addEventListener("change", (e) => {
      if (!e.target.matches("[data-fs]")) return;
      const prefix = e.target.dataset.fs;
      const part = e.target.dataset.fsPart;
      const value = e.target.value;
      setStatus(`Formation change: ${prefix}.${part}=${value}`, "ok");
      const keyMap = { first: "formationFirstTeam", youth: "formationYouthTeam" };
      const stateKey = keyMap[prefix];
      if (stateKey) {
        const currentKey = state[stateKey];
        const parts = currentKey.split("-");
        const partIdx = { def: 0, dm: 1, cm: 2, om: 3, att: 4 }[part];
        if (partIdx === undefined) return;
        parts[partIdx] = value;
        state[stateKey] = parts.join("-");
        if (prefix === "first") renderFirstTeam();
        else if (prefix === "youth") renderYouthTeam();
        saveFormationsToDb();
        return;
      }

      // Per-season projection: prefix = "proj-0-first", "proj-1-youth", etc.
      const projMatch = prefix.match(/^proj-(\d)-(first|youth)$/);
      if (projMatch) {
        const seasonIdx = parseInt(projMatch[1]);
        const team = projMatch[2];
        if (seasonIdx >= 0 && seasonIdx < 4) {
          const proj = state.formationProjection[seasonIdx];
          if (!proj) return;
          const currentKey = proj[team];
          const parts = currentKey.split("-");
          const partIdx = { def: 0, dm: 1, cm: 2, om: 3, att: 4 }[part];
          if (partIdx === undefined) return;
          parts[partIdx] = value;
          proj[team] = parts.join("-");
          setStatus(`Formation: ${team} S${seasonIdx+1} → ${proj[team]}`, "success");
          refreshCurrentTab();
          saveFormationsToDb();
        }
        return;
      }
    });

    // Club selector
    document.getElementById("club-select").addEventListener("change", (e) => switchClub(e.target.value));
    document.getElementById("club-create-btn").addEventListener("click", () => openModal("club-modal"));

    // Settings
    document.getElementById("save-settings-btn").addEventListener("click", saveSettings);
    document.getElementById("add-player-btn").addEventListener("click", addPlayer);

    // Modals
    document.querySelectorAll(".modal-close").forEach((btn) => {
      btn.addEventListener("click", (e) => closeModal(e.target.closest(".modal").id));
    });
    document.getElementById("modal-cancel-btn").addEventListener("click", () => closeModal("player-modal"));
    document.getElementById("modal-save-btn").addEventListener("click", savePlayerChanges);
    document.getElementById("cancel-club-btn").addEventListener("click", () => closeModal("club-modal"));
    document.getElementById("create-club-btn").addEventListener("click", createClub);
    initClubAutocomplete();
    // Delete club
    document.getElementById("delete-club-btn").addEventListener("click", deleteClub);

    // Sync Kontoprognose balance → Konfiguration when manually changed
    const projBalanceInput = document.getElementById("proj-current-balance");
    if (projBalanceInput) {
      projBalanceInput.addEventListener("input", () => {
        projBalanceInput.dataset.userEdited = "true"; // user edited manually – don't auto-overwrite
        const configBalance = document.getElementById("account-balance-input");
        if (configBalance) {
          configBalance.value = projBalanceInput.value;
        }
      });
    }

    // Format all money inputs: raw on focus, formatted on blur
    document.addEventListener("focusin", (e) => {
      if (e.target.classList.contains("money-input")) {
        e.target.value = String(parseCurrency(e.target.value));
      }
    });
    document.addEventListener("focusout", (e) => {
      if (e.target.classList.contains("money-input")) {
        e.target.value = formatInputNumber(parseCurrency(e.target.value));
      }
    });

    document.getElementById("sell-confirm-btn").addEventListener("click", confirmSell);
    document.getElementById("sell-cancel-btn").addEventListener("click", cancelSell);
    document.getElementById("sell-price-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") confirmSell();
    });
    document.getElementById("loan-out-confirm-btn").addEventListener("click", confirmLoanOut);
    document.getElementById("loan-out-cancel-btn").addEventListener("click", cancelLoanOut);

    // Season games
    document.getElementById("season-add-game-btn").addEventListener("click", () => addSeasonGame(state.activeClubId, "season-game-date", "season-game-type", "season-game-competition", "season-game-opponent", "season-games-list"));
    document.getElementById("youth-add-game-btn").addEventListener("click", () => addSeasonGame(state.activeClubId, "youth-game-date", "youth-game-type", "youth-game-competition", "youth-game-opponent", "youth-games-list"));
    document.getElementById("season-upload-btn").addEventListener("click", () => setStatus("Spielplan-Upload (Parser folgt)", "ok"));

    // Game stats modal
    document.getElementById("game-stats-save-btn").addEventListener("click", saveGameStats);
    document.getElementById("game-stats-cancel-btn").addEventListener("click", () => { closeModal("game-stats-modal"); pendingGameStatsGameId = null; });

    // Retro transfer
    document.getElementById("retro-transfer-save-btn").addEventListener("click", saveRetroTransfer);
    document.getElementById("retro-transfer-cancel-btn").addEventListener("click", () => closeModal("retro-transfer-modal"));
    document.getElementById("retro-transfer-btn").addEventListener("click", openRetroTransfer);

    setStatus("App bereit", "success");
  } catch (error) {
    setStatus(`Fehler beim Initialisieren: ${error.message}`, "error");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initApp();
  setTimeout(() => {
    const calcBtn = document.getElementById("calc-projection-btn");
    if (calcBtn) calcBtn.addEventListener("click", calculateAccountProjection);
  }, 100);
});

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
        <span class="promotion-countdown">${c.monthsAtClub < 6 ? "~" + (6 - c.monthsAtClub) + " Monate" : "Bereit!"}</span>
      </div>
    `
      )
      .join("");
  } catch (error) {
    container.innerHTML = `<p>Fehler: ${error.message}</p>`;
  }
}

function getProjectionSeasonStart(index) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  let half = currentMonth < 6 ? 2 : 1;
  let year = half === 1 ? currentYear + 1 : currentYear;
  for (let i = 0; i < index; i++) {
    if (half === 1) { half = 2; } else { half = 1; year++; }
  }
  const month = half === 1 ? 0 : 6;
  const d = new Date(year, month, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function getLoanMap() {
  const map = new Map();
  if (!state.activeClubId) return map;
  try {
    const loans = await window.wsch.getLoansByClub(state.activeClubId);
    loans.forEach((l) => map.set(l.playerId, l));
  } catch (_) {}
  return map;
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

    const firstTeamPlayers = await window.wsch.getFirstTeam(state.activeClubId);
    const youthTeamPlayers = await window.wsch.getYouthTeam(state.activeClubId);

    // Get loans and compute season boundary for this projection
    let loans = [];
    try { loans = await window.wsch.getLoansByClub(state.activeClubId); } catch (_) {}
    const seasonStart = getProjectionSeasonStart(seasonIndex);

    // Remove loaned-in players whose loan expires before this season starts
    // Track cumulatively: only show NEWLY expired loans as "Abgänge" this season
    const cumulExpiredLoanInIds = new Set();
    const prevExpiredLoanInIds = new Set();
    if (seasonIndex > 0) {
      const prevSeasonStart = getProjectionSeasonStart(0);
      loans.filter((l) => l.loanType === "in" && l.endDate < prevSeasonStart)
        .forEach((l) => prevExpiredLoanInIds.add(l.playerId));
    }
    const allExpiredLoanPlayers = loans.filter((l) => l.loanType === "in" && l.endDate < seasonStart);
    const expiredLoanInIds = new Set(allExpiredLoanPlayers.map((l) => l.playerId));
    const newExpiredLoanPlayers = allExpiredLoanPlayers.filter((l) => !prevExpiredLoanInIds.has(l.playerId));
    const firstTeamPlayersFiltered = firstTeamPlayers.filter((p) => !expiredLoanInIds.has(p.id));
    const youthTeamPlayersFiltered = youthTeamPlayers.filter((p) => !expiredLoanInIds.has(p.id));

    const promotedIds = new Set(projection.promotions.map(p => p.playerId));
    const promotedPlayers = youthTeamPlayersFiltered.filter(p => promotedIds.has(p.id));

    // Only show NEW promotions this season in the list
    const prevPromotedIds = new Set();
    if (seasonIndex > 0) {
      for (let i = 0; i < seasonIndex; i++) {
        const prevProj = projections[i];
        if (prevProj) {
          prevProj.promotions.forEach(p => prevPromotedIds.add(p.playerId));
        }
      }
    }
    const newPromotedPlayers = promotedPlayers.filter(p => !prevPromotedIds.has(p.id));
    const futureFirstTeam = [...firstTeamPlayersFiltered, ...promotedPlayers];
    const futureYouthTeam = youthTeamPlayersFiltered.filter(p => !promotedIds.has(p.id));

    // Build loan map for coloring. For returning loan-out players in +1: mark green.
    // Also add returning players to future teams (they were excluded by loan filter)
    const renderLoanMap = new Map();
    const returningPlayers = [];
    for (const l of loans) {
      if (l.loanType === "in" && l.endDate >= seasonStart) {
        renderLoanMap.set(l.playerId, { loanType: "in", endDate: l.endDate });
      }
      if (l.loanType === "out" && l.endDate < seasonStart && seasonIndex === 0) {
        renderLoanMap.set(l.playerId, { loanType: "return", endDate: l.endDate });
        // Find the full player object from state.players (includes age, positions)
        const fullPlayer = state.players.find((p) => p.id === l.playerId);
        if (fullPlayer) returningPlayers.push(fullPlayer);
      }
    }

    // Add returning players to futureFirstTeam (or youth, depending on age)
    // They reappear where they would naturally belong
    const proj = state.formationProjection[seasonIndex];
    const firstKey = proj.first;
    const youthKey = proj.youth;

    // Add returning players to the right team based on age/market criteria
    const returningFirstTeam = [];
    const returningYouthTeam = [];
    for (const p of returningPlayers) {
      if (p.age >= 22 || p.marketValue >= 5000000) {
        returningFirstTeam.push(p);
      } else {
        returningYouthTeam.push(p);
      }
    }

    // Mark promoted youth players in green
    for (const p of promotedPlayers) {
      renderLoanMap.set(p.id, { loanType: "promoted" });
    }

    const firstGroups = groupPlayersByPosition([...futureFirstTeam, ...returningFirstTeam], firstKey);
    const youthGroups = groupPlayersByPosition([...futureYouthTeam, ...returningYouthTeam], youthKey);

    const projFirstPrefix = "proj-" + seasonIndex + "-first";
    const projYouthPrefix = "proj-" + seasonIndex + "-youth";

    container.innerHTML = `
      <h3>Saison ${projection.season}</h3>
      <div class="formation-dual">
        <div class="formation-col">
          <h4>Erste Mannschaft ${projection.newCount > 0 ? `<span class="promo-badge">+${projection.newCount} Aufsteiger</span>` : ""}</h4>
          ${buildFormationSelector(projFirstPrefix, firstKey)}
          ${buildFormationHTML(firstGroups, firstKey, "Erste Mannschaft", "", renderLoanMap)}
          ${newPromotedPlayers.length > 0 ? `<div class="promoted-list"><strong>Aufsteiger:</strong> ${newPromotedPlayers.map(p => `${p.firstName} ${p.lastName}`).join(", ")}</div>` : ""}
          ${returningPlayers.length > 0 ? `<div class="promoted-list" style="background:#d4f5d4;border-color:#2d7e3b;"><strong>Rückkehrer aus Leihe:</strong> ${returningPlayers.map(p => `${p.firstName} ${p.lastName}`).join(", ")}</div>` : ""}
          ${newExpiredLoanPlayers.length > 0 ? `<div class="promoted-list" style="background:#fde2e2;border-color:#c94141;"><strong>Abgänge (Leih-Ende):</strong> ${newExpiredLoanPlayers.map(l => `${l.firstName} ${l.lastName}`).join(", ")}</div>` : ""}
        </div>
        <div class="formation-col">
          <h4>Jugendmannschaft</h4>
          ${buildFormationSelector(projYouthPrefix, youthKey)}
          ${buildFormationHTML(youthGroups, youthKey, "Jugendmannschaft", "", renderLoanMap)}
        </div>
      </div>`;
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
        <td>${r.playerNameHtml || r.playerName}</td>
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

function calculateAccountProjection() {
  const currentBalance = readMoneyInput("proj-current-balance");
  const youthHome = readMoneyInput("proj-youth-home");
  const youthAway = readMoneyInput("proj-youth-away");
  const firstHome = readMoneyInput("proj-first-home");
  const firstAway = readMoneyInput("proj-first-away");
  const targetBalance = readMoneyInput("proj-target-balance");
  const nextIsHome = document.getElementById("proj-next-home").checked;

  const deficit = targetBalance - currentBalance;
  const resultBox = document.getElementById("projection-result");

  if (deficit <= 0) {
    resultBox.innerHTML = `<strong>Ziel bereits erreicht!</strong> (Kontostand: ${formatCurrency(currentBalance)})`;
    resultBox.className = "result-box success";
    return;
  }

  // Per Spieltag: both youth + first team, same home/away
  const homeDay = youthHome + firstHome;
  const awayDay = youthAway + firstAway;

  if (homeDay + awayDay <= 0) {
    resultBox.innerHTML = "Keine Spieleinnahmen konfiguriert.";
    resultBox.className = "result-box error";
    return;
  }

  // Simulate game days until target reached
  let bal = currentBalance;
  let days = 0;
  const steps = [];
  while (bal < targetBalance && days < 100) {
    const isHome = nextIsHome ? (days % 2 === 0) : (days % 2 === 1);
    const dayRev = isHome ? homeDay : awayDay;
    bal += dayRev;
    steps.push({ day: days + 1, type: isHome ? "Heim" : "Auswärts", revenue: dayRev, balance: bal });
    days++;
  }

  let html = `<strong>Benötigt um ${formatCurrency(targetBalance)} zu erreichen:</strong><br><br>`;
  html += `Aktuell: ${formatCurrency(currentBalance)} | Fehlend: ${formatCurrency(deficit)}<br>`;
  html += `Pro Heim-Spieltag: ${formatCurrency(homeDay)} (Jugend ${formatCurrency(youthHome)} + Erste ${formatCurrency(firstHome)})<br>`;
  html += `Pro Auswärts-Spieltag: ${formatCurrency(awayDay)} (Jugend ${formatCurrency(youthAway)} + Erste ${formatCurrency(firstAway)})<br>`;
  html += `Start: ${nextIsHome ? "Heim" : "Auswärts"}<br><br>`;

  html += `<strong>${days} Spieltage nötig:</strong><br>`;
  for (const s of steps) {
    html += `Spieltag ${s.day} (${s.type}): +${formatCurrency(s.revenue)} → ${formatCurrency(s.balance)}<br>`;
  }

  resultBox.innerHTML = html;
  resultBox.className = "result-box";
}

// ============================================================================
// SEASON GAMES
// ============================================================================

async function renderSeasonGames() {
  if (!state.activeClubId) return;
  await renderGamesForTarget("season-games-list", "season-game-date", "season-game-type", "season-game-competition", "season-game-opponent", state.activeClubId);
}

async function renderYouthSeasonGames() {
  if (!state.activeClubId) return;
  await renderGamesForTarget("youth-games-list", "youth-game-date", "youth-game-type", "youth-game-competition", "youth-game-opponent", state.activeClubId);
}

async function renderGamesForTarget(listId, dateId, typeId, compId, oppId, clubId) {
  const tbody = document.getElementById(listId);
  try {
    const games = await window.wsch.getGamesByClub(clubId);
    if (games.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5">Keine Spiele.</td></tr>';
      return;
    }
    tbody.innerHTML = games.map((g) => `
      <tr>
        <td>${formatDate(g.gameDate)}</td>
        <td>${g.competition || "—"}</td>
        <td>${g.gameType === "home" ? "🏠 Heim" : "✈ Auswärts"}</td>
        <td>${g.opponentName || "—"}</td>
        <td><button class="btn-small" onclick="openGameStats('${g.id}')">Stats</button></td>
        <td><button class="btn-small btn-danger" onclick="deleteSeasonGame('${g.id}', '${listId}')">Löschen</button></td>
      </tr>`).join("");
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5">Fehler: ${err.message}</td></tr>`;
  }
}

async function addSeasonGame(clubId, dateId, typeId, compId, oppId, listId) {
  const date = document.getElementById(dateId).value;
  const type = document.getElementById(typeId).value;
  const competition = document.getElementById(compId).value;
  const opp = document.getElementById(oppId).value.trim();
  if (!date) { setStatus("Datum erforderlich", "error"); return; }
  try {
    const season = await window.wsch.getOrCreateSeason(clubId);
    await window.wsch.createGame({ clubId, gameDate: date, gameType: type, seasonId: season.id, opponentName: opp, competition });
    document.getElementById(dateId).value = "";
    document.getElementById(oppId).value = "";
    await renderGamesForTarget(listId, dateId, typeId, compId, oppId, clubId);
    setStatus("Spiel hinzugefügt", "success");
  } catch (err) { setStatus(`Fehler: ${err.message}`, "error"); }
}

async function openGameStats(gameId) {
  const stats = await window.wsch.getGameStatsWithNames(gameId);
  const players = state.players;
  const body = document.getElementById("game-stats-body");
  body.innerHTML = `
    <div class="players-list" style="max-height:400px;overflow-y:auto;">
      <table class="players-table"><thead><tr><th>Spieler</th><th>Rating</th><th>Tore</th><th>Assists</th><th>Einw.</th><th>Ausw.</th></tr></thead><tbody>
      ${players.map((p) => {
        const stat = stats.find((s) => s.playerId === p.id) || {};
        return `<tr>
          <td>${p.firstName} ${p.lastName}</td>
          <td><input type="number" class="stat-rating" data-pid="${p.id}" value="${stat.rating || ''}" min="0" max="10" step="0.1" style="width:60px;"/></td>
          <td><input type="number" class="stat-goals" data-pid="${p.id}" value="${stat.goals || 0}" min="0" style="width:50px;"/></td>
          <td><input type="number" class="stat-assists" data-pid="${p.id}" value="${stat.assists || 0}" min="0" style="width:50px;"/></td>
          <td><input type="number" class="stat-in" data-pid="${p.id}" value="${stat.substitutionIn || ''}" min="1" style="width:50px;"/></td>
          <td><input type="number" class="stat-out" data-pid="${p.id}" value="${stat.substitutionOut || ''}" min="1" style="width:50px;"/></td>
        </tr>`;
      }).join("")}
      </tbody></table>
    </div>`;
  document.getElementById("game-stats-title").textContent = "Spielstatistiken";
  pendingGameStatsGameId = gameId;
  openModal("game-stats-modal");
}

async function saveGameStats() {
  const gameId = pendingGameStatsGameId;
  if (!gameId) return;
  const ratings = document.querySelectorAll(".stat-rating");
  for (const el of ratings) {
    const pid = el.dataset.pid;
    const rating = el.value ? Number(el.value) : null;
    const goals = Number(document.querySelector(`.stat-goals[data-pid="${pid}"]`).value) || 0;
    const assists = Number(document.querySelector(`.stat-assists[data-pid="${pid}"]`).value) || 0;
    const subIn = document.querySelector(`.stat-in[data-pid="${pid}"]`).value ? Number(document.querySelector(`.stat-in[data-pid="${pid}"]`).value) : null;
    const subOut = document.querySelector(`.stat-out[data-pid="${pid}"]`).value ? Number(document.querySelector(`.stat-out[data-pid="${pid}"]`).value) : null;
    if (rating || goals || assists) {
      await window.wsch.addGameStat({ playerId: pid, gameId, rating, goals, assists, substitutionIn: subIn, substitutionOut: subOut });
    }
  }
  closeModal("game-stats-modal");
  pendingGameStatsGameId = null;
  setStatus("Statistiken gespeichert", "success");
}

async function deleteSeasonGame(gameId, listId) {
  if (!confirm("Spiel inkl. Statistiken löschen?")) return;
  await window.wsch.deleteGame(gameId);
  setStatus("Spiel gelöscht", "success");
  if (listId === "season-games-list") renderSeasonGames();
  else renderYouthSeasonGames();
}

// ============================================================================
// SCOUTING
// ============================================================================

async function renderScouting() {
  if (!state.activeClubId) return;
  const tbody = document.getElementById("scouting-list");
  try {
    const stats = await window.wsch.getScoutingStats(state.activeClubId);
    if (stats.length === 0) { tbody.innerHTML = '<tr><td colspan="7">Keine Daten.</td></tr>'; return; }
    tbody.innerHTML = stats.map((s) => `
      <tr>
        <td>${s.firstName} ${s.lastName}</td>
        <td>${s.mainPosition1 || "?"}</td>
        <td>${s.games || 0}</td>
        <td>${s.totalGoals || 0}</td>
        <td>${s.totalAssists || 0}</td>
        <td>${s.avgRating || "—"}</td>
        <td>${formatCurrency(s.marketValue)}</td>
      </tr>`).join("");
  } catch (err) { tbody.innerHTML = `<tr><td colspan="7">Fehler: ${err.message}</td></tr>`; }
}

// ============================================================================
// RETRO TRANSFER
// ============================================================================

let pendingRetroTransferClubId = null;

function openRetroTransfer() {
  pendingRetroTransferClubId = state.activeClubId;
  openModal("retro-transfer-modal");
}

async function saveRetroTransfer() {
  const playerName = document.getElementById("retro-player-name").value.trim();
  const transferType = document.getElementById("retro-transfer-type").value;
  const price = readMoneyInput("retro-transfer-price");
  const transferDate = document.getElementById("retro-transfer-date").value;
  if (!playerName || !price || !transferDate) { setStatus("Alle Felder ausfüllen", "error"); return; }
  try {
    await window.wsch.addRetroTransfer({ clubId: pendingRetroTransferClubId, transferType, price, transferDate, playerName });
    closeModal("retro-transfer-modal");
    document.getElementById("retro-player-name").value = "";
    document.getElementById("retro-transfer-price").value = "";
    document.getElementById("retro-transfer-date").value = "";
    setStatus("Transfer nachgetragen", "success");
    renderFinancialSummary();
  } catch (err) { setStatus(`Fehler: ${err.message}`, "error"); }
}

// ============================================================================
// LOANS
// ============================================================================

function showLoanOutDate(playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return;

  pendingLoanOutPlayerId = playerId;
  document.getElementById("loan-out-player-name").textContent = `${player.firstName} ${player.lastName}`;
  document.getElementById("loan-out-end-date").value = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
  openModal("loan-out-modal");
}

async function confirmLoanOut() {
  const playerId = pendingLoanOutPlayerId;
  const endDate = document.getElementById("loan-out-end-date").value;
  if (!playerId || !endDate) return;
  closeModal("loan-out-modal");
  pendingLoanOutPlayerId = null;
  await loanPlayerOut(playerId, endDate);
}

function cancelLoanOut() {
  pendingLoanOutPlayerId = null;
  closeModal("loan-out-modal");
}

async function loanPlayerOut(playerId, endDate) {
  if (!state.activeClubId) return;

  try {
    await window.wsch.loanPlayerOut({
      playerId,
      clubId: state.activeClubId,
      endDate,
    });

    await loadClubData();
    renderAllTabs();
    setStatus("Spieler verliehen", "success");
  } catch (err) {
    setStatus(`Fehler: ${err.message}`, "error");
  }
}

async function endLoan(loanId) {
  if (!confirm("Leihe beenden? Der Spieler verschwindet aus dem Kader.")) return;
  try {
    await window.wsch.endLoan(loanId);
    await loadClubData();
    renderAllTabs();
    renderPlayersList();
    setStatus("Leihe beendet", "success");
  } catch (err) {
    setStatus(`Fehler: ${err.message}`, "error");
  }
}

async function recallLoan(loanId) {
  if (!confirm("Spieler zurückberufen?")) return;
  try {
    await window.wsch.recallLoan(loanId);
    await loadClubData();
    renderAllTabs();
    renderPlayersList();
    setStatus("Spieler zurückberufen", "success");
  } catch (err) {
    setStatus(`Fehler: ${err.message}`, "error");
  }
}
