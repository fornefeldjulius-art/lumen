# Lernpakete und Angaben der Bundesländer

Zwei Ebenen:

1. **Kern-Pakete** (`content/packs/<id>.json`): Lernstoff nach den KMK-Bildungsstandards, bundesweit gültig.
2. **Bundesländer** (`content/laender/<Kürzel>.json`): welche zentralen Prüfungen es gibt, wer sie schreibt, Termine, Teile,
   Zeiten, Hilfsmittel und Stoff. Nur aus amtlichen Quellen. Was nicht veröffentlicht ist, bleibt leer, und Lumen sagt das.

`data/regeln.json` enthält die Merksätze, je Thema eine Liste mit zwei bis vier kurzen Sätzen und einem Beispiel. Sie stehen beim Lernen
hinter „Regel ansehen“, im Fenster eines Themas auf der Karte und auf dem Spickzettel. Gehört ein Satz zu einer Aufgabenart, die nicht
in jeder Prüfung drankommt, steht dort `{ "merkmal": "binom", "text": "(a + b)² = …" }`. Fällt das Merkmal für eine Prüfung weg,
fehlt auch der Satz auf dem Spickzettel. `merkmal` darf eine Liste sein, dann muss alles davon wegfallen. `wie` leiht einem Thema
die Sätze eines anderen.

Nach jeder Änderung: `node scripts/check-content.js` (0 Fehler nötig). Ein einzelnes Paket vorab prüfen:
`node scripts/check-content.js pfad/zum/paket.json`. Neue Pakete in `content/packs/index.json` eintragen.

Das Skript meldet auch schiefe Texte: „Jahr(en)“ oder „Tag(e)“, zwei Punkte hintereinander, „In welchem Jahr:“ und „steigt von 20 auf 18“.
Erlaubt sind „Schulleiter(in)“ und „Freiwillige(r)“. Jede Frage ist ein ganzer Satz und allein verständlich, denn Aufgaben kommen gemischt.

**Auswahlfragen:** Die richtige Antwort darf nicht an ihrer Länge zu erkennen sein. In jedem Paket ist sie bei höchstens 35 % der Fragen die längste und
bei höchstens 10 % mehr als anderthalbmal so lang wie die längste falsche, sonst meldet das Skript einen Fehler. Also: richtige Antwort kurz, der Rest
kommt in die Erklärung. Falsche Antworten sind echte Verwechslungen, eindeutig falsch und etwa gleich lang. Achtung beim Kürzen: Kurze Antworten kann man
auch eintippen („Freie Antwort“). Gibt es zwei richtige Wörter, bleiben beide stehen, zum Beispiel „eigentlich / tatsächlich“.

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
`geprueft` (optional, Jahr und Monat, zum Beispiel `"2027-01"`): wann zuletzt in der Quelle nachgesehen wurde. Pflicht bei jeder Aufgabe, deren Antwort oder
Erklärung sich ändern kann (Ämter, Mitglieder, Ranglisten, Termine, Gesetze mit Zahl oder Frist). Gilt genauso in `data/tasks/`. Die App zeigt es nicht.
`check-content.js` nennt alle, die älter als zwölf Monate sind. Im Generator: `t.geprueft('2027-01', 'geu16')` vor `t.done()`, `P.geprueft(...)` vor `P.save()`.
Besser gleich so fragen, dass nichts veraltet. „derzeit“, „aktuell“ und „die nächsten“ nur mit Jahr im selben Text.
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
Hörtexte stehen im Paket unter `hoertexte` und werden mit `tools/hoertexte_ton.py` aufgenommen. Nur ohne Aufnahme
spricht das Gerät. In der Tagesrunde kommen sie als Block, dafür braucht jeder mindestens drei Fragen der Arten `mc`, Zahl oder richtig/falsch:

```json
"hoertexte": { "h-interview": { "titel": "…", "kontext": "Radio interview", "stimmen": { "A": "Host", "B": "Guest" },
               "zeilen": [["A", "Welcome to the show."], ["B", "Thanks for having me."]] } }
```

Alle Texte werden nur als reiner Text angezeigt, nie als HTML.

## Bundesland

Regeln: Eine Zahl kommt nur hinein, wenn sie im amtlichen Dokument selbst gelesen wurde (Ministerium, Landesinstitut,
Bildungsserver, Amtsblatt, Landesrecht). Nichts aus dem Gedächtnis, nichts von einem anderen Land, nichts aus privaten Seiten.
`js/schule.js` sucht zu jedem Profil die Prüfungen heraus, `js/pruefung.js` macht daraus Modul, Termine, Stoff und Übungsprobe.
Kein Land hat im Code einen Sonderfall.

```json
{ "land": "BW", "name": "Baden-Württemberg",
  "quellen": {                              // jede Angabe verweist auf einen Schlüssel von hier
    "rs-ausf": { "titel": "Kultusministerium …, Ausführungsbestimmungen 2027", "url": "https://…", "stand": "07.09.2026", "geprueft": "2026-12-30" } },
  "pruefungen": [ {
    "id": "bw-rsa",                         // bleibt für immer gleich, daran hängen Termine, Fahrplan und Ziel
    "ziel": "Abitur",                       // nur beim Abitur und der ZP10, sonst ist die id das Ziel
    "name": "Realschulabschlussprüfung",    // „lang“: Name in der Zielfrage, „amtlich“: Titel des Aufklappers, falls anders
    "kurz": "Abschlussprüfung",             // vor dem Fach im Kalender: „Abschlussprüfung Mathe“
    "bis": "zur Realschulabschlussprüfung", // „Fahrplan bis …“
    "abschluss": "MSA",                     // ESA | MSA | Abitur, bestimmt den Stoff (data/stoff.json)
    "hinweis": "Ein Satz, der über allem steht.", "quelle": "wege",
    "fuer": [ { "schulen": ["Realschule"], "klassen": [10], "ueblich": [9, 10] } ],
    "jahre": { "2027": { "uhr": "9:00", "quelle": "rs-termine",
      "termine": [ { "fach": "de", "datum": "2027-04-27", "nach": "2027-06-03" } ],
      "dazu": [ { "name": "Mündliche Prüfung", "von": "2027-06-28", "bis": "2027-07-09" } ] } },
    "faecher": { "ma": { "gilt": [2027], "quelle": "rs-ausf", "hinweis": "…", "teile": [
      { "name": "Teil A1", "min": 45, "ohne": true, "hilfen": "nur Zeichengeräte", "pause": 20, "art": ["ohne"] },
      { "name": "Teil A2 und Wahlteil B", "min": 165, "hilfen": "Taschenrechner, Formelsammlung", "art": ["mit"] } ] } },
    "stoff": { "ma": { "ohne": ["ma-trigo", "+median"], "quelle": "bp-ma" } } } ],
  "keine": [ { "schulen": ["Gymnasium"], "klassen": [9, 10], "satz": "Am Gymnasium gibt es …", "quelle": "wege" } ] }
```

- `fuer`: Schulformen wie in `js/schule.js` („Sonstige“ = andere Schule, „Berufliches Gymnasium“ = Berufskolleg mit diesem
  Bildungsgang), `klassen` als Liste oder `"ende"` (letzte Klasse vor dem Abitur), `g8: true` oder `false`, falls es darauf
  ankommt. `ueblich` belegt das Ziel vor: `true` oder die Klassen, in denen das gilt. `kann: true`: An dieser Schulform schreibt sie nur,
  wer sie ausnahmsweise braucht (am Gymnasium ohne Versetzung). Dann steht dort der Satz aus `keine`, und man kann sie als Ziel wählen.
- `jahre`: Schlüssel ist das Kalenderjahr der Prüfung. Fehlt es (oder ist `jahre` leer), fragt Lumen im Schuljahr der Prüfung bei jedem
  schriftlichen Fach nach dem Tag. Mit dem eingetragenen Tag gibt es den Fahrplan wie überall. `uhr` und `nach` fehlen, wenn das Land sie nicht nennt. Beginnen die Fächer
  zu verschiedenen Zeiten, steht bei `uhr` ein Objekt: `{ "de": "8:00", "*": "8:30" }`, `*` für alle übrigen. Legt die Schule den Beginn
  in einem Rahmen fest, geht auch `"zwischen 8:00 und 8:15"` oder `"spätestens 9:00"`. Nennt das Land zu einem Fach nur den Zeitraum, steht beim Termin `von`
  und `bis` statt `datum`. Lumen fragt dann beim Eintragen nach dem Tag. Beim Termin gibt `name` einen eigenen Fachnamen, `niveau` das
  Niveau (`eA`, `gA`), `einzeln: true` heißt: Fach zur Wahl, wird einzeln eingetragen.
  `quelle` darf eine Liste sein, wenn der Beginn in einem anderen Dokument steht als die Termine.
- `wahl: true`: Fächer sucht man sich aus (Abitur), jeder Termin wird einzeln eingetragen. `niveaus` nennt die Namen des Landes:
  `{ "eA": "Leistungskurs", "gA": "Grundkurs" }`. Zwei Niveaus gehen in jeder Prüfung, auch in Klasse 10 (Bremen: „erweitertes Niveau“).
  Die Wahl steht im Profil unter `niveau`, außerhalb des Abiturs mit dem Abschluss davor (`MSA-ma`), damit sie nicht ins Abitur rutscht.
- `faecher`: `gilt` sind die Jahre, für die das Dokument gilt. Fehlt das eigene Jahr, zeigt Lumen die Angaben mit der Jahreszahl.
  `quelle` darf hier auch eine Liste sein, wenn Zeiten und Hilfsmittel in verschiedenen Dokumenten stehen.
  Statt `teile` gehen `niveaus: { eA: { teile … }, gA: { … } }` oder `satz` (wird nicht geschrieben). `gesamt`: eine Zeit für
  alle Teile, dann haben die Teile höchstens `max` oder gar keine Zeit (die Übungsprobe teilt dann selbst auf). `restzeit`: Was in Teil 1 übrig bleibt, gilt in Teil 2. `zweimal`: Hörtexte
  laufen zweimal. `lektuere`: je Jahr ein Satz, nur als Hinweis.
- `teile`: `min` Minuten, `ca` ungefähr, `dazu` Bonus- und Auswahlzeit, `pause` danach, `ohne` ohne Hilfsmittel, `hilfen` für den
  Satz „Erlaubt: …“ (`nicht veröffentlicht`, wenn das Land keine nennt, `stehen hier noch nicht`, wenn sich die amtliche Datei nicht lesen
  ließ, `sagt dir deine Schule`), `fehlt`, was Lumen in diesem Teil nicht üben kann. Ein Teil mit
  `fehlt`, aber ohne `art`, fällt in der Übungsprobe ganz weg. Ohne beides heißt: Das Land sagt nicht, was drankommt, dann gibt es keine
  Übungsprobe. `art` sagt, was drankommt: `ohne`, `mit` (Mathe,
  Naturwissenschaften), `sachtext`, `literatur`, `lesen`, `sprache`, `rechtschreibung`, `grammatik`, `wortschatz`, `schreiben`
  (höchstens in einem Teil), `sprachmittlung`, `hoeren`, `aufsatz` (keine Übungsprobe).
- `stoff`: `ohne` lässt Themen (`ma-trigo`) oder Merkmale (`+median`) weg, `dazu` holt zurück, was `data/stoff.json` für den Abschluss
  streicht. `gA` gilt nur im grundlegenden Niveau, `jahr` nur in einem Prüfungsjahr. `schreiben` nennt die Arten von
  Schreibaufgaben, `quelle` darf auch eine Liste sein. `gewichte` nur mit Quelle: `{ "anteile": { "Analysis": 3, … }, "quelle": "…" }`, Schlüssel sind die Bereiche
  aus `data/modules`.
- `keine`: der Satz für Schulformen ohne zentrale Prüfung. Alles, was sonst keine hat, braucht hier einen Eintrag. `quelle` ist ein Schlüssel oder eine Liste.
- `modul`, `zusatz`, `generalprobe`, `alteNamen` hat nur die ZP10: ein Modul von Hand, weitere Module dazu, die echte Generalprobe
  und Namen aus alten Fassungen, an denen Lumen eingetragene Termine erkennt. Die Liste `generalprobe` am Ende von `NW.json`
  gehört zur Generalprobe (`werkstatt/generalprobe/SCHNITTSTELLEN.md`).

`data/stoff.json` sagt für alle Länder, was zum Ersten Schulabschluss, zum Mittleren Schulabschluss und zum Abitur gehört (nach den
Bildungsstandards der KMK), und welche Aufgaben ein Merkmal haben. Themen, die in einer Prüfung nicht drankommen, fehlen nur dort,
nicht auf der Karte und in der Tagesrunde.

Nach jeder Änderung: `node scripts/check-content.js` (Aufbau, amtliche Seiten) und `node tools/schule.test.mjs` (Werktage, Nachtermine,
wer schreibt was, Übungsproben). Übersicht über alle Länder: `LAENDER-STAND.md`.
