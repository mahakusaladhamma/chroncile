# Oneshot playtest

Two complete German solo adventures shipped in the library. Source modules: [When the tide bell rings](../../scenarios/de/flutglocke.md) and [The last carbon copy](../../scenarios/de/kohlekopie.md). The in-app catalog contains a shorter Storyteller edition of each guide. Full module text contains spoilers. The Storyteller asset is not a security boundary: anyone with access to the application source can read it. The guides are not written into the journal, exported backup or co-op messages.

## Replay against a real local model

On Windows or anywhere Lemonade is available on localhost, use downloaded local chat model IDs.

```text
node benchmark/oneshots/run.mjs check
node benchmark/oneshots/run.mjs run artifacts/oneshot-tests/primary-02 Gemma-4-12B-it-GGUF Huihui-Qwen3.6-35B-A3B-abliterated-MTP-GGUF-Q4_K
node benchmark/oneshots/run.mjs run artifacts/oneshot-tests/alternate-02 Gemma-4-12B-it-GGUF Huihui-Qwen3.6-35B-A3B-abliterated-MTP-GGUF-Q4_K --alternate
```

Each model receives one 12-action route through each adventure per command. Use a new result directory. Test settings: temperature 0.2, 2048 initial output tokens, request thinking off for both models, same retry rules as the app and 180s per turn. The server may apply model-specific settings. The script runs models sequentially. There is no model seed. For Oneshots the last 36 eligible journal entries are sent (normally 12), so early played consequences can still be in context for these 12-action routes. This is not an unlimited memory guarantee.

The runner uses real graded ChronicleDesk turns, real rolls if the model requests one, and simulates a save/reopen before action 7. A terminal failure ends that route. It does not import anything into browser storage. Routes, future actions, expected criteria and ratings do not go to the model. Output includes a catalog/route fingerprint, turn times, retry reasons, the reply text and checks for human review.

## How to read results

Delivery: completed, skipped, terminal errors, successful retries and unexpected roll proposals, scored separately from the story. A model reaching the end does not mean it passed.

Story: cite the actual generated text and compare it to each route’s criteria in the report. An NPC may lie, but they must not know a private fact without a source; uncertainty remains open; a player's unchosen action cannot become world state; the result must follow the actual player's choice; the public journal must not silently turn a failed or partial transaction into a completed one. If a timeout prevents reaching a criterion, mark it untested.

These replays control input for model comparison. To test player freedom as a human, start a fresh copy from the library, play freely, close/reopen halfway, and try the other outcome in another fresh copy.
