# TTS-Regie-Leitfaden (`mvp1` – Adventskalender)

Verbindlicher Leitfaden für den Agenten als **Hörbuch-Regisseur**, um Kapitel aus `story/kapitel/XX-*.md` in produktionsreife Regie-Manifeste (`story/tts/XX-*.json`) zu überführen und über `npm run tts:render` als `content/audio/XX.mp3` zu rendern.

---

## 1. Grundprinzip: Regisseur (Agent) vs. Tontechniker (Skript)

- **Original-Manuskript bleibt unberührt:** `story/kapitel/XX-*.md` bleibt sauberer, vorlesefertiger Fließtext ohne technische Tags oder Regie-Klammern.
- **Der Agent macht die Regie:** Du liest das Kapitel im Kontext von `story/style-guide.md`, zerlegst es dramaturgisch in Szenen, formulierst kurze englische `style`-Angaben (passend zu `gemini-3.8-flash-tts`) und pflegst Aussprache-Anpassungen im Manifest `story/tts/XX-*.json`.
- **Das Render-Skript macht die Technik:** `scripts/render-tts.ts` sendet das reine deutsche Transkript (`part.text`) sauber getrennt von der Regie (`part.speechMetadata.style`) an Gemini TTS (`Algieba`), cached Chunks in `.tts-cache/`, normalisiert die Lautstärke, setzt exakte Szenenpausen und exportiert `content/audio/XX.mp3`.

---

## 2. Fester Basis-Stil (`baseStyle`, auf Englisch)

Laut Google-TTS-Doku für `gemini-3.8-flash-tts` gehören Stil-Anweisungen **nicht** als langer Regie-Aufsatz ins Textfeld, sondern kurz und prägnant in `speechMetadata.style` – **auf Englisch**, während das Transkript in `text` 100 % Deutsch bleibt.

Damit *Algieba* über alle 24 Türchen wie ein einziger, vertrauter Hörbuchsprecher klingt, nutzt jedes Manifest denselben `baseStyle`:

> `warm, calm German audiobook narrator, natural unhurried pace, intimate and understated, subtle character nuance in dialogue without caricature`

**Regel:** `baseStyle` nicht willkürlich pro Kapitel umbauen. Szenenstimmung entsteht gezielt über das kurze Feld `style` pro Szene.

---

## 3. Szenen-Splitting (Dramaturgie & Chunk-Größe)

1. **Szene 0 (`00-ansage`):** Immer separat nur die erste Zeile (`Türchen eins. Bernsteinlicht.`) mit `pauseAfterMs: 1600`.
2. **Inhaltsszenen (`150–350 Wörter` pro Chunk):**
   - Trenne an **echten Stimmungs-, Orts- oder Zeitwechseln** – nie mitten im Dialog.
   - Ruhige Szenen über ~380 Wörter an einem natürlichen Absatzwechsel splitten (`pauseAfterMs: 600–800`), um Stimm-Drift am Ende langer Passagen zu vermeiden.
   - **Cliffhanger-Regel:** Die letzten 1–3 Absätze als eigener kurzer Chunk, damit Tempo und Spannung gezielt gedrosselt werden können (`pauseAfterMs: 0` am Kapitelende).

### Pausen-Richtwerte (`pauseAfterMs`)

| Übergang | Empfohlene Pause |
| --- | --- |
| Nach der Kapitel-Ansage | `1500–1800` ms |
| Weiterführung innerhalb derselben Szene (Split wegen Länge) | `500–800` ms |
| Leichter Zeitsprung am selben Ort | `1100–1400` ms |
| Harter Szenen-, Orts- oder Stimmungswechsel | `1600–2000` ms |
| Letzte Szene (Kapitelende) | `0` ms (Skript hängt automatisch 500 ms Ausklang an) |

---

## 4. Szenen-Stil (`style`) & Inline-Tags (doc-konform für `gemini-3.8-flash-tts`)

- **`style` pro Szene (kurz, 1 Zeile auf Englisch, ca. 6–18 Wörter):**
  - Beschreibt Stimmung, Tempo und emotionale Kurve dieser Szene – ohne lange Bullet-Listen (die laut Doku zu Voice-Drift führen).
  - Gute Beispiele:
    - `warm, inviting chapter opening, gentle pause after the first sentence`
    - `cozy, affectionate warmth, playful banter, brief quiet wonder`
    - `quiet, close, slower pace, hushed suspense building to awe`
- **Inline-Tags im Transkript (`text`) – nur sehr sparsam und zwingend auf Englisch:**
  - `gemini-3.8-flash-tts` unterstützt punktuelle Vocal-/Pausen-Tags in spitzen Klammern direkt im Text: `<short pause>`, `<long pause>`, `<sigh>`, `<whisper>`, `<laugh>`.
  - **Faustregel:** Erst ohne Inline-Tags rendern – dein geschriebener Text (*flüsterte*, *murmelte*, Gedankenstriche ` – `, `...`) leistet bereits den Großteil. Inline-Tags nur gezielt nach dem Probehören setzen, wenn eine konkrete Stelle einen extra Akzent braucht.
  - **Achtung Modell-Unterschied:** Falls testweise ein Legacy-Modell (`gemini-2.5-*` oder `gemini-3.1-*`) gewählt wird, formatiert `scripts/render-tts.ts` automatisch auf das klassische `DIRECTOR'S NOTES / TRANSCRIPT`-Schema um. Standard bleibt `gemini-3.8-flash-tts` mit `speechMetadata.style`.

---

## 5. Aussprache-Wörterbuch (`pronunciations`)

Kritische Namen oder Begriffe werden **nicht** im Original-Manuskript verändert, sondern im Manifest über `pronunciations` ersetzt, bevor der Text an Gemini TTS geht (Wortgrenzen-sicher).

Prüfkandidaten beim ersten Hörtest:
- `May` / `Mays` (falls *Algieba* englisch kippt → gezielt mappen)
- `Paddypups`, `Gender-Pay-Gap`

---

## 6. Manifest-Schema (`story/tts/XX-titel.json`)

```json
{
  "day": 1,
  "slug": "01-bernsteinlicht",
  "sourceFile": "story/kapitel/01-bernsteinlicht.md",
  "outputFile": "content/audio/01.mp3",
  "model": "gemini-3.8-flash-tts",
  "voice": "Algieba",
  "baseStyle": "warm, calm German audiobook narrator, natural unhurried pace, intimate and understated, subtle character nuance in dialogue without caricature",
  "pronunciations": {},
  "scenes": [
    {
      "id": "00-ansage",
      "label": "Kapitel-Ansage",
      "style": "warm, inviting chapter opening, gentle pause after the first sentence",
      "pauseAfterMs": 1600,
      "text": "Türchen eins. Bernsteinlicht."
    }
  ]
}
```

---

## 7. Workflow & Feedback-Loop

1. **Manifest erstellen:** Agent liest `story/kapitel/XX-*.md` und schreibt `story/tts/XX-*.json`.
2. **Dry-Run prüfen:** `npm run tts:render -- story/tts/XX-*.json --dry-run` prüft Schema, Wortzahlen, Request-Payload-Modus und Cache-Status ohne API-Kosten.
3. **Rendern:** `npm run tts:render -- story/tts/XX-*.json` generiert nur fehlende/geänderte Chunks und baut `content/audio/XX.mp3`.
4. **Probehören & gezielt nachschärfen:** Bei Feedback (z. B. *„Szene 4 zu hastig“*) passt der Agent nur `style`, `pauseAfterMs` oder gezielte `<short pause>`-Tags dieser Szene an und rendert erneut – alle anderen Szenen kommen aus dem Cache.
