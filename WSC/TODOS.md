# WSC Helper Tool — Offene Todos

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
- [ ] Spielereditor: Alle Felder bearbeitbar (nicht nur MW + Positionen)
- [ ] Daten-Export/Import (JSON/CSV)

## Langfristig
- [ ] Responsive Optimierungen für kleine Bildschirme
- [ ] Dark Mode
- [ ] Automatische Alters-Updates bei Saisonwechsel
