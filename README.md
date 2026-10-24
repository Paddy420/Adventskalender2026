# 🏡 Haushaltsplaner

Gemeinsame Web-App & PWA zur Haushaltsorganisation (Einkaufsliste, Vorrat & Stammartikel, Rezepte, Essensplan, Aufgaben und KI-Assistent).

> 📄 **Vollständiges Konzept & Architektur**: Siehe [`docs/KONZEPT.md`](docs/KONZEPT.md) für alle fachlichen Entscheidungen, Datenfluss-Diagramme und die Roadmap.

## Funktionen

- **Einkaufsliste**:
  - Schnelleingabe (z. B. `2 Paprika, Gouda`) mit Autovervollständigung aus der Kaufhistorie.
  - Automatische Sortierung in typischer Supermarkt-Laufreihenfolge (Warengruppen).
  - Zuordnung lernt mit (wird pro Artikel gemerkt).
  - Gekaufte Artikel im Warenkorb anzeigen und mit einem Klick archivieren.
  - Echtzeit-Synchronisation zwischen beiden Geräten via Server-Sent Events (SSE).
  - **Offline-fähig**: Abhaken und Erfassen funktioniert auch ohne Netz im Laden; synchronisiert automatisch, sobald wieder Verbindung besteht.
  - PWA: Auf iOS (Safari -> Zum Home-Bildschirm) und Android (Chrome -> App installieren) installierbar.
- **Spracheingabe**:
  - Mikrofon-Aufnahme in der App.
  - Gemini KI extrahiert die Artikel (z. B. *"Ich habe die letzte Packung Nudeln angebrochen"* -> `Nudeln`) und ordnet Warengruppen zu.
  - Browser-Diktat als lokaler Fallback.
- **Mehrbenutzer / Haushalt**:
  - Eigene Zugänge für Partner/Partnerin unter `/einstellungen`.
  - Dauerhafte Sitzung (kein ständiges Neu-Einloggen beim Einkaufen).

## Tech-Stack

- **Frontend & Backend**: SvelteKit 3 + Svelte 5 (Runes) + TypeScript + Node.js
- **Datenbank**: SQLite via `node:sqlite` (integriert in Node 26) mit WAL-Modus
- **Echtzeit**: Server-Sent Events (SSE)
- **KI**: Google Gemini (`gemini-3.8-flash` via `@google/genai`)

## Konfiguration (Umgebungsvariablen)

| Variable | Beschreibung | Standard |
|---|---|---|
| `PORT` | HTTP-Port | `3000` |
| `HOST` | Bind-Adresse | `0.0.0.0` |
| `DATA_DIR` | Verzeichnis für SQLite-Datenbank | `./data` |
| `GEMINI_API_KEY` | Google Gemini API Key | *(optional, Fallback auf Heuristik)* |
| `GEMINI_MODEL` | Gemini Modellname | `gemini-3.8-flash` |

## Deployment auf Dokploy (MVP)

- Repo: `Paddy420/mvp1`
- Domain: https://mvp1.noll-patrick.de
- Service `web` lauscht intern auf Port `3000` via `expose: ["3000"]`.
- Die SQLite-Datenbank liegt persistent im Docker Volume `haushalt_data`.
