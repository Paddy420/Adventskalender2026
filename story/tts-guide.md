# TTS-Regie-Leitfaden (`Adventskalender2026`)

Verbindlicher Leitfaden für den Agenten als **Hörbuch-Regisseur**, um Kapitel aus `story/kapitel/XX-*.md` in produktionsreife Regie-Manifeste (`story/tts/XX-*.json`) zu überführen und über `npm run tts:render` als `content/audio/XX.mp3` zu rendern.

---

## 1. Grundprinzip: Regisseur (Agent) vs. Tontechniker (Skript)

- **Original-Manuskript bleibt unberührt:** `story/kapitel/XX-*.md` bleibt sauberer, vorlesefertiger Fließtext ohne technische Tags oder Regie-Klammern.
- **Der Agent macht die Regie:** Du liest das Kapitel im Kontext von `story/style-guide.md`, zerlegst es dramaturgisch in Szenen, formulierst kurze englische `style`-Angaben (passend zu `gemini-3.8-flash-tts`) und pflegst Aussprache-Anpassungen im Manifest `story/tts/XX-*.json`.
- **Das Render-Skript macht die Technik:** `scripts/render-tts.ts` sendet das reine deutsche Transkript (`part.text`) sauber getrennt von der Regie (`part.speechMetadata.style`) an Gemini TTS (`Charon` oder optional eine Voice-Design-/Remix-ID `voice_...`), fordert rohes 24-kHz-Linear-PCM (`AUDIO_L16`, mit defensivem WAV-RIFF-Header-Parsing) an, cached Chunks in `.tts-cache/`, setzt exakte Szenenpausen, normalisiert die Lautstärke **kapitelweit** (Silence-Gated RMS, damit leise Szenen ihre Dynamik behalten) und exportiert `content/audio/XX.mp3`.

---

## 2. Fester Basis-Stil (`baseStyle`, auf Englisch)

Laut Google-TTS-Doku für `gemini-3.8-flash-tts` gehören Stil-Anweisungen **nicht** als langer Regie-Aufsatz ins Textfeld, sondern kurz und prägnant in `speechMetadata.style` – **auf Englisch**, während das Transkript in `text` 100 % Deutsch bleibt.

Damit *Charon* über alle 24 Türchen wie ein einziger, vertrauter Hörbuchsprecher klingt (ohne Voice-Drift durch lange Persona-Wiederholungen), nutzt jedes Manifest denselben kompakten `baseStyle`:

> `warm, calm audiobook narration, natural unhurried pace, intimate and understated`

- **Regel:** `baseStyle` nicht willkürlich pro Kapitel umbauen. Szenenstimmung entsteht gezielt über das kurze Feld `style` pro Szene.
- **Optional (Voice Design / Remixing):** Falls später über `POST /v1beta/voices` eine feste Custom-Stimme (`voice_...`) angelegt wird, kann sie direkt im Feld `voice` eingetragen und `baseStyle` leer gelassen (`""`) werden.
- **Sprachcode:** `languageCode: "de-DE"` im Manifest verankert die deutsche Aussprache zusätzlich in `speechConfig`.

---

## 3. Szenen-Splitting (Dramaturgie & Chunk-Größe)

1. **Szene 0 (`00-ansage`):** Immer separat nur die erste Zeile (`Türchen eins. Bernsteinlicht.`) mit `pauseAfterMs: 1600`.
2. **Inhaltsszenen (`150–350 Wörter` pro Chunk, Ziel ~1:45 Min. / ~250–340 Wörter):**
   - **Nicht zu kleinteilig splitten:** Jeder manuelle Chunk-Schnitt birgt das Risiko eines hörbaren Stimm-Wechsels – daher zusammenhängende Szenen möglichst am Stück lassen und erst **ab ~350 Wörtern** (~1:45–2:00 Min., kurz bevor der interne Modell-Drift einsetzt) teilen (`steady, natural storytelling`).
   - **Bevorzugt am Dialog-Einsatz splitten (Stimm-Kaschierung):** Wenn eine lange Szene geteilt werden muss, den Schnitt **bevorzugt direkt vor einer wörtlichen Rede bzw. einem Sprecherwechsel** setzen (statt zwischen zwei reinen Erzähler-Absätzen). Da der Sprecher für eine Figur ohnehin seine Stimme leicht verstellt, kaschiert der Dialog-Einsatz einen minimalen Timbre-Wechsel zwischen zwei API-Calls sehr effektiv. **Wichtig:** Dafür nur eine **sehr kurze Pause (`150–350 ms`)** setzen, damit der Gesprächsfluss natürlich bleibt (nie mitten im Satz schneiden).
   - Trenne ansonsten nur an **echten Stimmungs-, Orts- oder Zeitwechseln**.
   - **Cliffhanger-Regel:** Die letzten 1–3 Absätze als eigener kurzer Chunk, damit Tempo und Spannung gezielt gedrosselt werden können (`pauseAfterMs: 0` am Kapitelende).

### Pausen-Richtwerte (`pauseAfterMs`)

| Übergang | Empfohlene Pause |
| --- | --- |
| Nach der Kapitel-Ansage | `1500–1800` ms |
| Dialog-Split (Schnitt direkt vor wörtlicher Rede / Sprecherwechsel) | `150–350` ms |
| Weiterführung innerhalb derselben Szene (Split ohne Dialog-Einsatz) | `500–900` ms |
| Leichter Zeitsprung am selben Ort | `1100–1400` ms |
| Harter Szenen-, Orts- oder Stimmungswechsel | `1600–2000` ms |
| Letzte Szene (Kapitelende) | `0` ms (Skript hängt automatisch 500 ms Ausklang an) |

---

## 4. Szenen-Stil (`style`) & Inline-Tags (doc-konform für `gemini-3.8-flash-tts`)

- **Standard-`style` statt Einzelregie pro Szene (wichtig gegen Stimm-Brüche):**
  - Da jede Szene ein eigener API-Call ohne Audio-Historie ist, führen ständig wechselnde `style`-Anweisungen zu hörbaren Timbre- und Mikrofon-Nähe-Sprüngen zwischen zwei Szenen.
  - **Standard für alle regulären Erzähl- und Dialogszenen:** Einheitlich `steady, natural storytelling` verwenden – der `baseStyle` liefert bereits die warme Hörbuch-Grundfarbe, und der deutsche Text (*flüsterte*, *grinste*, `...`, Gedankenstriche) steuert die Betonung von selbst.
  - **Abweichungen nur bei echten dramaturgischen Ausnahmen (kurz, ca. 4–8 Wörter auf Englisch):**
    - **Kapitel-Ansage (`00-ansage`):** `warm, inviting chapter opening`
    - **Cliffhanger / echte Spannungsspitze:** `slightly slower, rising suspense`
    - **Echtes, mehrsätziges Flüstern einer Figur:** `whispered, tense and urgent`
  - **Stimmkonsistenz-Regel für `Charon`:** In normalen Szenen und Übergängen keine zusätzlichen Nähe- oder Lautstärke-Trigger wie `hushed`, `quiet, close`, `soft` oder `whispered` auf den `baseStyle` schichten (diese drücken *Charon* in eine andere, gehauchte Stimmlage und erzeugen harte Brüche).
- **Inline-Tags im Transkript (`text`) – nur sehr sparsam, punktuell und zwingend auf Englisch:**
  - `gemini-3.8-flash-tts` unterstützt punktuelle Vocal-/Pausen-Tags in spitzen Klammern direkt im Text: `<short pause>`, `<long pause>`, `<sigh>`, `<breath>`, `<gasp>`, `<cough>`, `<laugh>` (sowie für ganz punktuelle Flüster-Einwürfe `<whispers>` / `<whispering>`).
  - **Faustregel:** Erst ohne Inline-Tags rendern – dein geschriebener Text (*flüsterte*, *murmelte*, Gedankenstriche ` – `, `...`) leistet bereits den Großteil. Inline-Tags nur gezielt nach dem Probehören setzen, wenn eine konkrete Stelle einen extra Akzent braucht.
  - **Achtung Modell-Unterschied:** Falls testweise ein Legacy-Modell (`gemini-2.5-*` oder `gemini-3.1-*`) gewählt wird, formatiert `scripts/render-tts.ts` automatisch auf ein Legacy-Prompt-Schema (`#### TRANSCRIPT`) um. Standard bleibt `gemini-3.8-flash-tts` mit `speechMetadata.style`.

---

## 5. Aussprache-Wörterbuch & Archiv (`pronunciations`)

Kritische Namen oder Begriffe werden **nicht** im Original-Manuskript verändert, sondern im Manifest über `pronunciations` ersetzt, bevor der Text an Gemini TTS geht (Wortgrenzen-sicher, längste Begriffe zuerst, ohne `<...>`-Inline-Tags anzutasten).

- **Zentrales Archiv:** Alle bereits getesteten Wörter und bestätigten phonetischen Alternativen werden zentral in [`story/tts/aussprache-archiv.md`](aussprache-archiv.md) gepflegt.
- **Einmal definieren, immer wiederverwenden:** Wenn ein Wort (z. B. `May`, das wie der englische Monat *May* klingen soll) eine phonetische Alternative braucht, wird diese **einmalig** im Archiv hinterlegt und fortan in jedes relevante Kapitel-Manifest (`pronunciations`) übernommen – nie bei jedem Kapitel neu suchen oder raten.
- **Neue Stolperfallen vorab testen:** Tauchen in einem neuen Kapitel ungetestete Namen, Orte, Anglizismen oder Bindestrich-Komposita auf, werden sie **vor** dem Kapitel-Render gebündelt in einem kompakten Test-Manifest (z. B. `story/tts/00-stresstest.json`) probegehört und anschließend im Archiv (als Ersetzung oder auf der Whitelist) festgehalten.

---

## 6. Manifest-Schema (`story/tts/XX-titel.json`)

```json
{
  "day": 1,
  "slug": "01-bernsteinlicht",
  "sourceFile": "story/kapitel/01-bernsteinlicht.md",
  "outputFile": "content/audio/01.mp3",
  "model": "gemini-3.8-flash-tts",
  "voice": "Charon",
  "languageCode": "de-DE",
  "baseStyle": "warm, calm audiobook narration, natural unhurried pace, intimate and understated",
  "pronunciations": {},
  "scenes": [
    {
      "id": "00-ansage",
      "label": "Kapitel-Ansage",
      "style": "warm, inviting chapter opening, gentle wonder",
      "pauseAfterMs": 1600,
      "text": "Türchen eins. Bernsteinlicht."
    }
  ]
}
```

---

## 7. Workflow & Feedback-Loop

1. **Stolperfallen-Scan & Archiv-Abgleich (Pflicht vor dem Rendern):**
   - `story/kapitel/XX-*.md` auf potenzielle TTS-Stolperfallen prüfen (Namen, Orte, Anglizismen, Bindestrich-Komposita, Ziffern/Abkürzungen).
   - Mit [`story/tts/aussprache-archiv.md`](tts/aussprache-archiv.md) abgleichen:
     - Bekannte Wörter mit hinterlegter `pronunciations`-Alternative direkt ins Manifest übernehmen.
     - Bereits auf der Whitelist stehende Wörter nicht erneut testen.
     - **Neue, ungetestete Stolperfallen** zuerst gebündelt in einem kompakten Stresstest-Manifest (z. B. `story/tts/00-stresstest.json`, ohne gleich ein ganzes Kapitel zu rendern) testen und probehören.
   - Ergebnis (Whitelist oder phonetische Alternative) dauerhaft in [`story/tts/aussprache-archiv.md`](tts/aussprache-archiv.md) nachtragen.
2. **Manifest erstellen:** Agent liest `story/kapitel/XX-*.md` und schreibt `story/tts/XX-*.json` (inkl. der benötigten `pronunciations` aus dem Archiv).
3. **Dry-Run prüfen:** `npm run tts:render -- story/tts/XX-*.json --dry-run` prüft Schema, Wortzahlen, Request-Payload-Modus und Cache-Status ohne API-Kosten.
4. **Rendern:** `npm run tts:render -- story/tts/XX-*.json` generiert nur fehlende/geänderte Chunks, baut `content/audio/XX.mp3` und synchronisiert den Kapiteltitel aus Szene `00-ansage` automatisch in `content/calendar.config.json`.
5. **Probehören & gezielt nachschärfen:** Bei Feedback (z. B. *„Szene 4 zu hastig“*) passt der Agent nur `style`, `pauseAfterMs` oder gezielte `<short pause>`-Tags dieser Szene an und rendert erneut (oder gezielt mit `--scene <id>`) – alle anderen Szenen kommen aus dem Cache. Neue Aussprache-Funde sofort auch ins Archiv aufnehmen.
