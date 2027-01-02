# Lumen

Online: https://fornefeldjulius-art.github.io/lumen/

Lern-Webseite fürs Handy: jeden Tag eine ruhige Runde, dazu eine Gehirn-Karte,
die heller leuchtet, je mehr du kannst. Reines HTML, CSS und JavaScript, ohne Server, 0 Euro.

## Online stellen mit GitHub Pages (einmalig, etwa 10 Minuten)

1. Auf https://github.com anmelden (oder kostenlos registrieren).
2. Oben rechts **+** → **New repository**. Name: `lumen`. **Public** wählen
   (GitHub Pages ist im Gratis-Konto nur für öffentliche Repositories frei). **Create repository**.
3. Auf der neuen Seite auf **uploading an existing file** klicken.
4. Im Explorer den Ordner `Documents\lumen\upload` öffnen, mit Strg+A alles auswählen und ins Browserfenster ziehen.
   (Der Ordner enthält genau die Dateien, die online gebraucht werden. Neu bauen: siehe „Für Entwicklung“.)
5. Unten auf **Commit changes** klicken und warten, bis alles hochgeladen ist.
6. Oben auf **Settings** → links **Pages**. Bei **Source**: „Deploy from a branch“, Branch **main**, Ordner **/ (root)**,
   dann **Save**.
7. Nach 1 bis 2 Minuten steht oben auf der Pages-Seite der Link, etwa `https://DEINNAME.github.io/lumen/`.
8. Auf dem iPhone: Link in **Safari** öffnen → Teilen-Knopf → **Zum Home-Bildschirm**.
   Die App auf dem Home-Bildschirm einmal öffnen und den Code eingeben. Danach läuft sie auch offline.

**Wichtig zu wissen**
- Die Home-Bildschirm-App auf dem iPhone hat einen eigenen Speicher, getrennt von Safari. Lerne immer in derselben App.
- Der Fortschritt liegt nur auf dem Gerät. Unter **Profil → Einstellungen** sicherst du ihn als Datei.
- Das Repository ist öffentlich: Wer den GitHub-Link kennt, kann Code und Aufgaben lesen. Die Sperre schützt die App,
  nicht die Dateien. Im Code steht nur der SHA-256-Hash des Codes, nie der Code selbst.

## Duelle

Unter **Profil → Duell** spielst du 8 Aufgaben und schickst den Link (WhatsApp, iMessage …). Wer ihn öffnet,
braucht den Lumen-Code, spielt dieselben Aufgaben und schickt das Ergebnis als Link zurück. Öffne ihn, dann siehst du
den Vergleich. Es gibt keinen Server: alles steckt im Link. Auf dem iPhone öffnen Links aus Nachrichten in Safari, nicht
in der App auf dem Home-Bildschirm. Dafür gibt es unter **Duell** den Knopf **Link einfügen**: ganze Nachricht kopieren,
einfügen, fertig. Vor dem Start fragt Lumen nach der Klasse der anderen Person, damit die Aufgaben zu beiden passen.

## Lernpakete und Länder-Profile (Lernstoff-Plan)

Neuer Lernstoff kommt als Paket nach `content/packs/` (Format in `content/FORMAT.md`).
Prüfen mit `node scripts/check-content.js`. Pakete erscheinen automatisch als Punkte auf
der Karte im Bereich ihres Fachs. Selbsttest aller Paketaufgaben: `tools/selftest.html` (mit `?paket=…` für ein
einzelnes Testpaket). Pakete erzeugen: `python tools/pack_abi_ma_analysis.py`, `pack_abi_de_literatur.py`, `pack_abi_en_skills.py`, `pack_gs_mathe.py`, `pack_studium_brueckenkurs.py`, `pack_studium_statistik.py`, `pack_studium_bwl.py`, `pack_studium_vwl.py`, `pack_studium_programmieren.py` usw. (Baukasten `tools/packkit.py`),
Zahlen gegenrechnen: `python tools/verify_math.py`.

## Prüfungen je Bundesland

Welche zentrale Prüfung man mit welchem Bundesland, welcher Schulform und welcher Klasse schreibt, steht in
`content/laender/<Land>.json`: Termine, Beginn, Prüfungsteile, Minuten, Hilfsmittel und Stoff, jede Angabe mit Quelle. Daraus baut
Lumen Prüfungstrainer, Termine, Fahrplan, Spickzettel und Übungsprobe. Der Aufbau steht in `content/FORMAT.md` unter „Bundesland“,
was je Land drin ist und was fehlt, in `LAENDER-STAND.md`. Neue Termine brauchen keinen neuen Code.

- **Nur amtliche Quellen.** Eine Zahl kommt erst hinein, wenn sie im Dokument selbst gelesen wurde. Was nicht veröffentlicht ist, bleibt leer.
- **Danach prüfen:** `node scripts/check-content.js`, `node tools/schule.test.mjs` und `node tools/ui-laender.mjs`.

## Prüfungstrainer-Module

Die Module zu den Prüfungen der Bundesländer entstehen von selbst. Alle übrigen sind JSON-Dateien in `data/modules/` und stehen in
`data/modules/index.json`. Ein neues Modul braucht keinen neuen Code: Datei anlegen (Vorlage `studium-grundlagen.json`), in
`index.json` eintragen, hochladen. Aufbau: `id`, `name`, `long`, `region`, `suggest` (`examTypes`, `stages`, `grades`, `lands`: für wen
es das Modul gibt) und `sections` mit `title`, `note`, `topics` (IDs aus `data/topics.json`), optional `writing` (IDs aus
`data/writing.json`) und `special` (z. B. Kopfrechen-Modus).
Module mit `baukasten` liefern die Abschnitte für die Prüfungen der Länder.

## Bereiche der Karte erweitern

Die Bereiche entstehen mit Python-Skripten in `tools/` (`area_nw.py`, `area_ges.py`, `area_wi.py`, `area_lo_ge.py`,
`area_aw.py`, `area_abi.py`, Bausteine in `areakit.py`). Jedes Thema hat `grades` (Klassen), `schools` (Schulformen),
`skills` (passend zu den Schwierigkeiten der Einrichtung) und `level` (1 Grundlagen, 2 Aufbau, 3 Prüfungsniveau).
Neue Aufgaben immer hinten anhängen, damit die IDs gleich bleiben.

## Datenschutz und Sicherheit

Keine KI, kein Server, keine Konten, keine Tracker. Alles liegt in IndexedDB auf dem Gerät. Daten verlassen das Gerät
nur über „Fortschritt exportieren“, „Stoff exportieren“ und Duell-Links, die du selbst auslöst. Strenge Content Security
Policy (nur eigene Dateien, `wasm-unsafe-eval` nur für die Texterkennung). Importierte Dateien werden vollständig
geprüft und nur als Text angezeigt. Texterkennung: Tesseract.js liegt in `vendor/tesseract/` (Lizenzen dort).

## Später etwas ändern

Nie einzelne Dateien hochladen, immer die ganze Fassung mit neuer Nummer (Ablauf unter „Für Entwicklung“). Einzelne Dateien
kommen auf keinem Handy an.

So kommt ein Update aufs Handy: Beim Öffnen lädt die neue Fassung im Hintergrund in ihren eigenen Speicher. Erst wenn alles da
ist, wird umgeschaltet. Zu sehen ist sie beim nächsten Start oder wenn du in die App zurückkehrst und gerade nichts offen ist.
Reißt die Verbindung ab, läuft die alte Fassung vollständig weiter, und der nächste Start lädt den Rest.

## Neue Aufgaben ergänzen

Jedes Thema ist eine Datei in `data/tasks/`. Die Themen und die Karte stehen in `data/topics.json`
(`requires` = welche Themen vorher leuchten müssen, damit das Thema auf der Karte erscheint).

Jede Aufgabe braucht eine eigene `id` (nie ändern, daran hängt der Fortschritt), eine Stufe `lv` (1 bis 3),
einen Typ und eine kurze Erklärung `explain`. Neue Aufgaben einfach hinten anhängen.

| Typ | Felder | Beispiel |
| --- | --- | --- |
| `mc` Auswahl | `q`, `options`, `answer` (Nummer ab 0) | `{"id":"dd30","lv":1,"type":"mc","q":"…","options":["A","B"],"answer":0,"explain":"…"}` |
| `gap` Lücke mit Knöpfen | `q` mit `___`, `options`, `answer` | `"q":"Ich hoffe, ___ du kommst.","options":["das","dass"],"answer":1` |
| `gap` Lücke zum Tippen | `q` mit `___`, `accept` (Liste erlaubter Antworten) | `"q":"die Umwelt → ___","accept":["environment"]` |
| `number` Zahl | `q`, `answer`, optional `unit`, `tol` (Toleranz) | `"q":"20 % von 80 €?","answer":16,"unit":"€"` |
| `match` Zuordnen | `pairs` | `"pairs":[["die Note","mark"],["das Fach","subject"]]` |
| `order` Reihenfolge | `items` in richtiger Reihenfolge | `"items":["reduce","reuse","recycle"]` |
| `tf` Richtig/Falsch + Grund | `q`, `answer` (true/false), `reasons`, `reason` | siehe `de-dassdas.json` |
| `error` Fehler antippen | `q` mit `*falschesWort*`, `fix` | `"q":"Gestern *gehte* ich.","fix":"ging"` |
| `digits`, `pattern` Gedächtnis | `len` bzw. `size` und `cells` | siehe `ge-zahlen.json` |
| `memo` Merkliste | `q`, `liste` (`woerter`, `einkauf` oder `namen`), `n` (wie viele), `secs` (Zeit), kein `explain` | siehe `ge-woerter.json` |
| `chain` Rechenkette | `schritte`, `speed` (Millisekunden je Schritt), kein `explain` | siehe `ge-kette.json` |
| `short` Kurzantwort | `q`, `sample` (Musterantwort), `keywords` | man schreibt, vergleicht und bewertet selbst |

Jede Aufgabe kann zusätzlich `"text": "<id>"` (Lesetext darüber) oder `"listen": "<id>"` (Hörtext mit Aufnahme,
siehe unten) haben. Lesetexte stehen in derselben Datei unter `"texts"`, Hörtexte unter `"audios"`.
Die Lese-, Hör- und Schreibinhalte werden mit Python erzeugt, weil die Zeilennummern automatisch passen sollen:
`python tools/content_de2.py`, `python tools/content_en2.py`, `python tools/writing_prompts.py`
(in Aufgaben `{{Z:Wortlaut}}` schreiben, daraus wird „Z. 7“). Freies Schreiben: `data/writing.json`.

Danach prüfen: `python tools/check_content.py` (meldet Tippfehler im Aufbau).

## Für Entwicklung

- Neue Fassung online stellen (Git Bash, im Projektordner):
  1. Oben in `sw.js` die Nummer in `CACHE` erhöhen, zum Beispiel `-v33` → `-v34`. Das muss bei jedem Hochladen sein.
  2. `node werkstatt/paket.mjs echt upload`. Am Ende läuft `scripts/check-fassung.mjs`: Steht dort **NICHT HOCHLADEN**, erst den
     Fehler beheben. Es meckert, wenn sich Dateien geändert haben, die Nummer aber nicht, und wenn eine Datei in der Liste in `sw.js` fehlt.
  3. Bei „Alles in Ordnung“: `cd upload && git add -A && git commit -m "Update" && git push`.

  `content` nie von Hand kopieren: Nur das Skript lässt interne Unterlagen und Prüfmappen weg und trägt die Prüfsummen in `sw.js` ein.
  Ohne sie könnten kurz nach dem Hochladen noch alte Dateien von GitHub in die neue Fassung geraten.

- Starten: `python -m http.server 8780` im Ordner, dann http://localhost:8780 (auf localhost ist der
  Service Worker aus, außer mit `?sw`).
- `python tools/gen_content.py` (Teil 1) und `python tools/gen_math2.py` (Teil 2) erzeugen die Mathe-, Zahlenreihen- und Gedächtnis-Aufgaben (Lösungen werden gerechnet).
- Eigener Stoff: `node tools/eigener-stoff.test.mjs` prüft Schreibweisen, Verbformen und „Alle durchgehen“, `node tools/ui-stoff.mjs` die Bedienung.
- Hörtexte: `python tools/hoertexte_ton.py --pruefen` nimmt sie auf und schreibt jede Aufnahme zur Kontrolle zurück in Text (mit `--nur <id>` nur
  einzelne). Neuer oder geänderter Hörtext: Stimmen im Skript eintragen und neu aufnehmen, sonst wird `node tools/hoertexte.test.mjs` rot. Der Test
  spielt auch 60 Tage nach und läuft bei jeder Änderung an der Tagesrunde mit. `node tools/ui-hoeren.mjs` prüft die Bedienung.
  Die Aufnahmen liegen auf dem Handy im Speicher `lumen-ton`, den kein Update löscht.
- Getippte Antworten: `node tools/antworten.test.mjs` geht alle Aufgaben zum Tippen in vielen Schreibweisen durch, `node tools/ui-antworten.mjs` prüft die
  Anzeige. Neues Thema zu Rechtschreibung oder Grammatik: in `GENAU` in `js/antwort.js` eintragen, dort zählt jeder Buchstabe.
- Suche: `node tools/suche.test.mjs` prüft, ob 362 Begriffe am richtigen Thema landen, `node tools/ui-suche.mjs` die Bedienung und das Tempo. Jedes
  neue Thema braucht eine Zeile Stichwörter in `data/suche.json`.
- Uhr in Prüfungen und Bildschirm: `node tools/uhr.test.mjs` verlässt die App und kommt zurück, mit Uhr, ohne Uhr und mit abgelaufener Zeit
  (etwa eine Minute, einzelne Teile mit `modus|ohne|probe|schreiben|geraet|felder`).
- Hinweis zum Home-Bildschirm: `node tools/homescreen.test.mjs` stellt iPhone, iPad, Android und PC nach, im Tab und als App (etwa eine
  Minute). Text, Zeichen und Quellen stehen in `js/homescreen.js`. Nach einem neuen iOS dort nachlesen, ob die Schritte noch stimmen.
- Fehler melden: `node tools/meldung.test.mjs [text|seite|probe]` prüft den Text der Meldung, das Teilen und die Bedienung (unter einer Minute). Die
  Nummer der Fassung im Text trägt `werkstatt/paket.mjs` beim Packen aus `sw.js` in `js/meldung.js` ein.
- Rückmeldung zu eigenen Texten (`js/rueckmeldung.js`): `node tools/rueckmeldung.test.mjs [text|seite]` prüft Teilen, Kopieren und Notizen, mit `muster`
  zeigt er den kopierten Text für eine deutsche und eine englische Aufgabe. Lumen selbst verschickt nichts.
- Duelle (`js/duel.js`): `node tools/duell.test.mjs [klassen|weg|hinweis|seiten]` prüft Link einfügen, den ganzen Weg von A nach B und zurück, Löschen,
  den Hinweis im Safari-Tab und ob die Aufgaben zu beiden Klassen passen (etwa zwei Minuten, `klassen` ohne Browser).
- Tagesrunde: `node tools/verteilung.test.mjs` spielt 30 Tage nach und prüft, ob jedes Fach gleich viel Lernzeit bekommt.
- Wiederholungen: `node tools/wiederholungen.test.mjs` spielt 16 Wochen in Klasse 5, 10 und 12 nach und prüft, ob der Berg klein bleibt (etwa 10 Sekunden,
  ohne Browser). Ab wann Fälliges mehr Zeit bekommt, steht in `STAU` in `js/learn.js`.
- Wenig Stoff: `node tools/wenig-stoff.test.mjs` spielt 30 Tage in Klasse 5, 7, 10 und 12 nach und prüft, dass die Runde lieber kürzer wird, als Aufgaben zu
  früh zu wiederholen (unter einer Minute, ohne Browser). `node tools/ui-wenig-stoff.mjs [Bilder-Ordner] [dunkel] [klein]` prüft den Satz am Ende und die Zahl
  der Themen bei den Fächern.
- Lernzeit: `node tools/lernzeit.test.mjs` spielt drei Menschen je 21 Tage nach und prüft, ob die Runde so lange dauert, wie es auf dem Start steht
  (gut eine Minute, ohne Browser). `node tools/ui-lernzeit.mjs [Bilder-Ordner] [dunkel] [klein]` prüft dasselbe in der Oberfläche. Startwerte und
  Grenzen stehen oben in `js/tempo.js`, die Obergrenze in `hoechstzahl` in `js/learn.js`.
- Erster Start: `node tools/kennen.test.mjs [regeln|wege|bilder|alles] [Bilder-Ordner] [dunkel] [klein]` spielt den Weg eines neuen Nutzers durch (Klasse 2, 5, 10,
  12, Studium, überspringen, nachholen, gut eine Minute). Bei jeder Änderung an der Einrichtung, am Einstufungstest oder am Start mitlaufen lassen.
- Niveau: `node tools/niveau.test.mjs` spielt Schüler mit 95, 75 und 50 % richtigen Antworten je 30 Tage nach und prüft, wie viele leichte, mittlere und
  schwere Aufgaben sie bekommen (wenige Sekunden, ohne Browser). Ab wann es schwerer wird, steht in `ERWARTET` in `js/learn.js`, ab wann der Knopf
  „Tipp“ kommt, in `TIPP`. Beides hängt zusammen.
- Start vor einer Arbeit: `node tools/ui-vor-arbeit.mjs [Teil|alle] [Bilder-Ordner] [dunkel] [klein] [gross]` stellt das Datum (15 und 4 Tage vorher, am Tag
  davor, am Morgen, am Nachmittag, zwei Arbeiten an einem Tag), spielt Sprint und Abschluss-Test wirklich durch und prüft Kachel, Flamme und Minuten.
- Merklisten und Rechenketten: Liste, Frage und Erklärung würfelt `js/merkstoff.js` beim Öffnen, die Wörter stehen in `data/merkvorrat.json`. Nach jeder
  Änderung daran `node tools/merkstoff.test.mjs` (wenige Sekunden, ohne Browser, mit `beispiele` zeigt er Listen) und
  `node tools/ui-merkstoff.mjs [Bilder-Ordner] [dunkel] [klein]` (in der Oberfläche, etwa eine halbe Minute).
- Neues Schuljahr: `node tools/schuljahr.test.mjs` prüft mit gestelltem Datum, wann Lumen nach der neuen Klasse fragt, und spielt Wechsel nach (60 Tage lernen,
  30 Tage weiter, ohne Browser, `tage` zeigt jeden Tag). Dazu `node tools/ui-schuljahr.mjs [Bilder-Ordner] [dunkel] [klein]` (in der Oberfläche).
- Merkregeln: Die Sätze stehen in `data/regeln.json` (Aufbau: `content/FORMAT.md`). `node tools/regeln.test.mjs [daten|runde|karte|nirgends|offline]` prüft,
  ob jede zu einem echten Thema gehört und ob „Regel ansehen“ nur dort steht, wo es darf (etwa drei Minuten, `daten` sofort und ohne Browser).
- Tests: `tools/selftest.html` (jede Aufgabe richtig und falsch beantworten), `tools/learntest.html` (Lernlogik über
  simulierte Tage), `node tools/shots.mjs <ordner>` (Handy-Bilder 390 × 844 über Edge; `LUMEN_PAGE=…` für eine
  Testseite, `LUMEN_PWA=1` für den Offline-Test, `LUMEN_HOUR=21` für den Abendmodus, `LUMEN_P2=1` für Lesen/Hören/Schreiben/Album, `LUMEN_DUEL=1` für einen Duell-Rundweg, `LUMEN_CODE` testet zusätzlich die Eingabe des Codes und ist freiwillig).
  `shots.mjs` startet einen eigenen Webserver. Mit `LUMEN_PORT=93xx` laufen mehrere Tests gleichzeitig.
- Klick-Tests ohne Code, mit eigenem Server und Browser (`tools/ui.mjs`): `node tools/ui-teil1.mjs leer|voll|auf|dunkel|gross|kind|ablauf|sonntag`,
  `node tools/ui-teil2.mjs` (Karte), `node tools/ui-teil3.mjs` (Flamme), `node tools/ui-fixes.mjs <Teil>` (behobene Fehler).
  Weitere Testseiten: `tools/maptest.html`, `tools/flametest.html`.
- Nach jeder Änderung an `sw.js`, `js/start.js` oder am Umschalten in `js/app.js`: `node tools/update.test.mjs chromium` und `webkit`
  (je etwa 7 Minuten). Kappt die Verbindung mitten im Update, startet ohne und mit Netz und prüft, dass nie Dateien aus zwei Fassungen
  zusammenkommen. Mit `TEIL=1` bis `TEIL=6` läuft nur ein Teil. Dazu `node tools/gp-update.test.mjs`.
- **Schulform, Klasse, Bundesland, Prüfungen:** Alle Regeln stehen in `js/schule.js`, die Angaben der Länder in `content/laender/`. Nach jeder
  Änderung daran `node tools/schule.test.mjs` starten (alle Kombinationen, etwa 5 Sekunden, ohne Browser). Danach
  `node tools/ui-laender.mjs <Bilder-Ordner> [seiten|profile|tage|wechsel|proben]`: vergleicht die fertige Seite „Prüfungen“ für alle Länder und
  Schulformen und spielt Profile ab der Einrichtung durch. „Heute“ ist dort immer der 6. Januar 2027.
- Meilensteine der Flamme ändern: Konstante `MEILENSTEINE` oben in `js/flame.js`.
- Die Designs (Leo Pink, Pink, Leo, Blau) stehen in `css/design.css`. Die Farben der Karte stehen in `js/farben.js`, für die drei neuen Designs
  als `--k-…`-Werte in `css/design.css`.


## Kopf oder Papier

Jede Aufgabe ist als Kopf- oder Papier-Aufgabe eingeordnet (Regeln: `js/modus.js`). Nach Änderungen an Aufgaben
`node scripts/classify-modus.mjs` ausführen (die Generatoren tun das selbst). Von Hand festgelegte Ausnahmen stehen in
`data/modus-ausnahmen.json`. Kopf-Varianten zu Papier-Themen: `tools/kopf_varianten.py`.
