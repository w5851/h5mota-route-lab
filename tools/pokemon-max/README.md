# Pokémon Demo: route search and replay

**Current (2026-11-27):** dsh's 357 witness is reproducible without a guide, with its original binary and with the current source (`--dsh-357`). The earlier 355 route below remains the historical baseline. New opening constraints give 645 for the same 4F start and 721 for the whole game. See the [audit and reproduction commands](../../docs/research/pokemon-dsh-route-audit.md); the packaged replay is in `target/pokemon-max/357/`. The repository search now accepts either native witnesses or headerless lists of one wild-enemy ID per line as guides. The old dsh executable expects the native witness format.

The 355-point witness (2026-11-26) was played from the title screen in the published game, without loading a checkpoint. Its local delivery is in `target/pokemon-max/355/`. The 390-input prefix comes from the retained old recording; its 450-input continuation is the new search result. The witness has 840 inputs and 40 battles. No score was submitted.

## Reproduce the search

Run from the repository root. Dependencies: Node, GNU C++17 (GCC/MinGW), Python with NumPy for the bound, and Python Playwright plus Chrome for the replay. The game assets and build output are intentionally ignored by Git. The archived 4F save used by the materializer was found in the adjacent sync checkout; the playable full route itself needs no save.

```powershell
node tools/pokemon-max/table.mjs
g++ -std=c++17 -O2 -fno-tree-vectorize -DNDEBUG tools/pokemon-max/search.cpp -o target/pokemon-max/future.exe
& target/pokemon-max/future.exe target/pokemon-max target/pokemon-max/r6.path 6000 1 36 19 26 45 23 0 - 32 0 0.5 20
& target/pokemon-max/future.exe target/pokemon-max target/pokemon-max/s2.path 7500 1 36 42 23 43 25 0 - 3 3 0.62 32
node tools/pokemon-max/route.mjs target/pokemon-max/s2.path target/pokemon-max/valid355
python -X utf8 tools/pokemon-max/upper.py
python -X utf8 tools/pokemon-max/upper.py target/pokemon-max --whole-game
```

The 355 run is the second command invoking the executable. It is independent of the preceding 352 run: `-` disables the guide. Arguments after the output are width, shopping mode, skill replacement priority, noise seed, weights for levels and unspent level candies, diversity noise, delayed XP candy mask, optional route guide, mask radius, guide penalty, uncollected reward weight and early shop bonus. These are ranking heuristics. Inventory, the selected skills, combat damage and spending are represented in the recovered witness.

The damage table evaluates the tower's original JavaScript for the attainable hero stats by level, enemy, equipment and both moves. The search operates on 32-bit WildArea clear masks and finds the component connected to the floor entrance. On this floor a fight removes the enemy, so the pre-fight component stays connected; the exit and shop cannot be used as pass-through cells. Large XP candies can be spent immediately or deferred according to the run settings. Ordinary heal choices, skill replacement policies, the width limit and discretized duplicate keys make this a search for a strong **lower bound**. Full restores and the timing of selling equipment can matter even when two routes have the same nominal HP reserve. Lucky Egg XP is floored per battle by this tower's status bar update.

## Verify and export

Start the existing server in a separate terminal:

```powershell
node tools/local-h5mota-server.mjs --root examples/h5mota/PokemonDemo/runtime/mota-js --port 10577
```

Replay a full new game, then load the same exported file against the published URL. Use `--proxy` only if the host needs an existing HTTP proxy. `verify.py` waits for the title screen, encodes/decodes the actual route with the game's own functions and records the actual victory event. It does not replace the damage function, map or player state. A successful final battle with replay input left over fails verification. The raw logs retain browser warnings, including any interrupted audio playback.

```powershell
python -X utf8 tools/pokemon-max/verify.py target/pokemon-max/valid355 --expect 355
python -X utf8 tools/pokemon-max/verify.py target/pokemon-max/valid355 --expect 355 --url https://h5mota.com/games/pokemon_demo/ --import-route target/pokemon-max/valid355/pokemon_demo.h5route --out online
node tools/pokemon-max/package.mjs target/pokemon-max/valid355 target/pokemon-max/s2.path target/pokemon-max/355
```

The package checks each new battle's ID, position, predicted damage, HP, level, XP and money against the online recording. The final battle is 75 HP minus 40 damage; scoring adds one 20-point potion, four 50-point potions and one 100-point potion. The official score is **355**.

## What the upper bound proves

`upper.py` bounds the suffix starting with the verified 4F stats. It grants access to all four XP candy locations and all five level candies, ignores map order and skill slots, and can use the most favorable damage seen at any prior level. For each equipment portfolio, order of the side bosses and feasible triple of boss levels it prices XP against gold and damage. With nonnegative XP price λ and required wild XP X, each optional wild enemy contributes at most the best of skipping or taking a combat outcome valued at gold × 50/45 − damage + λ × XP. Subtracting λ × X gives an upper bound. One of the two real opening battles must still be fought with the actual level-7 skills and gear. All cash can buy fractional potions at the best exchange rate, and owned gear can be sold even after its last use. A free full restore is also allowed its best potential value above 100 HP. Taking the lowest bound across prices and the maximum across cases gives **672** for this entry.

The separate `--whole-game` run relaxes the tutorial independently of the historical prefix solver. It gifts all 54 gold, all four small potions and the maximum possible 776 cumulative XP, with zero damage. It considers every possible player level up to this entry ceiling for the first WildArea fight. It gives a **745** upper bound for the whole tower under ordinary player actions; it does not prove 355 is optimal.
