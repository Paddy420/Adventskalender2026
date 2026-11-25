# Repository Rules (`mvp1` – Adventskalender)

## Story & Inhalte (`story/`)
- Alle Story-Dokumente (Beat Sheet, Figuren, Lore, Style Guide sowie Kapitel-Entwürfe unter `story/kapitel/`) liegen im Ordner `story/` dieses Repositories.
- **Änderungen an der Geschichte immer committen & pushen:** Jede inhaltliche Änderung an der Geschichte (z. B. `story/beat-sheet.md`, `story/characters.md`, `story/amulett-lore.md`, `story/style-guide.md` oder Kapitel-Entwürfe in `story/kapitel/`) muss – genau wie Code-Änderungen – sauber über einen Git-Worktree mit selektivem Staging auf `main` gemergt und gepusht werden.
- `story/` ist in `.dockerignore` eingetragen und wird nicht mit ins Docker-Image gebaut.
