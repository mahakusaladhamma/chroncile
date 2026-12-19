# ChronicleDesk backlog

The web/Windows app is the implementation target. The original Godot build is the comparison point, not the campaign authority. Changes stay local until publication is explicitly requested.

## Current batch: useful at the table

- [x] Offline V20 Rules lookup: searchable reference cards with PDF page references and clear separation between rules guidance and automation.
- [x] Shareable journal transcript: plain-text download, public messages only, excluding hidden/rolled-back entries, character sheets and credentials.
- [x] Solo V20 check options: opt-in 4+ specialty and one verified Willpower spend, atomic with roll receipt, no repeat spend and rollback-safe.

Verified with the Node regression suite, a three-browser WebRTC smoke run, and the portable Windows smoke test.

## Polish

- [x] Storage meter in the library, a warning at 70 % and 90 %, Export backup per chronicle, persistent storage request.
- [x] Installable web app: manifest, icons, network-first service worker for offline start, Install button.
- [x] Co-op: "waiting for you" per seat and in the sidebar button; Share button for invite links on phones.
- [x] Co-op: Storyteller reload or reopen keeps the table (invite links saved for 12 h, guests retry about 5 min); players see who is at the table.
- [x] Co-op rolling for players: ratings in the roll dialog, "Again" chips for recent pools, tap a trait on your own sheet to roll it.
- [x] Co-op: players with sound off are asked to turn it on when the Storyteller plays music or an effect.
- [x] Portraits and mood faces for NPCs and characters: VTM dialogue box for written lines, face beside spoken lines, `Name (mood): line`, phone and call avatars, co-op transfer, player uploads, backups, AI Storyteller hint.
- [x] Quick wheel: hold the middle mouse button (or press Q) at the table, swipe to the current character's sheet, dice, sound and music, the NPC directory or the map, and let go; the outer ring holds quick actions (other sheets, recent pools, music tracks, scene and active NPCs). A short click keeps it open for clicks and arrow keys.
- [x] Music: seven composed moods (five songs each, shuffled with crossfades) with real instruments via BeepBox; synthesized tracks without the high whine, with more variation.
- [x] Phone group chats: named groups of characters and contacts, each character writes as themselves, the Storyteller as the contacts; journal lines `[Group NAME] …` and `[Group NAME · SENDER] …`.
- [ ] Co-op ideas: typing indicator (low priority: groups often talk on voice chat).

## City map

- [x] Places as nodes and routes with kilometres as edges; shortest known route, travel times on foot, by subway and by car; secret places per character; positions; Maps app on the phone and the M key; travel moves the clock and the journal; Brooklyn starter map; location and nearby places for the AI Storyteller.
- [x] Import: one JSON block (for example from an AI chat) adds places, routes, positions, scene presets, items, contacts, calendar entries and Storyteller notes, with a check before anything is saved and a copyable format guide that names the chronicle's characters and places.
- [ ] Ideas: the AI Storyteller proposes a move on the map that the player confirms; opening hours and day or night risk per place; districts with a domain owner (Prince, Anarchs, Sabbat) and Masquerade risk; travel events on long trips; routes that only allow some modes (bridge, subway line); a background image under the map.

## Next: V20 play

- [x] Verified resource controls: nightly upkeep, confirmed feeding and Willpower recovery, capacity checks, private receipts, and undo.
- [ ] Physical boosts: generation-based spending, effective pools and scene expiry. Existing direct spends already enforce a per-turn cap.
- [x] Wound penalties on every sheet roll (tracked boxes or the health text), with Virtue, Humanity and Willpower rolls exempt.
- [ ] Soak and healing before full attacks.
- [ ] Ordinary opposed checks, extended tasks and optional co-op turn order; keep genuine receipts for every participant.
- [x] Experience: award, spend by the V20 chart, ghouls, co-op purchases by players.
- [ ] Structured Disciplines, advantages and a reviewed XP ledger; active powers get explicit prerequisites, costs and targets.
- [ ] Humanity/Path checks, frenzy and Red Fear as separate tested procedures.

## Next: Storyteller and operations

- [ ] Compare the Godot provider profiles with the browser path: streaming, TTFT/TPS, context budgeting and durable summaries; no silent state edits.
- [x] Add reviewed, commit-pinned local campaign import, source lookup, and a revision-bound manual resume checkpoint.
- [x] Add read-only canon questions, reject out-of-packet citations, and distinguish cited from uncited drafts.
- [ ] Validate an end-to-end migration with a reviewed campaign selection and real local models. Add source authority/knowledge handling and safe checkpoint promotion separately.
- [ ] Real WAN/Metered soak test of host recovery after reload (the recovery itself is in place). Keep claims about background hosting and session resumption separate.
- [x] NPC directory: reusable NPC profiles (role, faction, place, attitude, status, notes), one-click scene list, Tab completion, People met link, import, backup, AI Storyteller context.
- [x] NPC quick rolls: one-click attack, damage, dodge, soak, initiative and saves for NPCs (V20 and Fantasy 5e), stat blocks or V20 sheet pools, own quick rolls, hidden rolls, from the stage, NPC menu, quick wheel and Roll dice.
- [ ] NPC health tracking in the quick-roll panel (apply damage, wound levels / hit points per fight).
- [ ] Structured scenes, recap/scene checkpoints and relationship notes between NPCs.
- [ ] Complete a cross-device playtest (mobile + desktop), old-save backup round trip and Windows packaging before the next release.

## Verified foundations

- [x] Local solo/co-op, character sheets and debug generator, grounded dice receipts and turn undo.
- [x] Metered invitation popover, in-session reconnect, character selection/release and host moderation.
- [x] Mixed Storyteller narration, scene NPC autocomplete, targeted roll requests and message editing/deletion.
- [x] Private JSON export/import and downloadable tray app; local Lemonade Storyteller for ordinary tests.
