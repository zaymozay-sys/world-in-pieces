# Tactical ability PvE screen and independent calibration
Source: https://github.com/zaymozay-sys/world-in-pieces/actions/runs/49875820529 . All 11 jobs successful. Main matrix 48,640 fights, plus smoke. Equal weighting within stratum; original n=3200 and calibrated n=2880 per faction/profile. Lizard negative control identical. 
| Faction | Original current / prototype % | Calibrated current / prototype % | Calibrated activations current / prototype |
|---|---|---|---|
| human |19.875 / 16.34375|56.28472 / 51.97917|0.79514 / 0.81875|
| dwarf |19.5625 / 14.15625|58.05556 / 53.88889|1.15 / 0.79549|
| elf |18.3125 / 20.0625|58.19444 / 58.99306|1.69722 / 0.74097|
| lizard |19.53125 / 19.53125|55.625 / 55.625|0.73333 / 0.73333|
Calibrated mean prevented HP 6.4566, counter 4.1493 per human battle; dwarf rune bonus 7.3267 HP/battle. Descriptive estimates, not proof of significance. Vow and Seal underperform current skills in both strata, Wind is promising but choice heuristic uses all cascade outcomes. No PvP claim.
## Independent calibration
New seed 271216/271217, frozen difficulty strata and 80 battles/cell. 76 scenarios times 14 faction-specific profiles times 80 = 85,120. Human: current, prototype 30% reduction / 10% self max HP cap, 45/15, 60/20. Dwarf: current, prototype 35% power/15% target max HP total cap, 70/25, 100/30, and 70/25 with coherent two-rune targeting on same potential swap. Elf: current, prototype, first-wave-only selection (same rules; a skill-sensitivity experiment rather than a nerf). Lizard current and prototype unchanged, exact negative control. Separate by tier and stratum; also compare burst and ability frequency. Do not lock numbers until current-engine PvP and independent validation. Same model of player as previous experiment; rune choice is heuristic, not guaranteed to execute matching move. All experimental, no main merge or deployment.