# Repository Rules (`mvp1` – Adventskalender)

## Story & Inhalte (`story/`)
- Alle Story-Dokumente (Beat Sheet, Figuren, Lore, Style Guide sowie Kapitel-Entwürfe unter `story/kapitel/`) liegen im Ordner `story/` dieses Repositories.
- **Änderungen an der Geschichte immer committen & pushen:** Jede inhaltliche Änderung an der Geschichte (z. B. `story/beat-sheet.md`, `story/characters.md`, `story/amulett-lore.md`, `story/style-guide.md` oder Kapitel-Entwürfe in `story/kapitel/`) muss – genau wie Code-Änderungen – sauber über einen Git-Worktree mit selektivem Staging auf `main` gemergt und gepusht werden.
- `story/` ist in `.dockerignore` eingetragen und wird nicht mit ins Docker-Image gebaut.

## Audio-Produktion & TTS-Regie (`story/tts/` → `content/audio/`)
- **Rollenverteilung:** Der Agent übernimmt die kreative Hörbuch-Regie anhand von `story/tts-guide.md` und erstellt pro Kapitel ein strukturiertes Regie-Manifest unter `story/tts/XX-<slug>.json` (Szenen-Splitting, Stimmungs-Regie für `Algieba`, Pausenlängen, Aussprache-Mapping). Das Original-Manuskript in `story/kapitel/` bleibt frei von technischen TTS-Tags.
- **Deterministischer Export:** Das eigentliche Rendern (Gemini TTS API, Chunk-Caching in `.tts-cache/`, PCM-Normalisierung, Szenenpausen und MP3-Export nach `content/audio/XX.mp3`) erfolgt ausschließlich über `npm run tts:render -- story/tts/XX-<slug>.json` (vorab mit `--dry-run` prüfen).
- **Nachbesserungen:** Bei Hör-Feedback immer nur die betroffene Szene im Regie-Manifest anpassen und erneut rendern – unveränderte Szenen werden automatisch aus dem lokalen Cache wiederverwendet.
