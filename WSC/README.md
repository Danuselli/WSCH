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
- Speicherort: `%APPDATA%/wsc/wsc.db`
- Schema: `src/db/schema.ts`

## Teams importieren

```bash
npm run import:teams
```

Importiert 358 Vereine aus 10 Ländern in die `teams`-Tabelle.

## ⚠️ Shipping / Distribution

Vor dem Shipping die Datenbank zurücksetzen oder eine frische DB ausliefern:

```bash
# Frische DB ohne Testdaten (nur Schema + Teams)
del %APPDATA%\wsc\wsc.db
npm run import:teams
```

**Niemals** die Entwicklungs-DB mit Testspielern/-clubs mitshippen.
Die importierten 358 Teams sind als Stammdaten okay.
- Dashboard-Kennzahlen (Teams, Spieler, Durchschnitts-Rating)
- Persistente App-Settings (Club Name, Saison, Notiz)

## Voraussetzungen

- Node.js LTS

## Start

```bash
npm.cmd run start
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
