# TTS-Regie-Leitfaden (`mvp1` – Adventskalender)

Verbindlicher Leitfaden für den Agenten als **Hörbuch-Regisseur**, um Kapitel aus `story/kapitel/XX-*.md` in produktionsreife Regie-Manifeste (`story/tts/XX-*.json`) zu überführen und über `npm run tts:render` als `content/audio/XX.mp3` zu rendern.

---

## 1. Grundprinzip: Regisseur (Agent) vs. Tontechniker (Skript)

- **Original-Manuskript bleibt unberührt:** `story/kapitel/XX-*.md` bleibt sauberer, vorlesefertiger Fließtext ohne technische Tags oder Regie-Klammern.
- **Der Agent macht die Regie:** Du liest das Kapitel im Kontext von `story/style-guide.md`, zerlegst es dramaturgisch in Szenen, schreibst maßgeschneiderte Regieanweisungen für jede Szene und pflegst Aussprache-Anpassungen im Manifest `story/tts/XX-*.json`.
- **Das Render-Skript macht die Technik:** `scripts/render-tts.ts` rendert jede Szene deterministisch über die Gemini-TTS-API (`Algieba`), cached fertige Chunks lokal in `.tts-cache/`, normalisiert die Lautstärke, setzt exakte Szenenpausen und exportiert `content/audio/XX.mp3`.

---

## 2. Feste Basis-Persona (über alle 24 Türchen konstant)

Damit die Stimme über alle 24 Tage wie **ein einziger, vertrauter Hörbuchsprecher** klingt, verwendet jedes Manifest dieselbe Basis-Persona im Feld `basePersona`:

> `Du bist ein ruhiger, warmherziger deutscher Hörbuchsprecher. Du liest eine atmosphärische, märchenhaft-geheimnisvolle Weihnachtsgeschichte in natürlichem, entspanntem Tempo. Deine Stimme klingt nahbar, menschlich und unaufgeregt – nie reißerisch, nie übertrieben theatralisch, nie nach Werbesprecher. Dialoge spielst du subtil über Rhythmus, Wärme und Stimmfarbe an, ohne Stimmen zu karikieren.`

**Regel:** Ändere `basePersona` nicht willkürlich pro Kapitel. Stimmung und Dramatik entstehen über die **Szenen-Regie (`direction`)**, nicht durch eine neue Grundstimme.

---

## 3. Szenen-Splitting (Dramaturgie & Chunk-Größe)

Teile jedes Kapitel wie folgt in `scenes` auf:

1. **Szene 0 (`ansage`):** Immer separat nur die erste Zeile (`Türchen eins. Bernsteinlicht.`) mit `pauseAfterMs: 1600`.
2. **Inhaltsszenen (`150–350 Wörter` pro Chunk):**
   - Trenne an **echten Stimmungs-, Orts- oder Zeitwechseln** – nicht blind nach Wortzahl mitten im Dialog.
   - Wenn eine ruhige Szene länger als ~380 Wörter ist, teile sie an einem natürlichen Absatzwechsel mit kurzem `pauseAfterMs` (z. B. `600–800`), damit die TTS-Stimme nicht abdriftet.
   - **Cliffhanger-Regel:** Die letzten 1–3 Absätze vor dem Kapitelende dürfen (und sollen) ein eigener kurzer Chunk sein, damit Tempo und Spannung für den Schluss sauber heruntergefahren werden können (`pauseAfterMs: 0` am Kapitelende).

### Pausen-Richtwerte (`pauseAfterMs`)

| Übergang | Empfohlene Pause |
| --- | --- |
| Nach der Kapitel-Ansage | `1500–1800` ms |
| Weiterführung innerhalb derselben Szene (Split wegen Länge) | `500–800` ms |
| Leichter Zeitsprung am selben Ort | `1100–1400` ms |
| Harter Szenen-, Orts- oder Stimmungswechsel | `1600–2000` ms |
| Letzte Szene (Kapitelende) | `0` ms (Skript ergänzt automatisch sanftes Ausklingen) |

---

## 4. Szenen-Regie (`direction`) schreiben – Qualität statt Overacting

Jede Szene bekommt eine kurze, präzise `direction` (2–4 Sätze, auf Deutsch oder Englisch konsistent gehalten – für deutsche Texte ist Deutsch ideal, da Aussprache und Melodie natürlich bleiben).

**Was eine gute `direction` enthält:**
1. **Grundstimmung & Atmosphäre** (z. B. *herbstlich-ruhig*, *warm und vertraut*, *schleichendes Unbehagen*, *gedämpft und angespannt*).
2. **Tempo & Dynamik** (z. B. *gemächlich*, *leicht beschwingt im Dialog*, *spürbar langsamer werdend, mit bewussten Pausen vor dem letzten Satz*).
3. **Hinweise zu den Figuren in dieser Szene** (z. B. *Patrick liebevoll und leicht neckend, Svenja schlagfertig und warm*; *Brenner ruhig, kultiviert, höflich-distanziert*).

**Was du vermeiden solltest:**
- Keine überladenen 10-Punkte-Regieanweisungen pro Szene (führt zu Stimm-Drift).
- Keine harten Sprünge in der Grundstimme (z. B. nicht *„flüstere extrem gruselig wie im Horrorfilm“* – lieber *„leise, nah am Mikrofon, verhalten und spannungsvoll“*).
- **Inline-Regie im Text extrem sparsam:** Der geschriebene Text (Redebegleitsätze wie *flüsterte*, *murmelte*, Gedankenstriche ` – `, `...`) erledigt 80 % der Betonung automatisch. Nur wenn eine konkrete Stelle nach dem Probehören nicht trägt, gezielt mit Pausen oder feiner Umformulierung im Manifest nachsteuern.

---

## 5. Aussprache-Wörterbuch (`pronunciations`)

Kritische Namen oder Begriffe werden **nicht** im Original-Manuskript verfremdet, sondern im Manifest (oder global im Skript) über `pronunciations` ersetzt, bevor der Text an Gemini TTS geht.

Standard-Prüfkandidaten:
- `May` → zunächst im Original testen; falls *Algieba* ins Englische kippt oder komisch betont, per Mapping (z. B. `"May": "Mäi"` oder `"Mei"`) feinjustieren.
- `Paddypups`, `Gender-Pay-Gap`, englische Lehnwörter → beim ersten Hörtest prüfen und bei Bedarf ins Mapping aufnehmen.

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
  "basePersona": "Du bist ein ruhiger, warmherziger deutscher Hörbuchsprecher...",
  "pronunciations": {},
  "scenes": [
    {
      "id": "00-ansage",
      "label": "Kapitel-Ansage",
      "direction": "Ruhig, warm, einladend mit kleiner Pause nach dem Punkt.",
      "pauseAfterMs": 1600,
      "text": "Türchen eins. Bernsteinlicht."
    }
  ]
}
```

---

## 7. Workflow & Feedback-Loop

1. **Manifest erstellen:** Agent liest `story/kapitel/XX-*.md` und schreibt `story/tts/XX-*.json`.
2. **Dry-Run prüfen:** `npm run tts:render -- story/tts/XX-*.json --dry-run` prüft Schema, Wortzahlen, Aussprache-Ersetzungen und Cache-Status ohne API-Kosten.
3. **Rendern:** `npm run tts:render -- story/tts/XX-*.json` generiert nur fehlende/geänderte Chunks und baut `content/audio/XX.mp3`.
4. **Probehören & gezielt nachschärfen:** Bei Feedback wie *„Szene 3 wirkt gehetzt“* ändert der Agent nur `direction` (oder `pauseAfterMs`) von Szene 3 und führt `npm run tts:render` erneut aus – alle anderen Szenen kommen sofort aus dem Cache.
5. **Türchen-Titel synchronisieren:** `content/calendar.config.json` mit dem finalen Kapiteltitel aktualisieren (optional) und alles sauber über Worktree committen & pushen.
