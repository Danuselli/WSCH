/**
 * WSC Match Stats Text Parser
 *
 * Parses stats text pasted from websoccer.ch match reports:
 *   - Torschüsse:  "D. Prpic (1), E. Baum (1), M. Bidstrup (1)"
 *     Format: {Abbrev}. {LastName} ({count})
 *   - Zweikämpfe: "O. Campos (6/8), S. Cáceres (5/6)"
 *     Format: {Abbrev}. {LastName} ({won}/{total})
 *   - Pässe:      "R. Rangel (6/7), O. Campos (3/6)"
 *     Format: {Abbrev}. {LastName} ({successful}/{total})
 */

export interface ParsedStatPlayer {
  /** Abbreviated first name initial(s) e.g. "D." or full first name */
  firstName: string;
  /** Last name */
  lastName: string;
  /** Full display name as found in text */
  displayName: string;
  /** For shots: count. For duels: won. For passes: successful. */
  value1: number;
  /** For duels: total. For passes: total. For shots: undefined. */
  value2: number | null;
}

/**
 * Parse shots text format.
 * "D. Prpic (1), E. Baum (1), M. Bidstrup (1)"
 */
export function parseShots(text: string): ParsedStatPlayer[] {
  return parseStatLine(text, "shots");
}

/**
 * Parse duels text format.
 * "O. Campos (6/8), S. Cáceres (5/6)"
 */
export function parseDuels(text: string): ParsedStatPlayer[] {
  return parseStatLine(text, "duels");
}

/**
 * Parse passes text format.
 * "R. Rangel (6/7), O. Campos (3/6)"
 */
export function parsePasses(text: string): ParsedStatPlayer[] {
  return parseStatLine(text, "passes");
}

/**
 * Parse a single stats line (comma-separated player entries).
 */
function parseStatLine(text: string, type: "shots" | "duels" | "passes"): ParsedStatPlayer[] {
  const players: ParsedStatPlayer[] = [];
  // Split by comma, handle each entry
  const entries = text.split(/\s*,\s*/);
  for (const entry of entries) {
    const trimmed = entry.trim();
    if (!trimmed) continue;

    // Pattern: "D. Prpic (1)" or "O. Campos (6/8)" or "Tiago Morais (1/1)"
    // Name can be: "X. Lastname" or "X. X. Lastname" or "Firstname Lastname"
    const match = trimmed.match(/^(.+?)\s*\((\d+)(?:\/(\d+))?\)$/);
    if (!match) continue;

    const namePart = match[1].trim();
    const value1 = parseInt(match[2], 10);
    const value2 = match[3] ? parseInt(match[3], 10) : null;

    // Parse name: split by spaces
    const nameWords = namePart.split(/\s+/);
    let firstName = "";
    let lastName = "";

    if (nameWords.length === 1) {
      // Single word — use as last name
      lastName = nameWords[0];
    } else if (nameWords.length === 2) {
      firstName = nameWords[0];
      lastName = nameWords[1];
    } else {
      // 3+ words: first one(s) are first name, last is last name
      firstName = nameWords.slice(0, -1).join(" ");
      lastName = nameWords[nameWords.length - 1];
    }

    players.push({
      firstName,
      lastName,
      displayName: namePart,
      value1,
      value2,
    });
  }

  return players;
}

/**
 * Merge stats for the same player across different stat categories.
 * Returns a unified list with all stats per player.
 */
export interface MergedPlayerStats {
  displayName: string;
  firstName: string;
  lastName: string;
  shots: number;
  duelsWon: number;
  duelsTotal: number | null;
  passesSuccessful: number;
  passesTotal: number | null;
}

export function mergePlayerStats(
  shotsList: ParsedStatPlayer[],
  duelsList: ParsedStatPlayer[],
  passesList: ParsedStatPlayer[],
): MergedPlayerStats[] {
  const map = new Map<string, MergedPlayerStats>();

  // Use normalized last name as primary key (strips dots from initials)
  const getKey = (p: ParsedStatPlayer) => {
    const ln = p.lastName.toLowerCase().trim();
    const fn = p.firstName.toLowerCase().replace(/\./g, "").trim();
    return `${ln}|${fn}`;
  };

  for (const s of shotsList) {
    const key = getKey(s);
    map.set(key, {
      displayName: s.displayName,
      firstName: s.firstName,
      lastName: s.lastName,
      shots: s.value1,
      duelsWon: 0,
      duelsTotal: null,
      passesSuccessful: 0,
      passesTotal: null,
    });
  }

  for (const d of duelsList) {
    const key = getKey(d);
    const existing = map.get(key);
    if (existing) {
      existing.duelsWon = d.value1;
      existing.duelsTotal = d.value2;
    } else {
      map.set(key, {
        displayName: d.displayName,
        firstName: d.firstName,
        lastName: d.lastName,
        shots: 0,
        duelsWon: d.value1,
        duelsTotal: d.value2,
        passesSuccessful: 0,
        passesTotal: null,
      });
    }
  }

  for (const p of passesList) {
    const key = getKey(p);
    const existing = map.get(key);
    if (existing) {
      existing.passesSuccessful = p.value1;
      existing.passesTotal = p.value2;
    } else {
      map.set(key, {
        displayName: p.displayName,
        firstName: p.firstName,
        lastName: p.lastName,
        shots: 0,
        duelsWon: 0,
        duelsTotal: null,
        passesSuccessful: p.value1,
        passesTotal: p.value2,
      });
    }
  }

  return Array.from(map.values());
}
