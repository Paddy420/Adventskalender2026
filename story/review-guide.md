# Kapitel-Review-Leitfaden (`Adventskalender2026`)

Verbindliche Checkliste für jede Review-Iteration eines Kapitels (`story/kapitel/XX-*.md`).

---

## 1. Grundhaltung (ehrlich, kritisch, konstruktiv)
- **Kein Wohlfühl-Review:** Nicht zu wohlwollend urteilen, nichts beschönigen und kein Auge zudrücken. Schwächen, flache Stellen, Logik-Lücken oder stilistische Holperer klar und direkt benennen – Anspruch ist, dass **jedes Kapitel wirklich sehr gut** wird.
- **Konstruktiv statt pauschal negativ:** Nicht grundlos alles schlechtreden, sondern jedes echte Problem konkret an der Textstelle festmachen und direkt einen besseren Vorschlag liefern. Starke Stellen dürfen kurz bestätigt bleiben, ohne die Kritik abzuschwächen.
- **Balance bei Kürzungen, Ausschmückung & Atmosphäre:** Wort-Korridor und TTS-Regeln sind Richtwerte, kein Selbstzweck. Atmosphärische Details, Alltags-Wärme sowie persönliche Beziehungs- und Figuren-Momente nicht reflexhaft für die Wortzahl streichen (Dosierungsregeln wie Mays Mäuse-Sprung richten sich gegen Wiederholungen in Folgekapiteln, nicht gegen bewusste Erst-Etablierungen). **Ausschmücken und Vertiefen ist ausdrücklich willkommen – auch über das Wort-Limit hinaus –, wenn es einen erheblichen Mehrwert für Spannung, Story, Pacing, Atmosphäre oder Figurentiefe bringt.** Umgekehrt aber überschwänglich in die Länge gezogene Stellen, zähe *Tell*-Passagen, holprige Übergänge, überlange Sätze und spürbare Dopplungen konsequent ansprechen und straffen.

---

## 2. Abgleich-Quellen (vor dem Review laden)
- Das **direkt vorherige Kapitel** (für nahtlosen Anschluss, Ton und Setting-Abwechslung) – sowie das **direkt folgende Kapitel**, falls es bereits existiert (für saubere Vorwärts-Kontinuität)
- Die relevanten Stellen in `story/beat-sheet.md`, `story/characters.md` und `story/amulett-lore.md`
- Bei Detailfragen zu Ton, Format oder TTS: `story/style-guide.md`

---

## 3. Review-Checkliste

1. **Spannungsbogen, Inhalt & Dramaturgie**
   - **Kapiteltitel (Abgleich mit der Reihe):** Prüfen, ob der Titel ideal zum Kapitel und zum bisherigen Titel-Stil passt (Abgleich mit den vorherigen Kapiteltiteln: kurz, 1–3 Wörter, prägnant, stimmungsvoll/symbolisch und **spoilerfrei** – wie *„Bernsteinlicht“*, *„In Scherben“* oder *„Leere Hände“* statt erklärender Doppeltitel oder Pointen-Verrat; zudem keine direkte Wortdopplung bzw. zu große Ähnlichkeit zu Nachbarkapiteln). Falls nicht ideal, konkrete Alternativen vorschlagen *(bei Umbenennung `content/calendar.config.json` und ggf. `story/tts/XX-*.json` mit-anpassen)*.
   - Packender Einstieg (Hook mitten in der Szene, kein trockenes *„Am Tag zuvor…“*).
   - Spürbare emotionale Kurve / Stimmungswechsel innerhalb des Kapitels.
   - Scharfer, nachhallender Cliffhanger in den letzten 1–3 Sätzen – nicht übererklären, sondern sauber abschneiden.
   - **Inhaltliches Mitdenken:** Wenn eine Szene, ein Konflikt, eine Alltags-Begründung oder der Cliffhanger flach wirkt oder Potenzial verschenkt, ausdrücklich konkrete inhaltliche/dramaturgische Alternativen vorschlagen (nicht nur gegen `beat-sheet.md` abhaken) – und bei Bedarf auch gezielt zum Ausbauen/Vertiefen raten, selbst wenn dadurch das Wort-Limit überschritten wird.

2. **Szeneninterne Logik**
   - Stimmige Raum-, Zeit-, Handlungs- und Bewegungslogik (z. B. keine unnötigen Ortswechsel oder vergessenen Gegenstände).
   - Emotionale Gesten passen zur Intensität der Szene (z. B. Stirn-Nasenrücken-Geste nur bei echtem Kummer/Zusammenbruch).

3. **Kapitelübergreifende Kontinuität**
   - Nahtloser Anschluss an das Ende des vorherigen Kapitels.
   - Konsistent mit allen vorherigen Kapiteln sowie `beat-sheet.md`, `characters.md` und `amulett-lore.md` (Wissensstände der Figuren, Patricks Vergessens-Verlauf, Namen/Anreden, Zustand und Verhalten des Steins).

4. **Sprache & Text-to-Speech-Eignung**
   - Eindeutige, gut vorlesbare Sätze mit natürlichem Rhythmus (8–18 Wörter, keine verschachtelten Nebensatz-Ketten).
   - Klare Redezuordnung fürs Ohr (immer sofort erkennbar, wer spricht).
   - Zeitformen sauber getrennt: **Erzähltext im Präteritum**, **Dialoge im natürlichen gesprochenen Perfekt/Präsens**.
   - Frei von Ziffern, Abkürzungen (`Dr.`, `z. B.`, `ca.`), Klammern und Markdown-Formatierung im Fließtext; Gedankenstriche konsequent als ` – ` mit Leerzeichen.

5. **Wortwiederholungen & Stil**
   - Keine direkten Wort- oder Wortstamm-Wiederholungen in kurzem Abstand (z. B. *Daumen / Daumennagel*).
   - Keine sperrigen/ungewöhnlichen Verbformen (z. B. *„glomm“*) und keine schiefen Bilder (z. B. *„lautlos liegen“*).

6. **Figurenstimmen & Anrede-Verlauf**
   - Da eine einzige TTS-Stimme liest, müssen die Figuren über Wortwahl, Satzbau und Rhythmus unterscheidbar sein.
   - Anreden und Tonfall passen exakt zum aktuellen Story-Stand (z. B. Patricks schleichender Wechsel von *„Schatz“ / „mein Engel“* zu *„Svenja“*; striktes *„Sie“* bei Doktor Brenner; herzliches *„Du“* bei Frida).

7. **Abwechslung, Pacing & Dosierung**
   - Keine Setting-, Wetter- oder Ablauf-Aufgüsse zum direkten Vorgängerkapitel – und keine wiederholten „November-…“-Komposita (*Novembersonne, Novemberlicht, Novemberwind*) oder Standard-Lichtfloskeln (*blasses/tiefes Sonnenlicht*).
   - Maximal 2–3 ausgespielte Szenen, keine Zeitraffer-Zusammenfassungen (*„er erzählte von seinem Tag“*, *„wenig später“*) und kein gehetztes Ende zugunsten der Wortzahl.
   - **Aktiver Check auf Atem & Vertiefung:** Gezielt prüfen, ob wichtige emotionale Momente, Übergänge, Konflikte oder Alltags-Wärme zu schnell abgehakt werden und durch 2–4 zusätzliche Sätze für Atmosphäre, sinnliche Details oder Figuren-Reibung spürbar gewinnen würden (nur bei echtem Mehrwert vorschlagen, kein künstliches Strecken).
   - *Show over Tell* (körperliche, sinnliche Details bei zentralen Emotionen, aber kein dogmatisches *Tell*-Verbot: einzelne, kurze *Tell*-Sätze in homöopathischer Dosis nicht reflexhaft ankreiden, nur zähe *Tell*-Passagen oder übererklärte Gefühlsblöcke monieren) und sparsame Dosierung wiederkehrender Motive/Gesten (z. B. Mays schiefes Ohr).
   - **Keine wiederkehrenden Schablonen:** Körperliche Stress-Signale (*Herz rast/pocht, Hals eng, Magen zieht sich zusammen, klamme Finger*) regelmäßig über äußere Mikro-Handlungen variieren; bereits etablierte Orte (Antiquariat, Werkstatt) bei Folgebesuchen nicht erneut mit kompletter Türglocken-/Wärme-/Geruchs-Aufzählung einleiten; Figuren-Tics (z. B. Brenners Brille abnehmen) sparsam dosieren.

---

## 4. Review-Output & Ablauf (Überblick → Häppchen)
1. **Kompakter Gesamtüberblick (zuerst):** Alle Befunde knapp und klar nach Priorität auflisten (ohne schon jede einzelne Textänderung auszubreiten):
   - **Blocker / Logik & Kontinuität** (muss korrigiert werden)
   - **Spannung, Pacing & Figuren** (dramaturgische Verbesserungen – inklusive Bewertung des **Kapiteltitels** im Abgleich mit dem Stil der vorherigen Kapitel sowie konkretem Hinweis auf **Ausbau- & Vertiefungspotenzial**, wo eine Szene durch mehr Atem, Atmosphäre oder Figurentiefe spürbar gewinnt)
   - **Sprache, TTS & Wortwiederholungen** (stilistische Glättungen)
2. **Häppchenweise Abstimmung (1–3 Punkte pro Runde):** Die konkreten Änderungsvorschläge (mit Textstelle und direktem Vorher/Nachher – chirurgisch statt Kahlschlag, damit das Kapitel nicht komplett neu kuratiert werden muss; bei echten Längen auch konkrete Kürzungs-/Streichvorschläge mit exaktem Satz und kurzer Begründung, nur bei Bedarf) **nicht alle auf einmal**, sondern in gut diskutierbaren Paketen abfragen:
   - **1 großer/komplexer Punkt** einzeln,
   - **2 thematisch zusammengehörige** mittlere/größere Punkte gemeinsam, oder
   - **bis zu 3 kleine Punkte** (z. B. Wortwiederholungen/TTS-Details) gebündelt.
   - Nach dem Gesamtüberblick direkt das **erste Häppchen** zur Diskussion stellen.
3. **Sofortige Einarbeitung pro Häppchen:** Sobald ein Häppchen besprochen und freigegeben bzw. entschieden ist, die Änderungen **sofort direkt ins Kapitel einarbeiten** (nicht erst sammeln, bis alle Häppchen durch sind) – und direkt danach das nächste Häppchen vorstellen. Falls bereits eine zugehörige `story/tts/XX-*.json` existiert, diese direkt mit-synchronisieren. Änderungen ohne ausdrückliches Go bleiben weiterhin tabu.
