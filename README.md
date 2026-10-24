# 🏡 Haushaltsplaner

Gemeinsame Web-App & PWA zur Haushaltsorganisation (Einkaufsliste, Vorrat & Stammartikel, Rezepte, Essensplan, Aufgaben und KI-Assistent).

> 📄 **Vollständiges Konzept & Architektur**: Siehe [`docs/KONZEPT.md`](docs/KONZEPT.md) für alle fachlichen Entscheidungen, Datenfluss-Diagramme und die Roadmap.

## Funktionen

- **Einkaufsliste & Artikel (`/`)**:
  - Claude-artiges Pill-Menü: Direkter Wechsel zwischen **Liste** und **Artikel** (Stammartikel-Verwaltung).
  - Schnelleingabe (z. B. `2 Paprika, Gouda`) mit Autovervollständigung aus der Kaufhistorie.
  - **Sticky Vorschläge unten**: Fällige Stammartikel (`Fällig: + Milch, + Kaffee`) direkt über dem Eingabefeld in Daumenhöhe antippbar.
  - Automatische Sortierung in typischer Supermarkt-Laufreihenfolge (Warengruppen).
  - Zuordnung lernt mit (wird pro Artikel gemerkt).
  - Gekaufte Artikel im Warenkorb anzeigen und mit einem Klick archivieren.
  - Echtzeit-Synchronisation zwischen beiden Geräten via Server-Sent Events (SSE).
  - **Offline-fähig**: Im Funkloch im Laden weiter abhaken und erfassen; synchronisiert automatisch im Hintergrund.
  - PWA: Auf iOS (Safari) und Android (Chrome) installierbar.
- **Artikel & Stammartikel-Verwaltung**:
  - Übersicht aller jemals gekauften Artikel (Häufigkeit & zuletzt gekauft).
  - Feste Stammartikel (Stern ★) oder manuelles Anlegen mit Standard-Menge und Rhythmus.
  - 1-Klick-Übernahme auf die Einkaufsliste.
- **Rezepte-Sammlung (`/rezepte`)**:
  - Eigene Gerichte anlegen, bearbeiten, Zutaten und Schritte nummeriert erfassen.
  - Import per **Link** (Chefkoch, Blogs etc.) und Freitext-Erkennung.
  - Notizen & Tipps für das nächste Mal hinterlegen („nächstes Mal weniger Salz“).
  - Fehlende Zutaten mit 1 Klick auf die Einkaufsliste übernehmen.
- **Dynamischer Essensplan (`/essensplan`)**:
  - Rollierende Tage-Ansicht (flexibel ab heute, morgen oder übermorgen; 3, 5, 7 Tage).
  - Tage flexibel überspringbar („Auswärts essen / Pause“).
  - Gerichte mit oder ohne Rezept einplanen, Reste-Markierung („für 2 Tage kochen“).
  - **„🛒 Zutaten aller geplanten Tage auf die Einkaufsliste“**: Scannt die Rezepte des Zeitraums und übernimmt die Zutaten.
  - Vorschläge: „💡 Lange nicht gekocht“ mit 1-Klick-Übernahme.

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
