# ChronicleDesk

## Web build

For GitHub Pages, choose **Settings > Pages > Deploy from a branch > main > / (root)**. The root index.html loads the stylesheet and scripts from src/ directly. No build step is required.

Run node --test *.test.cjs before releasing. If you want one self-contained file to open locally, run node build.mjs to generate ChronicleDesk-Standalone.html. That file is not needed for GitHub Pages.

At a V20 table, open Roll dice > New sheet. Save explicit ratings and select the sheet in the Character picker. A blank is unknown; zero is a known value. Manual pools remain available for Storyteller rulings and specialties. Character sheets are stored in the host browser; only the roll receipt goes to its chosen audience.

## Local play

Choose **New chronicle > Create & play locally** or **Quick V20 playtest** to try a separate sample chronicle with a ready-made character. The Characters panel has New sheet, Edit sheet, and Roll. In local play, Act records player actions and the narration tools record the Storyteller side manually. The browser does not open a network session until you choose co-op and create an invite. Local V20 actions start a durable turn. Roll for action, resolve with a manual consequence and optional explicit blood or Willpower spend, abort, or undo. Undo archives the entries and restores the current resource balance.

## AI and chronicle backups

AI settings supports downloaded local Lemonade chat models. Load models and choose one. By default, the Storyteller responds to each new action and decides whether a check is warranted. Valid ordinary checks roll through the same engine as manual play, followed by a consequence draft. Select Ask before rolling or turn off automatic replies in AI settings if preferred. Review all prose before saving. No AI reply can alter resources. Stop AI cancels the request without altering the current turn.

Export chronicle writes a versioned JSON backup of the journal, sheets, and turn history, including archived turns and private journal entries. Keep it private. Import chronicle restores a separate local copy; it does not overwrite your saves. Provider settings and invitation credentials are excluded. Co-op seats must be invited again.

### Local model setup

Start Lemonade, then run node local.mjs in this repository and open http://127.0.0.1:4173/. This serves only the app assets on loopback; the browser talks directly to Lemonade. The local site and the GitHub Pages site use separate browser saves, so export and import if needed.

To use AI from GitHub Pages, add the exact site origin (https://mahakusaladhamma.github.io, without a path) to Lemonade allowed_origins, preserving existing entries, and grant the browser local-network access if asked. Do not bind Lemonade publicly. See https://github.com/lemonade-sdk/lemonade/blob/main/docs/guide/configuration/README.md#allowed-origins.

AI settings also includes a chronicle-specific system prompt plus endpoint/model-specific sampling overrides. The Server defaults, Balanced, Precise and Creative presets mirror the Godot model profiles for the settings supported here. The app always enforces the V20 turn and receipt contract.

## Windows tray app

Download the portable Windows x64 executable from [GitHub Releases](https://github.com/mahakusaladhamma/chroncile/releases/latest). Double-click it to open ChronicleDesk in your default browser. Use the tray icon to reopen it, see local Lemonade status, or quit. Node, .NET setup, administrator rights and an installer are not required. Lemonade remains a separate optional app for AI.

The app uses http://127.0.0.1:4173/ so saves made at that address in the same browser profile are preserved. Export from the web edition and import locally to move a GitHub Pages save. The tray app does not open your browser saves directly or stop Lemonade.

Build on Windows with .NET 10: dotnet publish desktop/ChronicleDesk.csproj -c Release -o artifacts/desktop. Test the result with desktop/Smoke-Test.ps1 -Executable artifacts/desktop/ChronicleDesk.exe. Tags matching desktop-v* run the Windows release workflow. The first release is portable and unsigned.
