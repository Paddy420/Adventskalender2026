# Audio-Dateien für die 24 Türchen

Lege deine 24 TTS-Audiodateien einfach hier in `content/audio/` ab:

- `01.mp3` bis `24.mp3` (alternativ auch `1.mp3`, `day-01.mp3` oder `.m4a`, `.ogg`, `.wav`)

Wichtig:
- Dieser Ordner wird **nicht** öffentlich ausgeliefert.
- Der Server prüft vor jedem Streaming-Abruf über `/api/audio/:day` sowohl den Zugangscode als auch das aktuelle Datum in `Europe/Berlin`.
- Nach dem Hinzufügen oder Aktualisieren von Dateien einfach committen & auf `main` pushen – Dokploy deployt automatisch.
