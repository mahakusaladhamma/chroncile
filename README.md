# ChronicleDesk

## Web build

For GitHub Pages, choose **Settings > Pages > Deploy from a branch > main > / (root)**. The root index.html loads the stylesheet and scripts from src/ directly. No build step is required.

Run node --test dice.test.cjs pairing.test.cjs before releasing. If you want one self-contained file to open locally, run node build.mjs to generate ChronicleDesk-Standalone.html. That file is not needed for GitHub Pages.

At a V20 table, open Roll dice > New sheet. Save explicit ratings and select the sheet in the Character picker. A blank is unknown; zero is a known value. Manual pools remain available for Storyteller rulings and specialties. Character sheets are stored in the host browser; only the roll receipt goes to its chosen audience.

## Local play

Choose **New chronicle > Create & play locally** or **Quick V20 playtest** to try a separate sample chronicle with a ready-made character. The Characters panel has New sheet, Edit sheet, and Roll. In local play, Act records player actions and the narration tools record the Storyteller side manually. The browser does not open a network session until you choose co-op and create an invite. No AI Storyteller is included in this mode yet.
