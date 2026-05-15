# WSC Helper Tool

Desktop-App für WSC-Vereinsmanagement mit Electron, TypeScript & SQLite.

## Setup

```bash
npm install
npm run build
npm start
```

## Datenbank

- Persistente SQLite-Datenbank via **sql.js** (WASM)
- Speicherort: `%APPDATA%/wsch/wsc.db`
- Schema: `src/db/schema.ts`
- Tabellen: `clubs`, `players`, `seasons`, `teams`, `games`, `gameStats`, `transfers`, `settings`, `loans`, `countries`, `playerNationalities`

## Daten importieren

```bash
npm run import:teams        # 358 Vereine aus 10 Ländern
npm run import:countries    # 249 Länder mit ISO-Codes
```

## Funktionen

- **Multi-Club**: Bis zu 2 Vereine (Mandanten), umschaltbar
- **Spieler-Management**: Hinzufügen, Bearbeiten (alle Felder inkl. WSC-ID, Daten, Nationalität mit Autovervollständigung), Verkaufen, Löschen
- **Spieler-Nationalitäten**: Bis zu 2 Staatszugehörigkeiten pro Spieler, Autocomplete per ISO3-Code oder Landesname
- **Länder-DB**: 249 Länder persistent in der Datenbank
- **WSC-Integration**: WSC-Spieler-ID, Direktlinks zu websoccer.ch
- **Formationsansicht**: Erste Mannschaft & Jugend, Formation-Selector
- **Ausberufung**: Automatische Promotion-Kandidaten (100k–2Mio MW, ≥6 Monate, nie arbeitslos)
- **Saison-Prognose**: 4 Saisons Vorausschau mit kumulativen Aufstiegen (nur neue Aufsteiger grün markiert)
- **Gewinn/Verlust**: Transfer-Historie mit Bilanz
- **Kontoprognose**: Spieltag-Simulation bis Ziel-Kontostand, sync mit Konfiguration
- **Verein-Autovervollständigung**: Teams aus der DB für neue Vereine
- **Verein aufgeben**: Mandant auflösen – Spieler, Spiele & Stats bleiben in DB
- **Formationen persistent**: Spielsysteme werden gespeichert und beim Neustart geladen
- **1.000er-Trennzeichen**: Alle Geldwerte mit Punkten formatiert (Eingabe & Ausgabe)
- **Leih-System**: Spieler ausleihen (max 5, nur Erste), verleihen (max 8), Auto-Expiry/Rückkehr
- **Spielplan-Import**: Tab-getrenntes WSC-Format parsen (Meisterschaft/Cup/Europapokal), Vorschau + Import
- **Jugend-Spielplan**: Separater Import für Jugendmannschaft mit Jugendliga 1–6 + Jugendcup
- **Pro-Spiel-Wettbewerb**: Wettbewerb pro Spiel via Dropdown änderbar
- **Spiel-Ergebnis**: Button für ungespielte Partien, nach Eingabe öffnet sich Statistik-Dialog
- **Spielstatistiken (2-Stufen)**: Stage 1 = Text-Paste (Torschüsse/Zweikämpfe/Pässe), Stage 2 = Player-Liste mit Toren/Vorlagen/Schüssen/Zweikämpfen/Pässen/Karten/Note/Minuten (max 16 pro Team)
- **Spieler-Erstellung aus Stats**: Gegner-Spieler aus Matchstats in DB anlegen (verknüpft mit Gegner-Verein)
- **Scouting**: Positions-Filter, Prozent-Filter (Zweikämpfe/Pässe), Top 15 + mind. 2 eigene Spieler, Detail-Fenster pro Spiel
- **Karten-Statistiken**: Gelb/Gelb-Rot/Rot als separate Zähler für Karriere-Aggregation
- **Team-Trennung**: `teamType`-Spalte für saubere Trennung Erste Mannschaft / Jugend
- **DB-Pfad konfigurierbar**: Über Konfiguration-Tab änderbar, in config.json persistiert
- **DB-Default-Pfad**: Fallback auf `%APPDATA%/wsch/wsc.db` wenn keine config.json existiert

## Voraussetzungen

- Node.js LTS

## Entwicklung

```bash
npm run dev     # TypeScript-Watch + Electron
npm run build   # Kompilieren
npm start       # Build & Start
```

## ⚠️ Shipping / Distribution

```bash
del %APPDATA%\wsch\wsc.db
npm run import:teams
```

## Entwicklung

```bash
npm.cmd run dev
```

## Typecheck

```bash
npm.cmd run typecheck
```

## Testablauf

1. App starten (`npm.cmd run start`)
2. Im Tab Teams ein Team anlegen
3. Im Tab Spieler einen Spieler anlegen und dem Team zuweisen
4. In der Spielerliste Team wechseln und Spieler loeschen testen
5. In Settings Werte speichern und App neu starten
6. Pruefen, ob Teams/Spieler/Settings nach Neustart erhalten bleiben
