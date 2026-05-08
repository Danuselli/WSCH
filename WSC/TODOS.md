# WSC Helper Tool — Offene Todos

## Erledigt (Session 2026-05-08)
- [x] Leih-System: Spieler ausleihen (max 5), nur Erste Mannschaft, Auto-Expiry +1 Saison
- [x] Leih-System: Spieler verleihen (max 8), Auto-Rückkehr +1 Saison, Rückberufung
- [x] Loans-Tab mit Listen, Formularen, Beenden/Zurückberufen-Buttons
- [x] Query-Filter: Geliehene nur in Erste Mannschaft, Verliehene ausgeblendet

## Erledigt (Session 2026-05-07)
- [x] Verein-Autovervollständigung aus Teams-DB (statt Hardcoded-Liste)
- [x] DB-Pfad-Fix: import-teams.mjs schreibt jetzt nach `wsch` (nicht `wsc`)
- [x] Vereins-Formationen persistent (settings.formations, save/load)
- [x] Verein aufgeben: Mandant auflösen, Spieler/Stats bleiben in DB
- [x] Spielereditor: alle Felder inkl. WSC-ID, Geburts-/Kaufdatum, Name, arbeitslos
- [x] players:update-full Handler für komplette Spieler-Updates
- [x] get-by-id gibt jetzt wscPlayerId zurück
- [x] save-settings-btn Event-Listener nachgerüstet
- [x] Kontostand-Sync: Konfiguration ↔ Kontoprognose bidirektional
- [x] Gewinn/Verlust: column-index-Bug gefixt (.all() ohne Parameter)
- [x] Duplikat-Prüfung: query-parameter Bug gefixt, prüft jetzt DB-weit
- [x] update-existing: setzt jetzt auch clubId (Spieler-Vereinswechsel)
- [x] 1.000er-Trennzeichen: alle Geld-Eingaben als money-input mit Formatierung
- [x] Erste/Jugend-Query: assignedTeam hat Vorrang, korrekte Altersberechnung
- [x] Kein ↓-Button für Spieler ≥22 (serverseitig + UI)
- [x] Promotion-Prognose: nur Jugendspieler, kein Alters-Upperbound, kumulativ
- [x] Projektion: „Aufsteiger"-Liste zeigt nur neue dieser Saison

## Erledigt (Session 2026-05-06)
- [x] Farbgebung HP2 & Nebenpositionen deutlich verstärkt (blau/gelb)
- [x] Hoch-/Runterstufen gefixt (Case-Sensitivity-Bug In-Memory-DB)
- [x] Herunterstufen: ≥22 statt >22 (nach dem 22. Geburtstag gesperrt)
- [x] Spieler-Verteilung: Round-Robin pro Positionsgruppe (keine Duplizierung)
- [x] Team-Zuordnung & Projektion: Alter am Saison-Stichtag (1.1./1.7.)
- [x] Ausberufung: 100k–2Mio MW, ≥6 Monate, nie arbeitslos
- [x] Gewinn/Verlust: Kauf-Transfer beim Anlegen, Spielername-Fix, WSC-Links
- [x] Duplikat-Prüfung: WSC-ID + Name/Geburtstag, inkl. verkaufter Spieler
- [x] Duplikat-Update: Reaktivierung (deletedAt/sellPrice → null)
- [x] Verkaufen-Modal statt prompt() (Electron-Kompatibilität)
- [x] wsch-api.js: IIFE-Fix (kein SyntaxError mit contextBridge)
- [x] Finanzprognose: Jugend/Erste + Heim/Auswärts + Spieltag-Logik
- [x] WSC-Spieler-ID: neues Attribut, Links zu websoccer.ch
- [x] WSC-Links öffnen im externen Browser (shell.openExternal)
- [x] Projektion: getrennte Formationen pro Saison & Team (0–3)
- [x] 11-Spieler-Indikator (grün/rot) im Formation-Selector
- [x] Formation-Selector breiter (eine Zeile, nowrap)
- [x] Live-Update der Projektionen gefixt (onchange + String-Konkat)
- [x] Umbenennung: „WSC Helper Tool"
- [x] SQLite-Datenbank: sql.js mit File-Persistenz (userData/wsc.db)
- [x] Formation-Validierung: Warnung bei ≠11 Spielern
- [x] Multi-Club: Max 2 Mandanten, Spielerliste club-übergreifend
- [x] Teams-Tabelle: Land + Bulk-Import, Gegner-Datenmodell für Ligaspiel/Cup/Intl.
- [x] Teams-Import: 358 Vereine aus 10 Ländern in DB geladen

## Erledigt (Session 2026-05-05)
- [x] Source-Dateien aus dist/ wiederhergestellt
- [x] Spieler in Mannschafts-Tabs, Formationsansicht, Multi-Position
- [x] Promote/Demote, leere Spalten ausblenden, Pitch-Höhe dynamisch

## Kurzfristig
- [ ] Tastatur-Shortcuts (Enter in Modals, Tab-Wechsel)
- [ ] DB-Reset-Funktion (frische DB ohne Testdaten für Shipping)

## Mittelfristig
- [ ] Spielstatistiken & Match-Erfassung UI
- [ ] Saison-Management ausbauen (Spielplan, Ergebnisse)
- [ ] Daten-Export/Import (JSON/CSV)

## Langfristig
- [ ] Responsive Optimierungen für kleine Bildschirme
- [ ] Dark Mode
- [ ] Automatische Alters-Updates bei Saisonwechsel
