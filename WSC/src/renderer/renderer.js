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
    // Also load ALL players for DB-wide search (used in player-match-modal)
    try {
      const allPlayers = await window.wsch.getAllPlayers();
      // Merge without duplicates
      const existingIds = new Set(state.players.map(p => p.id));
      for (const ap of allPlayers) {
        if (!existingIds.has(ap.id) && !ap.deletedAt) {
          state.players.push(ap);
        }
      }
    } catch (_) { /* ignore */ }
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

  // Gather nationality IDs
  const nat1Id = document.getElementById("player-nat-1-id")?.value || null;
  const nat2Id = document.getElementById("player-nat-2-id")?.value || null;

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
    // Save nationalities for the created player
    const natIds = [nat1Id, nat2Id].filter(Boolean);
    if (natIds.length > 0 && newPlayer) {
      try { await window.wsch.setPlayerNationalities({ playerId: newPlayer.id, countryIds: natIds }); } catch (_) {}
    }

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

  // Fetch nationalities
  let nats = [];
  try { nats = await window.wsch.getPlayerNationalities(playerId); } catch (_) { /* ignore */ }
  const nat1 = nats.length > 0 ? nats[0] : null;
  const nat2 = nats.length > 1 ? nats[1] : null;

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
        <label>Staatszugehörigkeit 1:</label>
        <div class="autocomplete-wrapper">
          <input type="text" id="edit-nat-1" placeholder="Land suchen…" autocomplete="off"
            value="${escapeHtml(nat1 ? nat1.iso3 + ' ' + nat1.nameDe : '')}"
            oninput="searchCountry('edit-nat-1')" onfocus="searchCountry('edit-nat-1')" />
          <ul class="autocomplete-list" id="edit-nat-1-list"></ul>
        </div>
        <input type="hidden" id="edit-nat-1-id" value="${nat1 ? nat1.countryId : ''}" />
      </div>
      <div class="form-group">
        <label>Staatszugehörigkeit 2 (optional):</label>
        <div class="autocomplete-wrapper">
          <input type="text" id="edit-nat-2" placeholder="Land suchen…" autocomplete="off"
            value="${escapeHtml(nat2 ? nat2.iso3 + ' ' + nat2.nameDe : '')}"
            oninput="searchCountry('edit-nat-2')" onfocus="searchCountry('edit-nat-2')" />
          <ul class="autocomplete-list" id="edit-nat-2-list"></ul>
        </div>
        <input type="hidden" id="edit-nat-2-id" value="${nat2 ? nat2.countryId : ''}" />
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
    const nat1Id = document.getElementById("edit-nat-1-id")?.value || null;
    const nat2Id = document.getElementById("edit-nat-2-id")?.value || null;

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

    // Save nationalities
    const natIds = [nat1Id, nat2Id].filter(Boolean);
    if (natIds.length > 0) {
      try { await window.wsch.setPlayerNationalities({ playerId: currentEditingPlayer.id, countryIds: natIds }); } catch (_) { /* ignore */ }
    }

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
      .filter((p) => !p.deletedAt && p.clubId === state.activeClubId)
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

    // Schedule import (in Saison tab)
    document.getElementById("season-parse-btn").addEventListener("click", parseSeasonSchedule);
    document.getElementById("season-import-btn").addEventListener("click", importSeasonMatches);
    // Schedule import (in Jugendsaison tab)
    document.getElementById("youth-parse-btn").addEventListener("click", parseYouthSchedule);
    document.getElementById("youth-import-btn").addEventListener("click", importYouthMatches);

    // Game stats modal
    document.getElementById("game-stats-save-btn").addEventListener("click", saveGameStats);
    document.getElementById("game-stats-cancel-btn").addEventListener("click", () => { closeModal("game-stats-modal"); pendingGameStatsGameId = null; });

    // Enhanced match stats modal (2-stage)
    document.getElementById("match-stats-next-btn").addEventListener("click", parseStatsAndShowStage2);
    document.getElementById("match-stats-save-btn").addEventListener("click", saveMatchStats);
    document.getElementById("match-stats-cancel-btn").addEventListener("click", () => { closeModal("match-stats-modal"); pendingMatchStatsGameId = null; });
    document.getElementById("match-stats-cancel2-btn").addEventListener("click", () => { closeModal("match-stats-modal"); pendingMatchStatsGameId = null; });

    // Player match modal
    document.getElementById("player-match-confirm-btn").addEventListener("click", confirmPlayerMatchForStats);
    document.getElementById("player-match-cancel-btn").addEventListener("click", () => closeModal("player-match-modal"));

    // Retro transfer
    document.getElementById("retro-transfer-save-btn").addEventListener("click", saveRetroTransfer);
    document.getElementById("retro-transfer-cancel-btn").addEventListener("click", () => closeModal("retro-transfer-modal"));
    document.getElementById("retro-transfer-btn").addEventListener("click", openRetroTransfer);

    // Game result modal
    document.getElementById("game-result-confirm-btn").addEventListener("click", confirmGameResult);
    document.getElementById("game-result-cancel-btn").addEventListener("click", () => closeModal("game-result-modal"));
    document.getElementById("game-result-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") confirmGameResult();
    });

    // Scouting filter
    document.getElementById("scouting-filter-btn").addEventListener("click", renderScouting);
    // Populate scouting position filter
    const scoutingPos = document.getElementById("scouting-pos-filter");
    if (scoutingPos) {
      scoutingPos.innerHTML = '<option value="">- Position wählen -</option>' + POSITIONS.map(p => `<option value="${p}">${p}</option>`).join("");
    }

    setStatus("App bereit", "success");

    // Load and display the current DB path
    try {
      const dbPath = await window.wsch.getDbPath();
      const dbPathInput = document.getElementById("config-db-path");
      if (dbPathInput) dbPathInput.value = dbPath || "";
    } catch (_) {}

    // DB path change button
    document.getElementById("config-change-db-path-btn")?.addEventListener("click", async () => {
      const { dialog } = require("@electron/remote") || {};
      // Fallback: use a simple prompt
      const newPath = prompt("Neuer Datenbank-Pfad (kompletter Pfad inkl. Dateiname):", document.getElementById("config-db-path")?.value || "");
      if (!newPath || !newPath.trim()) return;
      try {
        const result = await window.wsch.setDbPath(newPath.trim());
        if (result.success) {
          document.getElementById("config-db-path").value = newPath.trim();
          document.getElementById("config-db-path-info").textContent = "Pfad gespeichert. Bitte App neu starten.";
          setStatus("DB-Pfad geändert — App neu starten", "success");
        } else {
          setStatus("Fehler: " + result.error, "error");
        }
      } catch (err) {
        setStatus("Fehler: " + err.message, "error");
      }
    });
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

    // Mark promoted youth players in green — ONLY new promotions this season
    for (const p of newPromotedPlayers) {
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
  const isYouth = listId === "youth-games-list";
  try {
    const games = await window.wsch.getGamesByClub(clubId, isYouth ? "youth" : "first");
    if (games.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8">Keine Spiele.</td></tr>';
      return;
    }

    // Competition options for the dropdown
    const compOptions = isYouth
      ? ["Jugendliga 1","Jugendliga 2","Jugendliga 3","Jugendliga 4","Jugendliga 5","Jugendliga 6","Jugendcup"]
      : ["Meisterschaft","Cup","Ligacup","Europapokal-Quali","Champions League","Europa League","European Conference League"];

    tbody.innerHTML = games.map((g) => {
      const hasResult = g.resultHome != null && g.resultAway != null;
      const resultText = hasResult
        ? `${g.resultHome}:${g.resultAway}`
        : "—";
      const ourGoals = g.gameType === "home" ? g.resultHome : g.resultAway;
      const oppGoals = g.gameType === "home" ? g.resultAway : g.resultHome;
      const resultColor = hasResult
        ? (ourGoals > oppGoals ? ' style="color:var(--success);font-weight:bold;"' :
           ourGoals < oppGoals ? ' style="color:var(--danger);font-weight:bold;"' : '')
        : '';

      // Build competition select options
      const currentComp = g.competition || (isYouth ? "Jugendliga 1" : "Meisterschaft");
      const compSelect = `<select
        class="game-comp-select"
        data-gameid="${g.id}"
        onchange="updateGameCompetition('${g.id}', this.value, '${listId}')"
        style="font-size:11px;padding:2px 4px;max-width:180px;"
        onclick="event.stopPropagation();"
      >${compOptions.map(c => `<option value="${c}" ${c === currentComp ? "selected" : ""}>${c}</option>`).join("")}</select>`;

      return `
      <tr>
        <td>${formatDate(g.gameDate)}</td>
        <td>${compSelect}</td>
        <td>${g.matchday || (g.gameType === "home" ? "Heim" : "Auswärts")}</td>
        <td>${g.opponentName || "—"}</td>
        <td${resultColor}>${resultText}</td>
        <td>${hasResult ? `<button class="btn-small" onclick="openMatchStats('${g.id}')">📊 Stats</button>` : `<button class="btn-small" onclick="addGameResult('${g.id}','${listId}')">📝 Ergebnis</button>`}</td>
        <td><button class="btn-small btn-danger" onclick="deleteSeasonGame('${g.id}', '${listId}')">🗑</button></td>
      </tr>`;
    }).join("");
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8">Fehler: ${err.message}</td></tr>`;
  }
}

/** Update a single game's competition via IPC */
async function updateGameCompetition(gameId, competition, listId) {
  try {
    await window.wsch.updateGameCompetition({ gameId, competition });
    setStatus("Wettbewerb aktualisiert", "success");
  } catch (err) {
    setStatus(`Fehler: ${err.message}`, "error");
    if (listId === "season-games-list") renderSeasonGames();
    else if (listId === "youth-games-list") renderYouthSeasonGames();
  }
}

/** Prompt for a game result, then open stats */
function addGameResult(gameId, listId) {
  window._pendingGameResult = { gameId, listId };
  document.getElementById("game-result-input").value = "";
  openModal("game-result-modal");
  setTimeout(() => document.getElementById("game-result-input").focus(), 100);
}

async function confirmGameResult() {
  const ctx = window._pendingGameResult;
  if (!ctx) return;
  const resultStr = document.getElementById("game-result-input").value.trim();
  if (!resultStr) return;
  const match = resultStr.match(/^(\d+)\s*:\s*(\d+)$/);
  if (!match) { setStatus("Ungültiges Format. Bsp: 3:1", "error"); return; }
  const resultHome = parseInt(match[1]);
  const resultAway = parseInt(match[2]);
  try {
    await window.wsch.updateGameResult({ gameId: ctx.gameId, resultHome, resultAway });
    setStatus(`Ergebnis ${resultHome}:${resultAway} gespeichert`, "success");
    closeModal("game-result-modal");
    if (ctx.listId === "season-games-list") await renderSeasonGames();
    else if (ctx.listId === "youth-games-list") await renderYouthSeasonGames();
    openMatchStats(ctx.gameId);
  } catch (err) {
    setStatus(`Fehler: ${err.message}`, "error");
  }
}

async function addSeasonGame(clubId, dateId, typeId, compId, oppId, listId) {
  const date = document.getElementById(dateId).value;
  const type = document.getElementById(typeId).value;
  const competition = document.getElementById(compId).value;
  const opp = document.getElementById(oppId).value.trim();
  const roundEl = document.getElementById(listId === "youth-games-list" ? "youth-game-round" : "season-game-round");
  const round = roundEl ? roundEl.value.trim() : "";
  if (!date) { setStatus("Datum erforderlich", "error"); return; }
  if (!opp) { setStatus("Gegner erforderlich", "error"); return; }
  try {
    const season = await window.wsch.getOrCreateSeason(clubId);

    // Look up opponent in teams DB
    let opponentTeamId = null;
    try {
      const teams = await window.wsch.getAllTeams();
      const match = teams.find(t => t.name.toLowerCase() === opp.toLowerCase());
      if (match) opponentTeamId = match.id;
    } catch (_) {}

    await window.wsch.createGame({
      clubId, gameDate: date, gameType: type, seasonId: season.id,
      opponentName: opp, competition, matchday: round || null,
      opponentTeamId, teamType: listId === "youth-games-list" ? "youth" : "first"
    });
    document.getElementById(dateId).value = "";
    document.getElementById(oppId).value = "";
    if (roundEl) roundEl.value = "";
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
  const posFilter = document.getElementById("scouting-pos-filter")?.value || "";
  const minGames = parseInt(document.getElementById("scouting-min-games")?.value) || 1;
  const minDuelPct = parseInt(document.getElementById("scouting-min-duel-pct")?.value) || 0;
  const minPassPct = parseInt(document.getElementById("scouting-min-pass-pct")?.value) || 0;

  if (!posFilter) { tbody.innerHTML = '<tr><td colspan="12">Bitte Position wählen.</td></tr>'; return; }

  try {
    const stats = await window.wsch.getScoutingStats({ clubId: state.activeClubId, position: posFilter, minGames });
    if (stats.length === 0) { tbody.innerHTML = '<tr><td colspan="12">Keine Daten.</td></tr>'; return; }

    // Compute percentages
    const enriched = stats.map(s => {
      const duelPct = (s.totalDuelsTotal > 0) ? Math.round((s.totalDuelsWon / s.totalDuelsTotal) * 100) : 0;
      const passPct = (s.totalPassesTotal > 0) ? Math.round((s.totalPassesOk / s.totalPassesTotal) * 100) : 0;
      return { ...s, duelPct, passPct };
    });

    // Filter by percentages
    const filtered = enriched.filter(s => s.duelPct >= minDuelPct && s.passPct >= minPassPct);

    // Sort by rating descending (nulls last)
    filtered.sort((a, b) => {
      if (a.avgRating == null && b.avgRating == null) return 0;
      if (a.avgRating == null) return 1;
      if (b.avgRating == null) return -1;
      return a.avgRating - b.avgRating; // lower note = better
    });

    // Sort ALL players by rating ascending (lower = better), nulls last
    filtered.sort((a, b) => {
      if (a.avgRating == null && b.avgRating == null) return 0;
      if (a.avgRating == null) return 1;
      if (b.avgRating == null) return -1;
      return a.avgRating - b.avgRating;
    });

    // Take top 15 overall (own + opponent mixed), sorted by rating
    let top15 = filtered.slice(0, 15);
    const top15Ids = new Set(top15.map(p => p.playerId));

    // Count own players already in top 15
    const ownInTop15 = top15.filter(p => p.clubId === state.activeClubId).length;

    // Build display: top 15 first, then append missing own players if needed
    const display = [...top15];
    if (ownInTop15 < 2) {
      const need = 2 - ownInTop15;
      // First try from filtered list (respecting percentage criteria)
      let extraOwn = filtered.filter(p => p.clubId === state.activeClubId && !top15Ids.has(p.playerId)).slice(0, need);
      // If still not enough, relax percentage filter for own players
      if (extraOwn.length < need) {
        const remaining = enriched.filter(p => p.clubId === state.activeClubId && !top15Ids.has(p.playerId) && !extraOwn.find(e => e.playerId === p.playerId)).slice(0, need - extraOwn.length);
        extraOwn = [...extraOwn, ...remaining];
      }
      display.push(...extraOwn);
    }

    tbody.innerHTML = display.map(s => {
      const isOwn = s.clubId === state.activeClubId && !s.deletedAt;
      const isFormerOwn = s.clubId === state.activeClubId && s.deletedAt;
      const filterPos = document.getElementById("scouting-pos-filter")?.value || "";
      const isFilteredSecondary = filterPos && s.mainPosition1 !== filterPos && (
        s.mainPosition2 === filterPos || s.sidePosition1 === filterPos || s.sidePosition2 === filterPos
      );
      // Build position display: HP2 in green, NP in blue
      const posParts = [s.mainPosition1 || "?"];
      if (s.mainPosition2 && s.mainPosition2 !== filterPos) posParts.push(`<span style="color:var(--success);font-size:9px;">${s.mainPosition2}</span>`);
      if (s.sidePosition1 && s.sidePosition1 !== filterPos) posParts.push(`<span style="color:var(--accent);font-size:9px;">${s.sidePosition1}</span>`);
      if (s.sidePosition2 && s.sidePosition2 !== filterPos) posParts.push(`<span style="color:var(--accent);font-size:9px;">${s.sidePosition2}</span>`);
      const posDisplay = posParts.join(" ") + (isFilteredSecondary ? "*" : "");
      const ownBadge = isOwn ? ' style="background:#e8f5e9;"' : "";
      const duelDisplay = `${s.totalDuelsWon||0}/${s.totalDuelsTotal||0} (${s.duelPct}%)`;
      const passDisplay = `${s.totalPassesOk||0}/${s.totalPassesTotal||0} (${s.passPct}%)`;
      // Calculate approximate age from birthDate if available
      const ageDisplay = s.birthDate ? Math.floor((new Date() - new Date(s.birthDate)) / (365.25 * 24 * 60 * 60 * 1000)) : "?";
      return `<tr${ownBadge}>
        <td><span style="cursor:pointer;color:var(--accent);text-decoration:underline;" onclick="openPlayerScoutingDetail('${s.playerId}')" title="Details pro Spiel">${s.firstName} ${s.lastName}</span></td>
        <td>${ageDisplay}</td>
        <td title="${isFilteredSecondary ? 'Gefilterte Position = Nebenposition' : 'Gefilterte Position = Hauptposition'}">${posDisplay}</td>
        <td>${s.games || 0}</td>
        <td>${s.totalGoals || 0}</td>
        <td>${s.totalAssists || 0}</td>
        <td>${s.totalShots || 0}</td>
        <td>${duelDisplay}</td>
        <td>${passDisplay}</td>
        <td>${s.avgRating != null ? s.avgRating : "—"}</td>
        <td>${s.totalYellowCards || 0}</td>
        <td>${s.totalRedCards || 0}</td>
        <td>${s.totalMinutesPlayed || 0}</td>
      </tr>`;
    }).join("");
  } catch (err) { tbody.innerHTML = `<tr><td colspan="13">Fehler: ${err.message}</td></tr>`; }
}

/** Show per-game stats for a scouted player */
async function openPlayerScoutingDetail(playerId) {
  try {
    // Fetch player from DB (not just state.players which only has own club)
    let player = null;
    try {
      player = await window.wsch.getPlayerById(playerId);
    } catch (_) { /* might not be in DB */ }

    // Also try state.players as fallback
    if (!player || !player.firstName) {
      player = (state.players || []).find(p => p.id === playerId) || null;
    }

    const allStats = await window.wsch.getGameStatsByPlayer(playerId);
    if (!allStats || allStats.length === 0) {
      setStatus("Keine Spielstatistiken für diesen Spieler", "ok");
      return;
    }

    const pName = player?.firstName ? `${player.firstName} ${player.lastName}` : `Spieler ${playerId.slice(-6)}`;
    const pPos = player?.mainPosition1 || "?";
    const pBday = player?.birthDate ? new Date(player.birthDate).toLocaleDateString("de-DE") : "?";
    const pAge = player?.birthDate ? Math.floor((new Date() - new Date(player.birthDate)) / (365.25 * 24 * 60 * 60 * 1000)) : "?";
    const pMw = player?.marketValue ? formatCurrency(player.marketValue) : "?";
    const pWsc = player?.wscPlayerId || null;

    let html = `<div style="max-height:500px;overflow-y:auto;">
      <div style="margin-bottom:10px;padding:8px;background:var(--accent-soft);border-radius:8px;">
        <strong>${pName}</strong> | Pos: ${pPos} | Alter: ${pAge} | Geb: ${pBday} | MW: ${pMw}`;
    if (pWsc) {
      html += ` | <a href="#" onclick="window.wsch.openExternal('https://www.websoccer.ch/wsc/spieler.php?id=${pWsc}');return false;" style="color:var(--accent);">WSC-Link 🔗</a>`;
    }
    // Show positions clearly separated
    const hp1 = player?.mainPosition1 || "?";
    const hp2 = player?.mainPosition2 || null;
    const np1 = player?.sidePosition1 || null;
    const np2 = player?.sidePosition2 || null;
    html += ` | <span title="Hauptposition">HP: ${hp1}${hp2 ? ', ' + hp2 : ''}</span>`;
    if (np1 || np2) {
      html += ` | <span title="Nebenposition" style="color:var(--accent);">NP: ${[np1, np2].filter(Boolean).join(', ') || '—'}</span>`;
    }
    html += `</div>
      <table class="players-table" style="font-size:11px;">
        <thead><tr><th>Datum</th><th>Gegner</th><th>Bewerb</th><th>T</th><th>V</th><th>Schüsse</th><th>Zweik.</th><th>Pässe</th><th>🟨</th><th>🟨🟥</th><th>🟥</th><th>Min</th><th>Note</th></tr></thead><tbody>`;

    for (const s of allStats) {
      const duelStr = (s.duelsWon || 0) + "/" + (s.duelsTotal || 0);
      const passStr = (s.successfulPasses || 0) + "/" + (s.passesTotal || 0);
      html += `<tr>
        <td>${s.gameDate || "?"}</td>
        <td>${s.opponentName || "?"}</td>
        <td>${s.competition || "—"}</td>
        <td>${s.goals || 0}</td>
        <td>${s.assists || 0}</td>
        <td>${s.shots || 0}</td>
        <td>${duelStr}</td>
        <td>${passStr}</td>
        <td>${s.yellowCards || 0}</td>
        <td>${s.yellowRedCards || 0}</td>
        <td>${s.redCards || 0}</td>
        <td>${s.minutesPlayed || "—"}</td>
        <td>${s.rating != null ? s.rating : "—"}</td>
      </tr>`;
    }
    html += '</tbody></table></div>';

    document.getElementById("game-stats-title").textContent = pName;
    document.getElementById("game-stats-body").innerHTML = html;
    openModal("game-stats-modal");
  } catch (err) {
    setStatus(`Fehler: ${err.message}`, "error");
  }
}

// ============================================================================
// RETRO TRANSFER AUTOCOMPLETE
// ============================================================================

function searchRetroPlayer() {
  const input = document.getElementById("retro-player-name");
  const list = document.getElementById("retro-player-list");
  if (!input || !list) return;

  const query = input.value.trim().toLowerCase();
  if (query.length < 2) { list.classList.remove("is-visible"); return; }

  const players = (state.players || []).filter(p =>
    `${p.firstName} ${p.lastName}`.toLowerCase().includes(query)
  ).slice(0, 10);

  if (players.length === 0) {
    list.innerHTML = '<li class="no-results">Keine Spieler gefunden</li>';
    list.classList.add("is-visible");
    return;
  }

  list.innerHTML = players.map(p => `
    <li onclick="selectRetroPlayer('${p.id}', '${escapeHtml(p.firstName + ' ' + p.lastName)}')">
      <span>${p.firstName} ${p.lastName}</span>
    </li>`).join("");
  list.classList.add("is-visible");
}

function selectRetroPlayer(playerId, fullName) {
  document.getElementById("retro-player-name").value = fullName;
  document.getElementById("retro-player-name").dataset.playerId = playerId;
  document.getElementById("retro-player-list").classList.remove("is-visible");
}

let pendingRetroTransferClubId = null;

function openRetroTransfer() {
  if (!state.activeClubId) {
    setStatus("Kein Verein ausgewählt", "error");
    return;
  }
  pendingRetroTransferClubId = state.activeClubId;
  openModal("retro-transfer-modal");
}

async function saveRetroTransfer() {
  if (!pendingRetroTransferClubId) {
    setStatus("Kein Verein ausgewählt", "error");
    return;
  }
  const playerName = document.getElementById("retro-player-name").value.trim();
  const playerId = document.getElementById("retro-player-name").dataset.playerId || null;
  const transferType = document.getElementById("retro-transfer-type").value;
  const price = readMoneyInput("retro-transfer-price");
  const transferDate = document.getElementById("retro-transfer-date").value;
  if (!playerName || !price || !transferDate) { setStatus("Alle Felder ausfüllen", "error"); return; }
  try {
    await window.wsch.addRetroTransfer({ clubId: pendingRetroTransferClubId, transferType, price, transferDate, playerName, playerId });
    closeModal("retro-transfer-modal");
    document.getElementById("retro-player-name").value = "";
    document.getElementById("retro-player-name").dataset.playerId = "";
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

// ============================================================================
// SCHEDULE IMPORT (in Saison & Jugendsaison tabs)
// ============================================================================

let pendingSeasonMatches = [];
let pendingYouthMatches = [];

/** Parse & preview schedule for Erste Mannschaft */
async function parseSeasonSchedule() {
  const textarea = document.getElementById("season-import-textarea");
  const text = textarea.value.trim();
  if (!text) { setStatus("Kein Text zum Parsen", "error"); return; }

  try {
    const result = await window.wsch.parseSchedule({ text });
    pendingSeasonMatches = result.matches;

    const previewDiv = document.getElementById("season-parse-result");
    const importBtn = document.getElementById("season-import-btn");

    if (result.errors.length > 0) {
      previewDiv.innerHTML = `<div class="info-box" style="background:#fff3cd;color:#856404;">⚠️ ${result.errors.length} Warnung(en):<br>${result.errors.slice(0,5).join("<br>")}${result.errors.length > 5 ? "<br>…" : ""}</div>`;
    } else {
      previewDiv.innerHTML = `<div class="info-box" style="background:#d4edda;color:#155724;">✅ ${result.matches.length} Spiele erkannt.</div>`;
    }

    if (result.matches.length > 0) {
      importBtn.disabled = false;
      importBtn.textContent = `📥 ${result.matches.length} Spiele importieren`;

      const euroOpts = ["Champions League", "Europa League", "European Conference League"];

      let html = '<table class="players-table" style="font-size:11px;"><thead><tr><th>Datum</th><th>Runde</th><th>Gegner</th><th>Ort</th><th>Ergebnis</th><th>Bewerb</th></tr></thead><tbody>';
      for (const m of result.matches) {
        const resultText = m.resultHome != null ? `${m.resultHome}:${m.resultAway}${m.resultNote ? ' ' + m.resultNote : ''}` : "—";
        const locText = m.homeAway === 'H' ? 'Heim' : 'Auswärts';
        const isEuro = m.competition === 'Europapokal' || m.competition === 'Europapokal-Quali';

        if (isEuro) {
          // Per-match European competition dropdown
          const euroSelect = `<select class="preview-euro-select" data-idx="${result.matches.indexOf(m)}" onchange="updatePreviewEuroComp(this)" style="font-size:10px;padding:1px 3px;">${euroOpts.map(o => `<option value="${o}">${o}</option>`).join("")}</select>`;
          html += `<tr style="background:#fff8e1;"><td>${m.date}</td><td>${m.round}</td><td>${m.opponent}</td><td>${locText}</td><td>${resultText}</td><td>${euroSelect}</td></tr>`;
        } else {
          html += `<tr><td>${m.date}</td><td>${m.round}</td><td>${m.opponent}</td><td>${locText}</td><td>${resultText}</td><td>${m.competition}</td></tr>`;
        }
      }
      html += '</tbody></table>';

      const euroCount = result.matches.filter(m => m.competition === 'Europapokal' || m.competition === 'Europapokal-Quali').length;
      if (euroCount > 0) {
        html += `<p style="font-size:11px;color:var(--warning);margin-top:4px;">⚠️ ${euroCount} Europapokal-Spiel(e): Wettbewerb oben auswählen, dann importieren.</p>`;
      }
      previewDiv.innerHTML += html;
    } else {
      importBtn.disabled = true;
      importBtn.textContent = "📥 Importieren";
    }

    setStatus(`${result.matches.length} Spiele geparst`, "success");
  } catch (err) {
    setStatus(`Parser-Fehler: ${err.message}`, "error");
  }
}

/** Called when user changes a per-match European competition in the preview */
function updatePreviewEuroComp(selectEl) {
  const idx = parseInt(selectEl.dataset.idx);
  if (idx >= 0 && idx < pendingSeasonMatches.length) {
    pendingSeasonMatches[idx].competition = selectEl.value;
  }
}

/** Import parsed season matches */
async function importSeasonMatches() {
  if (!state.activeClubId || pendingSeasonMatches.length === 0) return;
  const overwrite = document.getElementById("season-overwrite").checked;

  try {
    const result = await window.wsch.importMatches({
      clubId: state.activeClubId,
      matches: pendingSeasonMatches,
      overwriteExisting: overwrite,
      teamType: "first",
    });
    setStatus(`${result.imported} importiert, ${result.updated} aktualisiert, ${result.skipped} übersprungen`, "success");
    if (result.errors.length > 0) {
      setStatus(`Fehler bei ${result.errors.length} Spielen: ${result.errors.slice(0,3).join("; ")}`, "error");
    }
    pendingSeasonMatches = [];
    document.getElementById("season-import-btn").disabled = true;
    document.getElementById("season-import-textarea").value = "";
    document.getElementById("season-parse-result").innerHTML = "";
    renderSeasonGames();
  } catch (err) {
    setStatus(`Import-Fehler: ${err.message}`, "error");
  }
}

/** Parse & preview schedule for Jugendmannschaft */
async function parseYouthSchedule() {
  const textarea = document.getElementById("youth-import-textarea");
  const text = textarea.value.trim();
  if (!text) { setStatus("Kein Text zum Parsen", "error"); return; }

  const leagueNumber = parseInt(document.getElementById("youth-league-auto").value) || 1;

  try {
    const result = await window.wsch.parseYouthSchedule({ text, leagueNumber });
    pendingYouthMatches = result.matches;

    const previewDiv = document.getElementById("youth-parse-result");
    const importBtn = document.getElementById("youth-import-btn");

    if (result.errors.length > 0) {
      previewDiv.innerHTML = `<div class="info-box" style="background:#fff3cd;color:#856404;">⚠️ ${result.errors.length} Warnung(en):<br>${result.errors.slice(0,5).join("<br>")}</div>`;
    } else {
      previewDiv.innerHTML = `<div class="info-box" style="background:#d4edda;color:#155724;">✅ ${result.matches.length} Jugendspiele erkannt.</div>`;
    }

    if (result.matches.length > 0) {
      importBtn.disabled = false;
      importBtn.textContent = `📥 ${result.matches.length} Spiele importieren`;
      let html = '<table class="players-table" style="font-size:11px;"><thead><tr><th>Datum</th><th>Runde</th><th>Gegner</th><th>Ort</th><th>Ergebnis</th><th>Bewerb</th></tr></thead><tbody>';
      for (const m of result.matches) {
        const resultText = m.resultHome != null ? `${m.resultHome}:${m.resultAway}${m.resultNote ? ' ' + m.resultNote : ''}` : "—";
        const locText = m.homeAway === 'H' ? 'Heim' : 'Auswärts';
        html += `<tr><td>${m.date}</td><td>${m.round}</td><td>${m.opponent}</td><td>${locText}</td><td>${resultText}</td><td>${m.competition}</td></tr>`;
      }
      html += '</tbody></table>';
      previewDiv.innerHTML += html;
    }

    setStatus(`${result.matches.length} Jugendspiele geparst`, "success");
  } catch (err) {
    setStatus(`Parser-Fehler: ${err.message}`, "error");
  }
}

/** Import parsed youth matches */
async function importYouthMatches() {
  if (!state.activeClubId || pendingYouthMatches.length === 0) return;
  const overwrite = document.getElementById("youth-overwrite").checked;

  try {
    const result = await window.wsch.importMatches({
      clubId: state.activeClubId,
      matches: pendingYouthMatches,
      overwriteExisting: overwrite,
      teamType: "youth",
    });
    setStatus(`${result.imported} importiert, ${result.updated} aktualisiert, ${result.skipped} übersprungen`, "success");
    pendingYouthMatches = [];
    document.getElementById("youth-import-btn").disabled = true;
    document.getElementById("youth-import-textarea").value = "";
    document.getElementById("youth-parse-result").innerHTML = "";
    renderYouthSeasonGames();
  } catch (err) {
    setStatus(`Import-Fehler: ${err.message}`, "error");
  }
}

// ============================================================================
// ENHANCED MATCH STATS (2-stage: paste text → player list, max 16 per team)
// ============================================================================

let pendingMatchStatsGameId = null;
let statsStage2Own = [];  // { name, playerId, goals, assists, shots, duelsWon, duelsTotal, passesOk, passesTotal, rating, yellowCards, yellowRedCards, redCards, minutesPlayed, isNew }
let statsStage2Opp = [];
let pendingPlayerAddTeam = null; // 'own' or 'opp' — which team are we adding a player to?

async function openMatchStats(gameId) {
  pendingMatchStatsGameId = gameId;
  statsStage2Own = [];
  statsStage2Opp = [];

  // Get game info for the title
  try {
    const games = await window.wsch.getGamesWithResults(state.activeClubId);
    const game = games.find(g => g.id === gameId);
    if (game) {
      document.getElementById("match-stats-title").textContent =
        `${game.gameType === "home" ? "Heim" : "Auswärts"}: ${game.opponentName || "Gegner"} — ${game.resultHome}:${game.resultAway}`;
    }
  } catch (_) { /* ignore */ }

  // Load existing saved stats from DB
  try {
    const data = await window.wsch.getMatchStats(gameId);
    if (data) {
      for (const s of data.ownStats) {
        const name = (s.firstName && s.lastName) ? `${s.firstName} ${s.lastName}` : (s.opponentPlayerName || "?");
        statsStage2Own.push({
          name, playerId: s.playerId,
          goals: s.goals || 0, assists: s.assists || 0,
          shots: s.shots || 0, duelsWon: s.duelsWon || 0, duelsTotal: s.duelsTotal,
          passesOk: s.successfulPasses || 0, passesTotal: s.passesTotal,
          rating: s.rating, yellowCards: s.yellowCards || 0, yellowRedCards: s.yellowRedCards || 0, redCards: s.redCards || 0, minutesPlayed: s.minutesPlayed || 0,
          isNew: false,
        });
      }
      for (const s of data.oppStats) {
        const name = s.opponentPlayerName || ((s.firstName && s.lastName) ? `${s.firstName} ${s.lastName}` : "?");
        statsStage2Opp.push({
          name, playerId: s.playerId,
          goals: s.goals || 0, assists: s.assists || 0,
          shots: s.shots || 0, duelsWon: s.duelsWon || 0, duelsTotal: s.duelsTotal,
          passesOk: s.successfulPasses || 0, passesTotal: s.passesTotal,
          rating: s.rating, yellowCards: s.yellowCards || 0, yellowRedCards: s.yellowRedCards || 0, redCards: s.redCards || 0, minutesPlayed: s.minutesPlayed || 0,
          isNew: false,
        });
      }
    }
  } catch (_) { /* no saved stats yet */ }

  // If stats already exist in DB, skip Stage 1 (paste) and go directly to Stage 2
  const hasExistingStats = statsStage2Own.length > 0 || statsStage2Opp.length > 0;
  if (hasExistingStats) {
    renderStatsStage2();
    document.getElementById("match-stats-stage1").style.display = "none";
    document.getElementById("match-stats-stage2").style.display = "block";
  } else {
    showStatsStage1();
  }
  openModal("match-stats-modal");
}

function showStatsStage1() {
  document.getElementById("match-stats-stage1").style.display = "block";
  document.getElementById("match-stats-stage2").style.display = "none";
  // Clear textareas
  ["ms-shots-own","ms-duels-own","ms-passes-own","ms-shots-opp","ms-duels-opp","ms-passes-opp"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
}

async function parseStatsAndShowStage2() {
  const shotsOwn = document.getElementById("ms-shots-own").value.trim();
  const duelsOwn = document.getElementById("ms-duels-own").value.trim();
  const passesOwn = document.getElementById("ms-passes-own").value.trim();
  const shotsOpp = document.getElementById("ms-shots-opp").value.trim();
  const duelsOpp = document.getElementById("ms-duels-opp").value.trim();
  const passesOpp = document.getElementById("ms-passes-opp").value.trim();

  try {
    const parsed = await window.wsch.parseStatsText({
      shotsOwn, duelsOwn, passesOwn,
      shotsOpp, duelsOpp, passesOpp,
    });

    // Build fresh statsStage2 arrays from parsed data (server already merged duplicates)
    // Keep existing players that have already been matched to DB players
    const keepExistingDB = (existing, parsedList, isOwn) => {
      // Build fresh list from parsed data (server already merged)
      // ONLY keep existing DB-matched players that also appear in parsed data
      const existingByLastWord = new Map();
      for (const ex of existing) {
        if (ex.playerId) {
          // Get last word of full name for matching against parsed last names
          const nameParts = ex.name.split(/\s+/);
          const lastWord = nameParts[nameParts.length - 1].toLowerCase();
          existingByLastWord.set(lastWord, ex);
        }
      }

      const result = [];
      const usedExisting = new Set();

      for (const p of parsedList) {
        // Extract last word from parsed last name (e.g., "Del Castillo" → "castillo")
        const pLastName = p.lastName.toLowerCase();
        const pLastWord = pLastName.split(/\s+/).pop();

        const dbMatch = existingByLastWord.get(pLastWord);
        if (dbMatch) {
          // Update existing DB-matched player with new stats
          dbMatch.shots = typeof p.shots === 'number' ? p.shots : dbMatch.shots;
          dbMatch.duelsWon = typeof p.duelsWon === 'number' ? p.duelsWon : dbMatch.duelsWon;
          dbMatch.duelsTotal = p.duelsTotal != null ? p.duelsTotal : dbMatch.duelsTotal;
          dbMatch.passesOk = typeof p.passesSuccessful === 'number' ? p.passesSuccessful : dbMatch.passesOk;
          dbMatch.passesTotal = p.passesTotal != null ? p.passesTotal : dbMatch.passesTotal;
          usedExisting.add(dbMatch);
          result.push(dbMatch);
        } else {
          // New player from parsed data
          result.push({
            name: p.displayName,
            playerId: findPlayerByAbbrevName(p.displayName)?.id || null,
            goals: 0, assists: 0,
            shots: p.shots || 0,
            duelsWon: p.duelsWon || 0,
            duelsTotal: p.duelsTotal,
            passesOk: p.passesSuccessful || 0,
            passesTotal: p.passesTotal,
            rating: null, yellowCards: 0, yellowRedCards: 0, redyellowCards: 0, yellowRedCards: 0, redCards: 0, minutesPlayed: 0, isNew: false,
          });
        }
      }

      // Add manually added players (no DB match, no parsed stats) — only those not already used
      for (const ex of existing) {
        if (!ex.playerId && !usedExisting.has(ex)) {
          result.push(ex);
        }
      }

      return result;
    };

    statsStage2Own = keepExistingDB(statsStage2Own, parsed.own, true);
    statsStage2Opp = keepExistingDB(statsStage2Opp, parsed.opp, false);

    renderStatsStage2();
    document.getElementById("match-stats-stage1").style.display = "none";
    document.getElementById("match-stats-stage2").style.display = "block";
  } catch (err) {
    setStatus(`Parse-Fehler: ${err.message}`, "error");
  }
}

/** Find a DB player matching an abbreviated name like "D. Prpic" */
function findPlayerByAbbrevName(abbrev) {
  const parts = abbrev.split(/\s+/);
  if (parts.length < 1) return null;
  const lastName = parts[parts.length - 1].toLowerCase();
  const candidates = (state.players || []).filter(p => p.lastName && p.lastName.toLowerCase() === lastName);
  if (candidates.length === 1) return candidates[0];
  if (candidates.length > 1) {
    const firstInit = parts[0].replace(/\./g, "").toLowerCase();
    const byInit = candidates.filter(p => p.firstName && p.firstName.toLowerCase().startsWith(firstInit));
    if (byInit.length === 1) return byInit[0];
    return candidates[0];
  }
  return null;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}

function renderStatsStage2() {
  renderStatsPlayerList("match-stats-own-list", statsStage2Own, "own");
  renderStatsPlayerList("match-stats-opp-list", statsStage2Opp, "opp");
}

function renderStatsPlayerList(containerId, players, team) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (players.length === 0) {
    container.innerHTML = '<p style="color:var(--muted);">Keine Spieler erfasst.</p>';
    return;
  }

  let html = '<table class="players-table" style="font-size:10px;line-height:1.2;"><thead><tr><th>Spieler</th><th>T</th><th>V</th><th>Schüsse</th><th>Zweikämpfe</th><th>Pässe</th><th>🟨</th><th>🟨🟥</th><th>🟥</th><th>Min.</th><th>Note</th><th></th></tr></thead><tbody>';
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    const duelStr = p.duelsTotal != null ? `${p.duelsWon}/${p.duelsTotal}` : (p.duelsWon || "—");
    const passStr = p.passesTotal != null ? `${p.passesOk}/${p.passesTotal}` : (p.passesOk || "—");
    const ratingStr = p.rating != null ? p.rating : "";
    const matchClass = p.playerId ? ' style="color:var(--success);"' : ' style="color:var(--warning);"';

    const yc = p.yellowCards || 0;
    const yrc = p.yellowRedCards || 0;
    const rc = p.redCards || 0;

    html += `<tr style="height:22px;">
      <td${matchClass} style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
        <span style="cursor:pointer;font-size:10px;" onclick="editPlayerDetails('${team}',${i})" title="Klick zum Bearbeiten">${escapeHtml(p.name)}${p.playerId ? ' ✓' : ' ⚠️'}</span>
      </td>
      <td><input type="text" inputmode="numeric" value="${p.goals || 0}" style="width:28px;text-align:center;padding:1px 2px;font-size:10px;" onchange="updateStatsStage2('${team}',${i},'goals',this.value)"/></td>
      <td><input type="text" inputmode="numeric" value="${p.assists || 0}" style="width:28px;text-align:center;padding:1px 2px;font-size:10px;" onchange="updateStatsStage2('${team}',${i},'assists',this.value)"/></td>
      <td><input type="text" inputmode="numeric" value="${p.shots || 0}" style="width:36px;text-align:center;padding:1px 2px;font-size:10px;" onchange="updateStatsStage2('${team}',${i},'shots',this.value)"/></td>
      <td><input type="text" value="${duelStr}" style="width:48px;padding:1px 2px;font-size:10px;" onchange="updateStatsStage2Frac('${team}',${i},'duels',this.value)"/></td>
      <td><input type="text" value="${passStr}" style="width:48px;padding:1px 2px;font-size:10px;" onchange="updateStatsStage2Frac('${team}',${i},'passes',this.value)"/></td>
      <td style="text-align:center;padding:0;">
        <select style="font-size:10px;padding:0;width:32px;" onchange="updateStatsStage2('${team}',${i},'yellowCards',this.value)" title="Gelbe Karte">
          <option value="0" ${yc===0?'selected':''}>0</option><option value="1" ${yc===1?'selected':''}>1</option>
        </select>
      </td>
      <td style="text-align:center;padding:0;">
        <select style="font-size:10px;padding:0;width:32px;" onchange="updateStatsStage2('${team}',${i},'yellowRedCards',this.value)" title="Gelb-Rote Karten">
          <option value="0" ${yrc===0?'selected':''}>0</option><option value="1" ${yrc===1?'selected':''}>1</option>
        </select>
      </td>
      <td style="text-align:center;padding:0;">
        <select style="font-size:10px;padding:0;width:32px;" onchange="updateStatsStage2('${team}',${i},'redCards',this.value)" title="Rote Karten">
          <option value="0" ${rc===0?'selected':''}>0</option><option value="1" ${rc===1?'selected':''}>1</option>
        </select>
      </td>
      <td><input type="text" inputmode="numeric" value="${p.minutesPlayed || ''}" placeholder="90" style="width:38px;text-align:center;padding:1px 2px;font-size:10px;" onchange="updateStatsStage2('${team}',${i},'minutesPlayed',this.value)"/></td>
      <td><input type="text" inputmode="decimal" value="${ratingStr}" placeholder="1,0" style="width:40px;text-align:center;padding:1px 2px;font-size:10px;" onchange="updateStatsStage2Rating('${team}',${i},this.value)"/></td>
      <td><button class="btn-small btn-danger" onclick="removeStatsPlayer('${team}',${i})" style="font-size:9px;padding:0 4px;line-height:1.4;">✕</button></td>
    </tr>`;
  }
  html += '</tbody></table>';

  const max = 16;
  const count = players.length;
  html += `<p style="font-size:10px;color:var(--muted);margin-top:4px;">${count}/${max} Spieler</p>`;
  container.innerHTML = html;
}

function updateStatsStage2(team, idx, field, value) {
  const arr = team === "own" ? statsStage2Own : statsStage2Opp;
  if (idx >= 0 && idx < arr.length) {
    const num = parseInt(String(value).replace(",", ".").replace(/[^0-9]/g, ""), 10);
    arr[idx][field] = isNaN(num) ? 0 : num;
  }
}

function updateStatsStage2Rating(team, idx, value) {
  const arr = team === "own" ? statsStage2Own : statsStage2Opp;
  if (idx < 0 || idx >= arr.length) return;
  if (value === "" || value === null || value === undefined) {
    arr[idx].rating = null;
    return;
  }
  // Replace comma with dot for European decimal numbers (1,5 → 1.5)
  let num = parseFloat(String(value).replace(",", "."));
  if (isNaN(num)) return;
  num = Math.max(1.0, Math.min(6.0, num));
  arr[idx].rating = Math.round(num * 10) / 10; // round to 1 decimal
}

function updateStatsStage2Frac(team, idx, field, value) {
  const arr = team === "own" ? statsStage2Own : statsStage2Opp;
  if (idx < 0 || idx >= arr.length) return;
  const clean = String(value).replace(",", "."); // handle German decimal comma
  const match = clean.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (match) {
    if (field === "duels") {
      arr[idx].duelsWon = parseInt(match[1]);
      arr[idx].duelsTotal = parseInt(match[2]);
    } else {
      arr[idx].passesOk = parseInt(match[1]);
      arr[idx].passesTotal = parseInt(match[2]);
    }
  }
}

function removeStatsPlayer(team, idx) {
  const arr = team === "own" ? statsStage2Own : statsStage2Opp;
  if (idx >= 0 && idx < arr.length) arr.splice(idx, 1);
  renderStatsStage2();
}

/** Edit player name/details — opens player-match-modal for both teams */
function editPlayerDetails(team, idx) {
  const arr = team === "own" ? statsStage2Own : statsStage2Opp;
  if (idx < 0 || idx >= arr.length) return;
  // Always open the player-match-modal — for own team to select DB player,
  // for opponent to enter name + position + WSC-ID
  openPlayerMatchForStats(team, idx);
}

/** Add a player who isn't in the stats text */
function addManualPlayer(team) {
  const arr = team === "own" ? statsStage2Own : statsStage2Opp;
  if (arr.length >= 16) { setStatus("Maximal 16 Spieler pro Team", "error"); return; }

  pendingPlayerAddTeam = team;
  // For both teams: open the player-match-modal
  // Own team: select from DB players
  // Opponent: enter custom name with position + WSC-ID
  openPlayerMatchForStats(team, arr.length);
}

/** Open player-match-modal — left side DB search, right side full create form */
function openPlayerMatchForStats(team, idx) {
  const arr = team === "own" ? statsStage2Own : statsStage2Opp;
  const existing = (idx >= 0 && idx < arr.length) ? arr[idx] : null;

  document.getElementById("player-match-info").textContent =
    existing ? `Ordne "${existing.name}" einem DB-Spieler zu oder lege ihn neu an:` : "Wähle einen DB-Spieler oder lege einen neuen an:";

  window._playerMatchStatsCtx = { team, idx };

  // Populate position select
  const posSelect = document.getElementById("player-match-custom-pos");
  const hp2Select = document.getElementById("player-match-custom-hp2");
  const np1Select = document.getElementById("player-match-custom-np1");
  if (posSelect) {
    posSelect.innerHTML = '<option value="">-</option>' + POSITIONS.map(p => `<option value="${p}">${p}</option>`).join("");
  }
  if (hp2Select) {
    hp2Select.innerHTML = '<option value="">- Keine -</option>' + POSITIONS.map(p => `<option value="${p}">${p}</option>`).join("");
  }
  if (np1Select) {
    np1Select.innerHTML = '<option value="">- Keine -</option>' + POSITIONS.map(p => `<option value="${p}">${p}</option>`).join("");
  }

  // Clear & pre-fill custom form
  document.getElementById("player-match-custom-first").value = "";
  document.getElementById("player-match-custom-last").value = "";
  if (posSelect) posSelect.value = "";
  document.getElementById("player-match-custom-wsc").value = "";
  document.getElementById("player-match-custom-birth").value = "";
  document.getElementById("player-match-custom-nat1").value = "";
  document.getElementById("player-match-custom-nat1-id").value = "";
  document.getElementById("player-match-custom-nat2").value = "";
  document.getElementById("player-match-custom-nat2-id").value = "";
  document.getElementById("player-match-custom-mv").value = "";
  if (hp2Select) hp2Select.value = "";
  if (np1Select) np1Select.value = "";

  if (existing) {
    const nameParts = existing.name.split(/\s+/);
    const lastName = nameParts.length > 1 ? nameParts.pop() : existing.name;
    const firstName = nameParts.join(" ");
    document.getElementById("player-match-custom-last").value = lastName || "";
    document.getElementById("player-match-custom-first").value = firstName || "";
    // Try to extract position from display name like "[IV]"
    const posMatch = existing.name.match(/\[(\w+)\]/);
    if (posMatch && posSelect) posSelect.value = posMatch[1];
  }

  // Fill DB search list
  filterPlayerMatch();
  openModal("player-match-modal");
}

/** Filter DB player list by last name — searches ALL players, not just own club */
function filterPlayerMatch() {
  const search = document.getElementById("player-match-search").value.toLowerCase().trim();
  const tbody = document.getElementById("player-match-list");
  const players = state.players || [];
  const filtered = search
    ? players.filter(p => (p.lastName || "").toLowerCase().includes(search))
    : players.slice(0, 20);
  tbody.innerHTML = filtered.slice(0, 30).map(p => `
    <tr>
      <td>${p.firstName} ${p.lastName}${p.wscPlayerId ? ' [WSC:' + p.wscPlayerId + ']' : ''}</td>
      <td>${p.mainPosition1 || "?"}</td>
      <td><button class="btn-small" onclick="selectPlayerMatchForStats('${p.id}')">✓</button></td>
    </tr>`).join("");
}

/** Select an existing DB player from the left list */
function selectPlayerMatchForStats(playerId) {
  const ctx = window._playerMatchStatsCtx;
  if (!ctx) return;

  // Find player in state
  const player = (state.players || []).find(p => p.id === playerId);
  if (!player) return;

  const arr = ctx.team === "own" ? statsStage2Own : statsStage2Opp;
  const fullName = `${player.firstName} ${player.lastName}`;

  if (ctx.idx >= 0 && ctx.idx < arr.length) {
    arr[ctx.idx].playerId = playerId;
    arr[ctx.idx].name = fullName;
  } else {
    arr.push({ name: fullName, playerId, goals: 0, assists: 0, shots: 0, duelsWon: 0, duelsTotal: null, passesOk: 0, passesTotal: null, rating: null, yellowCards: 0, yellowRedCards: 0, redCards: 0, minutesPlayed: 0, isNew: false });
  }

  closeModal("player-match-modal");
  renderStatsStage2();
}

/** Create a NEW player in DB from the right form, then link to stats */
async function confirmPlayerMatchForStats() {
  const ctx = window._playerMatchStatsCtx;
  if (!ctx) { closeModal("player-match-modal"); return; }

  const firstName = document.getElementById("player-match-custom-first")?.value?.trim() || "";
  const lastName = document.getElementById("player-match-custom-last")?.value?.trim() || "";
  const pos = document.getElementById("player-match-custom-pos")?.value || "";
  const wscId = Number(document.getElementById("player-match-custom-wsc")?.value) || null;
  const birthDate = document.getElementById("player-match-custom-birth")?.value || "";
  const nat1Id = document.getElementById("player-match-custom-nat1-id")?.value || null;
  const nat2Id = document.getElementById("player-match-custom-nat2-id")?.value || null;
  const mv = readMoneyInput("player-match-custom-mv");
  const hp2 = document.getElementById("player-match-custom-hp2")?.value || null;
  const np1 = document.getElementById("player-match-custom-np1")?.value || null;

  if (!firstName || !lastName || !pos) {
    setStatus("Vorname, Nachname und Position sind Pflicht", "error");
    return;
  }

  let playerId = null;
  let fullName = `${firstName} ${lastName}`;
  const team = ctx.team; // 'own' or 'opp'

  // For own-team players: check existing in DB by WSC-ID or name+birthDate
  if (team === "own") {
    try {
      const duplicate = await window.wsch.findDuplicatePlayer({
        clubId: state.activeClubId,
        wscPlayerId: wscId,
        firstName, lastName, birthDate
      });
      if (duplicate) {
        playerId = duplicate.id;
        fullName = `${duplicate.firstName} ${duplicate.lastName}`;
        setStatus("Spieler existiert bereits — wird verknüpft", "success");
      }
    } catch (_) { /* ignore */ }
  }

  // Create new player if not found. For opponent players, use the game's opponent team as clubId
  if (!playerId) {
    try {
      const purchaseDate = new Date().toISOString().split("T")[0];
      // Get opponent team ID from the game for opponent players
      let clubId = state.activeClubId;
      if (team === "opp") {
        try {
          const games = await window.wsch.getGamesWithResults(state.activeClubId);
          const game = games.find(g => g.id === pendingMatchStatsGameId);
          clubId = game?.opponentTeamId || ""; // use opponent team ID as clubId
        } catch (_) { clubId = ""; }
      }
      const created = await window.wsch.createPlayer({
        clubId,
        firstName, lastName, birthDate: birthDate || purchaseDate,
        purchaseDate,
        marketValue: mv || 0,
        purchasePrice: 0,
        mainPosition1: pos,
        mainPosition2: hp2,
        sidePosition1: np1,
        wasUnemployed: false,
        wscPlayerId: wscId,
      });
      playerId = created?.id;
      // Save nationalities
      const natIds = [nat1Id, nat2Id].filter(Boolean);
      if (natIds.length > 0 && playerId) {
        try { await window.wsch.setPlayerNationalities({ playerId, countryIds: natIds }); } catch (_) {}
      }
      setStatus(`Spieler "${fullName}" angelegt`, "success");
    } catch (err) {
      setStatus(`Fehler beim Anlegen: ${err.message}`, "error");
    }
  }

  // Update stats entry
  const arr = team === "own" ? statsStage2Own : statsStage2Opp;
  if (ctx.idx >= 0 && ctx.idx < arr.length) {
    arr[ctx.idx].playerId = playerId;
    arr[ctx.idx].name = fullName;
  } else {
    arr.push({ name: fullName, playerId, goals: 0, assists: 0, shots: 0, duelsWon: 0, duelsTotal: null, passesOk: 0, passesTotal: null, rating: null, yellowCards: 0, yellowRedCards: 0, redCards: 0, minutesPlayed: 0, isNew: false });
  }

  // Reload players to include newly created one
  if (playerId && team === "own") {
    try { await loadClubData(); } catch (_) {}
  }

  closeModal("player-match-modal");
  renderStatsStage2();
}

function filterPlayerMatch() {
  const search = document.getElementById("player-match-search").value.toLowerCase();
  const tbody = document.getElementById("player-match-list");
  const players = state.players || [];
  const filtered = search
    ? players.filter(p => `${p.firstName} ${p.lastName}`.toLowerCase().includes(search))
    : players;
  tbody.innerHTML = filtered.slice(0, 30).map(p => `
    <tr>
      <td>${p.firstName} ${p.lastName}${p.wscPlayerId ? ' [WSC:' + p.wscPlayerId + ']' : ''}</td>
      <td>${p.mainPosition1 || "?"}</td>
      <td>${formatCurrency(p.marketValue)}</td>
      <td><button class="btn-small" onclick="selectPlayerMatchForStats('${p.id}', '${escapeHtml(p.firstName + ' ' + p.lastName)}')">✓</button></td>
    </tr>`).join("");
}

async function saveMatchStats() {
  const gameId = pendingMatchStatsGameId;
  if (!gameId) return;

  try {
    let saved = 0;
    for (const p of statsStage2Own) {
      await window.wsch.upsertGameStat({
        gameId, playerId: p.playerId || null, isOpponent: false,
        opponentPlayerName: p.playerId ? null : p.name,
        goals: p.goals || 0, assists: p.assists || 0,
        shots: p.shots || 0, yellowCards: p.yellowCards, yellowRedCards: p.yellowRedCards, redCards: p.redCards || 0, minutesPlayed: p.minutesPlayed || 0,
        duelsWon: p.duelsWon, duelsTotal: p.duelsTotal,
        successfulPasses: p.passesOk, passesTotal: p.passesTotal,
        rating: p.rating,
      });
      saved++;
    }
    for (const p of statsStage2Opp) {
      await window.wsch.upsertGameStat({
        gameId, playerId: p.playerId || null, isOpponent: true,
        opponentPlayerName: p.playerId ? null : p.name,
        goals: p.goals || 0, assists: p.assists || 0,
        shots: p.shots || 0, yellowCards: p.yellowCards, yellowRedCards: p.yellowRedCards, redCards: p.redCards || 0, minutesPlayed: p.minutesPlayed || 0,
        duelsWon: p.duelsWon, duelsTotal: p.duelsTotal,
        successfulPasses: p.passesOk, passesTotal: p.passesTotal,
        rating: p.rating,
      });
      saved++;
    }
    closeModal("match-stats-modal");
    pendingMatchStatsGameId = null;
    setStatus(`${saved} Statistiken gespeichert`, "success");
  } catch (err) {
    setStatus(`Fehler: ${err.message}`, "error");
  }
}

// ============================================================================
// COUNTRY AUTOCOMPLETE
// ============================================================================

async function searchCountry(inputId) {
  const input = document.getElementById(inputId);
  const listId = inputId + "-list";
  const list = document.getElementById(listId);
  if (!input || !list) return;

  const query = input.value.trim();
  if (query.length < 2) {
    list.classList.remove("is-visible");
    return;
  }

  try {
    const results = await window.wsch.searchCountries(query);
    if (!results || results.length === 0) {
      list.innerHTML = '<li class="no-results">Keine Länder gefunden</li>';
      list.classList.add("is-visible");
      return;
    }

    list.innerHTML = results.map(c => `
      <li onclick="selectCountry('${inputId}', '${c.id}', '${escapeHtml(c.iso3 + ' ' + c.nameDe)}')">
        <span>${c.iso3} — ${c.nameDe}</span>
        ${c.euCountry ? '<span class="club-country">EU</span>' : ''}
      </li>`).join("");
    list.classList.add("is-visible");
  } catch (_) {
    list.classList.remove("is-visible");
  }
}

function selectCountry(inputId, countryId, displayText) {
  const input = document.getElementById(inputId);
  const hiddenId = inputId + "-id";
  const hidden = document.getElementById(hiddenId);
  const listId = inputId + "-list";
  const list = document.getElementById(listId);

  if (input) input.value = displayText;
  if (hidden) hidden.value = countryId;
  if (list) list.classList.remove("is-visible");
}

// Close autocomplete dropdowns on outside click
document.addEventListener("click", (e) => {
  if (!e.target.closest(".autocomplete-wrapper")) {
    document.querySelectorAll(".autocomplete-list").forEach(l => {
      l.classList.remove("is-visible");
    });
  }
});


