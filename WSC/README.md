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

## Teams importieren

```bash
npm run import:teams
```

Importiert 358 Vereine aus 10 Ländern in die `teams`-Tabelle.

## Funktionen

- **Multi-Club**: Bis zu 2 Vereine (Mandanten), umschaltbar
- **Spieler-Management**: Hinzufügen, Bearbeiten (alle Felder inkl. WSC-ID, Daten), Verkaufen, Löschen
- **WSC-Integration**: WSC-Spieler-ID, Direktlinks zu websoccer.ch
- **Formationsansicht**: Erste Mannschaft & Jugend, Formation-Selector
- **Ausberufung**: Automatische Promotion-Kandidaten (100k–2Mio MW, ≥6 Monate, nie arbeitslos)
- **Saison-Prognose**: 4 Saisons Vorausschau mit kumulativen Aufstiegen
- **Gewinn/Verlust**: Transfer-Historie mit Bilanz
- **Kontoprognose**: Spieltag-Simulation bis Ziel-Kontostand, sync mit Konfiguration
- **Verein-Autovervollständigung**: Teams aus der DB für neue Vereine
- **Verein aufgeben**: Mandant auflösen – Spieler, Spiele & Stats bleiben in DB
- **Formationen persistent**: Spielsysteme werden gespeichert und beim Neustart geladen
- **1.000er-Trennzeichen**: Alle Geldwerte mit Punkten formatiert (Eingabe & Ausgabe)
- **Leih-System**: Spieler ausleihen (max 5, nur Erste), verleihen (max 8), Auto-Expiry/Rückkehr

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
