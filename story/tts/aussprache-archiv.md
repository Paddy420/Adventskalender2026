# TTS-Aussprache-Archiv (`Charon` / `gemini-3.8-flash-tts`)

Zentrales Nachschlagewerk für alle potenziellen TTS-Stolperfallen über alle 24 Türchen hinweg.
**Grundregel:** Jede neue Stolperfalle wird **einmalig** im Stresstest (`story/tts/00-stresstest.json`) geprüft und hier dauerhaft dokumentiert – damit einmal gefundene phonetische Alternativen in allen weiteren Kapiteln direkt wiederverwendet werden und bekannte Wörter nicht doppelt getestet werden müssen. **Wichtig:** Wörter/Namen mit identischer Schreibweise im Deutschen und Englischen (z. B. `Patrick`) nicht nur auf die Whitelist setzen, sondern immer über `pronunciations` absichern, da sonst einzelne Takes ins Englische kippen können.

---

## 1. Wörter mit phonetischer Ersetzung (`pronunciations`)

Begriffe, die im Original-Manuskript (`story/kapitel/XX-*.md`) unverändert bleiben, aber im Manifest (`story/tts/XX-*.json`) über `pronunciations` ersetzt werden müssen.

| Wort im Manuskript | Gewünschte Aussprache | Phonetische Alternative (`pronunciations`) | Status | Notiz |
| --- | --- | --- | --- | --- |
| `Lambsheim` / `Lambsheimer` | Deutsches kurzes „a“ (*Lamms-heim*, nicht engl. *Lamb*) | `"Lammsheim"` / `"Lammsheimer"` | `bestätigt` | Im 1. Stresstest englisch wie *Lamb*; mit `"Lammsheim"` sauber (`Lambsheimer` analog ab k14 ergänzt) |
| `Paddypups` | Deutsches „a“ (*Paddi*, nicht *Päddy*) + langes „u“ (*puhps*) | `"Paddipuhps"` | `bestätigt` | Im 1. Stresstest wie *Päddy* mit zu kurzem *u*; mit `"Paddipuhps"` sauber |
| `Paddy` | Deutsches kurzes „a“ (*Paddi*, nicht engl. *Päddy*) | `"Paddi"` | `neu (k15)` | Analog zu `Paddypups` (`"Paddipuhps"`); verhindert englisches *Päddy* |
| `Patrick` / `Patricks` | Deutsches kurzes „a“ (*Pa-trik*, nicht engl. *Pätrick*) | `"Patrik"` / `"Patriks"` | `neu (k02)` | In Kapitel 2 (`01b`) englisch als *Pätrick* gekippt; von Whitelist nach `pronunciations` verschoben |
| `Jan` / `Jans` | Deutsches kurzes „a“ (*Jann*, nicht langes *Jahn*) | `"Jann"` / `"Janns"` | `neu (k02)` | In Kapitel 2 teilweise mit langem „a“ (*Jahn*) gesprochen; Doppel-`n` erzwingt kurzes „a“ |

---

## 2. Prüfkandidaten (noch ungetestet im Stresstest)

- `Jan` (`"Jann"` / `"Janns"`): Im `k02`-Render eingesetzt; bei Bedarf im Stresstest (`00-stresstest.json`) noch gegenhören.

---

## 3. Getestete Wörter ohne Anpassungsbedarf (Whitelist)

Begriffe, die bereits mit `Charon` (`languageCode: "de-DE"`) probegehört wurden und ohne `pronunciations`-Eintrag sauber klingen:

| Wort im Manuskript | Getestet in | Notiz |
| --- | --- | --- |
| `Svenja Noll` | `00-stresstest` | Klingt sauber |
| `Nadja` | `00-stresstest` | Klingt sauber |
| `Doktor Arthur Brenner` | `00-stresstest` | Klingt sauber |
| `Frida Lindner` | `00-stresstest` | Klingt sauber |
| `Frankenthal` | `00-stresstest` | Klingt sauber |
| `Gender-Pay-Gap` | `00-stresstest` | Klingt sauber |
| `Google-Drive-Link` | `00-stresstest` | Klingt sauber |
| `French-Press-Kaffee` | `00-stresstest` | Klingt sauber |
| `Addo-Nationalpark` | `00-stresstest` | Klingt sauber |
| `Südafrika-Ordner` | `00-stresstest` | Klingt sauber |
| `May` / `Mays` | `00-stresstest` / `k02` | **Unverändert als `May` lassen** – deutsche Ersatzschreibweisen (`"Mäi"`, `"Mei"`) klingen in `de-DE` wie *„Mai“*; falls ein einzelner Take zu *„Mai“* kippt, gezielt per `--scene <id> --force` neu rendern |

---

## 4. Aktuelle `pronunciations`-Vorlage für Kapitel-Manifeste

Sobald Einträge in Abschnitt 1 bestätigt sind, hier als fertiger JSON-Block pflegen und bei Bedarf ins jeweilige `story/tts/XX-*.json` übernehmen:

```json
"pronunciations": {
  "Lambsheim": "Lammsheim",
  "Lambsheimer": "Lammsheimer",
  "Paddypups": "Paddipuhps",
  "Paddy": "Paddi",
  "Patrick": "Patrik",
  "Patricks": "Patriks",
  "Jan": "Jann",
  "Jans": "Janns"
}
```
