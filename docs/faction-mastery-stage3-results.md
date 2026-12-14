# Stage 3 independent holdout results
Source: https://github.com/zaymozay-sys/world-in-pieces/actions/runs/49395977872
All ten tier jobs succeeded. 145,920 holdout fights + 17,600 calibration pilot fights. All pilot targets within 40–80% pooled legacy wins. Strata must remain separate.
| Mode | Original H/D/E/L (%) | Calibrated H/D/E/L (%) |
|---|---|---|
| legacy | 19.208 / 18.354 / 19.021 / 19.917 | 55.255 / 56.528 / 55.972 / 57.014 |
| hybrid-5-region | 19.979 / 19.854 / 17.208 / 20.229 | 55.741 / 58.866 / 54.838 / 57.523 |
| hybrid-8-region | 19.979 / 19.854 / 18.250 / 20.229 | 55.741 / 58.866 / 54.931 / 57.523 |
| hybrid-8-global | 19.979 / 19.875 / 18.250 / 20.229 | 55.741 / 57.870 / 54.931 / 57.523 |
Original: 4,800 battles/faction/profile; calibrated: 4,320. Descriptive estimates, not proof of significance. Elf ability count fell from 1.581 to .983 in calibrated fights (cap 8); wins -1.041 pp. Dwarf region +2.338 pp, global +1.342 pp vs legacy. Region remains tactically stronger; global yields smaller aggregate faction spread in calibrated holdout. Do not lock either until final comparison.
Stage 4: compare legacy, cap8, cap10, cap12, and at most one activation per full hero turn (charge retained up to 15; extra actions do not reset gate). All revised variants retain region Hammer as placeholder; only elf simulated in this screen. Use independently seeded fights, frozen stage 3 calibration, 200 fights/cell (76,000 total if all 9 high tiers have distinct calibrated scenarios). Verify gate invariant in simulator. No browser or PvP parity claims; no production changes. Review initial tier progression separately before implementation.
