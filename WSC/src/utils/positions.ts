// Position-related utilities

export const STANDARD_POSITIONS = [
  "TW", // Torwart
  "RV", // Rechtsverteidiger
  "IV", // Innenverteidiger
  "LV", // Linksverteidiger
  "DM", // Defensives Mittelfeld
  "ZM", // Zentrales Mittelfeld
  "OM", // Offensives Mittelfeld
  "LM", // Linkes Mittelfeld
  "RM", // Rechtes Mittelfeld
  "LA", // Linker Außen/Stürmer
  "RA", // Rechter Außen/Stürmer
  "MS", // Mittelstürmer
];

export const VIRTUAL_POSITIONS: Record<string, string> = {
  "RV,RM": "RAV", // Rechtsaußenverteidiger
  "RM,RV": "RAV",
  "LV,LM": "LAV", // Linksaußenverteidiger
  "LM,LV": "LAV",
  "RM,RA": "ROM", // Rechtsoffensives Mittelfeld
  "RA,RM": "ROM",
  "LM,LA": "LOM", // Linksoffensives Mittelfeld
  "LA,LM": "LOM",
};

export function calculateVirtualPositions(
  mainPosition1: string,
  mainPosition2: string | null,
  sidePosition1: string | null,
  sidePosition2: string | null
): string[] {
  const positions: string[] = [mainPosition1];

  if (mainPosition2) {
    positions.push(mainPosition2);
  }

  // Check for virtual positions
  const positionCombos: [string | null, string | null][] = [
    [mainPosition1, mainPosition2],
    [mainPosition1, sidePosition1],
    [mainPosition1, sidePosition2],
    [mainPosition2, sidePosition1],
    [mainPosition2, sidePosition2],
    [sidePosition1, sidePosition2],
  ];

  for (const combo of positionCombos) {
    if (combo[0] && combo[1]) {
      const key = `${combo[0]},${combo[1]}`;
      const virtualPos = VIRTUAL_POSITIONS[key];
      if (virtualPos && !positions.includes(virtualPos)) {
        positions.push(virtualPos);
      }
    }
  }

  return positions;
}
