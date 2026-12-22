# ChronicleDesk guide

The full reference for every feature. For a quick overview, see the [README](../README.md).

See [BACKLOG.md](../BACKLOG.md) for implemented and planned work.

## Web build

For GitHub Pages, choose **Settings > Pages > Deploy from a branch > main > / (root)**. The root index.html loads the stylesheet and scripts from src/ directly. The version in the asset URLs keeps a new release from mixing with cached copies. No build step is required.

Run node --test test/ before releasing.

### Install as an app

On the HTTPS web version, Chrome and Edge offer **Install app** in the library (or in the address bar), Android offers it in the browser menu, and on iPhone use **Share > Add to Home Screen**. The installed app opens in its own window and also starts offline: a service worker keeps the last online version of the page, scripts and adventures. Online, it always loads the newest version first. The AI Storyteller still needs the Windows app or a paired Wi-Fi browser; co-op needs a connection.

### Browser storage

Chronicles are saved in this browser's IndexedDB, which has room for hundreds of megabytes; chronicles from older versions move there from local storage on the first start. Browsers without IndexedDB keep using local storage, limited to about 5 MB per site. The library shows how full it is. From 70 % on, the note moves up under your chronicles and names the largest ones, and the table shows a warning once when a save crosses 70 % or 90 %. Use **⋯ > Export backup** on a chronicle you are not playing, then delete it from the library to free space. The app also asks the browser to keep its data even when the disk runs low.

New games of **The Last Carbon Copy** have a versioned archive scene ledger. Try “I follow Nessa inside,” then “I skip the routine paperwork,” then “I refuse the hold.” The offer, clock and custody survive reload and backup. Undo restores the previous state. These supported beats are engine-authored; other actions still go to the Storyteller as free play. Older games keep their current rules and are not backfilled from prose. If you want one self-contained file to open locally, run node build.mjs to generate ChronicleDesk-Standalone.html. That file is not needed for GitHub Pages.

At a V20 table, open **Characters** to manage the roster and **Roll dice** to roll from a character sheet or a manual pool. Pick one Attribute and one Ability directly from their grouped buttons, or choose Attribute only. The pool updates before you roll. Both dialogs close with Esc. The sidebar can be collapsed independently of both. Save explicit character ratings: blank is unknown and zero is a known value. Wound penalties apply on their own: a hurt character rolls fewer dice (Hurt and Injured −1, Wounded and Mauled −2, Crippled −5), the pool shows the penalty, and an Incapacitated character cannot roll an action. Virtue, Humanity and Willpower rolls keep their dice. Manual pools remain available for Storyteller rulings and specialties. Character sheets are stored in the host browser.

**Character transitions.** In **Characters**, choose **Embrace**, **Become Ghoul** or **Become Mortal** on a character card. Review the fields and save to apply the change. Cancel leaves the character untouched. The seat, wounds, experience and Willpower stay with the character. Temporary boosts end. The host keeps inactive values for a later return, including the starting Blood value behind existing bookings. A vampire's own clan is separate from the domitor's clan. Learned Disciplines carry over between Ghoul and Vampire and stay hidden while Mortal.

**Ghoul creation.** Choose **Ghoul** in **Create a character**. Use mortal starting points and enter any agreed Disciplines and the optional domitor's clan. Ghouls use the existing ghoul experience costs and have no separate Blood pool.

**Experience.** Open a sheet and choose **Experience (N)**. The Storyteller awards points there (a negative number takes a mistake back), or all at once in the end-of-session summary. Spending follows the V20 chart: the current rating times 4 for an Attribute, 2 for an Ability (3 for a new one), 2 for a Virtue or Humanity, 1 for Willpower, and 5 for a clan Discipline, 7 for any other, 6 for Caitiff, 10 for a new one. Each trait rises at most one dot per story, and Backgrounds come from play, not experience. Mortals have no Disciplines. A sheet of kind **Ghoul** keeps its Disciplines and its domitor's clan: that clan's Disciplines cost the rating times 15, others 25 and a new one 20 (an independent ghoul gets the break on Celerity, Fortitude and Potence). At a co-op table, players spend on their own sheet; the Storyteller's browser checks the purchase, saves it and writes a line in the journal.

In co-op, choose **Invite → Create table code**. Share the eight characters privately with your group. Players open **Join a table**, enter their display name and the code, then request a seat. The Storyteller approves each new player. **Individual link** and the optional **Manual exchange** are still available.

The host enters a Metered publishable key once under **Settings**. Enable **Send**, **Publish** and **Subscribe** for `chronicledesk-*`. On a new device, scan the QR code or open **Copy group link** in the browser you plan to use. The browser remembers the publishable key after admission, separately from any hosting settings. If you switch hosts, use their group link or change the key under **Connection setup**. A desktop host using localhost generates group links to the hosted ChronicleDesk web app.

The group code lasts 30 minutes. **Replace table code** and **Lock code** close pending requests for the old code. Already approved seats have separate reconnect credentials and stay connected. Closing the popover keeps the code active. Keep group links private as they include the publishable key and access to its Metered quota.

For static deployments, you can optionally set the `chronicledesk-metered-key` meta tag in `index.html` to a shared `pk_live_` key. That lets new browsers use codes immediately. Anyone visiting the page can read and use that key. Leave it empty for private groups and never put a secret API key there. Signaling and any TURN traffic still use your Metered plan.

When a player acts and the Storyteller has not narrated anything that player can see since, the Players sidebar shows **Waiting for you since 22:41** on their seat and a line naming everyone who waits. The sidebar button turns gold and reads **Players · 2 waiting**, so you notice it while the sidebar is closed. A public narration answers everyone; a private one answers only its recipient. Clock, health, initiative and phone lines do not count as an answer.

For co-op, check **Offer this sheet to joining players** on a player sheet. After approval, a guest can pick one of the available characters and lands directly on its read-only sheet. The sheet is reserved for that seat, and the Notes field stays with the Storyteller. In **Players > Manage > Release character**, the Storyteller can free the sheet without disconnecting the guest or changing past journal entries. **Debug Generate** in a new sheet fills a test character; nothing is added until you save. The character creation dialog has the same button: it builds a legal test character of the chosen kind (vampire, ghoul or mortal) in one click.

In **Roll dice**, select a connected player with a character, then choose the Attribute, Ability and difficulty and press **Request roll**. Only that player sees the request, and they can roll or decline. The Storyteller host rolls against the saved sheet when the player presses **Roll**, then posts the receipt to the chosen audience. Authors can edit or delete their own messages; the Storyteller can also delete other table messages. Rolls and adjudicated solo turns are not deleted individually. Use the same app version on all clients to sync deletions.

The composer restores unsent text locally, with its message type and recipient. A private draft with an unavailable recipient cannot be sent until you explicitly pick a recipient. Drafts are not included in exported chronicle files.

## Storyteller posts

The composer labels the current writing role. Narration uses a plum and gold Storyteller theme; player actions keep the green desk. In solo, use the Player and Storyteller buttons to switch.

Write scene description and NPC dialogue in the same message. Start each speech line with `Name: dialogue`, for example:

```text
Vanessa stands and offers you her hand.
Vanessa: Care for a dance?
She waits for an answer.
```

This saves as one journal entry with the speaker marked inline. To leave a line like `Vanessa: ...` as plain narration, prefix it with a backslash. The same format works when resolving a solo turn. Players still have their normal action and speech controls.

Use **Scene NPCs** or enter `/npc Vanessa` by itself to add a name without posting to the journal. Type `Van` at the start of a new line and press **Tab**, or select a visible match. It inserts `Vanessa: `. The Storyteller can remove individual names or clear the list for a new scene. The list is saved per chronicle. Players see only the NPCs you put on the stage (below).

### Stage: NPCs in focus

When the scene has NPCs, their portraits stand in a row above the message box. Click a portrait (or press **Alt+1** to **Alt+9**) to put that NPC in focus: their picture grows and gets a nameplate, the others step back. Click it again to clear the focus. Players see the NPC in focus, and only those other scene NPCs you make visible: right-click a portrait, Shift+click it or press **Alt+Shift+1** to **9** to show or hide it. Hidden ones have a dashed frame on your screen. Over voice chat this shows who is talking without a change of voice. With mood faces, the focused NPC shows small mood buttons; the players see the chosen face.

In the voice workspace the Storyteller has an **On scene** strip above the footer with everyone in the scene, including those the players cannot see. Click a name to put them in focus, click the eye to show or hide them for the players, right-click to open the character. **+ Add** brings active NPCs from the directory into the scene or removes them. Players never see the strip.

While an NPC is in focus, a Storyteller post without its own `Name:` line is spoken by them (`Corey (angry): ...`). The **Speaking as** chip beside the message box switches back to plain narration. 
### People & relationships

Open **NPCs** on the Storyteller bar or quick wheel. The map, cards, and table share one selection. Click a person to highlight incoming and outgoing arrows. Drag a person or the heading of a group to arrange them. Drag the background to pan, use the wheel, pinch or + and − to zoom, and **Fit** to see everyone. On phones the initial view is closer to the central character. **Auto layout** clears saved positions for this chronicle. Use **Directory** for the classic list and for adding people from the journal.

- **+ NPC** only needs a name. The faction sets the primary map group. **Manage groups** sets membership, colour, and private notes. Other affiliations appear in the dossier and group filters.
- **+ Connection** opens World knowledge with the current person as the source. Pick a target and a short label. Use separate labels for multiple ties in the same direction. Dashed lines mark secrets, red lines hostility. An end date takes the link off the map and keeps its record. The line style is independent of permission to see it.
- **Edit NPC → Visibility & encounters** lets you reveal a display name and shared description to the party, individual characters, or other NPCs. Meeting someone also reveals them. An empty display name uses the actual name. A dashed ring means the central character has not met them. Existing records start private. Reveal both people **and** the connection label for a player to see that link.
- The perspective menu previews a character, the party, or an NPC. In co-op, players open **People & relationships** under table tools. The host sends only the player's map, including the shared party discoveries. Player maps omit private groupings, notes, sheets, relationship details and the actual name behind a display name. The Storyteller can also review facts in the selected perspective. Stage appearances, messages and rolls are separate disclosures.
- Use the inspector for scene focus, dialogue, portraits, contacts, conversations, past journal mentions, favours and story threads. **Speak as** puts the person into focus on stage. **V20 sheet** edits a private sheet, including resources, outside the playable roster. **Roll** uses that sheet or a manual pool and shows the journal audience. The active player character stays selected.
- Record goals, next actions, obstacles and deadlines in **Personality & agenda**. **+ Reminder** creates a private calendar entry where supported. The AI Storyteller can suggest a new plan for an existing NPC through bookkeeping. Confirm it to update their agenda. **Confirmed plans** keeps the last 50 changes and can undo the most recent one if the plan has not since been edited. These plans stay out of public journal entries.

### NPC quick rolls

In a fight, roll for NPCs without the Roll dice dialog. Open **NPC quick rolls** from the ⚔ button on the NPC in focus or beside each NPC in the **On scene** strip (or **Alt+R**), the **Quick rolls** item in an NPC's ⋯ menu or dossier, the **NPC rolls** section of the quick wheel, the button at the top of **Roll dice**, or, during a **Fight**, the ⚔ button on the initiative bar when it is an NPC's turn and **Rolls** beside each NPC in the fight. An NPC added to a V20 fight brings the initiative rating from their quick-roll stats or sheet. Pick the NPC from the scene chips (**Alt+1** to **9** inside the dialog) or the list, then click an action or press **1** to **9**.

- **Vampire V20:** Attack, Damage, Dodge, Soak, Initiative, Willpower and Perception. Pools come from the NPC's stat block, else from their V20 sheet (Dexterity + best of Brawl/Melee/Firearms, Strength, Dexterity + Dodge, Stamina + Fortitude, Dexterity + Wits, Willpower, Perception + Alertness). Wound penalties from the sheet apply to actions, not to soak or damage. After a hit, Damage adds the extra successes of the attack (successes beyond the first). Set the difficulty and add or take away dice (multiple actions, cover) under the actions.
- **Fantasy 5e (SRD):** Attack (rolls damage with it, doubled dice on a natural 20; enter a target AC to see hit or miss), Damage, Initiative, Strength/Dexterity/Constitution/Wisdom saves and Perception, with advantage, disadvantage, a DC and a situational bonus.
- **Stats** at the bottom holds the NPC's stat block for this game system, plus up to 8 own quick rolls (claws, a Discipline, a breath weapon). An NPC from the scene list joins the directory when you save stats. The stats travel with the NPC in backups, the vault and Import (`combat` in the `npcs` section).
- **Hidden roll** keeps the result to you: it shows as *Storyteller only* in your journal and never reaches players or the AI Storyteller. Otherwise the roll goes to the audience chosen in **To**.

### NPC directory

Choose **NPCs → Directory** to open your cast for the whole chronicle, independent of the current scene. Each NPC has a name, a role (clan, job), a faction, where to find them, an attitude towards the party (ally, friendly, neutral, wary, hostile), a status (active, missing, torpor, dead, gone) and private notes. Only the Storyteller sees the directory.

- Search looks through every field; the filter shows everyone, active NPCs, the current scene, or those who are missing, dead or gone.
- **Into scene** puts an NPC on the scene list in one click. Active NPCs from the directory also complete with **Tab** while you write, after the scene NPCs.
- Click a name to edit the NPC. The **⋯** button holds Edit, the picture and **Add to phone**: pick all phones or one character's phone, and the NPC becomes a contact there with a fictional number. A ☎ badge shows whose phone they are in; **Open in phone** jumps to the conversation.
- **People met** cards have **Save as NPC** or **Edit NPC**. The directory offers to add everyone you met who is not in it yet, with the notes you wrote on their cards.
- Renaming an NPC keeps their picture and their place on the scene list. Deleting one leaves the picture and the journal untouched.
- The AI Storyteller gets the scene's NPCs and the other active ones from the directory, with the instruction not to reveal notes the character has not learned in play.
- The directory is in the chronicle backup, and Import can add or update NPCs (`npcs` section).
- **Key NPC** marks someone who carries the story. Give them a **Motive** (what they want) and a **Voice** (how they talk). The AI Storyteller gets both, a longer note when they are in the scene, and a bigger share of what they know whenever they are in the scene or named in the action. The filter **Key NPCs** lists them.
- **Memory** in an NPC's form is their part of World knowledge: how much they know, what is recorded about them, their relationships, open promises and the newest things they learned. **Open in World knowledge** shows everything as they see it. The AI Storyteller can propose new memories as bookkeeping: a fact an NPC learned, or a change in how they feel about the character (a **feeling**).

### Vault: characters and NPCs across chronicles

The **Vault** (library, next to Import chronicle) keeps characters and NPCs outside any one chronicle, for cross-chronicle sessions. Each entry plays by one ruleset (Vampire V20, Fantasy 5e, Freeform) and can join every chronicle of that ruleset.

- In a chronicle, **Characters → Save to vault** or an NPC's **⋯ → Save to vault** puts them in. A **Vault** badge marks linked NPCs; **Vault ✓** on a character card stops syncing on request.
- **From vault** in the character roster or the NPC directory adds an entry to the open chronicle. In the library, an entry's **⋯** menu adds it to a saved chronicle that is not open in another tab.
- Entries are live links: saving a linked character or NPC in one chronicle updates the vault, and every other linked chronicle takes that version the next time it opens. With the same entry open in two tabs at once, the last save wins.
- Some things stay with each chronicle: who plays a sheet and whether players may take it, and an NPC's attitude, whereabouts, Key flag, agenda history and who knows them. Traits, XP, dossier, notes and status travel. A rename carries the picture along.
- **Time-sensitive state runs per chronicle**: V20 Blood, Willpower and wounds, and in Fantasy 5e hit points, spell slots, hit dice, death saves, conditions, exhaustion and inspiration. The vault keeps each chronicle's state with a timestamp (the real save time and the chronicle's in-world clock, if set). A character joining another chronicle starts from the newest state; the vault list shows it under **Latest state**.
- **Remove from vault** leaves every chronicle's copy in place; they just stop syncing. Deleting a chronicle removes it from the entries' links.
- **Export vault** / **Import vault** move entries between devices as JSON (without pictures). Import adds new entries and replaces only older versions of the same entry.

### World knowledge

**World knowledge** in the Storyteller bar records what is true in the chronicle and who knows it. Only the Storyteller sees it; guests never receive it.

- **Facts** have a truth (established, rumor, false, erased), who they are about, an in-world time and a source. After saving a fact, add who knows it: a character, an NPC or the whole group, with a stance (knows, believes, suspects, disbelieves, unaware, forgotten) and their own view of it.
- Choose **As known by …** to see the facts as one character or NPC sees them. Unaware and forgotten entries and erased facts are left out; a character also sees what the whole group knows.
- **Relationships** hold directed, labelled ties between people: affection, attraction, trust, respect, loyalty, consent and blood bond or other tie, each in your own words.
- **Promises and debts** (boons, deals, threats, favours), **Permissions** (who allowed whom to hunt, enter or feed where) and **Who holds what** (items, their holder, owner and place) complete the record.
- **Story threads** are your arcs: a title, a status (prepared, in play, dormant, resolved), the premise, the next step or trigger, who is involved, and longer preparation notes. The AI Storyteller gets the threads in play and the prepared ones as direction, not script: a prepared thread starts only when play meets its trigger. A thread named in the action, or whose people are in the scene, brings part of its preparation notes. The AI can propose a thread's new status or next step as bookkeeping.
- Deleting a fact also deletes everyone's knowledge of it. The record is part of the chronicle backup.
- The AI Storyteller does not get the whole record each turn, only what fits: what the acting character and the group know, what NPCs in the scene know beyond that, the ties, open promises, permissions and possessions of the people present, and the story threads that fit the moment. Words shared with the action and the last journal entries, names, and recency decide the choice, within about 16,000 characters (some 4,000 tokens). Matching is by words, so a German action finds English facts only through shared names.

### Opposed rolls, extended tasks, healing and boosts (V20)

- **Opposed or extended** in the dice dialog (outside an open turn): for an opposed roll, name the opponent, their dice and difficulty. After your roll the app rolls theirs; more successes wins by the difference, a tie is a standoff. For an extended task, start a new task with the successes it needs, or pick a running one. Each roll adds its successes; a botch ruins the attempt. The journal keeps the progress, so deleting a roll takes its successes out again.
- **Health** shows the wound penalty. For older sheets with a written wound level, assign the existing wounds a type before adding damage. Use the sheet editor for mixed wounds. Manual healing can target a specific type. In co-op, optional journal notes go only to the assigned player and are skipped for unassigned characters.
- **Heal with Blood** spends one Blood per level, healing bashing first and then lethal. Undoing the booking restores both Blood and wounds. If the track has changed since healing, resolve those later changes first. Aggravated damage stays a Storyteller ruling.
- **Blood boost** in a vampire's resources dialog: one Blood adds one dot to Strength, Dexterity or Stamina for the scene, up to the generation's maximum (5 dots below the 7th generation). The dialog says how much Blood the generation may spend per turn. Rolls add the boost and show it, like "Dexterity 3 (+2 Blood)". **Scene over: clear boosts** ends it.
- The resources dialog also offers **Spend Blood** and **Spend Willpower** outside a roll.

### Bookkeeping the AI proposes

With a V20 chronicle, the AI Storyteller may attach bookkeeping to its narration: Blood or Willpower spent or gained, damage, time passing, items gained or lost, money, a fact someone learned, a promise or debt, a change in how an NPC feels, or a story thread moving on. A box **The Storyteller proposes** appears under the journal with each change ticked. Untick what did not happen and choose **Apply ticked**, or **Dismiss all**. Nothing changes before that.

- Each change goes through the same tool you would use by hand: Blood and Willpower become resource bookings (with their own journal line and undo), damage goes on the health track, time moves the clock, items go to the character's inventory, money to their cash, facts and promises into World knowledge. A change those rules refuse (not enough Blood, no clock set) stays unapplied with the reason.
- The other applied changes get one journal line from **Bookkeeping**.
- Open proposals survive a reload but are not part of a backup.
- The resource dialog also offers **Spend Blood** and **Spend Willpower** outside of a roll.

### Portraits and moods

Each line of NPC dialogue shows in a dialogue box with the speaker's nameplate. Give a person a face under **People met** (**Add picture**), or click the picture spot beside a character sheet's name. Besides the portrait you can add faces for five moods: happy, angry, sad, afraid and hungry.

- In a Storyteller post, `Vanessa (angry): Get out.` shows Vanessa's angry face. German words work too (`wütend`, `freundlich`, `traurig`, `ängstlich`, `hungrig`). Any other word, such as `(flüsternd)`, appears as a stage direction on the nameplate.
- Guests start in **Spoken line** mode. Their dialogue appears on the right in blue. Quoted passages in a mixed post become separate dialogue boxes, with actions between them. Choose **Action** for plain prose or **OOC** for table talk. Start it with `(angry)`, or tap one of your mood faces above the text box.
- The AI Storyteller learns who has a face and may write their lines in this format.
- In co-op, the Storyteller's browser sends the pictures to the players once. Players set their own character's picture from their sheet; everyone sees it.

Pictures are cut to a small square (about 20 KB) and kept in the browser's picture store, not in the chronicle's 5 MB space. **Export backup** includes them.

## Connection log and bans

Every co-op connection keeps a log: ICE and connection states, which kinds of addresses were found on each side (local network, public address found by STUN, relay), the chosen route with its round-trip time, TURN and STUN errors, data channel events, reconnect attempts and why a connection closed. The log records address kinds only, never IP addresses, ports or passwords, so it is safe to paste into a chat.

- **Connection details** in the sidebar shows the newest events on both sides. **Export log** saves a text file.
- The Storyteller opens **Connections & bans** under the player list (or **Manage → Connection log** on a seat). It lists every seat with its state, route, round-trip time and last error, all banned seats with **Lift ban**, and other connection attempts (unanswered invites, Metered signaling).
- **Ask for player log** fetches the player's own view of the same connection and shows it under the Storyteller's, so both ends can be compared. **Export shown log** and **Export all logs** save text files.
- Logs live in the browser tab and are gone after a reload.

## Co-op reconnect

A brief disconnect leaves the WebRTC connection open for up to 12 seconds. If it does not recover, an admitted Metered guest retries automatically and keeps their seat, journal, and last unconfirmed action. Admission links still expire after 30 minutes for new guests. Rejoin remains available if automatic attempts stop. Leaving voluntarily, getting kicked or banned, or having the invite revoked prevents automatic return through that invite.

Use a Metered publishable key with **Send**, **Publish**, and **Subscribe** (channel pattern `chronicledesk-*`, or `*`) and issue new links once after upgrading. Send-only keys still support initial joins and guest recovery while the Storyteller keeps the same Metered connection. If the Storyteller's connection changes, the extra permissions let the guest find the same host session again.

**Reloading as Storyteller.** The Storyteller's browser keeps the table's invite links for 12 hours. A reloaded tab goes straight back to the chronicle in co-op and reopens the table; after closing the tab, **Continue** on that chronicle does the same. Players keep trying to reconnect for about five minutes and get their seat back without a new link. This needs the Publish and Subscribe permissions above. **Leave table** ends the session for good and forgets the links. Hosting does not run in the background while the tab is closed.

**At the table as a player.** The sidebar shows who is at the table and who is connected. On your own sheet, tap a trait to roll it: an Attribute sets the Attribute, an Ability the Ability. The roll dialog shows your rating next to every trait and offers your last few pools under **Again**, so a repeated roll is two taps.

**Music.** The Storyteller picks a mood: Elysium (a waltz of strings and harp), Haven (quiet piano and cello), Gothic (organ, choir and bell), Noir (late-night jazz), Club (a groove through the wall), Tension (low strings and a timpani heartbeat), Chase (taiko, strings and horns), or the soundscapes Night streets and Rain. Each composed mood has five songs played in shuffled order with a crossfade, so a long scene does not loop one tune. Each player's device plays its own shuffle, so players in co-op hear the same mood but not always the same song at the same moment. The songs are written by `music/compose.mjs` and played with the BeepBox synthesizer (MIT license).

For a single looping track, choose **A Place to Rest** or **Still Human** in the sound panel, quick wheel or a scene preset. Each follows its own BeepBox loop. Scene imports use `a_place_to_rest` and `still_human`. The original BeepBox JSON files live in `music/`. Run `node music/compose.mjs --tracks-only` after editing them to update the offline catalog and keep the existing playlists.

When the Storyteller plays music or an effect and your sound is off, a bar above the journal asks whether to turn it on. **Turn on sound** starts what is playing; **Not now** keeps it off and does not ask again in this tab.

## Local play

Choose **New chronicle > Create & play locally** or **Quick V20 playtest** to try a separate sample chronicle with a ready-made character. The Characters panel has New sheet, Edit sheet, and Roll. In local play, choose the active character next to the composer. Rolling for someone else or saving a sheet does not change it. Act records player actions and the narration tools record the Storyteller side manually. The browser does not open a network session until you choose co-op and create an invite. Local V20 actions start a durable turn. Roll for action, resolve with a manual consequence and optional explicit blood or Willpower spend, abort, or undo. Undo archives the entries and restores the current resource balance.

The **V20 rules** toolbar opens a short offline reference with PDF page numbers. On a manually adjudicated solo check, the Storyteller can opt into an applicable 4+ specialty and explicitly spend one current Willpower before rolling. The receipt includes the automatic success and abort/undo restores the point. The AI cannot choose these options for the player.

## Scene rooms

In co-op, open **Players > Scene rooms**, add a room and assign seats. Select its name to direct narration, stage focus, NPC visibility and sound to that room. **Everyone** sends a table-wide post, even to players in other rooms. Players assigned to a room post there by default and can whisper to the Storyteller. Players outside rooms address everyone. Close a room to return its members to the common table.

Each post keeps its original recipients through edits and reconnects. A player joining a room later sees new posts only. Room membership follows seats. Backups restore the journal and room names, and a new table needs new seat assignments. Room music and stage focus last for the hosting session. The clock, combat tracker and table-wide group rolls remain shared.

## Scene layouts

Open **Layout** in the table toolbar. Choose **Main table** or a scene room at the top. Each has a separate plan. Players in a room receive that room's plan only. The table stores the layout with your chronicle and includes it in backups.

1. Choose **Furnished rooms > Motel room**, then click the grid to place it. **Fit** frames everything. One square represents a metre. Snapping is in 25 cm steps.
2. Select **Room** or **Wall** and drag to draw. Click near an edge with **Door** or **Window** to attach an opening. Click polygon corners and press Enter or **Finish**. **Pen** draws freehand.
3. Pick an object or character and click to place it. For a custom token or text, fill in the label field. Select an object to move, size, rotate, hide, copy or delete it. Shift-click selects multiple objects. R rotates, Ctrl+D copies, Ctrl+Z undoes and Ctrl+Y redoes. History is session-only. A player's move resets that plan's undo history.
4. **Fog** excludes overlapping objects from the player view, including an entire floor shape if it overlaps. Delete the mask to reveal them. **Hide** only hides the selected objects. Use **Preview** and choose a character to verify what will be sent.
5. Press **Share live**. Guests can now open **Layout**, pan, zoom, measure, ping or select a visible object and **Ask to inspect**. Changes are shared as you make them. **Stop sharing** returns to draft. Players may move only their own unlocked character token. Select the token to lock it.
6. **Export** saves a reusable JSON layout including all secrets. **Import** opens it as a draft. Tokens keep their sheet IDs, so replace character tokens when using another chronicle. Export before closing a scene room to keep its plan.

**Token vision** is optional. It checks sight from the player's tokens to object centres, up to 6 m or further inside a light. Rectangular room edges and walls block sight and movement. Open doors allow both. Windows allow sight. Polygon outlines and furniture are decorative. The building outline and lights stay visible unless hidden or covered. Use fog for unrevealed architecture. Lighting is schematic and movement has no turn or speed cost.

## Inventory and finances

New blank V20 tables require an inventory phone. Existing tables can opt in under **Inventory**. Add any item to the character, then choose **Link phone**. Giving away or removing the last linked item takes away access. Numbers and message history belong to the character. The map remains available separately.

Select a character, the total or one account in the status bar. The browser remembers the choice and bar visibility per chronicle and player character. Use **Finances** to bring the bar back. The Storyteller can disable finances for the table or archive individual accounts. Archived accounts retain their history and disappear from player balances and totals. Choose **Restore** to show them again. **Remove** is available for unused custom accounts.

## Socials on the phone

Open **Phone → Socials → Add account**. Pick a platform or type your own, enter the character's handle and set the starting totals. YouTube tracks subscribers, other platforms track followers. Each account also tracks views, clicks and likes. All numbers are fictional and entered manually. No connection to a social network is required.

Use **Log change** for gains or losses, such as +120 subscribers and +3500 clicks after a video release. Leave untouched counters blank. **Edit** sets exact totals or renames the account. **Activity** retains the last 30 changes with optional notes and the in-game date when the clock is set.

In solo play, select the active character first. In co-op, the Storyteller manages accounts and players see only their own totals while they have phone access. The AI Storyteller receives the acting character's totals while they have access. Activity notes stay with the host. Accounts and history are included in chronicle backups.

## Group chats on the phone

In the Storyteller phone, **New group chat** takes a name and the people in it: characters and contacts from the phone book. Group chats sit at the top of the Messages list. Every character in a group sees it on their own phone and writes in it as themselves. The Storyteller writes as one of the group's contacts (in solo play the chips under the messages switch between your character and those contacts). Messages are ordinary journal lines, `[Group Coterie] On my way.` from a character and `[Group Coterie · Iona] Hurry.` from a contact, so they reach backups and the AI Storyteller like texts. In co-op, new group messages reach only the participating seats with phone access and the Storyteller. Existing journal entries keep their original audience. A player's phone opens on its own when someone else writes in one of their groups. Removing a contact takes them out of every group.

## City map

Press **M** at the table, or tap **Maps** at the bottom of the phone. The map is a graph: places are points, and routes join two places with a distance in kilometres. Travel always takes the shortest route the character knows. Times are door to door: on foot at 4.8 km/h, subway or bus at 22 km/h plus 8 minutes of waiting, car or taxi at 24 km/h plus 5 minutes for parking.

- **Storyteller:** open the Storyteller phone, switch on **Edit the map**, tap an empty spot to add a place there, and drag a place to move it. A place has a kind (home, haven, Elysium, bar, station and so on), a note and who knows it: everyone, only the Storyteller, or one character. **Here now** puts characters at the place. **Connect** adds a route; leave the kilometres empty to take the straight line times 1.3 for real streets. **Add Brooklyn starter map** adds 18 neighbourhoods at their real positions, joined to their neighbours. **Clear map** (while editing, tap twice) removes every place, route and position.
- **Players** see the places their character knows and where they are. Tap a place to see the route, the distance and the time for each way of travel. In solo play **Go there** moves the character, moves the clock on by the travel time and writes it in the journal. In co-op, **Head there** writes the trip into the message box for the Storyteller.
- A character who arrives at a secret place learns where it is. The AI Storyteller hears where the character is and how far the places they know are.

## Import

The **Import** button in the Storyteller bar adds many things at once from one JSON block: places and routes on the map, where characters are, NPCs for the directory, scene presets, items, phone contacts, calendar entries and Storyteller notes. It is made for working with an AI chat: press **Copy format for the AI**, paste that into the chat together with what you want ("three bars in Red Hook and a scene in the back room of one of them"), and paste the answer back into the box. The copied format names this chronicle's characters and the places already on the map, so the AI can refer to them.

- **Check** runs the import on a copy and lists every entry as new, changed, already there or a problem. Nothing is saved before **Import**.
- Characters are named as on their sheets (a first name is enough when it is unique); `party` means the group.
- A place can sit `near` another place (0.5 km away unless `nearKm` says otherwise) and then gets a route to it, or at `x`/`y` kilometres. A place or scene with an existing name is updated; the same contact, calendar entry or note is skipped; an item again adds to its quantity.
- An entry with a problem is left out and the others still go in.
- `"clear": ["map"]` at the top of a block empties the map first, so the block replaces the whole map.

```json
{
  "places": [{ "name": "The Iron Lantern", "kind": "bar", "near": "Red Hook", "note": "Dockside dive" }],
  "npcs": [{ "name": "Mick", "role": "Brujah, bartender", "place": "The Iron Lantern", "attitude": "friendly", "note": "Owes Ana a favour" }],
  "scenes": [{ "name": "Meeting at the Lantern", "place": "The Iron Lantern, back room", "time": "23:30", "music": "club", "npcs": ["Mick"] }],
  "items": [{ "owner": "Ana", "name": "Brass key", "note": "Opens the back room" }]
}
```

## Appearance

In **Settings > Appearance**, choose **System**, **Light**, or **Dark**. System follows the device preference; Dark includes the journal, sheets, forms and menus. The choice is saved in this browser.

## V20 Oneshots

On the library screen under **V20 Oneshots**, pick **Start new game**. Each click creates an independent solo chronicle with a character and an English opening. The Storyteller plays these editions in English. Existing German saves keep their original guides and are not rewritten. Under **More > AI settings**, pick a downloaded local model and send your first action. No Storyteller prompt needs to be pasted. Backups preserve the scenario ID; restore in a build that includes Oneshots. The Storyteller notes are not copied into the journal or backup. This is a local solo playtest, not a way to hide spoilers from someone inspecting the bundled source.

For the reproducible local-model playtest see [benchmark/oneshots/README.md](../benchmark/oneshots/README.md).

## Resource book

Open **Characters > Resources** for a V20 character in solo or as co-op Storyteller. Confirm an event to post a private receipt. No balance changes just because a chronicle opens.

- **Awakening** costs one Blood. Use a consistent in-fiction night label; each character can book that night once. If Blood is zero, resolve the exceptional outcome separately.
- **Feeding** credits only an amount already confirmed at the table, up to capacity. The app does not decide the amount obtained.
- **Willpower recovery** records an explicitly approved amount or restores the pool at the end of a story. A night, scene or ordinary session ending does not automatically grant recovery.
- **Undo booking** reverses the most recent active booking for that character. Undo any dependent spend or booking first. The assigned guest sees their own updated balance, not the Storyteller note or receipt. Full backups keep the receipt; public transcripts do not.

## Optional cloud models (desktop app only)

Lemonade is the default and does not require an API key. Optionally enter your own key in the Windows tray menu **API keys** (on macOS and Linux: type `k` in the ChronicleDesk terminal window), then open a solo V20 game and choose **AI settings > Provider > OpenAI (cloud)** or **Claude (cloud)**. Load models, select one, and confirm the warning before **Use model**. Cloud permission is cleared when you leave the table or reload. GitHub Pages and the standalone HTML do not offer cloud access. Keys stay in Windows Credential Manager (macOS/Linux: an owner-only file in `~/Library/Application Support/ChronicleDesk` or `~/.config/ChronicleDesk`) rather than the browser, repository, or saves; remove them from the same menu.

Selecting a cloud model sends the action, character traits, recent public journal, selected canon excerpts, current resume checkpoint and Storyteller instructions to the chosen provider. It does not upload the entire save. Usage is separately metered by the provider. There is no automatic cloud fallback. The game state, dice, and validation are still local. The read-only canon tool remains Lemonade-only. Without a configured key you can keep playing locally.

## AI and chronicle backups

AI settings supports downloaded local Lemonade chat models. Load models and choose one. By default, the Storyteller responds to each new action and decides whether a check is warranted. Valid ordinary checks roll through the same engine as manual play, followed by a consequence draft. Select Ask before rolling or turn off automatic replies in AI settings if preferred. Review all prose before saving. No AI reply can alter resources. Stop AI cancels the request without altering the current turn.

**Public transcript** downloads a plain-text copy of visible public messages, without whispers, rolled-back turns, character sheets or settings. Review public prose for anything sensitive before sharing.

**Export chronicle** writes a versioned JSON backup of the journal, sheets, and turn history, including archived turns and private journal entries. Keep it private. Import chronicle restores a separate local copy; it does not overwrite your saves. Provider settings and invitation credentials are excluded. Co-op seats must be invited again.

### Local model setup

Start Lemonade, then run node local.mjs in this repository and open http://127.0.0.1:4173/. Add --live to reload open pages when a source file changes, and --port to pick another port. This serves only the app assets on loopback; the browser talks directly to Lemonade. The local site and the GitHub Pages site use separate browser saves, so export and import if needed.

To use AI from GitHub Pages, add the exact site origin (https://mahakusaladhamma.github.io, without a path) to Lemonade allowed_origins, preserving existing entries, and grant the browser local-network access if asked. Do not bind Lemonade publicly. See https://github.com/lemonade-sdk/lemonade/blob/main/docs/guide/configuration/README.md#allowed-origins.

AI settings also includes a chronicle-specific system prompt plus endpoint/model-specific sampling overrides. With Thinking left at Default, a reasoning model that uses its whole first reply budget on thinking is retried once with thinking turned off. Set Thinking to On to keep it on for the retry. The Server defaults, Balanced, Precise and Creative presets mirror the Godot model profiles for the settings supported here. The app always enforces the V20 turn and receipt contract.

In **AI settings > Context & auto-compacting**, set the model's actual context window (default: 16,384 tokens) and the trigger (default: 80%, 0 disables). The meter estimates input and reserves space for the reply; it is not the model's exact token counter. Compacting keeps a recent tail and selects verbatim excerpts of older public entries matching the current action. It never writes to the original chat, save, or canon and does not send an extra request. Cloud providers may receive these older public excerpts when cloud use is explicitly enabled.

New **The Last Carbon Copy** games use a replayable scene log for movement, the fire door, the clock and the tape/hold. Storyteller proposals can name a single scene event; the engine checks the declared action, consent and verified dice before saving it with narration. Questions cannot roll or change state. Actions that need an object in another room (for example the desk paperwork from the side entrance) get a fixed out-of-character reply instead of free narration, and nothing changes. If the model states a wrong clock time, it gets one repair attempt, after which the app restamps the logged time. Older saves keep their original rules. For a same-model comparison with identical inputs and fixed test dice, run `node benchmark/oneshots/scene-ab.mjs <model-id> <new-report.json> [local|llamacpp] [endpoint]` and review the transcript against its criteria; completion does not score narrative quality.

## Windows tray app

Download the portable Windows x64 executable from [GitHub Releases](https://github.com/mahakusaladhamma/chroncile/releases/latest). Double-click it to open ChronicleDesk in your default browser. Use the tray icon to reopen it, see local Lemonade status, or quit. Node, .NET setup, administrator rights and an installer are not required. Lemonade remains a separate optional app for AI.

The app uses http://127.0.0.1:4173/ so saves made at that address in the same browser profile are preserved. Export from the web edition and import locally to move a GitHub Pages save. The tray app does not open your browser saves directly or stop Lemonade.

**LAN guest access (opt-in):** In the tray choose **Share on local network** and select your private Wi-Fi or Ethernet address. If Windows Firewall prompts, allow only **Private networks**; ChronicleDesk does not change firewall rules or configure your router. Copy the address from the tray and open it on a guest device on the same subnet. Do not forward the port or use this HTTP mode on an untrusted network. On your host PC, stay at the usual loopback URL and enable **Settings > Manual pairing codes (fallback)**, then use **Invite > Pairing code** at the table. Games and saves remain on the host. Guests choose **Join a table** on the LAN page and exchange the offer and answer with the host. A LAN address is not itself a seat invitation. Metered invite links still require HTTPS for guests; the Windows AI bridge is not served on the LAN. Use **Stop LAN sharing** or quit the tray app to close the listener. Sharing is off the next time ChronicleDesk starts.

**Full private Wi-Fi access (no VPN):** In the Windows tray choose **Full access on Wi-Fi** and pick the private IPv4 address. Choose the port of the PC's llama-server (default 9931; Lemonade remains 13305). The HTTPS address uses port 4443; do not forward it in your router. If Windows Firewall prompts, allow Private networks only. This is separate from the HTTP guest page.

1. Choose **Show public certificate file** in the tray. Transfer only the exported `.cer` from your own PC to your device over a trusted channel, and install it as a trusted CA certificate. On Android, find *Install a certificate → CA certificate* under *Encryption & credentials*; menu wording varies by device. On iOS/iPadOS see [Apple's certificate trust instructions](https://support.apple.com/en-us/102390). If the browser still shows a certificate warning, do not bypass it. A changed PC IP or expired certificate can require installing the new export.
2. Open the **HTTPS** address in your mobile browser, not the HTTP guest URL. Generate a one-use code with **Copy one-time pairing code** in the tray. Paste it on the phone within ten minutes. Pair only devices that may use models configured on this Windows PC. Paired browsers stay authorized for up to seven days; **Forget all paired browsers** revokes them. Disabling or quitting the app stops network access. The listener is off after the app restarts.
3. Choose `llama.cpp` or Lemonade under **AI Storyteller** or **LLM Lab** and load models. The PC runs inference; neither local AI server needs to listen on the network. Optional cloud keys still stay on the PC and every cloud table requires consent. The Windows tray is still required to manage keys.
4. Solo and table hosting use the same browser features as on the PC. Saves are **per browser and address**, not synced. Export/import to move a chronicle. Unpaired players should use the HTTP LAN guest page with manual pairing codes, not your personal HTTPS pairing code.

## macOS and Linux app

Download the build for your system from [GitHub Releases](https://github.com/mahakusaladhamma/chroncile/releases/latest): `ChronicleDesk-macOS-AppleSilicon.zip`, `ChronicleDesk-macOS-Intel.zip`, `ChronicleDesk-Linux-x64.tar.gz` or `ChronicleDesk-Linux-arm64.tar.gz`. Nothing else needs to be installed.

- **macOS:** unzip and double-click **Start ChronicleDesk.command**. The build is not signed by Apple, so the first start is blocked: open **System Settings → Privacy & Security** and click **Open Anyway**, or run `xattr -dr com.apple.quarantine ~/Downloads/ChronicleDesk` in Terminal once.
- **Linux:** extract and run `./ChronicleDesk` in a terminal. `./install-desktop-entry.sh` adds a menu entry that starts it in a terminal window.

The terminal window takes the place of the Windows tray: it shows the address (the same http://127.0.0.1:4173/, so saves behave as on Windows) and accepts `o` (open the browser again), `l` (LAN guest sharing on/off, same rules as above), `k` (set or remove the OpenAI or Anthropic key) and `q` (quit). Closing the window also quits. `ChronicleDesk --help` lists the command-line options; `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` are used when no key is stored. Full private Wi-Fi access (HTTPS pairing) is Windows-only for now.

Build on Windows with .NET 10: dotnet publish desktop/ChronicleDesk.csproj -c Release -o artifacts/desktop. Test the result with desktop/Smoke-Test.ps1 -Executable artifacts/desktop/ChronicleDesk.exe. For the optional LAN smoke test, run desktop/Smoke-Test-Lan.ps1 with the executable and a private IPv4 address assigned to this PC. Build macOS/Linux with dotnet publish desktop/unix/ChronicleDesk.Unix.csproj -c Release -r <osx-arm64|osx-x64|linux-x64|linux-arm64> and test with desktop/unix/smoke-test.sh. Tags matching desktop-v* run the desktop release workflow, which builds and tests Windows, macOS and Linux and attaches all of them to one release. All builds are portable and unsigned (macOS builds carry only an ad-hoc signature).

## Solo continuity: pin and resume

In a local V20 chronicle, open **More → Chronicle canon**. Import and review a snapshot, then select **Use this pinned snapshot**. The revision is shown with its full commit. To change it, review another snapshot from the same repository between turns. There is no background fetch, repository write, or automatic rebase.

To create a snapshot from a local GitHub checkout, create a selection JSON outside the application repository. List the precise committed Markdown, text or JSON files that are appropriate for the chronicle and local model. Include each of the five roles: `policy`, `ledger`, `character`, `world`, and `pending`. For example:

```json
[
  {"role":"policy","path":"POLICY.md"},
  {"role":"ledger","path":"history/events.md"},
  {"role":"character","path":"characters/player.md"},
  {"role":"world","path":"world/current.md"},
  {"role":"pending","path":"history/pending.md"}
]
```

From the app directory: `node canon-pack.mjs "C:\path\to\campaign" main selection.json canon-snapshot.json`. This reads the **local** branch tip and only selected blobs at that commit, never dirty files. Use your normal Git workflow separately if you need to bring that checkout up to date. The exporter never overwrites an existing output. Select concise sources: up to 32 files, 15,000 characters per file, 170,000 total. A large long-running ledger should use small committed chapter or current-state files. Import is a local review, not external authentication of a hand-crafted snapshot.

**Look up established history** is a keyword search independent of the model and the journal. Results are source excerpts linked to their commit and line range, not a judgment about which account is right. No match shows **Unknown**. Model drafts may cite only the excerpt IDs sent in that request; a valid citation is not proof that the generated prose is correct. The selected files can contain spoilers: do not include material that you do not want sent to the local model.

Save the current scene and open threads under **Resume checkpoint**. It survives reopening and full JSON backup/restore. It is local practice context, not a canon change. After a canon revision changes, the old checkpoint is still available for review but is held out of AI requests until you save it for the new revision. Snapshots and checkpoints are included in private full backups, not in public transcripts or co-op messages.

For questions instead of actions, use **Ask local AI** inside **Chronicle canon**. This read-only path never starts a turn, reads the recent journal, makes a roll or saves narration. If keyword search finds no matching source, it reports Unknown without requesting a model answer. Drafts that name a canon source show the linked file and lines; drafts without source references are labeled. Links validate provenance IDs, not the truth of the prose. Both structured citation IDs and validated inline markers such as [C2] are supported.

With a local AI model, the **Player** sends an action and receives the Storyteller's reply directly, without approving narration. The optional **Ask before rolling** setting still lets the player trigger an agreed ordinary check; manual adjudication and Undo are available in **Storyteller** mode. Character pronouns are optional and passed to the local Storyteller when set.

Use the small flag on an AI reply for a rules or continuity mistake. The Storyteller can revise only the latest reply before dependent play and can never reroll or spend a resource to do so. Older reports are local flags only. Full backups keep reports and the original text of a correction; public transcripts contain the currently visible narration, not the report.

### Scoped, graded AI checks

For solo AI turns the Storyteller submits the exact check objective and five distinct outcomes before any dice roll. ChronicleDesk stores that plan with the roll and posts the one branch selected by the engine (botch, failure, 1 net success, 2–3, or 4+). These are app narration bands, not new V20 resolution rules. The player does not need to approve a consequence. The GM should keep prior facts and NPC knowledge across all branches. Free-form planning is still model-generated; arbitrary offensive intent or continuity cannot be inferred reliably from natural language.

With **Narration length** set to Medium or Long (AI Storyteller → Play options), the engine still selects the branch, but the Storyteller then narrates that committed outcome in full instead of posting the one-line plan. Short keeps the original 1 to 3 sentences.

### What the Storyteller knows about the character

Each AI turn sends the acting character's attributes and abilities plus the rest of the V20 sheet as read-only text: clan, generation, sect, sire, nature and demeanor, Path, Humanity, Disciplines, Backgrounds, Virtues, specialties, merits, flaws, clan weakness, blood pool and Willpower as current/maximum, and the current wound level with its dice penalty. Free-form sheet notes stay out of the prompt. Ghouls get their own framing; mortals get no blood pool. The Storyteller may let these shape the fiction but never spends blood or Willpower or uses a Discipline on the player's behalf.

Recognized ordinary intents get a fit check (Stealth, social, or perception). Clear attack declarations cannot be resolved by a substitute generic roll. A separately declared approach can still be resolved with Stealth, using only the app's approach outcomes; applying damage or resolving the attack is not part of this harness. Older rolls and manual / co-op play retain their existing handling.

### Local Storyteller with llama.cpp

Use the [llama.cpp server](https://github.com/ggml-org/llama.cpp/tree/master/tools/server) with a local GGUF **Instruct** model. In PowerShell, from the folder with the server binary:

    .\llama-server.exe -m "C:\Models\your-instruct-model.gguf" --host 127.0.0.1 --port 8080 -c 8192 --cors-origins http://127.0.0.1:4173

Open the ChronicleDesk Windows tray app, then **AI Storyteller → llama.cpp (local) → Load models → Use model**. The prefilled address is http://127.0.0.1:8080/v1. Match the context setting in ChronicleDesk to the server's -c value. If your llama-server build predates --cors-origins, update the server if the browser blocks it. Do not bind the server to your LAN or widen CORS to fix local connectivity. This connection expects no llama-server API key; ChronicleDesk does not launch or download llama.cpp or the model for you.

### Local Storyteller with Strata

[Strata](https://github.com/Niko1221/Strata) runs a local model with an OpenAI-compatible server. Install it, then run `strata launch` (or open the Strata desktop app) and start a model. The terminal server listens on http://127.0.0.1:8080 and refuses other web pages by default, so allow the ChronicleDesk address once: add `"cors_origins": ["http://127.0.0.1:4173"]` (use the address ChronicleDesk shows in your browser) to the `strata-<model>.json` that `strata launch` wrote, then restart the model. The Strata desktop app already allows other pages.

In ChronicleDesk choose **AI Storyteller → Strata (local) → Load models → Use model**. Strata serves one model at a time, so the list shows only the running one. If you started Strata with an API key, paste it into **Strata API key**; it stays in this browser's settings and goes only to the loopback address. ChronicleDesk switches the model's thinking off for normal turns (`enable_thinking: false` and `reasoning_effort: "none"`) unless the model settings turn it on. Agent mode needs a model whose template supports tools; `strata connect opencode --check` shows whether tool calls work. Strata and llama-server use the same default port, so run only one of them, or start Strata with `--port` and change the address. Keep Strata local-only (`--access local`).
