# Stage 4 results and stage 5 protocol
Source: https://github.com/zaymozay-sys/world-in-pieces/actions/runs/49397135687
All ten jobs succeeded; 76,000 fights. Aggregated from the JSON in the job logs (all ten tiers). Original and calibrated scenarios remain separate.

| Mode | Original wins % (n=8,000) | Calibrated wins % (n=7,200) | Original activations/battle | Calibrated activations/battle |
|---|---:|---:|---:|---:|
| legacy |18.5125|56.1944|1.4246|1.6101|
| hybrid-8-region |17.4375|55.9722|0.8946|1.0146|
| hybrid-10-region |17.8625|55.6806|0.9763|1.1097|
| hybrid-12-region |18.3625|56.1806|1.0746|1.2257|
| hybrid-gate-region |18.3625|57.5556|1.4664|1.6786|

Turn gate is a provisional candidate: it preserves ability frequency and prevents immediate repeat in a full hero turn. Calibrated results are descriptive, not a proof of significance. At tiers 2 and 9 the gate is below legacy in the calibrated stratum. Stage 4 changes more than just recharge relative to legacy; compare the hybrid variants to isolate the gate.

## Stage 5
New seed 162612/162613, fixed earlier calibration, 160 battles per cell; 4 factions, 5 profiles, 76 tier/player/monster/scenario cells = 243,200 simulated PvE fights. Compare legacy, cap8/global, cap12/region, gate/region, gate/global. Report faction spread and win delta per stratum and tier, plus ability frequency; retain independent tier results. No production changes. Uses existing experimental simulator from PR #107, not latest approved Tide engine; not a claim of current-client or PvP parity. Before implementation validate all four skills in the actual current engine, PvP and browser; separately examine novel skill variants, charge gate reset timing, and the first colour progression. Do not deploy or merge this PR into main.
