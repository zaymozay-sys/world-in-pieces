# Stage 2 results and stage 3 protocol
Source: https://github.com/zaymozay-sys/world-in-pieces/actions/runs/49395333690
All 12 jobs succeeded, 56,000 PvE battles and 200,000 board stress cases (2.8M activations).
Equal-weight win percentages (2,000 battles per faction/profile):
| Mode | Human | Dwarf | Elf | Lizard | Spread pp |
|---|---:|---:|---:|---:|---:|
| legacy |16.45|16.55|18.40|16.75|1.95|
| numeric |17.10|16.75|19.15|17.00|2.40|
| hybrid |17.15|16.35|18.20|17.20|1.85|
| hybrid-5-global |17.15|18.00|17.70|17.20|0.85|
| hybrid-8-global |17.15|18.00|17.70|17.20|0.85|
| hybrid-5-region |17.15|17.70|17.70|17.20|0.55|
| hybrid-8-region |17.15|17.70|17.70|17.20|0.55|
Elf activations per battle: 0.761 (cap 5) vs 0.859 (cap 8), identical aggregate wins. Tier 10 Hammer: 3 conversions/3 x5 stones vs 1.4662/1.4662 in old hybrid; best next obsidian 29.4532 region, 26.2230 global, 20.5371 old hybrid. Raw growth full-recharge risk 96.775% on tier 10; capped charge cannot reach 15 in one activation.
Provisional candidate: hybrid-8-region. Uncertainty: paired RNG does not guarantee identical later trajectories; aggregate spread is descriptive, not proof of significance. Legacy win rates fall from 55.5% at tier 1 to 1.125% at tier 9; near-zero rates mask meaningful differences.
Stage 3: independent seeds 81723 (pilot), 92731/92732 (holdout). Test legacy and 3 repaired contenders, average and good player, original and calibrated opponent levels where distinct. Pilot chooses one shared level using legacy only, nearest to 60% pooled wins; flag if outside 40–80%. Holdout uses 120 fights per cell. Do not pool calibrated and original scenarios without stratification. Evaluate faction spread per tier/scenario/player, win-rate deltas vs baseline, activation frequency, skill sensitivity. Flag red tier (stage 2 caps Growth even before mastery milestones) for explicit design decision and parity tests. No production merge or release before browser/PvP tests. Separate workflow Solo quest reward audit run 49395332252 had a failing quest assertion; investigate independently, not evidence of mastery regression.
