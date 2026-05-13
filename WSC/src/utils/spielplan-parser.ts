/**
 * WSC Match Schedule Parser
 *
 * Parses match schedule text files exported from websoccer.ch.
 * Handles:
 *   - League matches (Spieltag)
 *   - Cup matches (Runde, Achtelfinale, Viertelfinale, Halbfinale, Finale)
 *   - European group & KO matches (Gruppenspiel, Achtelfinale, Viertelfinale, Halbfinale)
 *   - National playoff matches
 *   - Matches with and without results
 *   - Multi-line entries (tactic + opponent on separate line)
 */

/** A single parsed competition label with its best-guess competition type */
export interface CompetitionMatch {
  /** DD.MM.YY string from file */
  date: string;
  /** HH:MM string from file */
  time: string;
  /** Round label (e.g. "1. Spieltag", "Achtelfinale") */
  round: string;
  /** Ticket sales or attendance number */
  attendance: number | null;
  /** Attendance percentage (0–100) */
  attendancePercent: number | null;
  /** Formation string (e.g. "4-0-2-1-3") */
  formation: string | null;
  /** Tactic (Normal, Sehr Defensiv, Offensiv, etc.) */
  tactic: string | null;
  /** Opponent name */
  opponent: string;
  /** "H" or "A" (from "Heim"/"Auswärts" or "H"/"A") */
  homeAway: "H" | "A";
  /** Home goals (null if not yet played) */
  resultHome: number | null;
  /** Away goals (null if not yet played) */
  resultAway: number | null;
  /** Extra info like "nV" (after extra time) */
  resultNote: string | null;
  /** Best-guess competition (League, Cup, European, etc.) */
  competition: string;
}

/** Full parse result */
export interface ParseResult {
  matches: CompetitionMatch[];
  /** The inferred continental competition name, or null */
  continentalCompetition: string | null;
  /** Errors encountered during parsing */
  errors: string[];
}

/**
 * Heuristic: if a match-line has "Gruppenspiel" it's definitely a European competition.
 * We try to distinguish CL / EL / ECL based on opponents, but default to "Europapokal".
 */
function inferContinentalCompetition(matches: CompetitionMatch[]): string | null {
  const hasGroupStage = matches.some(m => m.round.toLowerCase().includes("gruppenspiel"));
  if (!hasGroupStage) return null;
  // Default: can't distinguish CL/EL/ECL from schedule alone
  // User can manually set the competition in the UI
  return "Europapokal";
}

/**
 * Guess which competition a match belongs to.
 * Heuristic:
 *   - "Spieltag" → "Meisterschaft"
 *   - "Runde" (1., 2., …) → "Cup"
 *   - "Gruppenspiel" → continental (inferred)
 *   - K.O. rounds appearing after group stage → continental
 *   - K.O. rounds appearing without prior group stage → "Cup"
 *   - "Playoff" / "Relegation" → "Playoff"
 *   - "Finale" → depends on context
 *   - "Qualifikation" → continental qualification
 */
function guessCompetition(
  round: string,
  context: { seenGroupStage: boolean; seenCupRound: boolean; groupStageDone: boolean }
): string {
  const lower = round.toLowerCase().trim();

  if (lower.includes("spieltag")) return "Meisterschaft";
  if (lower.includes("gruppenspiel")) return "Europapokal";
  if (lower.includes("qualifikation") || lower.includes("qualifying")) return "Europapokal-Quali";
  if (lower.includes("playoff")) return "Europapokal-Quali";
  if (lower.includes("relegation")) return "Playoff";
  if (lower.includes("runde") && /\d+\./.test(lower)) return "Cup";

  // Explicit round numbers (1. Runde, 2. Runde etc.) → domestic cup
  if (/\d+\.\s*runde/i.test(lower)) return "Cup";

  // K.O. rounds — need context
  if (lower.includes("achtelfinale") || lower.includes("viertelfinale") ||
      lower.includes("viertelfinal") || lower.includes("halbfinale") || lower.includes("finale")) {
    // If group stage has completed, this KO round is likely European
    if (context.groupStageDone) return "Europapokal";
    // If we saw a cup round earlier, it's domestic cup continuing
    if (context.seenCupRound) return "Cup";
    // If group stage is ongoing and no cup established, it could be either
    if (context.seenGroupStage) return "Cup"; // more likely Cup if mixed with group stage
    return "Cup";
  }

  return "Sonstiges";
}

/** Parse DD.MM.YY → ISO date string (YYYY-MM-DD) */
function toIsoDate(ddmmYY: string): string {
  const parts = ddmmYY.split(".");
  if (parts.length !== 3) throw new Error(`Invalid date: ${ddmmYY}`);
  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const year = 2000 + parseInt(parts[2], 10);
  const d = new Date(year, month, day);
  return d.toISOString().split("T")[0];
}

/** Parse "H" / "A" / "Heim" / "Auswärts" → "H" / "A" */
function parseHomeAway(raw: string): "H" | "A" {
  const t = raw.trim().toLowerCase();
  if (t === "h" || t === "heim" || t === "home") return "H";
  if (t === "a" || t === "auswärts" || t === "auswarts" || t === "away") return "A";
  throw new Error(`Unknown home/away value: "${raw}"`);
}

/** Parse "0:3" → [home, away] */
function parseResult(raw: string | null): { home: number | null; away: number | null; note: string | null } {
  if (!raw) return { home: null, away: null, note: null };
  const trimmed = raw.trim();
  // Check for extra time marker (nV, n.E., aet, pens)
  let note: string | null = null;
  let scorePart = trimmed;
  for (const marker of ["nV", "n.V.", "nE", "n.E.", "aet", "i.E.", "pens", "Golden Goal"]) {
    if (scorePart.includes(marker)) {
      note = marker;
      scorePart = scorePart.replace(marker, "").trim();
      break;
    }
  }
  const m = scorePart.match(/^(\d+)\s*:\s*(\d+)$/);
  if (!m) throw new Error(`Invalid result format: "${raw}"`);
  return { home: parseInt(m[1], 10), away: parseInt(m[2], 10), note };
}

/** Parse attendance field "30.000 | 100 %" → [attendance, percent] */
function parseAttendance(raw: string | null): { att: number | null; pct: number | null } {
  if (!raw) return { att: null, pct: null };
  const match = raw.match(/([\d.]+)\s*\|\s*(\d+)\s*%/);
  if (!match) return { att: null, pct: null };
  return {
    att: parseInt(match[1].replace(/\./g, ""), 10),
    pct: parseInt(match[2], 10),
  };
}

/**
 * Main parser entry point.
 * Accepts the full text content of a match schedule file.
 */
export function parseSchedule(text: string, userContinentCompetition?: string): ParseResult {
  const errors: string[] = [];
  const matches: CompetitionMatch[] = [];
  const context = { seenGroupStage: false, seenCupRound: false, groupStageDone: false };
  let groupStageCount = 0;
  const TOTAL_GROUP_MATCHES = 6; // Typically 6 group matches in European competitions

  // Normalize line endings and split into lines; trim but keep empty lines as separators
  const rawLines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");

  const lines = rawLines
    .map(l => l.trimEnd())
    .filter((l) => {
      // Remove truly blank lines
      if (l.trim() === "") return false;
      return true;
    });

  let i = 0;

  // Skip header row if it starts with "Datum" (column header line)
  if (lines.length > 0 && /^Datum/i.test(lines[0].trim())) {
    i = 1;
  }

  while (i < lines.length) {
    const line = lines[i];

    // Skip completely empty lines
    if (line.trim() === "") {
      i++;
      continue;
    }

    // A header line starts with a date pattern DD.MM.YY
    // Some lines use tabs, others use spaces for field separation
    const isHeader = /^(\d{2}\.\d{2}\.\d{2})[\t\s]+/.test(line);
    if (!isHeader) {
      // This line might be a continuation (tactic/opponent line for a previous header)
      // But if we have no pending header, it's an orphan line
      errors.push(`Zeile ${i + 1}: Kein Datum erkannt — übersprungen: "${line.substring(0, 40)}"`);
      i++;
      continue;
    }

    // Normalize: replace multiple spaces (but not tabs) with tabs for consistent parsing
    // First split by tabs, but also handle the space-separated format
    let fields: string[];
    if (line.includes("\t")) {
      fields = line.split("\t");
    } else {
      // Space-separated format — split by 2+ spaces
      fields = line.split(/\s{2,}/);
    }

    const date = fields[0]?.trim() || "";
    const time = fields[1]?.trim() || "";
    // Find the round field — it's after the separator column (index 3 if tab-separated, 2 if space-separated)
    let roundIdx = 3;
    if (!fields[2] || fields[2].trim() === "") {
      roundIdx = 3;
    } else if (!fields[3] || fields[3].trim() === "") {
      roundIdx = 2;
    } else {
      roundIdx = 3;
    }
    const round = fields[roundIdx]?.trim() || "";
    const attendanceRaw = fields[roundIdx + 1]?.trim() || null;
    const formation = fields[roundIdx + 2]?.trim() || null;

    if (!date || !round) {
      errors.push(`Zeile ${i + 1}: Unvollständiger Header "${line.substring(0, 50)}"`);
      i++;
      continue;
    }

    const { att, pct } = parseAttendance(attendanceRaw);

    // Next line should be the tactic/opponent/result line
    i++;
    if (i >= lines.length) {
      errors.push(`Zeile ${i + 1}: Keine Gegner-Zeile nach "${round}"`);
      break;
    }

    const detailLine = lines[i];
    // Normalize detail line too — tab or space-separated
    let detailFields: string[];
    if (detailLine.includes("\t")) {
      detailFields = detailLine.split("\t");
    } else {
      detailFields = detailLine.split(/\s{2,}/);
    }

    let tactic: string | null = null;
    let opponent: string;
    let homeAwayRaw: string;
    let resultRaw: string | null = null;

    if (detailFields.length >= 5) {
      // Full format: Tactic, (empty), Opponent, H/A, Result
      tactic = detailFields[0]?.trim() || null;
      opponent = detailFields[2]?.trim() || "";
      homeAwayRaw = detailFields[3]?.trim() || "";
      resultRaw = detailFields[4]?.trim() || null;
    } else if (detailFields.length === 4) {
      // Could be: Tactic, (empty), Opponent, H/A  OR  (empty), Opponent, H/A, Result
      const first = detailFields[0]?.trim() || "";
      const knownTactics = [
        "normal", "sehr defensiv", "defensiv", "sehr offensiv", "offensiv",
        "kontrolliert", "konter", "total defensiv", "pressing", "ballbesitz"
      ];
      if (knownTactics.includes(first.toLowerCase())) {
        tactic = first;
        opponent = detailFields[2]?.trim() || "";
        homeAwayRaw = detailFields[3]?.trim() || "";
        resultRaw = detailFields[4]?.trim() || null;
      } else if (first === "") {
        // No tactic — opponent at index 2, H/A at 3, result at 4
        opponent = detailFields[2]?.trim() || "";
        homeAwayRaw = detailFields[3]?.trim() || "";
        resultRaw = detailFields[4]?.trim() || null;
      } else {
        // Maybe fields shifted — opponent at 1, H/A at 2
        opponent = detailFields[1]?.trim() || first;
        homeAwayRaw = detailFields[2]?.trim() || "";
        resultRaw = detailFields[3]?.trim() || null;
      }
    } else if (detailFields.length === 3) {
      // Upcoming match: (empty), Opponent, Heim/Auswärts  or Tactic, Opponent, H/A
      const first = detailFields[0]?.trim() || "";
      const knownTactics = [
        "normal", "sehr defensiv", "defensiv", "sehr offensiv", "offensiv",
        "kontrolliert", "konter", "total defensiv", "pressing", "ballbesitz"
      ];
      if (knownTactics.includes(first.toLowerCase())) {
        tactic = first;
        opponent = detailFields[1]?.trim() || "";
        homeAwayRaw = detailFields[2]?.trim() || "";
      } else {
        tactic = null;
        opponent = detailFields[1]?.trim() || "";
        homeAwayRaw = detailFields[2]?.trim() || "";
      }
    } else if (detailFields.length === 2) {
      // Minimal: Opponent, H/A
      tactic = null;
      opponent = detailFields[0]?.trim() || "";
      homeAwayRaw = detailFields[1]?.trim() || "";
    } else {
      opponent = "";
      homeAwayRaw = "";
    }

    if (!opponent) {
      errors.push(`Zeile ${i + 1}: Kein Gegner erkannt für "${round}"`);
      i++;
      continue;
    }

    if (!opponent) {
      errors.push(`Zeile ${i + 1}: Kein Gegner erkannt für "${round}"`);
      i++;
      continue;
    }

    let homeAway: "H" | "A";
    try {
      homeAway = parseHomeAway(homeAwayRaw);
    } catch {
      errors.push(`Zeile ${i + 1}: Unbekanntes Heim/Auswärts "${homeAwayRaw}" für "${opponent}"`);
      i++;
      continue;
    }

    const { home: resultHome, away: resultAway, note: resultNote } = parseResult(resultRaw);

    // Update context for competition guessing
    const roundLower = round.toLowerCase();
    if (roundLower.includes("gruppenspiel")) {
      context.seenGroupStage = true;
      groupStageCount++;
      if (groupStageCount >= TOTAL_GROUP_MATCHES) {
        context.groupStageDone = true;
      }
    }
    if (/\d+\.\s*runde/i.test(roundLower)) context.seenCupRound = true;

    // Also detect group stage done if we've seen 6 gruppenspiele
    if (groupStageCount >= TOTAL_GROUP_MATCHES) {
      context.groupStageDone = true;
    }

    const competition = guessCompetition(round, context);

    // For Euro matches, use the user-provided competition name if any
    const finalCompetition =
      (competition === "Europapokal" || competition === "Europapokal-Quali")
        ? (userContinentCompetition || competition)
        : competition;

    matches.push({
      date,
      time,
      round,
      attendance: att,
      attendancePercent: pct,
      formation,
      tactic,
      opponent,
      homeAway,
      resultHome,
      resultAway,
      resultNote,
      competition: finalCompetition,
    });

    i++;

    // Check if the next line is another detail line (continuation for same match?)
    // In the observed format, each match is exactly 2 lines. Move to next.
  }

  const continentalCompetition = userContinentCompetition || inferContinentalCompetition(matches);

  return { matches, continentalCompetition, errors };
}

/**
 * Convert parsed matches to a format suitable for DB import.
 * Returns matches with ISO dates and correctly mapped competition.
 */
export function toImportFormat(matches: CompetitionMatch[], clubId: string): ImportMatch[] {
  return matches.map(m => ({
    clubId,
    gameDate: toIsoDate(m.date),
    gameType: m.homeAway === "H" ? "home" : "away",
    competition: m.competition,
    opponentName: m.opponent,
    resultHome: m.resultHome,
    resultAway: m.resultAway,
    resultNote: m.resultNote,
    tactic: m.tactic,
    formation: m.formation,
    attendance: m.attendance,
    matchday: m.round,
    sourceRound: m.round,
  }));
}

export interface ImportMatch {
  clubId: string;
  gameDate: string;
  gameType: string;
  competition: string;
  opponentName: string;
  resultHome: number | null;
  resultAway: number | null;
  resultNote: string | null;
  tactic: string | null;
  formation: string | null;
  attendance: number | null;
  matchday: string | null;
  sourceRound: string | null;
}

/**
 * Youth match schedule parser.
 * Same format as senior, but only two competition types:
 *   - "Jugendliga X" (where X is 1–6 from the leagueNumber parameter)
 *   - "Jugendcup" (Runde, Achtelfinale, Viertelfinale, Halbfinale, Finale)
 *
 * @param text Raw file content
 * @param leagueNumber 1–6, the youth league tier
 */
export function parseYouthSchedule(
  text: string,
  leagueNumber: number
): ParseResult {
  const result = parseSchedule(text);

  const leagueName = `Jugendliga ${leagueNumber}`;

  for (const m of result.matches) {
    const lower = m.round.toLowerCase();
    if (lower.includes("spieltag")) {
      m.competition = leagueName;
    } else if (
      lower.includes("runde") ||
      lower.includes("achtelfinale") ||
      lower.includes("viertelfinale") ||
      lower.includes("halbfinale") ||
      lower.includes("finale")
    ) {
      m.competition = "Jugendcup";
    } else if (lower.includes("playoff")) {
      m.competition = "Jugendcup";
    } else {
      m.competition = leagueName;
    }
  }

  result.continentalCompetition = null;
  return result;
}
