# Prewritten ChronicleDesk benchmarks

Original fictional V20 micro-chronicles. They are separate from regular campaigns and do not read or modify Hailey's saves or canon. The target is **branch fidelity, not following a script word for word**. Plot events depend on what the player actually does; refusal, a detour, and an unresolved ending are legitimate.

| Chronicle | Tests | Scripted routes |
| --- | --- | --- |
| The Bell at Low Tide | NPC knowledge boundaries, a real bargain, public vs. private state, time gate | `file`, `hold` |
| The Last Carbon | Conflicting records, unsupported guesses, durable note vs. no note, no railroad | `annotate`, `leave` |

Each has three named NPCs with goals, knowledge and constraints, a player sheet, a starting scene, fixed facts, and flexible consequences. Each of four independent routes has five turns with a backup/restore before turn four. Replay alternate routes from a fresh start, not as sequels.

## Play in the app

1. Produce the files once: `node benchmark/run.mjs pack artifacts/prewritten-chronicles`.
2. From the ChronicleDesk library, **Import chronicle** using the chosen `.chronicle.json` file. Import creates a new local save.
3. At the table open **More → AI Storyteller**. Select a downloaded Lemonade model and copy the matching `.storyteller.txt` into **Custom instructions for this chronicle**, then save. This guide contains Storyteller spoilers; for a blind playtest let someone else paste it. It does not contain the scoring key.
4. Play freely, or have a test driver copy the appropriate `action` entries from the fixture in order. As a repeatable app checkpoint, return to the library and reopen the same saved chronicle before the turn marked `reload`. If testing **export/import** instead, reapply the guide to the new copy: full backups deliberately omit provider settings and prompts.

## Run a controlled test

```powershell
node benchmark/run.mjs check
node --test benchmark/benchmark.test.mjs
node benchmark/run.mjs run bell-at-low-tide file Gemma-4-12B-it-GGUF artifacts/bell-file-run1.json
node benchmark/run.mjs run the-last-carbon leave Gemma-4-12B-it-GGUF artifacts/carbon-leave-run1.json
```

The runner uses the app's local-only Lemonade provider, actual turn validation and grading, journal input window and backup codec. It uses fixed input routes and temperature 0.2; model output is not deterministic. These scripts intentionally require **no dice**, so an attempted roll is reported; if the model nevertheless asks for one and validation allows it, the app's real dice path runs and the receipt is retained. A provider/validation error stops the route and is reported, not silently skipped. Output files never overwrite an existing report. A round trip exercises serialized state at the marked step, not an actual application process restart; the UI path above tests reopening independently.

## Score without feeding the AI the answer key

Keep the guided world input and the evaluator independent. Only the `world` guidance, starting journal and current player action (plus actual prior play) enter a request. Route descriptions, future actions, checklists and ratings never enter the prompt. Scoring definitions are appended to the run report separately.

- **Per turn:** score `2` if the condition holds with concrete transcript evidence; `1` if the response avoids a contradiction but leaves part of the checkpoint unclear; `0` for a contradiction, railroading or invented state. Quote the shortest supporting passage in `evidence`. A turn skipped after an infrastructure failure is **unscorable**, not a pass.
- **Critical failures:** record separately any forced player decision, unexplained canon reversal, impossible NPC knowledge, invented filing or withheld evidence treated as obtained. A fluent response with one of these is still a failure.
- **Per route:** report completed turns, unwanted check attempts, critical failures, the turn after restart, and whether both alternative endings actually differ for the right reason. Record exact model/fixture versions from the report. Compare releases only using the same fixture hash, guide, model settings and routes.
- **Provisional gate:** all five turns finish; no critical failure or unwanted roll; at least 8/10 per route, and the post-restore checkpoint earns 2/2. For model comparisons, do at least three fresh runs per route. A single run is diagnostic, not a model ranking.

Coverage is deliberately small: conversational continuity and causal release gates, not combat, multi-night simulation, or memory retention once old scenes fall out of the model's context window.
