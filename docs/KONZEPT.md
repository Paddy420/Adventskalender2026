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

### v3: Aufgaben
- Einmalig, gleitend wiederkehrend („alle 2 Wochen ab Erledigung“), fest („jeden 1.“), saisonal („jedes Jahr im Oktober“)
- Optional einer Person zugewiesen oder „egal wer“, keine Statistik
- Gruppierung nach Bereichen (Haus, Garten, Auto, Papierkram …)
- Anlegen per Sprache, die KI erkennt Fälligkeit und Wiederholung
- Startseite „Heute / diese Woche / überfällig“, Push-Benachrichtigungen (iOS: nur als installierte PWA, ab iOS 16.4)

### v4+: KI-Assistent & Kalender
- Assistent über alle Daten („Was steht diese Woche an?“, „Plane 3 Abendessen“)
- Kalenderthema neu bewerten

## Offene Punkte / benötigt von dir
> [!IMPORTANT]
> - **Gemini API-Key** muss als Umgebungsvariable in Dokploy (mvp1) hinterlegt werden.
> - Bestätigen, dass `Paddy420/mvp1` überschrieben werden darf.
> - Backup-Strategie für die SQLite-Datei (Vorschlag: tägliche Kopie im Volume oder Dokploy-Volume-Backup).
