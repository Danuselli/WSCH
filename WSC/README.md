# WSCH Desktop App

Desktop-App-Grundgeruest mit Electron und TypeScript.

## MVP-Funktionen

- Tab-Navigation: Dashboard, Teams, Spieler, Settings
- Lokale Datenspeicherung als JSON im Electron UserData-Ordner
- Teams anlegen und loeschen
- Spieler anlegen, Team zuweisen/wechseln und loeschen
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
