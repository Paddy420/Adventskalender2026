# Weihnachtlicher Audio-Adventskalender

Ein gemütlich-märchenhafter Webapp-Adventskalender für 24 Audio-Kapitel mit striktem Server-Gatekeeping (`Europe/Berlin`), 3D-Tür-Animation, Schneefall, Lichterkette und mobilem Audio-Player (PWA-fähig).

## 1. Audiodateien hinzufügen

Lege deine 24 TTS-Audiodateien in `content/audio/` ab:

- `01.mp3` bis `24.mp3` (unterstützt automatisch `.mp3`, `.m4a`, `.ogg`, `.wav`; auch `1.mp3` oder `day-01.mp3`)
- Die Dateien werden **nicht** statisch ausgeliefert, sondern ausschließlich über `/api/audio/:day` nach Server-Prüfung (Auth + Datum) mit HTTP-Range-Support gestreamt.

## 2. Personalisierung (`content/calendar.config.json`)

In `content/calendar.config.json` kannst du Titel, Untertitel/Begrüßung, Jahr, Zeitzone und optionale Kapiteltitel + Widmungen (`note`) pro Türchen anpassen.

## 3. Umgebungsvariablen in Dokploy

| Variable | Beschreibung |
| --- | --- |
| `ACCESS_CODE` | Persönlicher Zugangscode für deine Frau (wird nach einmaliger Eingabe für 60 Tage im Browser-Cookie gemerkt). Wenn leer, ist die App ohne Code erreichbar. |
| `PREVIEW_SECRET` | Geheimer Token für deinen Vorschau-Modus, um vor dem 1. Dezember jedes Datum & alle Türchen zu testen. |
| `COOKIE_SECRET` | Optionales Secret zum Signieren der Session-Cookies (Fallback: `ACCESS_CODE`). |

## 4. Vorschau-Modus zum Testen

Rufe die App mit deinem `PREVIEW_SECRET` auf:

```text
https://mvp1.noll-patrick.de/?preview=DEIN_PREVIEW_SECRET&date=2026-12-12
```

Im Vorschau-Modus erscheint oben eine dezente Leiste, mit der du per Klick zwischen verschiedenen Testdaten (z. B. `28.11.`, `01.12.`, `12.12.`, `24.12.`) wechseln kannst.
