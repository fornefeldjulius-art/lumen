# Lernpakete und Länder-Profile

Zwei Ebenen:

1. **Kern-Pakete** (`content/packs/<id>.json`): Lernstoff nach den KMK-Bildungsstandards, bundesweit gültig.
2. **Länder-Profile** (`content/laender/<Kürzel>.json`): Prüfungsname, Teile, Zeiten, Hilfsmittel. Nur sichere
   Angaben, sonst leer und `"verifiziert": false`.

Nach jeder Änderung: `node scripts/check-content.js` (0 Fehler nötig). Ein einzelnes Paket vorab prüfen:
`node scripts/check-content.js pfad/zum/paket.json`. Neue Pakete in `content/packs/index.json` eintragen.

## Paket

```json
{
  "id": "abi-mathe-analysis",              // = Dateiname ohne .json
  "titel": "Abitur Mathe: Analysis",
  "stufe": "abitur",                       // grundschule | sek1 | abschluss10 | abitur | studium
  "fach": "mathe",                         // deutsch, mathe, englisch, biologie, chemie, physik, geschichte, politik, erdkunde, wirtschaft
  "klassen": [11, 12, 13],                 // bei studium leer
  "schulformen": ["gymnasium", "gesamtschule", "berufskolleg"],   // oder ["alle"]
  "niveau": "beide",                       // grundlegend | erhoeht | beide (pro Knoten überschreibbar)
  "grundlage": "KMK-Bildungsstandards Allgemeine Hochschulreife Mathematik",
  "texte": { "t-klima": { "titel": "…", "art": "Sachtext", "zeilen": ["Zeile 1", "Zeile 2"] } },
  "knoten": [ { "id": "ableitung-grundlagen", "titel": "Ableitung: Grundlagen", "ebene": "grundlagen",
                "voraussetzungen": ["ma-quadratisch"], "aufgaben": [ … ] } ]
}
```

- Knoten können eigene `klassen` haben (überschreibt das Paket), z. B. `[1, 2]` für Zahlen bis 20.
- `ebene`: grundlagen | aufbau | pruefung. Knoten-IDs und Aufgaben-IDs sind app-weit eindeutig
  (auch gegenüber `data/topics.json`). `voraussetzungen` dürfen auf Knoten aus anderen Paketen oder auf alte Themen zeigen.
- Mindestens 20 Aufgaben pro Knoten, gemischte Schwierigkeit.
- In `zeilen` trennt eine leere Zeile `""` Strophen oder Absätze. Sie wird als Abstand gezeigt und nicht mitgezählt.
- Ein Paket wird auf der Karte dem Bereich seines Fachs zugeordnet (Biologie/Chemie/Physik → Naturwissenschaften usw.).

## Aufgabe

Pflicht immer: `id`, `typ`, `schwierigkeit` (1–3), `frage`, `loesung`, `erklaerung` (1–3 Sätze).
Optional: `hilfsmittel` (`ohne` | `mit`, Standard `mit`), `tags`, `hinweis`.
`modus` (`kopf` | `papier`; setzt `node scripts/classify-modus.mjs` automatisch, Ausnahmen in `data/modus-ausnahmen.json`),
`loesungsweg` (optional, Liste von Schritten für Papier-Aufgaben; sonst wird die Erklärung in Schritte zerlegt),
`code` (optional, höchstens 800 Zeichen): Programmcode, der unter der Frage in Festbreitenschrift mit erhaltener
Einrückung erscheint, nur als Text. Nicht bei `fehler_antippen`, `lesetext` und `schreiben_selbstcheck`.

| typ | Felder | Hinweis |
|---|---|---|
| `mc` | `optionen`, `loesung` (eine der Optionen) | Reihenfolge wird gemischt |
| `luecke` | `frage` mit `___`; mit `optionen` = Auswahl, ohne = Eingabe (`alternativen` für weitere richtige Schreibweisen) | `einsetzen`: Text, der statt der Option in die Lücke kommt (z. B. `[",", ""]` zu „Komma“ / „kein Komma“) |
| `zuordnen` | `loesung`: 3–6 Paare `[links, rechts]` | |
| `reihenfolge` | `loesung`: 3–7 Einträge in richtiger Reihenfolge | |
| `zahl` | `loesung` Zahl, `toleranz`, `einheit` | Komma und Punkt werden akzeptiert |
| `rf_begruendung` | `loesung` true/false, `optionen` = Begründungen, `begruendung` = richtige Begründung | |
| `fehler_antippen` | `frage` mit genau einem `*falschen*` Wort, `loesung` = richtiges Wort | |
| `lesetext` | `text` = ID aus `texte`, `optionen`, `loesung` | wie mc, mit Text darüber |
| `schreiben_selbstcheck` | `loesung` = Musterlösung, `checkliste` (≥ 3), `umfang` | Selbstbewertung, ab 60 % richtig |

`text` (optional bei jedem Typ, Pflicht bei `lesetext`): ID aus `texte`. Der Text steht dann aufgeklappt über der Aufgabe.
Immer setzen, wenn die Frage sich auf einen Text des Pakets bezieht („Die Jacke“, „laut Text“, „M1“, „Z. 7“, „the article“),
sonst sieht man nur die Frage. `check-content.js` gibt dafür einen Hinweis aus. Nicht zusammen mit `hoertext`. Aufgaben mit
`text` kommen in der Tagesrunde nur als Block in der Tiefen-Aufgabe, sonst beim Üben des Themas.
Im Generator: `k.zu(JACKE).schreiben(...)` (tools/packkit.py).

Jede Aufgabe außer `lesetext` und `schreiben_selbstcheck` kann mit `"hoertext": "<id>"` an einen Hörtext gebunden werden.
Hörtexte stehen im Paket unter `hoertexte` und werden von der Sprachausgabe des Geräts vorgelesen (lokal, kostenlos):

```json
"hoertexte": { "h-interview": { "titel": "…", "kontext": "Radio interview", "stimmen": { "A": "Host", "B": "Guest" },
               "zeilen": [["A", "Welcome to the show."], ["B", "Thanks for having me."]] } }
```

Alle Texte werden nur als reiner Text angezeigt, nie als HTML.

## Länder-Profil

```json
{ "land": "NW", "name": "Nordrhein-Westfalen", "pruefungen": [
  { "id": "zp10-msa-deutsch", "name": "ZP10 Deutsch · Mittlerer Schulabschluss", "abschluss": "MSA", "fach": "deutsch", "jahr": 2026,
    "teile": [ { "name": "Erster Prüfungsteil", "minuten": 30, "hilfsmittel": "…", "formate": [] } ],
    "bonuszeit": { "minuten": 10, "teil": "…" }, "auswahlzeit": null,
    "verifiziert": true, "quelle": "…" } ] }
```

- `abschluss`: ESA | MSA | Abitur. `verifiziert: true` nur mit `quelle` und vollständigen Teilen.
- Pflichtlektüren und Jahresschwerpunkte gehören **nicht** hierher: Jeder trägt sie in der App unter
  Profil → „Meine Schwerpunktthemen“ selbst ein.
