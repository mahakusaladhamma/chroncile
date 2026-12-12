# Game systems and add-ons

ChronicleDesk keeps the table itself (journal, co-op, map, NPCs, music, portraits, backups) apart from the rules
of a game. A **game system** brings the rules; an **add-on** brings an optional piece that fits some settings.

## Where things live

| File | What it is |
| --- | --- |
| `src/systems.js` | The registry. The core asks it what the table's system supports. |
| `src/v20-system.js` | Vampire: The Masquerade V20: dice roller fields, blood and Willpower pools, Virtue checks, the AI Storyteller's setting. |
| `src/v20-dice.js`, `src/v20-sheets.js`, `src/v20-reference.js` | The V20 rules themselves: d10 pools, sheets, creation, experience, rules cards. |
| `src/v20-mechanics.js` | V20 opposed rolls, extended tasks, healing with Blood and Blood boosts, with generation limits. Pure rules; receipts `contest-v20@1` and `extended-v20@1`. |
| `src/v20-creation.js` | V20 character screens: step-by-step creation, spending freebie points, awarding and spending experience. |
| `src/freeform-system.js` | Freeform: any die, no sheets. |
| `src/dnd5e-rules.js`, `src/dnd5e-system.js`, `src/dnd5e-ui.js` | Fantasy 5e from the SRD 5.1: d20 checks with advantage, saves, attacks, damage, hit points, rests, levels; its own sheet, character creation and roll dialog. |
| `src/addon-phone.js` | The phone: contacts, texts and calls for modern-day settings. V20 turns it on. |

A table names its system in `table.rules` (`"v20@1"`, `"freeform@1"`). Saved chronicles and backups keep that id,
so an id never changes once tables use it. Co-op guests get the system's label in the welcome packet.

## Features

The core shows a part of the table only when the system lists its feature:

`sheets`, `creation`, `health`, `resources`, `experience`, `turns`, `storyteller`, `world`, `checks`, `reference`.

In code: `supports(host, 'health')` instead of `host.rules === 'v20@1'`. `isV20(host)` is left only where the V20
dice and their journal receipts (`manual-v20@1`, `sheet-v20@1`) are meant.

## Add-ons

A system lists the add-ons that fit its setting: `addons: ['phone']`. In code: `hasAddon(host, 'phone')`.
Without the phone, the map still opens in the same frame, showing only the Maps app.

## Systems with their own sheets

A system can bring its own sheet format (`sheets` in its definition, see `src/systems.js`). Its sheets carry a
`kind` ("dnd5e"), so the core and a co-op guest find the system from the sheet alone. Its screens register with
`ChronicleSystems.registerUI(id, { openSheet, create, openRoll })`; the core calls them from the character panel,
the quick wheel, the player's Roll button and the sheet buttons. A player's roll arrives as a `system-roll`
packet; the Storyteller's table rolls the dice and keeps a receipt (`roll-dnd5e@1`).

Features a system leaves out stay hidden: Fantasy 5e has `sheets`, `creation` and `world`, so the V20 health
boxes, blood and Willpower, Virtue checks, experience spending, the combat tracker and the AI Storyteller do
not show at its tables.

## Fantasy 5e (SRD 5.1)

The rules come from the System Reference Document 5.1 by Wizards of the Coast LLC, under the Creative Commons
Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/legalcode). Only SRD content
is used: the nine SRD races with their SRD subraces, the twelve classes, the eighteen skills and the conditions.

## Adding a system

1. Write the rules in their own files (for example `src/dnd5e-dice.js`, `src/dnd5e-sheets.js`).
2. Register the system in `src/<name>-system.js` with an id, a label, its features, add-ons, the dice roller
   (`roll.fields` and either `roll.roll` or `pool`/`title`), and for the AI Storyteller a `storyteller` setting
   (see `v20-system.js`; its optional `characterProfile(sheet)` adds the rest of the sheet to each AI turn as
   bounded read-only text). For the Storyteller's agent mode (`storyteller-agent.js`) the setting also offers
   `agentPrompt(character)`, the role without the JSON contract, and `rollTool(graded)`, the system's
   `request_roll` tool schema. Without them a table keeps the classic single-JSON Storyteller.
3. Add the script to `index.html` after `systems.js`, and `require` it at the end of `systems.js` for Node tests.

V20 keeps its sheet screens and creator in `desk.js` as the default for sheets without a `kind` of another system.
Still V20-only: the AI Storyteller's JSON roll contract (Attribute + Ability against a difficulty), its turns and
the resource booking in `chronicle-turns.js`. A Fantasy 5e Storyteller is the next step.
