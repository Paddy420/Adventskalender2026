# Repository Rules (`mvp1` – Adventskalender)

## Repo-Invarianten
- **Story-Änderungen immer committen & pushen:** Jede Änderung unter `story/` muss – genau wie Code – über einen Git-Worktree mit selektivem Staging auf `main` gemergt und gepusht werden.
- **Allgemeine Erkenntnisse aus Iterationen festhalten:** Ergeben sich aus User-Reviews, Kommentaren oder Diskussionen neue **kapitelübergreifende** Präferenzen, Stil-/Review-Regeln, Figuren-Details oder Story-/Lore-Entscheidungen, diese proaktiv in der passenden Datei unter `story/` (`style-guide.md`, `review-guide.md`, `beat-sheet.md`, `characters.md` oder `amulett-lore.md`) dokumentieren. **Strikt filtern:** Nur generelle, wiederverwendbare Prinzipien aufnehmen – keine zu spezifischen Einzelkorrekturen (z. B. „Wort A statt Wort B“).
- `story/` ist in `.dockerignore` eingetragen und wird nicht ins Docker-Image gebaut.

## Leitfäden (bei Bedarf laden)
- **Kapitel schreiben / überarbeiten:** Vorab `story/style-guide.md` sowie den relevanten Stand in `story/beat-sheet.md`, `story/characters.md` und `story/amulett-lore.md` lesen. Bei neuen oder umbenannten Kapiteln den Titel direkt in `content/calendar.config.json` (`chapters.<tag>.title`) eintragen.
- **Kapitel reviewen:** Immer anhand der Checkliste in `story/review-guide.md` prüfen.
- **Audio / TTS produzieren:** Vorab `story/tts-guide.md` lesen; Original-Manuskripte in `story/kapitel/` bleiben frei von technischen TTS-Tags, Export ausschließlich über `npm run tts:render -- story/tts/XX-<slug>.json` (synchronisiert den Kapiteltitel automatisch nach `content/calendar.config.json`).
