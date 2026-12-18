# Optional color progression, HM sandbox
Parent guardian Actions 49911900485 passed all five guardians: four losses and one six-action cutoff, no page errors. This proves functional compatibility only.
The existing flat candidate remains default. Add &qaProgress=1 to an already enabled local sandbox mode (qaTactical=1/2/3). No public or multiplayer activation. At tier t=floor((level-1)/10), p=t/9:
- Vow: absorption unchanged 60%, common cap 20% max HP. Counter multiplier round3(1.5+0.5p), counter cap round3(0.25+0.05p) own max HP.
- Rune: single rune unchanged 100% Power, total cap 35% target HP. Same-wave resonance round3(3+p) times Power.
- Wind: same rotation and no native charge, no extra consumable/medal credit. Bonus action requires line 5+ before level 51, 4+ thereafter. No charge refund, unlike previous PSR progression screen. This is a new unvalidated sensitivity candidate, not a claim of final balance; existing flat Wind remains 4+ throughout.
- Existing HM Venom mastery unchanged.
The flat and progression profiles are equal at 91–100. Numeric changes at color transitions; Wind has one discrete upgrade, other scaling from hero stats. All 100 levels tested for monotonicity and caps; six real-client cases cover tooltip and Vow activation including flat control. This does not test Wind bonus threshold end-to-end or prove balance; next validate it, then independently compare flat vs progression in PvE and pairwise PvP before selecting. Separate approved Tide PR still pending integration. No production merge/deployment.
New shared artwork and copy in QA-only native battle: same Vow/Resonance/Wind SVG assets and base descriptions as the network candidates. Existing profile-dependent numerical detail is appended. Vanilla Factions metadata, ordinary help and pre-battle hero screen still describe the original rules until release integration. No public merge.

### Fictional rune glyph / art guard (18 Dec)
Replace the historical Unicode rune used on marked obsidian tiles with a newly drawn crescent-and-lozenge SVG silhouette. Same geometry in PSR and HM, owner colors preserved, no change to combat or protocol. Original graphics guard still rejects every edit/deletion/rename to existing artwork and art modules; permits only exact named new tactical artwork additions, with five self-tests. Previous failure was caused by new SVG additions. Painted WebP master assets prepared separately; not yet transferred into Git. New CI pending; no live change.

### Final painted spell assets (18 Dec)
Six verified WebP files added, byte-identical to PSR and authoritative HM. Native tactical sandbox uses the new 256×256 art within original SVG image containers; preview displays the 960×1200 art. Legacy art and venom remain unchanged. Solo browser test checks actual image decode/dimensions for the three abilities. No live deployment; CI pending.
