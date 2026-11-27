# Repository Rules (`mvp1` – Adventskalender)

## Repo-Invarianten
- **Story-Änderungen immer committen & pushen:** Jede Änderung unter `story/` muss – genau wie Code – über einen Git-Worktree mit selektivem Staging auf `main` gemergt und gepusht werden.
- `story/` ist in `.dockerignore` eingetragen und wird nicht ins Docker-Image gebaut.

## Leitfäden (bei Bedarf laden)
- **Kapitel schreiben / überarbeiten:** Vorab `story/style-guide.md` sowie den relevanten Stand in `story/beat-sheet.md`, `story/characters.md` und `story/amulett-lore.md` lesen.
- **Kapitel reviewen:** Immer anhand der Checkliste in `story/review-guide.md` prüfen.
- **Audio / TTS produzieren:** Vorab `story/tts-guide.md` lesen; Original-Manuskripte in `story/kapitel/` bleiben frei von technischen TTS-Tags, Export ausschließlich über `npm run tts:render -- story/tts/XX-<slug>.json`.
