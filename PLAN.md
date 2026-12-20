# Plan: Nebenjob-Tracker

Kleine Web-App ohne Frameworks und ohne Build-Schritt. Man öffnet `index.html` direkt im Browser (file://).

## Ziel

Nebenjob-Einnahmen erfassen (Datum, Plattform, Stunden, Betrag in USD), in Euro umrechnen, Fortschritt zu den Monatszielen 20 € und 300 € zeigen und den Durchschnittsstundenlohn pro Plattform berechnen. Alles bleibt im Browser (localStorage).

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Formular, Kurs-Feld, Monatsauswahl, Zielbalken, Plattform-Tabelle, Eintragsliste |
| `style.css` | Schlichtes Layout, mobil lesbar |
| `calc.js` | Reine Rechenfunktionen ohne DOM (globale Funktionen, siehe unten) |
| `app.js` | Laden/Speichern, Formular, Rendern |
| `test.html` | Lädt `calc.js` und zeigt „OK“ oder die Liste der fehlgeschlagenen Prüfungen |

Einbindung mit normalen `<script src>`-Tags, `calc.js` vor `app.js`. Keine ES-Module, weil Browser diese über file:// blockieren.

Funktionen in `calc.js`:

- `todayLocal()` → `"YYYY-MM-DD"` aus lokaler Zeit
- `inMonth(entries, "YYYY-MM")` → Einträge des Monats
- `toEur(usd, rate)` → Euro, auf Cent gerundet
- `progress(eur, goal)` → 0 bis 100
- `platformStats(entries)` → je Plattform: Stunden, Summe $, Ø $/h

## Datenmodell

Ein localStorage-Schlüssel `nebenjob-tracker` mit JSON:

```json
{
  "rate": 0.92,
  "entries": [
    { "id": "…uuid…", "date": "2026-12-20", "platform": "Upwork", "hours": 2.5, "usd": 40 }
  ]
}
```

- `rate` = Euro pro 1 US-Dollar. Das Feld heißt „1 $ = [0,92] €“, damit niemand versehentlich den Kurs in der Gegenrichtung (1 € = 1,08 $) einträgt.
- Euro wird beim Anzeigen mit dem aktuellen Kurs berechnet, nicht gespeichert. Unter dem Kurs steht der Hinweis „Alle €-Werte nutzen diesen Kurs“ (siehe offene Frage 1).
- `id` = `crypto.randomUUID()`.
- `usd` = der Betrag, der tatsächlich ausgezahlt wurde, also nach Abzug der Plattformgebühren.

## Datum und Monat

- Das heutige Datum und der aktuelle Monat werden aus `getFullYear/getMonth/getDate` gebildet, nicht aus `toISOString()`. Sonst zeigt die App in Deutschland bis 1 bzw. 2 Uhr nachts den Vortag an.
- Der Monatsfilter vergleicht nur Text: `e.date.slice(0, 7) === month`. Dafür werden keine `Date`-Objekte erzeugt.

## Funktionen

1. **Eintrag anlegen:** Datum (Standard: heute), Plattform (Freitext mit Vorschlägen aus bisherigen Plattformen per `<datalist>`), Stunden, Betrag in USD.
   - Stunden, USD und Kurs bekommen `step="any"`, damit 2,5 h oder 12,34 $ erlaubt sind. Gelesen werden sie mit `valueAsNumber`.
   - Prüfung in JS: Plattform nach `trim()` nicht leer, Stunden > 0, Betrag ≥ 0. Andernfalls erscheint eine Meldung, und nichts wird gespeichert.
   - Plattformen werden ohne Beachtung der Groß-/Kleinschreibung gruppiert („upwork“ = „Upwork“). Angezeigt wird die zuerst verwendete Schreibweise.
2. **Eintrag löschen:** Button pro Zeile mit Rückfrage (`confirm`).
3. **Kurs:** Eine gültige Änderung (> 0) wird sofort gespeichert, und die Seite wird neu gerendert. Bei einem ungültigen Wert erscheint eine Meldung, und der letzte gültige Kurs bleibt bestehen.
4. **Monatsziele:** Monatsauswahl (`<input type="month">`, Standard: aktueller Monat). Beide Balken zeigen die €-Summe des gewählten Monats zum aktuellen Kurs. Zwei `<progress>`-Balken mit dem Text „x,xx € von 20 €“ bzw. „… von 300 €“. Die Summe wird vor dem Vergleich auf Cent gerundet. Der Balken endet bei 100 %, der Text zeigt auch einen Betrag über dem Ziel.
5. **Ø Stundenlohn (alle Monate):** Tabelle über alle Einträge mit den Spalten Plattform, Stunden, Summe $, Ø $/h und Ø €/h. Ø = Summe Betrag ÷ Summe Stunden. Das ist nicht der Mittelwert der einzelnen Stundenlöhne.
6. **Liste:** Einträge des gewählten Monats, neueste zuerst, mit $ und €.
7. **Leere Zustände:** „Noch keine Einträge in diesem Monat.“ und „Noch keine Plattformen.“

Zahlen und Währungen werden mit `Intl.NumberFormat('de-DE', …)` formatiert.

## Speicherung und Datensicherheit

- **Laden:** `JSON.parse` in `try/catch`, danach Formprüfung: `entries` muss ein Array sein und `rate` eine Zahl > 0.
- **Kaputte Daten:** Ist der Inhalt kaputt, wird der Rohtext unter `nebenjob-tracker-backup` gesichert. Ein schon vorhandenes Backup wird dabei nicht überschrieben. Danach startet die App leer und zeigt einen sichtbaren Hinweis.
- **Speichern:** nach jeder Änderung, `setItem` in `try/catch`. Schlägt das fehl (Speicher voll, privater Modus), erscheint eine Warnung. Die Daten bleiben bis zum Schließen der Seite im Speicher.
- **Kein Einschleusen von HTML:** Werte aus localStorage werden nur über `textContent` in die Seite geschrieben, nie über `innerHTML`. So kann ein Plattformname kein HTML einschleusen.
- **Hinweis in der App (ein Satz):** Die Daten liegen nur in diesem Browser. Verschieben des Ordners oder Löschen der Websitedaten löscht sie.

## Test

`test.html` nutzt eine kleine Funktion `check(name, bedingung)`. Sie sammelt Fehlschläge und schreibt sie in die Seite. `console.assert` reicht dafür nicht, weil es nie einen Fehler auslöst. Geprüft wird:

- **Monatsgrenzen:** 30.11. gehört zu November, 1.12. zu Dezember, 1.1. zum neuen Jahr.
- **Umrechnung:** Euro mit Kurs, auf Cent gerundet. Fließkommawerte wie 0,1 + 0,2 werden richtig behandelt.
- **Ø-Stundenlohn:** Summe ÷ Summe, getrennt je Plattform, Groß-/Kleinschreibung zusammengefasst.
- **Fortschritt:** 0 bei leerer Liste (nicht NaN), genau 100 %, über 100 % gedeckelt.
- **Sonderwerte:** usd 0 ist erlaubt. Bei 0 Stunden gibt es keine Division durch null.

## Bewusst weggelassen

- Bearbeiten von Einträgen (löschen und neu anlegen reicht)
- Export/Import (es gibt nur den Hinweis oben)
- automatischer Wechselkurs aus dem Netz
- Diagramme
- mehrere Währungen
- frei einstellbare Ziele

## Offene Fragen

1. **Ein Kurs für alles oder Kurs pro Eintrag?** Plan: ein Kurs, alle €-Werte werden live umgerechnet (so wie gewünscht). Alternative: Beim Anlegen wird der Kurs im Eintrag gespeichert, und alte Monate behalten ihre €-Werte. Das ändert das Datenmodell und muss deshalb vor dem Code entschieden werden.
2. ~~Ø über alle Zeit oder nur den gewählten Monat?~~ Entschieden: alle Zeit.
