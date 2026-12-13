# Banner of Cinders

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/tomoyasu-muse/tactics-banner-entry-1214/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/tomoyasu-muse/tactics-banner-entry-1214/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

An original turn-based tactics game for the [make.fun best turn-based
tactics game bounty](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600).

Five heroes, one banner, and the ash cult holding the ford, the ruins, and
the keep. Units act in **speed-based initiative order** — the rail at the
top always shows who moves next — on a 12×9 grid where **forest and ruins
give cover**, hills boost ranged attack and reach, and rivers and broken
walls block the way. Every strike is previewed first: the **damage
forecast** shows hit chance, damage range, crit, and the counterattack you
would take, so positioning — flanking for crit, standing in cover, baiting
the boss's telegraphed **Cinderfall** zone — decides who lives.

## The campaign

Three missions that each end a different way, with wounds carrying over
(the fallen return at half strength) and an S–D grade at dawn:

1. **Ember Ford** — rout the ash raiders at the river crossing.
2. **Ruins of Saint Vey** — defeat Vey, the Hexmaster, among the columns.
3. **Bannerfall Keep** — hold the banner circle for 6 rounds against the
   Cinder Warden, or fell the Warden outright.

Your squad: a **Knight** (Shield Wall), an **Archer** (Piercing Shot), a
**Mage** (3×3 Fireball that sets foes burning), a **Cleric** (Mend), and a
**Rogue** (Dash into a crit). Against them: brutes, skirmishers, hexers
who stun, cult archers, healing acolytes, and two bosses. Burn ticks,
stun skips turns, shields soak first — the battle log explains every miss.

## How to play

- **Move:** click a blue tile (path + cost preview on hover), **attack:**
  click a foe in the red range after checking the forecast
- **Ability:** Q · **Attack mode:** A · **Defend:** D · **Wait:** Space ·
  **Undo move:** U
- **Keyboard:** arrows/WASD cursor + Enter, Tab cycles targets
- **Pause/help:** Esc / H · **Restart mission:** R · **Mute:** M

The scene is fully drawn in Canvas 2D — terrain, sprites, highlights,
projectiles — and all sound is synthesized with WebAudio. No assets, no
network requests; `?seed=` makes a campaign repeatable.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Or open `game/index.html` through any static file server. The entry program
is `main.ts` (Node 22, standard library only); it copies `game/` and
`screenshots/` to the output directory and writes the judge's
`dossier.json` using the vendored `vendor/makefun-game.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — page shell (offline, no external requests)
- `game/src/data.js` — terrain, unit classes, the three missions
- `game/src/engine.js` — pure rules: movement, forecasts, combat, AI
- `game/src/render.js` — Canvas drawing: board, sprites, panels, overlays
- `game/src/main.js` — state, input, animation, campaign flow, shot scenes
- `game/src/audio.js` — synthesized sound effects and wind ambience
- `game/src/random.js` — deterministic seeded RNG
- `screenshots/` — real renders (`shots.json` lists the staged scenes)
- `serve.ts` — tiny static server for local play

## License

MIT — see [LICENSE](LICENSE).
