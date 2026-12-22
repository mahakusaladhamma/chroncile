# AGENTS.md – Wegweiser für KI-Coding-Agenten (opencode u. a.)

ChronicleDesk ist ein Spieltisch für **Vampire: The Masquerade V20** (plus Freeform und Fantasy 5e aus dem SRD):
Journal, Charakterbögen, Würfel, Stadtkarte, NSCs, Musik, Koop über WebRTC und ein KI-Storyteller
(lokal über Lemonade/llama.cpp, optional OpenAI/Claude). Läuft im Browser (GitHub Pages), als installierbare
PWA und als Desktop-App (Windows-Tray, macOS/Linux-Launcher in .NET). Kein Server, kein Konto, Daten bleiben
im Browser (IndexedDB).

Nutzerdoku: `README.md` (Überblick), `docs/GUIDE.md` (jede Funktion), `docs/SYSTEMS.md` (Spielsysteme),
`BACKLOG.md` (erledigt / geplant).

## Schnellstart

```sh
node --test test/*.test.cjs           # gesamte Testsuite (Node, kein npm install nötig)
node --test test/npcs.test.cjs         # einzelne Datei
node local.mjs --port 4175 --live      # App lokal mit Live-Reload, http://127.0.0.1:4175/
node build.mjs                         # ChronicleDesk-Standalone.html (eine Datei); --check prüft nur
```

Es gibt **kein package.json, keinen Bundler, keine Abhängigkeiten**. Alles ist plain JavaScript und CSS.

## Verzeichnisse

```text
index.html            App-Shell: ganzes Markup, lädt src/*.js per <script defer> in fester Reihenfolge
src/                  gesamter App-Code (flach, keine Unterordner!)
test/                 node:test-Suite (*.test.cjs), lädt Module per require('../src/...')
scenarios/            Oneshots: oneshots.json (Katalog) und Quelltexte in de/ und en/
benchmark/            Modell-Playtests (run.mjs, chronicles/, oneshots/), eigene README
desktop/              .NET-Desktop-App; desktop/unix/ = macOS/Linux; Version in Directory.Build.props
research/             optionale lokale Regel-Recherche (SearXNG, MCP-Server mcp.mjs, V20-Korpus)
music/                BeepBox-Presets und Komponist-Skript compose.mjs
site/                 CSS/JS der Website-Seiten (downloads.html, features.html, faq.html im Root)
icons/, manifest.webmanifest, sw.js   PWA (Service Worker cacht nur die Shell „/“)
.github/workflows/desktop-release.yml Desktop-Builds; Tags desktop-v* erzeugen ein Release
```

## Wo finde ich was?

| Thema | Dateien |
| --- | --- |
| Haupt-UI, Verdrahtung aller Dialoge (≈9000 Zeilen) | `src/desk.js`, `src/desk.css` |
| Spielsystem-Registry, Features, Add-ons | `src/systems.js`, Doku `docs/SYSTEMS.md` |
| V20-Regeln | `src/v20-system.js`, `v20-dice.js`, `v20-sheets.js`, `v20-mechanics.js`, `v20-reference.js` |
| V20-Charaktererstellung, Freebies, **Erfahrung/XP** | `src/v20-creation.js` (Kosten in `v20-sheets.js`) |
| Freeform / Fantasy 5e | `src/freeform-system.js`; `src/dnd5e-rules.js`, `dnd5e-system.js`, `dnd5e-ui.js` |
| Telefon (Kontakte, SMS, Anrufe, Gruppenchats) | `src/addon-phone.js` |
| **Stadtkarte** (Orte, Routen, Reisezeit) | `src/chronicle-map.js`, `src/chronicle-world.js` |
| **NSC-Verzeichnis**, Bühne/Fokus | `src/chronicle-npcs.js`, `src/chronicle-portraits.js` |
| **NSC-Schnellwürfe** (Angriff, Schaden, Ausweichen, Soak, Initiative, Rettungswürfe) | `src/chronicle-combat.js` (rein: Statblock `npc.combat.v20`/`.dnd5e`, Pools aus V20-Bogen, plan/roll/format), UI in `desk.js` (`openQuickRolls`, `quickRoll`, Dialog `#qr-dialog`; nicht verwechseln mit dem Initiative-Tracker `openCombat`/`#combat-dialog` in `chronicle-tools.js`, der pro NSC-Zeile einen Rolls-Knopf hat); Beleg `npc-roll@1`; versteckte Würfe per `entry.storytellerOnly` |
| **Vault** (Charaktere/NSCs über Chroniken hinweg, Live-Link) | `src/chronicle-vault.js` (rein: capture/pull/push; zeitabhängiger Zustand pro Chronik in `states` mit Zeitstempel), Store und UI in `desk.js` (`syncVault` in `setHost`, `pullVault` in `openHost`, `openVault`); eigene IndexedDB `chronicledesk-vault` |
| **Musik** und Soundeffekte | `src/chronicle-audio.js`, `chronicle-songs.js`, `beepbox-synth.js`, `music/compose.mjs` |
| JSON-Import (Orte, Szenen, Kontakte, NSCs …) | `src/chronicle-import.js` |
| Spielzüge, Ressourcenbuchung, Undo | `src/chronicle-turns.js`, `src/chronicle-changes.js` |
| Speicher, Backup/Export | `src/chronicle-storage.js`, `src/chronicle-backup.js` |
| Schnellrad (mittlere Maustaste / Q) | `src/chronicle-wheel.js` |
| Kanon, Lorebook | `src/chronicle-canon.js`, `src/chronicle-lore.js` |
| **KI-Storyteller-Harness** | `src/storyteller-provider.js` (Provider, Kontext, Prompt), `src/storyteller-agent.js` (Agenten-Modus mit Tool-Calls), `narration-audit.js`, `scene-log.js`, `archive-scene.js` |
| LLM-Testlabor | `src/llm-lab.js` |
| Koop/Pairing (WebRTC) | in `src/desk.js`; Tests `test/pairing.test.cjs` |
| **Verbindungs-Log**, Verbindungs-/Bann-Verwaltung | `src/chronicle-netlog.js` (rein), UI und Hooks in `desk.js` (`netEvent`, `renderConnectionsDialog`); Paket `netlog-request`/`netlog` nur bei `join.netlog` |
| Desktop-Server, Storyteller-Bridge, Regelkorpus | `desktop/ChronicleServer.cs`, `StorytellerBridge.cs`, `RuleCorpus.cs`, `ResearchBridge.cs` |
| **Website** | `downloads.html`, `features.html`, `faq.html`, `site/site.js` (Release-Download-Logik), `site/theme.js` |

## Modulmuster

Jede Datei in `src/` ist ein klassisches Script, kein ES-Modul:

```js
const ChronicleNpcs = (() => { /* reine Funktionen */ return Object.freeze({ ... }); })();
if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleNpcs;
```

Die globalen Namen werden im Browser über die Script-Reihenfolge in `index.html` geteilt, in Tests über `require`.
Logik-Module sind möglichst rein (Tabelle rein, neue Tabelle raus); `desk.js` speichert und rendert.

## Konventionen und Fallen

- **Neue Datei in `src/`** braucht: Script-Tag in `index.html` (vor `desk.js`, mit `?v=`), Eintrag in der
  Asset-Liste von `test/pairing.test.cjs`, ggf. `desktop/Smoke-Test.ps1` und `docs/SYSTEMS.md`.
  `build.mjs`, die Desktop-csproj (`src/*.js`) und Tests kennen **keine Unterordner** in `src/`.
- **Cache-Busting:** Wer eine Datei in `src/` ändert, erhöht ihr `?v=` in `index.html`.
- Manche Tests lesen Quelltext per Regex (z. B. `index.html`, `desk.js`). Bei Umbauten Tests mitlesen.
- In der Kernlogik `supports(host, 'health')` und `hasAddon(host, 'phone')` statt `rules === 'v20@1'`.
  `isV20()` nur für V20-Würfelbelege.
- **Nie ändern:** IDs in `table.rules` (`v20@1`, `freeform@1`, …), Belegtypen (`sheet-v20@1`, `roll-dnd5e@1` …),
  das Label „Vampire V20“ (Koop-Welcome) – gespeicherte Chroniken und Backups hängen daran.
- App-Texte, Doku und Commit-Messages auf **Englisch**; Gespräch mit dem Nutzer auf Deutsch.
- Fantasy 5e heißt „Fantasy 5e (SRD)“, Markenname bewusst vermieden; CC-BY-Hinweis beibehalten.
  Keine urheberrechtlich geschützten V20-Buchtexte ins Repo (Regelkorpus bleibt lokal).
- Website-Farbpaletten in `site/site.css` spiegeln `src/desk.css`; ändert sich eine, die andere mitziehen.
- Vor jedem Commit `node --test test/*.test.cjs` laufen lassen (392 Tests, alle grün).

## Desktop und Release

```sh
dotnet publish desktop/ChronicleDesk.csproj -c Release -o artifacts/desktop          # Windows
dotnet publish desktop/unix/ChronicleDesk.Unix.csproj -c Release -r linux-x64 -o artifacts/linux
desktop/unix/smoke-test.sh artifacts/linux/ChronicleDesk
```

Unter Linux kompiliert das Windows-Projekt mit `-p:EnableWindowsTargeting=true`. Version steht in
`desktop/Directory.Build.props`. Ein Tag `desktop-v*` baut Windows, macOS und Linux in CI und hängt alles an ein
GitHub-Release; Tags setzt der Nutzer selbst.

## Hinweis zu opencode

`research/opencode.json` ist eine Beispielkonfiguration für den lokalen Regel-Recherche-MCP
(`node research/mcp.mjs`), keine Projektkonfiguration. Wer ihn nutzen will, kopiert den `mcp`-Block in die eigene
`opencode.json` und nimmt ein lokales Modell, damit Regelauszüge den Rechner nicht verlassen.
