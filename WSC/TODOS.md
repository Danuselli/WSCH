# WSC Helper Tool — Offene Todos

## Erledigt (Session 2026-05-13)
- [x] Spielplan-Parser: Tab-getrenntes WSC-Format parsen (Datum, Runde, Taktik, Gegner, Ergebnis, Zuschauer)
- [x] Automatische Wettbewerbserkennung: Meisterschaft/Cup/Europapokal/Playoff
- [x] Spielplan-Import in Saison-Tab integriert (mit Parse-Vorschau, Overwrite)
- [x] Jugend-Spielplan-Parser + Import in Jugendsaison-Tab (Jugendliga 1–6, Jugendcup)
- [x] Pro-Spiel Wettbewerb-Änderung via Dropdown in Spiele-Tabelle
- [x] Erweiterte Spielstatistiken: Torschüsse/Zweikämpfe/Pässe → Player-Liste mit Toren/Vorlagen/Schüssen/Karten/Note/Minuten (max 16)
- [x] Player-Matching-Dialog mit Vorname/Nachname/Position/WSC-ID/Nationalität/Geburtsdatum/Marktwert
- [x] Zuordnen erzeugt DB-Spieler (Gegner mit Gegner-Verein verknüpft)
- [x] DB-Schema: games um Ergebnis/Taktik/Formation/Zuschauer/teamType erweitert
- [x] DB-Schema: gameStats um duelsTotal/passesTotal/yellowCards/yellowRedCards/redCards/minutesPlayed/shots erweitert
- [x] Länder-DB: 249 Länder mit ISO-Codes, Autocomplete per ISO3/Name
- [x] Spieler-Nationalitäten: Bis zu 2 Staatszugehörigkeiten pro Spieler
- [x] Scouting: Positions-Filter, Prozent-Filter (Zweikämpfe/Pässe), Top 15 + mind. 2 eigene
- [x] Spiel-Ergebnis: Button für ungespielte Partien, danach Stats-Dialog
- [x] Team-Trennung: teamType-Spalte für saubere Trennung Erste Mannschaft / Jugend
- [x] Gegner-FK: Gegner automatisch mit Teams-Tabelle verknüpft
- [x] Noten: Komma-Unterstützung, Bereich 1,0–6,0
- [x] Kaderprognosen: Nur neue Aufsteiger grün markiert
- [x] parseYouthSchedule(), games:update-competition Handler
- [x] playerNationalities, countries Tabellen + Indizes
- [x] import-countries.mjs Script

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

## Erledigt (Session 2026-05-11)
- [x] Spielplan-Parser: Tab-getrenntes WSC-Format parsen (Datum, Runde, Taktik, Gegner, Ergebnis, Zuschauer)
- [x] Automatische Wettbewerbserkennung: Meisterschaft/Cup/Europapokal
- [x] Spielplan-Import in Saison-Tab integriert (mit Parse-Vorschau, Overwrite)
- [x] Jugend-Spielplan-Parser + Import in Jugendsaison-Tab (Jugendliga 1–6, Jugendcup)
- [x] Pro-Spiel Wettbewerb-Änderung via Dropdown in Spiele-Tabelle
- [x] Erweiterte Spielstatistiken: Torschützen, gewonnene Zweikämpfe, erfolgreiche Pässe pro Team
- [x] Player-Matching-Dialog: Abgleich abgekürzter Vornamen mit DB-Spielern
- [x] DB-Schema: games um Ergebnis/Taktik/Formation/Zuschauer erweitert, gameStats um Zweikämpfe/Pässe/Gegner
- [x] parseYouthSchedule(), games:update-competition Handler, wsch-api.js aktualisiert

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

## Erledigt (Session 2026-05-13)
- [x] Spielplan-Parser + Import (Saison/Jugendsaison Tabs)
- [x] Pro-Spiel Wettbewerb-Dropdown
- [x] Jugend-Spielplan-Parser (Jugendliga 1–6, Jugendcup)
- [x] 2-Stufen Spielstatistiken (Text-Paste → Player-Liste, max 16)
- [x] Player-Matching + DB-Spieler-Erstellung aus Stats
- [x] Länder-DB: 249 Länder, Autocomplete, Nationalitäten
- [x] Scouting: Positions/Prozent-Filter, Top 15 + 2 eigene
- [x] `teamType`-Trennung Erste/Jugend
- [x] Gegner-FK, Karten (Gelb/Gelb-Rot/Rot), Noten 1,0–6,0
- [x] DB: duelsTotal, passesTotal, yellowCards, yellowRedCards, redCards, shots
- [x] Kaderprognosen: Nur neue Aufsteiger grün
