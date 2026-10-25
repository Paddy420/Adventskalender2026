# Haushaltsplaner: Konzept & Entscheidungen

Ergebnis der Interview-Session vom 24.10.2026.

## Leitidee
Eine App für zwei Personen (iPhone und Android) mit **gemeinsamer Datenbasis**. Sie wird eine PWA mit klar getrennten Bereichen, und KI ist dort eingebaut, wo sie Reibung beim Erfassen spart. Fertige Lösungen werden integriert statt nachgebaut, wenn sie klar besser sind.

```mermaid
flowchart LR
    Sprache["Sprache / Text"] --> KI["Gemini: Parsing & Zuordnung"]
    KI --> Einkauf["Einkaufsliste"]
    KI --> Aufgaben["Aufgaben"]
    KI --> Rezepte["Rezepte"]
    Rezepte --> Plan["Essensplan (dynamisch)"]
    Plan -->|"Zutaten schieben"| Einkauf
    Plan -->|"zuletzt gekocht + Notizen"| Rezepte
    Assistent["KI-Assistent (später)"] -.-> Einkauf & Aufgaben & Rezepte & Plan
```

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Architektur | Eine App, eine DB, ein Login, getrennte Bereiche (Tabs) |
| Plattform | PWA (installierbar auf iOS und Android) |
| Stack | SvelteKit + TypeScript, SQLite-Datei im Volume, Echtzeit über SSE, Offline-Warteschlange in IndexedDB |
| KI | Google Gemini (Audio direkt + Text), Anbieter hinter einer Abstraktion |
| Nutzer | Nur ihr zwei, ein Haushalt; das Datenmodell enthält trotzdem ein `household`-Konzept; Login dauerhaft bzw. per Passkey |
| Deployment | MVP auf `Paddy420/mvp1` → https://mvp1.noll-patrick.de (`build: .`, Service `web` auf 3000, `expose`, keine `ports`); später eigenes Repo mit GH-Actions-Image |
| Kalender | **Vertagt.** Outlook (Patrick) darf nicht synchronisiert werden, TimeTree (Frau) ist problematisch → später separat bewerten |

## Roadmap

### v1: Einkaufsliste (MVP) — ERLEDIGT
- Login für 2 Personen, dauerhaft eingeloggt
- Schnelleingabe mit Autovervollständigung aus der Historie
- **Spracheingabe in der App** → Gemini extrahiert Artikel („letzte Packung Nudeln angebrochen, Gouda alle“ → Nudeln, Goudakäse)
- Eine gemeinsame Liste, automatisch nach Warengruppen sortiert (Zuordnung durch die KI, wird pro Artikel gemerkt)
- Abhaken, Echtzeit-Sync zwischen beiden Handys, offline nutzbar im Laden
- Als PWA installierbar

### v1.1: Regelmäßige Artikel & Grundvorrat — ERLEDIGT
- Eigener Reiter **„🔄 Regelmäßig“** mit Übersicht über automatisch aufgenommene Artikel (Kaufhäufigkeit & „zuletzt gekauft vor X Tagen“)
- Feste **Stammartikel** markieren (Stern ★) oder neue Artikel manuell anlegen (`+ Neuer Stammartikel`) mit Standard-Menge und Rhythmus (z. B. alle 7 Tage)
- **Smarte Vorschläge**: Auf der Einkaufsliste erscheint oben dezent ein Banner *„💡 Fehlt etwas? X fällig“*, aus dem Artikel mit 1 Klick auf die Liste gesetzt werden können
- Schnelles Wieder-auf-die-Liste-Setzen direkt aus der Verlaufs-Übersicht

### v2: Rezepte & Essensplan — ERLEDIGT
- **Rezepte-Sammlung (`/rezepte`)**:
  - Rezepte erfassen, bearbeiten, Zutatenliste und nummerierte Schritte
  - Import per **Link** (Chefkoch, Blogs etc. via Schema.org & Gemini)
  - Eigene Gerichte per Text oder **kontinuierlicher Diktierfunktion (🎤)** frei beschreiben → KI strukturiert Zutaten & Zubereitung
  - Hinweise & Notizen für das nächste Mal speichern („Ofen nur 180°C, weniger Salz“)
  - Zutaten mit 1 Tippen auf die Einkaufsliste übernehmen
  - Zuletzt-gekocht-Tracking
- **Dynamischer Essensplan (`/essensplan`)**:
  - Rollierende Tage-Ansicht (flexibel ab heute, morgen oder übermorgen; 3, 5, 7 oder 10 Tage)
  - **Volle Flexibilität bei Planänderungen**:
    - **🍲 Reste einschieben (`+1 Tag`)**: Erkennt das Gericht des Vortags und verschiebt alle nachfolgenden Tage automatisch um 1 Tag nach hinten
    - **🚶 Pause einschieben (`+1 Tag`)**: Spontanes Auswärtsessen / Einladung mit 1 Klick einschieben und alle Folgetage nach hinten verschieben
    - **⏩ Alles ab hier +1 / ⏪ -1 Tag**: Ganze Blöcke nach hinten schieben oder vorholen
    - **Einzelnes Gericht verschieben (`→`)**: Mit 1 Klick auf den nächsten Tag legen
    - **Drag & Drop (`⠿`)**: Gerichte intuitiv zwischen verschiedenen Tagen per Ziehen und Ablegen verschieben
  - Mahlzeiten aus Rezepten oder freie Einträge ohne Rezept („Döner holen“)
  - Synergie: **„🛒 Zutaten aller geplanten Tage auf die Einkaufsliste“** mit Mengen- und Zutaten-Checkliste
  - Gerichte-Gedächtnis: Automatische Erkennung vergangener Tage als gekocht + Folgetag-Notizfunktion
  - Vorschläge: **„💡 Lange nicht gekocht“** mit 1-Klick-Übernahme in den Essensplan

### v3: Aufgaben — ERLEDIGT
- **Aufgaben-Verwaltung (`/aufgaben`)**:
  - Dritter Haupt-Tab in der Navigationsleiste mit Fälligkeits-Badge (Überfällig & Heute)
  - Gruppierung nach Bereichen (Standard: *Haus & Haushalt, Garten, Auto, Finanzen & Papierkram, Allgemein* mit schlichten Linien-Icons)
  - Neue Bereiche anlegen, Icons frei wählen, Bereiche bearbeiten oder mit Aufgaben-Umzug sicher löschen
  - Filter nach Dringlichkeit (*Alle, Nur Fällige/Überfällige, Diese Woche*) und nach Personen (*Alle, Meine Aufgaben, Nicht zugewiesen* + dynamische Chips für Haushaltsmitglieder)
  - Schnelleingabe per Text & Diktat (🎤) mit Gemini-Strukturierung (Titel, Bereich, Fälligkeit, Zuweisung, Wiederholung)
  - Detailliertes Bottom-Sheet Modal zum Bearbeiten und Erstellen
  - Wiederholungs-Engine:
    - **Einmalig**: Einfaches Fälligkeitsdatum
    - **Gleitend**: Alle $X$ Tage/Wochen ab tatsächlicher Erledigung
    - **Fest**: Fester Turnus (z. B. jeden Monat am 1.)
    - **Saisonal**: Zielmonat mit Stichtag, jährliche Wiederholung
  - Abhaken mit Erledigungs-Historie (wer und wann) + automatisches Vorrücken wiederkehrender Termine
  - Sofortiges Rückgängig-Toast (Undo) und aufklappbare Historie erledigter Aufgaben
  - Universeller KI-Assistent (`create_task`, `list_tasks`, `complete_task`, `delete_task` mit Undo)
  - Multi-Client Echtzeit-Sync via SSE (`tasks:updated`)

### v3.1: Push-Benachrichtigungen (folgt)
- Web-Push Benachrichtigungen für fällige und überfällige Aufgaben (iOS ab 16.4 PWA / Android)

### v4+: KI-Assistent & Kalender
- Assistent über alle Daten („Was steht diese Woche an?“, „Plane 3 Abendessen“)
- Kalenderthema neu bewerten

## Offene Punkte / benötigt von dir
> [!IMPORTANT]
> - **Gemini API-Key** muss als Umgebungsvariable in Dokploy (mvp1) hinterlegt werden.
> - Bestätigen, dass `Paddy420/mvp1` überschrieben werden darf.
> - Backup-Strategie für die SQLite-Datei (Vorschlag: tägliche Kopie im Volume oder Dokploy-Volume-Backup).
