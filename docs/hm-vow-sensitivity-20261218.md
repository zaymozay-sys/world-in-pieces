# Vow of Retribution sensitivity — QA only (2026-12-18)

Follow-up to faction attribution PR #134. This does not change any production
spell, lobby selector, profile, or release. All study rules require an explicit
offline-only rule ID and a whitelisted study variant.

| Variant | Change from candidate progress |
| --- | --- |
| baseline | none |
| duration4 | guard expiry 4 own completed turns instead of 3 |
| duration5 | guard expiry 5 own completed turns instead of 3 |
| guard70 | damage absorption 70% instead of 60%, same bank cap |
| counter25 | +0.25 to counter multiplier, same cap |

All other settings are held constant. Every configuration uses 100 levels,
three human-versus-other faction pairs, both seats and two deterministic
policies. Three gear fixtures: no gear; identical legal common gear; legal gear
prioritizing faction sets. This results in 1,200 paired fights per variant/gear
and 18,000 total. Gear is a deterministic fixture, not every possible build.
Policies simulate visible choices, not human behavior. The two policies may
choose identical moves: the pairs are not statistically independent.

The output compares identical level, seed, sides, starting player and policy,
with per-opponent and level-bucket data, guard damage, counter damage and
expiry telemetry. The summary rejects missing, unmatched or capped results.
Smoke uses four levels (1, 50, 51, 100). Local smoke: 720/720 battles,
22,799 actions, 0 capped; isolation/activation assertions passed. This smoke
sample is too small to recommend a live parameter change.

No changes should enter the live game until full results, progression bands,
opponent-specific outliers, main regression suites and player testing are
reviewed. Offline results do not establish production network compatibility.
