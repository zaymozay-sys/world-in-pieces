# HM / PSR — reconciliation and implementation gates (2026-12-17)

## Binding decisions (concepts, not final coefficients)
- Human: Клятва возмездия / Vow of Retribution (sapphire). Absorb ordinary post-mitigation damage and return stored damage on ordinary attack; raw damage, poison, block/ward interactions preserve their separate rules.
- Dwarf: Резонанс рун / Rune Resonance (onyx). Mark one or two existing obsidian stones; marks follow stone identity across motion, opponent can defuse, same-wave resonance. No copied marks after replacement/refill.
- Elf: Лесной ветер / Forest Wind (emerald). Rotate existing 2x2 by 90 degrees in either direction. Free activation, no repeated activation before actual opposing turn, no consumable drops; reject hidden/locked/empty or unchanged selection.
- Lizard: Ядовитый укус / Venom (ruby). Keep native HM three independent poison layers and mastery formula until comparative evidence supports a change.
- Shared charge 15, free faction action does not extend timer; use existing timer visual in eventual native UI.
- Approved Tide wording: «Преобразует камни одного цвета в другой, кроме обсидиана. Преобразованные камни участвуют в комбинациях, но не пополняют запас маны. Каскады заклинания не приносят эликсиров и свитков.» Preserve maximum x2 line bonus and no repeated Tide before opponent turn; verify help/tooltips/promo in both games; lighthouse minigame unaffected.
- Friendship and QA matches remain unrated and unrewarded. No production rating activation or client-owned result/profile.

## Pinned sources to reconcile before further balance work
- HM PR #132, 656ff455332ca35e6bf55c223fc8db3b882bf340: docs/tactical-hm-client.md, tactical-hm-progression.md, tactical-hm-solo.md, tactical-hm-special.md, tactical-hm-guardians.md, js/tactical-qa.js. Sandbox tactical client and optional color progression. Flat candidate remains default. Progression not finally approved: Vow 60%/20% cap, return x1.5–2 with 25–30% cap; rune single 100% Power, resonance 300–400%, cap 35%; Wind 5+ before 51, 4+ after, no refund. Verify flat vs progressive; no numeric choice assumed.
- PSR PR #33, 9565fb0fa693ff1e9737bae4cd79eb60c0394d00: docs/tactical-faction-network.md, tactical-faction-progression.md, tactical-faction-hm-venom.md, tactical-staging-handoff.md; latest staging implementation. Flat tactical rules already implemented in PSR network QA. PSR progression/poison candidates are not identical to HM; preserve game-specific mechanics and verify against pinned sources. No assumption that staging deployed or CI passed.
- HM PR #133 parent 55693888c4ba320b379a25ff3b2ca2a73f8fec5f: authoritativeness, persistence, replay, queue, invitations, animations and history are useful. Its combat candidate still uses old Banner/Hammer/Growth + native Venom. All 14400 simulations in CI 50115121488 are LEGACY CONTROL only; do not tune old abilities or claim these are new tactical balance results. No new balance coefficient changes in this correction.

## Ordered gates
1. Compare #132 and #33 actual tactical implementation and existing results, including broader spell/gear policies; select a versioned common tactical contract without conflating candidate coefficients with approval.
2. Port to opt-in separate HM rule ID, preserve old baseline and public game; implement exact target shapes (human/lizard no target, dwarf one/two unique cells, elf top-left+direction); state serialization/redaction, stable stone identity, clock and replay checks.
3. Validate both clients, actual initiative, diverse gear and spell policies; compare old/flat/progression, pairwise PvP and PvE (including specials and guardians). No balance claim from unit/integration checks alone.
4. Reconcile approved Tide branch with tactical branch and verify both games' visible text; no lighthouse change.
5. Keep auth/rooms/storage/sync common where suitable, preserve independent economy, gear, progression, rewards, consumables and mode rules. PSR Arena of Equals must not start with consumables; Champion's Path remains separate.
6. Actual two-computer test on isolated VPS, real authentication, then separate release decision. No automatic merge, production deployment or rating activation.

This is a corrective record, not a new implementation or an assertion of complete audit of all historical decisions.

## First offline integration candidate
Pinned PSR tactical primitives copied to HM QA, with a guarded separate offline rule ID, flat and HM color progression configurations. Existing HM combat RNG, native poison and Tide are retained, default core unchanged. Optional ordinary-hit adjustment in QA vendor combat; rune identity carried in swap, compaction, Chaos and Wind, direct removal defuses, no extra reward. Initial 800 activation fixtures at all levels verify targets, free timer, determinism and native poison. CI pending. No HTTP/protocol/UI exposure. Wind threshold, rune expiry/damage and real battle balance require further dedicated tests; do not treat candidate numbers as approved. No production changes.

## Offline fixture correction and interactions
Run 50117029716: browser and PostgreSQL jobs passed, adapter failed at tactical fixture line 14 (cross-context object prototypes in strict equality). Compare canonical JSON values instead. Wind haste now uses actual longest pre-burst line, not line bonus arithmetic or expanded burst. Added controlled guard/counter tests after ordinary mitigation, raw/mirror/ward bypass, rune preservation/defusing through Fire/Tide/Heal, Wind threshold cases at 50/51/100 with no charge refund and unchanged deadline. CI pending; no claim of successful activation or interaction checks until verified. No change to default rules or public game.

## Confirmed functional tests and independent comparative balance
CI 50117453808 adapter succeeded: 800 activation fixtures, 300 rune/spell, 240 Wind, 24 guard/raw/mirror/ward cases; other jobs still running when checked. New separate nine-job comparison: legacy control vs flat vs color progression, none/first catalog fixture/reversed catalog alternative, 2400 games each = 21600. Same hashed seeds, mirrored seats, natural initiative, two common policies, broader spell selection based on one-action result, tactical targets for runes and Wind, real native cards. Agents preview deterministic RNG outcomes; not human win rates. Alternative loadouts are deterministic legal fixtures, not population samples. Existing 500-action cap recorded separately. No coefficients changed. Results pending. No deployment.

## Tactical transport contract candidate
Separate opt-in adapter for existing offline flat/progress rule IDs, same v2 envelope, sorted rune indices, exact faction targets, random server Tide, canonical replay and redacted rune/Vow/poison snapshots. Legacy rule ID cannot view tactical records; existing HTTP/stage/matchmaking still select legacy only. Client validates new fields and target shapes. 24 contract fixtures, unauthorized/malformed targets, retries, shared views, timer expiry. CI pending. No public route or native UI changes. Comparative 21600 run 50117935362 was queued at check; no balance result yet.

## Tactical browser fixture
Protocol adapter CI 50118413595 passed 24 cases, 30 retries, 144 rejects; PostgreSQL legacy job passed, browser still pending when checked. Comparative 50117935362 first four series finished; no coefficient selection. New explicit loopback-only tacticalProfile option on precreated local match, no database, no live selector. Browser renders rune ownership, Vow and poison layers, one/two obsidian targeting with explicit confirmation and Wind top-left + clockwise/counterclockwise. No change to legacy labels or lobby/stage selection. Four two-context browser tests with intentionally supplied initial charge for deterministic coverage; not natural progression or two physical devices. CI pending.
