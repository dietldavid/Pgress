# Pgress

Persönlicher Krafttraining-Tracker als Web-App (PWA) fürs iPhone. Oberfläche und Übungsnamen sind auf Englisch (Übungsnamen wie in Hevy). Läuft offline vom Home-Bildschirm, alle Daten bleiben auf dem Gerät (IndexedDB). Kein Build-Schritt, keine Abhängigkeiten.

## Funktionen

- ~190 Übungen (Langhantel, Kurzhantel, Kabel, Maschinen, Körpergewicht, Cardio) plus eigene Übungen
- Workout-Logging wie in Hevy: Spalte „Vorher“, Platzhalter aus der letzten Session, Aufwärm-/Drop-/Versagenssätze
- Unilateral-Schalter pro Übung; in den Einstellungen wählbar: **Left/right separately** oder **Own variant**
- PR-Hinweis (1RM, Gewicht, Satzvolumen bzw. Wiederholungen/Dauer/Distanz) und Hinweis „Mehr als letztes Mal“
- Notizen: pro Satz („Set note“ unter dem zuletzt abgehakten Satz oder Satznummer antippen), pro Session (Feld direkt an der Übung) und ein angehefteter Notizblock pro Übung. Die Notizen vom letzten Training stehen beim nächsten Training direkt an der Übung bzw. am passenden Satz.
- Verlauf des geschätzten 1RM (Epley oder Brzycki) und weiterer Kennzahlen pro Übung, Bestwerte je Wiederholungszahl
- Tab „Body“: Körpergewicht aus Apple Health und Kraft übereinander (synchronisierte Graphen), Wochenvergleich, Auswertung des Zusammenhangs
- Pausentimer mit Signalton (Einstellungen: mehrere Klänge zur Auswahl, auch im Lautlos-Modus)
- Fortschritt schon im laufenden Workout: Jeder abgehakte Satz fließt sofort in den Übungsgraphen ein, dazu Vergleich mit dem letzten Mal direkt an der Übung
- Übungen per Ziehen umsortieren (Griff neben dem Übungsnamen), im Workout und in Routinen
- Routinen, Workouts nachtragen und bearbeiten
- Import des Hevy-CSV-Exports, Backup als JSON

## Aufs iPhone bringen (GitHub Pages)

Eine PWA braucht HTTPS. Am einfachsten über GitHub Pages (kostenlos, Repository öffentlich; dort liegt nur der Code, deine Trainingsdaten bleiben auf dem iPhone).

```bash
cd ~/Projekte/kraftlog
git remote set-url origin git@github.com:dietldavid/Pgress.git
git push -u origin main
```

Dann auf GitHub: **Settings → Pages → Source: GitHub Actions**. Ab dann veröffentlicht `.github/workflows/pages.yml` jeden Push auf `main` (von Hand: Actions → Deploy to GitHub Pages → Run workflow). Nach ca. 1 Minute ist die App unter `https://dietldavid.github.io/Pgress/` erreichbar.

Auf dem iPhone: die Adresse in **Safari** öffnen → Teilen → **Zum Home-Bildschirm**. Ab dann immer über das Icon starten (nicht über Safari, sonst ist es ein getrennter Speicher).

## Updates ausrollen

1. In `sw.js` die Konstante `VERSION` hochzählen (z. B. `pgress-v4`).
2. Committen und pushen.
3. In der App: Settings → „Check for updates“ (oder App neu öffnen) → Hinweis antippen → neu geladen.

## Gewicht aus Apple Health

Web-Apps dürfen Apple Health nicht direkt lesen. Ein Kurzbefehl kopiert die Gewichtsdaten in die Zwischenablage, Pgress liest sie ein (Body → Health import). Die Schritt-für-Schritt-Anleitung steht in der App im Tab „Body“ (englische Namen der Kurzbefehl-Aktionen; auf einem deutschen iPhone heißen sie z. B. „Health-Samples suchen“, „Wiederholen mit jedem“, „Text kombinieren“, „In Zwischenablage kopieren“). Erwartetes Format: eine Zeile pro Messung mit Datum und Gewicht, z. B. `2026-12-14T07:30:00+01:00;80.4` (Komma geht auch).

## Hevy-Verlauf übernehmen

In Hevy: Profil → Einstellungen → Export & Import Data → Export Workouts, die CSV in „Dateien“ sichern. In Pgress: Settings → „Import from Hevy“. Unbekannte Übungsnamen werden als eigene Übungen angelegt und lassen sich später mit einer Standardübung zusammenführen (Übung öffnen → ⋯).

## Lokal testen

```bash
cd ~/Projekte/kraftlog
python3 -m http.server 8000
```

Dann `http://localhost:8000` im Browser öffnen (Entwicklertools → Gerätemodus iPhone).

## Grenzen des Prototyps

- Der Pausentimer kann bei gesperrtem Bildschirm nicht klingeln (iOS pausiert Web-Apps). Beim Zurückkehren stimmt die Zeit wieder; „Bildschirm anlassen“ hilft.
- Daten liegen nur auf dem Gerät. Regelmäßig ein Backup exportieren (Settings → Export backup).

## Aufbau

| Datei | Inhalt |
|---|---|
| `js/exercises.js` | Übungsbibliothek, Namensabgleich für den Hevy-Import |
| `js/stats.js` | 1RM, PRs, Vergleich mit letzter Session, Kraftindex |
| `js/importers.js` | Hevy-CSV, Health-Text, Backup |
| `js/store.js` | IndexedDB-Speicher |
| `js/reorder.js` | Sortierliste zum Ziehen |
| `js/sounds.js` | Klänge für das Pausenende |
| `js/chart.js` | SVG-Liniendiagramm mit Touch-Tooltip |
| `js/views/*.js` | Bildschirme (Workout, Verlauf, Übungen, Körper, Einstellungen) |
| `sw.js` | Offline-Cache |
