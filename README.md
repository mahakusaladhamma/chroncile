# ChronicleDesk

**A table for Vampire: The Masquerade V20, solo with a local AI Storyteller or together with friends.**

ChronicleDesk keeps the journal, the character sheets, the dice and the city around your character in one place. Play alone with an AI Storyteller that runs on your own computer, run a game for friends over the internet, or just use it as a dice roller and sheet keeper at a real table. It runs in the browser, needs no account, and your chronicles stay on your device.

[Play in the browser](https://mahakusaladhamma.github.io/chroncile/) · [Download for Windows, macOS, Linux](https://mahakusaladhamma.github.io/chroncile/downloads.html) · [Features](https://mahakusaladhamma.github.io/chroncile/features.html) · [FAQ](https://mahakusaladhamma.github.io/chroncile/faq.html) · [Full guide](docs/GUIDE.md)

---

## What you can do

**Play solo with an AI Storyteller**
- The Storyteller answers questions before you act, asks for rolls only when an action calls for one, and narrates what the dice decided.
- It runs on a local model (Lemonade, llama.cpp or Strata), so nothing leaves your PC. OpenAI and Claude are optional and need your own key.
- Two ready-made oneshots, *Before the Shift Changes* and *The Last Carbon Copy*, start you with a character and an opening scene. Each takes 3 to 4 hours.

**Make a character**
- A step-by-step V20 creator for vampires (clan, Disciplines, generation, blood pool) and mortals.
- It has freebie points, merits and flaws. Points you don't spend stay on the sheet for later.

**Run the table**
- Dice that follow V20: difficulty, specialties, Willpower, botches. Every roll keeps a receipt.
- Health and damage, blood and Willpower, with a booking you can undo.
- Group checks, a combat tracker, ambient music and sound effects.
- In-game time and calendar, money, and private Storyteller notes.
- A phone with contacts, text messages and calls that ring.
- An offline V20 rules reference with page numbers.

**Play together**
- Share one eight-character table code with your group or send individual links. Each player gets their own seat, sheet and private messages, and the Storyteller can ask a single player for a roll.
- Players can roll on their own, text and call your NPCs, and decline a requested roll.
- The connection is direct between browsers, and a short drop reconnects on its own.

**Keep your chronicle**
- Everything is saved in your browser. Export a full backup, or a plain-text transcript to share.
- Optional: pin a campaign's notes from a Git repository so the Storyteller remembers what happened.

## Get started

| How | What you need |
|---|---|
| **In the browser** | Open the [web version](https://mahakusaladhamma.github.io/chroncile/). For AI, also run a local model server (see below). |
| **Windows app** | Download the portable `.exe` from [Releases](https://github.com/mahakusaladhamma/chroncile/releases/latest) and double-click it. You don't need an installer or admin rights. |
| **macOS app** | Download the `.zip` for Apple Silicon or Intel from [Releases](https://github.com/mahakusaladhamma/chroncile/releases/latest), unzip it and double-click **Start ChronicleDesk.command**. It is not signed by Apple: the first time, allow it under **System Settings → Privacy & Security → Open Anyway** (details in the included README). |
| **Linux app** | Download the `.tar.gz` (x64 or arm64) from [Releases](https://github.com/mahakusaladhamma/chroncile/releases/latest), extract it and run `./ChronicleDesk`. `./install-desktop-entry.sh` adds it to your app menu. |
| **From source** | Node.js, then run `node local.mjs` and open http://127.0.0.1:4173/ |

Then choose **New chronicle**, or start one of the **V20 Oneshots** from the library.

### Setting up the AI Storyteller

1. Install [Lemonade](https://github.com/lemonade-sdk/lemonade) or the [llama.cpp server](https://github.com/ggml-org/llama.cpp/tree/master/tools/server) and load an instruct model.
2. In a game, open **More → AI settings**, pick the provider, load the models and choose one.
3. Send your first action. You don't need to paste any prompt.

The [guide](docs/GUIDE.md#local-model-setup) covers context size, the llama.cpp command line, cloud models and using the AI from a phone on your Wi-Fi.

## Your data

- Chronicles, sheets and notes live in your browser on your device. The app has no server, no account and no tracking.
- Co-op connects browsers directly. Only what the table shares is sent to players.
- A cloud model only sees what you send it, after you confirm a warning. API keys stay in Windows Credential Manager (on macOS and Linux in a file in your user folder that only you can read).

## For developers

```text
index.html          the app shell
downloads.html      website pages, with features.html and faq.html (styles and script in site/)
src/                plain JavaScript and CSS, no build step
scenarios/          oneshot catalog (oneshots.json) and source modules in de/ and en/
test/               Node test suite
benchmark/          model playtests and comparisons
desktop/            Windows tray app (.NET); desktop/unix/ is the macOS and Linux launcher
research/           optional local rules-research tools
docs/GUIDE.md       full feature guide
```

- Run the tests with `node --test test/`.
- For co-op debugging on trusted Wi-Fi, run `node local.mjs --lan`. Open the printed Storyteller URL on this PC and keep it private. With Metered disabled, open a co-op table and generate one link per guest. The relay uses HTTP and keeps sessions in memory until the process exits. Unused links expire after 30 minutes. Creating a 17th outstanding link retires the oldest.
- If the printed address points to a VPN or virtual adapter, specify this PC's Wi-Fi IPv4 address, for example `node local.mjs --lan --lan-address 192.168.1.10`. This changes the advertised address only. The server still listens on all IPv4 interfaces.
- Serve with live reload with `node local.mjs --port 4175 --live`.
- Build a single standalone HTML file with `node build.mjs`.
- Build the Windows app with `dotnet publish desktop/ChronicleDesk.csproj -c Release -o artifacts/desktop`.
- Build the macOS or Linux app with `dotnet publish desktop/unix/ChronicleDesk.Unix.csproj -c Release -r linux-x64 -o artifacts/linux` (or `osx-arm64`, `osx-x64`, `linux-arm64`) and test it with `desktop/unix/smoke-test.sh artifacts/linux/ChronicleDesk`.

The [backlog](BACKLOG.md) lists what is done and what is planned.

## About

ChronicleDesk is a free, non-commercial fan project. It is not affiliated with or endorsed by Paradox Interactive or White Wolf. *Vampire: The Masquerade* and *World of Darkness* are trademarks of Paradox Interactive. You need the V20 rulebook to play. The app's rules reference points to its pages and does not replace it.
