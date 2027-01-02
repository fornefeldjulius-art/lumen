// Service Worker: Lumen läuft auch ohne Netz, und jede Fassung wird immer als Ganzes benutzt.
// - Jede Fassung hat ihren eigenen Speicher. Eine neue lädt im Hintergrund vollständig dorthin, erst dann wird umgeschaltet.
//   Bricht das Laden ab, bleibt die alte Fassung, und beim nächsten Start lädt der Rest.
// - Dateien einer Fassung werden nie einzeln ausgetauscht. Deshalb: Hat sich eine Datei geändert, muss die Nummer in CACHE steigen,
//   sonst kommt die Änderung auf keinem Handy an. Darauf achtet scripts/check-fassung.mjs.
// - Ein Fenster, das beim Umschalten offen ist, bekommt bis zum Neuladen weiter die Dateien seiner alten Fassung.
// Auf GitHub Pages teilen sich alle Seiten eines Kontos die Caches. Deshalb eigener Vorname, abgeleitet aus dem Ordner (wie js/ns.js).
const ROOT = new URL(self.registration.scope).pathname;
const seg = ROOT.split('/')[1] || '';
const NS = /^lumen-[a-z0-9]{1,20}$/.test(seg) ? seg : 'lumen';
const CACHE = NS + '-v56';
const SHELL = [
  'index.html', 'manifest.webmanifest', 'css/app.css', 'css/map.css', 'css/flame.css', 'css/gp.css', 'css/design.css', 'icons/leo-pink.svg', 'icons/leo-natur.svg', 'icons/leo-pfote.svg',
  'js/start.js', 'js/app.js', 'js/store.js', 'js/lock.js', 'js/content.js', 'js/learn.js', 'js/tempo.js', 'js/map.js', 'js/tasks.js', 'js/merkstoff.js', 'js/session.js', 'js/media.js', 'js/hoeren.js', 'js/hoerblock.js', 'js/antwort.js', 'js/album.js', 'js/write.js', 'js/probe.js', 'js/ns.js', 'js/farben.js', 'js/gp-text.js', 'js/gp-daten.js', 'js/gp-uhr.js', 'js/gp-versuch.js', 'js/gp-punkte.js', 'js/gp-auswertung.js', 'js/gp-ton.js', 'js/wach.js', 'js/homescreen.js', 'js/meldung.js', 'js/rueckmeldung.js', 'js/gp-start.js', 'js/gp-lauf.js', 'js/gp-korrektur.js', 'js/gp-ergebnis.js', 'js/gp-bausteine.js', 'js/spick.js', 'js/duel.js', 'js/nav.js', 'js/ui.js', 'js/profile.js', 'js/schule.js', 'js/modus.js', 'js/fsrs.js', 'js/focus.js', 'js/review.js', 'js/suche.js', 'js/hub.js', 'vendor/ts-fsrs/ts-fsrs.umd.js', 'js/own.js', 'js/vokabel.js', 'js/durchgang.js', 'js/exams.js', 'js/trainer.js', 'js/fahrplan.js', 'js/plan.js', 'js/pruefung.js', 'js/pruefinfo.js', 'js/packs.js', 'js/kids.js', 'js/home.js', 'js/kennen.js', 'js/schuljahr.js', 'js/mapview.js', 'js/repeat.js', 'js/flame.js',
  'data/topics.json', 'data/writing.json', 'data/regeln.json', 'data/merkvorrat.json', 'data/stoff.json', 'data/suche.json', 'data/modules/index.json', 'content/packs/index.json', 'content/packs/abi-mathe-analysis.json', 'content/packs/abi-mathe-stochastik.json', 'content/packs/abi-mathe-geometrie.json', 'content/packs/abi-deutsch-literatur.json', 'content/packs/abi-deutsch-sachtexte.json', 'content/packs/abi-englisch-skills.json', 'content/packs/abi-englisch-topics.json', 'content/packs/msa-mathe.json', 'content/packs/msa-kontexte.json', 'content/packs/msa-deutsch-lesen.json', 'content/packs/msa-deutsch-sprache.json', 'content/packs/msa-englisch-sprache.json', 'content/packs/msa-englisch-skills.json', 'content/packs/gs-mathe.json', 'content/packs/gs-deutsch.json', 'content/packs/studium-brueckenkurs-mathe.json', 'content/packs/abi-biologie.json', 'content/packs/abi-chemie.json', 'content/packs/abi-physik.json', 'content/packs/studium-wissenschaftliches-arbeiten.json', 'content/packs/studium-statistik.json', 'content/packs/studium-bwl.json', 'content/packs/studium-vwl.json', 'content/packs/studium-programmieren.json', 'content/packs/sek-deutsch-sprachliche-mittel.json', 'content/laender/index.json', 'content/laender/BW.json', 'content/laender/BY.json', 'content/laender/BE.json', 'content/laender/BB.json', 'content/laender/HB.json', 'content/laender/HH.json', 'content/laender/HE.json', 'content/laender/MV.json', 'content/laender/NI.json', 'content/laender/NW.json', 'content/laender/RP.json', 'content/laender/SL.json', 'content/laender/SN.json', 'content/laender/ST.json', 'content/laender/SH.json', 'content/laender/TH.json', 'content/hoertexte/index.json', 'content/generalprobe/index.json', 'content/generalprobe/hilfen-testlauf.json', 'content/generalprobe/hilfen-deutsch.json', 'content/generalprobe/hilfen-mathe.json', 'content/generalprobe/hilfen-englisch.json', 'content/generalprobe/tontest.mp3', 'data/modules/zp10-nrw.json', 'data/modules/msa-mathe.json', 'data/modules/msa-deutsch.json', 'data/modules/msa-englisch.json', 'data/modules/brueckenkurs-mathe.json', 'data/modules/abi-nawi.json', 'data/modules/studium-grundlagen.json', 'data/modules/abi-deutsch.json', 'data/modules/abi-mathe.json', 'data/modules/abi-englisch.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
// Prüfsummen aller Dateien dieser Fassung. werkstatt/paket.mjs trägt sie beim Packen ein, beim Entwickeln bleibt das leer (keine Prüfung).
// Nötig, weil GitHub nach dem Hochladen noch bis zu zehn Minuten alte Dateien ausliefert. Die dürfen nie in die neue Fassung.
const SUMMEN = {"content/FORMAT.md":"e1894b54acf2fe3c","content/generalprobe/hilfen-deutsch.json":"e8fdda1187600ed4","content/generalprobe/hilfen-englisch.json":"32656ff1c278ed6c","content/generalprobe/hilfen-mathe.json":"42ebd24b63953177","content/generalprobe/hilfen-testlauf.json":"4157769e58ddac20","content/generalprobe/index.json":"750636fffa7dab4e","content/generalprobe/msa/deutsch-1/aufgaben.json":"987b7f843f18c254","content/generalprobe/msa/deutsch-1/heft-teil-1.pdf":"fef66758c34f4aa7","content/generalprobe/msa/deutsch-1/heft-teil-2.pdf":"b03dd01451a4d57b","content/generalprobe/msa/deutsch-1/korrekturbogen-a.pdf":"e0649fa8bd25ebfe","content/generalprobe/msa/deutsch-1/korrekturbogen-b.pdf":"9a4072f2b52ce5d8","content/generalprobe/msa/deutsch-1/loesungen.json":"778ad2d2b4ffda74","content/generalprobe/msa/deutsch-1/material-1.svg":"397aade173397c70","content/generalprobe/msa/deutsch-1/material-2.svg":"db51bf9e21243533","content/generalprobe/msa/deutsch-2/aufgaben.json":"1311ea25a4da5893","content/generalprobe/msa/deutsch-2/heft-teil-1.pdf":"fb5e544da137f1b0","content/generalprobe/msa/deutsch-2/heft-teil-2.pdf":"104444e3bb224a3e","content/generalprobe/msa/deutsch-2/korrekturbogen-a.pdf":"70db4bf7bf1e999a","content/generalprobe/msa/deutsch-2/korrekturbogen-b.pdf":"33c052e94aa24d2b","content/generalprobe/msa/deutsch-2/loesungen.json":"09620b5d937a0798","content/generalprobe/msa/deutsch-2/material-1.svg":"b551ded9360522d9","content/generalprobe/msa/deutsch-3/aufgaben.json":"32037c78f6696a4d","content/generalprobe/msa/deutsch-3/heft-teil-1.pdf":"d267c965cafd9f75","content/generalprobe/msa/deutsch-3/heft-teil-2.pdf":"8fc2a8331e15ded4","content/generalprobe/msa/deutsch-3/korrekturbogen-a.pdf":"0f23cc29ce6f2636","content/generalprobe/msa/deutsch-3/korrekturbogen-b.pdf":"177ccee4212541c6","content/generalprobe/msa/deutsch-3/loesungen.json":"5d46c9153725fa95","content/generalprobe/msa/deutsch-3/material-1.svg":"56ef109fc36fae3e","content/generalprobe/msa/deutsch-3/material-2.svg":"ab94df85bffd9815","content/generalprobe/msa/englisch-1/aufgaben.json":"9eee93e2b6ef6439","content/generalprobe/msa/englisch-1/heft-teil-1.pdf":"a886f247553dbc71","content/generalprobe/msa/englisch-1/heft-teil-2.pdf":"0c0ad59c1312ee17","content/generalprobe/msa/englisch-1/korrekturbogen.pdf":"bbb9459e950c69f5","content/generalprobe/msa/englisch-1/loesungen.json":"cb4b3f1c49e9e991","content/generalprobe/msa/englisch-1/ton.mp3":"0080b190462fe86b","content/generalprobe/msa/englisch-2/aufgaben.json":"6aed8d458f2a8a23","content/generalprobe/msa/englisch-2/heft-teil-1.pdf":"2d35ee48777b66b9","content/generalprobe/msa/englisch-2/heft-teil-2.pdf":"106922748bb38201","content/generalprobe/msa/englisch-2/korrekturbogen.pdf":"c59cd631d5b29055","content/generalprobe/msa/englisch-2/loesungen.json":"d663657fc35af1bd","content/generalprobe/msa/englisch-2/ton.mp3":"a42e59b301e3ef6b","content/generalprobe/msa/englisch-3/aufgaben.json":"5db9cc5e710723b3","content/generalprobe/msa/englisch-3/heft-teil-1.pdf":"44ed595915871642","content/generalprobe/msa/englisch-3/heft-teil-2.pdf":"b5053f2cc388a1f0","content/generalprobe/msa/englisch-3/korrekturbogen.pdf":"fde4702dc84e4287","content/generalprobe/msa/englisch-3/loesungen.json":"71516bb8ae5a3dab","content/generalprobe/msa/englisch-3/ton.mp3":"8c9523dbbf89d767","content/generalprobe/msa/mathe-1/aufgaben.json":"0a4606124a1e070f","content/generalprobe/msa/mathe-1/heft-teil-1.pdf":"d422f4e18689d6e5","content/generalprobe/msa/mathe-1/heft-teil-2.pdf":"3b20270558cca6b0","content/generalprobe/msa/mathe-1/korrekturbogen.pdf":"c92d27072ceedf34","content/generalprobe/msa/mathe-1/loesungen.json":"a4d6bd1bdaee0c3b","content/generalprobe/msa/mathe-1/material-1.svg":"af932e165859081f","content/generalprobe/msa/mathe-1/material-2.svg":"38fb282a074efbe3","content/generalprobe/msa/mathe-1/material-3.svg":"4acdeb946990f427","content/generalprobe/msa/mathe-1/material-4.svg":"a08751d5bd2e2d20","content/generalprobe/msa/mathe-1/material-5.svg":"45c3a7255124c721","content/generalprobe/msa/mathe-2/aufgaben.json":"343b84a229510199","content/generalprobe/msa/mathe-2/heft-teil-1.pdf":"9c8e7cdfd811d80c","content/generalprobe/msa/mathe-2/heft-teil-2.pdf":"701e9debf39ebcac","content/generalprobe/msa/mathe-2/korrekturbogen.pdf":"6ff236b59c9275b9","content/generalprobe/msa/mathe-2/loesungen.json":"19c39c577d3b8887","content/generalprobe/msa/mathe-2/material-1.svg":"6326e931472a1d72","content/generalprobe/msa/mathe-2/material-2.svg":"1ab6deec4c09e6f3","content/generalprobe/msa/mathe-2/material-3.svg":"745c2d613520e590","content/generalprobe/msa/mathe-2/material-4.svg":"a7f6e3cb07977aa6","content/generalprobe/msa/mathe-2/material-5.svg":"00dd26e640bd0168","content/generalprobe/msa/mathe-2/material-6.svg":"a7d64193d98cf048","content/generalprobe/msa/mathe-3/aufgaben.json":"f6c792924620c97e","content/generalprobe/msa/mathe-3/heft-teil-1.pdf":"c3eec7ffc43d1551","content/generalprobe/msa/mathe-3/heft-teil-2.pdf":"e7b5816180fded4b","content/generalprobe/msa/mathe-3/korrekturbogen.pdf":"850f380a1050760d","content/generalprobe/msa/mathe-3/loesungen.json":"b9841475abc74edf","content/generalprobe/msa/mathe-3/material-1.svg":"1b601aa06cc9ba7e","content/generalprobe/msa/mathe-3/material-2.svg":"8e45965fdf0a9e56","content/generalprobe/msa/mathe-3/material-3.svg":"62c58dda844f365c","content/generalprobe/msa/mathe-3/material-4.svg":"e2e88b3a1c781a5c","content/generalprobe/msa/mathe-3/material-5.svg":"7dd1c06d49f06bdd","content/generalprobe/testlauf/aufgaben.json":"71101fe446e506c0","content/generalprobe/testlauf/heft-teil-1.pdf":"75e40f4a1e311e44","content/generalprobe/testlauf/heft-teil-2.pdf":"1c791fc00d6bc0d8","content/generalprobe/testlauf/korrekturbogen.pdf":"e00e147d172c4901","content/generalprobe/testlauf/loesungen.json":"08f2fa52e7ae2b0b","content/generalprobe/testlauf/material-1.svg":"15dac1dcf7baa9c6","content/generalprobe/testlauf/ton.mp3":"5b9985df10e1069b","content/generalprobe/tontest.mp3":"5bb750016f6c3493","content/hoertexte/eh-hostel.mp3":"780efe37c9940a87","content/hoertexte/eh-ranger.mp3":"d853c65f1a9c9a6c","content/hoertexte/eh-station.mp3":"2dbbef3e88b32a5b","content/hoertexte/eh-voicemail.mp3":"90d293de89d96b7d","content/hoertexte/eh-weather.mp3":"8593fb9e0873180d","content/hoertexte/h-camp.mp3":"573c48022e069352","content/hoertexte/h-hostfamily.mp3":"d0a61ada8b7548ae","content/hoertexte/h-news.mp3":"90ba606777ba9b53","content/hoertexte/h-podcast.mp3":"bf3124f7b66964d9","content/hoertexte/h-repair.mp3":"0bcd7a106ee9d8c4","content/hoertexte/h-volunteer.mp3":"7b64c2d05d654313","content/hoertexte/index.json":"24cf3933454eff0b","content/laender/BB.json":"c053eb746609030f","content/laender/BE.json":"2148293d672793a7","content/laender/BW.json":"e3932d6604233722","content/laender/BY.json":"6e1c2bf208c74fa0","content/laender/HB.json":"03a2ec4fe0ba847e","content/laender/HE.json":"c9ed30e776e9957b","content/laender/HH.json":"6f04f0c167163610","content/laender/MV.json":"7a2f443ce42b5f0f","content/laender/NI.json":"aabb1c2872c5d7a5","content/laender/NW.json":"968b473c7d22600d","content/laender/RP.json":"f8d29eedac1a12df","content/laender/SH.json":"4e400a56a2e173fd","content/laender/SL.json":"33f181ecc36b31bf","content/laender/SN.json":"a78ca0163afb783c","content/laender/ST.json":"751af7876e070459","content/laender/TH.json":"df4a95faa664b11f","content/laender/index.json":"ae4ba6363aeb4315","content/packs/abi-biologie.json":"303a45aa39341e98","content/packs/abi-chemie.json":"53fe1271fda2839d","content/packs/abi-deutsch-literatur.json":"8b06d9f37d77c165","content/packs/abi-deutsch-sachtexte.json":"60957e1bcbe84adf","content/packs/abi-englisch-skills.json":"acc262a66925e963","content/packs/abi-englisch-topics.json":"4859ffdca90dab3d","content/packs/abi-mathe-analysis.json":"bd458e22d1fbaa69","content/packs/abi-mathe-geometrie.json":"f94bd6cf1530ef22","content/packs/abi-mathe-stochastik.json":"b226604de34230c0","content/packs/abi-physik.json":"554f0100f56d9ef4","content/packs/gs-deutsch.json":"98eda2c36b7094ab","content/packs/gs-mathe.json":"18f065c63cf66f28","content/packs/index.json":"46efb62b9fc9c6ae","content/packs/msa-deutsch-lesen.json":"f4c7c3c1c74c9a3f","content/packs/msa-deutsch-sprache.json":"7224bea65c23abfb","content/packs/msa-englisch-skills.json":"59186eb9ba2866bd","content/packs/msa-englisch-sprache.json":"b72d18bdea1b5782","content/packs/msa-kontexte.json":"c5ce5d656d0eec1e","content/packs/msa-mathe.json":"0fd85021773a5141","content/packs/sek-deutsch-sprachliche-mittel.json":"401a844f8c04b8ca","content/packs/studium-brueckenkurs-mathe.json":"082d44226197c501","content/packs/studium-bwl.json":"a2648f8d3ff3efeb","content/packs/studium-programmieren.json":"3fc7e519ccdeec51","content/packs/studium-statistik.json":"b3da236a65abc7f9","content/packs/studium-vwl.json":"d2ccfabf202422b0","content/packs/studium-wissenschaftliches-arbeiten.json":"4c393b9c034f658d","css/app.css":"b648c65ee127e164","css/design.css":"1d0c6fb879b3419c","css/flame.css":"9be83e9d580ead9b","css/gp.css":"44c8fd98a57b1c70","css/map.css":"7a6a5934765e9525","data/merkvorrat.json":"5dad19abb29f3a65","data/modules/abi-deutsch.json":"cd295ba75be6562f","data/modules/abi-englisch.json":"7b9f223d9577e7ac","data/modules/abi-mathe.json":"2d4e101b6e7b9094","data/modules/abi-nawi.json":"e94a6a18a769865f","data/modules/brueckenkurs-mathe.json":"960dac1563d295d0","data/modules/index.json":"b6d0817fd8402c26","data/modules/msa-deutsch.json":"e984d8fd0857977a","data/modules/msa-englisch.json":"11e47690c48d5cb6","data/modules/msa-mathe.json":"b7db01d74ba83a7a","data/modules/studium-grundlagen.json":"fe5b850acdf12222","data/modules/zp10-nrw.json":"8241c416771b656e","data/modus-ausnahmen.json":"3deccdd556d350c5","data/regeln.json":"4c6b21817237820e","data/stoff.json":"68df846dfd0938cf","data/suche.json":"e970ae1d486d8c7c","data/tasks/abi-de-analyse.json":"921dd84b476e337d","data/tasks/abi-de-eroerterung.json":"0cee725d832f8289","data/tasks/abi-en-analysis.json":"ce0ed49207e73c7a","data/tasks/abi-en-comment.json":"a9e50eafc9247d97","data/tasks/abi-ma-analysis.json":"70c5d372a3490ac5","data/tasks/abi-ma-geometrie.json":"9a415c0a711826c6","data/tasks/abi-ma-stochastik.json":"f13696ae16537d6c","data/tasks/aw-erdkunde.json":"9de4a57a1d0d1b98","data/tasks/aw-erfindungen.json":"bcc83211b52a0ad2","data/tasks/aw-europa.json":"a24ba2156921656f","data/tasks/aw-kultur.json":"03199f342171b330","data/tasks/aw-medien.json":"753d42a6e5e66329","data/tasks/aw-redewendungen.json":"d14f4cadac2773cd","data/tasks/aw-sport.json":"846e7c72c56ea6a0","data/tasks/aw-ukcanada.json":"194aa87a3ef3bf20","data/tasks/aw-welt.json":"44dfdfe05e150ec7","data/tasks/aw-weltall.json":"55ab9c68bdc4380b","data/tasks/de-dassdas.json":"0f3cc8e901b2ef98","data/tasks/de-gross.json":"7df904b12c53cd2b","data/tasks/de-komma.json":"d1a67818c213c51e","data/tasks/de-konjunktiv.json":"6ee2603d645ad139","data/tasks/de-lesen.json":"e3ba9020331880a9","data/tasks/de-operatoren.json":"eb57d7f0b5c64dcb","data/tasks/de-passiv.json":"379e0ade85144fad","data/tasks/de-satzglieder.json":"972a9ae0cc86514c","data/tasks/de-schreiben.json":"f828fdc866469bbc","data/tasks/de-zeiten.json":"76d9df699fc4b083","data/tasks/de-zusammen.json":"26706f284e9ebe22","data/tasks/en-environment.json":"3e3be8dbf3e6d064","data/tasks/en-everyday.json":"423c758efe47f9bc","data/tasks/en-falsefriends.json":"e32f51c1ae8aeaa6","data/tasks/en-feelings.json":"540f29eca83644b3","data/tasks/en-grammar.json":"bca578a8cb7d0f46","data/tasks/en-hoeren.json":"63a3d7345251fd53","data/tasks/en-lesen.json":"6b1a4185233c1513","data/tasks/en-media.json":"1b1479ba3a5599c0","data/tasks/en-schreiben.json":"1ac80a56dd0d5cb5","data/tasks/en-travel.json":"7243463debf9bda5","data/tasks/ge-buchstaben.json":"f409bb0c12d289ab","data/tasks/ge-einkauf.json":"ae4b5515da0acb72","data/tasks/ge-kette.json":"badfd600a54f3f9c","data/tasks/ge-muster.json":"fa3cc9e9a29903f8","data/tasks/ge-namen.json":"0c7ee6b0a4c1cfbf","data/tasks/ge-paare.json":"6f3de84409ca8e0e","data/tasks/ge-reihenfolge.json":"ba0f77abe3b709a4","data/tasks/ge-rueckwaerts.json":"d98fd85dcb9becc6","data/tasks/ge-woerter.json":"d57573acd342dbf8","data/tasks/ge-zahlen.json":"998d901b05630b9a","data/tasks/ges-19jh.json":"38b8c8001f40ed6e","data/tasks/ges-antike.json":"3f2e29f09d3f64bd","data/tasks/ges-brd.json":"f528c3a0db0fb44f","data/tasks/ges-demokratie.json":"63002894f84e6f33","data/tasks/ges-eu.json":"dfd3f43ce4061b33","data/tasks/ges-global.json":"460de8bf3e47b2fb","data/tasks/ges-klima.json":"6d04162db233d800","data/tasks/ges-mittelalter.json":"f6f9ce231817040c","data/tasks/ges-neuzeit.json":"445b74a5ba20dae3","data/tasks/ges-ns.json":"b6528636df96be48","data/tasks/lo-buchstaben.json":"8f35ce4a074de95f","data/tasks/lo-codes.json":"427374a17dc95cda","data/tasks/lo-kalender.json":"02c2b839ad272fd5","data/tasks/lo-kombi.json":"42b5a5cca7fbe36c","data/tasks/lo-matrix.json":"b9e3082c741b003b","data/tasks/lo-muster.json":"3217f3b48afc1ddc","data/tasks/lo-raetsel.json":"20d801826150c1a7","data/tasks/lo-reihen.json":"edc7c8a31bfcbc9e","data/tasks/lo-schluss.json":"83a6c16f4ad32ee0","data/tasks/lo-uhrzeit.json":"b37493beb47e27a3","data/tasks/ma-exponentiell.json":"091c6c2b2481d91f","data/tasks/ma-flaechen.json":"ff1e623cdb2cd19a","data/tasks/ma-kopf.json":"706597c6d6054ac9","data/tasks/ma-linear.json":"8f74e8356ecc5598","data/tasks/ma-potenzen.json":"e90a572507c0104e","data/tasks/ma-prozent.json":"55d5c1f38de6fc79","data/tasks/ma-pythagoras.json":"e3e0e5603165dcb4","data/tasks/ma-quadratisch.json":"0c3dbf3e9f5c0f8a","data/tasks/ma-statistik.json":"4feafbff8dc12991","data/tasks/ma-terme.json":"59e42aaad715d77d","data/tasks/ma-trigo.json":"bafc71a15c42a145","data/tasks/ma-wahrsch.json":"d3a67db578b63de4","data/tasks/nw-atom.json":"4ce23e3ed67b7aa7","data/tasks/nw-energie.json":"94ad04f174534762","data/tasks/nw-genetik.json":"caa071e21aa689b3","data/tasks/nw-mechanik.json":"d38e589692a6c52a","data/tasks/nw-mensch.json":"f4b0a1f1391cf096","data/tasks/nw-oekologie.json":"43002545a35d8975","data/tasks/nw-reaktion.json":"b35032ebff788075","data/tasks/nw-saeuren.json":"43c53820d7ef3aeb","data/tasks/nw-strom.json":"d8e8e84bc6b5862b","data/tasks/nw-zelle.json":"c415cffa093b97c6","data/tasks/wi-bank.json":"3b408ffaef1d1b02","data/tasks/wi-beruf.json":"f006a78ab4ed30d7","data/tasks/wi-geld.json":"7d907c5042c109c2","data/tasks/wi-kalkulation.json":"b6c92cfeaa485861","data/tasks/wi-lohn.json":"0a954d764c782de4","data/tasks/wi-markt.json":"1f06a79060fd9bad","data/tasks/wi-nachhaltig.json":"c22eb2314ddda7cf","data/tasks/wi-staat.json":"ae9864454bd9b7e3","data/tasks/wi-unternehmen.json":"708b6a3411390f2a","data/tasks/wi-verbraucher.json":"69f8327a577fd2f5","data/topics.json":"a31a37999c678f5b","data/writing.json":"daee9d7d287df5fe","icons/apple-touch-icon.png":"399684da88c06171","icons/icon-192.png":"5960acadbb8b9b50","icons/icon-512.png":"ae252e8a7fa302cc","icons/icon-maskable-512.png":"e45b1e11a5645ae3","icons/leo-natur.svg":"292def7e64ec5309","icons/leo-pfote.svg":"f7c3fe41c7f63112","icons/leo-pink.svg":"260053bcefcbbfda","index.html":"32f1e030ada45d3a","js/album.js":"2bff565b9ae9c210","js/antwort.js":"d94314c24b936f6a","js/app.js":"b7faad1146960621","js/content.js":"2b8d8652ae29ce15","js/duel.js":"1c574f4a92cf3593","js/durchgang.js":"30569a60caf60164","js/exams.js":"f50da97596915d20","js/fahrplan.js":"d1b23e5994f6c6ce","js/farben.js":"8b1bd0b90e82c817","js/flame.js":"f1e5f9e181df1d02","js/focus.js":"754ff8346543b2c8","js/fsrs.js":"83c00658bb2bfacd","js/gp-auswertung.js":"2c844352d9083487","js/gp-bausteine.js":"92794235997ec5bd","js/gp-daten.js":"e5496794f8241c08","js/gp-ergebnis.js":"dae9395bdcf9358d","js/gp-korrektur.js":"1c8d18dc3cfb0d1f","js/gp-lauf.js":"c7aa41196159f3a8","js/gp-punkte.js":"1a190d44e0a51c39","js/gp-start.js":"ee2e036e822d834d","js/gp-text.js":"d86641c31c6fde0b","js/gp-ton.js":"0db2806b9a5250a7","js/gp-uhr.js":"8cbf7659ce95390c","js/gp-versuch.js":"dacfb7e91a3a8eb8","js/hoerblock.js":"ff235eb98173f434","js/hoeren.js":"acc5bacc1c5426d9","js/home.js":"7ce526a0daa49730","js/homescreen.js":"2ab9d438cf0da641","js/hub.js":"ddd643d52655e5ad","js/kennen.js":"d9e938134427953a","js/kids.js":"b441605036a0a9ab","js/learn.js":"a7c1d2a987020dad","js/lock.js":"6a5cba9a58238641","js/map.js":"03d77897191a48d0","js/mapview.js":"2c5ea72164ccea1b","js/media.js":"985c3af1b1b1363a","js/meldung.js":"c2a8965b5bc2d474","js/merkstoff.js":"959aeec8cb3de557","js/modus.js":"3dce2e3ff41d5a98","js/nav.js":"57a400d1da61cd6c","js/ns.js":"c83d9811a07d9d1d","js/own.js":"cb9a2773a150b9f7","js/packs.js":"9f54355f92a0be3b","js/plan.js":"1d28976530012c73","js/probe.js":"beeb7d2167ff746a","js/profile.js":"dd9bf867bcea53dd","js/pruefinfo.js":"eec16fac09d6c3ae","js/pruefung.js":"d6f9ff18b68f79d4","js/repeat.js":"8062dfbaf122ff44","js/review.js":"568870367a78cf25","js/rueckmeldung.js":"fd80a5aa6d30cd97","js/schule.js":"c82a8daaee66d186","js/schuljahr.js":"07660ea32d89d760","js/session.js":"75bf62d8ecf72586","js/spick.js":"a1d6e542b9ca18c9","js/start.js":"fc3ff4975a6241c3","js/store.js":"a0b3eba9e1843e85","js/suche.js":"aeaa65db9423a8eb","js/tasks.js":"ea26c140bab2dd9a","js/tempo.js":"83e8c35e25db93b1","js/trainer.js":"43f4216f12387544","js/ui.js":"d6eac480454c2e74","js/vokabel.js":"590a1a66c902a926","js/wach.js":"a4922ffd500b129b","js/write.js":"a3dec6c192ca58ed","manifest.webmanifest":"d191a75832f52c68","vendor/tesseract/LICENSE-tesseract.js-core.txt":"c6596eb7be8581c1","vendor/tesseract/LIZENZEN.txt":"80266f8eeef296da","vendor/tesseract/core/tesseract-core-lstm.wasm.js":"8f04aa0cc81e7bde","vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js":"ce20eda9533cbed1","vendor/tesseract/lang/deu.traineddata":"940d5a21d7697cce","vendor/tesseract/lang/eng.traineddata":"dad4ee4e484ca8fd","vendor/tesseract/lang/lat.traineddata":"79f62ad72c25956b","vendor/tesseract/tesseract.min.js":"a8e29918d098b2b0","vendor/tesseract/tesseract.min.js.LICENSE.txt":"cdf963ced7d25a0f","vendor/tesseract/worker.min.js":"aca1229639fc9907","vendor/tesseract/worker.min.js.LICENSE.txt":"45f54171aeaa1d10","vendor/ts-fsrs/HERKUNFT.txt":"072908e75d1f053a","vendor/ts-fsrs/LICENSE":"8b83a73dd2894ff5","vendor/ts-fsrs/ts-fsrs.umd.js":"7dafe9005eba7361"};
const MERK = '_fassung'; // Merkzettel im Speicher jeder Fassung, die schon übernommen hat: { summen, fenster: { <Fenster>: <seine alte Fassung> } }

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await laden(SHELL);
    const { topics } = await (await caches.match('data/topics.json', { cacheName: CACHE })).json();
    await laden(topics.map(t => 'data/tasks/' + t.file));
    await ruhigerMoment().catch(() => {}); // klappt das Fragen nicht, wird trotzdem umgeschaltet
    self.skipWaiting(); // erst jetzt, denn jetzt ist alles da
  })());
});

// Dateien in den Speicher dieser Fassung holen. Was vom letzten Versuch schon da ist, bleibt. Wirft, solange etwas fehlt.
async function laden(dateien) {
  const cache = await caches.open(CACHE), inBenutzung = !!await cache.match(MERK), offen = [...dateien];
  const helfer = async () => {
    for (let d; (d = offen.shift());) {
      const da = await cache.match(d);
      if (await geprueft(d, da)) continue;
      if (da && inBenutzung) throw new Error('Datei geändert, aber dieselbe Nummer in sw.js: ' + d);
      await cache.put(d, await holen(d));
    }
  };
  await Promise.allSettled(Array.from({ length: 8 }, helfer)); // ohne Netz geben alle acht sofort auf
  // Nachsehen statt glauben: Der Speicher im iPhone nimmt manchmal etwas nicht an, ohne es zu melden
  for (const d of dateien) if (!await geprueft(d, await caches.match(d, { cacheName: CACHE }))) throw new Error('Noch nicht vollständig: ' + d);
}
// Eine Datei dieser Fassung: aus der Fassung davor, wenn sie gleich geblieben ist, sonst vom Server
async function holen(d) {
  const gleich = SUMMEN[d] && await geprueft(d, await caches.match(d));
  if (gleich) return gleich;
  const neu = await geprueft(d, await fetch(d, { cache: 'reload' })); // reload: am Zwischenspeicher des Browsers vorbei
  if (!neu) throw new Error('Fehlt auf dem Server oder ist noch die alte: ' + d);
  return neu;
}
// Kopie der Antwort, wenn sie vollständig ist und zur Fassung gehört, sonst null
async function geprueft(d, res, summen = SUMMEN) {
  if (!res || res.status !== 200) return null;
  const inhalt = await res.arrayBuffer();
  if (summen[d] && summen[d] !== await summe(inhalt)) return null;
  return new Response(inhalt, { headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream', 'Content-Length': String(inhalt.byteLength) } });
}
// Wie in scripts/check-fassung.mjs. Zeilenenden zählen nicht, Windows speichert sie anders, als sie online liegen.
async function summe(inhalt) {
  const a = new Uint8Array(inhalt), b = new Uint8Array(a.length);
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== 13 || a[i + 1] !== 10) b[n++] = a[i];
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b.subarray(0, n)), 0, 8)].map(x => x.toString(16).padStart(2, '0')).join('');
}

// ---------- Umschalten ----------
// Sind beim Wechsel gerade Anfragen unterwegs, schicken die Browser einzelne davon am Worker vorbei zum Server, und dort liegt schon die
// neue Fassung. Deshalb fragt die neue Fassung die laufende, wie lange die letzte Anfrage her ist, und wartet auf drei ruhige Sekunden.
let unterwegs = 0, zuletzt = Date.now();
self.addEventListener('message', event => { if (event.data === 'ruhig?' && event.ports[0]) event.ports[0].postMessage(unterwegs ? 0 : Date.now() - zuletzt); });
async function ruhigerMoment() {
  let spricht = false;
  for (let runde = 1; self.registration.active; runde++) {
    const still = await new Promise(antwort => {
      const kanal = new MessageChannel();
      kanal.port1.onmessage = e => { spricht = true; antwort(e.data); };
      self.registration.active.postMessage('ruhig?', [kanal.port2]);
      // Das sw.js bis v32 antwortet nie. Nach drei Runden sind gut sechs Sekunden um, dann ist die offene Seite fertig gestartet.
      setTimeout(() => antwort(spricht || runde < 3 ? 0 : 3000), 2000);
    });
    if (still >= 3000) return;
    await new Promise(r => setTimeout(r, 500));
  }
}
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const { fenster } = await merkzettel();
    // Nur eigene ältere Fassungen. Die Aufnahmen der Hörtexte (…-ton) bleiben immer. Proben-Caches (…-probe-…) räumt die Seite auf, wenn kein Versuch sie mehr braucht.
    for (const k of await andere()) if (nummer(k) < nummer(CACHE) && !Object.values(fenster).includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});
const nummer = k => +k.slice(NS.length + 2);
const andere = async () => (await caches.keys()).filter(k => k !== CACHE && k.startsWith(NS + '-v') && nummer(k) > 0);
// Merkzettel dieser Fassung. Fehlt er, übernimmt sie gerade erst. Der Browser schickt manchmal schon Anfragen, bevor „activate“ dran ist.
// Deshalb hält die erste Anfrage oder „activate“ fest, welche Fenster von vorher offen sind, bevor hier irgendetwas beantwortet wird.
let merk = null;
const merkzettel = () => (merk ||= lesen(CACHE).then(m => m || uebernehmen()).catch(e => { merk = null; throw e; }));
const lesen = async fassung => { try { return await (await caches.match(MERK, { cacheName: fassung })).json(); } catch { return null; } };
const schreiben = async m => (await caches.open(CACHE)).put(MERK, new Response(JSON.stringify(m)));
async function uebernehmen() {
  const zettel = {}, fenster = {}, alte = await andere();
  for (const k of alte) zettel[k] = await lesen(k);
  // Bisher lief die neueste Fassung mit Merkzettel. Bis v32 gab es noch keinen, dann ist es die älteste (die anderen sind abgebrochene Versuche).
  const bisher = alte.filter(k => zettel[k]).sort((a, b) => nummer(b) - nummer(a))[0] || alte.sort((a, b) => nummer(a) - nummer(b))[0];
  if (bisher) for (const c of await self.clients.matchAll({ type: 'window' })) fenster[c.id] = zettel[bisher]?.fenster[c.id] || bisher;
  // Hat der Browser den Speicher dieser Fassung gelöscht, kommt alles ungeprüft vom Server. Dort liegt vielleicht schon eine neuere.
  const m = { summen: await caches.match('index.html', { cacheName: CACHE }) ? SUMMEN : {}, fenster };
  await schreiben(m).catch(() => {}); // notfalls gilt der Zettel nur, solange dieser Worker läuft
  return m;
}
// Ist das letzte Fenster einer alten Fassung zu, wird ihr Speicher gelöscht
let putzt = null;
const aufraeumen = () => (putzt ||= (async () => {
  const m = await merkzettel(), offen = new Set((await self.clients.matchAll({ type: 'window' })).map(c => c.id));
  const zu = Object.keys(m.fenster).filter(id => !offen.has(id)), alt = new Set(zu.map(id => m.fenster[id]));
  if (!zu.length) return;
  for (const id of zu) delete m.fenster[id];
  for (const k of alt) if (!Object.values(m.fenster).includes(k)) await caches.delete(k);
  await schreiben(m);
})().finally(() => { putzt = null; }));

// Nur die App-Adresse selbst (Ordner oder index.html) ist die App. Andere direkt geöffnete Dateien behalten ihre Adresse.
const isApp = url => { const p = new URL(url).pathname; return p === ROOT || p === ROOT + 'index.html'; };
const offline = () => new Response('Offline', { status: 503, statusText: 'Offline' });

self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(ROOT)) return;
  unterwegs++;
  event.respondWith((async () => {
    // Wer die App öffnet oder neu lädt, bekommt diese Fassung. Nur Fenster von vorher behalten ihre alte.
    const { fenster } = await merkzettel(), navi = req.mode === 'navigate', fassung = (!navi && fenster[event.clientId]) || CACHE;
    if (fassung === CACHE && Object.keys(fenster).length) event.waitUntil(aufraeumen());
    const probe = url.pathname.startsWith(ROOT + 'content/generalprobe/') && url.searchParams.get('v');
    // Aufnahmen der Hörtexte haben einen eigenen Speicher, den kein Update löscht. Die Seite füllt ihn (js/hoeren.js).
    const ton = url.pathname.startsWith(ROOT + 'content/hoertexte/') && url.searchParams.has('v');
    const hit = ton ? await caches.match(req.url, { cacheName: NS + '-ton' }) : probe ? await ausProbe(req.url, probe) : await caches.match(navi && isApp(req.url) ? 'index.html' : req.url, { cacheName: fassung, ignoreSearch: true });
    return hit ? teil(req, hit) : vomServer(req, url.pathname.slice(ROOT.length), fassung, probe || ton);
  })().catch(() => fetch(req).catch(offline)).finally(() => { unterwegs--; zuletzt = Date.now(); }));
});

// Nicht im Speicher: Texterkennung (vendor/) beim ersten Benutzen und Generalproben, die gerade geladen werden.
// Auf dem Server kann schon eine neuere Fassung liegen. Was nicht zur Fassung des Fensters gehört, kommt nicht an (409, siehe js/gp-daten.js).
// probe: Dateien mit eigenem Speicher (Generalprobe, Hörtexte), sie kommen nicht in den der Fassung
async function vomServer(req, d, fassung, probe) {
  try {
    const res = await fetch(req.mode === 'navigate' || probe ? req : new Request(req, { cache: 'no-cache' }));
    if (res.status !== 200) return res;
    const summen = (await (fassung === CACHE ? merkzettel() : lesen(fassung)))?.summen || {}, gut = await geprueft(d, res, summen);
    if (gut && !probe && fassung === CACHE && (summen[d] || d.startsWith('vendor/'))) await caches.open(CACHE).then(c => c.put(d, gut.clone())).catch(() => {});
    return gut || new Response('', { status: 409, statusText: 'Andere Fassung' });
  } catch { return offline(); }
}
// Dateien einer Generalprobe: immer genau die Fassung, mit der die Probe begonnen hat. Die Seite füllt den Cache vor dem Start.
async function ausProbe(adresse, v) {
  for (const key of await caches.keys()) {
    const hit = key.startsWith(NS + '-probe-') && key.endsWith('-' + v) && await caches.match(adresse, { cacheName: key });
    if (hit) return hit;
  }
  return null;
}
// Ton: Das iPhone fragt nach Ausschnitten (Range) und spielt nur, wenn die Antwort 206 ist.
async function teil(req, hit) {
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!range || (!range[1] && !range[2])) return hit;
  const b = await hit.blob(), typ = hit.headers.get('Content-Type') || b.type;
  const von = range[1] ? +range[1] : Math.max(0, b.size - +range[2]);
  const bis = range[1] && range[2] ? Math.min(+range[2], b.size - 1) : b.size - 1;
  if (von >= b.size || von > bis) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${b.size}` } });
  return new Response(b.slice(von, bis + 1, typ), { status: 206, statusText: 'Partial Content', headers: { 'Content-Type': typ, 'Content-Range': `bytes ${von}-${bis}/${b.size}`, 'Content-Length': String(bis - von + 1), 'Accept-Ranges': 'bytes' } });
}
